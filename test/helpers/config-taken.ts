/**
 * SAY-2: orders of a made-up trade (wicks) whose lines hold and take stock, for
 * the statements of `config-blocks-lines.ts`. No code names their types; every
 * part is a change of Customize. They are pressed in `config-taken.proof.ts`.
 */
import {
  CustomizationPatchSchema,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import type { Row } from './company-rule-fixture.js';
import { goodsBillsDesign } from './config-goods-bills.js';
import {
  designOf,
  entity,
  field,
  id,
  lines,
  relation,
  role,
  stages,
  type,
} from './config-made-up.js';

const NOTE = { label: 'Note', type: 'text' };
const OPEN = id('state.custom_wick_waits_open');
const many = { type: 'exactDecimal', precision: 29, scale: 9 };
const common = (owner: string, label: string, target: string, must = true) => ({
  ...{ kind: 'addLink', entity: entity(owner), label },
  ...{ target: id(`entity.${target}`), ...(must ? { required: true } : {}) },
});
/** As it is saved: what takes stock is given its IDs before that. */
const saved = (patch: unknown) =>
  preparePatchForRecording(CustomizationPatchSchema.parse(patch));
const member = (owner: string, more: Row): Row => ({
  ...{ kind: 'declareLineStock', schemaVersion: 'v6' },
  ...{ recordType: entity(owner), lines: relation(`${owner}_lines_parent`) },
  item: relation(`${owner}_lines_ware`),
  quantity: field(`${owner}_lines_asked`),
  location: { on: 'header', link: relation(`${owner}_shelf`) },
  ...{ take: { when: 'button' }, costing: 'quantityOnly' },
  ...more,
});
const orders = (label: string, local: string, unit = false) => [
  type(label),
  common(local, 'Shelf', 'location'),
  lines(local, 'Lines', [
    ...[NOTE, { label: 'Asked', ...many, required: true }],
    ...(unit ? [{ label: 'Unit', type: 'text' }] : []),
  ]),
  common(`${local}_lines`, 'Ware', 'item'),
];
const steps = (local: string): Row => ({
  ...stages(
    local,
    ['Draft', 'Open', 'Open'],
    ['Open', 'Closed', 'Close'],
    ['Open', 'Draft', 'Change'],
  ),
  states: ['Draft', 'Open', 'Closed', 'Cancelled'].map((one) => ({
    label: one,
  })),
  transitions: [
    { from: 'Draft', to: 'Open', label: 'Open' },
    { from: 'Open', to: 'Closed', label: 'Close' },
    { from: 'Open', to: 'Draft', label: 'Change' },
    { from: 'Open', to: 'Cancelled', label: 'Cancel', cancels: true },
  ],
});
const holds = (local: string, more: Row = {}): Row => ({
  ...{ kind: 'extendLifecycle', entity: entity(local) },
  ...{ states: [], transitions: [] },
  stock: {
    lines: relation(`${local}_lines_parent`),
    moves: [
      { action: 'Open', does: 'holds' },
      ...['Close', 'Cancel', 'Change'].map((action) => ({
        ...{ action, does: 'releases' },
      })),
    ],
    takeIn: ['Open'],
    ...more,
  },
});
const works = (label: string, does: readonly string[], sees: boolean): Row => {
  const made = role(label.toLowerCase().replace(' ', '-'), label, [
    ...does.map((one) => `wick_sales_lines_stock_${one}`),
    ...(sees ? ['wick_sales_read'] : []),
  ]);
  return {
    ...made,
    role: {
      ...made.role,
      applicationPermissions: [
        ...made.role.applicationPermissions,
        ...['item_read', 'location_read'].map((one) => id(`permission.${one}`)),
      ],
    },
  };
};
/** Three ways: `wick_sales` holds when it is opened, and all it holds has to be
 * there; `wick_calls` holds nothing and takes from a place of each line, in the
 * unit it says; `wick_waits` can be ordered for, and waits for goods. */
export function takenDesign(): Row {
  const base = goodsBillsDesign();
  return designOf(
    [
      ...orders('Wick sales', 'wick_sales'),
      steps('wick_sales'),
      member('wick_sales', {}),
      holds('wick_sales'),
      {
        ...{ kind: 'extendLifecycle', entity: entity('wick_sales') },
        ...{ states: [], transitions: [], editableIn: ['Open'] },
      },
      type('Wick calls'),
      {
        ...stages('wick_calls', ['Open', 'Off', 'Call off']),
        transitions: [
          { from: 'Open', to: 'Off', label: 'Call off', cancels: true },
        ],
      },
      lines('wick_calls', 'Lines', [
        NOTE,
        { label: 'Asked', ...many, required: true },
        { label: 'Unit', type: 'text' },
      ]),
      common('wick_calls_lines', 'Ware', 'item'),
      common('wick_calls_lines', 'Shelf', 'location'),
      member('wick_calls', {
        unit: field('wick_calls_lines_unit'),
        location: { on: 'line', link: relation('wick_calls_lines_shelf') },
      }),
      ...orders('Wick waits', 'wick_waits', true),
      steps('wick_waits'),
      // It is changed with a yes, and taken from before that.
      {
        ...{ kind: 'requireApproval', entity: entity('wick_waits') },
        ...{ action: 'Change', requesterMayDecide: true },
      },
      member('wick_waits', {
        ...{ partReturns: true, unit: field('wick_waits_lines_unit') },
        take: { when: 'button', inStates: [OPEN] },
        beforeApproval: { take: [OPEN] },
      }),
      member('wick_waits', {
        unit: field('wick_waits_lines_unit'),
        orderedOn: { recordType: entity('oil_orders'), expected: true },
      }),
      holds('wick_waits', {
        waitsFrom: 'Open',
        beforeApproval: { take: ['Open'], hold: ['Open'] },
      }),
      // Two write slips and two confirm them; one of each may not open the
      // sales they are for.
      ...['Packer', 'Stray packer'].map((one) =>
        works(one, ['draft', 'slip_read'], one === 'Packer'),
      ),
      ...['Carrier', 'Stray carrier'].map((one) =>
        works(
          one,
          ['slip_take', 'slip_read', 'slip_lines_read'],
          one === 'Carrier',
        ),
      ),
    ].map(saved),
    base,
  );
}
