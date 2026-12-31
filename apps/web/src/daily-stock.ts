/**
 * SHOP-STOCK-1: what the pages ask the stock engine about its days and lots, and
 * the days typed beside lots that come in. The lots of an item, and which
 * records take from stock, are parts of record pages (HAND-SCREENS-2 and -3).
 */
const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const realDay = (value: string) =>
  DAY.test(value) &&
  Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

export interface DailyStockShown {
  readonly lotExpiry: boolean;
  readonly pickList: boolean;
  readonly owner: boolean;
  /** What each company the reader works in has added. */
  readonly added: readonly {
    readonly company: string;
    readonly part: 'lotExpiry' | 'pickList';
    readonly item: string | null;
  }[];
}
export interface DailyStockGateway {
  shown(view: never): Promise<DailyStockShown>;
  parts(
    view: never,
    company: string,
  ): Promise<{
    readonly pickList: boolean;
    readonly items: ReadonlySet<string>;
  }>;
  setPart(
    view: never,
    change: {
      readonly company: string;
      readonly part: 'lotExpiry' | 'pickList';
      readonly itemId: string | null;
      readonly on: boolean;
    },
  ): Promise<string | null>;
  /** LOT-EXPIRY-1: the lots a Task brings in that have, or may have, a day. */
  arriving(
    view: never,
    company: string,
    task: {
      readonly operationIds: readonly string[];
      readonly recordId: string;
      readonly typed: readonly {
        readonly itemId: string;
        readonly lot: string;
      }[];
    },
  ): Promise<readonly ArrivingLotView[]>;
  /** The days of several lots, all or none; in words when none was kept. */
  setDates(
    view: never,
    company: string,
    lots: readonly {
      readonly itemId: string;
      readonly lot: string;
      readonly expires: string;
    }[],
  ): Promise<string | null>;
  page(
    view: never,
    company: string,
    asked: { readonly itemId: string | null },
  ): Promise<LotExpiryView | 'withheld'>;
  /** Whether a company of theirs follows an item by lot, or did before. */
  byLot(view: never, itemId: string): Promise<boolean>;
  /** PICK-LIST-1: which records take from stock, as the company chose. */
  readonly sheet: {
    sources(view: never, company: string): Promise<readonly PickSourceView[]>;
    offers(view: never, company: string): Promise<readonly PickOfferView[]>;
    setSource(
      view: never,
      company: string,
      source: PickSourceView,
      on: boolean,
    ): Promise<string | null>;
  };
}
export interface PickSourceView {
  readonly entityId: string;
  readonly stages: readonly string[];
  readonly dayField: string | null;
  readonly unitPlaces: Readonly<Record<string, string>>;
}
interface PickOfferView extends PickTypeView {
  readonly stages: readonly { readonly id: string; readonly takes: boolean }[];
  readonly units: readonly {
    readonly entityId: string;
    readonly label: string;
    readonly links: readonly { readonly id: string; readonly label: string }[];
  }[];
}
export interface ArrivingLotView {
  readonly itemId: string;
  readonly item: string;
  readonly lot: string;
  readonly expires: string | null;
}
export interface LotExpiryView {
  readonly mayDate: boolean;
  readonly rule: { readonly refuse: boolean };
  readonly lots: readonly {
    readonly itemId: string;
    readonly item: string;
    readonly lot: string;
    readonly place: string;
    readonly quantity: string;
    readonly expires: string | null;
    readonly expired: boolean;
  }[];
  readonly item: {
    readonly id: string;
    readonly label: string;
    readonly mode: 'none' | 'batch' | 'unit';
    readonly unit: string | null;
    readonly on: boolean;
    readonly dates: readonly {
      readonly lot: string;
      readonly expires: string | null;
      readonly reason: string | null;
      readonly by: string | null;
      readonly at: string;
    }[];
    readonly yeses: readonly {
      readonly lot: string;
      readonly expires: string;
      readonly quantity: string;
      readonly reason: string;
      readonly by: string | null;
      readonly at: string;
      readonly taken: string | null;
      readonly takenOn: string | null;
    }[];
  } | null;
}
interface PickTypeView {
  readonly entityId: string;
  readonly label: string;
  readonly days: readonly {
    readonly fieldId: string;
    readonly label: string;
  }[];
}

/** The box beside an arriving lot, named by the lot itself. */
export const arrivalDayName = (lot: {
  readonly itemId: string;
  readonly lot: string;
}) => `${ARRIVAL_DAY}${lot.itemId}~${lot.lot}`;
export const ARRIVAL_DAY = 'lotDay~';
/**
 * The days typed beside arriving lots. A lot that got a day since the page was
 * shown is sent along all the same: the database says when the two differ.
 */
export function typedLotDays(
  lots: readonly ArrivingLotView[],
  form: Readonly<Record<string, string>>,
):
  | {
      readonly days: readonly {
        readonly itemId: string;
        readonly lot: string;
        readonly expires: string;
      }[];
    }
  | { readonly problem: string } {
  const days = [];
  for (const { itemId, lot } of lots) {
    const typed = (form[arrivalDayName({ itemId, lot })] ?? '').trim();
    if (!typed) continue;
    if (!realDay(typed))
      return {
        problem: `“${typed}” is not a day lot ${lot} can be good to. Nothing was done.`,
      };
    days.push({ itemId, lot, expires: typed });
  }
  return { days };
}
