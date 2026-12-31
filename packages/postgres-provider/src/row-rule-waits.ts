/**
 * BANK-RULES-1: what a person has to know of the other rows before one row is
 * made something of. It goes by what FITS the rule, whatever a row was booked
 * by, on every account its source shows; a rule never goes by itself while this
 * says anything.
 */
import type { ProvidedSource } from '../../canonical-model/src/engine-sources.js';
import type { RowRule } from '../../canonical-model/src/row-rule.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SourceRowsOfRecord } from './engine-source-list.js';

/** At most so many rows are looked through; more is said. */
export const ROWS_LOOKED_THROUGH = 20_000;

export interface RowWait {
  readonly why:
    /** Another one fits in the same week or month. */
    | 'once'
    /** An earlier one is not done, and a part is worked out from a balance. */
    | 'earlier'
    /** Not all the rows could be looked at. */
    | 'unseen';
  /** The other rows by their lasting keys, the oldest first. */
  readonly rows: readonly string[];
  readonly says: string;
}
export interface Fitting {
  readonly key: string;
  readonly day: string | null;
  readonly done: boolean;
  /** "2026-04-02, 850.00 CAD". */
  readonly shown: string;
}

/** The first and last day of the week (from Monday) or month of a day. */
export function periodOf(
  day: string,
  once: 'week' | 'month',
): { readonly from: string; readonly to: string } {
  const at = new Date(`${day}T00:00:00Z`);
  const iso = (one: Date) => one.toISOString().slice(0, 10);
  const [year, month] = [at.getUTCFullYear(), at.getUTCMonth()];
  if (once === 'month')
    return {
      from: iso(new Date(Date.UTC(year, month, 1))),
      to: iso(new Date(Date.UTC(year, month + 1, 0))),
    };
  const monday = at.getUTCDate() - ((at.getUTCDay() + 6) % 7);
  return {
    from: iso(new Date(Date.UTC(year, month, monday))),
    to: iso(new Date(Date.UTC(year, month, monday + 6))),
  };
}
export const readsBalance = (rule: RowRule): boolean =>
  rule.make.lines?.parts.some(({ take }) => take.kind === 'rate') ?? false;

export async function waitsOf(
  rowsOf: SourceRowsOfRecord,
  view: RequestRuntimeView,
  company: string,
  source: ProvidedSource,
  rule: RowRule,
  row: { readonly key: string; readonly day: string | null },
  /** The row as it is told, when the rule fits it; else null. */
  fitting: (
    rowId: string,
    values: Readonly<Record<string, string | null>>,
  ) => Fitting | null,
): Promise<readonly RowWait[]> {
  const { day: dayColumn } = source.carries ?? {};
  if (!dayColumn) return [];
  return waitsAmong(source, rule, row, async (among) => {
    const found = await rowsOf(view, {
      sourceId: source.sourceId,
      company,
      among: { ...among, dayColumnId: dayColumn.columnId },
      most: ROWS_LOOKED_THROUGH,
    });
    if (!found || found.more || found.leftOut) return null;
    return found.rows
      .flatMap(({ rowId, values }) => {
        const one = rowId === row.key ? null : fitting(rowId, values);
        return one ? [one] : [];
      })
      .sort((a, b) =>
        `${a.day ?? ''} ${a.key}` < `${b.day ?? ''} ${b.key}` ? -1 : 1,
      );
  });
}

/** The same, of the other rows wherever they were read: those that the rule fits in
 * these days, the oldest first, without this one; null where not all were read. */
export async function waitsAmong(
  source: ProvidedSource,
  rule: RowRule,
  { day }: { readonly key: string; readonly day: string | null },
  others: (
    among: Pick<
      NonNullable<Parameters<SourceRowsOfRecord>[1]['among']>,
      'from' | 'to' | 'but'
    >,
  ) => Promise<readonly Fitting[] | null>,
): Promise<readonly RowWait[]> {
  const { done, called = 'row' } = source.carries ?? {};
  if (!source.carries?.day || day === null) return [];
  const named = (all: readonly Fitting[]) =>
    `${all
      .slice(0, 3)
      .map(({ shown }) => shown)
      .join(
        '; ',
      )}${all.length > 3 ? `; and ${String(all.length - 3)} more` : ''}`;
  const unseen: RowWait = {
    why: 'unseen',
    rows: [],
    says: `Not every ${called} could be looked at, so it is not known whether “${rule.label}” fits another one too.`,
  };
  const waits: RowWait[] = [];
  if (rule.once) {
    const all = await others(periodOf(day, rule.once));
    if (!all) waits.push(unseen);
    else if (all.length) {
      const over = all.filter((one) => one.done);
      waits.push({
        why: 'once',
        rows: all.map(({ key }) => key),
        says: over.length
          ? `“${rule.label}” is for one ${called} in a ${rule.once}, and one is done already: ${named(over)}. Look whether this is the same thing twice.`
          : `“${rule.label}” is for one ${called} in a ${rule.once}, and it fits another one too: ${named(all)}. Look which one it is.`,
      });
    }
  }
  if (readsBalance(rule)) {
    // One of the same day may be the earlier one: nobody can tell.
    const all = await others({
      to: day,
      ...(done && { but: { columnId: done.columnId, value: done.value } }),
    });
    if (!all) {
      if (!waits.includes(unseen)) waits.push(unseen);
    } else if (all.length)
      waits.push({
        why: 'earlier',
        rows: all.map(({ key }) => key),
        says: `A part is worked out from a balance, and an earlier ${called} that “${rule.label}” fits is not done: ${named(all)}. Do that one first, or the parts are wrong.`,
      });
  }
  return waits;
}
