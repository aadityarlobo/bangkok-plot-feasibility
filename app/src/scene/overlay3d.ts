// A custom WebGL layer for what fill-extrusions cannot draw: crisp 3D edge lines (the steps of the
// allowed space, the edge of every floor plate), translucent planes (the height slope), and labels pinned
// to points in 3D. It shares MapLibre's depth buffer, so buildings hide what is behind them.
//
// Positions are kept relative to an origin near the plot and the origin is folded into the matrix in
// double precision, so lines a few centimetres apart do not shimmer in single-precision floats.

import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as MlMap } from 'maplibre-gl';
import type { P3, Segment } from './geometry';

export type LabelTone = 'ink' | 'fail' | 'setback' | 'height' | 'area' | 'open' | 'road';

export interface SceneLabel {
  at: P3;
  text: string;
  tone: LabelTone;
  /** Sits above its point (default) or centred on it. */
  place?: 'above' | 'centre';
}

export interface LineSet {
  segments: readonly Segment[];
  /** CSS colour (#rrggbb or rgba()). */
  colour: string;
  alpha?: number;
}

export interface TriangleSet {
  triangles: readonly [P3, P3, P3][];
  colour: string;
  alpha: number;
}

export interface OverlayPart {
  lines?: readonly LineSet[];
  triangles?: readonly TriangleSet[];
  labels?: readonly SceneLabel[];
}

export const OVERLAY_LAYER = 'result-overlay';

const VERT = `#version 300 es
uniform mat4 u_matrix;
uniform float u_bias;
in vec3 a_pos;
in vec4 a_color;
out vec4 v_color;
void main() {
  gl_Position = u_matrix * vec4(a_pos, 1.0);
  gl_Position.z -= u_bias * gl_Position.w;
  v_color = a_color;
}`;

const FRAG = `#version 300 es
precision highp float;
in vec4 v_color;
out vec4 frag;
void main() {
  frag = vec4(v_color.rgb * v_color.a, v_color.a);
}`;

/** Parses #rgb, #rrggbb and rgba() into 0..1 floats. */
export function parseColour(css: string, alpha = 1): [number, number, number, number] {
  const s = css.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].replace(/./g, (c) => c + c) : hex[1];
    const n = parseInt(h, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, alpha];
  }
  const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)$/.exec(s);
  if (m) return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255, (m[4] === undefined ? 1 : Number(m[4])) * alpha];
  return [0.5, 0.5, 0.5, alpha];
}

interface Buffers {
  lines: WebGLBuffer;
  tris: WebGLBuffer;
  lineCount: number;
  triCount: number;
}

export class Overlay3D implements CustomLayerInterface {
  readonly id = OVERLAY_LAYER;
  readonly type = 'custom' as const;
  readonly renderingMode = '3d' as const;

  private readonly parts = new Map<string, OverlayPart>();
  private origin: { x: number; y: number } | null = null;
  private dirty = true;
  private map: MlMap | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private buffers: Buffers | null = null;
  private readonly labelBox: HTMLDivElement;
  private labelEls: { el: HTMLDivElement; label: SceneLabel }[] = [];
  private labelsDirty = true;
  /** Screen edges covered by panels: labels are kept inside the open part of the map. */
  private clear = { top: 0, right: 0, bottom: 0, left: 0 };

  constructor(container: HTMLElement) {
    this.labelBox = document.createElement('div');
    this.labelBox.className = 'scene-labels';
    this.labelBox.setAttribute('aria-hidden', 'true');
    container.appendChild(this.labelBox);
  }

  /** Replaces what one named part draws; an empty part clears it. */
  set(key: string, part: OverlayPart | null): void {
    if (part && (part.lines?.length || part.triangles?.length || part.labels?.length)) this.parts.set(key, part);
    else if (this.parts.has(key)) this.parts.delete(key);
    else return;
    this.dirty = true;
    this.labelsDirty = true;
    this.map?.triggerRepaint();
  }

  destroy(): void {
    this.labelBox.remove();
  }

  setClear(p: { top: number; right: number; bottom: number; left: number }): void {
    this.clear = p;
    this.map?.triggerRepaint();
  }

  onAdd(map: MlMap, gl: WebGL2RenderingContext): void {
    this.map = map;
    if (this.gl !== gl || !this.program) {
      this.gl = gl;
      this.program = this.compile(gl);
      this.buffers = { lines: gl.createBuffer(), tris: gl.createBuffer(), lineCount: 0, triCount: 0 };
    }
    this.dirty = true;
    this.labelsDirty = true;
  }

  onRemove(): void {
    // Buffers and program are kept: the same context comes back when the theme swaps the style.
    for (const l of this.labelEls) l.el.style.visibility = 'hidden';
  }

  render(gl: WebGL2RenderingContext, options: CustomRenderMethodInput): void {
    const map = this.map;
    if (!map || !this.program || !this.buffers) return;
    if (this.dirty) this.upload(gl);
    const matrix = this.matrix(options.modelViewProjectionMatrix as ArrayLike<number>, map);
    if (matrix && (this.buffers.lineCount || this.buffers.triCount)) {
      gl.useProgram(this.program);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.program, 'u_matrix'), false, new Float32Array(matrix));
      const pos = gl.getAttribLocation(this.program, 'a_pos');
      const col = gl.getAttribLocation(this.program, 'a_color');
      const bias = gl.getUniformLocation(this.program, 'u_bias');
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(false);
      const draw = (buffer: WebGLBuffer, count: number, mode: number, b: number) => {
        if (!count) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.enableVertexAttribArray(pos);
        gl.vertexAttribPointer(pos, 3, gl.FLOAT, false, 28, 0);
        gl.enableVertexAttribArray(col);
        gl.vertexAttribPointer(col, 4, gl.FLOAT, false, 28, 12);
        gl.uniform1f(bias, b);
        gl.drawArrays(mode, 0, count);
      };
      draw(this.buffers.tris, this.buffers.triCount, gl.TRIANGLES, 0);
      draw(this.buffers.lines, this.buffers.lineCount, gl.LINES, 0.00004);
      gl.disableVertexAttribArray(pos);
      gl.disableVertexAttribArray(col);
    }
    this.placeLabels(matrix, map);
  }

  private compile(gl: WebGL2RenderingContext): WebGLProgram {
    const shader = (type: number, src: string) => {
      const s = gl.createShader(type) as WebGLShader;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    return p;
  }

  private upload(gl: WebGL2RenderingContext): void {
    this.dirty = false;
    const buffers = this.buffers;
    if (!buffers) return;
    const lines: number[] = [];
    const tris: number[] = [];
    let origin = this.origin;
    const push = (out: number[], p: P3, c: [number, number, number, number]) => {
      const m = MercatorCoordinate.fromLngLat([p[0], p[1]]);
      if (!origin) origin = { x: m.x, y: m.y };
      out.push(m.x - origin.x, m.y - origin.y, p[2], c[0], c[1], c[2], c[3]);
    };
    for (const part of this.parts.values()) {
      for (const set of part.triangles ?? []) {
        const c = parseColour(set.colour, set.alpha);
        for (const t of set.triangles) for (const p of t) push(tris, p, c);
      }
      for (const set of part.lines ?? []) {
        const c = parseColour(set.colour, set.alpha ?? 1);
        for (const s of set.segments) {
          push(lines, s.a, c);
          push(lines, s.b, c);
        }
      }
    }
    this.origin = origin;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.lines);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lines), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.tris);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(tris), gl.DYNAMIC_DRAW);
    buffers.lineCount = lines.length / 7;
    buffers.triCount = tris.length / 7;
  }

  /** The camera matrix for positions relative to the origin, in mercator units (x, y) and metres (z). */
  private matrix(mvp: ArrayLike<number>, map: MlMap): number[] | null {
    if (!this.origin) return null;
    const w = 512 * 2 ** map.getZoom();
    const ox = this.origin.x * w;
    const oy = this.origin.y * w;
    const m = Array.from(mvp);
    // M = mvp * translate(ox, oy, 0) * scale(w, w, 1), column-major.
    const out = m.slice();
    for (let r = 0; r < 4; r++) {
      out[12 + r] = m[r] * ox + m[4 + r] * oy + m[12 + r];
      out[r] = m[r] * w;
      out[4 + r] = m[4 + r] * w;
    }
    return out;
  }

  private placeLabels(matrix: number[] | null, map: MlMap): void {
    if (this.labelsDirty) {
      this.labelsDirty = false;
      this.labelBox.replaceChildren();
      this.labelEls = [];
      for (const part of this.parts.values()) {
        for (const label of part.labels ?? []) {
          const el = document.createElement('div');
          el.className = `scene-label is-${label.tone}${label.place === 'centre' ? ' is-centred' : ''}`;
          el.textContent = label.text;
          this.labelBox.appendChild(el);
          this.labelEls.push({ el, label });
        }
      }
      // Road names give way to the rule labels when they would overlap.
      this.labelEls.sort((x, y) => Number(x.label.tone === 'road') - Number(y.label.tone === 'road'));
    }
    if (!this.labelEls.length) return;
    const canvas = map.getCanvas();
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
    for (const { el, label } of this.labelEls) {
      if (!matrix || !this.origin) {
        el.style.visibility = 'hidden';
        continue;
      }
      const m = MercatorCoordinate.fromLngLat([label.at[0], label.at[1]]);
      const x = m.x - this.origin.x;
      const y = m.y - this.origin.y;
      const z = label.at[2];
      const cw = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
      if (cw <= 0) {
        el.style.visibility = 'hidden';
        continue;
      }
      const cx = (matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12]) / cw;
      const cy = (matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]) / cw;
      let sx = ((cx + 1) / 2) * width;
      const sy = ((1 - cy) / 2) * height;
      const off = sx < -200 || sx > width + 200 || sy < -100 || sy > height + 100;
      // Keep the label inside the part of the map no panel covers.
      const half = el.offsetWidth / 2 + 8;
      const lo = this.clear.left + half;
      // The map tools float just inside the right edge of the open map.
      const hi = width - this.clear.right - 60 - half;
      if (lo < hi) sx = Math.min(hi, Math.max(lo, sx));
      // A label that would cover one already placed is left out, so none is unreadable.
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const top = label.place === 'centre' ? sy - h / 2 : sy - h;
      const box = { x0: sx - w / 2, y0: top, x1: sx + w / 2, y1: top + h };
      const hit = placed.some((b) => box.x0 < b.x1 && b.x0 < box.x1 && box.y0 < b.y1 && b.y0 < box.y1);
      if (!off && !hit) placed.push(box);
      el.style.visibility = off || hit ? 'hidden' : 'visible';
      el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
    }
  }
}
