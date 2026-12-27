/**
 * BOOKS-REPORT-1: the first step of a report over a source, done by the
 * database in one statement: the source's own relation is sorted into lines or
 * groups and added up there, so that only what the report shows comes out.
 * It does what `sortSourceRows` and `sortSourceLevels` do over rows; a test
 * holds the two against each other. Every value is bound.
 */
import type { PoolClient } from 'pg';
import { z } from 'zod';

import type { EngineSourceDeclaration } from '../../canonical-model/src/engine-sources.js';
import {
  perOf,
  ROWS_COLUMN,
  type SourceReportChoices,
} from '../../canonical-model/src/source-report.js';
import {
  dayColumnOf,
  figureColumnsOf,
  MOST_BUNDLES_LISTED,
  RECORD_MARK,
  sourceColumn,
  type SortedGroup,
  type SortedLevel,
  type SortedLine,
  type SourcePeriod,
  type SourceSorted,
} from '../../canonical-model/src/source-report-read.js';
import {
  type SourceConditions,
  type SourceTest,
} from '../../canonical-model/src/source-test.js';
import type { EngineRelation } from './engine-source-reads.js';

export type SourceStatement = Extract<EngineRelation, { kind: 'statement' }>;
/** What a kept name reads. */
export const NOT_SHOWN_TO_YOU = 'Not shown to you';

const ident = (name: string) => {
  if (!/^[a-z][a-z0-9_]{0,62}$/u.test(name))
    throw new Error('A source gave a column name that is none');
  return `"${name}"`;
};
const figureText = z.string().regex(/^-?\d+(?:\.\d+)?$/u);
const words = z.string().nullable();
const count = z.coerce.number().int().min(0);
const sum = {
  net: figureText,
  came: figureText,
  went: figureText,
  unknown: count,
};
const lineRows = z.array(
  z.object({
    per: words,
    line: words,
    own: words,
    filled: z.boolean(),
    ...sum,
  }),
);
const bundleRows = z.array(
  z.object({
    per: words,
    number: z.string(),
    day: words,
    value: figureText,
    all: count,
  }),
);

/** Which rows are meant, as one predicate; `sourceRowFits` says the same. */
function sourceConditionsSql(
  conditions: SourceConditions | undefined,
  {
    raw,
    bind,
    today,
  }: {
    readonly raw: (columnId: string) => string;
    readonly bind: (value: unknown) => string;
    readonly today: string;
  },
): string {
  if (conditions === undefined) return 'true';
  const now = () => `${bind(today)}::date`;
  const one = (test: SourceTest): string => {
    const column = raw(test.of);
    const text = `nullif(${column}::text,'')`;
    const day = `${column}::date`;
    const number = (value: string) => `${bind(value)}::numeric`;
    switch (test.is) {
      case 'empty':
        return `${text} IS NULL`;
      case 'filled':
        return `${text} IS NOT NULL`;
      case 'oneOf':
        return `${text}=ANY(${bind(test.values)}::text[])`;
      case 'noneOf':
        return `(${text} IS NULL OR ${text}<>ALL(${bind(test.values)}::text[]))`;
      case 'beforeToday':
        return `${day}<${now()}`;
      case 'today':
        return `${day}=${now()}`;
      case 'afterToday':
        return `${day}>${now()}`;
      case 'thisWeek':
        return `date_trunc('week',${day})=date_trunc('week',${now()})`;
      case 'thisMonth':
        return `date_trunc('month',${day})=date_trunc('month',${now()})`;
      case 'lastDays':
        return `${day} BETWEEN ${now()}-${bind(test.days)}::int AND ${now()}`;
      case 'nextDays':
        return `${day} BETWEEN ${now()} AND ${now()}+${bind(test.days)}::int`;
      case 'olderThanDays':
        return `${day}<${now()}-${bind(test.days)}::int`;
      case 'betweenDays':
        return `${day} BETWEEN ${bind(test.from)}::date AND ${bind(test.to)}::date`;
      default: {
        const compared =
          test.is === 'between'
            ? `${column}::numeric BETWEEN ${number(test.low)} AND ${number(test.high)}`
            : `${column}::numeric${test.is === 'moreThan' ? '>' : '<'}${number(test.value)}`;
        return test.currencyField === undefined
          ? compared
          : `${raw(test.currencyField)}::text=${bind(test.currency)} AND ${compared}`;
      }
    }
  };
  return `(${conditions.tests
    .map((test) => `coalesce((${one(test)}),false)`)
    .join(conditions.match === 'all' ? ' AND ' : ' OR ')})`;
}

export interface SqlInput {
  readonly source: EngineSourceDeclaration;
  readonly choices: SourceReportChoices;
  readonly today: string;
  readonly relation: SourceStatement;
  /** Columns whose name this person may not read: the row still counts. */
  readonly kept: ReadonlySet<string>;
  /** Figures this person may not see: they are not asked for. */
  readonly hidden: ReadonlySet<string>;
  /** For a source of now: the column whose day has to be in the period. */
  readonly day?: string | undefined;
  readonly period?: SourcePeriod | undefined;
  /** Rows that may come out; one more is a refusal. */
  readonly most: number;
}

/** The parts every statement here is made of. */
function parts({ source, today, relation, kept, day, period }: SqlInput) {
  const values: unknown[] = [...relation.values];
  const bind = (value: unknown) => `$${String(values.push(value))}`;
  const raw = (id: string) => {
    if (id === ROWS_COLUMN) return '1';
    const name = Object.entries(relation.columns).find(
      ([, column]) => column === id,
    )?.[0];
    if (name === undefined) throw new Error(`A source left out ${id}`);
    return `r.${ident(name)}`;
  };
  const text = (id: string): string => {
    const { value } = sourceColumn(source, id);
    if (kept.has(id)) return `${bind(NOT_SHOWN_TO_YOU)}::text`;
    if (value.kind === 'record') {
      const of = (ref: { readonly columnId: string }) =>
        kept.has(ref.columnId)
          ? `${bind(NOT_SHOWN_TO_YOU)}::text`
          : `coalesce(${raw(ref.columnId)}::text,'')`;
      const mark = `${bind(RECORD_MARK)}::text`;
      return `(${value.title ? of(value.title) : "''"}||${mark}||${value.type ? of(value.type) : `${bind(value.typeIds[0])}::text`}||${mark}||${raw(id)}::text) COLLATE "C"`;
    }
    return value.kind === 'date'
      ? `to_char(${raw(id)}::date,'YYYY-MM-DD')`
      : `${raw(id)}::text COLLATE "C"`;
  };
  const all = (conditions: SourceConditions | undefined) =>
    sourceConditionsSql(conditions, { raw, bind, today });
  /** The rows that count: those kept, on a day of the period. */
  const counts = (conditions: SourceConditions | undefined) =>
    day !== undefined && period
      ? `coalesce(${raw(day)}::date BETWEEN ${bind(period.from)}::date AND ${bind(period.through)}::date,false) AND ${all(conditions)}`
      : all(conditions);
  const per = (id: string) => {
    const unit = perOf(sourceColumn(source, id));
    return unit === null
      ? 'NULL::text'
      : typeof unit === 'string'
        ? `${bind(unit)}::text`
        : text(unit.columnId);
  };
  const back = source.takesBack
    ? `coalesce(${raw(source.takesBack.columnId)}::text='yes',false)`
    : 'false';
  return { values, bind, raw, text, all, counts, per, back };
}
const cents = (expression: string) => `coalesce(${expression},0)::text`;
/** What came in is above 0; what takes an earlier one back is taken off on the
 * side where that one stood. */
const SUMS = `${cents('sum(value)')} AS net,
  ${cents('sum(value) FILTER (WHERE value<>0 AND (value>0)<>back)')} AS came,
  ${cents('-sum(value) FILTER (WHERE value<>0 AND (value>0)=back)')} AS went`;

/** Runs one statement; null when more came out than may. */
async function run(
  client: PoolClient,
  text: string,
  values: readonly unknown[],
  most: number,
): Promise<Record<string, unknown>[] | null> {
  const { rows } = await client.query<Record<string, unknown>>(
    `${text} LIMIT ${String(most + 1)}`,
    [...values],
  );
  return rows.length > most ? null : rows;
}

export async function sortSourceStatement(
  client: PoolClient,
  input: SqlInput,
): Promise<SourceSorted | null> {
  const { source, choices, relation, hidden, most } = input;
  const { rows: into, keep } = choices;
  const figures = figureColumnsOf(choices).filter((id) => !hidden.has(id));
  if (into.kind === 'by') {
    const groups: SortedGroup[] = [];
    // With no figure to show the rows still stand, each once.
    for (const figureId of figures.length ? figures : [null]) {
      const p = parts(input);
      const keys = into.columns.map(
        (c, i) => `${p.text(c.columnId)} AS k${String(i)}`,
      );
      const names = keys.map((_, i) => `k${String(i)}`);
      const value =
        figureId === null ? 'NULL::numeric' : `${p.raw(figureId)}::numeric`;
      const per = figureId === null ? 'NULL::text' : p.per(figureId);
      const found = await run(
        client,
        `WITH src AS (SELECT ${keys.join(',')},${value} AS value,${p.back} AS back,
            CASE WHEN ${value} IS NOT NULL THEN ${per} END AS per
          FROM (${relation.text}) r WHERE ${p.counts(keep)})
        SELECT per,${names.join(',')},${SUMS},count(*) FILTER (WHERE value IS NULL)::int AS unknown
          FROM src GROUP BY per,${names.join(',')}`,
        p.values,
        most,
      );
      if (!found) return null;
      for (const row of found) {
        const one = z.object({ per: words, ...sum }).parse(row);
        groups.push({
          figureId: figureId ?? choices.figures[0]!.columnId,
          per: one.per,
          keys: names.map((name) => words.parse(row[name])),
          net: one.net,
          in: one.came,
          out: one.went,
          unknown: one.unknown,
        });
      }
    }
    return { lines: [], groups, bundles: [], bundleCount: [] };
  }
  const lines: SortedLine[] = [];
  let bundles: z.infer<typeof bundleRows> = [];
  for (const [index, figureId] of figures.entries()) {
    const p = parts(input);
    const sorted = into.lines.flatMap((line) =>
      line.kind === 'sorted'
        ? [`WHEN ${p.all(line.when)} THEN ${p.bind(line.lineId)}::text`]
        : [],
    );
    const line = `CASE ${sorted.join(' ')} END`;
    const day = dayColumnOf(source);
    const src = `src AS (SELECT s.*,CASE WHEN s.line IS NULL THEN s.other END AS own FROM (
        SELECT ${p.raw(figureId)}::numeric AS value,${p.per(figureId)} AS per,${p.back} AS back,(${p.counts(keep)}) AS kept,
          ${line} AS line,${into.restBy ? p.text(into.restBy) : 'NULL::text'} AS other,
          ${into.against ? p.text(source.bundle!.columnId) : 'NULL::text'} AS bundle,
          ${day === undefined ? 'NULL::text' : p.text(day)} AS day
        FROM (${relation.text}) r) s)`;
    const add = (found: readonly z.infer<typeof lineRows>[number][]) => {
      for (const { came, went, ...one } of found)
        lines.push({ figureId, ...one, in: came, out: went });
    };
    const answer = `per,line,own,${SUMS},coalesce(bool_or(value<>0),false) AS filled`;
    if (!into.against) {
      const found = await run(
        client,
        `WITH ${src} SELECT ${answer},count(*) FILTER (WHERE value IS NULL)::int AS unknown
          FROM src WHERE kept GROUP BY per,line,own`,
        p.values,
        most,
      );
      if (!found) return null;
      add(lineRows.parse(found));
      continue;
    }
    // Each bundle is looked at whole. What its chosen rows changed goes to the
    // lines of its other rows when those stand on one side, or all in one line;
    // otherwise nobody can say which part was for what.
    const text = `WITH ${src}, whole AS MATERIALIZED (
        SELECT per,bundle,sum(value) FILTER (WHERE kept) AS moved,bool_or(value IS NULL) FILTER (WHERE kept) AS unknown,
          bool_or(back) FILTER (WHERE kept) AS back,min(day) FILTER (WHERE kept) AS day,
          coalesce(-sum(value) FILTER (WHERE NOT kept),0) AS brought,coalesce(bool_or(value IS NULL) FILTER (WHERE NOT kept),false) AS gap
        FROM src GROUP BY per,bundle HAVING bool_or(kept)
      ), against AS MATERIALIZED (
        SELECT s.per,s.bundle,s.line,s.own,-sum(s.value) AS value,bool_or(s.value<0) AS came,bool_or(s.value>0) AS went
        FROM src s JOIN whole w ON w.bundle=s.bundle AND w.per IS NOT DISTINCT FROM s.per
        WHERE NOT s.kept AND s.value<>0 GROUP BY 1,2,3,4
      ), shape AS (
        SELECT per,bundle,count(*) AS places,bool_or(came) AND bool_or(went) AS both_sides FROM against GROUP BY 1,2
      ), told AS MATERIALIZED (
        SELECT w.*,NOT w.unknown AND w.moved<>0 AS moves,
          NOT w.unknown AND w.moved<>0 AND NOT w.gap AND s.places IS NOT NULL AND w.brought=w.moved AND (NOT s.both_sides OR s.places=1) AS clear
        FROM whole w LEFT JOIN shape s ON s.bundle=w.bundle AND s.per IS NOT DISTINCT FROM w.per
      ), sorted AS (
        SELECT a.per,a.line,a.own,a.value,t.back,false AS unknown FROM against a
          JOIN told t ON t.bundle=a.bundle AND t.per IS NOT DISTINCT FROM a.per WHERE t.clear
        UNION ALL SELECT per,NULL,NULL,CASE WHEN NOT unknown THEN moved END,back,unknown FROM told WHERE NOT clear AND (moves OR unknown)
      )`;
    const found = await run(
      client,
      `${text} SELECT ${answer},count(*) FILTER (WHERE unknown)::int AS unknown FROM sorted GROUP BY per,line,own`,
      p.values,
      most,
    );
    if (!found) return null;
    add(lineRows.parse(found));
    if (
      index === 0 &&
      lines.some((one) => one.line === null && one.own === null && one.filled)
    )
      bundles = bundleRows.parse(
        (
          await client.query(
            `${text} SELECT per,bundle AS number,day,moved::text AS value,every::int AS all FROM (
              SELECT *,count(*) OVER (PARTITION BY per) AS every,row_number() OVER (PARTITION BY per
                ORDER BY bundle !~ '^[0-9]+$',CASE WHEN bundle ~ '^[0-9]+$' THEN length(bundle) END,bundle COLLATE "C") AS n
              FROM told WHERE moves AND NOT clear) b WHERE n<=${String(MOST_BUNDLES_LISTED)} ORDER BY per,n`,
            p.values,
          )
        ).rows,
      );
  }
  return {
    lines,
    groups: [],
    bundles: bundles.map(({ per, number, day, value }) => ({
      per,
      number,
      day,
      value,
    })),
    bundleCount: [
      ...new Map(bundles.map((one) => [one.per, one.all])).entries(),
    ].map(([per, all]) => ({ per, all })),
  };
}

export async function sortLevelStatement(
  client: PoolClient,
  input: SqlInput,
): Promise<SortedLevel[] | null> {
  const p = parts(input);
  const [id] = figureColumnsOf(input.choices);
  const by = input.choices.balance?.by ?? [];
  const names = by.map((_, i) => `k${String(i)}`);
  const found = await run(
    client,
    `SELECT per,${names.map((name) => `${name},`).join('')}sum(value)::text AS net FROM (
      SELECT ${p.per(id!)} AS per,${by.map((column, i) => `${p.text(column)} AS ${names[i]!},`).join('')}${p.raw(id!)}::numeric AS value
      FROM (${input.relation.text}) r WHERE ${p.all(input.choices.keep)}) l
    GROUP BY per${names.map((name) => `,${name}`).join('')}`,
    p.values,
    input.most,
  );
  return (
    found?.map((row) => ({
      per: words.parse(row.per),
      keys: names.map((name) => words.parse(row[name])),
      net: figureText.parse(row.net),
    })) ?? null
  );
}
