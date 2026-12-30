import { PROJECTION_FAMILY_IDS, physicalNameFor, } from '@north-star/compiler';
import { chooseLabelKeys, labelKeyTables, lineTableIdsOf, } from '@north-star/customization';
import { catalogType, expectedColumnsOf, } from './module-storage-materializer.js';
import { projectionBinding } from './serving-gateways.js';
const storageTarget = (release) => projectionBinding(release.compiled, PROJECTION_FAMILY_IDS.storageTarget)
    .payload;
const storageEntities = (release) => storageTarget(release).entities;
/** Review F1: the compiled plan's column types in the catalog's spelling,
 *  through the materializer's own normaliser (never a second table). */
export function catalogEntities(entities) {
    return entities.map((entity) => ({
        ...entity,
        columns: entity.columns.map((column) => ({
            ...column,
            postgresqlType: catalogType(column.postgresqlType),
        })),
    }));
}
/**
 * The rule over the managed schema's catalog. `compileUnder` compiles the
 * change with a record type under a numbered key whose table exists, so that
 * table is compared with what that number compiles to (review F2); it is
 * called only when such a table exists, at most once per number tried.
 * `earlierNames` gives the names record types had in this company's own
 * releases that were live (ROLLBACK-DRIFT-2); it is asked only for lines whose
 * table exists.
 */
export async function chooseLabelKeysFromCatalog(pool, change, normalized, candidate, live, compileUnder, earlierNames = async () => new Map()) {
    const namespace = normalized.package.namespace;
    const entities = catalogEntities(storageEntities(candidate));
    const tables = labelKeyTables(change, namespace, entities);
    if (tables.length === 0)
        return { status: 'unchanged' };
    const { rows } = await pool.query(`SELECT relation.relname AS table_name,
            attribute.attname AS column_name,
            format_type(attribute.atttypid, attribute.atttypmod) AS postgresql_type,
            attribute.attnotnull AS required,
            pg_relation_size(relation.oid) > 0 AS used
       FROM pg_catalog.pg_class AS relation
       JOIN pg_catalog.pg_namespace AS namespace
         ON namespace.oid = relation.relnamespace
       JOIN pg_catalog.pg_attribute AS attribute
         ON attribute.attrelid = relation.oid
      WHERE namespace.nspname = 'north_star_module'
        AND relation.relkind = 'r'
        AND relation.relname = ANY($1::text[])
        AND attribute.attnum > 0 AND NOT attribute.attisdropped`, [tables]);
    const physical = new Map();
    const required = new Map();
    const used = new Set();
    for (const row of rows) {
        const columns = physical.get(row.table_name) ?? new Map();
        columns.set(row.column_name, row.postgresql_type);
        physical.set(row.table_name, columns);
        if (row.required)
            required.set(row.table_name, (required.get(row.table_name) ?? new Set()).add(row.column_name));
        if (row.used)
            used.add(row.table_name);
    }
    const definition = normalized;
    const lineIds = lineTableIdsOf(change).filter((id) => physical.has(physicalNameFor('table', id)));
    const liveIds = new Set(storageEntities(live).map((e) => e.entityId));
    const expected = new Map(lineIds
        .map((id) => [id, expectedColumnsOf(storageTarget(candidate), id)])
        .filter(([, columns]) => columns.length > 0));
    const numbered = new Map();
    const input = {
        change,
        namespace,
        candidate: entities,
        live: catalogEntities(storageEntities(live)),
        declaredIds: new Set([
            ...(definition.entities ?? []).map((entity) => entity.entityId),
            ...(definition.fields ?? []).map((field) => field.fieldId),
        ]),
        physical,
        numbered,
        ...(lineIds.length > 0 && {
            lines: {
                headers: new Set((definition.relations ?? [])
                    .filter((relation) => relation.ownership === 'parentScopedChild' &&
                    liveIds.has(relation.sourceEntity.targetId))
                    .map((relation) => relation.targetEntity.targetId)),
                expected,
                required,
                used,
                earlier: await earlierNames(lineIds),
            },
        }),
    };
    for (;;) {
        const outcome = chooseLabelKeys(input);
        if (outcome.status !== 'compile')
            return outcome;
        const compiled = await compileUnder(outcome.change);
        if ('refusal' in compiled)
            return { status: 'notCompiled', refusal: compiled.refusal };
        const entity = catalogEntities(storageEntities(compiled)).find((e) => e.entityId === outcome.entityId);
        if (!entity)
            throw new Error(`the change compiled under ${outcome.entityId} has no such record type`);
        numbered.set(entity.entityId, entity);
        expected.set(entity.entityId, expectedColumnsOf(storageTarget(compiled), entity.entityId));
    }
}
