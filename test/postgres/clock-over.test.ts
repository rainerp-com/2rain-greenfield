// postgres-suite: postgres-526 (estimate 240 s)
/**
 * LOOSE-ENDS-271 (PROOF-2, REPAIR S21) on PostgreSQL: no clock starts on a
 * record whose work is over, though its owner never chose stages for a clock:
 * not on a closed one, not on a cancelled one, not on a line of either. The
 * page says why. Clocking out is always possible, a repeated press keeps its
 * first answer, and work before the opening or in the middle clocks as ever.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import pg from 'pg';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { TASK_DONE } from '../helpers/clock-stages-fixture.js';
import {
  applied,
  JOB,
  JOB_ID,
  lineHostChain,
  patch,
  TASK,
  TASK_PARENT,
  withClocks,
} from '../helpers/line-host-fixture.js';
import {
  headers,
  outcome,
  timeWorld,
  type TimeWorld,
} from '../helpers/time-clock-world.js';
import { GET, GET_SCOPE, readApp } from '../helpers/time-totals-fixture.js';

const { escapeIdentifier } = pg;
const OVER = 'timeClock.recordOver';
const CALL = 'custom_call';

/** Jobs with tasks, both with a clock and neither with chosen stages. */
function release() {
  const base = readApp() as Record<string, unknown>;
  const chain = [
    ...lineHostChain(base),
    TASK_DONE,
    patch({
      kind: 'extendLifecycle',
      entity: JOB_ID,
      states: [
        { label: 'Cancelled', role: 'blocked' },
        // The last stage of the work itself: its owner gave it no mark.
        { label: 'Ready for pick-up' },
      ],
      transitions: [
        { label: 'Cancel', from: 'Open', to: 'Cancelled', cancels: true },
        { label: 'Bring back', from: 'Cancelled', to: 'Open' },
        { label: 'Make ready', from: 'Open', to: 'Ready for pick-up' },
      ],
    }),
    patch({
      kind: 'addRecordType',
      label: 'Call',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    }),
    // Called off, it is a new one again.
    patch({
      kind: 'declareLifecycle',
      entity: `${NS}:entity.${CALL}`,
      initial: 'New',
      // Dropped has no mark: only its action says that the call is off.
      states: [{ label: 'New' }, { label: 'Planned' }, { label: 'Dropped' }],
      transitions: [
        { label: 'Plan', from: 'New', to: 'Planned' },
        { label: 'Call off', from: 'Planned', to: 'New', cancels: true },
        { label: 'Drop', from: 'Planned', to: 'Dropped', cancels: true },
        { label: 'Take up again', from: 'Dropped', to: 'Planned' },
      ],
    }),
  ];
  const authored = applied(
    base,
    withClocks(base, chain, [`${NS}:entity.${CALL}`]),
  );
  authored.package = base.package;
  assert.doesNotMatch(JSON.stringify(authored), /"stages":\[\{"entityId"/u);
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled') as never,
    authored,
    customPermissionBindings(authored),
  );
}

let shared: Promise<{ w: TimeWorld; at: (minutes: number) => Promise<void> }>;
function world() {
  shared ??= (async () => {
    const w = await timeWorld('clock-over', release());
    await w.link(w.ana);
    await w.link(w.ben);
    let minute = 0;
    const at = async (minutes: number) => {
      minute += minutes;
      await w.clock(
        new Date(
          Date.parse('2031-05-06T06:00:00Z') + minute * 60_000,
        ).toISOString(),
      );
    };
    await at(0);
    return { w, at };
  })();
  return shared;
}

let number = 0;
async function task(w: TimeWorld, job: string) {
  const recordId = randomUUID();
  const made = await w.world.invoke(`${TASK}_create`, {
    recordId,
    legalEntityId: COMPANY,
    values: {
      [`${NS}:field.${TASK}_line_number`]: String((number += 1)),
      [`${NS}:field.${TASK}_description`]: 'Paint the frame',
    },
    relations: { [TASK_PARENT]: job },
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  return recordId;
}
const press = async (
  w: TimeWorld,
  local: string,
  recordId: string,
  action: string,
) => {
  const expectedRevision = await w.run('manager', async (view) => {
    const read = await w.world.runtime.queryGateway.invoke(view, {
      schemaVersion: 'northstar.semantic-query-request/v1',
      queryId: GET(local),
      arguments: { recordId, [GET_SCOPE(local)]: COMPANY },
    } as never);
    return read.records[0]!.revision;
  });
  assert.equal(
    await outcome(
      w.world.invoke(`${local}_action_${action}`, {
        recordId,
        expectedRevision,
      } as never),
    ),
    'succeeded',
  );
};
const entriesOn = async (w: TimeWorld, recordId: string) =>
  (await w.heads()).filter((head) => head.record_id === recordId).length;

test('no clock starts on a closed or a cancelled record, though nobody chose stages', async () => {
  const { w, at } = await world();
  const [closed, gone] = [
    await w.record(JOB, 'O-CLOSED'),
    await w.record(JOB, 'O-GONE'),
  ];
  await press(w, JOB, closed, 'close');
  await press(w, JOB, gone, 'cancel');
  assert.equal(
    await outcome(w.clockIn(w.ana, JOB, closed)),
    OVER,
    'a clock started on a closed job',
  );
  assert.equal(
    await outcome(w.clockIn(w.ana, JOB, gone)),
    OVER,
    'a clock started on a cancelled job',
  );
  assert.equal(await entriesOn(w, closed), 0, 'a refusal wrote time');
  // Brought back, it takes time again; so does one that only pauses.
  await press(w, JOB, gone, 'bring_back');
  assert.equal((await w.clockIn(w.ana, JOB, gone)).state, 'open');
  await at(1);
  await w.settle();
  await press(w, JOB, gone, 'pause');
  assert.equal((await w.clockIn(w.ana, JOB, gone)).state, 'open');
  await at(1);
  await w.settle();
});

test('nor on a line whose record is closed; a line’s own last stage carries no mark and takes time', async () => {
  const { w, at } = await world();
  const job = await w.record(JOB, 'O-LINES');
  const [open, done] = [await task(w, job), await task(w, job)];
  await press(w, TASK, done, 'skip_task');
  assert.equal((await w.clockIn(w.ben, TASK, done)).state, 'open');
  await at(5);
  await w.settle();
  assert.equal((await w.clockIn(w.ben, TASK, open)).state, 'open');
  await at(5);
  await w.settle();
  await press(w, JOB, job, 'close');
  assert.equal(
    await outcome(w.clockIn(w.ben, TASK, open)),
    OVER,
    'a clock started on a line of a closed job',
  );
});

test('a last stage without the mark of finished work takes time, and so does the first one', async () => {
  const { w, at } = await world();
  const job = await w.record(JOB, 'O-READY');
  await press(w, JOB, job, 'make_ready');
  const entry = await w.clockIn(w.ana, JOB, job);
  await at(30);
  const out = await w.clockOut(w.ana, JOB, job, String(entry.entryId), 1);
  assert.equal(out.seconds, 1800, 'the last test of a job is not recorded');
  // An action that cancels by going back to New closes no new call.
  const call = await w.record(CALL, 'O-NEW');
  assert.equal((await w.clockIn(w.ana, CALL, call)).state, 'open');
  await at(5);
  await w.settle();
});

test('the database knows the first stage: a cancelled one without a mark, that leads on, is refused', async () => {
  const { w } = await world();
  const call = await w.record(CALL, 'O-DROPPED');
  await press(w, CALL, call, 'plan');
  await press(w, CALL, call, 'drop');
  assert.equal(
    await outcome(w.clockIn(w.ana, CALL, call)),
    OVER,
    'a clock started on a cancelled call',
  );
  assert.equal(await entriesOn(w, call), 0);
});

test('a clock that runs is stopped on a closed record, and the first press keeps its answer', async () => {
  const { w, at } = await world();
  const job = await w.record(JOB, 'O-RUNS');
  const key = randomUUID();
  const entry = await w.clockIn(w.ana, JOB, job, key);
  // A clock its person forgot does not hold the closing back (HAS-NOW-1).
  await at(25 * 60);
  await press(w, JOB, job, 'close');
  const again = await w.clockIn(w.ana, JOB, job, key);
  assert.equal(again.entryId, entry.entryId, 'a repeated press was refused');
  const out = await w.clockOut(w.ana, JOB, job, String(entry.entryId), 1);
  assert.deepEqual([out.state, out.seconds], ['closed', 25 * 3600]);
  assert.equal(await outcome(w.clockIn(w.ana, JOB, job)), OVER);
  assert.equal(await entriesOn(w, job), 1);
});

test('closing and clocking in at one moment: the clock reads the stage the closing left', async () => {
  const { w } = await world();
  const job = await w.record(JOB, 'O-RACE');
  const line = await task(w, job);
  const { rows } = await w.admin.query<{ table: string; column: string }>(
    `SELECT e->>'physicalTableName' AS "table", d->>'physicalName' AS "column"
       FROM platform.active_release_pointers p
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.booking_projection(
        p.tenant_id, p.environment_id, p.release_id, 'storageTargetPayload')->'entities') e
      CROSS JOIN LATERAL jsonb_array_elements(coalesce(e->'columns','[]')||coalesce(e->'derivedStateFields','[]')) d
      WHERE (p.tenant_id, p.environment_id) = ($1, $2) AND e->>'entityId' = $3
        AND coalesce(d->>'canonicalFieldId', d->>'fieldId') = $4`,
    [
      w.tenant,
      w.environment,
      JOB_ID,
      `${NS}:derived_state_field.machine.${JOB}`,
    ],
  );
  const mover = await w.admin.connect();
  let clocking: Promise<string>;
  try {
    await mover.query('BEGIN');
    await mover.query(
      `UPDATE north_star_module.${escapeIdentifier(rows[0]!.table)} SET ${escapeIdentifier(rows[0]!.column)}=$1 WHERE record_id=$2`,
      [`${NS}:state.${JOB}_closed`, job],
    );
    clocking = outcome(w.clockIn(w.ana, TASK, line));
    for (let tries = 0; ; tries += 1) {
      const waiting = await w.admin.query(
        `SELECT 1 FROM pg_locks WHERE locktype IN ('transactionid','tuple') AND NOT granted`,
      );
      if (waiting.rowCount) break;
      assert.ok(tries < 400, 'the clock-in did not wait for the closing');
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    await mover.query('COMMIT');
  } finally {
    mover.release();
  }
  assert.equal(await clocking, OVER);
  assert.equal(await entriesOn(w, line), 0);
});

test('the page says why no clock starts, and the way on', async () => {
  const { w } = await world();
  const [closed, gone] = [
    await w.record(JOB, 'O-PAGE'),
    await w.record(JOB, 'O-BACK'),
  ];
  const line = await task(w, closed);
  const server = createSurfaceRuntimeServer(w.world.runtime.entry, {
    queryGateway: w.world.runtime.queryGateway,
    operationGateway: w.world.runtime.operationGateway,
    operationMediation: w.world.runtime.operationMediation,
    timeClock: w.world.runtime.timeClock,
  } as never);
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  try {
    const page = async (local: string, recordId: string) => {
      const at = new URL(
        `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/`,
      );
      at.searchParams.set('surface', `${NS}:surface.${local}_detail`);
      at.searchParams.set('record', recordId);
      at.searchParams.set(GET_SCOPE(local), COMPANY);
      return (await fetch(at, headers('manager'))).text();
    };
    assert.match(await page(JOB, closed), /Clock in as Ana Ruiz/u);
    await press(w, JOB, closed, 'close');
    await press(w, JOB, gone, 'cancel');
    for (const [html, says] of [
      [
        await page(JOB, closed),
        /data-clock-stop>This Job is Closed: the work on it is over, so no clock can start here\. No action leads on from Closed, so make a new Job for more work\. Clocking out is always possible\./u,
      ],
      [
        await page(JOB, gone),
        /data-clock-stop>This Job is Cancelled: the work on it is over, so no clock can start here\. Take the Job back to a stage where work goes on first\./u,
      ],
      [
        await page(TASK, line),
        /data-clock-stop>The Job of this [^<]* is Closed: the work on it is over/u,
      ],
    ] as const) {
      assert.doesNotMatch(html, /Clock in as/u, 'offers what is refused');
      assert.match(html, says);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
