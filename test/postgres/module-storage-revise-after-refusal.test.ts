// postgres-suite: postgres-135 (estimate 150 s)
// STORAGE-RETIRE-2: an approver says No, the author changes the design and
// sends it again. Each ordinary form of that goes live over what the refused
// change left behind, and the check stays exact.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';
import {
  FIXTURE_IDS,
  ordinaryModuleV1,
} from '../fixtures/g2/module-conformance/definitions.js';
import {
  type Harness,
  type Staged,
  columnOf,
  columnType,
  decimalType,
  emptyModuleDefinition,
  expire,
  goLive,
  goLiveThroughAttempt,
  liveV1,
  masterTarget,
  prepare,
  projectionPayload,
  refusal,
  roleOptionId,
  stage,
  textType,
  withFields,
  withHarness,
  withRoleOptions,
} from '../helpers/module-storage-retire-harness.js';

const tenantA = 'a1000000-0000-4000-8000-0000000000e1';
const environmentA = 'a2000000-0000-4000-8000-0000000000e2';

function roleTarget(staged: Staged) {
  return projectionPayload<StorageTargetPayloadV1>(
    staged.compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  ).entities.find((entity) => entity.entityId === FIXTURE_IDS.entityIds.child)!;
}

async function roleCheckOptions(
  harness: Harness,
  staged: Staged,
): Promise<string[]> {
  const entity = roleTarget(staged);
  const check = entity.checkConstraints!.find(
    (candidate) => candidate.canonicalFieldId === FIXTURE_IDS.fieldIds.childRole,
  )!;
  const definition = await harness.admin.query<{ definition: string }>(
    `SELECT pg_get_constraintdef(constraint_record.oid) AS definition
       FROM pg_constraint AS constraint_record
       JOIN pg_class AS relation_record
         ON relation_record.oid = constraint_record.conrelid
      WHERE relation_record.relname = $1 AND constraint_record.conname = $2`,
    [entity.physicalTableName, check.physicalName],
  );
  return [
    ...definition.rows[0]!.definition.matchAll(/'((?:[^']|'')*)'::text/gu),
  ]
    .map((match) => match[1]!)
    .toSorted();
}

/** A row written the way the application's compiled create does: only the
 *  columns the live release names, through the module runtime login. */
async function insertAsApplication(
  harness: Harness,
  entity: StorageTargetPayloadV1['entities'][number],
  values: Readonly<Record<string, unknown>> = {},
): Promise<void> {
  const columns: string[] = [
    'tenant_id',
    'environment_id',
    entity.recordIdentity.column,
  ];
  const parameters: unknown[] = [tenantA, environmentA, randomUUID()];
  for (const column of entity.columns) {
    const supplied = values[column.canonicalFieldId];
    if (supplied === undefined && column.nullable) continue;
    columns.push(column.physicalName);
    parameters.push(
      supplied ??
        (column.postgresqlType.startsWith('numeric')
          ? '1.00'
          : column.postgresqlType === 'uuid'
            ? randomUUID()
            : 'x'),
    );
  }
  const client = await harness.moduleWriter.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true)`,
      [tenantA, environmentA],
    );
    await client.query(
      `INSERT INTO north_star_module."${entity.physicalTableName}"
         (${columns.map((name) => `"${name}"`).join(', ')})
       VALUES (${parameters.map((_, index) => `$${index + 1}`).join(', ')})`,
      parameters,
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

test('a choice option refused, then another option proposed instead, goes live', async () => {
  await withHarness('revise-choice-option', async (harness) => {
    const v1 = await liveV1(harness);

    // "Add option On hold" is staged and refused: the live check now also
    // admits On hold (the widening is inert, prepared before the decision).
    const onHold = await stage(
      harness,
      withRoleOptions(ordinaryModuleV1(), ['On hold']),
      v1.compiled,
    );
    await expire(harness, await prepare(harness, onHold));

    // The author calls it Paused instead and sends it again.
    const paused = await stage(
      harness,
      withRoleOptions(ordinaryModuleV1(), ['Paused']),
      v1.compiled,
    );
    await goLiveThroughAttempt(harness, paused);
    assert.deepEqual(
      (await harness.materializer.verifyLiveCatalog(harness.context)).drift,
      [],
    );
    // The database check is the union of what is live and what was
    // abandoned; nothing a live release allows was narrowed.
    assert.deepEqual(
      await roleCheckOptions(harness, paused),
      [
        FIXTURE_IDS.optionIds.buyer,
        roleOptionId('On hold'),
        FIXTURE_IDS.optionIds.owner,
        roleOptionId('Paused'),
      ].toSorted(),
    );
  });
});

test('a record type refused, then proposed again with more, fewer and changed fields, goes live', async () => {
  await withHarness('revise-record-type', async (harness) => {
    const empty = await stage(harness, emptyModuleDefinition(), null);
    await goLive(harness, empty);

    // The first design has a required Code and an optional Memo.
    const first = await stage(
      harness,
      withFields(ordinaryModuleV1(), [
        { local: 'code', label: 'Code', type: textType(20), required: true },
        { local: 'memo', label: 'Memo', type: textType(80) },
      ]),
      empty.compiled,
    );
    await expire(harness, await prepare(harness, first));

    // The approver asks for a phone number and a required region, and no
    // Code; the author sends it again.
    const revised = await stage(
      harness,
      withFields(ordinaryModuleV1(), [
        { local: 'memo', label: 'Memo', type: textType(80) },
        { local: 'phone', label: 'Phone', type: textType(30) },
        {
          local: 'region',
          label: 'Region',
          type: textType(40),
          required: true,
        },
      ]),
      empty.compiled,
    );
    await goLiveThroughAttempt(harness, revised);
    assert.deepEqual(
      (await harness.materializer.verifyLiveCatalog(harness.context)).drift,
      [],
    );
    const table = masterTarget(revised).physicalTableName;
    assert.equal(
      await columnType(harness, table, columnOf(revised, 'phone')),
      'character varying',
    );
    // The application writes a record with only the live release's columns:
    // the abandoned required Code does not block it.
    await insertAsApplication(harness, masterTarget(revised));
  });
});

test('the same label with another type is refused with a plain way out', async () => {
  await withHarness('revise-same-label', async (harness) => {
    const v1 = await liveV1(harness);
    const amount = await stage(
      harness,
      withFields(ordinaryModuleV1(), [
        { local: 'amount', label: 'Amount', type: decimalType },
      ]),
      v1.compiled,
    );
    await expire(harness, await prepare(harness, amount));
    const amountAsText = await stage(
      harness,
      withFields(ordinaryModuleV1(), [
        { local: 'amount', label: 'Amount', type: textType(30) },
      ]),
      v1.compiled,
    );
    assert.match(
      await refusal(prepare(harness, amountAsText)),
      /^INERT_STORAGE_CONFLICT: .*another label/u,
    );
  });
});
