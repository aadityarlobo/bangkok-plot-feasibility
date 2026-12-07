// Wavefront OBJ writer: one named object and group per floor, each part a closed prism (walls plus
// triangulated caps, holes included) with outward-facing triangles. The plot, setback line, planted ground
// and fire lane are closed polylines (l) on the ground; the allowed space is its own object.
// OBJ has no units or up-axis: the header says metres and z up (in Blender's importer, set Up to Z).

import { STATUS_SENTENCE, TOOL_NAME, num, type ExportModel, type Part } from './model';
import { triangulate } from './triangulate';

class Obj {
  lines: string[] = [];
  private n = 0;
  vertex(x: number, y: number, z: number): number {
    this.lines.push(`v ${num(x)} ${num(y)} ${num(z)}`);
    this.n += 1;
    return this.n;
  }
}

/** Writes one part as a closed prism from base to top. */
function prism(o: Obj, part: Part, base: number, top: number): void {
  const bottom: number[] = [];
  const upper: number[] = [];
  for (const ring of part) for (const p of ring) bottom.push(o.vertex(p[0], p[1], base));
  for (const ring of part) for (const p of ring) upper.push(o.vertex(p[0], p[1], top));
  const faces: string[] = [];
  for (const [a, b, c] of triangulate(part)) {
    faces.push(`f ${upper[a]} ${upper[b]} ${upper[c]}`);
    faces.push(`f ${bottom[c]} ${bottom[b]} ${bottom[a]}`);
  }
  // Walls: outer rings run counter-clockwise and holes clockwise, so each edge's right side is outside.
  let start = 0;
  for (const ring of part) {
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const a = start + i;
      const b = start + ((i + 1) % n);
      faces.push(`f ${bottom[a]} ${bottom[b]} ${upper[b]}`);
      faces.push(`f ${bottom[a]} ${upper[b]} ${upper[a]}`);
    }
    start += n;
  }
  o.lines.push(...faces);
}

function outlines(o: Obj, name: string, parts: Part[]): void {
  if (!parts.length) return;
  o.lines.push(`o ${name}`, `g ${name}`);
  for (const part of parts) {
    for (const ring of part) {
      const ids = ring.map((p) => o.vertex(p[0], p[1], 0));
      o.lines.push(`l ${[...ids, ids[0]].join(' ')}`);
    }
  }
}

export function writeObj(model: ExportModel): string {
  const o = new Obj();
  o.lines.push(...model.facts.map((f) => `# ${f.label}: ${f.value}`), `# ${TOOL_NAME}. ${STATUS_SENTENCE}`);
  const pad = Math.max(2, String(model.floors.length).length);
  for (const f of model.floors) {
    const name = `floor_${String(f.level).padStart(pad, '0')}`;
    o.lines.push(`o ${name}`, `g ${name}`, `# floor ${f.level}: ${num(f.base, 2)} m to ${num(f.top, 2)} m, ${f.area} sq m`);
    for (const part of f.parts) prism(o, part, f.base, f.top);
  }
  outlines(o, 'plot', [model.plot]);
  outlines(o, 'setback_line', model.setback);
  outlines(o, 'planted', model.planted);
  outlines(o, 'fire_lane', model.fireLane);
  if (model.allowed.length) {
    o.lines.push('o allowed_space', 'g allowed_space', '# the envelope the rules allow, by level; not a design');
    for (const l of model.allowed) for (const part of l.parts) prism(o, part, l.base, l.top);
  }
  // OBJ readers expect plain ASCII or UTF-8; names here are ASCII, comments may carry UTF-8.
  return `${o.lines.join('\n')}\n`;
}
