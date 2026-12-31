/**
 * SHOP-STOCK-1: two pages where the stock engine asks a company for its own
 * choices: which records take goods from stock, and which items have lots with
 * a last good day, the day of each lot and the yes to an expired one. What is
 * to be taken and what ends soon are reports a company makes. Both pages exist
 * only where they were opened here; the database and the reader's own rights
 * decide everything shown and written. The markup is the composition
 * interpreter's (`renderDailyStockPage`).
 */
export const PICK_LIST_PARAMETER = 'pickList';
export const TO_TAKE_TITLE = 'What is to be taken from stock';
const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const realDay = (value: string) =>
  DAY.test(value) &&
  Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

export const PICK_STAGE = 'stage:';
/** Where a type of booked unit is kept, or `off`. */
export const PICK_UNIT = 'unit:';
export const pickChoiceHref = (company?: string) =>
  `/?${new URLSearchParams({ [PICK_LIST_PARAMETER]: '', ...(company && { company }) }).toString()}`;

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
/** PICK-LIST-1: where the owner says in Customize which records take from
 * stock; null for everybody else. */
export const pickChoiceFor = (shown: DailyStockShown | null): string | null =>
  shown?.owner && shown.pickList
    ? pickChoiceHref(
        shown.added.find((one) => one.part === 'pickList')?.company,
      )
    : null;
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

interface PageHead {
  readonly title: string;
  readonly status: number;
  readonly companies: readonly { readonly id: string; readonly name: string }[];
  readonly company: string;
  /** LOST-SAYS-1: the zone of that company's own calendar. */
  readonly zone: string | null;
  readonly owner: boolean;
  /** Why the press just made changed nothing. */
  readonly problem: string | null;
}
/** The owner's choice of what the list is made of. */
export interface PickChoiceShown extends PageHead {
  readonly kind: 'choice';
  /** Chosen once, and not to be read or not in the design any more. */
  readonly gone: readonly string[];
  readonly types: readonly {
    readonly entityId: string;
    readonly label: string;
    readonly picked: boolean;
    readonly stages: readonly {
      readonly id: string;
      readonly label: string;
      readonly takes: boolean;
      readonly on: boolean;
    }[];
    /** The units they book, each type with where it is kept. */
    readonly units: readonly {
      readonly entityId: string;
      readonly label: string;
      readonly links: readonly {
        readonly id: string;
        readonly label: string;
      }[];
      /** The link that counts, `off`, or empty: still to be chosen. */
      readonly chosen: string;
    }[];
    readonly days: readonly {
      readonly fieldId: string;
      readonly label: string;
      readonly on: boolean;
    }[];
  }[];
}
export type DailyStockPage =
  | { readonly kind: 'absent' }
  | { readonly kind: 'go'; readonly to: string }
  | PickChoiceShown;
type Form = Readonly<Record<string, string>>;
export interface DailyStockContext {
  /** LOST-SAYS-1: the zone of a company's own calendar. */
  readonly zoneOf?: (company: string) => Promise<string | null>;
  readonly gateway: DailyStockGateway;
  readonly companies: readonly { readonly id: string; readonly name: string }[];
  readonly hrefOf: (
    record: { readonly entityId: string; readonly recordId: string },
    company: string,
  ) => string | null;
  readonly stageLabel: (stageId: string, entityId: string) => string;
}

/** The page a request asks for, or that there is none here. */
export async function dailyStockPage(
  view: never,
  url: URL,
  context: DailyStockContext,
  form: Form | null,
): Promise<DailyStockPage> {
  const shown = await context.gateway.shown(view);
  // The owner alone, in every company they work in.
  if (!shown.pickList || !shown.owner) return { kind: 'absent' };
  const { companies } = context;
  const adds = (id: string) =>
    shown.added.some((one) => one.company === id && one.part === 'pickList');
  const asked = url.searchParams.get('company');
  const company = asked
    ? companies.find(({ id }) => id === asked)?.id
    : (companies.find(({ id }) => adds(id)) ?? companies[0])?.id;
  return company
    ? choicePage(view, context, form, shown, company)
    : { kind: 'absent' };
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
  form: Form,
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

/** What the list is made of. The owner alone opens and changes it. */
async function choicePage(
  view: never,
  { gateway, companies, stageLabel, zoneOf }: DailyStockContext,
  form: Form | null,
  shown: DailyStockShown,
  company: string,
): Promise<DailyStockPage> {
  if (!shown.owner) return { kind: 'absent' };
  let problem: string | null = null;
  if (form) {
    if (form.act !== 'source' && form.act !== 'sourceOff')
      return { kind: 'absent' };
    // Kept for this company from the first choice on.
    if (form.act === 'source' && !(await gateway.parts(view, company)).pickList)
      problem = await gateway.setPart(view, {
        company,
        part: 'pickList',
        itemId: null,
        on: true,
      });
    problem ??= await gateway.sheet.setSource(
      view,
      company,
      {
        entityId: form.type ?? '',
        stages: Object.keys(form)
          .filter((name) => name.startsWith(PICK_STAGE))
          .map((name) => name.slice(PICK_STAGE.length)),
        dayField: form.by || null,
        unitPlaces: Object.fromEntries(
          Object.entries(form).flatMap(([name, link]) =>
            name.startsWith(PICK_UNIT) && link
              ? [[name.slice(PICK_UNIT.length), link]]
              : [],
          ),
        ),
      },
      form.act === 'source',
    );
    if (problem === null) return { kind: 'go', to: pickChoiceHref(company) };
  }
  const on = new Map(
    (await gateway.sheet.sources(view, company)).map((source) => [
      source.entityId,
      source,
    ]),
  );
  const offers = await gateway.sheet.offers(view, company);
  return {
    kind: 'choice',
    title: TO_TAKE_TITLE,
    status: problem === null ? 200 : 422,
    companies,
    company,
    zone: (await zoneOf?.(company)) ?? null,
    owner: true,
    problem,
    gone: [...on.keys()].filter(
      (id) => !offers.some(({ entityId }) => entityId === id),
    ),
    types: offers.map(({ entityId, label, stages, days, units }) => {
      const chosen = on.get(entityId);
      return {
        entityId,
        label,
        picked: chosen !== undefined,
        units: units.map((unit) => ({
          ...unit,
          chosen:
            chosen?.unitPlaces[unit.entityId] ??
            (unit.links.length === 1 ? unit.links[0]!.id : ''),
        })),
        stages: stages.map(({ id, takes }) => ({
          id,
          takes,
          label: stageLabel(id, entityId),
          on: chosen?.stages.includes(id) === true,
        })),
        days: days.map((day) => ({
          ...day,
          on: chosen?.dayField === day.fieldId,
        })),
      };
    }),
  };
}
