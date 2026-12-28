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
  physicalNameFor,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import {
  chooseLabelKeys,
  labelKeyTables,
  lineTableIdsOf,
  type CustomizationPatch,
  type ExpectedColumn,
  type LabelKeyOutcome,
} from '@north-star/customization';

import {
  catalogType,
  expectedColumnsOf,
} from './module-storage-materializer.js';
import { projectionBinding } from './serving-gateways.js';

interface CompiledRelease {
  readonly compiled: Parameters<typeof projectionBinding>[0];
}

const storageTarget = (release: CompiledRelease): StorageTargetPayloadV1 =>
  projectionBinding(release.compiled, PROJECTION_FAMILY_IDS.storageTarget)
    .payload as unknown as StorageTargetPayloadV1;
const storageEntities = (release: CompiledRelease) =>
  storageTarget(release).entities;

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
 * `earlierNames` gives the names record types had in this company's own
 * releases that were live (ROLLBACK-DRIFT-2); it is asked only for lines whose
 * table exists.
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
  earlierNames: (
    entityIds: readonly string[],
  ) => Promise<ReadonlyMap<string, readonly string[]>> = async () => new Map(),
): Promise<LabelKeyChoice<Refusal>> {
  const namespace = normalized.package.namespace;
  const entities = catalogEntities(storageEntities(candidate));
  const tables = labelKeyTables(change, namespace, entities);
  if (tables.length === 0) return { status: 'unchanged' };
  const { rows } = await pool.query<{
    table_name: string;
    column_name: string;
    postgresql_type: string;
    required: boolean;
    used: boolean;
  }>(
    `SELECT relation.relname AS table_name,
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
        AND attribute.attnum > 0 AND NOT attribute.attisdropped`,
    [tables],
  );
  const physical = new Map<string, Map<string, string>>();
  const required = new Map<string, Set<string>>();
  const used = new Set<string>();
  for (const row of rows) {
    const columns = physical.get(row.table_name) ?? new Map<string, string>();
    columns.set(row.column_name, row.postgresql_type);
    physical.set(row.table_name, columns);
    if (row.required)
      required.set(
        row.table_name,
        (required.get(row.table_name) ?? new Set()).add(row.column_name),
      );
    if (row.used) used.add(row.table_name);
  }
  const definition = normalized as unknown as {
    readonly entities?: readonly { readonly entityId: string }[];
    readonly fields?: readonly { readonly fieldId: string }[];
    readonly relations?: readonly {
      readonly ownership: string;
      readonly sourceEntity: { readonly targetId: string };
      readonly targetEntity: { readonly targetId: string };
    }[];
  };
  const lineIds = lineTableIdsOf(change).filter((id) =>
    physical.has(physicalNameFor('table', id)),
  );
  const liveIds = new Set(storageEntities(live).map((e) => e.entityId));
  const expected = new Map<string, readonly ExpectedColumn[]>(
    lineIds
      .map(
        (id) => [id, expectedColumnsOf(storageTarget(candidate), id)] as const,
      )
      .filter(([, columns]) => columns.length > 0),
  );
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
    ...(lineIds.length > 0 && {
      lines: {
        headers: new Set(
          (definition.relations ?? [])
            .filter(
              (relation) =>
                relation.ownership === 'parentScopedChild' &&
                liveIds.has(relation.sourceEntity.targetId as never),
            )
            .map((relation) => relation.targetEntity.targetId),
        ),
        expected,
        required,
        used,
        earlier: await earlierNames(lineIds),
      },
    }),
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
    expected.set(
      entity.entityId,
      expectedColumnsOf(storageTarget(compiled), entity.entityId),
    );
  }
}
