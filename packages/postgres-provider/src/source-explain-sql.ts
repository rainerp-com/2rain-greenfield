/**
 * EXPLAIN-1: the lines of a report that are over a limit, taken apart by the
 * database: only those lines are read again, both columns of the report under
 * each other, and every column they can be taken apart by in one statement. The
 * largest changes come out with their sums, the others as one, and all of them
 * added up, so that it can be seen that nothing is missing. Every value is bound.
 */
import type { PoolClient } from 'pg';
import { z } from 'zod';

import {
  causeColumns,
  type CausesFound,
  type LineOver,
  type SourceExplain,
} from '../../canonical-model/src/source-explain.js';
import type { SourceReportChoices } from '../../canonical-model/src/source-report.js';
import { besideSideSql, type BesideSql } from './source-beside-sql.js';
import {
  figureSqlText,
  parts,
  SUMS,
  type SqlInput,
} from './source-report-sql.js';
import {
  figureColumnsOf,
  type SourceSorted,
} from '../../canonical-model/src/source-report-read.js';

const words = z.string().nullable();
const figure = z.string().regex(/^-?\d+(?:\.\d+)?$/u);
const count = z.coerce.number().int().min(0);
const rowsFound = z.array(
  z.object({
    n: count,
    g: count,
    answers: count,
    moved: figure,
    others: count,
    other: figure,
    parts: z
      .array(
        z.object({
          k: z.array(words),
          l: z.array(words),
          s: z.array(z.boolean()).optional(),
          a: figure,
          b: figure,
        }),
      )
      .nullable(),
  }),
);

/** What makes a line, as one text: no two lines have the same. */
const identity = (all: readonly string[]) =>
  `(${all.map((one) => `coalesce(length(${one})||'='||${one},'-')`).join('||')}) COLLATE "C"`;

/** The columns of the ranked causes as they come out, and what is made of them. */
const placedSql = (by: readonly string[], names: readonly string[]) =>
  `placed AS (SELECT *,a-b AS d,row_number() OVER (PARTITION BY ${by.join(',')} ORDER BY abs(a-b) DESC,${names
    .map((one) => `${one} COLLATE "C" NULLS LAST`)
    .join(',')}) AS place FROM each_cause)`;
const ranked = (
  { most }: SourceExplain,
  asked: readonly number[],
  /** Whether it is known of each word if several records are called by it. */
  behind = false,
) =>
  `count(*)::int AS answers,${figureSqlText('sum(abs(d))')} AS moved,
      count(*) FILTER (WHERE d<>0 AND place>${String(most)})::int AS others,
      ${figureSqlText(`coalesce(sum(d) FILTER (WHERE place>${String(most)}),0)`)} AS other,
      jsonb_agg(jsonb_build_object('k',jsonb_build_array(${asked
        .map((at) => `c${String(at)}`)
        .join(',')}),'l',jsonb_build_array(${asked
        .map((at) => `l${String(at)}`)
        .join(',')})${
        behind
          ? `,'s',jsonb_build_array(${asked.map((at) => `s${String(at)}`).join(',')})`
          : ''
      },'a',${figureSqlText('a')},'b',${figureSqlText('b')}) ORDER BY place) FILTER (WHERE d<>0 AND place<=${String(most)}) AS parts`;
/** What came out for one line, column by column, or for those that go together. */
function foundOf(
  explain: SourceExplain,
  asked: readonly number[],
  rows: readonly z.infer<typeof rowsFound>[number][],
): readonly CausesFound[] {
  const names = asked.map((at) => `c${String(at)}`);
  const ids = causeColumns(explain);
  return setsOf(explain, names).map((set): CausesFound => {
    // The bits of GROUPING say which columns were left out, the first the highest.
    const bits = names.reduce(
      (all, one) => all * 2 + (set.includes(one) ? 0 : 1),
      0,
    );
    const of = set.map((one) => names.indexOf(one));
    const one = rows.find((row) => row.g === bits);
    return {
      columns: of.map((at) => ids[asked[at]!]!),
      answers: one?.answers ?? 0,
      moved: one?.moved ?? '0',
      rest: { causes: one?.others ?? 0, change: one?.other ?? '0' },
      parts: (one?.parts ?? []).map(({ k, l, s, a, b }) => ({
        keys: of.map((at) => k[at]!),
        labels: of.map((at) => l[at]!),
        ...(s?.some(Boolean) && { several: of.map((at) => s[at]!) }),
        now: a,
        before: b,
      })),
    };
  });
}
/** Columns that go together are one set; of those to try each is its own. */
const setsOf = (explain: SourceExplain, names: readonly string[]) =>
  explain.by ? [names] : names.map((one) => [one]);

interface Asked {
  /** Both columns of the report: side, id, value, and the causes c0, c1, … with
   * what each is called, l0, l1, …; of two lists also the record behind each
   * word, d0, d1, … */
  readonly both: (values: unknown[]) => string;
  readonly over: readonly LineOver[];
  /** Of two lists: a unit is the same whatever its capitals, and a word may be
   * what several records are called. */
  readonly loose: boolean;
  readonly explain: SourceExplain;
  /** The places of the columns that may be asked. */
  readonly asked: readonly number[];
}
async function causesStatement(
  client: PoolClient,
  { both, over, loose, explain, asked }: Asked,
): Promise<readonly (readonly CausesFound[])[]> {
  const values: unknown[] = [];
  const bind = (value: unknown) => `$${String(values.push(value))}`;
  const wide = 2 + (over[0]?.keys.length ?? 0);
  const names = asked.map((at) => `c${String(at)}`);
  const sets = setsOf(explain, names);
  const text = `WITH wanted AS MATERIALIZED (
      SELECT (o-1)::int AS n,${identity(
        Array.from({ length: wide }, (_, i) =>
          i === 1 && loose
            ? `lower((e->>1) COLLATE "default")`
            : `(e->>${String(i)})`,
        ),
      )} AS id
      FROM jsonb_array_elements(${bind(
        JSON.stringify(
          over.map(({ figure, per, keys }) => [String(figure), per, ...keys]),
        ),
      )}::jsonb) WITH ORDINALITY t(e,o)),
    hit AS MATERIALIZED (SELECT w.n,b.* FROM (${both(values)}) b JOIN wanted w ON w.id=b.id WHERE b.value IS NOT NULL),
    each_cause AS (SELECT n,GROUPING(${names.join(',')}) AS g,${names.join(',')},${asked
      // Called as the first column calls it, where it stands there.
      .map(
        (at) =>
          `coalesce(min(l${String(at)}) FILTER (WHERE side=0),min(l${String(at)})) AS l${String(at)}${
            loose
              ? `,(${['0', '1']
                  .map(
                    (side) =>
                      `coalesce(min(d${String(at)}) FILTER (WHERE side=${side})<>max(d${String(at)}) FILTER (WHERE side=${side}),false)`,
                  )
                  .join(' OR ')}) AS s${String(at)}`
              : ''
          }`,
      )
      .join(',')},
        coalesce(sum(value) FILTER (WHERE side=0),0) AS a,coalesce(sum(value) FILTER (WHERE side=1),0) AS b
      FROM hit GROUP BY GROUPING SETS (${sets.map((set) => `(n,${set.join(',')})`).join(',')})),
    ${placedSql(['n', 'g'], names)}
    SELECT n,g,${ranked(explain, asked, loose)} FROM placed GROUP BY n,g`;
  const { rows } = await client.query(text, values);
  const found = rowsFound.parse(rows);
  return over.map((_, n) =>
    foundOf(
      explain,
      asked,
      found.filter((row) => row.n === n),
    ),
  );
}

/** One time of a report, row by row, under the line each row stands in. */
function timeSql(
  input: SqlInput,
  side: 0 | 1,
  explain: SourceExplain,
  asked: readonly number[],
  values: unknown[],
): string {
  const p = parts(input, values);
  const { rows, figures, keep } = input.choices;
  const line = rows.kind === 'lines' ? p.lineSql(rows.lines) : 'NULL::text';
  const own =
    rows.kind === 'lines' && rows.restBy ? p.text(rows.restBy) : 'NULL::text';
  const keys =
    rows.kind === 'by'
      ? rows.columns.map(({ columnId }) => p.text(columnId))
      : ['x.line', 'x.own'];
  const shown = figures.flatMap(({ columnId, show }, i) => {
    if (
      input.hidden.has(columnId) ||
      !explain.limits.some(
        (one) => one.columnId === columnId && one.show === show,
      )
    )
      return [];
    const value = `${p.raw(columnId)}::numeric`;
    // What came in is above 0; what takes an earlier one back is taken off on
    // the side where that one stood, as the report itself adds up.
    return [
      `(${String(i)},${
        show === 'net'
          ? value
          : `CASE WHEN ${value}<>0 AND ((${value}>0)<>${p.back})=${show === 'in' ? 'true' : 'false'} THEN ${show === 'in' ? '' : '-'}${value} END`
      },${p.per(columnId)})`,
    ];
  });
  const causes = asked
    .map((at) => {
      const text = p.text(causeColumns(explain)[at]!);
      return `${text} AS c${String(at)}`;
    })
    .join(',');
  return `SELECT s.*,${asked.map((at) => `s.c${String(at)} AS l${String(at)}`).join(',')} FROM (
    SELECT ${String(side)} AS side,${identity(['f.figure::text', 'f.per', ...keys])} AS id,f.value,${causes}
    FROM (${p.from}) r CROSS JOIN LATERAL (SELECT ${line} AS line${rows.kind === 'lines' ? `,${own} AS all_own` : ''}) y
      CROSS JOIN LATERAL (SELECT y.line,${rows.kind === 'lines' ? 'CASE WHEN y.line IS NULL THEN y.all_own END' : 'NULL::text'} AS own) x
      CROSS JOIN LATERAL (VALUES ${shown.join(',')}) f(figure,value,per)
    WHERE ${p.counts(keep)}) s`;
}
/** The lines of a report with two times. */
export const causesOfTimes = (
  client: PoolClient,
  [now, before]: readonly [SqlInput, SqlInput],
  asks: Pick<Asked, 'over' | 'explain' | 'asked'>,
) =>
  causesStatement(client, {
    ...asks,
    loose: false,
    both: (values) =>
      `${timeSql(now, 0, asks.explain, asks.asked, values)} UNION ALL ${timeSql(before, 1, asks.explain, asks.asked, values)}`,
  });

/** The choices of a report of two lists, its causes put behind its columns:
 * they meet as the columns do. */
export const withCauses = (
  choices: SourceReportChoices,
  explain: SourceExplain,
): SourceReportChoices =>
  choices.rows.kind === 'by' && choices.beside
    ? {
        ...choices,
        rows: {
          ...choices.rows,
          columns: [
            ...choices.rows.columns,
            ...causeColumns(explain).map((columnId) => ({ columnId })),
          ],
        },
        beside: {
          ...choices.beside,
          on: [...choices.beside.on, ...(explain.on ?? [])],
        },
      }
    : choices;
/** The rows of a report with two lists. */
export function causesOfLists(
  client: PoolClient,
  input: BesideSql,
  asks: Pick<Asked, 'over' | 'explain' | 'asked'>,
) {
  const { rows } = input.choices;
  const n = rows.kind === 'by' ? rows.columns.length : 0;
  const sides = besideSideSql(input, withCauses(input.choices, asks.explain), [
    ...Array.from({ length: n }, (_, i) => i),
    ...asks.asked.map((at) => n + at),
  ]);
  return causesStatement(client, {
    ...asks,
    loose: true,
    both: (values) =>
      `SELECT side,${identity([
        'pair::text',
        'lower(per COLLATE "default")',
        ...Array.from({ length: n }, (_, i) => `k${String(i)}`),
      ])} AS id,value,${asks.asked
        .map(
          (at) =>
            `k${String(n + at)}::text AS c${String(at)},l${String(n + at)}::text AS l${String(at)},d${String(n + at)} AS d${String(at)}`,
        )
        .join(',')} FROM (${sides(values)}) z`,
  });
}

const linesRead = z.array(
  z.object({
    side: count,
    col: count,
    per: words,
    ks: z.array(words),
    net: figure,
    came: figure,
    went: figure,
    unknown: count,
    filled: z.boolean(),
  }),
);
const causesRead = z.array(
  z.object({
    fig: count,
    per: words,
    ks: z.array(words),
    ...rowsFound.element.shape,
  }),
);
/**
 * The whole of it at once: both times of a report and by what each of its lines
 * could be taken apart, the source read once for each time. It is for a page of
 * its own, where the report itself is not at stake. Null: too many lines.
 */
export async function timesAtOnce(
  client: PoolClient,
  both: readonly [SqlInput, SqlInput],
  { explain, asked }: Pick<Asked, 'explain' | 'asked'>,
): Promise<{
  readonly readings: readonly { readonly sorted: SourceSorted }[];
  readonly found: (
    over: readonly LineOver[],
  ) => readonly (readonly CausesFound[])[];
} | null> {
  const [{ choices, hidden, most }] = both;
  const { rows: into, figures } = choices;
  const columns = figureColumnsOf(choices).filter((id) => !hidden.has(id));
  const limited = figures.flatMap(({ columnId, show }, fig) =>
    columns.includes(columnId) &&
    explain.limits.some((l) => l.columnId === columnId && l.show === show)
      ? [{ fig, col: columns.indexOf(columnId), show }]
      : [],
  );
  if (!limited.length || !asked.length) return null;
  const values: unknown[] = [];
  const wide = into.kind === 'by' ? into.columns.length : 2;
  const ks = Array.from({ length: wide }, (_, i) => `k${String(i)}`);
  const names = asked.map((at) => `c${String(at)}`);
  const time = (input: SqlInput, side: 0 | 1) => {
    const p = parts(input, values);
    const line = into.kind === 'lines' ? p.lineSql(into.lines) : 'NULL::text';
    const own =
      into.kind === 'lines' && into.restBy ? p.text(into.restBy) : 'NULL::text';
    const keys =
      into.kind === 'by'
        ? into.columns.map(({ columnId }) => p.text(columnId))
        : ['y.line', `CASE WHEN y.line IS NULL THEN ${own} END`];
    return `SELECT ${String(side)} AS side,f.col,CASE WHEN f.value IS NOT NULL OR ${into.kind === 'lines' ? 'true' : 'false'} THEN f.per END AS per,f.value,${p.back} AS back,${keys
      .map((one, i) => `${one} AS ${ks[i]!}`)
      .join(',')},${asked
      .map((at) => `${p.text(causeColumns(explain)[at]!)} AS c${String(at)}`)
      .join(',')}
      FROM (${p.from}) r CROSS JOIN LATERAL (SELECT ${line} AS line) y
        CROSS JOIN LATERAL (VALUES ${columns
          .map(
            (id, col) => `(${String(col)},${p.raw(id)}::numeric,${p.per(id)})`,
          )
          .join(',')}) f(col,value,per)
      WHERE ${p.counts(input.choices.keep)}`;
  };
  const array = `ARRAY[${ks.map((k) => `${k}::text`).join(',')}]`;
  const by = ['fig', 'per', ...ks];
  const text = `WITH src AS MATERIALIZED (${time(both[0], 0)} UNION ALL ${time(both[1], 1)}),
    summed AS (SELECT side,col,per,${array} AS ks,${SUMS},count(*) FILTER (WHERE value IS NULL)::int AS unknown,
        coalesce(bool_or(value<>0),false) AS filled FROM src GROUP BY side,col,per,${ks.join(',')} LIMIT ${String(2 * most + 1)}),
    each_cause AS (SELECT ${by.join(',')},GROUPING(${names.join(',')}) AS g,${names.join(',')},${asked
      .map((at) => `c${String(at)} AS l${String(at)}`)
      .join(',')},
        coalesce(sum(v) FILTER (WHERE side=0),0) AS a,coalesce(sum(v) FILTER (WHERE side=1),0) AS b
      FROM (SELECT s.*,w.fig,CASE WHEN w.show='net' THEN s.value WHEN s.value<>0 AND ((s.value>0)<>s.back)=(w.show='in') THEN CASE w.show WHEN 'in' THEN s.value ELSE -s.value END END AS v
        FROM src s JOIN (VALUES ${limited
          .map(
            ({ fig, col, show }) => `(${String(fig)},${String(col)},'${show}')`,
          )
          .join(',')}) w(fig,col,show) ON w.col=s.col) x WHERE v IS NOT NULL
      GROUP BY GROUPING SETS (${setsOf(explain, names)
        .map((set) => `(${[...by, ...set].join(',')})`)
        .join(',')})),
    ${placedSql([...by, 'g'], names)}
    SELECT 'line' AS what,to_jsonb(t) AS one FROM summed t
    UNION ALL SELECT 'cause',to_jsonb(t) FROM (SELECT 0 AS n,fig,per,${array} AS ks,g,${ranked(explain, asked)}
      FROM placed GROUP BY ${by.join(',')},g HAVING sum(d)<>0) t`;
  const { rows } = await client.query<{ what: string; one: unknown }>(
    text,
    values,
  );
  const of = (what: string) =>
    rows.flatMap((row) => (row.what === what ? [row.one] : []));
  const lines = linesRead.parse(of('line'));
  if (lines.length > 2 * most) return null;
  const causes = new Map<string, z.infer<typeof causesRead>[number][]>();
  const keyed = (fig: number, per: string | null, all: readonly unknown[]) =>
    JSON.stringify([fig, per, ...all]);
  for (const one of causesRead.parse(of('cause'))) {
    const key = keyed(one.fig, one.per, one.ks);
    causes.set(key, [...(causes.get(key) ?? []), one]);
  }
  return {
    readings: [0, 1].map((side) => {
      const mine = lines
        .filter((one) => one.side === side)
        .map(({ col, per, ks: keys, net, came, went, unknown, filled }) => ({
          figureId: columns[col]!,
          per,
          keys,
          net,
          in: came,
          out: went,
          unknown,
          filled,
        }));
      return {
        sorted: {
          lines:
            into.kind === 'lines'
              ? mine.map(({ keys: [line, own], ...one }) => ({
                  ...one,
                  line: line ?? null,
                  own: own ?? null,
                }))
              : [],
          groups: into.kind === 'by' ? mine : [],
          bundles: [],
          bundleCount: [],
        },
      };
    }),
    found: (over) =>
      over.map(({ figure: fig, per, keys }) =>
        foundOf(explain, asked, causes.get(keyed(fig, per, keys)) ?? []),
      ),
  };
}
