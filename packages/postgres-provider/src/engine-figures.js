import { REPORT_READER_POLICY } from '../../runtime/src/declared-report.js';
import { companyDays } from './condition-sql.js';
import { columnText, conditionKind, engineRelationSql, } from './engine-relation-sql.js';
import { personOf, SourceListRefusal } from './engine-read-common.js';
import { engineSourceReader, } from './engine-source-reads.js';
export async function engineFigurePlan(client, view, storage, list, now = () => performance.now()) {
    const asked = (list.engine?.figures ?? []).filter(({ figure }) => figure.known === 'every');
    if (!list.engine || asked.length === 0)
        return null;
    const end = now() + REPORT_READER_POLICY.deadlineMs;
    const at = {
        client,
        view,
        storage,
        companies: await companyDays(client, [list.engine.company], list.query.asOf ?? null),
        person: await personOf(client),
        remaining: () => Math.max(1, Math.floor(end - now())),
    };
    const read = [];
    for (const [index, { figure, own, hidden }] of asked.entries()) {
        const relation = await engineSourceReader(figure.provider).figure({ ...at, own, hidden }, figure.figureId);
        if (relation.kind === 'tooMany' ||
            (relation.kind === 'rows' && relation.rows.length > figure.limits.rows))
            throw new SourceListRefusal('SOURCE_LIST_TOO_MANY');
        // Never an empty figure, which would say that there is none.
        if (relation.kind === 'refused')
            throw new SourceListRefusal('SOURCE_LIST_CHANGED');
        read.push({
            as: `nsm_engine_${String(index)}`,
            relation,
            columns: [
                {
                    columnId: figure.figureId,
                    label: figure.label,
                    value: figure.value,
                },
                ...(figure.beside ?? []),
            ],
        });
    }
    // The names of the columns do not depend on where their values are bound.
    const named = read.map(({ as, relation, columns }) => {
        const { columnName } = engineRelationSql(relation, columns, () => '');
        return columns.map((column) => ({
            column,
            sql: `${as}.${columnName(column.columnId)}`,
        }));
    });
    const all = named.flat();
    const sqlOf = (columnId) => all.find(({ column }) => column.columnId === columnId)?.sql;
    const unitOf = ({ value }) => {
        const unit = value.kind === 'money'
            ? value.currency
            : value.kind === 'quantity' || value.kind === 'count'
                ? value.unit
                : undefined;
        return typeof unit === 'object'
            ? (sqlOf(unit.columnId) ?? null)
            : unit === undefined
                ? null
                : `'${unit.replaceAll("'", "''")}'::text`;
    };
    return {
        from: (recordId, bind) => read
            .map(({ as, relation, columns }) => `LEFT JOIN (${engineRelationSql(relation, columns, bind).text}) AS ${as} ON ${as}.row_id = ${recordId}::text`)
            .join('\n'),
        value: (valueId) => {
            const found = all.find(({ column }) => column.columnId === valueId);
            return found
                ? {
                    sql: found.sql,
                    as: conditionKind(found.column),
                    unit: unitOf(found.column),
                }
                : undefined;
        },
        selected: all.map(({ column, sql }, index) => ({
            as: `nsm_engine_value_${String(index)}`,
            valueId: column.columnId,
            sql: columnText(sql, column),
        })),
    };
}
/** The sums under a list, each currency or unit on its own, over exactly the
 * rows the list counts. */
export async function engineTotals(client, plan, totals, statement) {
    if (!totals)
        return undefined;
    const found = [];
    for (const fieldId of totals) {
        const { sql, unit } = plan.value(fieldId);
        const { rows } = await client.query(`${statement.ahead}SELECT ${unit ?? 'NULL::text'} AS "in", trim_scale(sum(${sql}))::text AS value
         ${statement.from} WHERE ${statement.where} AND ${sql} IS NOT NULL GROUP BY 1 ORDER BY 1`, [...statement.values]);
        found.push({ fieldId, sums: rows });
    }
    return found;
}
