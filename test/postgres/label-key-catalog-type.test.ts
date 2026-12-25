// postgres-suite: postgres-114 (estimate 25 s)
// FIELD-ID-CHOICE-1 (review F1). The label-key rule compares the compiled
// plan's column types with PostgreSQL's catalog (`format_type`). The plan
// spells a text column varchar(240); the catalog spells it character
// varying(240). The rule normalises with the materializer's own
// `catalogType`, never a second table. This holds every type the compiler
// gives a column (each field type of the compiler's own table, with its
// bounds, every date-time component, and every column of a compiled fixture)
// against what PostgreSQL's format_type returns for it, through the very
// function the rule uses, so no type can differ by spelling again.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DATE_TIME_COMPONENT_POSTGRESQL_TYPES,
  POSTGRESQL_FIELD_TYPE_TABLE,
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';
import { catalogEntities } from '../../packages/postgres-provider/src/label-key-choice.js';
import {
  liveV1,
  projectionPayload,
  withHarness,
} from '../helpers/module-storage-retire-harness.js';

type StorageEntity = StorageTargetPayloadV1['entities'][number];

/** Each row of the compiler's own field type table, with real bounds. */
function fieldTableTypes(): string[] {
  const types = new Set<string>();
  for (const row of POSTGRESQL_FIELD_TYPE_TABLE) {
    const template: string = row.postgresqlType;
    if (template.includes('precision,scale'))
      for (const bounds of ['18,2', '29,9', '38,0', '12,4'])
        types.add(template.replace('precision,scale', bounds));
    else if (template.includes('maximumLength'))
      for (const length of ['1', '16', '20', '32', '36', '64', '240', '4000'])
        types.add(template.replace('maximumLength', length));
    else types.add(template);
  }
  return [...types];
}

test('every compiled column type reads back from the catalog in the spelling the label-key rule compares', async () => {
  await withHarness('label-key-catalog-type', async (harness) => {
    const live = await liveV1(harness);
    const compiledColumns = projectionPayload<StorageTargetPayloadV1>(
      live.compiled,
      PROJECTION_FAMILY_IDS.storageTarget,
    ).entities.flatMap((entity) =>
      entity.columns.map((column) => column.postgresqlType),
    );
    const types = [
      ...new Set([
        ...fieldTableTypes(),
        ...DATE_TIME_COMPONENT_POSTGRESQL_TYPES,
        ...compiledColumns,
      ]),
    ].sort();
    assert.ok(
      types.some((type) => type.startsWith('varchar(')),
      'the spelling that once differed is in the table',
    );
    // One table, one column per compiled type, as the materializer creates
    // them; the catalog's spelling read back with format_type.
    const columns = types.map((type, index) => ({
      name: `c${index}`,
      type,
    }));
    await harness.admin.query(
      `CREATE TABLE public.label_key_catalog_type (${columns
        .map((column) => `"${column.name}" ${column.type}`)
        .join(', ')})`,
    );
    const { rows } = await harness.admin.query<{
      name: string;
      type: string;
    }>(
      `SELECT attribute.attname AS name,
              format_type(attribute.atttypid, attribute.atttypmod) AS type
         FROM pg_catalog.pg_attribute AS attribute
        WHERE attribute.attrelid = 'public.label_key_catalog_type'::regclass
          AND attribute.attnum > 0 AND NOT attribute.attisdropped`,
    );
    const catalog = new Map(rows.map((row) => [row.name, row.type]));
    // Through the rule's own normalisation (catalogEntities).
    const entity = {
      entityId: 'probe',
      physicalTableName: 'label_key_catalog_type',
      columns: columns.map((column) => ({
        canonicalFieldId: column.name,
        physicalName: column.name,
        postgresqlType: column.type,
      })),
    } as unknown as StorageEntity;
    const [normalised] = catalogEntities([entity]);
    const differing = normalised!.columns
      .filter(
        (column) => catalog.get(column.physicalName) !== column.postgresqlType,
      )
      .map(
        (column) =>
          `${column.postgresqlType} (catalog: ${catalog.get(column.physicalName)})`,
      );
    assert.deepEqual(
      differing,
      [],
      'a compiled type the rule would read as another type',
    );
    assert.equal(normalised!.columns.length, types.length);
  });
});
