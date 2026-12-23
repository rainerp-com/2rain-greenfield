// postgres-suite: postgres-117 (estimate 180 s)
/**
 * HAPPENED-1 (ii) on PostgreSQL: a clock out starts one run in the record's
 * own company, and a follow-up appears; a request sent twice names and starts
 * one; a refused or rolled back write names nothing; what happened before the
 * automation was live never starts it. Then the same by clicking.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  TIME_CLOCK_STATE_FACT,
  TIME_CLOCK_VALUES,
} from '../../packages/canonical-model/src/time-clock.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  automationDesk,
  clicksOn,
  happenedClockRelease,
  JOB,
  listed,
} from '../helpers/happened-world.js';
import { op, outcome, REPAIR, timeWorld } from '../helpers/time-clock-world.js';
import { task } from '../helpers/three-in-one.js';

const { clockedIn, clockedOut } = TIME_CLOCK_VALUES;

async function open() {
  const compiledApplication = happenedClockRelease();
  const time = await timeWorld('happened', compiledApplication);
  await time.link(time.ana);
  const { databaseUrl, tenantSlug, runtime } = time.world;
  const customize = await openCustomizeService({
    databaseUrl,
    tenantSlug,
    compiledApplication,
  });
  const desk = await automationDesk(
    time.admin,
    databaseUrl,
    runtime.identity,
    customize.service,
    [COMPANY, time.companyB],
  );
  // The world's own hook closes it once, after the file's last test.
  const closeWorld = time.close.bind(time);
  time.close = async () => {
    await desk.close();
    await customize.close();
    await closeWorld();
  };
  const { ana } = time;
  /** Clocks in and out on a record; answers the entry. */
  const clock = async (record: string) => {
    const entry = await time.clockIn(ana, REPAIR, record);
    const id = String(entry.entryId);
    await time.clockOut(ana, REPAIR, record, id, 1);
    return id;
  };
  const early = await time.record(REPAIR, 'RO-EARLY');
  await clock(early);
  const reads = await desk.automate({
    workflowId: 'clocked-out',
    trigger: {
      kind: 'engineFactChanged',
      triggerVersion: 'v1',
      factId: TIME_CLOCK_STATE_FACT,
      recordTypeId: JOB,
      fromValueId: clockedIn,
      toValueId: clockedOut,
    },
    name: 'Check the hours',
    key: 'subjectId',
    job: true,
  });
  return { time, ana, desk, clock, early, reads, compiledApplication };
}
let opened: ReturnType<typeof open> | undefined;
/** One world for the file; every test uses records of its own. */
const world = () => (opened ??= open());

test('the approver reads that clocking out starts it', async () => {
  const { reads } = await world();
  assert.match(
    reads,
    /Each time “Clocked out” is recorded on a “Repair order” record/u,
    'the approver is not told that the clock starts it',
  );
});

test('a clock out starts one run in its record’s own company; before go-live it starts none', async () => {
  const { time, desk, clock, early } = await world();
  const made: string[][] = [];
  for (const company of [COMPANY, time.companyB]) {
    const job = await time.record(REPAIR, 'RO-1', company);
    const entry = await clock(job);
    await desk.work();
    await desk.work();
    assert.deepEqual(
      await desk.facts(job),
      [
        [clockedIn, entry, 1, company, true],
        [clockedOut, entry, 2, company, true],
      ],
      'the clock did not say what happened, once each, under its own receipt',
    );
    assert.deepEqual(await desk.runs(job), [
      ['clocked-out', 'COMPLETED', company],
    ]);
    made.push([entry, company]);
    assert.deepEqual(await desk.followUps(), [...made].sort());
  }
  assert.equal((await desk.facts(early)).length, 2);
  assert.deepEqual(await desk.runs(early), []);
});

test('a request sent twice names one change and starts one run; a refused one names none', async () => {
  const { time, ana, desk } = await world();
  const job = await time.record(REPAIR, 'RO-2');
  const key = randomUUID();
  const first = await time.clockIn(ana, REPAIR, job, key);
  const again = await time.clockIn(ana, REPAIR, job, key);
  assert.equal(again.entryId, first.entryId);
  assert.match(
    await outcome(time.clockIn(ana, REPAIR, job)),
    /./u,
    'a second clock in was not refused',
  );
  const out = randomUUID();
  const press = () =>
    time.invoke(
      ana.actor,
      op(REPAIR, 'clock_out'),
      {
        recordId: job,
        arguments: { entryId: first.entryId!, entryRevision: 1 },
      },
      out,
    );
  await press();
  await press();
  await desk.work();
  await desk.work();
  assert.deepEqual(
    (await desk.facts(job)).map(([value]) => value),
    [clockedIn, clockedOut],
    'a repeated or refused request was named',
  );
  assert.equal((await desk.runs(job)).length, 1);
});

test('a clock write that is rolled back leaves no event', async () => {
  const { time, ana, desk } = await world();
  const job = await time.record(REPAIR, 'RO-3');
  const seen: unknown[] = [];
  await assert.rejects(
    time.asRuntimeWrite(ana.actor, async (client, view) => {
      const { rows: epoch } = await client.query<{ epoch: string }>(
        'SELECT platform.lock_current_policy_epoch($1,$2) AS epoch',
        [time.tenant, time.environment],
      );
      const { rows } = await client.query<{
        result: Record<string, unknown>;
      }>('SELECT platform.time_apply($1,$2,$3,$4,$5,$6) AS result', [
        view.release.releaseId,
        view.pointer.fence,
        `northstar.app:operation.${op(REPAIR, 'clock_in')}`,
        randomUUID(),
        { recordId: job },
        {
          executionPrincipal: {
            principalId: view.principalId,
            kind: 'HUMAN',
          },
          requestId: view.requestId,
          channel: 'UI',
          policyVersion: `northstar.current-policy/${epoch[0]!.epoch}`,
        },
      ]);
      seen.push(rows[0]!.result.state);
      throw new Error('the request dies here');
    }),
    /the request dies here/u,
  );
  assert.deepEqual(seen, ['open'], 'the clock write never ran');
  assert.deepEqual(await desk.facts(job), []);
});

test('the clock can never name a record of another company', async () => {
  const { time, desk, clock } = await world();
  const job = await time.record(REPAIR, 'RO-4', time.companyB);
  await clock(job);
  const before = await desk.facts(job);
  await assert.rejects(
    time.admin.query(
      `SELECT north_star_internal.time_emit_clock_fact(
                     jsonb_populate_record(v, jsonb_build_object('company_id',$3::uuid,'revision',9)),
                     north_star_internal.booking_projection(v.tenant_id,v.environment_id,v.release_id,'storageTargetPayload'))
                   FROM platform.time_entry_revisions v
                  WHERE v.tenant_id=$1 AND v.record_id=$2 AND v.revision=2`,
      [time.tenant, job, COMPANY],
    ),
    /a claimed engine fact owner is not stored in this company/u,
  );
  assert.deepEqual(await desk.facts(job), before);
});

test('by clicking: a person clocks out, and a follow-up is on the list', async () => {
  const { time, desk, compiledApplication } = await world();
  await time.settle();
  await time.record(REPAIR, 'RO-CLICK');
  const { databaseUrl, tenantSlug } = time.world;
  const app = await startComposedApplication({
    databaseUrl,
    tenantSlug,
    compiledApplication,
    port: 0,
  });
  try {
    const before = (await desk.followUps()).filter(
      ([, company]) => company === COMPANY,
    ).length;
    const { o, page, close } = await clicksOn(app.baseUrl);
    try {
      await o.home();
      await o.sidebar('Repair order');
      // Two companies: the person says which one, in the bar that asks.
      const own = page
        .getByRole('navigation', { name: 'Company', exact: true })
        .getByRole('link')
        .filter({ hasNotText: 'Company B' });
      assert.equal(await own.count(), 1);
      await Promise.all([page.waitForEvent('load'), own.click()]);
      // Until then the page answers that a company must be chosen (422).
      const asked = o.problems().length;
      await o.open('RO-CLICK');
      await task(o, 'Clock in as Ana Ruiz');
      await task(o, 'Clock out as Ana Ruiz');
      await desk.work();
      await o.sidebar('Follow up');
      assert.equal(
        await listed(o),
        before + 1,
        'the follow-up is not on the list',
      );
      assert.deepEqual(
        o.problems().slice(asked),
        [],
        'the browser reported problems while the clock runs',
      );
    } catch (error) {
      (error as Error).message +=
        '\n' + o.trace().slice(-8).join('\n') + '\n' + (await o.text());
      throw error;
    } finally {
      await close();
    }
  } finally {
    await app.close();
  }
});
