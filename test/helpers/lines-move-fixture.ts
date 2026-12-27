/**
 * LINES-MOVE-1 test fixture (test cases only, no business word in code): two
 * trades on one part.
 *   Workshop:  a Work order (Open, Under way, Done) with Tasks (planned hours
 *              and cost) and Parts that name their task; a customer, a unit,
 *              and what its tasks cost together.
 *   Wholesale: a Delivery (Draft, Confirmed) with Order lines.
 */
import { draftTimeEntries } from '../../packages/customization/src/index.js';
import {
  applyFollows,
  followsRelease,
  id,
  life,
  link,
  type,
  type Json,
} from './record-follows-fixture.js';

export const WO = 'work_order';
export const TASK = 'work_order_lines';
export const PARTS = 'work_order_parts';
export const STAGE = 'stage_of_work';
export const MAKE = id('operation', `${STAGE}_${WO}_generate`);
export const UNDO = id(
  'operation',
  `${STAGE}_undo_${STAGE}_${WO}_generate_generate`,
);
export const DELIVERY = 'delivery';
export const GOODS = 'delivery_lines';
export const MOVE = id(
  'operation',
  'work_order_move_work_order_lines_generate',
);
export const MOVE_GOODS = id(
  'operation',
  'delivery_move_delivery_lines_generate',
);
const entity = (local: string) => id('entity', local);
const number = (label: string, scale: number, more: Json = {}): Json => ({
  label,
  type: 'decimal',
  scale,
  ...more,
});
const lines = (of: string, label: string, fields: readonly Json[]): Json => ({
  kind: 'addLineTable',
  entity: entity(of),
  label,
  fields,
});
const text = (label: string): Json => ({ label, type: 'text', required: true });
const total = (of: string, line: string, from: string): Json => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(of),
  value: {
    kind: 'total',
    label: 'Cost together',
    relationId: id('relation', `${line}_parent`),
    operator: 'sum',
    aggregandFieldId: id('field', from),
  },
});
export const moveButton = (more: Json = {}): Json => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Move chosen lines',
  source: entity(WO),
  gate: {
    states: [
      id('state', 'work_order_open'),
      id('state', 'work_order_under_way'),
    ],
  },
  target: {
    kind: 'moveLines',
    lines: id('relation', `${TASK}_parent`),
    along: [
      {
        lines: id('relation', `${PARTS}_parent`),
        by: id('relation', `${PARTS}_task`),
      },
    ],
    same: [id('relation', 'work_order_unit')],
    ...more,
  },
});
export const moveGoods: Json = {
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Move to another delivery',
  source: entity(DELIVERY),
  gate: { states: [id('state', 'delivery_draft')] },
  target: {
    kind: 'moveLines',
    lines: id('relation', `${GOODS}_parent`),
  },
};
/** `made`: a button makes the tasks, so no total can count them. */
export const linesMoveTypes = (made = false): Json[] => {
  const types: Json[] = [
    type('Unit', []),
    type('Work order', []),
    link(WO, 'Customer', '../party'),
    link(WO, 'Unit', 'unit'),
    life(
      WO,
      [
        { label: 'Open' },
        { label: 'Under way', role: 'inProgress' },
        { label: 'Done', role: 'success' },
        { label: 'Cancelled', role: 'blocked' },
      ],
      [
        { label: 'Start', from: 'Open', to: 'Under way' },
        { label: 'Finish', from: 'Under way', to: 'Done' },
        { label: 'Cancel', from: 'Open', to: 'Cancelled', cancels: true },
      ],
    ),
    // What a work order is made from: a stage of a job, with tasks of its own.
    type('Stage of work', []),
    link(STAGE, 'Customer', '../party'),
    link(STAGE, 'Unit', 'unit'),
    lines(STAGE, 'Tasks', [
      text('Task'),
      number('Hours', 2),
      number('Cost', 2, { required: true }),
    ]),
    link(WO, 'Stage of work', STAGE),
    lines(WO, 'Tasks', [
      text('Task'),
      number('Hours', 2),
      number('Cost', 2, { required: true }),
    ]),
    lines(WO, 'Parts', [text('Part'), number('Needed', 0)]),
    link(PARTS, 'Task', TASK),
    ...(made ? [] : [total(WO, TASK, `${TASK}_cost`)]),
    {
      kind: 'extendLifecycle',
      entity: entity(WO),
      states: [],
      transitions: [],
      editableIn: ['Under way'],
    },
    type('Delivery', []),
    link(DELIVERY, 'Customer', '../party'),
    life(
      DELIVERY,
      [{ label: 'Draft' }, { label: 'Confirmed' }],
      [
        { label: 'Confirm', from: 'Draft', to: 'Confirmed' },
        { label: 'Reopen', from: 'Confirmed', to: 'Draft' },
      ],
    ),
    lines(DELIVERY, 'Order lines', [text('Goods'), number('Quantity', 0)]),
  ].map(fixTarget);
  const drawn = applyFollows(types);
  if (drawn.status !== 'applied') throw new Error(JSON.stringify(drawn));
  return [
    ...types,
    ...(draftTimeEntries(drawn.authored as never, {
      entityId: entity(TASK),
    }) as unknown as Json[]),
  ];
};
/** The customer is the platform's own party. */
const fixTarget = (one: Json): Json =>
  one.kind === 'addLink' && String(one.target).includes('../')
    ? { ...one, target: 'northstar.app:entity.party' }
    : one;
/** A stage makes its work order, once, and that press can be undone. */
const makes: readonly Json[] = [
  {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Make work order',
    source: entity(STAGE),
    target: {
      kind: 'create',
      entity: entity(WO),
      backLink: id('relation', `${WO}_stage_of_work`),
      header: [
        { from: id('field', `${STAGE}_name`), to: id('field', `${WO}_name`) },
        ...['customer', 'unit'].map((name) => ({
          from: id('relation', `${STAGE}_${name}`),
          to: id('relation', `${WO}_${name}`),
        })),
      ],
      lines: {
        from: id('relation', `${STAGE}_lines_parent`),
        to: id('relation', `${TASK}_parent`),
        map: ['task', 'hours', 'cost'].map((name) => ({
          from: id('field', `${STAGE}_lines_${name}`),
          to: id('field', `${TASK}_${name}`),
        })),
      },
      repeat: 'once',
    },
  },
  {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Undo this start',
    source: entity(STAGE),
    target: { kind: 'takeBack', press: MAKE },
  },
];
export const linesMoveRelease = (more: readonly Json[] = []) =>
  followsRelease([...linesMoveTypes(), moveButton(), moveGoods, ...more]);
/** An amount of a line that is worked out with a value of its record. */
const amounts: readonly Json[] = [
  {
    kind: 'addField',
    entity: entity(DELIVERY),
    field: number('Part charged', 2),
  },
  { kind: 'addField', entity: entity(GOODS), field: number('Price', 2) },
  { kind: 'addField', entity: entity(GOODS), field: number('Amount', 2) },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity(GOODS),
    value: {
      kind: 'derived',
      fieldId: id('field', `${GOODS}_amount`),
      expression: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'field', fieldId: id('field', `${GOODS}_price`) },
        right: {
          kind: 'path',
          relationIds: [id('relation', `${GOODS}_parent`)],
          fieldId: id('field', `${DELIVERY}_part_charged`),
        },
      },
    },
  },
];
export const PURCHASE = 'purchase';
export const COST = 'job_cost';
export const BUY = id('operation', `${WO}_${PURCHASE}_generate`);
export const NUMBERS = id('sequence', DELIVERY);
/**
 * What can stand on a record itself, and what a button makes of each of its
 * lines: a Purchase for every task, a Job cost that names its work order, time
 * on the work order, and a delivery that is numbered.
 */
export const linesStandRelease = () => {
  const more: readonly Json[] = [
    type('Purchase', [number('Cost', 2)]),
    link(PURCHASE, 'Work order', WO),
    life(
      PURCHASE,
      [{ label: 'Open' }, { label: 'Called off' }],
      [
        {
          label: 'Call off',
          from: 'Open',
          to: 'Called off',
          cancels: true,
        },
      ],
    ),
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Buy for each task',
      source: entity(WO),
      target: {
        kind: 'create',
        entity: entity(PURCHASE),
        backLink: id('relation', `${PURCHASE}_${WO}`),
        header: [
          {
            from: id('field', `${TASK}_task`),
            to: id('field', `${PURCHASE}_name`),
          },
          {
            from: id('field', `${TASK}_cost`),
            to: id('field', `${PURCHASE}_cost`),
          },
        ],
        perLine: { relation: id('relation', `${TASK}_parent`) },
        repeat: 'once',
      },
    },
    type('Job cost', [number('Amount', 2)]),
    link(COST, 'Work order', WO),
    {
      kind: 'declareNumbering',
      entity: entity(DELIVERY),
      label: 'Delivery number',
      prefix: 'D',
      start: '0101',
      earlier: 'inOrder',
    },
  ];
  const drawn = applyFollows([...linesMoveTypes(), ...more]);
  if (drawn.status !== 'applied') throw new Error(JSON.stringify(drawn));
  return linesMoveRelease([
    ...more,
    ...(draftTimeEntries(drawn.authored as never, {
      entityId: entity(WO),
    }) as unknown as Json[]),
  ]);
};
export const linesMadeRelease = () =>
  followsRelease([
    ...linesMoveTypes(true),
    ...makes,
    ...amounts,
    moveButton(),
    moveGoods,
  ]);
