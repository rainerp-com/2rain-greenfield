// postgres-suite: postgres-944 (estimate 240 s)
/**
 * STANDING-YES-1, slice 3, on PostgreSQL: the hours and the lines of a job, put on
 * the draft of a bill by a company's own program under a standing yes. What is counted
 * is what the act itself puts on the draft; the draft is still a person's to issue.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { NS } from '../agent/agent-world.js';
import { standingOver, type YesTerms } from '../helpers/standing-yes-world.js';
import {
  BILL,
  JOB,
  releaseOf,
  timeBillingAuthored,
} from '../helpers/time-billing-fixture.js';
import { TIME, timeBillingWorld } from '../helpers/time-billing-world.js';
import { deskOver } from '../helpers/workflow-flow-desk.js';
import { J, NUDGE, nudgesFor } from '../helpers/workflow-prepared-world.js';

const HOURS = `${NS}:operation.${TIME(JOB)}`;
const LINES = `${NS}:operation.${JOB}_customer_bill_generate`;
/** “Up to 100.00 each, and 150.00 and 5 a day.” */
const DRAFTS: YesTerms = {
  most_count: 5,
  measure: 'total',
  currency: 'CAD',
  most_one: 10_000,
  most_day: 15_000,
};

test('hours and lines go on a draft by themselves, each counted by what it adds', async () => {
  const designOf = (before: readonly unknown[] = []) =>
    timeBillingAuthored(
      undefined,
      [NUDGE, ...before].map((change) => () => change),
    );
  const release = releaseOf(designOf().authored);
  const s = await timeBillingWorld('standing-yes-bills', release);
  const { runtime, databaseUrl, tenantSlug } = s.w.world;
  const url = new URL(databaseUrl);
  const connection = {
    user: url.username,
    host: url.hostname,
    port: Number(url.port),
    database: url.pathname.slice(1),
  };
  const desk = await deskOver(
    runtime,
    { compiledApplication: release as never, databaseUrl, tenantSlug },
    connection,
    s.w.admin,
    ['nudge'],
    designOf,
  );
  const made = nudgesFor({ hours: { act: HOURS }, lines: { act: LINES } });
  await desk.automate(made);
  const y = await standingOver(desk, connection, s.w.admin, {
    asker: `workflow:${made.workflowId}`,
    program: 'Drafts',
    rights: 'manager',
  });
  try {
    const bills = async () =>
      (await desk.world.list(`${NS}:query.${BILL}_list`)).length;
    // The clock of the fixture only goes forward: each job is worked on a later day.
    let day = 9;
    const ready = async (name: string, minutes: number) => {
      day += 1;
      const job = await s.job(name);
      await s.clocked(
        s.w.ben,
        JOB,
        job,
        `2025-02-${String(day)}T16:00:00Z`,
        minutes,
      );
      await s.move(JOB, job, 'approve_time');
      return job;
    };
    const done = async (what: string, job: string) => {
      const at = await y.nudge(what, job);
      await y.pass();
      assert.deepEqual(y.faults, []);
      return { at, seen: await y.ask(at) };
    };
    const was = await bills();
    await y.signed(HOURS, DRAFTS);
    await y.signed(LINES, DRAFTS);
    // One hour at 80.00, and then the lines on the same draft: only what each adds.
    const job = await ready('Prepared', 60);
    const hours = await done('hours', job);
    assert.equal(hours.seen?.state, 'done', J(hours.seen));
    assert.deepEqual([hours.seen.figure, hours.seen.sum], ['8000', '8000']);
    const lines = await done('lines', job);
    assert.equal(lines.seen?.state, 'done', J(lines.seen));
    assert.deepEqual([lines.seen.figure, lines.seen.sum], ['4500', '4500']);
    assert.equal(await bills(), was + 1, 'not one draft for one job');

    // Two hours are 160.00, and nothing of them stays.
    const long = await ready('Long', 120);
    const waits = await done('hours', long);
    assert.equal(waits.seen?.state, 'waits', J(waits.seen));
    assert.match(
      waits.seen.why!,
      /^CAD 160\.00 is above 100\.00, the most for one\.$/u,
    );
    assert.equal(await bills(), was + 1);
    assert.equal(await y.status(waits.at), 'open');

    // The hours of the day are counted by what they came to.
    const more = await done('hours', await ready('More', 60));
    assert.equal(more.seen?.state, 'waits', J(more.seen));
    assert.match(
      more.seen.why!,
      /^CAD 160\.00 that day would be above 150\.00/u,
    );
  } finally {
    await y.close();
  }
});
