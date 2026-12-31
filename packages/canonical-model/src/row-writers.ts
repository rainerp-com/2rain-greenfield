/**
 * PARTS-1: the engines that store a record by an INSERT of their own, past the
 * one wall every act of a person passes (`parseMutationInput`). The closed list:
 * a test reads the program for such statements and is red for one that does not
 * stand here (`test/unit/row-writers.test.ts`).
 *
 * Until a writer asks what is not there (`absentInputs`), no box and no answer of
 * a type it writes can be put away: a draft bill in another currency would stand
 * there, and nobody would see the currency.
 */
import { lineStockMintedEntities } from './line-stock.js';
import { rows, target } from './record-fact.js';

export interface RowWriter {
  /** What an owner calls it, at the start of a sentence. */
  readonly says: string;
  /** In `packages/postgres-provider/src`, with how many such statements. */
  readonly files: Readonly<Record<string, number>>;
  /** The record types of this design it writes. */
  readonly types: (design: unknown) => readonly string[];
  /** Whether it holds what it writes to `absentInputs` before it writes. */
  readonly asks: boolean;
}

/** The types an engine finds by the end of their ID, as it does itself. */
const called =
  (...names: readonly string[]) =>
  (design: unknown): string[] =>
    rows(design, 'entities').flatMap(({ entityId }) =>
      names.some((name) => String(entityId).endsWith(`:entity.${name}`))
        ? [String(entityId)]
        : [],
    );
/** Types with the types of their lines. */
const withLines = (design: unknown, types: Iterable<string>): string[] => {
  const of = new Set(types);
  return [
    ...of,
    ...rows(design, 'relations').flatMap((relation) =>
      relation.ownership === 'parentScopedChild' &&
      of.has(target(relation.targetEntity))
        ? [target(relation.sourceEntity)]
        : [],
    ),
  ];
};
const typesOf = (design: unknown, section: string): string[] =>
  rows(design, section).map(({ entityId }) => String(entityId));

export const ROW_WRITERS: readonly RowWriter[] = [
  {
    says: 'Posting stock',
    // The slip beside a document, with its lines.
    files: { 'inventory-posting-service.ts': 2 },
    types: called('inventory_transaction', 'inventory_transaction_line'),
    asks: false,
  },
  {
    says: 'Counting stock',
    files: { 'stock-count-route.ts': 1 },
    types: called('stock_count_line'),
    asks: false,
  },
  {
    says: 'Taking the goods of a record',
    // The slip and the return, each with its lines.
    files: { 'line-stock-draft.ts': 4 },
    types: (design) => withLines(design, lineStockMintedEntities(design)),
    asks: false,
  },
  {
    says: 'Holding stock for a record',
    files: { 'line-stock-hold.ts': 1 },
    types: called('reservation'),
    asks: false,
  },
  {
    says: 'Confirming an invoice or a bill',
    files: { 'settlement-capability-executor.ts': 1 },
    types: called('customer_invoice_line', 'vendor_bill_line'),
    asks: false,
  },
  {
    says: 'A draft made by a button',
    files: { 'open-item-capability-executor.ts': 2 },
    types: (design) => withLines(design, typesOf(design, 'openItems')),
    asks: false,
  },
  {
    says: 'Matching a payment',
    files: { 'open-item-capability-executor.ts': 1 },
    types: (design) => typesOf(design, 'openItemApplications'),
    asks: false,
  },
  {
    // Movements, balances and sums: nobody types into them, so none of their
    // boxes was ever asked of a person. They stay.
    says: 'The stock ledger',
    files: {
      'fulfillment-lifecycle.ts': 1,
      'fulfillment-projections.ts': 1,
      'goods-receipt.ts': 1,
      'inventory-posting-service.ts': 2,
      'module-storage-materializer.ts': 2,
      'received-quantity-projection.ts': 1,
    },
    types: called(
      'inventory_movement',
      'posted_stock_balance',
      'purchase_order_received',
      'reservation_balance',
      'sales_order_shipped',
    ),
    asks: false,
  },
  {
    says: 'Setting up a company',
    // The first company, and the row that says up to when its stock is closed.
    files: { 'module-storage-materializer.ts': 2 },
    types: called('inventory_period_lock', 'legal_entity'),
    asks: false,
  },
];

/** Who writes records of this type without asking what is not there. */
export const writersOf = (design: unknown, entityId: string): string[] =>
  ROW_WRITERS.flatMap(({ says, types, asks }) =>
    !asks && types(design).includes(entityId) ? [says] : [],
  );
