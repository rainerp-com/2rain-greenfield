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
export const linesMoveTypes = (): Json[] => {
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
      ],
      [
        { label: 'Start', from: 'Open', to: 'Under way' },
        { label: 'Finish', from: 'Under way', to: 'Done' },
      ],
    ),
    lines(WO, 'Tasks', [
      text('Task'),
      number('Hours', 2),
      number('Cost', 2, { required: true }),
    ]),
    lines(WO, 'Parts', [text('Part'), number('Needed', 0)]),
    link(PARTS, 'Task', TASK),
    total(WO, TASK, `${TASK}_cost`),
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
export const linesMoveRelease = (more: readonly Json[] = []) =>
  followsRelease([...linesMoveTypes(), moveButton(), moveGoods, ...more]);
