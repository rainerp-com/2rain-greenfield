// postgres-suite: postgres-3 (estimate 4 s)
/**
 * HARDEN-F1: the ONE generic writer seam (validateMutationInput) refuses a
 * required text field STATED as blank or whitespace, on update as on create,
 * as MODULE_REQUIRED_FIELD_MISSING by field. An omitted field on update is
 * untouched. Expected-red control: test/evidence/HARDEN-F1.expected-red.json.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { CATALOG_IDS } from '../../packages/domain/src/catalog/index.js';
import { ModuleRuntimeInterpreterError } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import {
  CATALOG_TEST_SCOPE,
  invokeCatalogOperation,
  type RealCatalogRuntime,
  withRealCatalogRuntime,
} from '../fixtures/g2/catalog/runtime-harness.js';

const { baseUnit, description, name, sku } = CATALOG_IDS.fieldIds;

function refusedBy(code: string, subjectId: string) {
  return (error: unknown): true => {
    assert.ok(error instanceof ModuleRuntimeInterpreterError, String(error));
    assert.equal(error.code, code);
    assert.equal(error.subjectId, subjectId);
    return true;
  };
}

async function stored(
  runtime: RealCatalogRuntime,
  recordId: string,
): Promise<{
  revision: number;
  name: string;
  sku: string;
  description: string;
}> {
  const entity = runtime.storage.entities.find(
    (candidate) => candidate.entityId === CATALOG_IDS.entityIds.item,
  );
  assert.ok(entity);
  const column = (fieldId: string) =>
    `"${entity.columns.find((c) => c.canonicalFieldId === fieldId)!.physicalName}"`;
  const result = await runtime.adminPool.query<{
    revision: number;
    name: string;
    sku: string;
    description: string;
  }>(
    `SELECT "${entity.optimisticRevision.column}"::integer AS revision,
            ${column(name)} AS name, ${column(sku)} AS sku,
            ${column(description)} AS description
       FROM north_star_module."${entity.physicalTableName}"
      WHERE tenant_id = $1 AND environment_id = $2
        AND "${entity.recordIdentity.column}" = $3`,
    [
      CATALOG_TEST_SCOPE.a.tenantId,
      CATALOG_TEST_SCOPE.a.environmentId,
      recordId,
    ],
  );
  assert.equal(result.rowCount, 1);
  return result.rows[0]!;
}

test('HARDEN-F1: an update stating a required text field as blank is refused by name; an omitted one is unchanged', async () => {
  await withRealCatalogRuntime('harden-f1-required-update', async (runtime) => {
    const recordId = randomUUID();
    await invokeCatalogOperation(runtime, runtime.views.a, 'item_create', {
      recordId,
      values: {
        [baseUnit]: 'EA',
        [description]: 'before',
        [name]: 'Hex bolt',
        [sku]: 'SKU-H1',
      },
    });
    const before = await stored(runtime, recordId);
    assert.deepEqual(before, {
      revision: 1,
      name: 'Hex bolt',
      sku: 'SKU-H1',
      description: 'before',
    });

    for (const [field, blank] of [
      [name, ''],
      [name, '   '],
      [name, '\n\t'],
      [sku, ''],
    ] as const) {
      await assert.rejects(
        invokeCatalogOperation(runtime, runtime.views.a, 'item_update', {
          expectedRevision: 1,
          patch: { [description]: 'changed with a blank', [field]: blank },
          recordId,
        }),
        refusedBy('MODULE_REQUIRED_FIELD_MISSING', field),
        `a required field stated as blank was accepted on update (${field} ${JSON.stringify(blank)})`,
      );
      // Nothing of the refused update is written, the old value is not
      // silently kept beside an accepted change.
      assert.deepEqual(await stored(runtime, recordId), before);
    }

    // A clear (null) of a required field stays refused under its own code.
    await assert.rejects(
      invokeCatalogOperation(runtime, runtime.views.a, 'item_update', {
        expectedRevision: 1,
        patch: { [name]: null },
        recordId,
      }),
      refusedBy('MODULE_REQUIRED_FIELD_CLEAR_FORBIDDEN', name),
    );

    // An OMITTED required field on update is left unchanged.
    const updated = await invokeCatalogOperation(
      runtime,
      runtime.views.a,
      'item_update',
      { expectedRevision: 1, patch: { [description]: 'after' }, recordId },
    );
    assert.equal(updated.outcome, 'succeeded');
    assert.deepEqual(await stored(runtime, recordId), {
      revision: 2,
      name: 'Hex bolt',
      sku: 'SKU-H1',
      description: 'after',
    });

    // An optional text field may still be stated as blank on update.
    await invokeCatalogOperation(runtime, runtime.views.a, 'item_update', {
      expectedRevision: 2,
      patch: { [description]: '' },
      recordId,
    });
    assert.equal((await stored(runtime, recordId)).description, '');

    // The same seam refuses a blank required text field on create.
    await assert.rejects(
      invokeCatalogOperation(runtime, runtime.views.a, 'item_create', {
        recordId: randomUUID(),
        values: {
          [baseUnit]: 'EA',
          [description]: 'x',
          [name]: '  ',
          [sku]: 'SKU-H2',
        },
      }),
      refusedBy('MODULE_REQUIRED_FIELD_MISSING', name),
    );
  });
});
