import { figureColumns } from '../../canonical-model/src/company-query.js';
import { companyDays } from './condition-sql.js';
import { columnText, engineRelationSql } from './engine-relation-sql.js';
import { personOf } from './engine-read-common.js';
import { engineSourceReader, } from './engine-source-reads.js';
/** All of these rights, or null; and what keeps the person to their own. */
export async function everyRight(ask, rests) {
    const own = new Map();
    for (const one of rests) {
        const may = await ask(one);
        // A name that is kept would be handed on as if the row had none.
        if (!may || may.hidden.size)
            return null;
        may.own.forEach((plans, queryId) => {
            if (plans.length)
                own.set(queryId, plans);
        });
    }
    return own;
}
const at = async (reading) => ({
    client: reading.client,
    view: reading.view,
    storage: reading.storage,
    companies: await companyDays(reading.client, [reading.company]),
    person: await personOf(reading.client),
    own: reading.own,
    hidden: new Set(),
    remaining: reading.remaining,
});
async function rowsOf(client, relation, columns, limit) {
    if (relation.kind === 'tooMany' || relation.kind === 'refused')
        return relation.kind;
    const values = [];
    const { text, columnName } = engineRelationSql(relation, columns, (value) => `$${String(values.push(value))}`);
    const { rows } = await client.query(`WITH r AS (${text})
     SELECT r.row_id${columns
        .map((column) => {
        const name = columnName(column.columnId);
        return `, ${columnText(`r.${name}`, column)} AS ${name}`;
    })
        .join('')}
       FROM r ORDER BY r.row_id LIMIT $${String(values.push(limit + 1))}::int`, values);
    if (rows.length > limit)
        return 'tooMany';
    return new Map(rows.map((row) => [
        row.row_id,
        Object.fromEntries(columns.map(({ columnId }) => [
            columnId,
            row[columnName(columnId)] ?? null,
        ])),
    ]));
}
/** The rows of a whole source, at most `limit` of them. */
export async function readEngineSource(reading, source, columns, limit) {
    const reader = engineSourceReader(source.provider);
    if (!reader.source)
        throw new Error(`Engine source ${source.sourceId} has no reader`);
    const relation = await reader.source(await at(reading), source.sourceId, source.parts.map(({ partId }) => partId));
    return rowsOf(reading.client, relation, columns, Math.min(limit, source.limits.rows));
}
/** One figure of these records, by the record's ID; a record without an entry
 * has no value. */
export async function readEngineFigure(reading, figure, recordIds) {
    if (!recordIds.length)
        return new Map();
    const reader = engineSourceReader(figure.provider);
    if (!reader.figure)
        throw new Error(`Engine figure ${figure.figureId} has no reader`);
    if (recordIds.length > figure.limits.rows)
        return 'tooMany';
    const relation = await reader.figure(await at(reading), figure.figureId, recordIds);
    return rowsOf(reading.client, relation, figureColumns(figure), recordIds.length);
}
