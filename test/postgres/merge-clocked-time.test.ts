// postgres-suite: postgres-566 (estimate 116 s)
/**
 * MERGE-RECORDS-1, round 4, on PostgreSQL: time people clocked on a finished
 * job keeps its customer from being merged away while a button can still bill
 * it, and no longer: not once an issued invoice holds it, not when the owner
 * bills approved time only and it came after the approval, not at a rate of
 * nothing. The button of this application bills a job once it is Closed.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { mergeReason } from '../../packages/postgres-provider/src/record-merge-words.js';
import { wallMinute } from '../../packages/runtime/src/time-words.js';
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

test('CLOCK-CLOSED-1: time corrected or added after the last stage is settled by hand, and does not stand in the way', async () => {
  const { s, w, time, workOnly, close, rate } = await shop();
  await s.invoke(`${RATES}_update`, {
    recordId: rate,
    expectedRevision: await s.revisionOf(RATES, rate),
    patch: { [field(`${RATES}_rate`)]: '64' },
  });
  const drop = await nameFor(w, w.ana, [JOB]);
  // Ben was linked to his worker before those days. (A link is append-only,
  // so the test turns its guard off once.)
  const client = await w.admin.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL session_replication_role='replica'");
    await client.query(
      "UPDATE platform.staff_record_links SET linked_at='2024-01-01T00:00:00Z' WHERE tenant_id=$1 AND unlinked_at IS NULL",
      [w.tenant],
    );
    await client.query('COMMIT');
  } finally {
    client.release();
  }
  // Corrected and added by the test's clock, years after the real closing.
  const start = '2025-03-03T16:00:00Z';
  const wall = async (job: string, minutes: number) =>
    wallMinute(
      new Date(Date.parse(start) + minutes * 60_000).toISOString(),
      (await w.entries('manager', JOB, job))[0]!.zone as string | null,
    );
  const put = async (job: string, asked: Record<string, unknown>) => {
    const done = await w.invoke(w.ana.actor, `${JOB}_correct_time`, {
      recordId: job,
      arguments: { reason: 'Left later', ...asked },
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  const job = await workOnly('Job 4');
  const entryId = await s.clocked(w.ben, JOB, job, start, 120);
  const unbilled = await workOnly('Job 5');
  const other = await s.clocked(
    w.ben,
    JOB,
    unbilled,
    '2025-03-04T16:00:00Z',
    60,
  );
  await close(job);
  await close(unbilled);
  const invoice = (await s.press(JOB, job)).documentId!;
  assert.equal((await s.issue(invoice, '128')).outcome, 'succeeded');
  assert.equal(await time(job), false);
  assert.equal(await time(unbilled), true, 'an hour nobody billed is lost');

  await w.clock('2031-02-03T16:00:00Z');
  await put(job, {
    act: 'correct',
    entryId,
    entryRevision: 2,
    startedAt: await wall(job, 0),
    endedAt: await wall(job, 150),
  });
  // 2:30 is 160.00 and 128.00 stands: the button never bills the 32.00.
  assert.match(
    await s.refusedPress(JOB, job),
    /1 time entry is not approved: it ended, or was corrected, after Job 4 was approved\. Job 4 cannot be approved again: bill that time by hand\./u,
    'the press sends a person to an approval that cannot come',
  );
  assert.equal(await time(job), false, 'what no button can bill blocks');
  // The same for time no invoice holds: corrected, and added.
  const zone = (await w.entries('manager', JOB, unbilled))[0]!.zone as string;
  const day = (at: string) => wallMinute(`2025-03-04T${at}:00Z`, zone);
  await put(unbilled, {
    act: 'correct',
    entryId: other,
    entryRevision: 2,
    startedAt: day('16:00'),
    endedAt: day('17:30'),
  });
  assert.equal(await time(unbilled), false, 'corrected time blocks for ever');
  await put(unbilled, {
    act: 'add',
    workerRecordId: w.ben.worker,
    startedAt: day('18:00'),
    endedAt: day('18:30'),
  });
  assert.equal(await time(unbilled), false, 'added time blocks for ever');
  await drop();
});

test('a history that does not show the approval stops the merge with a way out', async () => {
  const { s, w, jobs, workOnly, close } = await shop();
  const job = await workOnly('Job 6');
  await w.clock('2025-03-05T16:00:00Z');
  await s.clocked(w.ben, JOB, job, '2025-03-05T16:00:00Z', 60);
  await close(job);
  // A record taken over from elsewhere has no history of its approval; here
  // it is put away, with the guard of the history off for that.
  const client = await w.admin.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL session_replication_role='replica'");
    const { rowCount } = await client.query(
      'DELETE FROM platform.trust_business_change_documents WHERE record_id=$1',
      [job],
    );
    assert.ok(rowCount);
    await client.query('COMMIT');
  } finally {
    client.release();
  }
  const why = (await jobs()).get(job);
  assert.deepEqual(why, [{ kind: 'timeUnapproved' }]);
  assert.match(
    mergeReason(why),
    /history does not show when it was approved.*bill by hand what it leaves, then archive this record/u,
  );
  await s.invoke(`${JOB}_archive`, {
    recordId: job,
    expectedRevision: await s.revisionOf(JOB, job),
  });
  assert.equal((await jobs()).get(job), undefined, 'the way out leads nowhere');
});

test('time after the approval is never billed, and does not stand in the way', async () => {
  const { s, w, time, workOnly, close } = await shop();
  const late = await workOnly('Job 2');
  // Started before the closing (no clock starts on a closed job), forgotten
  // for a day, so the closing does not wait for it, and stopped after it, by
  // the test's clock years later.
  await w.clock('2031-03-05T16:00:00Z');
  const entry = await w.clockIn(w.ben, JOB, late);
  await w.clock('2031-03-06T16:30:00Z');
  await close(late);
  await w.clock('2031-03-06T17:00:00Z');
  const ended = await w.clockOut(w.ben, JOB, late, String(entry.entryId), 1);
  assert.equal(ended.seconds, 25 * 3600);
  assert.match(await s.refusedPress(JOB, late), /not approved|No new time/u);
  assert.equal(await time(late), false, 'time no button bills blocks');
});
