// postgres-suite: postgres-135 (estimate 30 s)
// BATCH-250C (STORAGE-RETIRE-2 review J1, J3, R1), on the materializer:
//  J1. converging a refused change's empty table waits for its table lock
//      only as long as the search-key rebuild's lock timeout; a busy table
//      ends the preparation (55P03, a worker WAIT) instead of holding the one
//      storage lock for every company without limit;
//  J3. a generation that is not a root and is past preparation (a failed
//      go-live, READY_TO_SWAP) still names its tables: no third design
//      converges over them, even when a settled refused plan names them too;
//  R1. a choice option an unrecorded design of another company admits is not
//      abandoned: a design without it is not accepted;
//  3.  a go-live that ran a tightening on a live table inside its attempt and
//      then failed is expired by the staff worker (staff-settle-failed-go-live)
//      but explains nothing: its leftovers stay unaccounted and it is named.
import assert from 'node:assert/strict';
import test from 'node:test';

import { ordinaryModuleV1 } from '../fixtures/g2/module-conformance/definitions.js';
import {
  columnOf,
  columnType,
  emptyModuleDefinition,
  expire,
  goLive,
  goLiveThroughAttempt,
  liveV1,
  masterTarget,
  prepare,
  prepareForAttempt,
  refusal,
  stage,
  textType,
  withFields,
  withHarness,
  withRoleOptions,
} from '../helpers/module-storage-retire-harness.js';

const memo = { local: 'memo', label: 'Memo', type: textType(80) };
const region = {
  local: 'region',
  label: 'Region',
  type: textType(40),
  required: true,
};

test('converging a refused table waits for its lock only as long as the lock timeout (J1)', async () => {
  await withHarness('in-flight-lock-timeout', async (harness) => {
    const empty = await stage(harness, emptyModuleDefinition(), null);
    await goLive(harness, empty);
    const plain = await stage(harness, ordinaryModuleV1(), empty.compiled);
    await expire(harness, await prepare(harness, plain));
    const table = masterTarget(plain).physicalTableName;

    // Someone holds a lock on the refused, empty table.
    const holder = await harness.admin.connect();
    try {
      await holder.query('BEGIN');
      await holder.query(
        `LOCK TABLE north_star_module."${table}" IN ACCESS SHARE MODE`,
      );
      const revised = await stage(
        harness,
        withFields(ordinaryModuleV1(), [memo]),
        empty.compiled,
      );
      const started = performance.now();
      const outcome = await Promise.race([
        prepare(harness, revised).then(
          () => 'ACCEPTED',
          (error: unknown) =>
            String((error as { code?: unknown }).code ?? error),
        ),
        new Promise<string>((resolve) =>
          setTimeout(() => resolve('STILL WAITING'), 30_000),
        ),
      ]);
      assert.equal(
        outcome,
        '55P03',
        'the convergence lock waited without limit under the storage lock',
      );
      assert.ok(performance.now() - started < 20_000);
    } finally {
      await holder.query('ROLLBACK');
      holder.release();
    }
  });
});

test('a failed go-live that is no root still names its tables; nothing converges over them (J3)', async () => {
  await withHarness('in-flight-failed-attempt', async (harness) => {
    const other = harness.otherCompany!;
    const emptyA = await stage(harness, emptyModuleDefinition(), null);
    await goLive(harness, emptyA);
    const emptyB = await stage(other, emptyModuleDefinition(), null);
    await goLive(other, emptyB);

    // A's first design of the record type is refused (settled).
    const refusedA = await stage(harness, ordinaryModuleV1(), emptyA.compiled);
    await expire(harness, await prepare(harness, refusedA));

    // B stages the record type with Memo and enters go-live, which fails
    // after its storage ran: the generation stays READY_TO_SWAP, no root.
    const designB = await stage(
      other,
      withFields(ordinaryModuleV1(), [memo]),
      emptyB.compiled,
    );
    const stagedB = await prepareForAttempt(other, designB);
    await harness.admin.query(
      `UPDATE north_star_internal.module_storage_generations
          SET state = 'READY_TO_SWAP' WHERE generation_id = $1`,
      [stagedB.generationId],
    );

    // A sends the record type again with Memo and a required Region.
    const designA = await stage(
      harness,
      withFields(ordinaryModuleV1(), [memo, region]),
      emptyA.compiled,
    );
    assert.match(
      await refusal(prepare(harness, designA)),
      /^INERT_STORAGE_CONFLICT: .*still being prepared for review/u,
      'a table a failed, non-root go-live names was converged over',
    );
    assert.equal(
      await columnType(
        harness,
        masterTarget(designA).physicalTableName,
        columnOf(designA, 'region'),
      ),
      undefined,
      'the refused convergence left a column behind',
    );
  });
});

test('a choice option an unrecorded design of another company admits is not abandoned (R1)', async () => {
  await withHarness('in-flight-choice-option', async (harness) => {
    const other = harness.otherCompany!;
    const v1A = await liveV1(harness);
    const v1B = await liveV1(other);

    // A's "add C" is refused (settled); B's "add C" is staged and not yet
    // recorded (unsettled).
    const refusedC = await stage(
      harness,
      withRoleOptions(ordinaryModuleV1(), ['Crated']),
      v1A.compiled,
    );
    await expire(harness, await prepare(harness, refusedC));
    const stagedC = await stage(
      other,
      withRoleOptions(ordinaryModuleV1(), ['Crated']),
      v1B.compiled,
    );
    await prepareForAttempt(other, stagedC);

    // A then proposes D without C.
    const optionD = await stage(
      harness,
      withRoleOptions(ordinaryModuleV1(), ['Docked']),
      v1A.compiled,
    );
    const outcome = await refusal(prepare(harness, optionD));
    assert.notEqual(
      outcome,
      'ACCEPTED',
      "an option another company's unrecorded design admits was treated as abandoned",
    );
    assert.match(outcome, /^ENUM_DOMAIN_NARROWING_REJECTED: /u);
  });
});

test('a failed go-live that tightened a live table inside its attempt is named, never accounted (item 3)', async () => {
  await withHarness('in-flight-tightened-attempt', async (harness) => {
    const v1 = await liveV1(harness);
    // A required field on the live record type: its attempt runs the
    // backfill and the not-null check on the live table, then the go-live
    // fails before its swap and the worker expires the generation.
    const definition = withFields(ordinaryModuleV1(), [region]) as {
      fields: Array<Record<string, unknown>>;
      languageVersion: unknown;
    };
    const added = definition.fields.at(-1)!;
    const schemaVersion = String(definition.languageVersion);
    added.defaultSemantics = 'coalesceAtRead';
    added.defaultValue = { kind: 'textValue', schemaVersion, value: '' };
    added.storageEvolution = {
      kind: 'backfillEvolution',
      residualReadSemantics: 'coalesceAtRead',
      schemaVersion,
    };
    const required = await stage(harness, definition, v1.compiled);
    const { generationId } = await goLiveThroughAttempt(
      harness,
      required,
      undefined,
      { failBeforeSwap: true },
    );
    const steps = await harness.admin.query<{ kind: string }>(
      `SELECT DISTINCT element.element_kind AS kind
         FROM north_star_internal.module_storage_element_applications AS step
         JOIN north_star_internal.module_storage_elements AS element USING (element_id)
        WHERE step.generation_id = $1 AND step.attempt_id IS NOT NULL
        ORDER BY 1`,
      [generationId],
    );
    assert.ok(
      steps.rows.some((step) => step.kind !== 'addColumn'),
      `the attempt ran no tightening: ${JSON.stringify(steps.rows)}`,
    );
    // The go-live's outcome is recorded: it failed, nothing was swapped. The
    // preparation is then no root (0215), and the worker expires it.
    await harness.admin.query(
      `INSERT INTO platform.release_activation_attempt_outcomes (
         tenant_id, environment_id, activation_attempt_id, outcome_id,
         outcome_version, outcome_code, pointer_outcome, verification_outcome,
         workflow_disposition, workflow_status, terminal, outcome_digest)
       SELECT approval.tenant_id, approval.environment_id,
              approval.activation_attempt_id, gen_random_uuid(),
              'northstar.release-activation-outcome/v1',
              'DEFINITIVE_BLOCKING_FAILURE', 'NOT_SWAPPED', 'NOT_RUN',
              'CONSUMED', 'FAILED', true, sha256('failed before its swap')
         FROM platform.release_approvals AS approval
         JOIN north_star_internal.module_storage_generations AS generation
           ON generation.preparation_id = approval.preparation_id
        WHERE generation.generation_id = $1`,
      [generationId],
    );
    await expire(harness, generationId);
    const verification = await harness.materializer
      .verifyLiveCatalog(harness.context)
      .then(
        (result) => result.drift.join('; '),
        (error: unknown) => String((error as Error).message),
      );
    assert.match(
      verification,
      /changed stored tables before it failed/u,
      'a go-live that tightened a live table and failed was accounted as refused storage',
    );
  });
});
