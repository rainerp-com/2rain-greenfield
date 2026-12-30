import { z } from 'zod';
import { perOf, ROWS_COLUMN, } from '../../canonical-model/src/source-report.js';
import { dayColumnOf, figureColumnsOf, MOST_BUNDLES_LISTED, RECORD_MARK, sourceColumn, } from '../../canonical-model/src/source-report-read.js';
import { conditionSql, } from './condition-sql.js';
import { conditionKind, engineRelationSql } from './engine-relation-sql.js';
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
const lineRows = z.array(z.object({
    per: words,
    line: words,
    own: words,
    filled: z.boolean(),
    ...sum,
}));
const bundleRows = z.array(z.object({
    per: words,
    number: z.string(),
    day: words,
    value: figureText,
    all: count,
}));
/** The parts every statement here is made of. */
function parts({ source, now, relation, kept, day, period }) {
    const values = [];
    const bind = (value) => `$${String(values.push(value))}`;
    const typed = engineRelationSql(relation, source.columns, bind);
    const raw = (id) => id === ROWS_COLUMN ? '1' : `r.${typed.columnName(id)}`;
    const text = (id) => {
        const { value } = sourceColumn(source, id);
        if (kept.has(id))
            return `${bind(NOT_SHOWN_TO_YOU)}::text`;
        switch (value.kind) {
            case 'date':
                return `to_char(${raw(id)},'YYYY-MM-DD')`;
            case 'yesNo':
                return `CASE WHEN ${raw(id)} THEN 'yes' WHEN NOT ${raw(id)} THEN 'no' END`;
            case 'record': {
                const title = value.title === undefined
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
    const all = (condition) => condition === undefined
        ? 'true'
        : conditionSql(condition.where, {
            bind,
            days: [now],
            refuse: (message) => {
                throw new Error(message);
            },
            column: (operand) => {
                if (operand.kind !== 'engine')
                    throw new Error('A source has no fields of a record');
                const column = sourceColumn(source, operand.valueId);
                const { value } = column;
                return {
                    sql: raw(operand.valueId),
                    as: conditionKind(column),
                    ...(value.kind === 'money' && {
                        currency: typeof value.currency === 'string'
                            ? `${bind(value.currency)}::text`
                            : raw(value.currency.columnId),
                    }),
                };
            },
        });
    /** The rows that count: those kept, on a day of the period. */
    const counts = (condition) => day !== undefined && period
        ? `coalesce(${raw(day)} BETWEEN ${bind(period.from)}::date AND ${bind(period.through)}::date,false) AND ${all(condition)}`
        : all(condition);
    const per = (id) => {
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
    return { values, bind, raw, text, all, counts, per, back, from: typed.text };
}
/** A figure as text. An engine that divides gives more decimals than a report
 * keeps, most often zeros that say nothing: hours are hundredths of an hour. */
export const figureSqlText = (expression) => `(SELECT CASE WHEN scale(x)>18 THEN trim_scale(round(x,18)) ELSE x END::text FROM (SELECT ${expression} AS x) one)`;
const cents = (expression) => figureSqlText(`coalesce(${expression},0)`);
/** What came in is above 0; what takes an earlier one back is taken off on the
 * side where that one stood. */
const SUMS = `${cents('sum(value)')} AS net,
  ${cents('sum(value) FILTER (WHERE value<>0 AND (value>0)<>back)')} AS came,
  ${cents('-sum(value) FILTER (WHERE value<>0 AND (value>0)=back)')} AS went`;
/** Runs one statement; null when more came out than may. */
async function run(client, text, values, most) {
    const { rows } = await client.query(`${text} LIMIT ${String(most + 1)}`, [...values]);
    return rows.length > most ? null : rows;
}
export async function sortSourceStatement(client, input) {
    const { source, choices, hidden, most } = input;
    const { rows: into, keep } = choices;
    const figures = figureColumnsOf(choices).filter((id) => !hidden.has(id));
    if (into.kind === 'by') {
        const groups = [];
        // With no figure to show the rows still stand, each once.
        for (const figureId of figures.length ? figures : [null]) {
            const p = parts(input);
            const keys = into.columns.map((c, i) => `${p.text(c.columnId)} AS k${String(i)}`);
            const names = keys.map((_, i) => `k${String(i)}`);
            const value = figureId === null ? 'NULL::numeric' : `${p.raw(figureId)}::numeric`;
            const per = figureId === null ? 'NULL::text' : p.per(figureId);
            const found = await run(client, `WITH src AS (SELECT ${keys.join(',')},${value} AS value,${p.back} AS back,
            CASE WHEN ${value} IS NOT NULL THEN ${per} END AS per
          FROM (${p.from}) r WHERE ${p.counts(keep)})
        SELECT per,${names.join(',')},${SUMS},count(*) FILTER (WHERE value IS NULL)::int AS unknown
          FROM src GROUP BY per,${names.join(',')}`, p.values, most);
            if (!found)
                return null;
            for (const row of found) {
                const one = z.object({ per: words, ...sum }).parse(row);
                groups.push({
                    figureId: figureId ?? choices.figures[0].columnId,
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
    const lines = [];
    let bundles = [];
    for (const [index, figureId] of figures.entries()) {
        const p = parts(input);
        const sorted = into.lines.flatMap((line) => line.kind === 'sorted'
            ? [`WHEN ${p.all(line.when)} THEN ${p.bind(line.lineId)}::text`]
            : []);
        const line = `CASE ${sorted.join(' ')} END`;
        const day = dayColumnOf(source);
        const src = `src AS (SELECT s.*,CASE WHEN s.line IS NULL THEN s.other END AS own FROM (
        SELECT ${p.raw(figureId)}::numeric AS value,${p.per(figureId)} AS per,${p.back} AS back,(${p.counts(keep)}) AS kept,
          ${line} AS line,${into.restBy ? p.text(into.restBy) : 'NULL::text'} AS other,
          ${into.against ? p.text(source.together.columnId) : 'NULL::text'} AS bundle,
          ${day === undefined ? 'NULL::text' : p.text(day)} AS day
        FROM (${p.from}) r) s)`;
        const add = (found) => {
            for (const { came, went, ...one } of found)
                lines.push({ figureId, ...one, in: came, out: went });
        };
        const answer = `per,line,own,${SUMS},coalesce(bool_or(value<>0),false) AS filled`;
        if (!into.against) {
            const found = await run(client, `WITH ${src} SELECT ${answer},count(*) FILTER (WHERE value IS NULL)::int AS unknown
          FROM src WHERE kept GROUP BY per,line,own`, p.values, most);
            if (!found)
                return null;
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
        const found = await run(client, `${text} SELECT ${answer},count(*) FILTER (WHERE unknown)::int AS unknown FROM sorted GROUP BY per,line,own`, p.values, most);
        if (!found)
            return null;
        add(lineRows.parse(found));
        if (index === 0 &&
            lines.some((one) => one.line === null && one.own === null && one.filled))
            bundles = bundleRows.parse((await client.query(`${text} SELECT per,bundle AS number,day,${figureSqlText('moved')} AS value,every::int AS all FROM (
              SELECT *,count(*) OVER (PARTITION BY per) AS every,row_number() OVER (PARTITION BY per
                ORDER BY bundle !~ '^[0-9]+$',CASE WHEN bundle ~ '^[0-9]+$' THEN length(bundle) END,bundle COLLATE "C") AS n
              FROM told WHERE moves AND NOT clear) b WHERE n<=${String(MOST_BUNDLES_LISTED)} ORDER BY per,n`, p.values)).rows);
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
export async function sortLevelStatement(client, input) {
    const p = parts(input);
    const [id] = figureColumnsOf(input.choices);
    const by = input.choices.balance?.by ?? [];
    const names = by.map((_, i) => `k${String(i)}`);
    const found = await run(client, `SELECT per,${names.map((name) => `${name},`).join('')}${figureSqlText('sum(value)')} AS net FROM (
      SELECT ${p.per(id)} AS per,${by.map((column, i) => `${p.text(column)} AS ${names[i]},`).join('')}${p.raw(id)}::numeric AS value
      FROM (${p.from}) r WHERE ${p.all(input.choices.keep)}) l
    GROUP BY per${names.map((name) => `,${name}`).join('')}`, p.values, input.most);
    return (found?.map((row) => ({
        per: words.parse(row.per),
        keys: names.map((name) => words.parse(row[name])),
        net: figureText.parse(row.net),
    })) ?? null);
}
