import { companyMomentWords } from '../../../packages/runtime/src/company-time.js';
/**
 * SHOP-STOCK-1: two pages of daily stock. "Pick list": what is to be taken
 * next, by place, to print. "Expiry dates of lots": what ends within a number
 * of days, the date of each lot and the yes to an expired one. Both exist only
 * where they were opened here and a company added them; the database and the
 * reader's own rights decide everything shown and written. The markup is the
 * composition interpreter's (`renderDailyStockPage`).
 */
export const LOT_EXPIRY_PARAMETER = 'lotExpiry';
export const PICK_LIST_PARAMETER = 'pickList';
export const LOT_EXPIRY_TITLE = 'Expiry dates of lots';
export const PICK_LIST_TITLE = 'Pick list';
const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u;
const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const realDay = (value: string) =>
  DAY.test(value) &&
  Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

export const lotExpiryHref = (company: string | null, itemId?: string) =>
  `/?${new URLSearchParams({ [LOT_EXPIRY_PARAMETER]: '', ...(company && { company }), ...(itemId && { item: itemId }) }).toString()}`;
export const PICK_CHOICE = 'choose';
export const PICK_STAGE = 'stage:';
/** Where a type of booked unit is kept, or `off`. */
export const PICK_UNIT = 'unit:';
export const pickChoiceHref = (company: string) =>
  `/?${new URLSearchParams({ [PICK_LIST_PARAMETER]: '', company, [PICK_CHOICE]: '1' }).toString()}`;
export const pickListHref = () => `/?${PICK_LIST_PARAMETER}=`;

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
/** Whether a menu may name the page: it leads somewhere for this reader. */
export const leadsTo = (
  shown: DailyStockShown,
  part: 'lotExpiry' | 'pickList',
): boolean =>
  shown[part] && (shown.owner || shown.added.some((one) => one.part === part));
/** PICK-LIST-1: where the owner says in Customize what the list is made of;
 * null for everybody else, and while no company has added the list. */
export const pickChoiceFor = (shown: DailyStockShown | null): string | null => {
  const added = shown?.added.find((one) => one.part === 'pickList');
  return shown?.owner && shown.pickList && added
    ? pickChoiceHref(added.company)
    : null;
};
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
  setDate(
    view: never,
    change: {
      readonly company: string;
      readonly itemId: string;
      readonly lot: string;
      readonly expires: string | null;
      readonly reason?: string;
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
  setRule(
    view: never,
    company: string,
    rule: { readonly refuse: boolean; readonly days: number },
  ): Promise<string | null>;
  fromFile(
    view: never,
    company: string,
    rows: readonly LotDayRow[],
  ): Promise<string | null>;
  allow(
    view: never,
    yes: {
      readonly company: string;
      readonly itemId: string;
      readonly lot: string;
      readonly expires: string;
      readonly quantity: string;
      readonly reason: string;
    },
  ): Promise<string | null>;
  page(
    view: never,
    company: string,
    asked: { readonly days: number | null; readonly itemId: string | null },
  ): Promise<LotExpiryView | 'withheld'>;
  readonly pick: {
    types(view: never, company: string): Promise<readonly PickTypeView[]>;
    list(
      view: never,
      company: string,
      asked: {
        readonly type: PickTypeView;
        readonly dayField: string | null;
        readonly day: string | null;
        readonly recordIds: readonly string[];
      },
    ): Promise<PickListView>;
  };
  /** PICK-LIST-1: one list over every record type the company chose. */
  readonly sheet: {
    sources(view: never, company: string): Promise<readonly PickSourceView[]>;
    offers(view: never, company: string): Promise<readonly PickOfferView[]>;
    setSource(
      view: never,
      company: string,
      source: PickSourceView,
      on: boolean,
    ): Promise<string | null>;
    today(view: never, company: string): Promise<{ readonly day: string }>;
    sheet(
      view: never,
      company: string,
      asked: {
        readonly from: string;
        readonly to: string;
        readonly undated: boolean;
        readonly place: string | null;
      },
    ): Promise<PickSheetView | { readonly withheld: string }>;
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
export interface PickSheetLineView {
  readonly record: PickRecordView;
  readonly take: string;
  readonly gets: string | null;
  readonly lots: readonly {
    readonly number: string;
    readonly quantity: string;
    readonly expires: string | null;
    readonly chosen: boolean;
    readonly not?: 'expired' | 'kept' | 'gone';
  }[];
  readonly choose: 'lot' | 'serial' | null;
  readonly inUnit: string | null;
  readonly notYet: boolean;
}
export interface PickSheetView {
  readonly made: {
    readonly day: string;
    readonly time: string;
    readonly zone: string;
  };
  readonly groups: readonly {
    readonly placeId: string | null;
    readonly place: string | null;
    readonly items: readonly {
      readonly what: string;
      readonly unit: string | null;
      readonly needed: string;
      readonly there: string | null;
      readonly short: string | null;
      readonly lines: readonly PickSheetLineView[];
    }[];
    readonly units: PickListView['rows'];
  }[];
  readonly places: readonly { readonly id: string; readonly name: string }[];
  readonly records: readonly PickRecordView[];
  readonly noDay: number;
  readonly earlier: number;
  readonly notAsked: number;
  readonly unitsUnread: readonly string[];
}
export interface ArrivingLotView {
  readonly itemId: string;
  readonly item: string;
  readonly lot: string;
  readonly expires: string | null;
}
interface LotDayRow {
  readonly row: number;
  readonly item: string;
  readonly lot: string;
  readonly expires: string;
}
interface LotExpiryView {
  readonly today: string;
  readonly mayDate: boolean;
  readonly rule: { readonly refuse: boolean; readonly days: number };
  readonly days: number;
  readonly valueUnread?: true;
  readonly undated: number;
  readonly lots: readonly {
    readonly itemId: string;
    readonly item: string;
    readonly lot: string;
    readonly place: string;
    readonly quantity: string;
    readonly expires: string | null;
    readonly expired: boolean;
    /** Absent for who may not see costs; null when it is not known. */
    readonly value?: string | null;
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
export interface PickRecordView {
  readonly entityId: string;
  readonly recordId: string;
  readonly name: string;
  readonly day: string | null;
}
export interface PickListView {
  readonly records: readonly PickRecordView[];
  readonly more: boolean;
  readonly rows: readonly {
    readonly record: PickRecordView;
    readonly place: string | null;
    readonly what: string;
    readonly unit: string | null;
    readonly take: string;
    readonly here: string | null;
    readonly short: string | null;
    readonly lots: string | null;
    readonly from: string | null;
    readonly held: { readonly until: string | null } | null;
    readonly noPlace?:
      'hidden' | 'links' | 'none' | 'empty' | 'lost' | 'notChosen';
    readonly unknown: 'expired' | 'unit' | 'place' | null;
  }[];
  readonly stockWithheld: boolean;
  readonly unread: readonly {
    readonly what: 'lines' | 'bookings';
    readonly denied: boolean;
    readonly names: readonly string[];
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
export interface LotExpiryShown extends PageHead {
  readonly kind: 'expiry';
  /** What was pasted, when it was refused. */
  readonly pasted: string;
  readonly read: LotExpiryView | 'withheld';
}
export interface PickListShown extends PageHead {
  readonly kind: 'pick';
  /** The company does not have it yet and the reader may add it. */
  readonly offered: boolean;
  readonly print?: true;
  /** Null: nothing to choose from. */
  readonly chosen: {
    readonly types: readonly PickTypeView[];
    readonly type: PickTypeView;
    readonly dayField: PickTypeView['days'][number] | null;
    readonly day: string | null;
    readonly ticked: readonly string[];
    readonly list: PickListView;
    readonly said: string;
    /** Where each record opens, by its ID; null where it cannot be opened. */
    readonly hrefs: ReadonlyMap<string, string | null>;
  } | null;
}
/** PICK-LIST-1: the list of the day, or the sentence why there is none. */
export interface PickSheetShown extends PageHead {
  readonly kind: 'sheet';
  readonly print?: true;
  readonly from: string;
  readonly to: string;
  readonly undated: boolean;
  readonly place: string | null;
  readonly sheet: PickSheetView | { readonly withheld: string };
  readonly hrefs: ReadonlyMap<string, string | null>;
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
  | LotExpiryShown
  | PickListShown
  | PickSheetShown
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
  const expiry = url.searchParams.has(LOT_EXPIRY_PARAMETER);
  const shown = await context.gateway.shown(view);
  if (!(expiry ? shown.lotExpiry : shown.pickList)) return { kind: 'absent' };
  // Who is not the owner sees only the companies that added it, whichever
  // comes first; the owner sees them all, to add it.
  const part = expiry ? 'lotExpiry' : 'pickList';
  const adds = (id: string) =>
    shown.added.some((one) => one.company === id && one.part === part);
  const companies = context.companies.filter(
    ({ id }) => shown.owner || adds(id),
  );
  const asked = url.searchParams.get('company');
  const company = asked
    ? companies.find(({ id }) => id === asked)?.id
    : (companies.find(({ id }) => adds(id)) ?? companies[0])?.id;
  if (!company) return { kind: 'absent' };
  context = { ...context, companies };
  return expiry
    ? expiryPage(view, url, context, form, shown, company)
    : pickPage(view, url, context, form, shown, company);
}

/** Most rows of one paste. */
const MAXIMUM_PASTED = 500;
/**
 * LOT-EXPIRY-1: rows "item, lot, day" from a spreadsheet, between tabs, or
 * else semicolons, or else commas. Nothing is guessed: a heading, a missing
 * cell or a day written another way is named by its row.
 */
export function readLotDays(
  text: string,
): { readonly rows: readonly LotDayRow[] } | { readonly problem: string } {
  const lines = text
    .split(/\r\n|\r|\n/u)
    .map((line, index) => ({ line, row: index + 1 }))
    .filter(({ line }) => line.trim());
  if (!lines.length)
    return { problem: 'Paste at least one row. Nothing was changed.' };
  if (lines.length > MAXIMUM_PASTED)
    return {
      problem: `Paste at most ${String(MAXIMUM_PASTED)} rows at a time. Nothing was changed.`,
    };
  const rows: LotDayRow[] = [];
  for (const { line, row } of lines) {
    const between = ['\t', ';', ','].find((mark) => line.includes(mark));
    const cells = between
      ? line.split(between).map((cell) => cell.trim())
      : [line.trim()];
    const [item, lot, expires] = cells;
    if (cells.length !== 3 || !item || !lot || !expires)
      return {
        problem: `Row ${String(row)} is not three cells: item, lot, day. Nothing was changed.`,
      };
    if (!realDay(expires))
      return {
        problem: `Row ${String(row)}: “${expires}” is not a day such as 2027-01-31. Leave out a heading. Nothing was changed.`,
      };
    rows.push({ row, item, lot, expires });
  }
  return { rows };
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

async function expiryPage(
  view: never,
  url: URL,
  context: DailyStockContext,
  form: Form | null,
  shown: DailyStockShown,
  company: string,
): Promise<DailyStockPage> {
  const { gateway } = context;
  const askedItem = url.searchParams.get('item');
  const itemId = askedItem && UUID.test(askedItem) ? askedItem : null;
  let problem: string | null = null;
  if (form && !itemId) {
    if (form.act === 'rule')
      problem = !/^\d{1,4}$/u.test(form.soonDays ?? '')
        ? 'Enter a number of days from 1 to 3650. Nothing was changed.'
        : form.expired !== 'ask' && form.expired !== 'refuse'
          ? 'Choose what happens with an expired lot. Nothing was changed.'
          : await gateway.setRule(view, company, {
              refuse: form.expired === 'refuse',
              days: Number(form.soonDays),
            });
    else if (form.act === 'file') {
      const read = readLotDays(form.rows ?? '');
      problem =
        'problem' in read
          ? read.problem
          : await gateway.fromFile(view, company, read.rows);
    } else return { kind: 'absent' };
    if (problem === null) return { kind: 'go', to: lotExpiryHref(company) };
  } else if (form && itemId) {
    const { act } = form;
    const at = { company, itemId, lot: form.lot ?? '' };
    if (act === 'on' || act === 'off')
      problem = await gateway.setPart(view, {
        company,
        part: 'lotExpiry',
        itemId,
        on: act === 'on',
      });
    else if (act === 'date')
      problem =
        form.expires && !realDay(form.expires)
          ? 'That is not a day a lot can expire on. Nothing was changed.'
          : await gateway.setDate(view, {
              ...at,
              expires: form.expires || null,
              reason: form.reason ?? '',
            });
    else if (act === 'allow')
      problem = !/^\d{1,18}(?:\.\d{1,9})?$/u.test(form.quantity ?? '')
        ? 'Enter how many, as a number above zero. Nothing was changed.'
        : !realDay(form.shown ?? '')
          ? 'This lot has another date now, or it is not expired. Nothing was changed. Look at it again.'
          : await gateway.allow(view, {
              ...at,
              expires: form.shown!,
              quantity: form.quantity!,
              reason: form.reason ?? '',
            });
    else return { kind: 'absent' };
    if (problem === null)
      return { kind: 'go', to: lotExpiryHref(company, itemId) };
  }
  const typed = url.searchParams.get('days') ?? '';
  const days = /^\d{1,4}$/u.test(typed) ? Number(typed) : null;
  const read = await gateway.page(view, company, { days, itemId });
  return {
    kind: 'expiry',
    title: LOT_EXPIRY_TITLE,
    status: problem === null ? 200 : 422,
    companies: context.companies,
    company,
    zone: (await context.zoneOf?.(company)) ?? null,
    owner: shown.owner,
    problem,
    pasted: problem !== null && form?.act === 'file' ? (form.rows ?? '') : '',
    read,
  };
}

/** A unit that is only held may lapse: it is not said to be booked. */
export const bookedWords = (
  from: string,
  held: { readonly until: string | null } | null,
  zone: string | null,
) =>
  held
    ? `Only held${held.until ? ` until ${companyMomentWords(held.until, zone)}` : ''}, not confirmed; from ${companyMomentWords(from, zone)}`
    : `Booked from ${companyMomentWords(from, zone)}`;
const some = (names: readonly string[]) =>
  names.length > 5
    ? `${names.slice(0, 5).join(', ')} and ${String(names.length - 5)} more`
    : names.join(', ');

/** The head of the list. It says "nothing" only of what was read and known. */
export function pickListSaid(list: PickListView, which: string): string {
  const count = (n: number, one: string, many: string) =>
    `${String(n)} ${n === 1 ? one : many}`;
  const lines = list.rows.filter((row) => row.from === null);
  const short = lines.filter((row) => row.short !== null && row.short !== '0');
  const unknown = lines.filter((row) => row.short === null);
  const because = (why: 'expired' | 'unit' | 'place') =>
    unknown.filter((row) => row.unknown === why).length;
  const quiet = list.records.filter(
    (record) =>
      !list.rows.some((row) => row.record.recordId === record.recordId),
  ).length;
  const sorted = because('expired');
  return [
    `${count(list.records.length, 'record', 'records')}${which}.`,
    short.length && `${count(short.length, 'line is', 'lines are')} short.`,
    unknown.length &&
      `Of ${count(unknown.length, 'line', 'lines')} it is not known whether anything is short.`,
    lines.length &&
      !short.length &&
      !unknown.length &&
      !list.unread.length &&
      'Nothing is short.',
    !list.rows.length &&
      (list.unread.length
        ? 'Nothing was found to take in what could be read.'
        : 'Nothing is to be taken.'),
    quiet &&
      list.rows.length &&
      !list.unread.length &&
      `${count(quiet, 'of them has', 'of them have')} nothing to take.`,
    list.more &&
      'There are more records than this list reads; choose a day to see the others.',
    list.stockWithheld && 'What is here and what is short is not shown to you.',
    sorted &&
      `You may not see stock movements, so expired stock could not be taken off for ${count(sorted, 'line', 'lines')}.`,
    because('unit') &&
      `${count(because('unit'), 'line is', 'lines are')} in another unit than the product is counted in.`,
    because('place') &&
      `${count(because('place'), 'line names', 'lines name')} no place to take from.`,
    lines.length &&
      !list.stockWithheld &&
      'Short counts only the records on this list, in the order of their day and name.',
    ...list.unread.map(({ what, denied, names }) =>
      denied
        ? `You may not read the ${what} of ${some(names)}, so what they need is not on this list.`
        : `The ${what} of ${some(names)} could not be read, so what they need may be missing. Open this list again.`,
    ),
  ]
    .filter(Boolean)
    .join(' ');
}

/** What the list of the day leaves out, and what one must know of it. */
export function pickSheetSaid(sheet: PickSheetView): readonly string[] {
  const count = (n: number, one: string, many: string) =>
    `${String(n)} ${n === 1 ? one : many}`;
  const items = sheet.groups.flatMap((group) => group.items);
  const short = items.filter(
    ({ short }) => short !== null && short !== '0',
  ).length;
  const unknown = items.filter(({ short }) => short === null).length;
  const units = sheet.groups.some((group) => group.units.length);
  return [
    !items.length && !units && 'Nothing is to be taken.',
    items.length > 0 &&
      (short
        ? `${count(short, 'item is', 'items are')} short.`
        : !unknown && 'Nothing is short.'),
    unknown > 0 &&
      `Of ${count(unknown, 'item', 'items')} it is not known whether anything is short.`,
    sheet.noDay > 0 &&
      `${count(sheet.noDay, 'record has no day', 'records have no day')} and still ${sheet.noDay === 1 ? 'needs' : 'need'} something: not on this list.`,
    sheet.earlier > 0 &&
      `${count(sheet.earlier, 'record has an earlier day', 'records have an earlier day')} and still ${sheet.earlier === 1 ? 'needs' : 'need'} something: not on this list. Choose an earlier From to see ${sheet.earlier === 1 ? 'it' : 'them'}.`,
    sheet.notAsked > 0 &&
      `${count(sheet.notAsked, 'more record of another day was', 'more records of other days were')} not asked what they booked.`,
    sheet.unitsUnread.length > 0 &&
      `What ${some(sheet.unitsUnread)} booked could not be read here, so it is not on this list.`,
    items.length > 0 &&
      'Short counts only what is on this list; the line that was made first is served first.',
  ].filter((said): said is string => typeof said === 'string');
}
/** Why the place of a booked unit is not known. */
export const noPlaceSaid = {
  hidden: '',
  lost: '',
  notChosen: '',
  links:
    'Its kind has more than one link to a place. The owner chooses which one counts.',
  none: 'Its kind has no link to a place.',
  empty: 'Its place is not filled in.',
} as const;
const NOT_USABLE = {
  expired: 'expired',
  kept: 'kept for something else',
  gone: 'not here any more',
} as const;
/** What one record takes of an item: "Order 102 takes 1 of 3". */
export function pickLineSaid(line: PickSheetLineView): string {
  const { take, gets, lots, choose, inUnit, notYet } = line;
  const from = [
    ...lots.map(
      ({ number, quantity, expires, chosen, not }) =>
        `${quantity} of ${number}${expires ? `, expires ${expires}` : ''}${chosen ? ', chosen' : ''}${not ? `, ${NOT_USABLE[not]}` : ''}`,
    ),
    ...(choose
      ? [
          `choose the ${choose === 'lot' ? 'lot' : 'serial number'}${lots.length ? ' of the rest' : ''}`,
        ]
      : []),
    ...(inUnit ? [`change the line to ${inUnit} before it is taken`] : []),
    ...(notYet ? ['Take is not offered in its stage'] : []),
  ];
  return `${gets === null ? `needs ${take}` : `takes ${gets}${gets === take ? '' : ` of ${take}`}`}${from.length ? ` (${from.join(', ')})` : ''}`;
}

async function sheetPage(
  view: never,
  url: URL,
  { gateway, hrefOf }: DailyStockContext,
  head: PageHead,
): Promise<DailyStockPage> {
  const { company } = head;
  const typed = (name: string) => {
    const day = url.searchParams.get(name) ?? '';
    return realDay(day) ? day : null;
  };
  const from = typed('from') ?? (await gateway.sheet.today(view, company)).day;
  const until = typed('to') ?? from;
  const to = until < from ? from : until;
  const undated = url.searchParams.has('undated');
  const asked = url.searchParams.get('place') ?? '';
  const place = UUID.test(asked) ? asked : null;
  const sheet = await gateway.sheet.sheet(view, company, {
    from,
    to,
    undated,
    place,
  });
  const print = url.searchParams.has('print');
  return {
    ...head,
    kind: 'sheet',
    ...(print && { print }),
    from,
    to,
    undated,
    place,
    sheet,
    hrefs: new Map(
      'withheld' in sheet || print
        ? []
        : sheet.records.map((record) => [
            record.recordId,
            hrefOf(record, company),
          ]),
    ),
  };
}

/** What the list is made of. The owner alone opens and changes it. */
async function choicePage(
  view: never,
  { gateway, companies, stageLabel, zoneOf }: DailyStockContext,
  form: Form | null,
  shown: DailyStockShown,
  company: string,
): Promise<DailyStockPage> {
  if (!shown.owner || !(await gateway.parts(view, company)).pickList)
    return { kind: 'absent' };
  let problem: string | null = null;
  if (form) {
    if (form.act !== 'source' && form.act !== 'sourceOff')
      return { kind: 'absent' };
    problem = await gateway.sheet.setSource(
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
    title: PICK_LIST_TITLE,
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

async function pickPage(
  view: never,
  url: URL,
  context: DailyStockContext,
  form: Form | null,
  shown: DailyStockShown,
  company: string,
): Promise<DailyStockPage> {
  const { gateway } = context;
  const here = `/?${new URLSearchParams({ [PICK_LIST_PARAMETER]: '', company }).toString()}`;
  const choosing = url.searchParams.has(PICK_CHOICE);
  if (choosing) return choicePage(view, context, form, shown, company);
  let problem: string | null = null;
  if (form) {
    if (form.act !== 'on' && form.act !== 'off') return { kind: 'absent' };
    problem = await gateway.setPart(view, {
      company,
      part: 'pickList',
      itemId: null,
      on: form.act === 'on',
    });
    if (problem === null) return { kind: 'go', to: here };
  }
  const { pickList: on } = await gateway.parts(view, company);
  const head = {
    kind: 'pick' as const,
    title: PICK_LIST_TITLE,
    status: problem === null ? 200 : 422,
    companies: context.companies,
    company,
    zone: (await context.zoneOf?.(company)) ?? null,
    owner: shown.owner,
    problem,
  };
  if (!on)
    return shown.owner
      ? { ...head, offered: true, chosen: null }
      : { kind: 'absent' };
  if ((await gateway.sheet.sources(view, company)).length)
    return sheetPage(view, url, context, head);
  const types = await gateway.pick.types(view, company);
  const type =
    types.find(({ entityId }) => entityId === url.searchParams.get('type')) ??
    types[0];
  if (!type) return { ...head, offered: false, chosen: null };
  const dayField =
    type.days.find(({ fieldId }) => fieldId === url.searchParams.get('by')) ??
    type.days[0] ??
    null;
  const typedDay = url.searchParams.get('day') ?? '';
  const day = dayField && realDay(typedDay) ? typedDay : null;
  const ticked = [
    ...new Set(url.searchParams.getAll('record').filter((id) => UUID.test(id))),
  ].slice(0, 60);
  const list = await gateway.pick.list(view, company, {
    type,
    dayField: dayField?.fieldId ?? null,
    day: ticked.length ? null : day,
    recordIds: ticked,
  });
  const print = url.searchParams.has('print');
  return {
    ...head,
    offered: false,
    ...(print && { print }),
    chosen: {
      types,
      type,
      dayField,
      day,
      ticked,
      list,
      said: pickListSaid(
        list,
        ticked.length
          ? ' you ticked'
          : day
            ? ` with ${dayField!.label} ${day}`
            : ', all that are open',
      ),
      hrefs: new Map(
        list.records.map((record) => [
          record.recordId,
          print ? null : context.hrefOf(record, company),
        ]),
      ),
    },
  };
}
