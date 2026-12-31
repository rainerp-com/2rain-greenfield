/** READ-SAY-2: four designs of a small kite workshop, all by changes an owner
 * sends in Customize. Two are right, two have something wrong. */
import {
  CustomizationPatchSchema,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import type { Row } from '../../test/helpers/company-rule-fixture.js';
import { goodsBillsDesign } from '../../test/helpers/config-goods-bills.js';
import {
  check,
  compare,
  designOf,
  entity,
  field,
  fixed,
  id,
  lines,
  own,
  relation,
  role,
  type,
} from '../../test/helpers/config-made-up.js';

/** As it is saved: what takes stock is given its IDs before that. */
const saved = (patch: unknown) =>
  preparePatchForRecording(CustomizationPatchSchema.parse(patch));
const COUNT = { type: 'exactDecimal', precision: 29, scale: 9 };
const to = (owner: string, label: string, target: string): Row => ({
  ...{ kind: 'addLink', entity: entity(owner), label, required: true },
  target: id(`entity.${target}`),
});
/** A record with a place, whose lines name a ware and how many. */
const job = (label: string, local: string): readonly unknown[] => [
  type(label),
  to(local, 'Shelf', 'location'),
  lines(local, 'Lines', [
    { label: 'Note', type: 'text' },
    { label: 'Asked', ...COUNT, required: true },
  ]),
  to(`${local}_lines`, 'Ware', 'item'),
  {
    ...{ kind: 'declareLifecycle', entity: entity(local), initial: 'Draft' },
    states: ['Draft', 'Open', 'Closed'].map((one) => ({ label: one })),
    transitions: [
      { from: 'Draft', to: 'Open', label: 'Open' },
      { from: 'Open', to: 'Closed', label: 'Close' },
      { from: 'Open', to: 'Draft', label: 'Change' },
    ],
  },
  {
    ...{ kind: 'extendLifecycle', entity: entity(local) },
    ...{ states: [], transitions: [], editableIn: ['Open'] },
  },
];
const takes = (local: string, more: Row = {}): Row => ({
  ...{ kind: 'declareLineStock', schemaVersion: 'v6' },
  ...{ recordType: entity(local), lines: relation(`${local}_lines_parent`) },
  item: relation(`${local}_lines_ware`),
  quantity: field(`${local}_lines_asked`),
  location: { on: 'header', link: relation(`${local}_shelf`) },
  take: { when: 'button', inStates: [id(`state.custom_${local}_open`)] },
  ...{ costing: 'quantityOnly', ...more },
});
const holds = (local: string): Row => ({
  ...{ kind: 'extendLifecycle', entity: entity(local) },
  ...{ states: [], transitions: [] },
  stock: {
    lines: relation(`${local}_lines_parent`),
    moves: [
      { action: 'Open', does: 'holds' },
      { action: 'Close', does: 'releases' },
      { action: 'Change', does: 'releases' },
    ],
    takeIn: ['Open'],
  },
});
/** Whoever writes and confirms slips, and may open all that they name. */
const bench = (local: string): Row => {
  const made = role('bench', 'Bench', [
    `${local}_read`,
    `${local}_lines_read`,
    `${local}_lines_stock_draft`,
    `${local}_lines_stock_slip_read`,
    `${local}_lines_stock_slip_lines_read`,
    `${local}_lines_stock_slip_take`,
    `${local}_lines_stock_return_read`,
    `${local}_lines_stock_return_put_back`,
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
/** One record that holds, in its parts. */
export const PARTS = () =>
  [
    job('Kite repairs', 'kite_repairs').map(saved),
    saved(takes('kite_repairs')),
    saved(holds('kite_repairs')),
  ] as const;
const make = (parts: readonly unknown[]) => () =>
  designOf(parts.map(saved), goodsBillsDesign(true));

export const DESIGNS: Readonly<Record<string, () => Row>> = {
  /** Repairs hold their parts when they are opened; sales over the counter
   * hold nothing and take from the same shelf. */
  R1: make([
    ...job('Kite repairs', 'kite_repairs'),
    takes('kite_repairs', { costing: 'quantityOnly' }),
    holds('kite_repairs'),
    ...job('Kite sales', 'kite_sales'),
    takes('kite_sales'),
    bench('kite_repairs'),
  ]),
  /** Builds take parts at their cost; the stock is in the books. */
  R2: make([
    ...job('Kite builds', 'kite_builds'),
    takes('kite_builds', { costing: 'withCost', partReturns: true }),
  ]),
  /** The same at cost, and the bench may not see what goods cost. */
  W1: make([
    ...job('Kite builds', 'kite_builds'),
    takes('kite_builds', { costing: 'withCost' }),
    bench('kite_builds'),
  ]),
  /** What leaves is typed with a minus here, and a check holds people to it. */
  W2: make([
    ...job('Kite repairs', 'kite_repairs'),
    takes('kite_repairs'),
    check(
      'kite_repairs_lines',
      'what_leaves_has_a_minus',
      compare(
        own('kite_repairs_lines_asked'),
        'lessThanOrEqual',
        fixed({
          ...{ kind: 'decimal', value: '0', precision: 29, scale: 9 },
          ...{ currency: null, unit: null },
        }),
      ),
    ),
  ]),
};
