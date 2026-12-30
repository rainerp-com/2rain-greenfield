/**
 * BANK-RULES-1: the readers of `row-make-source.ts`. What was made: the statement
 * asks the right to read each type itself. The rows and their rules: the rows of
 * other sources as this person reads them, each beside the rules of the company.
 */
import type { ProvidedSource } from '../../canonical-model/src/engine-sources.js';
import { fitRowId } from '../../canonical-model/src/row-make-ids.js';
import type {
  ROW_FIT_STANDS} from '../../canonical-model/src/row-make-source.js';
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
import {
  type EnginePrepareAsk,
  type EngineRelation,
  type EngineRow,
  registerEngineSourceReader,
} from './engine-source-reads.js';
import { dayMoved, judged, readRow, wordsOf } from './row-rule-judge.js';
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

async function rowsAndRules(ask: EnginePrepareAsk): Promise<EngineRelation> {
  const { view, company, pool, rowsOf, partIds } = ask;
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
  const shown = new Set<string>();
  // Only a source this person may read a part of; its own reader asks again.
  for (const id of new Set(partIds.map((partId) => detail.parts[partId]))) {
    const source = id === undefined ? undefined : declared(id);
    if (!source?.carries) continue;
    const { day, done, thing } = source.carries;
    const seen = await rowsOf(view, {
      sourceId: source.sourceId,
      company,
      ...(day && {
        among: {
          dayColumnId: day.columnId,
          from: dayMoved(today, 1 - ROW_FITS_DAYS),
          to: today,
          ...(done && { but: { columnId: done.columnId, value: done.value } }),
        },
      }),
      most: ROWS_LOOKED_THROUGH,
    });
    if (!seen) {
      partly = true;
      continue;
    }
    if (seen.more || rows.length + seen.rows.length > ROWS_LOOKED_THROUGH)
      return { kind: 'tooMany' };
    partly ||= seen.leftOut;
    const meant = rules.filter(
      (rule) => declared(rule.sourceId)?.carries?.thing === thing,
    );
    for (const { rowId, values } of seen.rows) {
      const row = readRow(source, rowId, values);
      const types = made.get(`${thing} ${rowId}`) ?? [];
      const open = meant.filter(
        (rule) =>
          rule.sourceId === source.sourceId &&
          !types.includes(rule.make.entityId),
      );
      const name = fitRowId(thing, rowId);
      // Two lists may show one row; it stands here once.
      if (row.done || !open.length || shown.has(name)) continue;
      shown.add(name);
      const { fit } = judged(open, () => row);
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
        source.carries.amount && values[source.carries.amount.columnId];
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
  return { kind: 'rows', rows, ...(partly && { partly: true as const }) };
}

registerEngineSourceReader({
  provider: ROW_MAKES_PROVIDER,
  prepare: (ask) =>
    ask.sourceId === ROW_FITS_SOURCE ? rowsAndRules(ask) : null,
  shown: async ({ pool, view, company, rowsOf }, sourceId, rows) => {
    const found = new Map<string, EngineRow>();
    if (sourceId !== ROW_MAKES_SOURCE || !rowsOf) return found;
    const asked = new Set(rows.map(({ rowId }) => rowId));
    for (const { makeIds, times, says } of await learntRules(
      { pool, rowsOf },
      view,
      company,
    ))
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
