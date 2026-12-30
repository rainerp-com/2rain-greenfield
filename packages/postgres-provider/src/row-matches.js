import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
/** Words as a person sees them: unseen characters gone, one space for many. */
export const cleanWords = (text) => text
    .normalize('NFC')
    .replace(/\p{Cf}/gu, '')
    .replace(/[\s\u0085]+/gu, ' ')
    .trim();
/** The same word whatever spaces, capitals and unseen characters it has. */
export const foldedKey = (text) => cleanWords(text).toLowerCase();
const quoted = (name) => '"' + name.replaceAll('"', '""') + '"';
function columnOf(storage, entityId, stored) {
    const entity = storage.entities.find((e) => e.entityId === entityId);
    const name = entity.columns.find((c) => c.canonicalFieldId === stored)?.physicalName ??
        entity.derivedStateFields?.find((d) => d.fieldId === stored)
            ?.physicalName ??
        storage.relations.find((r) => r.relationId === stored && r.sourceEntityId === entityId)?.relationColumn.physicalName;
    if (!name)
        throw new Error('A column of a list has no place in its record');
    return 'r.' + quoted(name);
}
/** How a row's own cell, as it is read, is compared. */
export function comparedAs(as, cell) {
    if (as === 'text')
        return foldedKey(cell);
    if (as === 'month')
        return cell.slice(0, 7);
    if (as === 'number') {
        const [whole, part = ''] = cell.split('.');
        const short = part.replace(/0+$/u, '');
        return short ? `${whole}.${short}` : whole;
    }
    return cell;
}
/** Whether this record has a value in this field. */
export async function hasValue(client, storage, entityId, recordId, fieldId) {
    const entity = storage.entities.find((e) => e.entityId === entityId);
    const { rowCount } = await withModuleRuntimeRole(client, () => client.query(`SELECT FROM north_star_module.${quoted(entity.physicalTableName)} r
        WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
          AND r.environment_id = north_star_internal.trusted_environment_id()
          AND r.${quoted(entity.recordIdentity.column)} = $1::uuid
          AND ${columnOf(storage, entityId, fieldId)} IS NOT NULL`, [recordId]));
    return Boolean(rowCount);
}
/** Records whose text begins with one of these names, as a list called them
 * (`RowStepAsk.before`), with another field of theirs. */
export async function recordsCalled(client, storage, of, names) {
    const entity = storage.entities.find((e) => e.entityId === of.entityId);
    const text = columnOf(storage, of.entityId, of.text);
    // Joined by the length of the name, so that each record is looked at once for
    // each length and not once for each name.
    const { rows } = await withModuleRuntimeRole(client, () => client.query(`SELECT r.${quoted(entity.recordIdentity.column)}::text AS id, n.called,
              ${columnOf(storage, of.entityId, of.beside)}::text AS beside
         FROM (SELECT DISTINCT length(x) AS long FROM unnest($1::text[]) x) l
         CROSS JOIN north_star_module.${quoted(entity.physicalTableName)} r
         JOIN (SELECT DISTINCT x AS called FROM unnest($1::text[]) x) n
           ON n.called = left(${text}, l.long)
        WHERE length(n.called) = l.long
          AND substr(${text}, l.long + 1, 1) IN ('', ' ')
          AND r.tenant_id = north_star_internal.trusted_tenant_id()
          AND r.environment_id = north_star_internal.trusted_environment_id()
          AND r.${quoted(entity.archive.archivedAtColumn)} IS NULL
          AND ${entity.legalEntity && of.company ? `r.${quoted(entity.legalEntity.column)} = $2::uuid` : '$2::text IS NULL'}`, [names, entity.legalEntity ? of.company : null]));
    return rows;
}
/** The live records of each key; a key nobody has is not in the answer. */
export async function recordsOfKeys(client, storage, of, wanted, 
/** Links to read along: an ordinary read answers fields only. */
links = []) {
    const entity = storage.entities.find((e) => e.entityId === of.entityId);
    const id = 'r.' + quoted(entity.recordIdentity.column);
    const columns = of.columns.map(({ stored, as }) => {
        const column = columnOf(storage, of.entityId, stored);
        return as === 'number'
            ? `trim_scale(${column}::numeric)::text`
            : as === 'month'
                ? `to_char(${column}::date,'YYYY-MM')`
                : `${column}::text`;
    });
    // Every column but words is looked for as it is; words are compared here,
    // where spaces, capitals and unseen characters count for nothing.
    const values = [
        entity.legalEntity ? of.company : null,
        of.gone ? of.gone.values : null,
    ];
    const keys = [...wanted].map((key) => JSON.parse(key));
    const asked = of.columns.flatMap(({ as }, at) => {
        if (as === 'text')
            return [];
        values.push([...new Set(keys.map((key) => key[at]))]);
        return [`AND ${columns[at]} = ANY ($${String(values.length)}::text[])`];
    });
    const { rows } = await withModuleRuntimeRole(client, () => client.query(`SELECT ${id}::text AS id, ARRAY[${columns.join(',')}] AS key,
              ARRAY[${links.map((link) => `${columnOf(storage, of.entityId, link)}::text`).join(',')}]::text[] AS links
         FROM north_star_module.${quoted(entity.physicalTableName)} r
        WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
          AND r.environment_id = north_star_internal.trusted_environment_id()
          AND r.${quoted(entity.archive.archivedAtColumn)} IS ${of.archived ? 'NOT ' : ''}NULL
          AND ${entity.legalEntity && of.company ? `r.${quoted(entity.legalEntity.column)} = $1::uuid` : '$1::text IS NULL'}
          ${of.gone ? `AND ${columnOf(storage, of.entityId, of.gone.fieldId)}::text <> ALL ($2::text[])` : 'AND $2::text[] IS NULL'}
          ${asked.join(' ')}`, values));
    const found = new Map();
    for (const row of rows) {
        const key = JSON.stringify(row.key.map((value, at) => comparedAs(of.columns[at].as, value ?? '')));
        if (wanted.has(key))
            found.set(key, [
                ...(found.get(key) ?? []),
                {
                    id: row.id,
                    links: Object.fromEntries(links.map((link, at) => [link, row.links[at] ?? null])),
                },
            ]);
    }
    return found;
}
/** Which of these IDs a record of the type has already, and whether that one
 * still stands, is archived, or is undone for good. */
export async function takenIds(client, storage, entityId, ids, gone) {
    const entity = storage.entities.find((e) => e.entityId === entityId);
    const id = 'r.' + quoted(entity.recordIdentity.column);
    const { rows } = await withModuleRuntimeRole(client, () => client.query(`SELECT ${id}::text AS id,
              CASE WHEN ${gone ? `${columnOf(storage, entityId, gone.fieldId)}::text = ANY ($2::text[])` : '$2::text[] IS NOT NULL'} THEN 'undone'
                   WHEN r.${quoted(entity.archive.archivedAtColumn)} IS NULL THEN 'stands'
                   ELSE 'archived' END AS is
         FROM north_star_module.${quoted(entity.physicalTableName)} r
        WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
          AND r.environment_id = north_star_internal.trusted_environment_id()
          AND ${id} = ANY($1::uuid[])`, [ids, gone ? gone.values : null]));
    return new Map(rows.map((row) => [row.id, row.is]));
}
