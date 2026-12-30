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
import { figureSqlText, parts, type SqlInput } from './source-report-sql.js';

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

interface Asked {
  /** Both columns of the report: side, id, value, and the causes c0, c1, … with
   * what each is called, l0, l1, … */
  readonly both: (values: unknown[]) => string;
  readonly over: readonly LineOver[];
  /** A unit is the same whatever its capitals. */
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
  // Columns that go together are one set; of those to try each is its own.
  const sets = explain.by ? [names] : names.map((one) => [one]);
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
          `coalesce(min(l${String(at)}) FILTER (WHERE side=0),min(l${String(at)})) AS l${String(at)}`,
      )
      .join(',')},
        coalesce(sum(value) FILTER (WHERE side=0),0) AS a,coalesce(sum(value) FILTER (WHERE side=1),0) AS b
      FROM hit GROUP BY GROUPING SETS (${sets.map((set) => `(n,${set.join(',')})`).join(',')})),
    placed AS (SELECT *,a-b AS d,row_number() OVER (PARTITION BY n,g ORDER BY abs(a-b) DESC,${names
      .map((one) => `${one} COLLATE "C" NULLS LAST`)
      .join(',')}) AS place FROM each_cause)
    SELECT n,g,count(*)::int AS answers,${figureSqlText('sum(abs(d))')} AS moved,
      count(*) FILTER (WHERE d<>0 AND place>${String(explain.most)})::int AS others,
      ${figureSqlText(`coalesce(sum(d) FILTER (WHERE place>${String(explain.most)}),0)`)} AS other,
      jsonb_agg(jsonb_build_object('k',jsonb_build_array(${names.join(',')}),'l',jsonb_build_array(${asked
        .map((at) => `l${String(at)}`)
        .join(
          ',',
        )}),'a',${figureSqlText('a')},'b',${figureSqlText('b')}) ORDER BY place) FILTER (WHERE d<>0 AND place<=${String(explain.most)}) AS parts
    FROM placed GROUP BY n,g`;
  const { rows } = await client.query(text, values);
  const found = rowsFound.parse(rows);
  const ids = causeColumns(explain);
  // The bits of GROUPING say which columns were left out, the first the highest.
  const bits = sets.map((set) =>
    names.reduce((all, one) => all * 2 + (set.includes(one) ? 0 : 1), 0),
  );
  return over.map((_, n) =>
    sets.map((set, i): CausesFound => {
      const of = set.map((one) => names.indexOf(one));
      const one = found.find((row) => row.n === n && row.g === bits[i]);
      return {
        columns: of.map((at) => ids[asked[at]!]!),
        answers: one?.answers ?? 0,
        moved: one?.moved ?? '0',
        rest: { causes: one?.others ?? 0, change: one?.other ?? '0' },
        parts: (one?.parts ?? []).map(({ k, l, a, b }) => ({
          keys: of.map((at) => k[at]!),
          labels: of.map((at) => l[at]!),
          now: a,
          before: b,
        })),
      };
    }),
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
            `k${String(n + at)}::text AS c${String(at)},l${String(n + at)}::text AS l${String(at)}`,
        )
        .join(',')} FROM (${sides(values)}) z`,
  });
}
