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
import type { OpenReason } from '../../packages/postgres-provider/src/record-merge-references.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { NS } from '../agent/agent-world.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  BEFORE_BUTTONS,
  JOB,
  timeBillingAuthored,
  timeButton,
} from '../helpers/time-billing-fixture.js';
import { timeBillingWorld } from '../helpers/time-billing-world.js';
import { headers } from '../helpers/time-clock-world.js';

async function open() {
  const { authored } = timeBillingAuthored(BEFORE_BUTTONS, [
    (app) =>
      timeButton(app, JOB, { approvedStates: [`${NS}:state.${JOB}_closed`] }),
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
  );
  const { w } = s;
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

  return { s, w, jobs, time, workOnly, close };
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
