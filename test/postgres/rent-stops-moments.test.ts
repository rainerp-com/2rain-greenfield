// postgres-suite: postgres-676 (estimate 200 s)
/**
 * RENT-STOPS-1 on PostgreSQL: the four moments of one booking, 30.00 a day:
 * their order, each put right or taken back with a reason, before and after an
 * issued invoice, and the unit that nobody else gets until it is home. Every
 * amount is worked out by hand. Day n is n days after the hand-over on 4 May
 * 2026, 09:00.
 *
 * Hires and machines are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { publishedEarlier } from '../helpers/hire-invoices.js';
import { pauseSteps } from '../helpers/pause-steps.js';
import {
  controls,
  DAY,
  HOUR,
  withHires,
  words,
  type HireRule,
} from '../helpers/rate-hires.js';
import { readyPages } from '../helpers/ready-to-bill.js';

const TYPE = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Pumps',
  schedule: 'days7',
  rule: 'Daily',
  units: ['day'],
  prices: ['30'],
  downTime: true,
  chargeStop: true,
  moments: true,
  exchange: true,
  corrections: true,
} as const satisfies HireRule;
const START = '2026-05-04T09:00';
const at = (days: number) =>
  new Date(Date.parse('2026-05-04T15:00:00.000Z') + days * DAY).toISOString();
const STOP = 'operatorRequested';

test(
  'RENT-STOPS-1: out, stopped, collected, back',
  { timeout: 900_000 },
  async (t) => {
    await withHires(
      'rent-stops-moments',
      [TYPE],
      false,
      async ({ app, pool, world, hire, review }) => {
        type Hire = Awaited<ReturnType<typeof hire>>;
        const {
          step,
          down,
          stop,
          collect,
          correctMoment,
          lateMoment,
          moment,
          notBack,
        } = pauseSteps({ pool, world }, TYPE);
        const priced = await hire(TYPE, START, 5);
        const done = await priced.post(
          controls(
            (await review(priced, TYPE.prices)).html,
            'confirmationGrant',
          ),
        );
        assert.equal(done.status, 303, words(done.html));
        await publishedEarlier({ pool });
        const out = async () => {
          const on = await hire(TYPE, START, 60);
          await on.out(null);
          return on;
        };
        const page = async (on: Hire) => words(await on.get());
        const ready = readyPages({ app, pool }, TYPE.local);
        /** What stands, without what a draft made anew has taken off. */
        const total = async (on: Hire) =>
          (await ready.standing(on)).reduce((sum, l) => sum + +l.cents, 0) /
          100;
        const generated = async (on: Hire) => {
          for (let k = 0; k < 6; k++)
            if (/Nothing new to charge\./u.test(await on.generate())) break;
          return total(on);
        };
        const back = async (on: Hire, day: number) => {
          await on.elapsed(day * DAY);
          await step(on, 'return');
          await on.elapsed(day * DAY + HOUR);
        };
        const refused = (press: Promise<unknown>, code: string) =>
          assert.rejects(press, new RegExp(`booking\\.(?:${code})`, 'u'));
        const state = async (on: Hire) =>
          (
            await pool.query<{ state: string; unit: string }>(
              `SELECT f.state, d.record_id AS unit FROM platform.booking_commitments f
                 JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
                 JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id=$1`,
              [on.recordId],
            )
          ).rows[0]!;

        const collectedFirst = async () => {
          const on = await out();
          await on.elapsed(3 * DAY);
          await collect(on);
          return (await moment(on, 'collected'))!;
        };
        await t.test(
          'called on day 8, collected on day 9, home on day 10: 240.00; nobody else gets it before',
          async () => {
            const on = await out();
            await on.elapsed(8 * DAY);
            await stop(on);
            await on.elapsed(9 * DAY);
            await collect(on);
            assert.match(
              await page(on),
              /The charge stopped on 2026-05-12 09:00; it is not back yet\. It was collected on 2026-05-13 09:00 and is on its way back\./u,
            );
            const { state: now, unit } = await state(on);
            assert.equal(now, 'inUse');
            const other = await hire(TYPE, START, 60);
            await refused(
              other.step('hold', {
                resourceId: unit,
                quantity: '1',
                interval: {
                  kind: 'time',
                  start: '2026-05-14T09:00',
                  end: '2026-05-16T09:00',
                },
              }),
              '',
            );
            await back(on, 10);
            assert.equal(await generated(on), 240);
            assert.match(
              await page(on),
              /2 days not charged: charge stopped \(12 May, 09:00 to 14 May, 09:00\)\./u,
            );
          },
        );
        await t.test(
          'no stop: 270.00; no collection: 240.00; neither: 300.00; two days off: 180.00',
          async () => {
            const collected = await out();
            await collected.elapsed(9 * DAY);
            await collect(collected);
            await back(collected, 10);
            assert.equal(await generated(collected), 270);
            assert.match(
              await page(collected),
              /1 day not charged: collected \(13 May, 09:00 to 14 May, 09:00\)\./u,
            );
            const stopped = await out();
            await stopped.elapsed(8 * DAY);
            await stop(stopped);
            await back(stopped, 10);
            assert.equal(await generated(stopped), 240);
            const neither = await out();
            await back(neither, 10);
            assert.equal(await generated(neither), 300);
            const off = await out();
            await off.elapsed(5 * DAY);
            await down(off, at(3), at(5));
            await off.elapsed(8 * DAY);
            await stop(off);
            await off.elapsed(9 * DAY);
            await collect(off);
            await back(off, 10);
            assert.equal(await generated(off), 180);
          },
        );
        await t.test(
          'another order is refused, and nothing moves',
          async () => {
            const on = await out();
            await on.elapsed(5 * DAY);
            await stop(on);
            await on.elapsed(9 * DAY);
            // Before the stop; before the hand-over; still to come.
            await refused(collect(on, at(4)), 'momentOrder');
            await refused(collect(on, at(12)), 'effectiveTimeOutsideBound');
            await collect(on, at(7));
            await refused(collect(on), 'collectedAlready');
            // After it: no stop, no charge again and no exchange.
            await refused(step(on, 'charge_go_on'), 'collectedAlready');
            await refused(correctMoment(on, STOP, at(8)), 'momentOrder');
            await refused(correctMoment(on, 'collected', at(4)), 'momentOrder');
            await refused(correctMoment(on, STOP, at(-1)), 'momentOrder');
            await refused(
              step(on, 'exchange', { replacementResourceId: await on.unit() }),
              'collectedAlready',
            );
            // Back before it was collected, on the same day.
            await correctMoment(on, 'collected', at(9));
            await on.elapsed(9 * DAY + HOUR);
            await refused(
              step(on, 'return', { effectiveAt: at(9 - 1 / 24) }),
              'inconsistentTimeline',
            );
            const late = await out();
            await late.elapsed(6 * DAY);
            await collect(late, at(5));
            await refused(stop(late, at(6)), 'momentOrder');
            await stop(late, at(4));
            await back(late, 7);
            assert.equal(await generated(late), 120, 'called on day 4');
            // One that is still to come is taken off by the collection.
            const early = await out();
            await early.elapsed(5 * DAY);
            await stop(early, at(9));
            await collect(early);
            assert.equal(await moment(early, STOP), undefined);
            await back(early, 6);
            assert.equal(await generated(early), 150);
          },
        );
        await t.test(
          'each is put right or taken back, with a reason, also after the return',
          async () => {
            const on = await out();
            await on.elapsed(8 * DAY);
            await stop(on);
            await on.elapsed(9 * DAY);
            await collect(on);
            await correctMoment(on, STOP, at(7));
            await back(on, 10);
            assert.equal(await generated(on), 210, 'called on day 7');
            await correctMoment(on, STOP, at(6));
            assert.equal(await generated(on), 180);
            // No stop: it ends when it was collected; not collected: when back.
            await correctMoment(on, STOP);
            assert.equal(await generated(on), 270);
            await correctMoment(on, 'collected', at(8));
            assert.equal(await generated(on), 240);
            await correctMoment(on, 'collected');
            assert.equal(await generated(on), 300);
            const {
              rows: [kept],
            } = await pool.query<{ n: number }>(
              `SELECT count(*)::int AS n FROM platform.booking_history h
                 JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
                WHERE o.record_id=$1 AND h.reason='It stopped'`,
              [on.recordId],
            );
            assert.equal(kept!.n, 8, 'every change stands with its reason');
            await refused(
              step(on, 'correct_moment', {
                evidenceId: (await collectedFirst()).id,
                evidenceRevision: 1,
                void: true,
              }),
              'staleEvidence',
            );
          },
        );
        await t.test(
          'this button reaches the two moments only, never the hand-over',
          async () => {
            const on = await out();
            await on.elapsed(4 * DAY);
            const use = async () =>
              (
                await pool.query<{ id: string; revision: number; start: Date }>(
                  `SELECT DISTINCT ON (u.evidence_id) u.evidence_id AS id, u.revision, u.effective_start AS start
                     FROM platform.booking_use_revisions u
                     JOIN platform.booking_commitments f USING (tenant_id,environment_id,booking_id)
                     JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
                    WHERE o.record_id=$1 AND u.evidence_kind='use' ORDER BY u.evidence_id, u.revision DESC`,
                  [on.recordId],
                )
              ).rows[0]!;
            const was = await use();
            await refused(
              step(on, 'correct_moment', {
                evidenceId: was.id,
                evidenceRevision: was.revision,
                start: at(1),
              }),
              'invalidCorrection',
            );
            assert.deepEqual(await use(), was);
          },
        );
        await t.test(
          'down time that a moment ended ends with it as it stands',
          async () => {
            const on = await out();
            await on.elapsed(6 * DAY);
            await down(on, at(5));
            await on.elapsed(8 * DAY);
            await stop(on);
            // Taken back: it still does not work, as nobody said otherwise.
            await correctMoment(on, STOP);
            await back(on, 10);
            assert.equal(await generated(on), 150, '5 days before it was down');
            // Moved instead: 5 days too, not the days between.
            const moved = await out();
            await moved.elapsed(6 * DAY);
            await down(moved, at(5));
            await moved.elapsed(8 * DAY);
            await stop(moved);
            await moved.elapsed(9 * DAY);
            await correctMoment(moved, STOP, at(9));
            await back(moved, 10);
            assert.equal(await generated(moved), 150);
            // The same once a return that never was is taken back with it.
            const again = await out();
            await again.elapsed(6 * DAY);
            await down(again, at(5));
            await again.elapsed(8 * DAY);
            await stop(again);
            await back(again, 10);
            await notBack(again);
            await correctMoment(again, STOP);
            await back(again, 12);
            assert.equal(await generated(again), 150);
          },
        );
        await t.test(
          'a planned stop that a collection took off counts again without it',
          async () => {
            // Planned for day 11, collected by mistake on day 8, home on 14.
            const on = await out();
            await on.elapsed(7 * DAY);
            await stop(on, at(11));
            await on.elapsed(8 * DAY);
            await collect(on);
            await correctMoment(on, 'collected');
            await back(on, 14);
            assert.equal(await generated(on), 330);
            // Corrected to day 12 after the return: still day 11.
            const late = await out();
            await late.elapsed(7 * DAY);
            await stop(late, at(11));
            await late.elapsed(8 * DAY);
            await collect(late);
            await back(late, 14);
            await correctMoment(late, 'collected', at(12));
            assert.equal(await generated(late), 330);
            // Its return never was, and it was never collected: day 11 again.
            const again = await out();
            await again.elapsed(7 * DAY);
            await stop(again, at(11));
            await again.elapsed(8 * DAY);
            await collect(again);
            await back(again, 10);
            await notBack(again);
            await correctMoment(again, 'collected');
            await back(again, 14);
            assert.equal(await generated(again), 330);
          },
        );
        await t.test(
          'a stop heard of after the return is entered by who may correct',
          async () => {
            const on = await out();
            await back(on, 10);
            assert.equal(await generated(on), 300);
            await refused(
              lateMoment(on, 'stop', at(11)),
              'effective|momentOrder',
            );
            await refused(lateMoment(on, 'stop', at(-1)), 'momentOrder');
            await lateMoment(on, 'stop', at(8));
            assert.equal(await generated(on), 240);
            await refused(lateMoment(on, 'stop', at(7)), 'staleEvidence');
            await refused(lateMoment(on, 'collected', at(7)), 'momentOrder');
            await lateMoment(on, 'collected', at(9));
            await correctMoment(on, STOP);
            assert.equal(await generated(on), 270);
          },
        );
        await t.test(
          'a billed day changes by the next bill or by a credit, never on the invoice',
          async () => {
            const on = await out();
            await on.elapsed(8 * DAY);
            await stop(on);
            await on.elapsed(9 * DAY);
            await collect(on);
            await back(on, 10);
            assert.equal(await generated(on), 240);
            const issued = await on.lines();
            await on.issue();
            // Really stopped on day 9: 30.00 more, on the next bill.
            await correctMoment(on, STOP, at(9));
            assert.equal(await generated(on), 270);
            for (const line of issued)
              assert.ok(
                (await on.lines()).some(
                  (one) => one.line === line.line && one.cents === line.cents,
                ),
                'what was issued stands',
              );
            // Really on day 6: 180.00, and 60.00 too much stands issued.
            await correctMoment(on, STOP, at(6));
            assert.match(
              await page(on),
              /60\.00 more than the time costs|60\.00 too much/u,
            );
          },
        );
      },
      { onTestClock: true },
    );
  },
);
