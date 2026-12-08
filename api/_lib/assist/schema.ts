// The one tool the assistant must call: a list of actions on the tool's inputs, and a short reply.
// Strict mode makes the model's output match this schema; the browser still checks every action again
// against the store's own bounds before anything changes (app/src/assist/validate.ts).

const DESIGN = { type: 'string', enum: ['A', 'B', 'C', 'D'] };

function action(type: string, description: string, props: Record<string, unknown> = {}) {
  return {
    type: 'object',
    description,
    properties: { type: { type: 'string', const: type }, ...props },
    required: ['type', ...Object.keys(props)],
    additionalProperties: false,
  };
}

export const ACTION_SCHEMAS = [
  action('building_type', 'Set the building type.', { value: { type: 'string', enum: ['condo', 'office'] } }),
  action('floor_height', 'Set the floor-to-floor height in metres (2.8 to 4.5).', { metres: { type: 'number' } }),
  action('bonus', 'Set the floor area bonus percent (0, 5, 10, 15 or 20) and how it is earned; "unchanged" keeps the current route.', {
    percent: { type: 'integer', enum: [0, 5, 10, 15, 20] },
    route: { type: 'string', enum: ['affordable', 'water', 'green', 'unchanged'] },
  }),
  action('deed_area_sqm', 'Set the area on the title deed in square metres.', { sqm: { type: 'number' } }),
  action('deed_area_thai', 'Set the area on the title deed in rai, ngan and square wah, exactly as said (do not convert).', {
    rai: { type: 'number' },
    ngan: { type: 'number' },
    wah: { type: 'number' },
  }),
  action('road_sides', 'Make or reshape the plot "from the road": frontage along the road and depth back from it, in metres. Null leaves one unchanged.', {
    frontage: { type: ['number', 'null'] },
    depth: { type: ['number', 'null'] },
  }),
  action('road_width', 'Set the legal width in metres of a road the plot faces, by its id in the context (R1, R2...).', {
    road: { type: 'string' },
    metres: { type: 'number' },
  }),
  action('edge_type', 'Set what a plot edge faces, by its number in the context (1, 2...). "auto" returns it to automatic.', {
    edge: { type: 'integer' },
    kind: { type: 'string', enum: ['road', 'neighbour', 'waterway', 'auto'] },
  }),
  action('choose_design', 'Show one of the designs.', { design: DESIGN }),
  action('compare', 'Compare the shown design with another design, or "off" to stop comparing.', { design: { type: 'string', enum: ['A', 'B', 'C', 'D', 'off'] } }),
  action('view', 'Switch the map to 2D or 3D.', { value: { type: 'string', enum: ['2d', '3d'] } }),
  action('theme', 'Switch to the light or dark look.', { value: { type: 'string', enum: ['light', 'dark'] } }),
  action('load_example', 'Load the example plot.'),
  action('clear_plot', 'Remove the plot.'),
];

export const TOOL_NAME = 'respond';

export const ASSIST_TOOL = {
  name: TOOL_NAME,
  description: 'Act on the feasibility tool and reply to the user. Always call this exactly once.',
  strict: true,
  input_schema: {
    type: 'object',
    properties: {
      actions: { type: 'array', items: { anyOf: ACTION_SCHEMAS }, description: 'Changes to make, in order. Empty when nothing should change.' },
      reply: { type: 'string', description: 'The answer to a question, or why nothing was done. Empty when the actions say it all.' },
    },
    required: ['actions', 'reply'],
    additionalProperties: false,
  },
};

/** The tool's input, checked for shape only: the browser checks each action in full. */
export function readToolInput(input: unknown): { actions: unknown[]; reply: string } | null {
  if (!input || typeof input !== 'object') return null;
  const o = input as { actions?: unknown; reply?: unknown };
  if (!Array.isArray(o.actions) || typeof o.reply !== 'string') return null;
  return { actions: o.actions.slice(0, 12), reply: o.reply.slice(0, 600) };
}
