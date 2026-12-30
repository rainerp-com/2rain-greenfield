/**
 * BANK-RULES-1: "Make this a rule?", after the second time. It looks at what a
 * person booked by hand, by a rule that leaves the parts to them, finds the row
 * they booked the same way before, and says the rule both fit. It goes by the
 * rows as this person may read them, proposes one only when it fits no other row
 * of the last 31 days, and writes nothing. It names no source and no type.
 */
import type { Pool } from 'pg';

import type { ProvidedSource } from '../../canonical-model/src/engine-sources.js';
import {
  fitsRows,
  type RowPart,
  type RowRule,
} from '../../canonical-model/src/row-rule.js';
import {
  learnCondition,
  type LearntRow,
} from '../../canonical-model/src/row-rule-learn.js';
import { learntRule } from '../../customization/src/row-rule-learnt.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { companyDays } from './condition-sql.js';
import type { SourceRowsOfRecord } from './engine-source-list.js';
import {
  dayMoved,
  missesOf,
  placesOf,
  readRow,
  type RowRead,
} from './row-rule-judge.js';
import { ROWS_LOOKED_THROUGH } from './row-rule-waits.js';
import { moduleRead } from './stock-numbers-read.js';

/** The days a rule is held against before anybody agrees to it. */
export const DAYS_LOOKED_BACK = 31;

export const rowRulesOf = (view: RequestRuntimeView): readonly RowRule[] =>
  ((view.projections.query.payload as { readonly rowRules?: unknown })
    .rowRules ?? []) as readonly RowRule[];

/** The company's day now. */
export const dayIn = async (
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
): Promise<string> =>
  (await moduleRead(pool, view, (client) => companyDays(client, [company])))[0]!
    .day;

export interface Learnt {
  /** The makes it was learnt from. */
  readonly makeIds: readonly string[];
  readonly times: number;
  /** `declareRowRule`, as a person would have typed it. */
  readonly patch: Readonly<Record<string, unknown>>;
  readonly says: string;
}
interface Made {
  readonly makeId: string;
  readonly thing: string;
  readonly rowKey: string;
  readonly ruleId: string;
  readonly said: readonly RowPart[] | null;
}

/** The texts of a row a rule can go by: the usual one, or else all it has. */
const textsOf = ({ source, values }: RowRead): Record<string, string> =>
  Object.fromEntries(
    source.columns.flatMap(({ columnId, value }) =>
      (source.carries?.words
        ? columnId === source.carries.words.columnId
        : value.kind === 'text') && values[columnId]
        ? [[columnId, values[columnId]]]
        : [],
    ),
  );
const learntRow = (row: RowRead): LearntRow => ({
  day: row.day,
  cents: row.cents,
  currency: row.currency,
  texts: textsOf(row),
});

/**
 * Every rule that could be made of what stands as booked by hand; with `row`,
 * the one that this row, booked just now, gives together with one before it.
 */
export async function learntRules(
  {
    pool,
    rowsOf,
  }: { readonly pool: Pool; readonly rowsOf: SourceRowsOfRecord },
  view: RequestRuntimeView,
  company: string,
  row?: { readonly thing: string; readonly rowKey: string },
): Promise<readonly Learnt[]> {
  const all = rowRulesOf(view);
  const byHand = new Map(
    all.filter((rule) => !fitsRows(rule)).map((rule) => [rule.ruleId, rule]),
  );
  if (!byHand.size) return [];
  const sourceOf = (id: string): ProvidedSource | undefined =>
    (view.engines?.sources ?? []).find((one) => one.sourceId === id);
  const makes = await moduleRead(
    pool,
    view,
    async (client) =>
      (
        await client.query<Made>(
          `SELECT row_id AS "makeId", thing, row_key AS "rowKey", rule_id AS "ruleId", said
             FROM north_star_internal.row_makes_source($1,$2)
            WHERE stands='stands' AND by_itself='no' AND rule_id = ANY($3::text[])
            ORDER BY made_on DESC, row_id LIMIT 5000`,
          [company, view.release.releaseId, [...byHand.keys()]],
        )
      ).rows,
  );
  const alike = new Map<string, Made[]>();
  for (const made of makes) {
    const key = JSON.stringify([made.ruleId, made.said]);
    alike.set(key, [...(alike.get(key) ?? []), made]);
  }
  const now = (made: Made) =>
    made.thing === row?.thing && made.rowKey === row.rowKey;
  const found: Learnt[] = [];
  let today: string | undefined;
  /** Of each source the rows of the last days, read once; null: not all. */
  const lately = new Map<string, Promise<readonly RowRead[] | null>>();
  const latelyOf = (source: ProvidedSource, to: string) => {
    const known = lately.get(source.sourceId);
    if (known) return known;
    const day = source.carries?.day;
    const read = rowsOf(view, {
      sourceId: source.sourceId,
      company,
      ...(day && {
        among: {
          dayColumnId: day.columnId,
          from: dayMoved(to, 1 - DAYS_LOOKED_BACK),
          to,
        },
      }),
      most: ROWS_LOOKED_THROUGH,
    }).then((seen) =>
      !seen || seen.more || seen.leftOut
        ? null
        : seen.rows.map(({ rowId, values }) => readRow(source, rowId, values)),
    );
    lately.set(source.sourceId, read);
    return read;
  };
  for (const group of alike.values()) {
    if (group.length < 2 || (row && !group.some(now))) continue;
    // The newest two; the one of this press is the newest of all.
    const two = [
      ...group.filter(now),
      ...group.filter((made) => !now(made)),
    ].slice(0, 2);
    const by = byHand.get(two[0]!.ruleId)!;
    const source = sourceOf(by.sourceId);
    if (!source?.carries) continue;
    const seen = await rowsOf(view, {
      sourceId: by.sourceId,
      company,
      rowIds: two.map(({ rowKey }) => rowKey),
      most: 2,
    });
    const rows = (seen?.rows ?? []).map(({ rowId, values }) =>
      readRow(source, rowId, values),
    );
    if (rows.length !== 2) continue;
    // One that is there already says it: another would only make two that fit.
    const there = all.filter(
      (rule) =>
        fitsRows(rule) &&
        sourceOf(rule.sourceId)?.carries?.thing === source.carries!.thing,
    );
    if (there.some((rule) => rows.some((one) => !missesOf(rule, one).length)))
      continue;
    const learnt = learnCondition(rows.map(learntRow));
    const rule =
      learnt &&
      learntRule(
        by,
        source.carries,
        learnt,
        two[0]!.said,
        placesOf(rows[0]!.currency),
        all.map(({ label }) => label),
      );
    if (!rule) continue;
    const fits = (one: RowRead) =>
      missesOf({ ...by, ...rule.fits }, one).length === 0;
    if (!rows.every(fits)) continue;
    today ??= await dayIn(pool, view, company);
    const others = await latelyOf(source, today);
    const same = new Set(group.map(({ rowKey }) => rowKey));
    if (!others || others.some((one) => !same.has(one.key) && fits(one)))
      continue;
    found.push({
      makeIds: group.map(({ makeId }) => makeId),
      times: group.length,
      patch: rule.patch,
      says: rule.says,
    });
  }
  return found;
}
