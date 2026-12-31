/**
 * REPORT-TWO-1: two sides of a report added up by the database in one
 * statement. The rows of both are put under each other and grouped once by what
 * they meet by, so nothing is fetched to be matched and a row without an answer
 * meets one without an answer. What it says of a row that is on one side only
 * is a count of 0 rows there, never an amount. Every value is bound.
 */
import type { PoolClient } from 'pg';
import { z } from 'zod';

import {
  besideSide,
  meetingsOf,
  recordSaidBy,
  type Meeting,
  type SourceBeside,
} from '../../canonical-model/src/source-beside.js';
import type {
  BesideReading,
  BesideSum,
  Side,
} from '../../canonical-model/src/source-beside-read.js';
import { opensBy } from '../../canonical-model/src/source-report-body.js';
import {
  dayColumnOf,
  sourceColumn,
} from '../../canonical-model/src/source-report-read.js';
import { isFigureColumn } from '../../canonical-model/src/source-report-columns.js';
import type { SourceReportChoices } from '../../canonical-model/src/source-report.js';
import {
  figureSqlText,
  NOT_SHOWN_TO_YOU,
  parts,
  type SqlInput,
} from './source-report-sql.js';

/** One side: the choices of a report on it alone, and what was read for it. */
export interface BesideSql {
  readonly ours: SqlInput;
  readonly theirs: SqlInput;
  readonly choices: SourceReportChoices;
  /** Only rows that differ by more; null: every row. */
  readonly differs: SourceBeside['differs'] | null;
  /** The answers the reader chose, by the place of the column. */
  readonly only: ReadonlyMap<number, readonly string[]>;
  readonly most: number;
}

const figure = z.string().regex(/^-?\d+(?:\.\d+)?$/u);
const words = z.string().nullable();
const count = z.coerce.number().int().min(0);
const sums = z.array(
  z.object({
    what: z.enum(['row', 'none', 'total']),
    ks: z.array(words),
    ls: z.array(words),
    pair: count,
    per: words,
    a: figure,
    an: count,
    au: count,
    b: figure,
    bn: count,
    bu: count,
    /** Why the row is kept apart, and how many records its word says. */
    x: z.string(),
    why: z.enum(['empty', 'several']).nullable(),
    na: count.nullable(),
    nb: count.nullable(),
  }),
);
const counts = z.object({
  every: count,
  only_a: count,
  only_b: count,
  apart: count,
});

type Parts = ReturnType<typeof parts>;
/** What a person reads in a column. */
function wordsSql(p: Parts, side: SqlInput, id: string): string {
  if (side.kept.has(id)) return `${p.bind(NOT_SHOWN_TO_YOU)}::text`;
  const { value } = sourceColumn(side.source, id);
  if (value.kind === 'choice' && value.options.length)
    return `(CASE ${p.raw(id)} ${value.options
      .map(
        (one) =>
          `WHEN ${p.bind(one.optionId)}::text THEN ${p.bind(one.label)}::text`,
      )
      .join(' ')} ELSE ${p.raw(id)}::text END) COLLATE "C"`;
  if (value.kind === 'yesNo')
    return `(CASE WHEN ${p.raw(id)} THEN 'Yes' WHEN NOT ${p.raw(id)} THEN 'No' END)`;
  if (value.kind === 'record')
    return value.title ? wordsSql(p, side, value.title.columnId) : 'NULL::text';
  return p.text(id);
}
/** By what a row meets the other side, how that is called, and the record the
 * word stands for, where it is what a record is called. */
function keySql(
  p: Parts,
  side: SqlInput,
  id: string,
  met: Meeting,
  of: Side,
): {
  readonly key: string;
  /** Asked only where it is used: a value that is bound must be. */
  readonly label: () => string;
  readonly behind: string;
} {
  switch (met.how) {
    case 'day':
      return { key: p.text(id), label: () => p.text(id), behind: 'NULL::text' };
    case 'month': {
      const month = `to_char(${p.raw(id)},'YYYY-MM')`;
      return { key: month, label: () => month, behind: 'NULL::text' };
    }
    case 'id':
      return {
        key: `${p.raw(id)}::text COLLATE "C"`,
        label: () =>
          `CASE WHEN ${p.raw(id)} IS NOT NULL THEN ${p.text(id)} END`,
        behind: 'NULL::text',
      };
    case 'words': {
      const said = `nullif(btrim(${wordsSql(p, side, met[of])}),'')`;
      const behind = recordSaidBy(side.source, met[of]);
      return {
        key: met.loose
          ? `lower(regexp_replace(${said},'\\s+',' ','g') COLLATE "default") COLLATE "C"`
          : `${said} COLLATE "C"`,
        // A record stands under its whole name and opens its page.
        label: () =>
          sourceColumn(side.source, id).value.kind === 'record'
            ? `CASE WHEN ${p.raw(id)} IS NOT NULL THEN ${p.text(id)} END`
            : said,
        behind: behind === undefined ? 'NULL::text' : `${p.raw(behind)}::text`,
      };
    }
  }
}
export function meetings({
  ours,
  theirs,
  choices,
}: Pick<BesideSql, 'ours' | 'theirs' | 'choices'>): readonly Meeting[] {
  const found = meetingsOf(choices, ours.source, theirs.source);
  if (!found) throw new Error('The two sides of a report do not meet');
  return found;
}
const keyColumns = (side: SqlInput) =>
  side.choices.rows.kind === 'by' ? side.choices.rows.columns : [];

/** The figure of a pair and its unit, as this side shows it. */
function figureSql(
  p: Parts,
  side: SqlInput,
  at: number,
  turned: boolean,
  turns: SourceBeside['turns'],
) {
  const { columnId, show } = side.choices.figures[at]!;
  // A figure kept from this person is not asked for at all.
  if (side.hidden.has(columnId))
    return { value: 'NULL::numeric', per: 'NULL::text' };
  const raw = `${p.raw(columnId)}::numeric`;
  const came = `(${raw}>0)<>${p.back}`;
  let value =
    show === 'net'
      ? raw
      : `CASE WHEN ${raw} IS NULL THEN NULL WHEN ${raw}<>0 AND ${show === 'in' ? came : `NOT (${came})`} THEN ${show === 'in' ? '' : '-'}${raw} ELSE 0 END`;
  let per = p.per(columnId);
  const money =
    sourceColumn(side.source, columnId).value.kind === 'money' || !turns;
  if (!money && turns.length) {
    const unit = `lower(btrim(${per}) COLLATE "default")`;
    const pick = (
      into: (one: NonNullable<typeof turns>[number]) => string,
      no: string,
    ) =>
      `CASE ${unit} ${turns
        .map(
          (one) =>
            `WHEN lower(${p.bind(one.from)}::text COLLATE "default") THEN ${into(one)}`,
        )
        .join(' ')} ELSE ${no} END`;
    value = `(${value})*${pick((one) => `${p.bind(one.is)}::numeric`, '1')}`;
    per = pick((one) => `${p.bind(one.to)}::text`, per);
  }
  return { value: turned ? `-(${value})` : value, per };
}

const list = (length: number, one: (i: number) => string) =>
  Array.from({ length }, (_, i) => one(i));

function sideSql(
  side: SqlInput,
  number: 0 | 1,
  how: readonly Meeting[],
  { choices }: Pick<BesideSql, 'choices'>,
  values: unknown[],
  /** Only these of its columns, by their place; absent: all of them. */
  only?: readonly number[],
): string {
  const p = parts(side, values);
  const { figures, beside } = choices;
  const keys = keyColumns(side).flatMap(({ columnId }, at) =>
    only && !only.includes(at)
      ? []
      : [
          {
            at,
            ...keySql(p, side, columnId, how[at]!, number ? 'theirs' : 'ours'),
          },
        ],
  );
  const shown = figures.map((one, at) =>
    figureSql(
      p,
      side,
      at,
      (number ? beside!.pairs[at]!.turned : one.turned) === true,
      beside!.turns,
    ),
  );
  return `SELECT ${String(number)} AS side,${keys
    .map(
      ({ key, label, at }) =>
        `${key} AS k${String(at)},${label()} AS l${String(at)}`,
    )
    .join(',')}${
    // What a line is taken apart by says of each word which record it stands for.
    only
      ? keys
          .map(({ behind, at }) => `,${behind} COLLATE "C" AS d${String(at)}`)
          .join('')
      : ''
  },concat_ws('|',${keys.map((one) => one.behind).join(',')}) COLLATE "C" AS d,f.pair,f.value,CASE WHEN f.value IS NOT NULL THEN f.per END AS per
    FROM (${p.from}) r CROSS JOIN LATERAL (VALUES ${shown
      .map(({ value, per }, at) => `(${String(at)},${value},${per})`)
      .join(',')}) f(pair,value,per) WHERE ${p.counts(side.choices.keep)}`;
}

/** EXPLAIN-1: both sides under each other by other choices of the same report:
 * its own columns and more behind them, those that are asked. */
export function besideSideSql(
  { ours, theirs }: BesideSql,
  choices: SourceReportChoices,
  only: readonly number[],
): (values: unknown[]) => string {
  const { rows, beside } = choices;
  if (rows.kind !== 'by' || !beside) throw new Error('A report of one side');
  const mine = { ...ours, choices: { ...ours.choices, rows } };
  const other = {
    ...theirs,
    choices: { ...theirs.choices, rows: besideSide(beside).rows },
  };
  const how = meetings({ ours: mine, theirs: other, choices });
  return (values) =>
    `${sideSql(mine, 0, how, { choices }, values, only)} UNION ALL ${sideSql(other, 1, how, { choices }, values, only)}`;
}

/** Which rows differ: what is on one side only, not known, or in another unit
 * always stays, for nobody worked out by how much it differs. */
function differsSql(
  { differs, choices }: BesideSql,
  bind: (value: unknown) => string,
): string {
  if (!differs) return 'true';
  const nothing = choices.beside!.missingIsNothing;
  const alone = (rows: string, all: string, isNothing: boolean) =>
    `(${rows}=0 AND NOT (${isNothing ? 'true' : 'false'} AND ${all}=0))`;
  const more = `${bind(differs.more)}::numeric`;
  const by =
    differs.by === 'amount'
      ? `abs(a-b)>${more}`
      : `abs(a-b)*100>${more}*abs(${differs.by === 'ofOurs' ? 'a' : 'b'})`;
  return `(${alone('an', 'ka', nothing?.ours === true)} OR ${alone('bn', 'kb', nothing?.theirs === true)} OR au+bu>0 OR ${by})`;
}

/** Both sides added up; null when more rows came out than may. */
export async function besideStatement(
  client: PoolClient,
  input: BesideSql,
): Promise<BesideReading | null> {
  const values: unknown[] = [];
  const bind = (value: unknown) => `$${String(values.push(value))}`;
  const how = meetings(input);
  const n = how.length;
  const keys = list(n, (i) => `k${String(i)}`).join(',');
  const both = `both_sides AS MATERIALIZED (${sideSql(input.ours, 0, how, input, values)} UNION ALL ${sideSql(input.theirs, 1, how, input, values)})`;
  // What has no answer may belong to any of them: it is never left out.
  const chosen = [...input.only].map(
    ([i, answers]) =>
      `(k${String(i)} IS NULL OR k${String(i)}=ANY(${bind(answers)}::text[]))`,
  );
  const from = (name: string, over = '') =>
    list(n, (i) => `${name}${String(i)}${over}`).join(',');
  // One word may be what several records are called, and a row without an
  // answer is not the same as another without one: such rows stand apart, each
  // side by itself, for nobody knows what is to be set against what.
  const lone = how.flatMap((met, i) =>
    met.how === 'id' || input.choices.beside!.on[i]!.emptyMeets
      ? []
      : [`k${String(i)} IS NULL`],
  );
  const window = `(PARTITION BY ${keys},side`;
  const staged = `one_side AS (SELECT ${keys},side,d,${list(n, (i) => `min(l${String(i)}) AS l${String(i)}`).join(',')},pair,max(per) AS per,
        coalesce(sum(value),0) AS v,count(*) AS n,count(*) FILTER (WHERE value IS NULL) AS u
      FROM both_sides${chosen.length ? ` WHERE ${chosen.join(' AND ')}` : ''} GROUP BY ${keys},side,d,pair,lower(per COLLATE "default")),
    called AS (SELECT *,(${lone.length ? lone.join(' OR ') : 'false'}) AS lone,
        dense_rank() OVER ${window} ORDER BY d)+dense_rank() OVER ${window} ORDER BY d DESC)-1 AS many FROM one_side),
    placed AS (SELECT *,max(many) FILTER (WHERE side=0) OVER (PARTITION BY ${keys}) AS na,max(many) FILTER (WHERE side=1) OVER (PARTITION BY ${keys}) AS nb FROM called),
    set_apart AS (SELECT *,CASE WHEN lone THEN side||':' WHEN greatest(na,nb)>1 THEN side||':'||CASE WHEN many>1 THEN d ELSE '' END ELSE '' END COLLATE "C" AS x,
        CASE WHEN lone THEN 'empty' WHEN greatest(na,nb)>1 THEN 'several' END AS why FROM placed)`;
  const half = (side: 0 | 1, name: string) =>
    `coalesce(sum(v) FILTER (WHERE side=${String(side)}),0) AS ${name},coalesce(sum(n) FILTER (WHERE side=${String(side)}),0) AS ${name}n,coalesce(sum(u) FILTER (WHERE side=${String(side)}),0) AS ${name}u`;
  const added = `added AS MATERIALIZED (SELECT ${keys},x,max(why) AS why,max(na) AS na,max(nb) AS nb,${list(n, (i) => `coalesce(min(l${String(i)}) FILTER (WHERE side=0),min(l${String(i)})) AS l${String(i)}`).join(',')},pair,max(per) AS per,${half(0, 'a')},${half(1, 'b')}
      FROM set_apart GROUP BY ${keys},x,pair,lower(per COLLATE "default"))`;
  const told = `told AS (SELECT w.*,bool_or(pair=0 AND (x<>'' OR ${differsSql(input, bind)})) OVER (PARTITION BY ${keys},x) AS shown FROM (
      SELECT *,sum(an) OVER (PARTITION BY ${keys},x,pair) AS ka,sum(bn) OVER (PARTITION BY ${keys},x,pair) AS kb FROM added) w)`;
  const cells = `pair,per,${figureSqlText('a')} AS a,an,au,${figureSqlText('b')} AS b,bn,bu`;
  const summed = `pair,max(per),${figureSqlText('sum(a)')},sum(an),sum(au),${figureSqlText('sum(b)')},sum(bn),sum(bu),''::text,NULL::text,NULL::bigint,NULL::bigint`;
  const array = (name: string) =>
    `ARRAY[${list(n, (i) => `${name}${String(i)}::text`).join(',')}]`;
  // What stands under a name for rows without an answer, of both sides.
  const without =
    input.choices.rows.kind === 'by'
      ? input.choices.rows.columns.flatMap(({ none }, i) =>
          none === undefined ? [] : [i],
        )
      : [];
  const { rows } = await client.query<Record<string, unknown>>(
    `WITH ${both},${staged},${added},${told},
      counted AS (SELECT count(*) AS every,count(*) FILTER (WHERE bn=0 AND x='') AS only_a,count(*) FILTER (WHERE an=0 AND x='') AS only_b,
          count(*) FILTER (WHERE x<>'') AS apart
        FROM (SELECT x,sum(an) AS an,sum(bn) AS bn FROM added WHERE pair=0 GROUP BY ${keys},x) c)
    SELECT t.*,c.every,c.only_a,c.only_b,c.apart FROM counted c LEFT JOIN (
      SELECT * FROM (SELECT 'row' AS what,${array('k')} AS ks,${array('l')} AS ls,${cells},x::text AS x,why,na,nb,
          row_number() OVER (ORDER BY ${from('l', ' COLLATE "C" NULLS LAST')},${from('k', ' COLLATE "C" NULLS LAST')},x COLLATE "C",pair,per COLLATE "C" NULLS LAST) AS place
        FROM told WHERE shown) r WHERE place<=${String(input.most + 1)}
      ${without
        .map(
          (i) =>
            `UNION ALL SELECT 'none',ARRAY[${bind(String(i))}::text],'{}',${summed},0 FROM added WHERE k${String(i)} IS NULL GROUP BY pair,lower(per COLLATE "default")`,
        )
        .join(' ')}
      UNION ALL SELECT 'total','{}','{}',${summed},0 FROM added GROUP BY pair,lower(per COLLATE "default")) t ON true
    ORDER BY t.place,t.pair,t.per COLLATE "C" NULLS LAST`,
    values,
  );
  const {
    every,
    only_a: onlyOurs,
    only_b: onlyTheirs,
    apart,
  } = counts.parse(rows[0]);
  const found = sums.parse(rows.filter((row) => row.what !== null));
  if (found.filter((one) => one.what === 'row').length > input.most)
    return null;
  return {
    count: { all: every, onlyOurs, onlyTheirs, apart },
    sums: found.map(
      ({ what, ks, ls, pair, per, x, why, na, nb, ...one }): BesideSum => ({
        what,
        keys: ks,
        labels: ls,
        apart: x,
        why,
        called: { ours: na ?? 0, theirs: nb ?? 0 },
        pair,
        per,
        ours: { value: one.a, rows: one.an, unknown: one.au },
        theirs: { value: one.b, rows: one.bn, unknown: one.bu },
      }),
    ),
  };
}

/** The answers a reader may choose among, of both sides together. */
export async function besideAnswers(
  client: PoolClient,
  input: BesideSql,
  at: number,
  most: number,
): Promise<readonly (readonly [string | null, string | null])[]> {
  const values: unknown[] = [];
  const how = meetings(input);
  const [k, l] = [`k${String(at)}`, `l${String(at)}`];
  const { rows } = await client.query<{
    key: string | null;
    label: string | null;
  }>(
    `SELECT ${k}::text AS key,coalesce(min(${l}) FILTER (WHERE side=0),min(${l}))::text AS label
      FROM (${sideSql(input.ours, 0, how, input, values)} UNION ALL ${sideSql(input.theirs, 1, how, input, values)}) b
      GROUP BY ${k} ORDER BY 2 NULLS LAST,1 NULLS LAST LIMIT ${String(most)}`,
    values,
  );
  return rows.map((row) => [row.key, row.label]);
}

/** Which figure is opened: its side, its pair, and the keys of its row; none
 * for the total. */
export interface OpenedFigure {
  readonly side: Side;
  readonly pair: number;
  readonly keys: readonly (string | null)[] | null;
  /** Of a row that stands apart: its side, and the record behind its word. */
  readonly apart: string;
}
export interface OpenedRows {
  readonly columns: readonly string[];
  readonly rows: readonly {
    /** The record it opens, as its type and its ID. */
    readonly record: string | null;
    readonly cells: readonly (string | null)[];
    readonly value: string | null;
    readonly per: string | null;
  }[];
  readonly all: number;
  readonly sums: readonly {
    readonly per: string | null;
    readonly value: string;
  }[];
}

/** The rows behind a figure, in the order of their day, and what they make. */
export async function openedStatement(
  client: PoolClient,
  input: BesideSql,
  opened: OpenedFigure,
  { from, most }: { readonly from: number; readonly most: number },
): Promise<OpenedRows> {
  const values: unknown[] = [];
  const side = input[opened.side];
  const how = meetings(input);
  const p = parts(side, values);
  const met = keyColumns(side).map(({ columnId }, i) =>
    keySql(p, side, columnId, how[i]!, opened.side),
  );
  const keys = met.map((one) => one.key);
  const record = opened.apart.split(':').slice(1).join(':');
  const where = [
    p.counts(side.choices.keep),
    ...(opened.keys ?? []).map(
      (key, i) => `${keys[i]!} IS NOT DISTINCT FROM ${p.bind(key)}::text`,
    ),
    ...(record
      ? [
          `concat_ws('|',${met.map((one) => one.behind).join(',')})=${p.bind(record)}::text`,
        ]
      : []),
    ...[...input.only].map(
      ([i, answers]) =>
        `(${keys[i]!} IS NULL OR ${keys[i]!}=ANY(${p.bind(answers)}::text[]))`,
    ),
  ];
  const { beside, figures } = input.choices;
  const { value, per } = figureSql(
    p,
    side,
    opened.pair,
    (opened.side === 'ours'
      ? figures[opened.pair]!.turned
      : beside!.pairs[opened.pair]!.turned) === true,
    beside!.turns,
  );
  // Every word the report uses of a row, its name first.
  const names = opensBy(side.source);
  const link = side.source.standsFor?.columnId;
  const columns = side.source.columns
    .filter(
      (c) => !isFigureColumn(c) && c.columnId !== link && c.known !== 'shown',
    )
    .toSorted(
      (a, b) => Number(names.has(b.columnId)) - Number(names.has(a.columnId)),
    )
    .map((c) => c.columnId);
  const day = dayColumnOf(side.source);
  const { rows } = await client.query<Record<string, unknown>>(
    `WITH behind AS MATERIALIZED (SELECT ${
      link === undefined || side.kept.has(link)
        ? 'NULL::text'
        : `${p.raw(link)}::text`
    } AS record,ARRAY[${columns.map((id) => `${wordsSql(p, side, id)}::text`).join(',')}]::text[] AS cells,
        ${value} AS value,${per} AS per,${day === undefined ? 'NULL::text' : p.text(day)} AS day,r.row_id
      FROM (${p.from}) r WHERE ${where.join(' AND ')}),
    added AS (SELECT coalesce(jsonb_agg(jsonb_build_object('per',per,'value',value) ORDER BY per COLLATE "C"),'[]') AS sums FROM (
      SELECT max(per) AS per,${figureSqlText('sum(value)')} AS value FROM behind WHERE value IS NOT NULL GROUP BY lower(per COLLATE "default")) s)
    SELECT b.*,(SELECT count(*) FROM behind)::int AS every,added.sums FROM added LEFT JOIN (
      SELECT record,cells,${figureSqlText('value')} AS value,per,row_id,day FROM behind
      ORDER BY day COLLATE "C" NULLS LAST,row_id COLLATE "C" LIMIT ${String(most)} OFFSET ${String(from)}) b ON true
    ORDER BY b.day COLLATE "C" NULLS LAST,b.row_id COLLATE "C"`,
    values,
  );
  const first = z
    .object({
      every: count,
      sums: z.array(z.object({ per: words, value: figure })),
    })
    .parse(rows[0]);
  return {
    columns,
    all: first.every,
    sums: first.sums,
    rows: z
      .array(
        z.object({
          record: words,
          cells: z.array(words),
          value: figure.nullable(),
          per: words,
        }),
      )
      .parse(rows.filter((row) => row.cells !== null)),
  };
}
