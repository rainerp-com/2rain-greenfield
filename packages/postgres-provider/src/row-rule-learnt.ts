/**
 * BANK-RULES-1: "Make this a rule?", after the second time. It looks at what a
 * person booked by hand, by a rule that leaves the parts to them, finds the row
 * they booked the same way before, and says the rule both fit. It goes by the
 * rows as this person may read them, proposes one only when it fits no other row
 * of the last 31 days, and writes nothing. It names no source and no type.
 */
import type { Pool } from 'pg';

import { plainWords } from '../../canonical-model/src/condition.js';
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
import {
  type EntryBinding,
  learntRule,
  saidOfWhole,
} from '../../customization/src/row-rule-learnt.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { companyDays } from './condition-sql.js';
import type { SourceRowsOfRecord } from './engine-source-list.js';
import {
  dayMoved,
  missesOf,
  placesOf,
  readRow,
  type RowRead,
  wordsOf,
} from './row-rule-judge.js';
import { ROWS_LOOKED_THROUGH } from './row-rule-waits.js';
import { moduleRead } from './stock-numbers-read.js';

/** The days a rule is held against before anybody agrees to it. */
export const DAYS_LOOKED_BACK = 31;

export const rowRulesOf = (view: RequestRuntimeView): readonly RowRule[] =>
  ((view.projections.query.payload as { readonly rowRules?: unknown })
    .rowRules ?? []) as readonly RowRule[];

/** How a type is posted by itself, if it is: which field is its day, its account. */
export const entryBindingOf = (
  view: RequestRuntimeView,
  entityId: string,
): EntryBinding | null => {
  for (const one of parsePinnedOperationCatalog(
    view.projections.operation.payload,
  )) {
    const binding = (
      one as {
        readonly documentPosting?: Partial<EntryBinding> & {
          readonly header?: { readonly entity?: string };
        };
      }
    ).documentPosting;
    if (
      one.lifecycle !== 'retired' &&
      binding?.header?.entity === entityId &&
      binding.roles?.account &&
      binding.roles.side &&
      binding.options
    )
      return { roles: binding.roles, options: binding.options };
  }
  return null;
};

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
  readonly books: string;
}

/** So many of them are looked at; beyond it no rule is proposed. */
const MADE_MOST = 5000;
/** What was booked by hand by these rules and stands, the newest first. */
const madeByHand = async (
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  ruleIds: readonly string[],
): Promise<readonly Made[]> =>
  moduleRead(
    pool,
    view,
    async (client) =>
      (
        await client.query<Made>(
          `SELECT row_id AS "makeId", thing, row_key AS "rowKey", rule_id AS "ruleId", said, books
             FROM north_star_internal.row_makes_source($1,$2)
            WHERE stands='stands' AND by_itself='no' AND rule_id = ANY($3::text[])
            ORDER BY made_on DESC, row_id LIMIT ${String(MADE_MOST)}`,
          [company, view.release.releaseId, ruleIds],
        )
      ).rows,
  );

/** Its words without the numbers, which are others each time. */
const wordsAlone = (row: RowRead) =>
  plainWords(wordsOf(row))
    .split(' ')
    .filter((one) => !/^\d+$/u.test(one))
    .join(' ');
const BEFORE_MOST = 500;
/** Of one account the newest: each is held beside each other one. */
const COMPARED_MOST = 150;
/** How a row with the same words was booked by hand last, as the answers of the
 * form: a person reads it, changes it and says yes. Null: no such row. The memory
 * of CHOICE-MEMORY-1 cannot say it: what the ledger reads whole takes no field of
 * a company beside it (plan 10.6), so the notes of what was made are asked. */
export async function bookedBefore(
  {
    pool,
    rowsOf,
  }: { readonly pool: Pool; readonly rowsOf: SourceRowsOfRecord },
  view: RequestRuntimeView,
  company: string,
  row: RowRead,
  rule: RowRule,
): Promise<{
  readonly fills: Readonly<Record<string, string>>;
  /** Records a part was for. */
  readonly beside: readonly string[];
  readonly says: string;
} | null> {
  const { asks } = rule.make.lines ?? {};
  const words = wordsAlone(row);
  if (!asks || !words) return null;
  const makes = (await madeByHand(pool, view, company, [rule.ruleId]))
    .filter(({ said, thing }) => said && thing === row.thing)
    .slice(0, BEFORE_MOST);
  if (!makes.length) return null;
  const seen = await rowsOf(view, {
    sourceId: row.source.sourceId,
    company,
    rowIds: makes.map(({ rowKey }) => rowKey),
    most: BEFORE_MOST,
  });
  const rows = new Map(
    (seen?.rows ?? []).map(({ rowId, values }) => [
      rowId,
      readRow(row.source, rowId, values),
    ]),
  );
  const alike = makes.flatMap(({ rowKey, said }) => {
    const one = rows.get(rowKey);
    return one &&
      one.currency === row.currency &&
      (one.cents ?? 0n) < 0n === (row.cents ?? 0n) < 0n &&
      wordsAlone(one) === words
      ? [{ one, said: said! }]
      : [];
  });
  const [last] = alike.sort((a, b) =>
    (a.one.day ?? '') < (b.one.day ?? '') ? 1 : -1,
  );
  if (!last) return null;
  const way = JSON.stringify(last.said);
  const same = alike.filter(({ said }) => JSON.stringify(said) === way).length;
  const beside: string[] = [];
  const fills: Record<string, string> = {};
  last.said.forEach(({ take, fields }, at) => {
    const fixed = (fieldId: string) => {
      const value = fields.find((field) => field.fieldId === fieldId)?.value;
      return value?.from === 'fixed' ? value.value : undefined;
    };
    const on = `parts.${String(at)}`;
    fills[`${on}.to`] = fixed(asks.fieldId) ?? '';
    fills[`${on}.how`] = take.kind;
    if (take.kind === 'amount') fills[`${on}.much`] = take.amount;
    if (take.kind === 'share') fills[`${on}.much`] = take.percent;
    const record = asks.linkIds?.map(fixed).find(Boolean);
    if (record) {
      fills[`${on}.beside`] = record;
      beside.push(record);
    }
  });
  return {
    fills,
    beside,
    says: `Filled in as a row with the same words was booked${last.one.day === null ? ' before' : ` on ${last.one.day}`}${same < alike.length ? `. Rows with these words did not all go the same way: ${String(same)} of ${String(alike.length)} went as this one` : same > 1 ? `, ${String(same)} times so far` : ''}. Change it where this is something else.`,
  };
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
  // BATCH-296: on a row with an amount, such as a line of the bank, what booked
  // nothing was only asked for (CARD-1). It is no way of booking, and a rule made
  // of it would stand beside those that book the row.
  const makes = (
    await madeByHand(pool, view, company, [...byHand.keys()])
  ).filter(
    ({ books, ruleId }) =>
      books === 'yes' ||
      !sourceOf(byHand.get(ruleId)!.sourceId)?.carries?.amount,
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
  /** The rows of these makes, each source read once. */
  const groups = [...alike.values()]
    .filter((group) => group.length > 1 && (!row || group.some(now)))
    .map((group) => [
      ...group.filter(now),
      ...group.filter((made) => !now(made)).slice(0, COMPARED_MOST),
    ]);
  const booked = new Map<string, RowRead>();
  for (const id of new Set(
    groups.map(([one]) => byHand.get(one!.ruleId)!.sourceId),
  )) {
    const source = sourceOf(id);
    if (!source?.carries) continue;
    const keys = groups.flatMap((group) =>
      byHand.get(group[0]!.ruleId)!.sourceId === id
        ? group.map(({ rowKey }) => rowKey)
        : [],
    );
    const seen = await rowsOf(view, {
      sourceId: id,
      company,
      rowIds: keys,
      most: keys.length,
    });
    for (const { rowId, values } of seen?.rows ?? [])
      booked.set(`${id} ${rowId}`, readRow(source, rowId, values));
  }
  /** The rows of a source that a person booked, whatever way; read once, and only
   * where a rule could be proposed. */
  const byPerson = new Map<
    string,
    Promise<readonly { readonly way: string; readonly row: RowRead }[] | null>
  >();
  const wayOf = ({ ruleId, said }: Made) => JSON.stringify([ruleId, said]);
  const byPersonOf = (source: ProvidedSource) => {
    const known = byPerson.get(source.sourceId);
    if (known) return known;
    const own = new Map(
      makes
        .filter(({ thing }) => thing === source.carries!.thing)
        .map((made) => [made.rowKey, wayOf(made)]),
    );
    const read = rowsOf(view, {
      sourceId: source.sourceId,
      company,
      rowIds: [...own.keys()],
      most: own.size,
    }).then((seen) =>
      seen && makes.length < MADE_MOST
        ? seen.rows.map(({ rowId, values }) => ({
            way: own.get(rowId)!,
            row: readRow(source, rowId, values),
          }))
        : null,
    );
    byPerson.set(source.sourceId, read);
    return read;
  };
  for (const group of groups) {
    const by = byHand.get(group[0]!.ruleId)!;
    const binding = entryBindingOf(view, by.make.entityId);
    const source = sourceOf(by.sourceId);
    if (!source?.carries) continue;
    // One that is there already says it: another would only make two that fit.
    const there = all.filter(
      (rule) =>
        fitsRows(rule) &&
        sourceOf(rule.sourceId)?.carries?.thing === source.carries!.thing,
    );
    const left = group.flatMap((made) => {
      const one = booked.get(`${by.sourceId} ${made.rowKey}`);
      return one && !there.some((rule) => !missesOf(rule, one).length)
        ? [{ made, one }]
        : [];
    });
    const same = new Set(group.map(({ rowKey }) => rowKey));
    // Many things go to one account: a row and the one most like it, by words.
    while (left.length > 1) {
      const { made, one } = left.shift()!;
      if (row && !now(made)) break;
      const [learnt] = left
        .flatMap(
          (other) => learnCondition([one, other.one].map(learntRow)) ?? [],
        )
        .sort((a, b) => b.words.words.length - a.words.words.length);
      const rule =
        learnt &&
        learntRule(
          by,
          source.carries,
          learnt,
          made.said,
          placesOf(one.currency),
          all.map(({ label }) => label),
          binding ? saidOfWhole(by, binding, source) : [],
        );
      if (!rule) continue;
      const fits = (any: RowRead) =>
        missesOf({ ...by, ...rule.fits }, any).length === 0;
      const together = [
        ...(fits(one) ? [made] : []),
        ...left.filter((other) => fits(other.one)).map((other) => other.made),
      ];
      if (together.length < 2 || together[0] !== made) continue;
      for (let at = left.length - 1; at >= 0; at -= 1)
        if (together.includes(left[at]!.made)) left.splice(at, 1);
      // Another one went elsewhere, however long ago: no rule can say which.
      const booked = await byPersonOf(source);
      if (
        !booked ||
        booked.some(({ way, row }) => way !== wayOf(made) && fits(row))
      )
        continue;
      today ??= await dayIn(pool, view, company);
      const others = await latelyOf(source, today);
      if (!others || others.some((any) => !same.has(any.key) && fits(any)))
        continue;
      found.push({
        makeIds: together.map(({ makeId }) => makeId),
        times: together.length,
        patch: rule.patch,
        says: rule.says,
      });
    }
  }
  return found;
}
