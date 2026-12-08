// What the model is asked, and the strict tool it answers through. The wording is the one measured in
// research/deed-reading.md (way B: the page for the fields and the drawing's box, then the drawing cut out).
// The 5.5 models refuse a forced tool_choice, so the tool is offered with tool_choice "auto" and the system
// line asks for it; a reply without the tool call counts as unreadable. No field asks for names or ID numbers.

export const SYSTEM =
  'You read Thai land documents (โฉนดที่ดิน, น.ส. 3 ก., survey plans) for a building feasibility tool. ' +
  'Always answer by calling the tool exactly once. Never copy names or ID numbers of people.';

const NUM_OR_NULL = { anyOf: [{ type: 'number' }, { type: 'null' }] };
const INT_OR_NULL = { anyOf: [{ type: 'integer' }, { type: 'null' }] };
const POINT = { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, required: ['x', 'y'], additionalProperties: false };
const BOX = {
  type: 'object',
  properties: { left: { type: 'number' }, top: { type: 'number' }, right: { type: 'number' }, bottom: { type: 'number' } },
  required: ['left', 'top', 'right', 'bottom'],
  additionalProperties: false,
};

const FIELDS = {
  is_land_document: { type: 'boolean', description: 'True for a Thai title deed, land certificate or survey plan.' },
  area_rai: INT_OR_NULL,
  area_ngan: INT_OR_NULL,
  area_wah: NUM_OR_NULL,
  scale_denominator: INT_OR_NULL,
};
const DRAWING = {
  drawing_found: { type: 'boolean' },
  corners: { type: 'array', items: POINT, description: "The plot's corners in order around the outline." },
  road_edge_start: INT_OR_NULL,
  north_turn_deg: NUM_OR_NULL,
  edge_lengths_m: { type: 'array', items: NUM_OR_NULL, description: 'Printed length of each edge, edge i from corner i to corner i+1; empty when none are printed.' },
};

const GUIDE_FIELDS =
  'area_rai, area_ngan, area_wah: the area written on the document as ไร่, งาน, ตารางวา (Thai digits are ๐๑๒๓๔๕๖๗๘๙; the numbers may be handwritten). ' +
  'The same area is often also written out in Thai words in brackets under the numbers (for example สิบสองไร่หนึ่งงานหกสิบเอ็ดตารางวา): read both and give the value they agree on; ' +
  'a fraction of a wah may be written as a small number over ๑๐. Null for any part you cannot read. ' +
  'scale_denominator: the scale of the plot drawing, from มาตราส่วน 1:N, give N. If two scales are printed, มาตราส่วนในระวาง is the map sheet\'s scale: give the other one, the drawing\'s.';

const GUIDE_DRAWING =
  'The plot drawing (รูปแผนที่) shows one plot outlined with a thick line, with round boundary marks (หมุดหลักเขต) at its corners. ' +
  'Thin lines around it are neighbouring plots and carry on past the corners: they are not the plot. A shaded strip with a road name is the road. ' +
  'List every corner of the thick plot outline where the boundary changes direction, in order around the plot, each once. ' +
  'Coordinates are fractions of the image as given: x from 0 at the left edge to 1 at the right edge, y from 0 at the top to 1 at the bottom. Give the centre of each boundary mark to three decimals. ' +
  'road_edge_start: the index of the corner where the plot edge that faces the road begins (that edge runs to the next corner); null if no road is drawn. ' +
  'north_turn_deg: the angle of the north arrow (น) measured clockwise from straight up on the image, from -180 to 180; null if none. ' +
  'edge_lengths_m: the lengths printed beside the plot edges, in metres, listed in the same order as the edges; an empty list when none are printed.';

function tool(props: Record<string, unknown>, description: string) {
  return {
    name: 'deed_reading',
    description,
    strict: true,
    input_schema: { type: 'object', properties: props, required: Object.keys(props), additionalProperties: false },
  };
}

export const TOOL_NAME = 'deed_reading';

/** Call 1 on a picture: the written fields and where the drawing is. */
export const PAGE = {
  tool: tool({ ...FIELDS, drawing_found: { type: 'boolean' }, drawing_box: BOX }, "The document's written fields and where its drawing is."),
  text:
    'Read this land document. ' +
    GUIDE_FIELDS +
    ' drawing_box: the box around the plot drawing (รูปแผนที่) including its scale line and north arrow, as fractions of the image (0 to 1, from the left and from the top).',
};

/** Call 2 on a picture: the drawing cut out at full sharpness. */
export const DRAWING_CALL = {
  tool: tool({ ...DRAWING, scale_denominator: INT_OR_NULL }, 'The plot drawing as read.'),
  text:
    'This is the plot drawing cut from a Thai land document. ' +
    GUIDE_DRAWING +
    " Also read scale_denominator, the drawing's scale from มาตราส่วน 1:N, if it is in the picture; if two are printed, มาตราส่วนในระวาง is the map sheet's scale: give the other one.",
};

/** One call on a PDF (the server cannot cut a PDF): everything, corners as fractions of the first page. */
export const PDF_CALL = {
  tool: tool({ ...FIELDS, ...DRAWING }, 'What the document shows.'),
  text: 'Read only the first page of this land document. ' + GUIDE_FIELDS + ' ' + GUIDE_DRAWING.replace('of the image as given', 'of the first page'),
};
