/**
 * BANK-RULES-1: the readers of `row-make-source.ts`. What was made: the statement
 * asks the right to read each type itself. The rows and their rules: the rows of
 * other sources as this person reads them, each beside the rules of the company.
 */
import type { ProvidedSource } from '../../canonical-model/src/engine-sources.js';
import { fitRowId } from '../../canonical-model/src/row-make-ids.js';
import type { ROW_FIT_STANDS } from '../../canonical-model/src/row-make-source.js';
import {
  ROW_FITS,
  ROW_FITS_DAYS,
  ROW_FITS_SOURCE,
  ROW_MAKES,
  ROW_MAKES_PROVIDER,
  ROW_MAKES_SOURCE,
  type RowFitsDetail,
} from '../../canonical-model/src/row-make-source.js';
import { fitsRows } from '../../canonical-model/src/row-rule.js';
import { withinTime } from '../../runtime/src/request-deadline.js';
import {
  type EnginePrepareAsk,
  type EngineRelation,
  type EngineRow,
  registerEngineSourceReader,
} from './engine-source-reads.js';
import { SourceListRefusal } from './engine-read-common.js';
import {
  dayMoved,
  judged,
  readRow,
  type RowRead,
  wordsOf,
} from './row-rule-judge.js';
import { dayIn, learntRules, rowRulesOf } from './row-rule-learnt.js';
import { ROWS_LOOKED_THROUGH } from './row-rule-waits.js';
import { moduleRead } from './stock-numbers-read.js';

/** One of these per row at most: what was made of it already. */
const madeOf = async ({ pool, view, company }: EnginePrepareAsk) =>
  new Map(
    (
      await moduleRead(pool, view, (client) =>
        client.query<{ row: string; types: string[] }>(
          `SELECT thing || ' ' || row_key AS row, array_agg(DISTINCT record_type_id) AS types
             FROM north_star_internal.row_makes_source($1,$2) WHERE stands='stands' GROUP BY 1`,
          [company, view.release.releaseId],
        ),
      )
    ).rows.map(({ row, types }) => [row, types] as const),
  );

/** So long a list waits for what is only a hint. */
const HINT_TIME = 1_500;
/** Each holds a connection of its own while it is read. */
const LISTS_AT_ONCE = 4;
/** More rows than a list may hold, or no time left to read them. */
export const isTooMany = (error: unknown): boolean =>
  (error instanceof SourceListRefusal &&
    error.code === 'SOURCE_LIST_TOO_MANY') ||
  // The database's own word for a statement that took too long.
  (error as { readonly code?: unknown } | null)?.code === '57014';

async function rowsAndRules(ask: EnginePrepareAsk): Promise<EngineRelation> {
  const { view, company, pool, rowsOf, partIds, remaining } = ask;
  const declared = (id: string): ProvidedSource | undefined =>
    (view.engines?.sources ?? []).find(({ sourceId }) => sourceId === id);
  const detail = declared(ROW_FITS_SOURCE)?.detail as RowFitsDetail | undefined;
  if (!rowsOf || !detail) return { kind: 'refused' };
  const [today, made] = await Promise.all([
    dayIn(pool, view, company),
    madeOf(ask),
  ]);
  const rules = rowRulesOf(view).filter(fitsRows);
  const F = ROW_FITS;
  const rows: { rowId: string; values: EngineRow }[] = [];
  let partly = false;
  /** Lists that hold too much, or took too long: named, and the others are told. */
  const unread: string[] = [];
  // By what the rows are: two lists may show the same ones, each with its rules.
  const things = new Map<
    string,
    Map<string, { readonly of: ReadonlyMap<string, RowRead>; row: RowRead }>
  >();
  // Only a source this person may read a part of; its own reader asks again.
  // Side by side, so that a slow one takes no time of the others.
  const ids = [...new Set(partIds.map((partId) => detail.parts[partId]))];
  const lists = ids.flatMap((id) => {
    const source = id === undefined ? undefined : declared(id);
    return source?.carries ? [{ source, carries: source.carries }] : [];
  });
  type Told = Awaited<ReturnType<typeof readOf>>;
  const readOf = async ({ source, carries }: (typeof lists)[number]) =>
    withinTime(remaining() * 0.8, async () => {
      const { day, done } = carries;
      const read = await rowsOf(view, {
        sourceId: source.sourceId,
        company,
        ...(day && {
          among: {
            dayColumnId: day.columnId,
            from: dayMoved(today, 1 - ROW_FITS_DAYS),
            to: today,
            ...(done && {
              but: { columnId: done.columnId, value: done.value },
            }),
          },
        }),
        most: ROWS_LOOKED_THROUGH,
      });
      return { read };
    }).catch((error: unknown) => {
      if (isTooMany(error)) return null;
      throw error;
    });
  const told: Told[] = [];
  for (let from = 0; from < lists.length; from += LISTS_AT_ONCE)
    told.push(
      ...(await Promise.all(
        lists.slice(from, from + LISTS_AT_ONCE).map(readOf),
      )),
    );
  for (const [at, { source, carries }] of lists.entries()) {
    const seen = told[at]?.read;
    // Its time was over, or it holds more than a list may.
    if (seen === undefined || seen?.more) {
      unread.push(
        ...partIds.filter((partId) => detail.parts[partId] === source.sourceId),
      );
      continue;
    }
    if (!seen) {
      partly = true;
      continue;
    }
    partly ||= seen.leftOut;
    const { thing } = carries;
    const rowsHere = things.get(thing) ?? new Map<string, never>();
    things.set(thing, rowsHere);
    for (const { rowId, values } of seen.rows) {
      const row = readRow(source, rowId, values);
      const known = rowsHere.get(rowId);
      if (known) (known.of as Map<string, RowRead>).set(source.sourceId, row);
      else rowsHere.set(rowId, { of: new Map([[source.sourceId, row]]), row });
    }
  }
  for (const [thing, rowsHere] of things) {
    const meant = rules.filter(
      (rule) => declared(rule.sourceId)?.carries?.thing === thing,
    );
    for (const [rowId, { of: reads, row }] of rowsHere) {
      const { source, values } = row;
      const types = made.get(`${thing} ${rowId}`) ?? [];
      const open = meant.filter(
        (rule) =>
          reads.has(rule.sourceId) && !types.includes(rule.make.entityId),
      );
      const name = fitRowId(thing, rowId);
      if ([...reads.values()].some(({ done }) => done) || !open.length)
        continue;
      const { fit } = judged(open, ({ sourceId }) => reads.get(sourceId));
      const label = (of: string) =>
        open.find(({ ruleId }) => ruleId === of)!.label;
      const [stands, rule, why] = ((): [
        keyof typeof ROW_FIT_STANDS,
        string | null,
        string | null,
      ] => {
        switch (fit.fits) {
          case 'one':
            return ['one', label(fit.ruleId), null];
          case 'several':
            return [
              'several',
              fit.ruleIds.map(label).join(', '),
              'Two or more fit, so a person chooses one.',
            ];
          case 'almost':
            return [
              'almost',
              fit.guesses.map(({ ruleId }) => label(ruleId)).join(', '),
              fit.guesses.length === 1
                ? `${fit.guesses[0]!.miss}.`
                : fit.guesses
                    .map(({ ruleId, miss }) => `“${label(ruleId)}”: ${miss}.`)
                    .join(' '),
            ];
          case 'none':
            return ['none', null, null];
        }
      })();
      const amount =
        source.carries!.amount && values[source.carries!.amount.columnId];
      rows.push({
        rowId: name,
        values: {
          [F.day]: row.day,
          [F.list]: source.sourceId,
          [F.what]: wordsOf(row) || null,
          [F.amount]: row.currency === null ? null : (amount ?? null),
          [F.currency]: row.currency,
          [F.stands]: stands,
          [F.rule]: rule,
          [F.why]: why,
        },
      });
    }
  }
  if (rows.length > ROWS_LOOKED_THROUGH) return { kind: 'tooMany' };
  return {
    kind: 'rows',
    rows,
    ...(partly && { partly: true as const }),
    ...(unread.length && { unread }),
  };
}

registerEngineSourceReader({
  provider: ROW_MAKES_PROVIDER,
  prepare: (ask) =>
    ask.sourceId === ROW_FITS_SOURCE ? rowsAndRules(ask) : null,
  shown: async ({ pool, view, company, rowsOf }, sourceId, rows) => {
    const found = new Map<string, EngineRow>();
    if (sourceId !== ROW_MAKES_SOURCE || !rowsOf) return found;
    const asked = new Set(rows.map(({ rowId }) => rowId));
    // A hint: where it cannot be worked out, the list and its undo still stand.
    const learnt =
      (await withinTime(HINT_TIME, () =>
        learntRules({ pool, rowsOf }, view, company),
      ).catch(() => null)) ?? [];
    for (const { makeIds, times, says } of learnt)
      for (const makeId of makeIds)
        if (asked.has(makeId))
          found.set(makeId, {
            [ROW_MAKES.again]: `Booked the same way ${String(times)} times: ${says}`,
          });
    return found;
  },
  source: (at, _sourceId, partIds) =>
    Promise.resolve({
      kind: 'statement',
      text: `SELECT m.*, m.record_type_id || ' ' || m.record_id::text AS record,
          coalesce(m.rule_label, 'A person') AS rule FROM north_star_internal.row_makes_source($1, $2) m
        WHERE 'northstar.rows:part.' || replace(split_part(m.record_type_id, ':', 2), '.', '_') = ANY($3::text[])`,
      values: [
        at.companies[0]!.company,
        at.view.release.releaseId,
        [...partIds],
      ],
      columns: {
        record: ROW_MAKES.record,
        record_type_id: ROW_MAKES.kind,
        rule: ROW_MAKES.rule,
        books: ROW_MAKES.books,
        by_itself: ROW_MAKES.alone,
        made_on: ROW_MAKES.made,
        made_by: ROW_MAKES.by,
        stands: ROW_MAKES.stands,
        undone_on: ROW_MAKES.undone,
        undone_by: ROW_MAKES.undoneBy,
      },
    }),
});
