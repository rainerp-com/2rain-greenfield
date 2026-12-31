/**
 * BLOCKS-PROOF-1 (i), (j), (k): a cooper's workshop, set up through Customize
 * alone. Casks are quoted, built in parts and finished; people clock in on a
 * part, and a task is given to whom the company's own score puts first. Drafts
 * only, no database. Every word is a test case only (rule 17).
 */
import { timeEntriesChange } from '../../packages/customization/src/index.js';
import { LogicBlockDefinitionSchema } from '../../packages/canonical-model/src/index.js';
import { timeFigureId } from '../../packages/canonical-model/src/time-source.js';
import {
  cad,
  formula,
  hours,
  named,
  stages,
  total,
  worked,
} from './blocks-proof-parts.js';
import { N, entity, field, relation } from './proof-names.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const KIND = 'custom_cask_kinds';
export const CASK = 'custom_casks';
export const PART = 'custom_cask_parts';
export const COOPER = 'custom_coopers';
export const TASK = 'custom_cask_tasks';
const query = (type: string) => `${N}query.${type}_list`;

export const SHOP_STEPS: readonly Step[] = [
  {
    name: 'Kinds, casks and their parts',
    draft: () =>
      set([
        recordType('Cask kinds', [named]),
        recordType('Casks', [
          named,
          hours('Quoted hours'),
          cad('Quoted material'),
        ]),
        link(entity(CASK), 'Kind', entity(KIND)),
        stages(
          CASK,
          ['Quote', 'Agreed', 'Finished'],
          [
            ['Agree', 'Quote', 'Agreed'],
            ['Finish', 'Agreed', 'Finished'],
          ],
        ),
        recordType('Cask parts', [
          named,
          hours('Planned hours'),
          cad('Cost of an hour', { required: true }),
          cad('Planned material'),
          cad('Planned cost'),
          cad('Material so far', { required: true }),
          { label: 'Done percent', type: 'decimal', scale: 0 },
        ]),
        link(entity(PART), 'Cask', entity(CASK)),
      ]),
  },
  {
    name: 'People clock in on a part',
    draft: (authored) =>
      timeEntriesChange(authored as never, { entityId: entity(PART) }),
  },
  {
    name: 'The hours clocked on a part',
    draft: () =>
      worked(PART, {
        kind: 'total',
        label: 'Hours so far',
        source: { kind: 'timeEntries' },
        operator: 'sum',
        scale: 2,
      }),
  },
  formula(
    PART,
    'Planned cost',
    '=[Planned hours] * [Cost of an hour] + [Planned material]',
    `${PART}_planned_cost`,
  ),
  formula(
    PART,
    'Cost so far',
    '=[Hours so far] * [Cost of an hour] + [Material so far]',
  ),
  // Nothing done yet: the plan stands. Else the cost so far, by how much of
  // the work it paid for.
  formula(
    PART,
    'Expected in the end',
    '=IF([Done percent] > 0, [Cost so far] * 100 / [Done percent], [Planned cost])',
  ),
  {
    name: 'What the parts of a cask come to',
    draft: () =>
      set(
        (
          [
            ['Hours', 'hours_so_far'],
            ['Planned', 'planned_cost'],
            ['Material', 'material_so_far'],
          ] as const
        ).map(([label, of]) =>
          total(CASK, label, `${PART}_cask`, field(`${PART}_${of}`)),
        ),
      ),
  },
  {
    name: 'People and tasks',
    draft: () =>
      set([
        recordType('Coopers', [
          named,
          { label: 'Can do', type: 'choice', options: ['Staves', 'Hoops'] },
          { label: 'Years', type: 'number' },
          { label: 'Away until', type: 'date' },
        ]),
        recordType('Cask tasks', [
          named,
          { label: 'Needs', type: 'choice', options: ['Staves', 'Hoops'] },
          { label: 'On', type: 'date' },
        ]),
        link(entity(TASK), 'Given to', entity(COOPER), false),
      ]),
  },
];

const text = (key: string, label: string) => ({ key, label, type: 'text' });
const number = (key: string, label: string) => ({
  key,
  label,
  type: 'integer',
});
const date = (key: string, label: string) => ({ key, label, type: 'date' });
/** The company's own words for whom to ask first: 50 for the skill, 5 for each
 * year up to six, 20 less for each task on that day, and nobody who is away. */
export const SCORE = LogicBlockDefinitionSchema.parse({
  logicBlockId: 'whom-to-ask',
  label: 'Whom to ask for a task',
  description:
    '50 for the skill, 5 for each year up to six, 20 less for each task that day. Who is away is not named.',
  inputs: [
    { ...text('task', 'Task'), optional: true },
    {
      key: 'tasks',
      label: 'Tasks',
      type: 'rows',
      columns: [
        text('id', 'Task'),
        { ...text('needs', 'Needs'), optional: true },
        { ...date('on', 'On'), optional: true },
        { ...text('who', 'Given to'), optional: true },
      ],
    },
    {
      key: 'people',
      label: 'Coopers',
      type: 'rows',
      columns: [
        text('id', 'Cooper'),
        { ...text('skill', 'Can do'), optional: true },
        { ...number('years', 'Years'), optional: true },
        { ...date('away', 'Away until'), optional: true },
      ],
    },
  ],
  outputs: [
    {
      key: 'best',
      label: 'Whom to ask',
      type: 'rows',
      columns: [
        text('person', 'Cooper'),
        number('score', 'Score'),
        text('why', 'Why'),
      ],
    },
  ],
  body: [
    'const task = input.tasks.find(({ id }) => id === input.task);',
    'if (!task) return { best: [] };',
    'const best = input.people.flatMap(({ id, skill, years, away }) => {',
    '  if (away !== null && task.on !== null && away >= task.on) return [];',
    '  const can = skill !== null && skill === task.needs ? 50 : 0;',
    '  const known = 5 * Math.min(years ?? 0, 6);',
    '  const busy = input.tasks.filter((one) => one.id !== task.id && one.who === id && one.on === task.on).length;',
    '  return [{ person: id, score: can + known - 20 * busy, why: `${String(can)} + ${String(known)} - ${String(20 * busy)}` }];',
    '});',
    'return { best: best.sort((a, b) => b.score - a.score) };',
  ].join('\n'),
  examples: [
    {
      label: 'The one who can and is free',
      input: {
        task: 't',
        tasks: [
          { id: 't', needs: 'Hoops', on: '2026-06-02', who: null },
          { id: 'u', needs: 'Hoops', on: '2026-06-02', who: 'a' },
        ],
        people: [
          { id: 'a', skill: 'Hoops', years: 2, away: null },
          { id: 'b', skill: 'Staves', years: 9, away: null },
        ],
      },
      output: {
        best: [
          { person: 'a', score: 40, why: '50 + 10 - 20' },
          { person: 'b', score: 30, why: '0 + 30 - 0' },
        ],
      },
    },
    {
      label: 'No task was chosen',
      input: { task: null, tasks: [], people: [] },
      output: { best: [] },
    },
  ],
  looksUp: {
    reads: [
      {
        port: 'tasks',
        from: { kind: 'records', queryId: query(TASK) },
        columns: [
          { key: 'id', itself: true },
          { key: 'needs', of: field(`${TASK}_needs`), as: 'label' },
          { key: 'on', of: field(`${TASK}_on`) },
          { key: 'who', of: relation(`${TASK}_given_to`) },
        ],
        most: 500,
      },
      {
        port: 'people',
        from: { kind: 'records', queryId: query(COOPER) },
        columns: [
          { key: 'id', itself: true },
          { key: 'skill', of: field(`${COOPER}_can_do`), as: 'label' },
          { key: 'years', of: field(`${COOPER}_years`) },
          { key: 'away', of: field(`${COOPER}_away_until`) },
        ],
        most: 500,
      },
    ],
    asks: [{ port: 'task', start: { kind: 'empty' }, recordOf: entity(TASK) }],
    gives: {
      kind: 'rows',
      port: 'best',
      row: 'One cooper',
      columns: [
        { key: 'person', value: { kind: 'record', typeId: entity(COOPER) } },
        { key: 'score', value: { kind: 'count', unit: 'points' } },
        { key: 'why', value: { kind: 'text' } },
      ],
      standsFor: 'person',
    },
  },
});
const SAID =
  'const said = (cents: number) => { const all = String(cents); const long = all.length < 3 ? "0".repeat(3 - all.length) + all : all; return `${long.slice(0, -2)}.${long.slice(-2)}`; };';
/** The hours clocked on a part, as the clock tells them beside each. */
const CLOCKED = { key: 'hours', of: timeFigureId(entity(PART)), decimals: 2 };
const stage = (name: string) => [
  {
    of: `${N}derived_state_field.machine.${CASK}`,
    value: `${N}state.${CASK}_${name}`,
  },
];
/** Quotes that ask a fifth less than finished casks of the same kind took. */
export const LOW = LogicBlockDefinitionSchema.parse({
  logicBlockId: 'low-quotes',
  label: 'Quotes beside finished casks',
  description:
    'A quote that asks less than four fifths of the hours or the material that finished casks of its kind took on average.',
  inputs: [
    {
      key: 'quotes',
      label: 'Quotes',
      type: 'rows',
      columns: [
        text('id', 'Cask'),
        { ...text('kind', 'Kind'), optional: true },
        { ...number('hours', 'Quoted hours'), optional: true },
        { ...number('material', 'Quoted material'), optional: true },
      ],
    },
    {
      key: 'done',
      label: 'Finished casks',
      type: 'rows',
      columns: [
        text('id', 'Cask'),
        { ...text('kind', 'Kind'), optional: true },
      ],
    },
    {
      key: 'parts',
      label: 'Parts',
      type: 'rows',
      columns: [
        { ...text('cask', 'Cask'), optional: true },
        { ...number('hours', 'Hours'), optional: true },
        { ...number('material', 'Material'), optional: true },
      ],
    },
  ],
  outputs: [
    {
      key: 'low',
      label: 'Low quotes',
      type: 'rows',
      columns: [
        text('cask', 'Cask'),
        text('what', 'What looks too little'),
        number('casks', 'Finished casks'),
      ],
    },
  ],
  body: [
    SAID,
    'return { low: input.quotes.flatMap(({ id, kind, hours, material }) => {',
    '  const same = input.done.filter((one) => one.kind !== null && one.kind === kind);',
    '  if (!same.length) return [];',
    '  const theirs = input.parts.filter(({ cask }) => same.some((one) => one.id === cask));',
    '  const usual = (of: (one: (typeof theirs)[number]) => number | null) => Math.round(theirs.reduce((all, one) => all + (of(one) ?? 0), 0) / same.length);',
    '  const usualHours = usual((one) => one.hours);',
    '  const usualMaterial = usual((one) => one.material);',
    '  const told: string[] = [];',
    '  if (hours !== null && hours * 5 < usualHours * 4) told.push(`${said(hours)} hours, usually ${said(usualHours)}`);',
    '  if (material !== null && material * 5 < usualMaterial * 4) told.push(`material ${said(material)}, usually ${said(usualMaterial)}`);',
    '  return told.length ? [{ cask: id, what: told.join("; "), casks: same.length }] : [];',
    '}) };',
  ].join('\n'),
  examples: [
    {
      label: 'Hours too few, material enough',
      input: {
        quotes: [{ id: 'a', kind: 'k', hours: 700, material: 9000 }],
        done: [
          { id: 'x', kind: 'k' },
          { id: 'y', kind: 'k' },
          { id: 'z', kind: 'other' },
        ],
        parts: [
          { cask: 'x', hours: 800, material: 10000 },
          { cask: 'y', hours: 700, material: 10000 },
          { cask: 'y', hours: 500, material: 0 },
          { cask: 'z', hours: 9900, material: 0 },
        ],
      },
      output: {
        low: [{ cask: 'a', what: '7.00 hours, usually 10.00', casks: 2 }],
      },
    },
  ],
  looksUp: {
    reads: [
      {
        port: 'quotes',
        from: { kind: 'records', queryId: query(CASK) },
        columns: [
          { key: 'id', itself: true },
          { key: 'kind', of: relation(`${CASK}_kind`) },
          { key: 'hours', of: field(`${CASK}_quoted_hours`), decimals: 2 },
          {
            key: 'material',
            of: field(`${CASK}_quoted_material`),
            decimals: 2,
          },
        ],
        only: stage('quote'),
        most: 500,
      },
      {
        port: 'done',
        from: { kind: 'records', queryId: query(CASK) },
        columns: [
          { key: 'id', itself: true },
          { key: 'kind', of: relation(`${CASK}_kind`) },
        ],
        only: stage('finished'),
        most: 500,
      },
      {
        port: 'parts',
        from: { kind: 'records', queryId: query(PART) },
        columns: [
          { key: 'cask', of: relation(`${PART}_cask`) },
          CLOCKED,
          {
            key: 'material',
            of: field(`${PART}_material_so_far`),
            decimals: 2,
          },
        ],
        most: 2000,
      },
    ],
    gives: {
      kind: 'rows',
      port: 'low',
      row: 'One quote',
      columns: [
        { key: 'cask', value: { kind: 'record', typeId: entity(CASK) } },
        { key: 'what', value: { kind: 'text' } },
        { key: 'casks', value: { kind: 'count', unit: 'casks' } },
      ],
      standsFor: 'cask',
    },
  },
});
const STORED = [
  ['planned', 'Planned cost', 'planned_cost'],
  ['rate', 'Cost of an hour', 'cost_of_an_hour'],
  ['material', 'Material so far', 'material_so_far'],
] as const;
const FIGURES = [
  ['planned', 'Planned cost'],
  ['far', 'Cost so far'],
  ['end', 'Expected in the end'],
] as const;
/** The casks in work beside each other: planned, spent, and what each is
 * expected to cost in the end, added up over its parts. */
export const SIDE = LogicBlockDefinitionSchema.parse({
  logicBlockId: 'casks-side-by-side',
  label: 'Casks beside each other',
  description:
    'Adds up the parts of each agreed cask: planned cost, cost so far, expected cost in the end, and how far that is over the plan.',
  inputs: [
    {
      key: 'casks',
      label: 'Casks',
      type: 'rows',
      columns: [text('id', 'Cask')],
    },
    {
      key: 'parts',
      label: 'Parts',
      type: 'rows',
      columns: [
        { ...text('cask', 'Cask'), optional: true },
        ...[
          ...STORED,
          ['hours', 'Hours'] as const,
          ['done', 'Done percent'] as const,
        ].map(([key, label]) => ({ ...number(key, label), optional: true })),
      ],
    },
  ],
  outputs: [
    {
      key: 'side',
      label: 'Casks',
      type: 'rows',
      columns: [
        text('cask', 'Cask'),
        ...FIGURES.map(([key, label]) => number(key, label)),
        number('over', 'Over the plan'),
      ],
    },
  ],
  body: [
    'return { side: input.casks.map(({ id }) => {',
    '  let planned = 0, far = 0, end = 0;',
    '  for (const one of input.parts) if (one.cask === id) {',
    '    const plan = one.planned ?? 0;',
    '    const spent = Math.round(((one.hours ?? 0) * (one.rate ?? 0)) / 100) + (one.material ?? 0);',
    '    planned += plan; far += spent;',
    '    end += one.done ? Math.round((spent * 100) / one.done) : plan;',
    '  }',
    '  return { cask: id, planned, far, end, over: end - planned };',
    '}).sort((a, b) => b.over - a.over) };',
  ].join('\n'),
  examples: [
    {
      label: 'One over by 100.00',
      input: {
        casks: [{ id: 'a' }],
        parts: [
          {
            cask: 'a',
            planned: 40000,
            rate: 4000,
            material: 5000,
            hours: 500,
            done: 50,
          },
          {
            cask: 'a',
            planned: 10000,
            rate: 4000,
            material: 0,
            hours: null,
            done: 0,
          },
          { cask: 'b', planned: 1, rate: 1, material: 1, hours: 1, done: 1 },
        ],
      },
      output: {
        side: [
          { cask: 'a', planned: 50000, far: 25000, end: 60000, over: 10000 },
        ],
      },
    },
  ],
  looksUp: {
    reads: [
      {
        port: 'casks',
        from: { kind: 'records', queryId: query(CASK) },
        columns: [{ key: 'id', itself: true }],
        only: stage('agreed'),
        most: 500,
      },
      {
        port: 'parts',
        from: { kind: 'records', queryId: query(PART) },
        columns: [
          { key: 'cask', of: relation(`${PART}_cask`) },
          ...STORED.map(([key, , of]) => ({
            key,
            of: field(`${PART}_${of}`),
            decimals: 2,
          })),
          CLOCKED,
          { key: 'done', of: field(`${PART}_done_percent`) },
        ],
        most: 2000,
      },
    ],
    gives: {
      kind: 'rows',
      port: 'side',
      row: 'One cask',
      columns: [
        { key: 'cask', value: { kind: 'record', typeId: entity(CASK) } },
        ...[...FIGURES.map(([key]) => key), 'over'].map((key) => ({
          key,
          value: { kind: 'money', currency: 'CAD', decimals: 2 },
        })),
      ],
      standsFor: 'cask',
    },
  },
});
const saves = (block: typeof SCORE): Step => ({
  name: block.label,
  draft: () => ({ kind: 'saveLogicBlock', block }),
});
export const SHOP: readonly Step[] = [
  ...SHOP_STEPS,
  saves(SCORE),
  saves(LOW),
  saves(SIDE),
];
/** A list of parts that shows the clock's hours. Until the company has one, a
 * query that reads them ends in an error of the program. */
export const HOURS_LIST: Step = {
  name: 'A list of parts with their hours',
  draft: () => ({
    kind: 'saveListView',
    surface: `${N}surface.${PART}_list`,
    label: 'With hours',
    columns: [
      `${N}list_column.${PART}_list_name`,
      timeFigureId(entity(PART)),
    ],
    sort: [],
    filters: [],
  }),
};
