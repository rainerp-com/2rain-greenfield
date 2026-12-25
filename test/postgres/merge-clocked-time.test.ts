// postgres-suite: postgres-368 (estimate 208 s)
/**
 * MERGE-RECORDS-1, round 4, on PostgreSQL: time people clocked on a finished
 * job keeps its customer from being merged away while a button can still bill
 * it, and no longer: not once an issued invoice holds it, not when the owner
 * bills approved time only and it came after the approval, not at a rate of
 * nothing. The button of this application bills a job once it is Closed.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { mergeReason } from '../../apps/web/src/record-merge.js';
import { wallMinute } from '../../apps/web/src/time-correction.js';
import type { OpenReason } from '../../packages/postgres-provider/src/record-merge-references.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { NS } from '../agent/agent-world.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  BEFORE_BUTTONS,
  BILL,
  JOB,
  RATES,
  timeBillingAuthored,
  timeButton,
} from '../helpers/time-billing-fixture.js';
import { field, timeBillingWorld } from '../helpers/time-billing-world.js';
import { headers } from '../helpers/time-clock-world.js';
import { nameFor } from '../helpers/time-correctors.js';

async function open() {
  const { authored } = timeBillingAuthored(BEFORE_BUTTONS, [
    (app) =>
      timeButton(app, JOB, { approvedStates: [`${NS}:state.${JOB}_closed`] }),
    () => ({ kind: 'declareTimeCorrections', entity: `${NS}:entity.${JOB}` }),
  ]);
  const s = await timeBillingWorld(
    'merge-clocked-time',
    nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled') as Record<
        string,
        unknown
      >,
      authored,
      customPermissionBindings(authored),
    ),
    undefined,
    false,
  );
  const { w } = s;
  const rate = await s.rateRow(w.ben, '80');
  const { runtime } = w.world;
  const keep = await s.made('party', { number: 'C-78', name: 'Account B' });
  const location = await s.made('location', {
    code: 'YARD',
    name: 'Yard',
    type: `${NS}:option.warehouse`,
  });
  /** Why each finished job of the customer stands in the way. */
  const jobs = async () => {
    const seen = await runtime.entry.run(headers('manager'), (view) =>
      runtime.recordMerges.preview(view, {
        entityId: `${NS}:entity.party`,
        duplicateId: s.customer,
        keepId: keep,
      }),
    );
    assert.ok(seen.kind === 'preview', JSON.stringify(seen));
    return new Map<string, readonly OpenReason[]>(
      seen.blockers
        .filter((group) => group.entityId === `${NS}:entity.${JOB}`)
        .flatMap((group) => group.shown)
        .map((one) => [one.recordId, one.why ?? []]),
    );
  };
  const time = async (job: string) =>
    (await jobs()).get(job)?.some(({ kind }) => kind === 'time') ?? false;
  /** Without goods, whose own lines would stand in the way. */
  const workOnly = async (name: string) => {
    const id = await s.made(
      JOB,
      { name, currency: 'CAD' },
      { customer: s.customer, location },
    );
    await s.move(JOB, id, 'open');
    return id;
  };
  const close = async (job: string) => {
    await s.move(JOB, job, 'approve_time');
    await s.move(JOB, job, 'close_approved');
  };

  return { s, w, jobs, time, workOnly, close, rate };
}
let shared: ReturnType<typeof open> | undefined;
const shop = () => (shared ??= open());

test('clocked time stands in the way of a merge while it can be billed, and not once it is invoiced', async () => {
  const { s, w, jobs, time, workOnly, close } = await shop();
  const job = await workOnly('Job 1');
  await s.clocked(w.ben, JOB, job, '2025-01-06T16:00:00Z', 60);
  await close(job);
  assert.equal(await time(job), true, 'an hour nobody billed is lost');
  assert.match(
    mergeReason((await jobs()).get(job)!),
    /time clocked on it is not on an issued invoice yet/u,
  );

  const pressed = await s.press(JOB, job);
  assert.equal(pressed.drafted, 1, JSON.stringify(pressed));
  assert.equal(await time(job), true, 'a draft is not an invoice');
  const issued = await s.issue(pressed.documentId!, '80');
  assert.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
  assert.equal(await time(job), false, 'billed time blocks for ever');
});

test('CLOCK-FIX-1: time corrected or freed after its invoice stands in the way while something of it is still due', async () => {
  const { s, w, jobs, time, workOnly, close, rate } = await shop();
  await s.invoke(`${RATES}_update`, {
    recordId: rate,
    expectedRevision: await s.revisionOf(RATES, rate),
    patch: { [field(`${RATES}_rate`)]: '64' },
  });
  await w.clock('2025-02-03T16:00:00Z');
  const drop = await nameFor(w, w.ana, [JOB]);
  const job = await workOnly('Job 3');
  const start = '2025-02-03T16:00:00Z';
  const entryId = await s.clocked(w.ben, JOB, job, start, 120);
  await close(job);
  const first = (await s.press(JOB, job)).documentId!;
  assert.equal((await s.issue(first, '128')).outcome, 'succeeded');
  assert.equal(await time(job), false, 'billed time blocks for ever');
  const lasts = async (minutes: number, revision: number) => {
    const [row] = await w.entries('manager', JOB, job);
    const at = (added: number) =>
      wallMinute(
        new Date(Date.parse(start) + added * 60_000).toISOString(),
        row!.zone as string | null,
      );
    const done = await w.invoke(w.ana.actor, `${JOB}_correct_time`, {
      recordId: job,
      arguments: {
        act: 'correct',
        entryId,
        entryRevision: revision,
        startedAt: at(0),
        endedAt: at(minutes),
        reason: 'Left later',
      },
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  // 2:30 is 160.00: 32.00 is due, and an issued line names the entry.
  await w.clock('2025-02-03T20:00:00Z');
  await lasts(150, 2);
  assert.equal(await time(job), true, '32.00 still due was merged away');
  assert.match(
    mergeReason((await jobs()).get(job)!),
    /time clocked on it is not on an issued invoice yet/u,
  );
  // Put back, nothing is due; corrected to less, nothing is left to bill.
  await lasts(120, 3);
  assert.equal(await time(job), false, 'nothing is due any more');
  await lasts(90, 4);
  assert.equal(await time(job), false, 'less than was billed is not due');
  await lasts(150, 5);
  const second = (await s.press(JOB, job)).documentId!;
  assert.equal(await time(job), true, 'a drafted difference is not invoiced');
  assert.equal((await s.issue(second, '32')).outcome, 'succeeded');
  assert.equal(await time(job), false, 'the difference blocks for ever');
  // The first invoice is voided: its 128.00 is due, though the second stands.
  await s.invoke(`${BILL}_action_void`, {
    recordId: first,
    expectedRevision: await s.revisionOf(BILL, first),
    arguments: {},
  });
  assert.equal(await time(job), true, '128.00 of a voided invoice is lost');
  await drop();
});

test('time after the approval is never billed, and does not stand in the way', async () => {
  const { s, w, time, workOnly, close } = await shop();
  const late = await workOnly('Job 2');
  await close(late);
  assert.equal(await time(late), false);
  // Recorded now, and clocked by the test's clock years later.
  await s.clocked(w.ben, JOB, late, '2031-01-06T16:00:00Z', 60);
  assert.match(await s.refusedPress(JOB, late), /not approved|No new time/u);
  assert.equal(await time(late), false, 'time no button bills blocks');
});
