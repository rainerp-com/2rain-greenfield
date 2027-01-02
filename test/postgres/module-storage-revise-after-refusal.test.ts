// postgres-suite: postgres-663 (estimate 130 s)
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
  FIXTURE_LANGUAGE_VERSION,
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
  prepareForAttempt,
  projectionPayload,
  recordSwitched,
  refusal,
  roleOptionId,
  stage,
  textType,
  withFields,
  withHarness,
  withRoleOptions,
} from '../helpers/module-storage-retire-harness.js';
import { createRoleThroughGateway } from '../helpers/module-storage-gateway-write.js';
import { clearRetiredStorageCache } from '../../packages/postgres-provider/src/module-storage-materializer.js';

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
    (candidate) =>
      candidate.canonicalFieldId === FIXTURE_IDS.fieldIds.childRole,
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
  const parameters: unknown[] = [
    harness.context.tenantId,
    harness.context.environmentId,
    randomUUID(),
  ];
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
      [harness.context.tenantId, harness.context.environmentId],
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
      'the live check keeps every option, live or abandoned, as the union',
    );

    // Review F3: the check now admits On hold, so the application is the
    // guard. A person who writes On hold through the gateway (form, API,
    // import, workflow and AI writes all run through it) is refused by the
    // interpreter itself; Paused and the live options save.
    assert.equal(
      (await createRoleThroughGateway(harness, roleOptionId('Paused'))).readBack
        ?.revision,
      1,
    );
    await assert.rejects(
      createRoleThroughGateway(harness, roleOptionId('On hold')),
      (error: Error & { code?: string }) => {
        assert.equal(
          error.code,
          'MODULE_ENUM_VALUE_INVALID',
          'an abandoned option written through the gateway was not refused by the application',
        );
        return true;
      },
      'an abandoned option written through the gateway was stored',
    );

    // The check is exact: an option no plan names, hand-added to the union,
    // is refused.
    const role = roleTarget(paused);
    const check = role.checkConstraints!.find(
      (candidate) =>
        candidate.canonicalFieldId === FIXTURE_IDS.fieldIds.childRole,
    )!;
    const column = role.columns.find(
      (candidate) =>
        candidate.canonicalFieldId === FIXTURE_IDS.fieldIds.childRole,
    )!.physicalName;
    const replaceCheck = async (options: readonly string[]) => {
      await harness.admin.query(
        `ALTER TABLE north_star_module."${role.physicalTableName}"
           DROP CONSTRAINT "${check.physicalName}",
           ADD CONSTRAINT "${check.physicalName}"
           CHECK ("${column}" = ANY (ARRAY[${options
             .toSorted()
             .map((option) => `'${option}'::text`)
             .join(', ')}])) NOT VALID`,
      );
    };
    const union = await roleCheckOptions(harness, paused);
    await replaceCheck([...union, roleOptionId('Forged')]);
    assert.match(
      await refusal(harness.materializer.verifyLiveCatalog(harness.context)),
      /^CATALOG_DRIFT: .*altered managed constraint/u,
      'an option no live or refused plan names is drift',
    );
    await replaceCheck(union);
    assert.deepEqual(
      (await harness.materializer.verifyLiveCatalog(harness.context)).drift,
      [],
    );
  });
});

test('a record type refused, then proposed again with more, fewer and changed fields, goes live', async () => {
  await withHarness('revise-record-type', async (harness) => {
    const empty = await stage(harness, emptyModuleDefinition(), null);
    await goLive(harness, empty);

    // The first design has a required Code, an optional Memo and a required
    // Label.
    const first = await stage(
      harness,
      withFields(ordinaryModuleV1(), [
        { local: 'code', label: 'Code', type: textType(20), required: true },
        { local: 'memo', label: 'Memo', type: textType(80) },
        { local: 'label', label: 'Label', type: textType(40), required: true },
      ]),
      empty.compiled,
    );
    await expire(harness, await prepare(harness, first));

    // The approver asks for a phone number and a required region, no Code,
    // Memo required and Label optional (review F7: requiredness changes on
    // kept fields); the author sends it again.
    const revised = await stage(
      harness,
      withFields(ordinaryModuleV1(), [
        { local: 'memo', label: 'Memo', type: textType(80), required: true },
        { local: 'label', label: 'Label', type: textType(40) },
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
    const required = async (local: string) =>
      (
        await harness.admin.query<{ required: boolean }>(
          `SELECT attnotnull AS required FROM pg_attribute
            WHERE attrelid = $1::regclass AND attname = $2`,
          [`north_star_module."${table}"`, columnOf(revised, local)],
        )
      ).rows[0]?.required;
    assert.equal(
      await required('memo'),
      true,
      'a kept field made required stayed optional',
    );
    assert.equal(
      await required('label'),
      false,
      'a kept field made optional stayed required',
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

test('a refused record type whose table holds a row is not converged, and the refusal says why', async () => {
  await withHarness('revise-record-type-not-empty', async (harness) => {
    const empty = await stage(harness, emptyModuleDefinition(), null);
    await goLive(harness, empty);
    const first = await stage(harness, ordinaryModuleV1(), empty.compiled);
    await expire(harness, await prepare(harness, first));
    // A row that no live release wrote (nothing can, by design; this stands
    // for any table that is not provably empty).
    const table = masterTarget(first).physicalTableName;
    await harness.admin.query(
      `ALTER TABLE north_star_module."${table}" DISABLE ROW LEVEL SECURITY`,
    );
    await harness.admin.query(
      `INSERT INTO north_star_module."${table}"
         (tenant_id, environment_id, "${masterTarget(first).recordIdentity.column}",
          ${masterTarget(first)
            .columns.filter((column) => !column.nullable)
            .map((column) => `"${column.physicalName}"`)
            .join(', ')})
       VALUES ($1, $2, $3, ${masterTarget(first)
         .columns.filter((column) => !column.nullable)
         .map(() => `'x'`)
         .join(', ')})`,
      [tenantA, environmentA, randomUUID()],
    );
    await harness.admin.query(
      `ALTER TABLE north_star_module."${table}" ENABLE ROW LEVEL SECURITY`,
    );
    const revised = await stage(
      harness,
      withFields(ordinaryModuleV1(), [
        { local: 'phone', label: 'Phone', type: textType(30) },
      ]),
      empty.compiled,
    );
    assert.match(
      await refusal(prepare(harness, revised)),
      /^INERT_STORAGE_CONFLICT: .*the stored table is not empty.*another label/u,
      'a table that is not provably empty is never converged',
    );
    assert.equal(
      await columnType(harness, table, columnOf(revised, 'phone')),
      undefined,
    );
  });
});

/** The words for a field a release that was live left: another label. */
const wasLiveBefore =
  /^INERT_STORAGE_CONFLICT: a design that was live before and is no longer .*another label/u;

/**
 * A choice field Gate with three choices goes live and v1 comes back; people
 * may have written with it. A refused change's choices are kept when the field
 * is proposed again with fewer; those of a release that was live are not: a
 * record may hold the third one. (Restated by ROLLBACK-DRIFT-1 and -2: what
 * such a release left stops nobody; only this difference is left to observe.)
 */
async function choiceFieldThatWasLive(harness: Harness) {
  const v1 = await liveV1(harness);
  const gate = (...labels: readonly string[]) =>
    withFields(ordinaryModuleV1(), [
      {
        local: 'gate',
        label: 'Gate',
        type: {
          kind: 'enumFieldType',
          options: labels.map((label, index) => ({
            kind: 'enumOption',
            label,
            optionId: `${FIXTURE_IDS.namespace}:option.gate_${label.toLowerCase()}`,
            orderKey: 10 * (index + 1),
            schemaVersion: FIXTURE_LANGUAGE_VERSION,
          })),
          schemaVersion: FIXTURE_LANGUAGE_VERSION,
        },
      },
    ]);
  const wide = await stage(harness, gate('Open', 'Shut', 'Ajar'), v1.compiled);
  const { generationId } = await goLiveThroughAttempt(harness, wide);
  await recordSwitched(harness, generationId);
  await goLive(harness, v1);
  const again = await stage(harness, gate('Open', 'Shut'), v1.compiled);
  const generationIs = (state: 'EXPIRED' | 'READY_TO_SWAP') =>
    harness.admin.query(
      `UPDATE north_star_internal.module_storage_generations
          SET state = $2 WHERE generation_id = $1`,
      [generationId, state],
    );
  await generationIs('EXPIRED');
  return {
    again: () => refusal(goLiveThroughAttempt(harness, again)),
    generationIs,
    wide,
  };
}

test('a release that was live once is never read as a refused change, even with a prepared generation', async () => {
  await withHarness('revise-was-live', async (harness) => {
    const { again } = await choiceFieldThatWasLive(harness);
    assert.match(
      await again(),
      wasLiveBefore,
      'a target the activation history shows was live is never inert',
    );
  });
});

// Review F1: "retired" also matches a design another company staged seconds
// ago whose preparation row is not written yet (its worker is still
// verifying). Converging over it would add this company's required Region to
// the shared table; the other company's later go-live would then be green and
// every one of its saves refused (23502). Only a plan every generation of
// which is EXPIRED is acted on.
test('a design another company staged and has not yet recorded is never converged over', async () => {
  await withHarness('revise-two-companies', async (harness) => {
    const other = harness.otherCompany!;
    const emptyA = await stage(harness, emptyModuleDefinition(), null);
    await goLive(harness, emptyA);
    const emptyB = await stage(other, emptyModuleDefinition(), null);
    await goLive(other, emptyB);
    const memo = { local: 'memo', label: 'Memo', type: textType(80) };

    // Company B stages the record type with Memo; its worker has not yet
    // written the preparation row.
    const designB = await stage(
      other,
      withFields(ordinaryModuleV1(), [memo]),
      emptyB.compiled,
    );
    const stagedB = await prepareForAttempt(other, designB);

    // Company A sends the same record type with a required Region.
    const designA = await stage(
      harness,
      withFields(ordinaryModuleV1(), [
        memo,
        {
          local: 'region',
          label: 'Region',
          type: textType(40),
          required: true,
        },
      ]),
      emptyA.compiled,
    );
    assert.match(
      await refusal(prepare(harness, designA)),
      /^INERT_STORAGE_CONFLICT: .*still being prepared for review/u,
      'a design another company staged and has not recorded was converged over',
    );
    const table = masterTarget(designA).physicalTableName;
    assert.equal(
      await columnType(harness, table, columnOf(designA, 'region')),
      undefined,
      'the refused convergence left a column behind',
    );

    // B's preparation row lands, B is approved and goes live, and B saves.
    await goLiveThroughAttempt(other, designB, stagedB);
    await insertAsApplication(other, masterTarget(designB));
  });
});

// Review F6: the release a swap replaced was the pointer. Its own activation
// may have left no history row (a pointer set by another path); the swap away
// from it still proves it was live, so it is never read as inert.
test('a release the history shows was swapped away from is never read as a refused change', async () => {
  await withHarness('revise-was-live-from', async (harness) => {
    const { again, generationIs, wide } = await choiceFieldThatWasLive(harness);
    // Only the swap away from it remains (rules and foreign-key triggers do
    // not fire in this session's replica role).
    const client = await harness.admin.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL session_replication_role = 'replica'");
      await client.query(
        `DELETE FROM platform.release_activation_history WHERE to_release_id = $1`,
        [wide.release],
      );
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    assert.match(
      await again(),
      wasLiveBefore,
      'a release a swap replaced is never inert',
    );
    // STORAGE-ON-1: nor when its generation went through its go-live, as every
    // past go-live's did.
    await generationIs('READY_TO_SWAP');
    assert.match(
      await again(),
      wasLiveBefore,
      'a past go-live is never read as one that failed',
    );
  });
});

// Review F5 (L2): a retired plan this code can no longer read (a renderer or
// payload bump, damaged bytes) refuses nothing but itself. Its own
// generation recorded what it applied; those exact objects are not surplus
// for other changes, and a change that names one of them is compared with it.
test('an unreadable refused plan refuses nothing but a change that names what it left', async () => {
  await withHarness('revise-unreadable', async (harness) => {
    const v1 = await liveV1(harness);
    const notes = await stage(
      harness,
      withFields(ordinaryModuleV1(), [
        { local: 'notes', label: 'Notes', type: textType(200) },
      ]),
      v1.compiled,
    );
    await expire(harness, await prepare(harness, notes));
    // Its release manifest is damaged, so its plan cannot be read.
    await harness.admin.query(
      `ALTER TABLE platform.release_artifact_blobs DISABLE RULE release_artifact_blobs_reject_update`,
    );
    await harness.admin.query(
      `UPDATE platform.release_artifact_blobs AS blob
          SET canonical_bytes = set_byte(blob.canonical_bytes,
                octet_length(blob.canonical_bytes) - 2,
                get_byte(blob.canonical_bytes, octet_length(blob.canonical_bytes) - 2) # 1)
         FROM platform.tenant_releases AS release
        WHERE release.release_id = $1 AND blob.content_hash = release.content_hash`,
      [notes.release],
    );
    await harness.admin.query(
      `ALTER TABLE platform.release_artifact_blobs ENABLE RULE release_artifact_blobs_reject_update`,
    );
    clearRetiredStorageCache();
    assert.equal(
      await refusal(harness.materializer.verifyLiveCatalog(harness.context)),
      'ACCEPTED',
      "an unreadable refused plan's own leftovers refused the live check",
    );
    // Another change goes live beside it.
    const phone = await stage(
      harness,
      withFields(ordinaryModuleV1(), [
        { local: 'phone', label: 'Phone', type: textType(30) },
      ]),
      v1.compiled,
    );
    await goLiveThroughAttempt(harness, phone);
    // A change that names its column with another type is refused.
    const notesAsAmount = await stage(
      harness,
      withFields(ordinaryModuleV1(), [
        { local: 'phone', label: 'Phone', type: textType(30) },
        { local: 'notes', label: 'Notes', type: decimalType },
      ]),
      phone.compiled,
    );
    assert.notEqual(
      await refusal(prepare(harness, notesAsAmount)),
      'ACCEPTED',
      'a change naming what an unreadable plan left was not compared with it',
    );
  });
});
