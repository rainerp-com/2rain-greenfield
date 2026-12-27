/** CODE-SCREEN-1: a yard drawn as a plan, on a record type a company invented.
 * Nothing in the platform's code names machines, bays or this drawing. */
import {
  LogicBlockDefinitionSchema,
  type LogicBlockDefinition,
} from '../../packages/canonical-model/src/index.js';

const NS = 'tenant.yard';
export const YARD = Object.freeze({
  list: `${NS}:surface.machine_list`,
  name: `${NS}:list_column.name`,
  state: `${NS}:list_column.state`,
  price: `${NS}:list_column.price`,
  back: `${NS}:list_column.back`,
});

export const YARD_BODY = [
  "const colour: { [state: string]: string } = { Free: '#1a7f37', 'On hire': '#0969da', 'In repair': '#bf3989' };",
  'const places: PictureNode[] = input.rows.map((row, at) => {',
  '  const late = row.back !== null && row.back < input.today;',
  '  return {',
  "    tag: 'a', record: row.record, class: 'place',",
  "    attributes: { 'aria-label': `${row.name ?? 'No name'}, ${row.state ?? 'no state'}${late ? ', late' : ''}` },",
  '    children: [',
  "      { tag: 'rect', attributes: { x: String((at % 4) * 25), y: String(Math.floor(at / 4) * 25), width: '22', height: '22', rx: '2', fill: colour[row.state ?? ''] ?? '#6e7781' } },",
  "      { tag: 'text', attributes: { x: String((at % 4) * 25 + 2), y: String(Math.floor(at / 4) * 25 + 12), 'font-size': '4', fill: '#fff' }, children: [row.name ?? ''] },",
  '    ],',
  '  };',
  '});',
  'return { yard: { children: [',
  "  { tag: 'svg', attributes: { viewBox: `0 0 100 ${String(Math.max(1, Math.ceil(input.rows.length / 4)) * 25)}`, role: 'img', 'aria-label': 'The yard' }, children: places },",
  "  { tag: 'p', children: input.hidden.map((column) => `${column.name} is not shown to you. `) },",
  "], rules: [{ class: 'place', when: 'hover', style: { opacity: '0.8' } }] } };",
].join('\n');

const row = (
  record: string,
  name: string,
  state: string,
  back: string | null = null,
) => ({ record, name, state, price: 12000, back });
export const YARD_ROWS = [
  row('m-1', 'Loader 1', 'Free'),
  row('m-2', 'Loader 2', 'Free'),
  row('m-3', 'Crane 3', 'On hire', '2027-03-09'),
  row('m-4', 'Mixer 4', 'In repair'),
];

export const yardBlock = (
  over: Partial<Record<string, unknown>> = {},
): LogicBlockDefinition =>
  LogicBlockDefinitionSchema.parse(yardBlockSource(over));

export const yardBlockSource = (
  over: Partial<Record<string, unknown>> = {},
) => ({
  logicBlockId: 'yard-plan',
  label: 'Yard plan',
  description:
    'Draws every machine as a place in the yard, coloured by where it stands.',
  inputs: [
    {
      key: 'rows',
      label: 'Machines',
      type: 'rows',
      columns: [
        { key: 'record', label: 'Machine', type: 'text' },
        { key: 'name', label: 'Name', type: 'text', optional: true },
        { key: 'state', label: 'State', type: 'text', optional: true },
        { key: 'price', label: 'Day price', type: 'integer', optional: true },
        { key: 'back', label: 'Back on', type: 'date', optional: true },
      ],
    },
    { key: 'today', label: 'Today', type: 'date' },
    {
      key: 'hidden',
      label: 'Columns not shown',
      type: 'rows',
      columns: [{ key: 'name', label: 'Name', type: 'text' }],
    },
  ],
  outputs: [{ key: 'yard', label: 'The yard', type: 'picture' }],
  body: YARD_BODY,
  draws: {
    surfaceId: YARD.list,
    rows: 'rows',
    columns: [
      { port: 'name', columnId: YARD.name },
      { port: 'state', columnId: YARD.state },
      { port: 'price', columnId: YARD.price, decimals: 2 },
      { port: 'back', columnId: YARD.back },
    ],
    today: 'today',
    notShown: 'hidden',
  },
  examples: [
    {
      label: 'Four machines',
      input: {
        rows: YARD_ROWS,
        today: '2027-03-10',
        hidden: [],
      },
      output: {
        yard: {
          links: ['m-1', 'm-2', 'm-3', 'm-4'],
          texts: ['Loader 1, Free', 'Crane 3, On hire, late', 'In repair'],
        },
      },
    },
    {
      label: 'An empty yard, a price not shown',
      input: { rows: [], today: '2027-03-10', hidden: [{ name: 'Day price' }] },
      output: {
        yard: { links: [], texts: ['Day price is not shown to you.'] },
      },
    },
  ],
  ...over,
});
