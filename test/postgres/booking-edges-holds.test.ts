// postgres-suite: postgres-302 (estimate 200 s)
/**
 * BOOKING-EDGES-1, the added point: a bookable record two other records hold
 * out of service stays blocked until BOTH let go, whoever presses: the other
 * record's step, or the record's own move by hand.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import pg from 'pg';

import { manager } from '../helpers/booking-slot-ui-world.js';
import { edgesWorld } from '../helpers/booking-edges-world.js';

let opened: ReturnType<typeof edgesWorld> | undefined;
const shared = () => (opened ??= edgesWorld('booking-edges-holds'));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});
type Edges = Awaited<ReturnType<typeof edgesWorld>>;

const refusal = async (run: Promise<unknown>) => {
  const answer = await run.then(
    () => null,
    (error: unknown) => error as Error & { code?: string },
  );
  return answer;
};
/** One unit, and jobs that each opened on it. */
async function jobsOn(w: Edges, code: string, count: number) {
  const make = await w.setting(code);
  const unit = await make.unit(`Loader ${code}`);
  const jobs = [];
  for (let i = 0; i < count; i++) {
    const job = await make.job(`Job ${code}${'AB'[i]!}`, unit.recordId);
    await w.move(w.TYPES.job, job.recordId, 'open');
    jobs.push(job.recordId);
  }
  const press = async (job: string, action: string, expect: string) => {
    const reviewed = await w.review(w.TYPES.job, job, action);
    assert.equal(
      reviewed.review.moveLines?.[0]?.outcome,
      expect,
      `${action}: ${JSON.stringify(reviewed.review)}`,
    );
    await w.confirm(w.TYPES.job, action, reviewed);
    return reviewed;
  };
  return { unit: unit.recordId, jobs, press };
}
const TAKE = 'take_unit_in';
const GIVE = 'return_unit_to_service';

test('a unit two jobs hold stays in repair until both let go', async () => {
  const w = await shared();
  const { unit, jobs, press } = await jobsOn(w, 'H1', 2);
  const [a, b] = jobs as [string, string];
  await press(a, TAKE, 'move');
  await press(b, TAKE, 'alreadyMoved');

  const first = await w.review(w.TYPES.job, a, GIVE);
  await w.confirm(w.TYPES.job, GIVE, first);
  assert.equal(
    await w.state(w.TYPES.unit, unit),
    'in_repair',
    'the unit was freed while another job holds it',
  );
  assert.equal(first.review.moveLines?.[0]?.outcome, 'stillHeld');
  assert.deepEqual(first.review.moveLines?.[0]?.heldBy, [
    { entityId: `northstar.app:entity.${w.TYPES.job}`, recordId: b },
  ]);
  assert.equal(await w.state(w.TYPES.job, a), 'closed');

  await press(b, GIVE, 'move');
  assert.equal(await w.state(w.TYPES.unit, unit), 'available');
});

test('pressed by hand on the unit it is refused, naming the job that holds it', async () => {
  const w = await shared();
  const { unit, jobs, press } = await jobsOn(w, 'H2', 1);
  await press(jobs[0]!, TAKE, 'move');
  const refused = await refusal(w.move(w.TYPES.unit, unit, 'back_in_service'));
  assert.equal(
    await w.state(w.TYPES.unit, unit),
    'in_repair',
    'the unit was freed by hand while a job holds it',
  );
  assert.equal(refused?.code, 'MODULE_RECORD_STILL_HELD', String(refused));
  assert.equal(
    refused.message,
    'Loader H2 stays as it is: Jobs Job H2A still holds it. Finish that first, or archive it if nothing on it is left to do. Nothing was changed.',
  );
  await press(jobs[0]!, GIVE, 'move');
  assert.equal(await w.state(w.TYPES.unit, unit), 'available');
});

test('no hold is invented: sent in by hand, or on a job that never took it, it comes back by hand', async () => {
  const w = await shared();
  const { unit } = await jobsOn(w, 'H3', 1);
  await w.move(w.TYPES.unit, unit, 'send_to_repair');
  await w.move(w.TYPES.unit, unit, 'back_in_service');
  assert.equal(await w.state(w.TYPES.unit, unit), 'available');
});

test('what was reviewed no longer holds at confirm: nothing moves, and the next review is right', async () => {
  const w = await shared();
  const { unit, jobs, press } = await jobsOn(w, 'H4', 2);
  const [a, b] = jobs as [string, string];
  await press(a, TAKE, 'move');
  // Reviewed as the only holder; the other job takes hold before confirm.
  const alone = await w.review(w.TYPES.job, a, GIVE);
  assert.equal(alone.review.moveLines?.[0]?.outcome, 'move');
  await press(b, TAKE, 'alreadyMoved');
  const stale = await refusal(w.confirm(w.TYPES.job, GIVE, alone));
  assert.equal(stale?.code, 'MODULE_LINKED_STEP_REFUSED', String(stale));
  assert.equal(await w.state(w.TYPES.unit, unit), 'in_repair');
  // Both reviewed while the other held: the later one must review again, or
  // nobody would hold the unit and it would stay blocked.
  const both = [
    await w.review(w.TYPES.job, a, GIVE),
    await w.review(w.TYPES.job, b, GIVE),
  ] as const;
  const answers = await Promise.all([
    refusal(w.confirm(w.TYPES.job, GIVE, both[0])),
    refusal(w.confirm(w.TYPES.job, GIVE, both[1])),
  ]);
  assert.equal(answers.filter((one) => one === null).length, 1);
  const left =
    (await w.state(w.TYPES.job, a)) === 'closed' ? jobs[1]! : jobs[0]!;
  await press(left, GIVE, 'move');
  assert.equal(await w.state(w.TYPES.unit, unit), 'available');
});

test('a unit a job has, and a job that has one, are not merged away; let go, they are', async () => {
  const w = await shared();
  const { unit, jobs, press } = await jobsOn(w, 'H5', 1);
  const other = await jobsOn(w, 'H6', 1);
  const seen = async (type: string, duplicateId: string, keepId: string) => {
    const answer = await w.world.runtime.entry.run(manager, (view) =>
      w.world.runtime.recordMerges.preview(view, {
        entityId: `northstar.app:entity.${type}`,
        duplicateId,
        keepId,
      }),
    );
    assert.equal(answer.kind, 'preview', JSON.stringify(answer));
    if (answer.kind !== 'preview') throw new Error('unreachable');
    return answer.guards;
  };
  const [job, second] = [jobs[0]!, other.jobs[0]!];
  assert.deepEqual(await seen(w.TYPES.unit, unit, other.unit), []);
  await press(job, TAKE, 'move');
  assert.deepEqual(
    await seen(w.TYPES.unit, unit, other.unit),
    ['held'],
    'a unit is merged away under the job that has it',
  );
  assert.deepEqual(
    await seen(w.TYPES.job, job, second),
    ['held'],
    'a job is merged away with the unit it has',
  );
  // The one that stays may have one itself.
  assert.deepEqual(await seen(w.TYPES.unit, other.unit, unit), []);
  // Among finished records that name a duplicate, say their customer, the
  // guard names the one that still has a unit, and why.
  const named = async (recordId: string) => {
    const admin = new pg.Client({ connectionString: w.world.databaseUrl });
    await admin.connect();
    try {
      await admin.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      await w.world.runtime.entry.run(manager, (view) =>
        admin.query(
          `SELECT set_config('north_star.tenant_id',$1,true),
             set_config('north_star.environment_id',$2,true),
             set_config('north_star.merging_names',$3,true)`,
          [
            view.tenantId,
            view.environmentId,
            JSON.stringify([
              { e: `northstar.app:entity.${w.TYPES.job}`, r: recordId },
              { e: `northstar.app:entity.${w.TYPES.job}`, r: second },
            ]),
          ],
        ),
      );
      const refused = (await refusal(
        admin.query(
          "SELECT north_star_internal.require_record_archivable('','00000000-0000-0000-0000-000000000000')",
        ),
      )) as (Error & { detail?: string }) | null;
      return refused && [refused.message, JSON.parse(refused.detail!)];
    } finally {
      await admin.end();
    }
  };
  assert.deepEqual(
    await named(job),
    ['merge.namedLive', [{ r: job, why: 'held' }]],
    'a record that still has a unit was not named',
  );
  await press(job, GIVE, 'move');
  assert.deepEqual(await seen(w.TYPES.unit, unit, other.unit), []);
  assert.deepEqual(await seen(w.TYPES.job, job, second), []);
  assert.equal(await named(job), null);
});
