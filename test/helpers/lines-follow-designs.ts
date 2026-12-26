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

const holdsWhenOpened = {
  kind: 'extendLifecycle',
  states: [],
  transitions: [],
  stock: {
    moves: [
      { action: 'Open', does: 'holds' },
      { action: 'Close', does: 'releases' },
      { action: 'Cancel', does: 'releases' },
    ],
  },
};
/** Taken in every stage, and no stage in which a record always holds: “Start”
 * leaves the stock alone, “Open” holds it, and both lead to Open. */
export const eitherWay = (record: string) => ({
  kind: 'extendLifecycle',
  entity: entity(record),
  states: [{ label: 'Planned' }],
  transitions: [
    { label: 'Plan', from: 'Draft', to: 'Planned' },
    { label: 'Start', from: 'Planned', to: 'Open' },
    { label: 'Let the parts go', from: 'Open', to: 'Planned' },
  ],
  stock: {
    lines: relation(`${record}_lines_parent`),
    moves: [
      { action: 'Plan', does: 'leaves' },
      { action: 'Start', does: 'leaves' },
      { action: 'Let the parts go', does: 'releases' },
    ],
  },
  editableIn: ['Open', 'Planned'],
});

/** Before anything is chosen: the hold stands in the way, as today.
 * `neverSure`: no stage tells whether a record holds (`eitherWay`). */
export function withoutFollowing({
  ordered = false,
  billed = false,
  neverSure = false,
}: { ordered?: boolean; billed?: boolean; neverSure?: boolean } = {}): Json {
  const jobs = withoutOrderingFor(
    !neverSure,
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
        ...(!neverSure && { takeIn: ['Open'] }),
      },
    },
  );
  const made = TRADES.reduce<Json>(
    (design, record) => {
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
    },
    neverSure
      ? changed(sales, {
          ...holdsWhenOpened,
          entity: entity(JOB),
          stock: {
            ...holdsWhenOpened.stock,
            lines: relation(`${JOB}_lines_parent`),
          },
        })
      : sales,
  );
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
    const ways = more.neverSure ? changed(follows, eitherWay(record)) : follows;
    const later = itemLater ? changed(ways, itemLaterChange(record)) : ways;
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
