// postgres-suite: postgres-155 (estimate 110 s)
/**
 * PAUSE-RENT-1, design read, changes 1 and 2: time that is not charged is given
 * back once. While the hire goes on the next bill gives it back and nobody is
 * asked for a credit; once it is over a credit does; and what was credited
 * beside down time that is taken off again is named to the cent, because no
 * bill counts a credit. 30.00 a day, billed every week, worked out by hand.
 *
 * Hires and machines are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { hireInvoices, publishedEarlier } from '../helpers/hire-invoices.js';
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
  local: 'custom_machine_hires',
  label: 'Machine hires',
  tools: 'Machines',
  schedule: 'days7',
  rule: 'Daily',
  units: ['day'],
  prices: ['30'],
  downTime: true,
} as const satisfies HireRule;
const START = '2026-05-04T09:00';

test(
  'PAUSE-RENT-1: a paused day is given back once: by the next bill, or by a credit',
  { timeout: 600_000 },
  async (t) => {
    await withHires(
      'pause-rent-credit',
      [TYPE],
      false,
      async (hires) => {
        const { app, pool, world, hire, customer, review } = hires;
        const priced = await hire(TYPE, START, 14);
        const done = await priced.post(
          controls(
            (await review(priced, TYPE.prices)).html,
            'confirmationGrant',
          ),
        );
        assert.equal(done.status, 303, words(done.html));
        await publishedEarlier({ pool });
        const books = await hireInvoices({ app, pool, world });
        const ready = readyPages({ app, pool }, TYPE.local);
        type Hire = Awaited<ReturnType<typeof hire>>;
        const at = (days: number) =>
          new Date(
            Date.parse('2026-05-04T15:00:00.000Z') + days * DAY,
          ).toISOString();
        /** A step on the hire's booking, as its page makes it. */
        const step = async (
          on: Hire,
          verb: 'down' | 'down_undo' | 'return',
          args: Record<string, unknown>,
        ) => {
          const {
            rows: [booking],
          } = await pool.query<{ id: string; revision: number }>(
            `SELECT f.booking_id AS id, f.revision FROM platform.booking_commitments f
               JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id=$1`,
            [on.recordId],
          );
          const result = await world.invoke(`${TYPE.local}_machines_${verb}`, {
            recordId: on.recordId,
            expectedRevision: (await world.read(TYPE.local, on.recordId))
              .revision,
            arguments: {
              bookingId: booking!.id,
              bookingRevision: booking!.revision,
              reason: 'It stopped',
              ...args,
            } as never,
          });
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
        };
        const twoDays = {
          pauseReason: 'serviceInterrupted',
          effectiveAt: at(2),
          until: at(4),
        };
        const undo = async (on: Hire) => {
          const {
            rows: [last],
          } = await pool.query<{ id: string; revision: number }>(
            `SELECT u.evidence_id AS id, u.revision FROM platform.booking_use_revisions u
               JOIN platform.booking_commitments f USING (tenant_id,environment_id,booking_id)
               JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
              WHERE o.record_id=$1 AND u.evidence_kind='pause' ORDER BY u.recorded_at DESC, u.revision DESC LIMIT 1`,
            [on.recordId],
          );
          await step(on, 'down_undo', {
            evidenceId: last!.id,
            evidenceRevision: last!.revision,
            void: true,
          });
        };
        const cents = async (on: Hire) =>
          (await on.lines()).map((line) => line.cents);
        /** Week 1 billed and issued at 7 x 30.00 = 210.00. */
        const billed = async (party: string) => {
          const on = await hire(TYPE, START, 14, party);
          await on.out(null);
          await on.elapsed(7 * DAY + HOUR);
          await on.generate();
          const [line] = await ready.standing(on);
          await books.issue(line!, '2026-05-11', '210');
          return { on, line: line! };
        };

        await t.test(
          'on day 8 nothing is refused and no credit is asked for; on day 14 the bill is 150.00',
          async () => {
            const { on } = await billed(await customer('Goes on'));
            await on.elapsed(8 * DAY);
            await step(on, 'down', twoDays);
            const shown = await on.generate();
            // 8 days less 2 are 6 x 30.00 = 180.00 so far, 210.00 is billed.
            const said =
              'Billed 30.00 more than the time costs so far, because some of it is not charged. The next bills are smaller by it: do not credit it.';
            assert.ok(shown.includes(said), shown.slice(-900));
            assert.ok(words(await on.get()).includes(said));
            assert.deepEqual(await cents(on), ['21000']);
            // On day 10 the time costs 8 x 30.00 = 240.00: nothing is too much.
            await on.elapsed(10 * DAY);
            const later = await on.generate();
            assert.doesNotMatch(
              later,
              /credited|credit it|more than the time/u,
            );
            assert.deepEqual(await cents(on), ['21000']);
            // 14 days less 2 are 360.00, less 210.00 = 150.00.
            await on.elapsed(14 * DAY + HOUR);
            await on.generate();
            assert.deepEqual(await cents(on), ['21000', '15000']);
            assert.match(await on.generate(), /Nothing new to charge\./u);
          },
        );

        await t.test(
          'down for more than the next week: the week after takes the rest off',
          async () => {
            const { on } = await billed(await customer('Long down'));
            await on.elapsed(14 * DAY);
            // Day 5 to noon on day 13: 5.5 of 14 days are 6 started days, 180.00.
            await step(on, 'down', {
              ...twoDays,
              effectiveAt: at(5),
              until: at(13.5),
            });
            await on.elapsed(14 * DAY + HOUR);
            assert.match(await on.generate(), /do not credit it/u);
            assert.deepEqual(await cents(on), ['21000']);
            // 12.5 of 21 days are 13 started days, 390.00 less 210.00 = 180.00.
            await on.elapsed(21 * DAY + HOUR);
            await on.generate();
            assert.deepEqual(await cents(on), ['21000', '18000']);
          },
        );

        await t.test(
          'over: a credit is owed, given once, and named when the down time is taken off again',
          async () => {
            const party = await customer('Over');
            const { on, line } = await billed(party);
            await step(on, 'return', { effectiveAt: at(7) });
            await step(on, 'down', twoDays);
            // 5 x 30.00 = 150.00 against 210.00.
            const owed =
              'Billed 60.00 more than the time costs, because some of it is not charged. No later bill can take it off, so credit it.';
            assert.ok((await on.generate()).includes(owed));
            assert.ok(words(await on.get()).includes(owed));
            await (await books.credit(party, line, '60', '2026-05-12')).issue();
            const settled = await on.generate();
            assert.doesNotMatch(
              settled,
              /credited|credit it|more than the time/u,
            );
            assert.deepEqual(await cents(on), ['21000']);
            await undo(on);
            // 210.00 is owed again, 210.00 less 60.00 stands: the person bills
            // the 60.00, because no bill counts a credit.
            const byHand =
              '60.00 of the earlier bills was credited, and no later bill counts a credit. If it was for time that was marked as down, bill 60.00 by hand';
            const review = await on.generate();
            assert.ok(review.includes(byHand), review.slice(-900));
            assert.ok(words(await on.get()).includes(byHand));
            assert.deepEqual(await cents(on), ['21000']);
          },
        );
      },
      { onTestClock: true, credits: true },
    );
  },
);
