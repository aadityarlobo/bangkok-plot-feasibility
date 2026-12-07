// A custom WebGL layer for what fill-extrusions cannot draw: crisp 3D edge lines of a set width in pixels
// (the steps of the allowed space, the floors and silhouette of a design), translucent planes (the height
// slope), and labels pinned to points in 3D. It shares MapLibre's depth buffer, so buildings hide what is
// behind them.
//
// Positions are kept relative to an origin near the plot and the origin is folded into the matrix in
// double precision, so lines a few centimetres apart do not shimmer in single-precision floats.
// Colours may be palette tokens ("--scene-space-edge"); they are resolved against the palette the map
// controller sets, so a theme change recolours the lines without the scene being rebuilt.

import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as MlMap } from 'maplibre-gl';
import { isToken, parseColour, type Palette } from './colours';
import type { P3, Segment } from './geometry';

export { parseColour } from './colours';

export type LabelTone = 'ink' | 'fail' | 'setback' | 'height' | 'area' | 'open' | 'road' | 'tag' | 'tag-compare';

export interface SceneLabel {
  at: P3;
  text: string;
  tone: LabelTone;
  /** Sits above its point (default) or centred on it. */
  place?: 'above' | 'centre';
}

export interface LineSet {
  segments: readonly Segment[];
  /** A palette token (--name) or a CSS colour (#rrggbb or rgba()). */
  colour: string;
  alpha?: number;
  /** Width in CSS pixels; default 1. */
  width?: number;
  /** Also drawn where something stands in front, at this share of `alpha` (to see one design inside another). */
  xray?: number;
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

// Lines are drawn as screen-space quads: each vertex carries its own end and the other end of the
// segment, and is pushed sideways by half the width in pixels.
const LINE_VERT = `#version 300 es
uniform mat4 u_matrix;
uniform float u_bias;
uniform vec2 u_viewport;
in vec3 a_pos;
in vec3 a_other;
in float a_side;
in float a_width;
in vec4 a_color;
out vec4 v_color;
void main() {
  vec4 p = u_matrix * vec4(a_pos, 1.0);
  vec4 o = u_matrix * vec4(a_other, 1.0);
  vec2 half_vp = u_viewport * 0.5;
  vec2 ps = p.xy / p.w * half_vp;
  vec2 os = o.xy / max(o.w, 1e-6) * half_vp;
  vec2 d = os - ps;
  float len = length(d);
  vec2 dir = len > 1e-4 ? d / len : vec2(1.0, 0.0);
  vec2 n = vec2(-dir.y, dir.x);
  p.xy += n * a_side * a_width * 0.5 / half_vp * p.w;
  p.z -= u_bias * p.w;
  gl_Position = p;
  v_color = a_color;
}`;

const TRI_VERT = `#version 300 es
uniform mat4 u_matrix;
in vec3 a_pos;
in vec4 a_color;
out vec4 v_color;
void main() {
  gl_Position = u_matrix * vec4(a_pos, 1.0);
  v_color = a_color;
}`;

const FRAG = `#version 300 es
precision highp float;
in vec4 v_color;
out vec4 frag;
void main() {
  frag = vec4(v_color.rgb * v_color.a, v_color.a);
}`;

/** Floats per line vertex: pos 3, other 3, side 1, width 1, colour 4. */
const LINE_STRIDE = 12;
const TRI_STRIDE = 7;

/** Inline looks for the letter tags over designs; the other tones are styled in map.css. */
const TAG_STYLE: Partial<Record<LabelTone, Partial<CSSStyleDeclaration>>> = {
  tag: { background: 'var(--accent)', color: 'var(--accent-ink)', boxShadow: '0 0 0 1.5px var(--accent-ink), 0 2px 8px rgba(0, 0, 0, 0.2)', fontSize: '13px', fontWeight: '700', padding: '2px 9px' },
  'tag-compare': { background: 'var(--glass-bg-solid)', color: 'var(--ink)', boxShadow: '0 0 0 2px #4f86c2, 0 2px 8px rgba(0, 0, 0, 0.2)', fontSize: '13px', fontWeight: '700', padding: '2px 9px' },
};

interface Programs {
  line: WebGLProgram;
  tri: WebGLProgram;
}

interface Buffers {
  lines: WebGLBuffer;
  xray: WebGLBuffer;
  tris: WebGLBuffer;
  lineCount: number;
  xrayCount: number;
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
  private programs: Programs | null = null;
  private buffers: Buffers | null = null;
  private palette: Palette | null = null;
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
    if (part && (part.lines?.length || part.triangles?.length || part.labels?.length)) {
      const prev = this.parts.get(key);
      this.parts.set(key, part);
      // Labels are DOM nodes: rebuild them only when they changed.
      if (!prev || !sameLabels(prev.labels, part.labels)) this.labelsDirty = true;
    } else if (this.parts.has(key)) {
      if (this.parts.get(key)?.labels?.length) this.labelsDirty = true;
      this.parts.delete(key);
    } else return;
    this.dirty = true;
    this.map?.triggerRepaint();
  }

  /** The colours tokens resolve to; set again on every step of a theme change. */
  setPalette(p: Palette): void {
    this.palette = p;
    this.dirty = true;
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
    if (this.gl !== gl || !this.programs) {
      this.gl = gl;
      this.programs = { line: this.compile(gl, LINE_VERT), tri: this.compile(gl, TRI_VERT) };
      this.buffers = { lines: gl.createBuffer(), xray: gl.createBuffer(), tris: gl.createBuffer(), lineCount: 0, xrayCount: 0, triCount: 0 };
    }
    this.dirty = true;
    this.labelsDirty = true;
  }

  onRemove(): void {
    for (const l of this.labelEls) l.el.style.visibility = 'hidden';
  }

  render(gl: WebGL2RenderingContext, options: CustomRenderMethodInput): void {
    const map = this.map;
    if (!map || !this.programs || !this.buffers) return;
    if (this.dirty) this.upload(gl);
    const matrix = this.matrix(options.modelViewProjectionMatrix as ArrayLike<number>, map);
    if (matrix && (this.buffers.lineCount || this.buffers.triCount || this.buffers.xrayCount)) {
      const m = new Float32Array(matrix);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      if (this.buffers.triCount) {
        const p = this.programs.tri;
        gl.useProgram(p);
        gl.uniformMatrix4fv(gl.getUniformLocation(p, 'u_matrix'), false, m);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.tris);
        const attrs = [this.attr(gl, p, 'a_pos', 3, TRI_STRIDE, 0), this.attr(gl, p, 'a_color', 4, TRI_STRIDE, 3)];
        gl.drawArrays(gl.TRIANGLES, 0, this.buffers.triCount);
        for (const a of attrs) if (a >= 0) gl.disableVertexAttribArray(a);
      }
      const p = this.programs.line;
      gl.useProgram(p);
      gl.uniformMatrix4fv(gl.getUniformLocation(p, 'u_matrix'), false, m);
      gl.uniform1f(gl.getUniformLocation(p, 'u_bias'), 0.00004);
      gl.uniform2f(gl.getUniformLocation(p, 'u_viewport'), gl.drawingBufferWidth, gl.drawingBufferHeight);
      const lines = (buffer: WebGLBuffer, count: number) => {
        if (!count) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        const attrs = [
          this.attr(gl, p, 'a_pos', 3, LINE_STRIDE, 0),
          this.attr(gl, p, 'a_other', 3, LINE_STRIDE, 3),
          this.attr(gl, p, 'a_side', 1, LINE_STRIDE, 6),
          this.attr(gl, p, 'a_width', 1, LINE_STRIDE, 7),
          this.attr(gl, p, 'a_color', 4, LINE_STRIDE, 8),
        ];
        gl.drawArrays(gl.TRIANGLES, 0, count);
        for (const a of attrs) if (a >= 0) gl.disableVertexAttribArray(a);
      };
      // Hidden parts first, faint and through everything; then the visible lines on top.
      gl.disable(gl.DEPTH_TEST);
      lines(this.buffers.xray, this.buffers.xrayCount);
      gl.enable(gl.DEPTH_TEST);
      lines(this.buffers.lines, this.buffers.lineCount);
    }
    this.placeLabels(matrix, map);
  }

  private attr(gl: WebGL2RenderingContext, p: WebGLProgram, name: string, size: number, stride: number, offset: number): number {
    const loc = gl.getAttribLocation(p, name);
    if (loc < 0) return loc;
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride * 4, offset * 4);
    return loc;
  }

  private compile(gl: WebGL2RenderingContext, vert: string): WebGLProgram {
    const shader = (type: number, src: string) => {
      const s = gl.createShader(type) as WebGLShader;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, vert));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    return p;
  }

  private colour(c: string, alpha: number): [number, number, number, number] {
    const css = isToken(c) ? (this.palette?.[c] ?? '#808080') : c;
    return parseColour(css, alpha);
  }

  private upload(gl: WebGL2RenderingContext): void {
    this.dirty = false;
    const buffers = this.buffers;
    if (!buffers) return;
    let origin = this.origin;
    const local = (p: P3): [number, number, number] => {
      const m = MercatorCoordinate.fromLngLat([p[0], p[1]]);
      if (!origin) origin = { x: m.x, y: m.y };
      return [m.x - origin.x, m.y - origin.y, p[2]];
    };
    let nLines = 0;
    let nX = 0;
    let nTris = 0;
    for (const part of this.parts.values()) {
      for (const set of part.triangles ?? []) nTris += set.triangles.length * 3;
      for (const set of part.lines ?? []) {
        nLines += set.segments.length * 6;
        if (set.xray) nX += set.segments.length * 6;
      }
    }
    const lines = new Float32Array(nLines * LINE_STRIDE);
    const xray = new Float32Array(nX * LINE_STRIDE);
    const tris = new Float32Array(nTris * TRI_STRIDE);
    let li = 0;
    let xi = 0;
    let ti = 0;
    for (const part of this.parts.values()) {
      for (const set of part.triangles ?? []) {
        const c = this.colour(set.colour, set.alpha);
        for (const t of set.triangles) {
          for (const p of t) {
            tris.set(local(p), ti);
            tris.set(c, ti + 3);
            ti += TRI_STRIDE;
          }
        }
      }
      for (const set of part.lines ?? []) {
        const c = this.colour(set.colour, set.alpha ?? 1);
        const cx = set.xray ? this.colour(set.colour, (set.alpha ?? 1) * set.xray) : null;
        const w = (set.width ?? 1) * (window.devicePixelRatio || 1);
        for (const s of set.segments) {
          const a = local(s.a);
          const b = local(s.b);
          // Two triangles: (a,+) (a,-) (b,+) and (b,+) (a,-) (b,-). The side flips at b, whose "other" is a.
          const quad = (out: Float32Array, i: number, col: number[]): number => {
            const put = (p: number[], o: number[], side: number) => {
              out.set(p, i);
              out.set(o, i + 3);
              out[i + 6] = side;
              out[i + 7] = w;
              out.set(col, i + 8);
              i += LINE_STRIDE;
            };
            put(a, b, 1);
            put(a, b, -1);
            put(b, a, -1);
            put(b, a, -1);
            put(a, b, -1);
            put(b, a, 1);
            return i;
          };
          li = quad(lines, li, c);
          if (cx) xi = quad(xray, xi, cx);
        }
      }
    }
    this.origin = origin;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.lines);
    gl.bufferData(gl.ARRAY_BUFFER, lines, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.xray);
    gl.bufferData(gl.ARRAY_BUFFER, xray, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.tris);
    gl.bufferData(gl.ARRAY_BUFFER, tris, gl.DYNAMIC_DRAW);
    buffers.xrayCount = nX;
    buffers.lineCount = nLines;
    buffers.triCount = nTris;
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
          const look = TAG_STYLE[label.tone];
          if (look) Object.assign(el.style, look);
          el.textContent = label.text;
          this.labelBox.appendChild(el);
          this.labelEls.push({ el, label });
        }
      }
      // Letter tags first, then rule labels; road names give way to both when they would overlap.
      const rank = (l: SceneLabel) => (l.tone === 'tag' || l.tone === 'tag-compare' ? 0 : l.tone === 'road' ? 2 : 1);
      this.labelEls.sort((x, y) => rank(x.label) - rank(y.label));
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

function sameLabels(a: readonly SceneLabel[] | undefined, b: readonly SceneLabel[] | undefined): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((x, i) => x.text === b[i].text && x.tone === b[i].tone && x.place === b[i].place && x.at[0] === b[i].at[0] && x.at[1] === b[i].at[1] && x.at[2] === b[i].at[2]);
}
