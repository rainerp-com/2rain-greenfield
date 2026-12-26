/**
 * LOST-SAYS-1: a list of steps says what really happened. On `LOST_TOLD_STEPS`,
 * over HTTP as a browser sends it, one slow step or one held lock at a time.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { NS } from '../agent/agent-world.js';
import type { LostCase } from './lost-unit-cases.js';
import { pages } from './lost-unit-page-cases.js';
import { managerWithout } from './lost-unit-told-cases.js';
import { REPORT, type LostWorld } from './lost-unit-world.js';
import { TYPES } from './three-in-one-setup.js';

const { job: JOB, rental: RENTAL, unit: UNIT } = TYPES;
export const FINISH_JOB = `${NS}:operation.${JOB}_action_finish_job`;
const LONG = /This took too long, so nothing was done; try again\./u;
const CHANGED = /Something changed|changed since|changed; check/u;

/** Every journal entry waits so long, or only the first `times` of them: a
 * sequence keeps its count when a review is undone. */
export async function slowly<T>(
  w: LostWorld,
  seconds: number,
  times: number,
  run: () => Promise<T>,
): Promise<T> {
  await w.admin.query(
    `CREATE SEQUENCE public.slow_turns;
     GRANT USAGE ON SEQUENCE public.slow_turns TO PUBLIC;
     CREATE FUNCTION public.slow_step() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
       IF nextval('public.slow_turns')<=${String(times)} THEN PERFORM pg_sleep(${String(seconds)}); END IF; RETURN NEW; END $$;
     CREATE TRIGGER slow_step BEFORE INSERT ON platform.ledger_entries FOR EACH ROW EXECUTE FUNCTION public.slow_step()`,
  );
  try {
    return await run();
  } finally {
    await w.admin.query(
      `DROP TRIGGER slow_step ON platform.ledger_entries; DROP FUNCTION public.slow_step(); DROP SEQUENCE public.slow_turns`,
    );
  }
}

export const REASON_CASES: readonly LostCase[] = [
  {
    name: 'one slow step ends a review once: it is tried again by itself, and the drafts stand on the page once',
    async run(w) {
      const rental = await w.out('Slow once', await w.unit('Loader S1'), 10);
      await pages(w, async ({ review }) => {
        const before = await w.stock();
        const page = await slowly(w, 6, 1, () => review(rental, 'report_lost'));
        assert.equal(page.status, 200, page.said);
        assert.doesNotMatch(page.said, CHANGED);
        const drafts = [...page.html.matchAll(/data-step-draft="[^"]+"/gu)];
        const again = await review(rental, 'report_lost');
        assert.equal(
          drafts.length,
          [...again.html.matchAll(/data-step-draft="[^"]+"/gu)].length,
        );
        assert.deepEqual(await w.stock(), before);
      });
    },
  },
  {
    name: 'a step that is always too slow is told as that, never as a change, and leaves nothing behind',
    async run(w) {
      const rental = await w.out('Slow', await w.unit('Loader S2'), 10);
      const known = (await w.bills()).length;
      await pages(w, async ({ review }) => {
        const page = await slowly(w, 11, 99, () =>
          review(rental, 'report_lost'),
        );
        assert.equal(page.status, 422, page.said);
        assert.match(page.said, LONG);
        assert.doesNotMatch(page.said, CHANGED);
        assert.equal((await w.bills()).length, known);
        assert.equal(await w.state(RENTAL, rental), 'agreed');
      });
    },
  },
];

/** A job on a machine of our own that is in repair, with one part of 250.00. */
export async function jobInRepair(w: LostWorld, name: string) {
  const unit = await w.unit(`Truck ${name}`);
  const { recordId: job } = await w.world.create(
    JOB,
    { name, currency: 'CAD' },
    { customer: w.make.customer, location: w.make.kept, fleet_unit: unit },
  );
  await w.world.create(
    `${JOB}_lines`,
    { line_number: '1', description: 'Pump', quantity: '1', charge: '250' },
    { parent: job, product: w.make.item },
  );
  await w.world.invoke(`${JOB}_action_open`, {
    recordId: job,
    expectedRevision: await w.revision(JOB, job),
  });
  const taken = `${NS}:operation.${JOB}_action_take_unit_in`;
  await w.confirm(taken, await w.review(taken, job));
  return { job, unit };
}
const notesOf = (done: { readonly capabilityResult?: unknown }) =>
  (done.capabilityResult as { readonly notes?: readonly string[] } | undefined)
    ?.notes ?? [];

export const REPEAT_CASES: readonly LostCase[] = [
  {
    name: 'a press sent twice says the same steps by the same names, for a loss and for a job of the repair shop',
    async run(w) {
      const rental = await w.out('Twice', await w.unit('Loader T1'), 10);
      const { job } = await jobInRepair(w, 'T1');
      const known = new Set((await w.bills()).map(({ id }) => id));
      for (const [action, record, given, steps] of [
        [
          REPORT,
          rental,
          w.lostOn(w.day(-3)),
          [
            'Fleet unit is lost',
            'Write off',
            'Add a line to Losses',
            'Take losses from stock',
            'Take from stock',
            'Generate charges',
            'Bill losses',
            'Set Document date on Customer invoices',
            'Issue',
          ],
        ],
        [
          FINISH_JOB,
          job,
          undefined,
          [
            'Take work lines from stock',
            'Take from stock',
            'Bill lines',
            'Set Document date on Customer invoices',
            'Issue',
          ],
        ],
      ] as const) {
        const reviewed = await w.review(action, record, given);
        assert.ok(reviewed.grant, w.said(reviewed));
        const key = randomUUID();
        const first = notesOf(await w.confirm(action, reviewed, key));
        const stock = await w.stock();
        const journal = await w.journal();
        assert.deepEqual(
          first.flatMap(
            (note) => /^“(.+)” was done with it/u.exec(note)?.[1] ?? [],
          ),
          steps,
        );
        assert.deepEqual(
          notesOf(await w.confirm(action, reviewed, key)),
          first,
        );
        assert.deepEqual(await w.stock(), stock);
        assert.deepEqual(await w.journal(), journal);
      }
      assert.equal((await w.bills(known)).length, 2);
    },
  },
  {
    name: 'an old press sent again after its undo says that it was taken back since, and does nothing',
    async run(w) {
      const rental = await w.out('Old', await w.unit('Loader T2'), 10);
      const reviewed = await w.review(REPORT, rental, w.lostOn(w.day(-3)));
      const key = randomUUID();
      await w.confirm(REPORT, reviewed, key);
      await w.undo(rental);
      const [stock, journal, bills] = [
        await w.stock(),
        await w.journal(),
        await w.bills(),
      ];
      const [said] = notesOf(await w.confirm(REPORT, reviewed, key));
      assert.match(
        said!,
        /^It was taken back since with “Undo report lost”, on \d{1,2} \w+ \d{4}, \d\d:\d\d\. This press was sent again and did nothing now\.$/u,
      );
      assert.equal(await w.state(RENTAL, rental), 'agreed');
      assert.deepEqual(await w.stock(), stock);
      assert.deepEqual(await w.journal(), journal);
      assert.deepEqual(await w.bills(), bills);
      // Reported a second time, the new press says nothing of the old undo.
      const again = await w.review(REPORT, rental, w.lostOn(w.day(-3)));
      const next = randomUUID();
      const first = notesOf(await w.confirm(REPORT, again, next));
      assert.deepEqual(notesOf(await w.confirm(REPORT, again, next)), first);
      assert.doesNotMatch(first.join(' '), /taken back/u);
      assert.match(
        notesOf(await w.confirm(REPORT, reviewed, key))[0]!,
        /^It was taken back since/u,
      );
    },
  },
];

const AGO = /on \w+ \d+, \d{4}, .+, a moment ago/u;
export const SECOND_CASES: readonly LostCase[] = [
  {
    name: 'who comes second reads what became of the machine and who did it, by its name only where they may read it: a loss and a finished job',
    async run(w) {
      const rental = await w.out('Second', await w.unit('Loader U1'), 10);
      const { job } = await jobInRepair(w, 'U2');
      await pages(w, async ({ p, review }) => {
        for (const [type, record, name, stage, ask] of [
          [
            RENTAL,
            rental,
            'Loader U1',
            '“Lost”',
            (actor: string) => review(rental, 'report_lost', actor),
          ],
          [
            JOB,
            job,
            'Truck U2',
            '“Available”',
            (actor: string) => p.ask(JOB, job, 'finish_job', {}, actor),
          ],
        ] as const) {
          const [mona, bo] = [await ask('manager'), await ask('buyer')];
          const first = await p.yes(type, record, bo, 'buyer');
          assert.equal(first.status, 200, first.said);
          const second = await p.yes(type, record, mona, 'manager');
          assert.equal(second.status, 409, second.said);
          assert.match(second.said, /Bo Buyer did “.+” here already/u);
          assert.match(second.said, AGO);
          assert.ok(
            second.said.includes(`${name} is ${stage} since then.`),
            second.said,
          );
          await managerWithout(w, `${UNIT}_read`, async () => {
            const told = await p.yes(type, record, mona, 'manager');
            assert.match(told.said, /did “.+” here already/u);
            assert.ok(!told.said.includes(name), told.said);
          });
        }
      });
    },
  },
  {
    name: 'a machine that somebody else changed between the review and the yes is told by who did it, and nothing of the job is done',
    async run(w) {
      const { job, unit } = await jobInRepair(w, 'U3');
      const known = (await w.bills()).length;
      await pages(w, async ({ p }) => {
        const mona = await p.ask(JOB, job, 'finish_job', {}, 'manager');
        assert.equal(mona.status, 200, mona.said);
        await w.world.invoke(
          `${UNIT}_update`,
          {
            recordId: unit,
            expectedRevision: await w.revision(UNIT, unit),
            patch: { [`${NS}:field.${UNIT}_name`]: 'Truck U3 red' },
          },
          { actor: 'buyer' },
        );
        const told = await p.yes(JOB, job, mona, 'manager');
        // The new review is there to be confirmed; the old yes did nothing.
        assert.equal(told.status, 200, told.said);
        assert.match(told.said, /Confirm Finish job/u);
        assert.match(
          told.said,
          /Bo Buyer changed Fleet units Truck U3 red on .+, a moment ago, after you read this, so nothing was done\./u,
        );
        assert.doesNotMatch(told.said, LONG);
        assert.equal((await w.bills()).length, known);
        assert.equal(await w.state(JOB, job), 'unit_in_repair');
      });
    },
  },
  {
    name: 'a lock that somebody else keeps is told as that, and not as a change',
    async run(w) {
      const unit = await w.unit('Loader U4');
      const rental = await w.out('Locked', unit, 10);
      const holder = await w.admin.connect();
      try {
        await holder.query('BEGIN');
        await holder.query(
          `SELECT FROM ${await w.table(UNIT)} WHERE record_id=$1 FOR UPDATE`,
          [unit],
        );
        await pages(w, async ({ review }) => {
          const page = await review(rental, 'report_lost');
          assert.equal(page.status, 422, page.said);
          assert.match(
            page.said,
            /Somebody else is working on the same records at this moment, so nothing was done; try again\./u,
          );
          assert.doesNotMatch(page.said, CHANGED);
        });
      } finally {
        await holder.query('ROLLBACK');
        holder.release();
      }
    },
  },
];
