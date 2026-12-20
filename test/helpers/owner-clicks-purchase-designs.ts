import type { ClickedRecordDesign } from './owner-clicks-designs.js';

/**
 * OWNER-JOURNEYS-5. The purchase's four designs as the owner clicks them on
 * Customize: every value is a word the owner types or an option they pick by
 * its visible text. `row` is the words that name the change on its row on
 * Decisions (its record type, in quotes);
 * `entry` is the sidebar entry that appears once it is live.
 */
const DECIMAL = 'Decimal (up to 20 whole digits and 9 decimal places)';
export const CODE_FORMAT = 'Case-sensitive code (up to 32 characters)';
export const DECIMAL_FORMAT = 'Exact decimal (38 digits, 18 decimal places)';
export const MONEY_FORMAT = 'Money in the record’s currency';

type Placed = { readonly row: string; readonly entry: string };
export type ClickedDesign = Placed &
  (
    | ({ readonly kind: 'record' } & ClickedRecordDesign)
    | {
        readonly kind: 'bill';
        readonly name: string;
        readonly receipt: string;
        readonly account: string;
        readonly product: string;
        readonly prefix: string;
        readonly comparison: string;
        readonly section: string;
      }
    | {
        readonly kind: 'settlement';
        readonly button: 'Preview settlement' | 'Preview receipt';
        readonly nameLabel: string;
        readonly name: string;
        readonly targetLabel: string;
        readonly target: string;
        readonly prefixLabel: string;
        readonly prefix: string;
        readonly application: string;
        readonly section: string;
      }
  );

/** The request with its supplier and supply plan, then its arrival. */
export const SUPPLY_DESIGNS: readonly ClickedDesign[] = [
  {
    kind: 'record',
    row: '"Source requests"',
    entry: 'Source requests',
    name: 'Source requests',
    header: { type: 'Party', name: 'Supplier' },
    lines: 'Entries',
    value: 'Requested',
    valueType: DECIMAL,
    columns: [
      ['Unit', CODE_FORMAT],
      ['Unit rate', DECIMAL_FORMAT],
      ['Amount', MONEY_FORMAT],
    ],
    line: { type: 'Item', name: 'Product' },
    stock: 'Plan incoming stock · On order',
  },
  {
    kind: 'record',
    row: '"Arrivals"',
    entry: 'Arrivals',
    name: 'Arrivals',
    header: { type: 'Source requests', name: 'Source' },
    lines: 'Entries',
    value: 'Arrived',
    valueType: DECIMAL,
    line: { type: 'Item', name: 'Product' },
    stock: 'Receive stock and reduce On order · Actual cost',
  },
];

export const PURCHASE_DESIGNS: readonly ClickedDesign[] = [
  ...SUPPLY_DESIGNS,
  {
    kind: 'bill',
    row: '"Supplier bill"',
    entry: 'Supplier bill',
    name: 'Supplier bill',
    receipt: 'Entries · Source requests',
    account: 'Party',
    product: 'Require a Product link to Item on each line',
    prefix: 'SB',
    comparison: 'Source requests · Supplier · Unit rate',
    section: 'New charge draft',
  },
  {
    kind: 'settlement',
    row: '"Outgoing funds"',
    entry: 'Outgoing funds',
    button: 'Preview settlement',
    nameLabel: 'Payment record name',
    name: 'Outgoing funds',
    targetLabel: 'Apply to',
    target: 'Pay supplier · Supplier bill · Party',
    prefixLabel: 'Number prefix',
    prefix: 'OUT',
    application: 'Allocate funds',
    section: 'New supplier payment',
  },
];

/**
 * The sale's designs: the order with its stock issue at moving average cost,
 * a slip limit and its customer invoice; the customer receipt applied to
 * that invoice; then the supply plan and priced receipt that stock it.
 */
export const SALE_DESIGNS: readonly ClickedDesign[] = [
  {
    kind: 'record',
    row: '"Dispatch orders"',
    entry: 'Dispatch orders',
    name: 'Dispatch orders',
    header: { type: 'Party', name: 'Customer' },
    lines: 'Entries',
    value: 'Requested',
    valueType: DECIMAL,
    columns: [
      ['Quote', MONEY_FORMAT],
      ['Charge', MONEY_FORMAT],
    ],
    line: { type: 'Item', name: 'Product' },
    stock: 'Plan outgoing stock · Take at moving average cost',
    limit: 'Batch size',
    invoice: { name: 'Customer bill', amount: 'Charge', prefix: 'CB' },
  },
  {
    kind: 'settlement',
    row: '"Customer receipt"',
    entry: 'Customer receipt',
    section: 'New customer receipt',
    button: 'Preview receipt',
    nameLabel: 'Receipt record name',
    name: 'Customer receipt',
    targetLabel: 'Invoice type',
    target: 'Customer bill · Party',
    prefixLabel: 'Receipt number prefix',
    prefix: 'RC',
    application: 'Payment allocation',
  },
  ...SUPPLY_DESIGNS,
];
