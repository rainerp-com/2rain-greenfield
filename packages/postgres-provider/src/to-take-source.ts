/**
 * BOOKS-REPORT-1: what is still to be taken from stock, as rows any reader of a
 * source can sort and add up: one for each line of a record and one for each
 * booked unit that is not out yet. What a line needs, whose turn it is and
 * which lot goes first is decided in one place (`pickSheetRead`); this only
 * says it. It knows no page and no report.
 */
import {
  decimalUnits,
  unitsDecimal,
} from '../../canonical-model/src/line-stock.js';
import {
  STOCK_COLUMNS as C,
  UNDATED_TOO,
} from '../../canonical-model/src/stock-sources.js';
import { companyMomentWords } from '../../runtime/src/company-time.js';
import type {
  EnginePrepareAt,
  EngineRelation,
  EngineRow,
} from './engine-source-reads.js';
import type { PickRow } from './pick-list-read.js';
import {
  pickSheetRead,
  type NoPickSheet,
  type PickSheet,
  type PickSheetLine,
} from './pick-sheet-read.js';

const NOT_USABLE = {
  expired: 'expired',
  kept: 'kept for something else',
  gone: 'not here any more',
} as const;
/** Which numbers a line takes, and what stands in its way. */
export function takeWords(line: PickSheetLine): string | null {
  const { lots, choose, inUnit, notYet } = line;
  const said = [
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
  return said.length ? said.join(', ') : null;
}

/** Why the place of a booked unit is not known. */
const NO_PLACE: Readonly<Partial<Record<string, string>>> = {
  links:
    'Its kind has more than one link to a place. The owner chooses which one counts.',
  none: 'Its kind has no link to a place.',
  empty: 'Its place is not filled in.',
};
/** A unit that is only held may lapse: it is not said to be booked. */
export const bookedWords = (
  { from, held, noPlace }: Pick<PickRow, 'from' | 'held' | 'noPlace'>,
  zone: string | null,
): string =>
  [
    held
      ? `Only held${held.until ? ` until ${companyMomentWords(held.until, zone)}` : ''}, not confirmed; from ${companyMomentWords(from!, zone)}.`
      : `Booked from ${companyMomentWords(from!, zone)}.`,
    ...[NO_PLACE[noPlace ?? ''] ?? []].flat(),
  ].join(' ');

const some = (names: readonly string[]) =>
  names.length > 5
    ? `${names.slice(0, 5).join(', ')} and ${String(names.length - 5)} more`
    : names.join(', ');
const count = (n: number, one: string, many: string) =>
  `${String(n)} ${n === 1 ? one : many}`;

/** What the rows leave out, and what one must know of them. */
export function toTakeSaid(sheet: PickSheet): readonly string[] {
  const items = sheet.groups.flatMap((group) => group.items);
  const short = items.filter(
    ({ short }) => short !== null && short !== '0',
  ).length;
  const unknown = items.filter(({ short }) => short === null).length;
  const units = sheet.groups.some((group) => group.units.length);
  const { made } = sheet;
  return [
    `Made ${made.day} ${made.time} (${made.zone}).`,
    !items.length &&
      !units &&
      !sheet.unitsUnread.length &&
      'Nothing is to be taken.',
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

const rest = (all: string, some: string) =>
  unitsDecimal(decimalUnits(all) - decimalUnits(some));
/** The rows of a sheet, each with its own share of what is there. */
export function toTakeRows(
  sheet: PickSheet,
): readonly { readonly rowId: string; readonly values: EngineRow }[] {
  return sheet.groups.flatMap((group) => {
    const row = (
      { entityId, recordId, name, day }: PickSheetLine['record'],
      values: EngineRow,
    ): EngineRow => ({
      [C.place]: group.place,
      [C.forRecord]: recordId,
      [C.forName]: name,
      [C.forType]: entityId,
      [C.day]: day,
      ...values,
    });
    return [
      ...group.items.flatMap((item) =>
        item.lines.map((line) =>
          row(line.record, {
            [C.takes]: 'goods',
            [C.itemName]: item.what,
            [C.unit]: item.unit,
            [C.there]:
              item.there === null
                ? 'Not known'
                : `${item.there}${item.unit ? ` ${item.unit}` : ''}`,
            [C.needed]: line.take,
            [C.gets]: line.gets,
            [C.short]: line.gets === null ? null : rest(line.take, line.gets),
            [C.which]: takeWords(line) ?? '',
          }),
        ),
      ),
      ...group.units.map((unit) =>
        row(unit.record, {
          [C.takes]: 'unit',
          [C.itemName]: unit.what,
          [C.unit]: null,
          [C.there]: '',
          [C.needed]: unit.take,
          // Nobody can fetch what nobody chose, or what is lost.
          [C.gets]:
            unit.noPlace === 'notChosen' || unit.noPlace === 'lost'
              ? null
              : unit.take,
          [C.short]:
            unit.noPlace === 'notChosen' || unit.noPlace === 'lost'
              ? null
              : '0',
          [C.which]: bookedWords(unit, sheet.made.zone),
        }),
      ),
    ].map((values, at) => ({
      rowId: `${group.placeId ?? ''}/${String(at)}`,
      values,
    }));
  });
}

type ToTake = PickSheet | NoPickSheet;
/** By this person's own reads, of the days asked. */
export const toTakeAt = (at: EnginePrepareAt): Promise<ToTake> =>
  pickSheetRead(at.pool, at.queries).sheet(at.view, at.company, {
    ...at.period!,
    undated: at.asked?.has(UNDATED_TOO) === true,
  });
export function toTake(prepared: unknown): EngineRelation {
  const sheet = prepared as ToTake;
  return 'withheld' in sheet
    ? { kind: 'refused', why: sheet.withheld }
    : { kind: 'rows', rows: toTakeRows(sheet) };
}
export const toTakeSays = (prepared: unknown): readonly string[] => {
  const sheet = prepared as ToTake;
  return 'withheld' in sheet ? [] : toTakeSaid(sheet);
};
