/**
 * FIELD-ID-CHOICE-1: the catalog read behind the one authoring rule
 * (`chooseLabelKeys`). It reads only PostgreSQL's own catalog for the managed
 * schema: which physical tables exist and each column's type. Physical names
 * are digests of canonical IDs, so nothing of another company is named or
 * shown; a taken identity only ever turns into a numbered key.
 */
import type pg from 'pg';

import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import {
  chooseLabelKeys,
  labelKeyTables,
  type CustomizationPatch,
  type LabelKeyOutcome,
} from '@north-star/customization';

import { catalogType } from './module-storage-materializer.js';
import { projectionBinding } from './serving-gateways.js';

interface CompiledRelease {
  readonly compiled: Parameters<typeof projectionBinding>[0];
}

function storageEntities(
  release: CompiledRelease,
): StorageTargetPayloadV1['entities'] {
  return (
    projectionBinding(release.compiled, PROJECTION_FAMILY_IDS.storageTarget)
      .payload as unknown as StorageTargetPayloadV1
  ).entities;
}

/** Review F1: the compiled plan's column types in the catalog's spelling,
 *  through the materializer's own normaliser (never a second table). */
export function catalogEntities(
  entities: StorageTargetPayloadV1['entities'],
): StorageTargetPayloadV1['entities'] {
  return entities.map((entity) => ({
    ...entity,
    columns: entity.columns.map((column) => ({
      ...column,
      postgresqlType: catalogType(column.postgresqlType),
    })),
  }));
}

export type LabelKeyChoice<Refusal> =
  | LabelKeyOutcome
  | { readonly status: 'notCompiled'; readonly refusal: Refusal };

/**
 * The rule over the managed schema's catalog. `compileUnder` compiles the
 * change with a record type under a numbered key whose table exists, so that
 * table is compared with what that number compiles to (review F2); it is
 * called only when such a table exists, at most once per number tried.
 */
export async function chooseLabelKeysFromCatalog<Refusal>(
  pool: pg.Pool,
  change: CustomizationPatch,
  normalized: { readonly package: { readonly namespace: string } },
  candidate: CompiledRelease,
  live: CompiledRelease,
  compileUnder: (
    keyed: CustomizationPatch,
  ) => Promise<CompiledRelease | { readonly refusal: Refusal }>,
): Promise<LabelKeyChoice<Refusal>> {
  const namespace = normalized.package.namespace;
  const entities = catalogEntities(storageEntities(candidate));
  const tables = labelKeyTables(change, namespace, entities);
  if (tables.length === 0) return { status: 'unchanged' };
  const { rows } = await pool.query<{
    table_name: string;
    column_name: string;
    postgresql_type: string;
  }>(
    `SELECT relation.relname AS table_name,
            attribute.attname AS column_name,
            format_type(attribute.atttypid, attribute.atttypmod) AS postgresql_type
       FROM pg_catalog.pg_class AS relation
       JOIN pg_catalog.pg_namespace AS namespace
         ON namespace.oid = relation.relnamespace
       JOIN pg_catalog.pg_attribute AS attribute
         ON attribute.attrelid = relation.oid
      WHERE namespace.nspname = 'north_star_module'
        AND relation.relkind = 'r'
        AND relation.relname = ANY($1::text[])
        AND attribute.attnum > 0 AND NOT attribute.attisdropped`,
    [tables],
  );
  const physical = new Map<string, Map<string, string>>();
  for (const row of rows) {
    const columns = physical.get(row.table_name) ?? new Map<string, string>();
    columns.set(row.column_name, row.postgresql_type);
    physical.set(row.table_name, columns);
  }
  const definition = normalized as unknown as {
    readonly entities?: readonly { readonly entityId: string }[];
    readonly fields?: readonly { readonly fieldId: string }[];
  };
  const numbered = new Map<
    string,
    StorageTargetPayloadV1['entities'][number]
  >();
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
  };
  for (;;) {
    const outcome = chooseLabelKeys(input);
    if (outcome.status !== 'compile') return outcome;
    const compiled = await compileUnder(outcome.change);
    if ('refusal' in compiled)
      return { status: 'notCompiled', refusal: compiled.refusal };
    const entity = catalogEntities(storageEntities(compiled)).find(
      (e) => e.entityId === outcome.entityId,
    );
    if (!entity)
      throw new Error(
        `the change compiled under ${outcome.entityId} has no such record type`,
      );
    numbered.set(entity.entityId, entity);
  }
}
