const CASTS = {
    text: 'text',
    date: 'date',
    instant: 'timestamptz',
    yesNo: 'boolean',
    choice: 'text',
    count: 'numeric',
    quantity: 'numeric',
    money: 'numeric',
    record: 'text',
    page: 'text',
};
/** What a declared value is to a condition. */
export const conditionKind = ({ value, }) => {
    switch (value.kind) {
        case 'date':
            return 'day';
        case 'instant':
            return 'moment';
        case 'yesNo':
            return 'yesNo';
        case 'count':
        case 'quantity':
        case 'money':
            return 'number';
        case 'record':
            return 'link';
        default:
            return 'text';
    }
};
/** The relation as one SELECT; its values are bound where `bind` puts them. */
export function engineRelationSql(relation, columns, bind, 
/** Columns that are read for the rows of a page alone. */
later = []) {
    const at = new Map([...columns, ...later].map(({ columnId }, index) => [
        columnId,
        `c${String(index)}`,
    ]));
    const columnName = (columnId) => {
        const name = at.get(columnId);
        if (name === undefined)
            throw new Error(`No column ${columnId}`);
        return name;
    };
    const typed = (sql, { value }) => `nullif(${sql}::text, '')::${CASTS[value.kind]}`;
    /** A statement's own column: a day or a number is one already, and only a
     * text may be there and say nothing. */
    const given = (sql, { value }) => CASTS[value.kind] === 'text'
        ? `nullif(${sql}::text, '')`
        : `${sql}::${CASTS[value.kind]}`;
    if (relation.kind === 'rows') {
        const rows = bind(JSON.stringify(relation.rows.map(({ rowId, company, version, values }) => ({
            row_id: rowId,
            company: company ?? null,
            version: version ?? null,
            ...Object.fromEntries(columns.map(({ columnId }) => [
                columnName(columnId),
                values[columnId] ?? null,
            ])),
        }))));
        return {
            columnName,
            text: `SELECT g.row_id, g.company, g.version${columns
                .map((column) => {
                const name = columnName(column.columnId);
                return `, ${typed(`g.${name}`, column)} AS ${name}`;
            })
                .join('')} FROM jsonb_to_recordset(${rows}::jsonb) AS g(row_id text, company text, version text${columns
                .map(({ columnId }) => `, ${columnName(columnId)} text`)
                .join('')})`,
        };
    }
    const { text, steps, values, columns: named, versioned, byCompany, } = relation;
    const bound = values.map(bind);
    // `$1` of the engine's own statement is its first value.
    const placed = (sql) => sql.replace(/\$(\d+)/gu, (_, n) => bound[Number(n) - 1] ?? 'NULL');
    const own = placed(text);
    const nameOf = new Map(Object.entries(named).map(([name, columnId]) => [columnId, name]));
    const read = (from, wanted) => `SELECT g.row_id::text AS row_id, ${byCompany ? 'g.company::text' : 'NULL::text'} AS company, ${versioned ? 'g.version::text' : 'NULL::text'} AS version${wanted
        .map((column) => {
        const name = nameOf.get(column.columnId);
        return `, ${name === undefined ? `NULL::${CASTS[column.value.kind]}` : given(`g."${name}"`, column)} AS ${columnName(column.columnId)}`;
    })
        .join('')} FROM (${from}) g`;
    if (steps === undefined)
        return { columnName, text: read(own, columns) };
    // The list puts its own steps, `list_...`, beside these: one of the same name
    // would take the place of the other without a word.
    if (/\blist_\w*"?\s+AS\s+(?:(?:NOT\s+)?MATERIALIZED\s*)?\(/iu.test(steps))
        throw new Error('A step of an engine may not be named list_...');
    const shared = placed(steps);
    return {
        columnName,
        text: read(`WITH ${shared} ${own}`, columns),
        apart: { steps: shared, rows: read(own, columns), later: read(own, later) },
    };
}
/** A typed column as text again, in the spelling the contract gives. */
export function columnText(sql, { value }) {
    switch (value.kind) {
        case 'date':
            return `to_char(${sql}, 'YYYY-MM-DD')`;
        case 'instant':
            return `to_char(${sql} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
        case 'count':
        case 'quantity':
            return `trim_scale(${sql})::text`;
        default:
            return `${sql}::text`;
    }
}
