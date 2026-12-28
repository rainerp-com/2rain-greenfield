// postgres-suite: postgres-190 (estimate 60 s)
// ROLLBACK-DRIFT-1 slice 2, on the materializer: every lock inside a go-live
// waits five seconds at most. A step that meets a table somebody holds lets go
// of the storage lock all companies share, pauses and is tried again; a table
// held for longer ends the attempt as RECONCILING ("try again later"), and the
// same approval finishes it once the table is free.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import test from 'node:test';

import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import {
  FIXTURE_IDS,
  FIXTURE_LANGUAGE_VERSION,
  ordinaryModuleV1,
} from '../fixtures/g2/module-conformance/definitions.js';
import {
  goLiveThroughAttempt,
  liveV1,
  masterTarget,
  prepareForAttempt,
  recordPreparation,
  stage,
  textType,
  withFields,
  withHarness,
  type Harness,
} from '../helpers/module-storage-retire-harness.js';

/** An optional choice field: its go-live adds a check to the live table. */
const gate = {
  local: 'gate',
  label: 'Gate',
  type: {
    kind: 'enumFieldType',
    options: ['Open', 'Shut'].map((label, index) => ({
      kind: 'enumOption',
      label,
      optionId: `${FIXTURE_IDS.namespace}:option.gate_${label.toLowerCase()}`,
      orderKey: 10 * (index + 1),
      schemaVersion: FIXTURE_LANGUAGE_VERSION,
    })),
    schemaVersion: FIXTURE_LANGUAGE_VERSION,
  },
};

/** A required text field whose go-live writes its default into records. */
function withDefault(): Record<string, unknown> {
  const definition = withFields(ordinaryModuleV1(), [
    { local: 'region', label: 'Region', type: textType(40), required: true },
  ]) as { fields: Array<Record<string, unknown>> };
  const schemaVersion = FIXTURE_LANGUAGE_VERSION;
  Object.assign(definition.fields.at(-1)!, {
    defaultSemantics: 'coalesceAtRead',
    defaultValue: { kind: 'textValue', schemaVersion, value: '' },
    storageEvolution: {
      kind: 'backfillEvolution',
      residualReadSemantics: 'coalesceAtRead',
      schemaVersion,
    },
  });
  return definition as unknown as Record<string, unknown>;
}

/** The change prepared and recorded, and somebody holding its table. */
async function preparedBesideAReader(
  harness: Harness,
  definition = withFields(ordinaryModuleV1(), [gate]),
  hold = (table: string) => `LOCK TABLE ${table} IN ACCESS SHARE MODE`,
) {
  const v1 = await liveV1(harness);
  const staged = await stage(harness, definition, v1.compiled);
  const ready = await prepareForAttempt(harness, staged);
  await recordPreparation(harness, staged, ready);
  const holder = await harness.admin.connect();
  await holder.query('BEGIN');
  const held = await holder.query(
    hold(`north_star_module."${masterTarget(v1).physicalTableName}"`),
  );
  return { held, holder, ready, staged };
}

/** What a go-live comes to within `limit`: its outcome's words. */
const within = (limit: number, goLive: Promise<unknown>): Promise<string> =>
  Promise.race([
    goLive.then(
      () => 'ACCEPTED',
      (error: unknown) => String((error as Error).message),
    ),
    pause(limit, 'STILL WAITING', { ref: false }),
  ]);

test('a go-live step that meets a busy table is tried again, holding nothing meanwhile', async () => {
  await withHarness('go-live-busy-table', async (harness) => {
    const { holder, ready, staged } = await preparedBesideAReader(harness);
    let freeWhileBusy = false;
    try {
      const goingLive = within(
        40_000,
        goLiveThroughAttempt(harness, staged, ready, { recorded: true }),
      );
      // Between two tries the go-live has no transaction, so no lock.
      const until = performance.now() + 9_000;
      let waited = false;
      while (performance.now() < until && !freeWhileBusy) {
        const waiting = await harness.admin.query(
          `SELECT 1 FROM pg_locks WHERE NOT granted AND locktype = 'relation'`,
        );
        if (waiting.rowCount !== 0) waited = true;
        else if (waited) {
          const held = await harness.admin.query(
            `SELECT 1 FROM pg_locks AS lock
               JOIN pg_stat_activity AS activity ON activity.pid = lock.pid
              WHERE lock.locktype = 'advisory' AND lock.mode = 'ExclusiveLock'
                AND activity.usename = 'north_star_module_materializer'
                AND activity.state <> 'idle'`,
          );
          freeWhileBusy = held.rowCount === 0;
        }
        await pause(50);
      }
      await holder.query('ROLLBACK');
      assert.equal(
        await goingLive,
        'ACCEPTED',
        'one busy moment ended an approved go-live',
      );
      assert.ok(
        freeWhileBusy,
        'a go-live kept the storage lock of all companies while it waited',
      );
    } finally {
      await holder.query('ROLLBACK');
      holder.release();
    }
  });
});

test('a table held for longer ends the attempt, and the same approval finishes it later', async () => {
  await withHarness('go-live-held-table', async (harness) => {
    const { holder, ready, staged } = await preparedBesideAReader(harness);
    try {
      assert.match(
        await within(
          45_000,
          goLiveThroughAttempt(harness, staged, ready, { recorded: true }),
        ),
        /RECONCILING/u,
        'a go-live waited without limit for a table under the storage lock',
      );
      await holder.query('ROLLBACK');
      const { rows } = await harness.admin.query<{ attempt: MintedUuid }>(
        `SELECT activation_attempt_id AS attempt FROM platform.release_approvals
          WHERE preparation_id = $1`,
        [ready.preparationId],
      );
      const finished = await harness.materializer.executeApprovedAttempt({
        activationAttemptId: rows[0]!.attempt,
        context: harness.context,
        coordinatorId: randomUUID(),
        generationId: ready.generationId,
      });
      assert.equal(finished.disposition, 'READY_TO_SWAP');
    } finally {
      await holder.query('ROLLBACK');
      holder.release();
    }
  });
});

test('writing a default into a record somebody is saving waits five seconds at most too', async () => {
  await withHarness('go-live-held-record', async (harness) => {
    const { held, holder, ready, staged } = await preparedBesideAReader(
      harness,
      withDefault(),
      (table) => `SELECT record_id FROM ${table} FOR UPDATE`,
    );
    try {
      assert.ok(held.rowCount, 'no record is held');
      assert.match(
        await within(
          45_000,
          goLiveThroughAttempt(harness, staged, ready, { recorded: true }),
        ),
        /RECONCILING/u,
        'a go-live waited without limit for a record under the storage lock',
      );
    } finally {
      await holder.query('ROLLBACK');
      holder.release();
    }
  });
});
