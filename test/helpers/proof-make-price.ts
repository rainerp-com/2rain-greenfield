/**
 * PROOF-1, SCENARIOS-MAKE.md: jobs made of sections, each with tasks,
 * materials and outside work, and a library a section is filled from. Prices
 * are formulas of Customize; nothing here is known to the program.
 *
 * Jobs and sections are a test case only (rule 17).
 */
import {
  N,
  entity,
  field,
  relation,
  type Json,
  type ProofWorld,
} from './proof-world.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const JOB = 'custom_jobs';
export const SECTION = 'custom_sections';
export const TASK = `${SECTION}_lines`;
export const MATERIAL = `${SECTION}_materials`;
export const OUTSIDE = `${SECTION}_outside_work`;
/** A section whose tasks and materials follow its sizes. */
export const SIZED = 'custom_sized_sections';
export const LABOUR = 'custom_labour_types';
export const LIBRARY = 'custom_library_sections';
export const STOCK_LIST = 'custom_library_materials';

export const PART = 'custom_part_prices';

const named = { label: 'Name', type: 'text', required: true };
const number = (label: string, scale: number) => ({
  label,
  type: 'exactDecimal',
  precision: 20,
  scale,
});
const decimal = (label: string, scale: number) => ({
  label,
  type: 'decimal',
  scale,
});

type Term = Json;
const f = (fieldId: string): Term => ({
  kind: 'field',
  fieldId: field(fieldId),
});
const of = (label: string): Term => ({ kind: 'value', label });
const literal = (value: string): Term => ({ kind: 'decimalLiteral', value });
const math =
  (operator: 'add' | 'subtract' | 'multiply') =>
  (...terms: readonly Term[]): Term =>
    terms.reduce((left, right) => ({
      kind: 'arithmetic',
      operator,
      left,
      right,
    }));
const plus = math('add');
const times = math('multiply');
const cents = (operand: Term, scale = 2): Term => ({
  kind: 'round',
  operand,
  scale,
  rounding: 'halfAwayFromZero',
});
const atLeast = (left: Term, value: string) => ({
  kind: 'compare',
  operator: 'greaterThanOrEqual',
  left,
  right: literal(value),
});
/** A number of the line's own record. */
const above = (line: string, fieldId: string): Term => ({
  kind: 'path',
  relationIds: [relation(`${line}_parent`)],
  fieldId: field(fieldId),
});
const derived = (
  type: string,
  fieldId: string,
  expression: Term,
  absent: readonly string[] = [],
) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(type),
  value: {
    kind: 'derived',
    fieldId: field(fieldId),
    expression,
    ...(absent.length && {
      absentAs: absent.map((one) => ({ fieldId: field(one), value: '0' })),
    }),
  },
});
/** What a person typed, also 0; else what is worked out. */
const typedOr = (typed: string, workedOut: Term): Term => ({
  kind: 'conditional',
  when: atLeast(f(typed), '0'),
  then: f(typed),
  else: workedOut,
});
/** A figure of a record, worked out when it is read. */
const figure = (
  type: string,
  label: string,
  expression: Term,
  typed: readonly string[] = [],
  scale = 2,
) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(type),
  value: {
    kind: 'derivedTotal',
    label,
    expression,
    ...(typed.length && {
      absentAs: typed.map((one) => ({ fieldId: field(one), value: '-1' })),
    }),
    scale,
  },
});
const COUNTED = ['Part of the job', 'Approved'];
const total = (
  type: string,
  label: string,
  through: string,
  aggregand: string,
  more: Json = {},
) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(type),
  value: {
    kind: 'total',
    label,
    relationId: relation(through),
    operator: 'sum',
    aggregandFieldId: field(aggregand),
    ...more,
  },
});

const task = (label: string, scale = 4) => number(label, scale);
/** A section and its line tables. A plain task has a quantity and the hours of
 * each; one of a sized section has hours per metre, per cap and fixed. */
function sectionType(label: string, sized: boolean): Json[] {
  const type = sized ? SIZED : SECTION;
  return [
    recordType(label, [
      named,
      ...(sized
        ? [decimal('Metres', 2), decimal('Caps', 0), decimal('Times', 0)]
        : [
            decimal('Typed price', 2),
            decimal('Price typed', 2),
            decimal('People', 0),
            decimal('Hours a day', 2),
            decimal('Typed days', 0),
          ]),
    ]),
    link(entity(type), 'Job', entity(JOB), !sized),
    ...(sized
      ? [
          link(entity(type), 'From the library', entity(LIBRARY), false),
          link(entity(type), 'Materials from', entity(STOCK_LIST), false),
        ]
      : []),
    {
      kind: 'declareLifecycle',
      entity: entity(type),
      initial: 'New',
      states: [
        { label: 'New' },
        { label: 'Part of the job', role: 'success', locked: true },
        { label: 'Waiting', role: 'attention' },
        { label: 'Approved', role: 'success', locked: true },
        { label: 'Declined', role: 'blocked' },
      ],
      transitions: [
        { label: 'Include', from: 'New', to: 'Part of the job' },
        { label: 'Ask', from: 'New', to: 'Waiting' },
        { label: 'Approve', from: 'Waiting', to: 'Approved' },
        { label: 'Back to waiting', from: 'Approved', to: 'Waiting' },
        { label: 'Decline', from: 'Waiting', to: 'Declined' },
        { label: 'Ask again', from: 'Declined', to: 'Waiting' },
      ],
    },
    {
      kind: 'addLineTable',
      entity: entity(type),
      label: 'Tasks',
      fields: [
        { label: 'Task', type: 'text', required: true },
        ...(sized
          ? [task('Per metre'), task('Per cap'), task('Fixed hours')]
          : [task('Quantity', 2), task('Hours each')]),
        number('Rate', 2),
        ...(sized ? [task('Metre hours', 6), task('Cap hours', 6)] : []),
        number('Hours', 2),
        number('Price', 2),
        { label: 'Note', type: 'text' },
      ],
    },
    link(entity(`${type}_lines`), 'Labour type', entity(LABOUR), false),
    {
      kind: 'addLineTable',
      entity: entity(type),
      label: 'Materials',
      fields: [
        { label: 'Material', type: 'text', required: true },
        ...(sized ? [task('Per metre'), task('Fixed quantity')] : []),
        number('Price each', 2),
        ...(sized ? [task('Metre quantity', 6)] : []),
        number('Quantity', 4),
        number('Price', 2),
      ],
    },
    ...(sized
      ? []
      : [
          {
            kind: 'addLineTable',
            entity: entity(type),
            label: 'Outside work',
            fields: [
              { label: 'Work', type: 'text', required: true },
              { ...number('Cost', 2), required: true },
              { ...number('Price', 2), required: true },
            ],
          },
        ]),
  ];
}
/** The hours, quantities and prices of the lines. */
function lineFigures(type: string, sized: boolean): Json[] {
  const tasks = `${type}_lines`;
  const materials = `${type}_materials`;
  const product = (line: string, target: string, left: string, right: string) =>
    derived(
      line,
      `${line}_${target}`,
      cents(times(f(`${line}_${left}`), f(`${line}_${right}`))),
      [`${line}_${left}`, `${line}_${right}`],
    );
  const perSize = (line: string, target: string, per: string, size: string) =>
    derived(
      line,
      `${line}_${target}`,
      times(f(`${line}_${per}`), above(line, `${type}_${size}`)),
      [`${line}_${per}`],
    );
  const sum = (line: string, target: string, scale: number, of: string[]) =>
    derived(
      line,
      `${line}_${target}`,
      cents(plus(...of.map((one) => f(`${line}_${one}`))), scale),
      of.map((one) => `${line}_${one}`),
    );
  return [
    ...(sized
      ? [
          perSize(tasks, 'metre_hours', 'per_metre', 'metres'),
          perSize(tasks, 'cap_hours', 'per_cap', 'caps'),
          sum(tasks, 'hours', 2, ['metre_hours', 'cap_hours', 'fixed_hours']),
          perSize(materials, 'metre_quantity', 'per_metre', 'metres'),
          sum(materials, 'quantity', 4, ['metre_quantity', 'fixed_quantity']),
        ]
      : [product(tasks, 'hours', 'quantity', 'hours_each')]),
    product(tasks, 'price', 'hours', 'rate'),
    product(materials, 'price', 'quantity', 'price_each'),
  ];
}
const sectionFigures: Json[] = [
  total(SECTION, 'Hours', `${TASK}_parent`, `${TASK}_hours`),
  total(SECTION, 'Labour', `${TASK}_parent`, `${TASK}_price`),
  total(SECTION, 'Material price', `${MATERIAL}_parent`, `${MATERIAL}_price`),
  total(SECTION, 'Outside price', `${OUTSIDE}_parent`, `${OUTSIDE}_price`),
  total(SECTION, 'Outside cost', `${OUTSIDE}_parent`, `${OUTSIDE}_cost`),
  figure(
    SECTION,
    'Worked out price',
    plus(of('Labour'), of('Material price'), of('Outside price')),
  ),
  figure(
    SECTION,
    'Section price',
    typedOr(`${SECTION}_typed_price`, of('Worked out price')),
    [`${SECTION}_typed_price`],
  ),
  figure(
    SECTION,
    'Worked out days',
    {
      kind: 'round',
      operand: {
        kind: 'arithmetic',
        operator: 'divide',
        left: of('Hours'),
        right: times(f(`${SECTION}_people`), f(`${SECTION}_hours_a_day`)),
      },
      scale: 0,
      rounding: 'ceiling',
    },
    [],
    0,
  ),
  figure(
    SECTION,
    'Days',
    typedOr(`${SECTION}_typed_days`, of('Worked out days')),
    [`${SECTION}_typed_days`],
    0,
  ),
  // The program adds up no worked-out figure of another record, so a job adds
  // what its untyped sections are made of, and the typed prices.
  derived(SECTION, `${SECTION}_price_typed`, f(`${SECTION}_typed_price`), [
    `${SECTION}_typed_price`,
  ]),
  ...(['Labour', 'Material price', 'Outside price'] as const).map((name) =>
    total(
      JOB,
      `${name} of sections`,
      `${SECTION}_job`,
      `${SECTION}_${name.toLowerCase().replace(' ', '_')}`,
      {
        stages: COUNTED,
        where: [
          { fieldId: field(`${SECTION}_typed_price`), operator: 'absent' },
        ],
        showOn: [],
      },
    ),
  ),
  total(JOB, 'Typed prices', `${SECTION}_job`, `${SECTION}_price_typed`, {
    stages: COUNTED,
    showOn: [],
  }),
  figure(
    JOB,
    'Job price',
    plus(
      of('Labour of sections'),
      of('Material price of sections'),
      of('Outside price of sections'),
      of('Typed prices'),
    ),
  ),
];
/** One press adds a library section's tasks, another its materials. */
const fills = (
  [
    [
      `${SIZED}_lines`,
      LIBRARY,
      'from_the_library',
      ['line_number', 'task', 'per_metre', 'per_cap', 'fixed_hours', 'rate'],
    ],
    [
      `${SIZED}_materials`,
      STOCK_LIST,
      'materials_from',
      ['line_number', 'material', 'per_metre', 'fixed_quantity', 'price_each'],
    ],
  ] as const
).map(([lines, from, sourceLink, names]) => ({
  kind: 'declareLineFill',
  schemaVersion: 'v6',
  recordType: entity(SIZED),
  lines: relation(`${lines}_parent`),
  sourceLink: relation(`${SIZED}_${sourceLink}`),
  sourceLines: relation(`${from}_lines_parent`),
  quantity: field(`${SIZED}_times`),
  map: names.map((name) => ({
    from: field(`${from}_lines_${name}`),
    to: field(`${lines}_${name}`),
    scaled: false,
  })),
  states: ['new', 'part_of_the_job'].map((one) => `${N}state.${SIZED}_${one}`),
  mode: 'append',
}));

export const PRICE_STEPS: readonly Step[] = [
  {
    name: 'Labour types and the library',
    draft: () =>
      set([
        recordType('Labour types', [
          { ...named, unique: 'company' },
          decimal('Rate', 2),
        ]),
        recordType('Library sections', [named]),
        {
          kind: 'addLineTable',
          entity: entity(LIBRARY),
          label: 'Tasks',
          fields: [
            { label: 'Task', type: 'text', required: true },
            number('Per metre', 4),
            number('Per cap', 4),
            number('Fixed hours', 4),
            number('Rate', 2),
          ],
        },
        link(entity(`${LIBRARY}_lines`), 'Labour type', entity(LABOUR), false),
        recordType('Library materials', [named]),
        {
          kind: 'addLineTable',
          entity: entity(STOCK_LIST),
          label: 'Materials',
          fields: [
            { label: 'Material', type: 'text', required: true },
            number('Per metre', 4),
            number('Fixed quantity', 4),
            number('Price each', 2),
          ],
        },
      ]),
  },
  {
    name: 'Jobs',
    draft: () =>
      set([
        recordType('Jobs', [named]),
        link(entity(JOB), 'Customer', entity('party')),
        {
          kind: 'declareLifecycle',
          entity: entity(JOB),
          initial: 'Quote',
          states: [
            { label: 'Quote' },
            { label: 'Agreed', role: 'inProgress' },
            { label: 'Closed', role: 'success' },
            { label: 'Cancelled', role: 'blocked' },
          ],
          transitions: [
            { label: 'Agree', from: 'Quote', to: 'Agreed' },
            { label: 'Back to quote', from: 'Agreed', to: 'Quote' },
            { label: 'Close', from: 'Agreed', to: 'Closed' },
            { label: 'Reopen', from: 'Closed', to: 'Agreed' },
            { label: 'Cancel', from: 'Quote', to: 'Cancelled', cancels: true },
          ],
        },
      ]),
  },
  {
    name: 'Sections with their tasks, materials and outside work',
    draft: () => set([...sectionType('Sections', false)]),
  },
  {
    name: 'What a section and a job come to',
    draft: () => set([...lineFigures(SECTION, false), ...sectionFigures]),
  },
  {
    name: 'Sections whose lines follow their sizes, filled from the library',
    draft: () => set([...sectionType('Sized sections', true)]),
  },
  {
    name: 'What a sized section comes to, and how it is filled',
    draft: () =>
      set([
        ...lineFigures(SIZED, true),
        total(SIZED, 'Hours', `${SIZED}_lines_parent`, `${SIZED}_lines_hours`),
        total(SIZED, 'Labour', `${SIZED}_lines_parent`, `${SIZED}_lines_price`),
        ...fills,
      ]),
  },
  {
    name: 'An ordinary section joins a job only while it is a quote',
    draft: () => ({
      kind: 'guardMove',
      entity: entity(SECTION),
      action: 'Include',
      requires: {
        kind: 'linkedIn',
        link: relation(`${SECTION}_job`),
        states: ['Quote'],
      },
    }),
  },
  {
    name: 'What was agreed stays, but for an extra that is approved or withdrawn',
    draft: () => ({
      kind: 'declareKeptWhile',
      entity: entity(SECTION),
      link: relation(`${SECTION}_job`),
      linkedStates: ['agreed', 'closed'].map(
        (one) => `${N}state.${JOB}_${one}`,
      ),
      states: ['part_of_the_job', 'approved'].map(
        (one) => `${N}state.${SECTION}_${one}`,
      ),
      actions: ['approve', 'back_to_waiting'].map(
        (one) => `${N}transition.${SECTION}_${one}`,
      ),
    }),
  },
  {
    name: 'A labour type can end; what names it keeps it',
    draft: () => ({
      kind: 'declareKeptLinks',
      entity: entity(LABOUR),
      links: [
        `${LIBRARY}_lines_labour_type`,
        `${TASK}_labour_type`,
        `${SIZED}_lines_labour_type`,
      ].map(relation),
    }),
  },
  {
    name: 'What a customer pays for a part',
    draft: () =>
      set([
        recordType('Part prices', [
          named,
          decimal('Customer price', 2),
          decimal('Cost', 2),
          decimal('List price', 2),
          decimal('Markup', 2),
          decimal('Cost and markup', 2),
          decimal('Price', 2),
        ]),
        derived(PART, `${PART}_markup`, {
          kind: 'conditional',
          when: {
            kind: 'compare',
            operator: 'lessThanOrEqual',
            left: f(`${PART}_cost`),
            right: literal('20'),
          },
          then: literal('1.5'),
          else: {
            kind: 'conditional',
            when: {
              kind: 'compare',
              operator: 'lessThanOrEqual',
              left: f(`${PART}_cost`),
              right: literal('100'),
            },
            then: literal('1.3'),
            else: literal('1'),
          },
        }),
        derived(
          PART,
          `${PART}_cost_and_markup`,
          cents(times(f(`${PART}_cost`), f(`${PART}_markup`))),
        ),
        {
          kind: 'addDerivedValue',
          schemaVersion: 'v6',
          entity: entity(PART),
          value: {
            kind: 'derived',
            fieldId: field(`${PART}_price`),
            expression: {
              kind: 'conditional',
              when: atLeast(f(`${PART}_customer_price`), '0'),
              then: f(`${PART}_customer_price`),
              else: {
                kind: 'greatest',
                left: f(`${PART}_cost_and_markup`),
                right: f(`${PART}_list_price`),
              },
            },
            absentAs: [
              { fieldId: field(`${PART}_customer_price`), value: '-1' },
              { fieldId: field(`${PART}_list_price`), value: '0' },
            ],
          },
        },
      ]),
  },
];

/** The value a page shows under a label's own field. */
export function reads(w: ProofWorld) {
  const { app } = w;
  const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
  /** A fill, seen first and then confirmed, as its page does it. */
  const fill = async (type: string, id: string, name: string) => {
    const local = `${type}_fill_${name}`;
    const { input } = await app.runtime.entry.run(manager, (view) =>
      app.runtime.operationGateway.previewLineFill(
        view,
        `${N}operation.${local}`,
        id,
      ),
    );
    return w.press(local, input as Json);
  };
  const values = async (type: string, id: string) =>
    (await w.world.read(type, id)).values;
  const shown = async (type: string, id: string, name: string) => {
    const all = await values(type, id);
    const key = Object.keys(all).find(
      (one) => one.endsWith(`.${type}_${name}`) || one.endsWith(`.${name}`),
    );
    const value = key === undefined ? undefined : all[key];
    return value === null || value === undefined
      ? undefined
      : typeof value === 'object'
        ? JSON.stringify(value)
        : String(value);
  };
  const lines = (type: string, parent: string) =>
    w.world.list(`${N}query.${type}_list`, {
      parentScope: { recordId: parent, relationId: relation(`${type}_parent`) },
    });
  return { fill, shown, lines };
}
