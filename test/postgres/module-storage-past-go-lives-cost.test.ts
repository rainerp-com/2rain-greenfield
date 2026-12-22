// postgres-suite: postgres-179 (estimate 200 s)
// STORAGE-ON-1 step 6: what past go-lives cost every storage check. Each past
// go-live's generation stays READY_TO_SWAP for good, and every check reads them
// all under the one storage lock. Here one company makes 100 real go-lives
// (prepared, approved, its storage run in the attempt, switched), and the
// other company's preparation and live check are timed at 0, 10 and 100. No row
// is copied. The numbers are in docs/execution/packets/STORAGE-ON-1.md.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import { clearRetiredStorageCache } from '../../packages/postgres-provider/src/module-storage-materializer.js';
import { ordinaryModuleV1 } from '../fixtures/g2/module-conformance/definitions.js';
import {
  decimalType,
  expire,
  goLive,
  goLiveThroughAttempt,
  liveV1,
  masterTarget,
  prepare,
  stage,
  withFields,
  withLineageHarness,
  type Staged,
} from '../helpers/module-storage-retire-harness.js';

const PAST_GO_LIVES = 100;
/** A decimal is a plain column: the table grows, the search key does not. */
const numbers = (count: number) =>
  withFields(
    ordinaryModuleV1(),
    Array.from({ length: count }, (_, index) => ({
      local: `past_${String(index)}`,
      label: `Past ${String(index)}`,
      type: decimalType,
    })),
  );

async function timed(body: () => Promise<unknown>): Promise<number> {
  const started = performance.now();
  await body();
  return performance.now() - started;
}
const median = (values: number[]) =>
  values.toSorted((left, right) => left - right)[values.length >> 1]!;

test('one hundred past go-lives add little to every storage check', async () => {
  await withLineageHarness('past-go-lives-cost', async (harness) => {
    const other = harness.otherCompany!;
    let live: Staged = await liveV1(harness);
    const otherLive = await liveV1(other);
    let candidate = 0;
    const measure = async (past: number, state = '') => {
      const prepares: number[] = [];
      for (let run = 0; run < 5; run += 1) {
        candidate += 1;
        const staged = await stage(
          other,
          withFields(ordinaryModuleV1(), [
            {
              local: `candidate_${String(candidate)}`,
              label: `Candidate ${String(candidate)}`,
              type: decimalType,
            },
          ]),
          otherLive.compiled,
        );
        let generation = '';
        prepares.push(
          await timed(async () => {
            generation = await prepare(other, staged);
          }),
        );
        await expire(other, generation);
      }
      const checks: number[] = [];
      for (let run = 0; run < 5; run += 1)
        checks.push(
          await timed(() =>
            harness.materializer.verifyLiveCatalog(other.context),
          ),
        );
      const result = {
        check: median(checks),
        past,
        prepare: median(prepares),
      };
      console.log(
        `STORAGE-ON-1 past go-lives: ${String(past)} past${state}, prepare ${result.prepare.toFixed(0)} ms (storage lock held), live check ${result.check.toFixed(0)} ms`,
      );
      return result;
    };
    const none = await measure(0);
    let ten = none;
    let hundred = none;
    let rolledBack = none;
    for (let past = 1; past <= PAST_GO_LIVES; past += 1) {
      const parent = live;
      const next = await stage(harness, numbers(past), parent.compiled);
      const { generationId } = await goLiveThroughAttempt(harness, next);
      // The outcome the activation service records at the switch: a past go-live is
      // then no live root, as in a deployment.
      const client = await harness.admin.connect();
      try {
        await client.query('BEGIN');
        await client.query("SET LOCAL session_replication_role = 'replica'");
        await client.query(
          `INSERT INTO platform.release_activation_attempt_outcomes (
           tenant_id, environment_id, activation_attempt_id, outcome_id,
           outcome_version, outcome_code, pointer_outcome, verification_outcome,
           workflow_disposition, workflow_status, terminal, outcome_digest)
         SELECT approval.tenant_id, approval.environment_id,
                approval.activation_attempt_id, gen_random_uuid(),
                'northstar.release-activation-outcome/v1', 'SWAPPED',
                'SWAPPED', 'NOT_RUN', 'CONSUMED', 'RUNNING', false,
                sha256('switched')
           FROM platform.release_approvals AS approval
           JOIN north_star_internal.module_storage_generations AS generation
             ON generation.preparation_id = approval.preparation_id
          WHERE generation.generation_id = $1`,
          [generationId],
        );
        await client.query('COMMIT');
      } finally {
        client.release();
      }
      live = next;
      if (past === 10) ten = await measure(10);
      if (past === PAST_GO_LIVES) hundred = await measure(PAST_GO_LIVES);
      // ROLLBACK-DRIFT-1: the same with the latest of them rolled back; its
      // plan, and no other, is then read by every check.
      if (past === 1 || past === 10 || past === PAST_GO_LIVES) {
        await goLive(harness, parent);
        rolledBack = await measure(past, ', the latest rolled back');
        live = parent;
      }
    }
    const generations = await harness.admin.query(
      `SELECT 1 FROM north_star_internal.module_storage_generations
        WHERE state = 'READY_TO_SWAP'`,
    );
    assert.equal(generations.rowCount, PAST_GO_LIVES);
    assert.equal(hundred.past, PAST_GO_LIVES);
    // A typical-run guard, not a benchmark.
    assert.ok(
      hundred.prepare < none.prepare + 3_000 &&
        hundred.check < none.check + 3_000,
      JSON.stringify({ hundred, none, ten }),
    );
    assert.ok(
      rolledBack.prepare < none.prepare + 3_000 &&
        rolledBack.check < none.check + 3_000,
      JSON.stringify({ none, rolledBack }),
    );
    // Something nobody explains: only then is every past plan read.
    const { physicalTableName } = masterTarget(live);
    await harness.admin.query(
      `ALTER TABLE north_star_module."${physicalTableName}" ADD COLUMN stray integer`,
    );
    clearRetiredStorageCache();
    for (const state of ['cold', 'warm']) {
      const spent = await timed(() =>
        assert.rejects(
          harness.materializer.verifyLiveCatalog(other.context),
          /surplus managed column .*stray/u,
        ),
      );
      console.log(
        `ROLLBACK-DRIFT-1 refused check, ${String(PAST_GO_LIVES)} past, ${state}: ${spent.toFixed(0)} ms`,
      );
    }
  });
});
