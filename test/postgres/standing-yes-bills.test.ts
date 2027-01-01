// postgres-suite: postgres-124 (estimate 240 s)
/**
 * STANDING-YES-1, slice 3, on PostgreSQL: the hours and the lines of a job, put on
 * the draft of a bill by a company's own program under a standing yes. What is counted
 * is what the act itself puts on the draft; the draft is still a person's to issue.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { actedByButton } from '../../packages/postgres-provider/src/program-app-did.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { standingOver, type YesTerms } from '../helpers/standing-yes-world.js';
import {
  BILL,
  JOB,
  releaseOf,
  timeBillingAuthored,
} from '../helpers/time-billing-fixture.js';
import {
  field,
  TIME,
  timeBillingWorld,
} from '../helpers/time-billing-world.js';
import { deskOver } from '../helpers/workflow-flow-desk.js';
import { J, NUDGE, nudgesFor } from '../helpers/workflow-prepared-world.js';

const HOURS = `${NS}:operation.${TIME(JOB)}`;
const LINES = `${NS}:operation.${JOB}_customer_bill_generate`;
const HISTORY = {
  kind: 'declareChangeHistory',
  entity: `${NS}:entity.${JOB}`,
  show: true,
};
/** Reads the jobs, and has no right to a bill. */
const DESK_RIGHTS = [
  ['jobs', 'read'],
  ['jobs_lines', 'read'],
] as const;
const DESK = {
  kind: 'saveStaffRole',
  role: {
    roleKey: 'desk',
    label: 'Desk',
    applicationPermissions: DESK_RIGHTS.map(
      ([type, act]) => `${NS}:permission.custom_${type}_${act}`,
    ),
  },
};
/** Reads the jobs, their lines and the bills, but not all that stands on a line. The
 * charge itself no design hides from who reads the bills made of it. */
const CLERK_RIGHTS = [
  ...DESK_RIGHTS,
  ['customer_bill', 'read'],
  ['customer_bill_lines', 'read'],
] as const;
const CLERK = [
  {
    kind: 'addField',
    entity: `${NS}:entity.${JOB}_lines`,
    field: { label: 'Remark', type: 'text' },
  },
  {
    kind: 'saveStaffRole',
    role: {
      roleKey: 'clerk',
      label: 'Clerk',
      applicationPermissions: CLERK_RIGHTS.map(
        ([type, act]) => `${NS}:permission.custom_${type}_${act}`,
      ).sort(),
    },
  },
  {
    kind: 'declareRoleReads',
    roleKey: 'clerk',
    entity: `${NS}:entity.${JOB}_lines`,
    hiddenFields: [field(`${JOB}_lines_remark`)],
  },
];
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
      [NUDGE, HISTORY, DESK, ...CLERK, ...before].map((change) => () => change),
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
    /** `faults`: how often the engine itself refused; only the log says why. */
    const done = async (what: string, job: string, faults = 0) => {
      const at = await y.nudge(what, job);
      await y.pass();
      assert.equal(y.faults.splice(0).length, faults);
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

    // What a draft came to is told to who reads the lines of bills, and to nobody else.
    const told = (recordId: string) => (_: unknown, view: never) =>
      runtime
        .recordChanges(view, COMPANY, {
          entityId: `${NS}:entity.${JOB}`,
          recordId,
        })
        .then(J);
    const reader = await y.person('desk', DESK_RIGHTS as never, 'desk');
    const whole = await y.as('manager', told(job) as never);
    assert.match(
      String(whole),
      /CAD 100\.00 each, and CAD 150\.00 and 5 a day\. This one: CAD 80\.00/u,
    );
    const less = String(await reader(told(job) as never));
    assert.match(less, /by itself, under the standing yes/u);
    assert.match(less, /an amount that you may not read/u);
    assert.doesNotMatch(less, /80\.00|45\.00|100\.00|150\.00/u);
    assert.match(
      String(
        await y.as('manager', (answers, view) =>
          answers.whyAsked(view, waits.at),
        ),
      ),
      /^CAD 160\.00 is above 100\.00/u,
    );

    const undone = await y.as('manager', (_, view) =>
      Promise.resolve(actedByButton(view, { operation: HOURS })!('“Kiln”')),
    );
    assert.match(
      undone,
      /^It put lines of “Kiln” on the draft of a bill\. Undo does not take them off/u,
    );

    // A line at nothing is left out, and history says so beside what was billed.
    await y.signed(LINES, { ...DRAFTS, most_count: 20, most_day: 90_000 });
    /** A job with a line for each of these charges, opened. */
    const lined = async (name: string, charges: string[], currency = 'CAD') => {
      const at = await s.made(
        JOB,
        { name, currency },
        { customer: s.customer, location: s.location },
      );
      for (const [index, charge] of charges.entries())
        await s.made(
          `${JOB}_lines`,
          {
            line_number: String(index + 1),
            description: 'Gasket',
            quantity: '1',
            charge,
          },
          { parent: at, product: s.product },
        );
      await s.move(JOB, at, 'open');
      return at;
    };
    const partly = await lined('Partly', ['45', '0']);
    const left = await done('lines', partly);
    assert.equal(left.seen?.state, 'done', J(left.seen));
    assert.equal(left.seen.figure, '4500');
    assert.match(
      String(await y.as('manager', told(partly) as never)),
      /The act said of it: .*was not billed/u,
    );
    // From whom something of a line is kept is told that one was left, not which one
    // nor for how much, though they read the bills.
    const clerk = await y.person('clerk', CLERK_RIGHTS as never, 'clerk');
    const plain = String(await clerk(told(partly) as never));
    assert.match(plain, /This one: CAD 45\.00/u);
    assert.match(
      plain,
      /The act said of it: A line of this record was not billed\./u,
    );
    assert.doesNotMatch(plain, /is 0\.00 and was not billed/u);
    // What no yes stands for: a line below nothing, and a draft in another currency.
    const drafts = await bills();
    const below = await done('lines', await lined('Below', ['45', '-5']), 1);
    assert.equal(below.seen?.state, 'waits', J(below.seen));
    const abroad = await lined('Abroad', ['45'], 'USD');
    const other = await done('lines', abroad);
    assert.equal(other.seen?.state, 'waits', J(other.seen));
    assert.equal(other.seen.why, 'Its amount is in another currency.');
    assert.equal(await bills(), drafts, 'a draft stayed');
  } finally {
    await y.close();
  }
});
