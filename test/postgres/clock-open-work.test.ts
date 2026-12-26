// postgres-suite: postgres-628 (estimate 150 s)
/**
 * OPENED-FILLS-1 on PostgreSQL, PROOF-3 row (4): the owner says that time on a
 * job goes on its tasks while one is open. The clock of the job then asks
 * which one, and the writer refuses a clock on the job itself; without an
 * open task the job takes time as before. A task that is a record of its own
 * and links to the job is asked in `proof3-long-run`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  clockStages,
  stageOf,
  TASK_DONE,
} from '../helpers/clock-stages-fixture.js';
import {
  applied,
  JOB,
  JOB_ID,
  lineHostChain,
  TASK,
  TASK_ID,
  TASK_PARENT,
} from '../helpers/line-host-fixture.js';
import {
  headers,
  outcome,
  timeWorld,
  type TimeWorld,
} from '../helpers/time-clock-world.js';
import { GET_SCOPE, readApp } from '../helpers/time-totals-fixture.js';

const base = readApp();
const authored = applied(base, [
  ...lineHostChain(base),
  TASK_DONE,
  clockStages(JOB_ID, TASK_ID, [
    stageOf(TASK, 'to_do'),
    stageOf(TASK, 'doing'),
  ]),
]);
authored.package = base.package;
let shared: Promise<TimeWorld> | undefined;
const world = () =>
  (shared ??= (async () => {
    const w = await timeWorld(
      'clock-open-work',
      nextPlatformRelease(
        readCompiledRelease('apps/web/release/app.compiled') as Record<
          string,
          unknown
        >,
        authored,
        customPermissionBindings(authored),
      ),
    );
    await w.link(w.ana);
    return w;
  })());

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
const skip = (w: TimeWorld, recordId: string) =>
  outcome(
    w.world.invoke(`${TASK}_action_skip_task`, {
      recordId,
      expectedRevision: 1,
    }),
  );
const entriesOn = async (w: TimeWorld, recordId: string) =>
  (await w.heads()).filter((head) => head.record_id === recordId).length;
const ASKS = 'timeClock.workOpen';

/** The page of a job, as a person reads it. */
async function reading(
  w: TimeWorld,
  run: (page: (recordId: string) => Promise<string>) => Promise<void>,
) {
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
    await run(async (recordId) => {
      const at = new URL(
        '/',
        `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
      );
      at.searchParams.set('surface', `${NS}:surface.${JOB}_detail`);
      at.searchParams.set('record', recordId);
      at.searchParams.set(GET_SCOPE(JOB), COMPANY);
      const response = await fetch(at, headers('manager'));
      const html = await response.text();
      assert.equal(response.status, 200, html.slice(0, 800));
      return html;
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('while a task is open the job takes no clock and its page asks which task; the task takes it', async () => {
  const w = await world();
  const job = await w.record(JOB, 'O-ONE');
  const other = await w.record(JOB, 'O-OTHER');
  const paint = await task(w, job, 'Paint');
  const weld = await task(w, job, 'Weld');
  assert.equal(await outcome(w.clockIn(w.ana, JOB, job)), ASKS);
  assert.equal(await entriesOn(w, job), 0, 'a refusal wrote time');
  await reading(w, async (page) => {
    const asked = await page(job);
    assert.match(
      asked,
      /data-clock-ask><p>Time on this Job goes on its Tasks while one is open\. Which one do you work on\?/u,
    );
    for (const [id, name] of [
      [paint, 'Paint'],
      [weld, 'Weld'],
    ] as const)
      assert.match(asked, new RegExp(`record=${id}[^"]*">${name}</a>`, 'u'));
    assert.doesNotMatch(asked, /Clock in as/u, 'offers what is refused');
    // Tasks of one job say nothing of another.
    assert.match(await page(other), /Clock in as Ana Ruiz/u);
    // One is done: only the open one is named; both done: the job itself.
    assert.equal(await skip(w, paint), 'succeeded');
    const one = await page(job);
    assert.match(one, /data-clock-ask/u);
    assert.doesNotMatch(
      one.slice(one.indexOf('data-clock-ask')).split('</ul>')[0]!,
      /Paint/u,
    );
    const entry = await w.clockIn(w.ana, TASK, weld);
    assert.equal(entry.state, 'open');
    await w.clockOut(w.ana, TASK, weld, String(entry.entryId), 1);
    assert.equal(await skip(w, weld), 'succeeded');
    const free = await page(job);
    assert.doesNotMatch(free, /data-clock-ask/u);
    assert.match(free, /Clock in as Ana Ruiz/u);
  });
  const own = await w.clockIn(w.ana, JOB, job);
  await w.clockOut(w.ana, JOB, job, String(own.entryId), 1);
  assert.deepEqual([await entriesOn(w, job), await entriesOn(w, weld)], [1, 1]);
});

test('a clock that runs on the job when a task is added runs on, answers the same press again, and can be stopped', async () => {
  const w = await world();
  const job = await w.record(JOB, 'O-RUNS');
  const key = randomUUID();
  const first = await w.clockIn(w.ana, JOB, job, key);
  await task(w, job, 'Extra work');
  const again = await w.clockIn(w.ana, JOB, job, key);
  assert.equal(again.entryId, first.entryId);
  await reading(w, async (page) => {
    const html = await page(job);
    assert.doesNotMatch(html, /data-clock-ask/u);
    assert.match(html, /Clock out/u);
  });
  const out = await w.clockOut(w.ana, JOB, job, String(first.entryId), 1);
  assert.equal(out.state, 'closed');
  assert.equal(await outcome(w.clockIn(w.ana, JOB, job)), ASKS);
});

test('a task that was taken off is not open', async () => {
  const w = await world();
  const job = await w.record(JOB, 'O-GONE');
  const extra = await task(w, job, 'Not needed');
  assert.equal(await outcome(w.clockIn(w.ana, JOB, job)), ASKS);
  assert.equal(
    await outcome(
      w.world.invoke(`${TASK}_archive`, {
        recordId: extra,
        expectedRevision: 1,
      }),
    ),
    'succeeded',
  );
  const entry = await w.clockIn(w.ana, JOB, job);
  await w.clockOut(w.ana, JOB, job, String(entry.entryId), 1);
});
