import {
  draftLinkedDocument,
  draftRecordAdditions,
} from '../../packages/customization/src/index.js';
import assert from 'node:assert/strict';
import {
  changed,
  entity,
  JOB,
  type Json,
  ns,
  orderingChange,
  relation,
  withoutOrderingFor,
} from './part-for-record-designs.js';

/**
 * LINES-FOLLOW-1: two trades whose lines hold and take stock: repair jobs and
 * sales from the shelf. Both hold when they are opened and stay editable then.
 */
export const SALE = 'custom_counter_sales';
export const TRADES = [JOB, SALE] as const;

export const followChange = (
  record: string,
  linesFollow: { held: boolean; putBack: boolean; help: boolean },
) => ({
  kind: 'extendLifecycle',
  entity: entity(record),
  states: [],
  transitions: [],
  stock: { lines: relation(`${record}_lines_parent`), linesFollow },
});
export const ALL = { held: true, putBack: true, help: true };

/** What each line costs the customer: a repair is billed as its lines say, a
 * sale by what was taken. */
export const REPAIR_BILL = 'custom_repair_bill';
export const SALE_BILL = 'custom_sale_bill';
const priced = (label: string, prefix: string, taken: boolean) => ({
  columns: [
    { label: 'Price', format: 'money' as const },
    { label: 'Charge', format: 'money' as const },
  ],
  invoice: {
    label,
    amountLabel: 'Charge',
    ...(taken && { priceLabel: 'Price' }),
    prefix,
  },
});

/** Before anything is chosen: the hold stands in the way, as today. */
export function withoutFollowing({
  ordered = false,
  billed = false,
}: { ordered?: boolean; billed?: boolean } = {}): Json {
  const jobs = withoutOrderingFor(
    true,
    undefined,
    billed ? priced('Repair bill', 'RB', false) : {},
  );
  const sales = changed(
    changed(
      jobs,
      draftLinkedDocument(
        jobs,
        entity('location'),
        'Counter sales',
        'exactDecimal',
        {
          linesLabel: 'Goods',
          valueLabel: 'Needed',
          headerReference: { label: 'Customer', target: entity('party') },
          reference: { label: 'Product', target: entity('item') },
          stock: 'demandAndTakeWithCost',
          recordCost: true,
          ...(billed && priced('Sale bill', 'SB', true)),
        },
      ),
    ),
    {
      kind: 'extendLifecycle',
      entity: entity(SALE),
      states: [],
      transitions: [],
      stock: {
        lines: relation(`${SALE}_lines_parent`),
        moves: [
          { action: 'Open', does: 'holds' },
          { action: 'Close', does: 'releases' },
          { action: 'Cancel', does: 'releases' },
        ],
        takeIn: ['Open'],
      },
    },
  );
  const made = TRADES.reduce<Json>((design, record) => {
    const parts = draftRecordAdditions(design, entity(record), {
      partReturns: true,
    });
    assert.ok(parts, `part returns are not offered on ${record}`);
    return changed(changed(design, parts), {
      kind: 'extendLifecycle',
      entity: entity(record),
      states: [],
      transitions: [],
      editableIn: ['Open'],
    });
  }, sales);
  return ordered ? changed(made, orderingChange(made)) : made;
}

export const itemLaterChange = (record: string) => ({
  kind: 'extendLifecycle',
  entity: entity(record),
  states: [],
  transitions: [],
  stock: { lines: relation(`${record}_lines_parent`), itemLater: true },
});

/** A stage for planning, reached from the start with nothing held and from Open
 * with the hold still on: whether such a record holds is told by its own hold
 * and not by its stage. */
export const secondWay = (record: string) => ({
  kind: 'extendLifecycle',
  entity: entity(record),
  states: [{ label: 'Planned' }],
  transitions: [
    { label: 'Plan', from: 'Draft', to: 'Planned' },
    { label: 'Back to plan', from: 'Open', to: 'Planned' },
    { label: 'Start', from: 'Planned', to: 'Open' },
  ],
  stock: {
    lines: relation(`${record}_lines_parent`),
    moves: [
      { action: 'Plan', does: 'leaves' },
      { action: 'Back to plan', does: 'leaves' },
      { action: 'Start', does: 'holds' },
    ],
  },
  editableIn: ['Open', 'Planned'],
});

export const withFollowing = ({
  itemLater = false,
  twoWays = [],
  ...more
}: Parameters<typeof withoutFollowing>[0] & {
  itemLater?: boolean;
  twoWays?: readonly string[];
} = {}): Json =>
  TRADES.reduce<Json>((design, record) => {
    const follows = changed(design, followChange(record, ALL));
    const later = itemLater
      ? changed(follows, itemLaterChange(record))
      : follows;
    return twoWays.includes(record) ? changed(later, secondWay(record)) : later;
  }, withoutFollowing(more));

/** The key of the role that is held to the lines it made (LINES-FOLLOW-1). */
export const HELPER = 'helper';
export const ownLinesChange = (record: string) => ({
  kind: 'narrowPermission',
  target: { kind: 'operation', id: `${ns}operation.${record}_lines_update` },
  roleKey: HELPER,
  own: true,
});
export const withOwnLines = (design: Json): Json =>
  TRADES.reduce<Json>(
    (made, record) => changed(made, ownLinesChange(record)),
    design,
  );
