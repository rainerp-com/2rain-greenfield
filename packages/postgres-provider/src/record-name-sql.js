import { quoteFulfillmentIdentifier as q } from './fulfillment.js';
import { recordLabelFields, UNTITLED_RECORD } from './record-labels.js';
export function recordNameSql(view, storage, typeId, alias) {
    const entity = storage.entities.find((e) => e.entityId === typeId);
    if (!entity)
        return null;
    const fields = recordLabelFields(view, typeId);
    const at = (fieldId) => {
        const column = entity.columns.find((c) => c.canonicalFieldId === fieldId);
        return column
            ? `nullif(btrim(${alias}.${q(column.physicalName)}::text),'')`
            : null;
    };
    const title = at(fields.title) ?? at(fields.name);
    const code = at(fields.code);
    const said = title && code
        ? `CASE WHEN ${title}<>${code} THEN ${title}||' ('||${code}||')' ELSE coalesce(${title},${code}) END`
        : (title ?? code ?? 'NULL::text');
    const id = `${alias}.${q(entity.recordIdentity.column)}`;
    return {
        entity,
        id: `${id}::text`,
        code,
        sql: `CASE WHEN ${id} IS NOT NULL THEN coalesce(${said},'${UNTITLED_RECORD}') END`,
        on: (of, company) => `LEFT JOIN north_star_module.${q(entity.physicalTableName)} ${alias}
         ON ${alias}.tenant_id=north_star_internal.trusted_tenant_id()
        AND ${alias}.environment_id=north_star_internal.trusted_environment_id()
        AND ${id}=(${of})::uuid${entity.legalEntity ? ` AND ${alias}.${q(entity.legalEntity.column)}=${company}::uuid` : ''}`,
    };
}
