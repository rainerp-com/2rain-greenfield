/**
 * LOT-SERIAL-2 part C: the words of "Where did this number go", every movement
 * of one lot or serial number with its documents, supplier and customer. The
 * reader's own rights decided every row and every name before it came here.
 */
export interface TracedRecord {
  readonly entityId: string;
  readonly recordId: string;
  readonly label: string;
  readonly open: boolean;
}

export interface StockNumberTraceView {
  readonly found: readonly {
    readonly company: string;
    readonly item: TracedRecord;
    readonly number: string;
    readonly movements: readonly {
      readonly day: string;
      readonly what: string;
      readonly quantity: string;
      readonly place: string;
      readonly document: TracedRecord | null;
      readonly about: TracedRecord | null;
      readonly party: TracedRecord | null;
    }[];
    readonly onHand: readonly {
      readonly place: string;
      readonly quantity: string;
    }[];
  }[];
  readonly withheld: readonly string[];
  readonly more: boolean;
}

export type StockNumberTraceGateway = (
  view: never,
  asked: {
    readonly number: string;
    readonly itemId: string | null;
    readonly companies: readonly string[];
  },
) => Promise<StockNumberTraceView>;

export const STOCK_NUMBER_PARAMETER = 'stockNumber';
export const STOCK_NUMBER_ITEM_PARAMETER = 'item';
export const STOCK_NUMBER_TITLE = 'Where did this number go';

/** The page of one item's numbers, from the item's own page. */
export const stockNumberHref = (itemId: string) =>
  `/?${new URLSearchParams({ [STOCK_NUMBER_PARAMETER]: '', [STOCK_NUMBER_ITEM_PARAMETER]: itemId }).toString()}`;
