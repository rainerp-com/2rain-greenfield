/**
 * BOOKS-REPORT-1: the first step of a report over a source, done by the
 * database in one statement: the source's own relation is sorted into lines or
 * groups and added up there, so that only what the report shows comes out.
 * It does what `sortSourceRows` and `sortSourceLevels` do over rows; a test
 * holds the two against each other. Every value is bound.
 */
import type { PoolClient } from 'pg';
import { z } from 'zod';

import type {
  EngineColumnDeclaration,
  EngineSourceDeclaration,
} from '../../canonical-model/src/engine-sources.js';
import {
  perOf,
  ROWS_COLUMN,
  type SourceLine,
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
import type { BoundCondition } from '../../canonical-model/src/condition.js';
import {
  conditionSql,
  type CompanyDay,
  type ConditionColumn,
} from './condition-sql.js';
import { conditionKind, engineRelationSql } from './engine-relation-sql.js';
import type { EngineRelation } from './engine-source-reads.js';
import type { SourceTaking } from '../../canonical-model/src/source-ask.js';
import { namedUnderSql } from './record-tree-rows.js';

/** What a reader answered with, when it tells anything. */
export type SourceStatement = Extract<
  EngineRelation,
  { kind: 'statement' | 'rows' }
>;
/** What a kept name reads. */
export const NOT_SHOWN_TO_YOU = 'Not shown to you';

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

export interface SqlInput {
  readonly source: EngineSourceDeclaration;
  readonly choices: SourceReportChoices;
  /** What day it is for the company. */
  readonly now: CompanyDay;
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
  /** BOOKS-ASK-1: what the assistant asks beside the choices of a report. */
  readonly taking?: SourceTaking | undefined;
  /** RECORD-TREE-1: only the rows that name one of these records. */
  readonly under?:
    | {
        /** What a row says of them; it may be read for this alone. */
        readonly column: EngineColumnDeclaration;
        readonly names: readonly string[];
      }
    | undefined;
}

const currencyCode = (code: string) => {
  if (!/^[A-Z]{3}$/u.test(code)) throw new Error('A currency is no code');
  return code;
};
/** The parts every statement here is made of. Two sides of one statement bind
 * into the same `values`. */
export function parts(input: SqlInput, values: unknown[] = []) {
  const { source, now, relation, kept, day, period, taking = {} } = input;
  const { under } = input;
  const bind = (value: unknown) => `$${String(values.push(value))}`;
  const typed = engineRelationSql(
    relation,
    [
      ...source.columns,
      ...(under &&
      !source.columns.some(({ columnId }) => columnId === under.column.columnId)
        ? [under.column]
        : []),
    ],
    bind,
  );
  const raw = (id: string) =>
    id === ROWS_COLUMN ? '1' : `r.${typed.columnName(id)}`;
  const text = (id: string): string => {
    const { value } = sourceColumn(source, id);
    if (kept.has(id)) return `${bind(NOT_SHOWN_TO_YOU)}::text`;
    switch (value.kind) {
      case 'date': {
        const span = taking.spans?.get(id);
        return `to_char(${raw(id)},'${span === 'year' ? 'YYYY' : span === 'month' ? 'YYYY-MM' : 'YYYY-MM-DD'}')`;
      }
      case 'yesNo':
        return `CASE WHEN ${raw(id)} THEN 'yes' WHEN NOT ${raw(id)} THEN 'no' END`;
      case 'record': {
        const title =
          value.title === undefined
            ? "''"
            : kept.has(value.title.columnId)
              ? `${bind(NOT_SHOWN_TO_YOU)}::text`
              : `coalesce(${raw(value.title.columnId)},'')`;
        return `(${title}||${bind(RECORD_MARK)}::text||${raw(id)}) COLLATE "C"`;
      }
      default:
        return `${raw(id)}::text COLLATE "C"`;
    }
  };
  const all = (condition: BoundCondition | undefined) =>
    condition === undefined
      ? 'true'
      : conditionSql(condition.where, {
          bind,
          days: [now],
          refuse: (message) => {
            throw new Error(message);
          },
          column: (operand): ConditionColumn => {
            if (operand.kind !== 'engine')
              throw new Error('A source has no fields of a record');
            const column = sourceColumn(source, operand.valueId);
            const { value } = column;
            return {
              sql: raw(operand.valueId),
              as: conditionKind(column),
              ...(value.kind === 'money' && {
                // Written out: what only asks whether it is filled in reads no
                // currency, and a value a statement does not use is refused.
                currency:
                  typeof value.currency === 'string'
                    ? `'${currencyCode(value.currency)}'::text`
                    : raw(value.currency.columnId),
              }),
            };
          },
        });
  /** The line of a report a row stands in: the first that it fits. */
  const lineSql = (lines: readonly SourceLine[]) => {
    const sorted = lines.flatMap((line) =>
      line.kind === 'sorted'
        ? [`WHEN ${all(line.when)} THEN ${bind(line.lineId)}::text`]
        : [],
    );
    return `CASE ${sorted.join(' ')} END`;
  };
  const taken = () => [
    ...(under ? [namedUnderSql(under, raw(under.column.columnId), bind)] : []),
    ...(taking.line
      ? [
          taking.line.ids === null
            ? `${lineSql(taking.line.lines)} IS NULL`
            : `coalesce(${lineSql(taking.line.lines)}=ANY(${bind(taking.line.ids)}::text[]),false)`,
        ]
      : []),
    ...(taking.holds ?? []).map(({ columnId, how, value }) => {
      switch (how) {
        case 'record':
          return `coalesce(right(${raw(columnId)},37)=' '||${bind(value)}::text,false)`;
        case 'same':
          return `coalesce(left(encode(sha256(convert_to(${text(columnId)},'UTF8')),'hex'),24)=${bind(value)}::text,false)`;
        case 'holds':
          return `coalesce(strpos(lower(split_part(${text(columnId)},${bind(RECORD_MARK)}::text,1)),lower(${bind(value)}::text))>0,false)`;
      }
    }),
  ];
  /** The rows that count: those kept, on a day of the period. */
  const counts = (condition: BoundCondition | undefined) =>
    [
      ...(day !== undefined && period
        ? [
            `coalesce(${raw(day)} BETWEEN ${bind(period.from)}::date AND ${bind(period.through)}::date,false)`,
          ]
        : []),
      all(condition),
      ...taken(),
    ].join(' AND ');
  const per = (id: string) => {
    const unit = perOf(sourceColumn(source, id));
    return unit === null
      ? 'NULL::text'
      : typeof unit === 'string'
        ? `${bind(unit)}::text`
        : text(unit.columnId);
  };
  const back = source.takesBack
    ? `coalesce(${raw(source.takesBack.columnId)},false)`
    : 'false';
  return {
    values,
    bind,
    raw,
    text,
    lineSql,
    counts,
    all,
    per,
    back,
    from: typed.text,
  };
}
/** A figure as text. An engine that divides gives more decimals than a report
 * keeps, most often zeros that say nothing: hours are hundredths of an hour. */
export const figureSqlText = (expression: string) =>
  `(SELECT CASE WHEN scale(x)>18 THEN trim_scale(round(x,18)) ELSE x END::text FROM (SELECT ${expression} AS x) one)`;
const cents = (expression: string) =>
  figureSqlText(`coalesce(${expression},0)`);
/** What came in is above 0; what takes an earlier one back is taken off on the
 * side where that one stood. */
export const SUMS = `${cents('sum(value)')} AS net,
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
  const { source, choices, hidden, most } = input;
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
      // BOOKS-ASK-1: by nothing at all is one row, the whole.
      const each = (all: readonly string[]) =>
        all.map((one) => `${one},`).join('');
      const value =
        figureId === null ? 'NULL::numeric' : `${p.raw(figureId)}::numeric`;
      const per = figureId === null ? 'NULL::text' : p.per(figureId);
      const found = await run(
        client,
        `WITH src AS (SELECT ${each(keys)}${value} AS value,${p.back} AS back,
            CASE WHEN ${value} IS NOT NULL THEN ${per} END AS per
          FROM (${p.from}) r WHERE ${p.counts(keep)})
        SELECT ${each(names)}${SUMS},per,count(*) FILTER (WHERE value IS NULL)::int AS unknown
          FROM src GROUP BY ${each(names)}per`,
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
    const line = p.lineSql(into.lines);
    const day = dayColumnOf(source);
    const several = source.together?.several;
    const src = `src AS (SELECT s.*,CASE WHEN s.line IS NULL THEN s.other END AS own FROM (
        SELECT ${p.raw(figureId)}::numeric AS value,${p.per(figureId)} AS per,${p.back} AS back,(${p.counts(keep)}) AS kept,
          ${line} AS line,${into.restBy ? p.text(into.restBy) : 'NULL::text'} AS other,
          ${into.against ? p.text(source.together!.columnId) : 'NULL::text'} AS bundle,
          ${into.against && several !== undefined ? p.text(several) : 'NULL::text'} AS part,
          ${day === undefined ? 'NULL::text' : p.text(day)} AS day
        FROM (${p.from}) r) s)`;
    const apart = new Set(
      into.lines.flatMap((one) =>
        one.kind === 'sorted' && one.apart ? [one.lineId] : [],
      ),
    );
    const add = (found: readonly z.infer<typeof lineRows>[number][]) => {
      for (const { came, went, ...one } of found) {
        const both = one.line !== null && apart.has(one.line);
        lines.push({
          figureId,
          ...one,
          in: both ? '0' : came,
          out: both ? '0' : went,
        });
      }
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
    // otherwise nobody can say which part was for what. Where a bundle is several
    // (two entries of one act), what only passes between them is no such line.
    const text = `WITH ${src}, whole AS MATERIALIZED (
        SELECT per,bundle,sum(value) FILTER (WHERE kept) AS moved,bool_or(value IS NULL) FILTER (WHERE kept) AS unknown,
          bool_or(back) FILTER (WHERE kept) AS back,min(day) FILTER (WHERE kept) AS day,
          coalesce(-sum(value) FILTER (WHERE NOT kept),0) AS brought,coalesce(bool_or(value IS NULL) FILTER (WHERE NOT kept),false) AS gap,
          count(DISTINCT part)>1 AS several
        FROM src GROUP BY per,bundle HAVING bool_or(kept)
      ), against AS MATERIALIZED (
        SELECT s.per,s.bundle,s.line,s.own,-sum(s.value) AS value,bool_or(s.value<0) AS came,bool_or(s.value>0) AS went
        FROM src s JOIN whole w ON w.bundle=s.bundle AND w.per IS NOT DISTINCT FROM s.per
        WHERE NOT s.kept AND s.value<>0 GROUP BY 1,2,3,4 HAVING NOT bool_or(w.several) OR sum(s.value)<>0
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
            `${text} SELECT per,bundle AS number,day,${figureSqlText('moved')} AS value,every::int AS all FROM (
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
    `SELECT per,${names.map((name) => `${name},`).join('')}${figureSqlText('sum(value)')} AS net FROM (
      SELECT ${p.per(id!)} AS per,${by.map((column, i) => `${p.text(column)} AS ${names[i]!},`).join('')}${p.raw(id!)}::numeric AS value
      FROM (${p.from}) r WHERE ${p.all(input.choices.keep)}) l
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

/** BOOKS-ASK-1: the rows behind a sum. */
export interface SourceRowsRead {
  readonly rows: readonly {
    readonly rowId: string;
    /** By column; a record as its title, the mark, its type and its ID. */
    readonly values: Readonly<Record<string, string | null>>;
  }[];
  /** Of all of them, not only of those on this page. */
  readonly count: number;
  readonly sums: readonly {
    readonly figureId: string;
    readonly per: string | null;
    readonly net: string;
    readonly unknown: number;
  }[];
}
/** The single rows, the largest first, with the sums of all of them. */
export async function listSourceRows(
  client: PoolClient,
  input: SqlInput,
): Promise<SourceRowsRead> {
  const { source, choices, hidden, taking } = input;
  const { offset, most } = taking!.rows!;
  const figures = figureColumnsOf(choices).filter((id) => !hidden.has(id));
  const sums: SourceRowsRead['sums'][number][] = [];
  let all = 0;
  for (const figureId of figures.length ? figures : [ROWS_COLUMN]) {
    const p = parts(input);
    const { rows } = await client.query(
      `SELECT CASE WHEN v IS NOT NULL THEN per END AS per,${cents('sum(v)')} AS net,count(*) FILTER (WHERE v IS NULL)::int AS unknown,count(*)::int AS n
         FROM (SELECT ${p.raw(figureId)}::numeric AS v,${p.per(figureId)} AS per FROM (${p.from}) r WHERE ${p.counts(choices.keep)}) s GROUP BY 1`,
      p.values,
    );
    const found = z
      .array(
        z.object({ per: words, net: figureText, unknown: count, n: count }),
      )
      .parse(rows);
    all = found.reduce((sum, { n }) => sum + n, 0);
    if (figures.length)
      sums.push(
        ...found.map(({ per, net, unknown }) => ({
          figureId,
          per,
          net,
          unknown,
        })),
      );
  }
  const p = parts(input);
  const first = figures.find((id) => id !== ROWS_COLUMN);
  const order = [
    ...(first === undefined ? [] : [`abs(${p.raw(first)}) DESC NULLS LAST`]),
    ...source.order
      .filter(({ columnId }) => !input.kept.has(columnId))
      .map(
        ({ columnId, direction }) =>
          `${p.raw(columnId)} ${direction === 'descending' ? 'DESC' : 'ASC'} NULLS LAST`,
      ),
    'r.row_id',
  ];
  const { rows } = await client.query<Record<string, string | null>>(
    `SELECT r.row_id${source.columns.map(({ columnId }, i) => `,${p.text(columnId)} AS v${String(i)}`).join('')}
       FROM (${p.from}) r WHERE ${p.counts(choices.keep)} ORDER BY ${order.join(',')}
       OFFSET ${p.bind(offset)}::int LIMIT ${p.bind(most)}::int`,
    p.values,
  );
  return {
    count: all,
    sums,
    rows: rows.map((row) => ({
      rowId: row.row_id!,
      values: Object.fromEntries(
        source.columns.map(({ columnId }, i) => [
          columnId,
          row[`v${String(i)}`] ?? null,
        ]),
      ),
    })),
  };
}
