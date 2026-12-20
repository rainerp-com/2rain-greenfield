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

export async function chooseLabelKeysFromCatalog(
  pool: pg.Pool,
  change: CustomizationPatch,
  normalized: { readonly package: { readonly namespace: string } },
  candidate: CompiledRelease,
  live: CompiledRelease,
): Promise<LabelKeyOutcome> {
  const namespace = normalized.package.namespace;
  const entities = storageEntities(candidate);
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
  return chooseLabelKeys({
    change,
    namespace,
    candidate: entities,
    live: storageEntities(live),
    declaredIds: new Set([
      ...(definition.entities ?? []).map((entity) => entity.entityId),
      ...(definition.fields ?? []).map((field) => field.fieldId),
    ]),
    physical,
  });
}
