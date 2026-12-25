// postgres-suite: postgres-475 (estimate 240 s)
/**
 * CLOCK-FIX-1 on PostgreSQL: a clock starts only at the stages the owner
 * chose, for a record and for a line by its own stage and by its record's;
 * Clock out is possible wherever the record is. The writer decides, so the
 * page, an action's step and a direct call are refused alike.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import pg from 'pg';

import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { clockStagesRelease } from '../helpers/clock-stages-fixture.js';
import { JOB, TASK, TASK_PARENT } from '../helpers/line-host-fixture.js';
import {
  headers,
  outcome,
  timeWorld,
  type TimeWorld,
} from '../helpers/time-clock-world.js';
import { GET, GET_SCOPE } from '../helpers/time-totals-fixture.js';

const { escapeIdentifier } = pg;

let shared: Promise<{ w: TimeWorld; at: (minutes: number) => Promise<void> }>;
function world() {
  shared ??= (async () => {
    const w = await timeWorld('clock-stages', clockStagesRelease());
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
async function task(w: TimeWorld, job: string, name: string) {
  const recordId = randomUUID();
  const made = await w.world.invoke(`${TASK}_create`, {
    recordId,
    legalEntityId: COMPANY,
    values: {
      [`${NS}:field.${TASK}_line_number`]: String((number += 1)),
      [`${NS}:field.${TASK}_description`]: name,
    },
    relations: { [TASK_PARENT]: job },
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  return recordId;
}
const revisionOf = (w: TimeWorld, local: string, recordId: string) =>
  w.run('manager', async (view) => {
    const read = await w.world.runtime.queryGateway.invoke(view, {
      schemaVersion: 'northstar.semantic-query-request/v1',
      queryId: GET(local),
      arguments: { recordId, [GET_SCOPE(local)]: COMPANY },
    } as never);
    return read.records[0]!.revision;
  });
/** Makes a move of the record; 'succeeded', or why it was refused. */
const press = async (
  w: TimeWorld,
  local: string,
  recordId: string,
  action: string,
) => {
  const expectedRevision = await revisionOf(w, local, recordId);
  return outcome(
    w.world.invoke(`${local}_action_${action}`, {
      recordId,
      expectedRevision,
    } as never),
  );
};
const entriesOn = async (w: TimeWorld, recordId: string) =>
  (await w.heads()).filter((head) => head.record_id === recordId);
/** Where the active release keeps a record type's stage. */
async function stageColumn(w: TimeWorld, local: string) {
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
      `${NS}:entity.${local}`,
      `${NS}:derived_state_field.machine.${local}`,
    ],
  );
  assert.equal(rows.length, 1, `no stage column of ${local}`);
  return rows[0]!;
}
const NOT_HERE = 'timeClock.stageNotAllowed';

test('a clock starts on a record only at a chosen stage, and stops at every stage', async () => {
  const { w, at } = await world();
  const job = await w.record(JOB, 'S-ONE');
  await at(1);
  const entry = await w.clockIn(w.ana, JOB, job);
  assert.equal(entry.state, 'open');
  // The job waits for its clocks before it pauses, so it is out first.
  await at(120);
  const closed = await w.clockOut(w.ana, JOB, job, String(entry.entryId), 1);
  assert.equal(closed.seconds, 7200);
  assert.equal(await press(w, JOB, job, 'pause'), 'succeeded');
  assert.equal(
    await outcome(w.clockIn(w.ana, JOB, job)),
    NOT_HERE,
    'a clock started on a paused job',
  );
  assert.equal((await entriesOn(w, job)).length, 1, 'a refusal wrote time');
  assert.equal(await press(w, JOB, job, 'resume'), 'succeeded');
  const again = await w.clockIn(w.ana, JOB, job);
  assert.equal(again.state, 'open');
  await at(5);
  await w.settle();
  assert.equal(await press(w, JOB, job, 'close'), 'succeeded');
  assert.equal(
    await outcome(w.clockIn(w.ben, JOB, job)),
    NOT_HERE,
    'a clock started on a closed job',
  );
});

test('a clock that runs when the record moves on can be stopped there', async () => {
  const { w, at } = await world();
  const job = await w.record(JOB, 'S-RUNS');
  await at(1);
  const entry = await w.clockIn(w.ana, JOB, job);
  // A clock its person forgot does not hold the job back (HAS-NOW-1).
  await at(25 * 60);
  assert.equal(await press(w, JOB, job, 'close'), 'succeeded');
  assert.equal(await outcome(w.clockIn(w.ben, JOB, job)), NOT_HERE);
  const out = await w.clockOut(w.ana, JOB, job, String(entry.entryId), 1);
  assert.equal(out.state, 'closed', 'a clock was locked in on a closed job');
  assert.equal(out.seconds, 25 * 3600);
});

test('a line is asked for its own stage and for the stage of its record', async () => {
  const { w, at } = await world();
  const job = await w.record(JOB, 'S-LINES');
  const line = await task(w, job, 'Paint the frame');
  await at(1);
  await w.clockIn(w.ben, TASK, line);
  await at(30);
  await w.settle();
  // Its own stage: a task that is done takes no more time.
  const done = await task(w, job, 'Weld the frame');
  assert.equal(await press(w, TASK, done, 'skip_task'), 'succeeded');
  assert.equal(
    await outcome(w.clockIn(w.ben, TASK, done)),
    NOT_HERE,
    'a clock started on a finished line',
  );
  // Its record's stage: the line itself is still to do.
  assert.equal(await press(w, JOB, job, 'pause'), 'succeeded');
  assert.equal(
    await outcome(w.clockIn(w.ben, TASK, line)),
    NOT_HERE,
    'a clock started on a line of a paused job',
  );
  assert.equal(await press(w, JOB, job, 'resume'), 'succeeded');
  assert.equal((await w.clockIn(w.ben, TASK, line)).state, 'open');
  await at(1);
  await w.settle();
});

test('the same press twice gets its first answer after the record moved on, and starts no second clock', async () => {
  const { w, at } = await world();
  const job = await w.record(JOB, 'S-TWICE');
  await at(1);
  const key = randomUUID();
  const first = await w.clockIn(w.ana, JOB, job, key);
  await at(10);
  await w.settle();
  assert.equal(await press(w, JOB, job, 'close'), 'succeeded');
  const second = await w.clockIn(w.ana, JOB, job, key);
  assert.equal(second.entryId, first.entryId);
  assert.equal((await entriesOn(w, job)).length, 1);
  // A press that was refused may be made again once the stage allows it.
  const other = await w.record(JOB, 'S-RETRY');
  assert.equal(await press(w, JOB, other, 'pause'), 'succeeded');
  const retry = randomUUID();
  assert.equal(await outcome(w.clockIn(w.ana, JOB, other, retry)), NOT_HERE);
  assert.equal(await press(w, JOB, other, 'resume'), 'succeeded');
  assert.equal((await w.clockIn(w.ana, JOB, other, retry)).state, 'open');
  await at(1);
  await w.settle();
});

test('a move of the job and a clock-in on its line at one moment: the clock reads the stage the move left', async () => {
  const { w, at } = await world();
  const job = await w.record(JOB, 'S-RACE');
  const line = await task(w, job, 'Paint the frame');
  await at(1);
  // The move is written and not committed; the clock-in meets its lock.
  const mover = await w.admin.connect();
  let clocking: Promise<string>;
  try {
    const { table, column } = await stageColumn(w, JOB);
    await mover.query('BEGIN');
    await mover.query(
      `UPDATE north_star_module.${escapeIdentifier(table)} SET ${escapeIdentifier(column)}=$1 WHERE record_id=$2`,
      [`${NS}:state.${JOB}_paused`, job],
    );
    clocking = outcome(w.clockIn(w.ana, TASK, line));
    for (let tries = 0; ; tries += 1) {
      const waiting = await w.admin.query(
        `SELECT 1 FROM pg_locks WHERE locktype IN ('transactionid','tuple') AND NOT granted`,
      );
      if (waiting.rowCount) break;
      assert.ok(tries < 400, 'the clock-in did not wait for the move');
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    await mover.query('COMMIT');
  } finally {
    mover.release();
  }
  assert.equal(await clocking, NOT_HERE);
  assert.equal((await entriesOn(w, line)).length, 0);
});

test('the page says why no clock starts here instead of offering one', async () => {
  const { w } = await world();
  const job = await w.record(JOB, 'S-PAGE');
  const line = await task(w, job, 'Paint the frame');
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
    const base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const page = async (local: string, recordId: string) => {
      const at = new URL('/', base);
      at.searchParams.set('surface', `${NS}:surface.${local}_detail`);
      at.searchParams.set('record', recordId);
      at.searchParams.set(GET_SCOPE(local), COMPANY);
      const response = await fetch(at, headers('manager'));
      const html = await response.text();
      assert.equal(response.status, 200, html.slice(0, 800));
      return html;
    };
    assert.match(await page(JOB, job), /Clock in as Ana Ruiz/u);
    assert.match(await page(TASK, line), /Clock in as Ana Ruiz/u);
    assert.equal(await press(w, JOB, job, 'pause'), 'succeeded');
    const paused = await page(JOB, job);
    assert.doesNotMatch(paused, /Clock in as/u, 'offers what is refused');
    assert.match(
      paused,
      /data-clock-stop>This Job is Paused\. People can clock in only while it is Open\. Clocking out is always possible\./u,
    );
    const onLine = await page(TASK, line);
    assert.doesNotMatch(onLine, /Clock in as/u, 'offers what is refused');
    assert.match(
      onLine,
      /data-clock-stop>The Job of this [^<]* is Paused\. People can clock in only while it is Open\./u,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('the rule binds nothing but Clock in', () => {
  const catalog = JSON.stringify(clockStagesRelease());
  assert.doesNotMatch(
    catalog,
    /"operation":"clockOut"[^{}]*"stages"/u,
    'Clock out asks for a stage',
  );
});
