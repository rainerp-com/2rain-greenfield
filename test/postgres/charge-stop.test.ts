// postgres-suite: postgres-304 (estimate 130 s)
/**
 * PAUSE-RENT-1, second slice: the charge stops before the machine is back, now
 * or on a planned day. 30.00 a day, billed every week; every amount worked out
 * by hand. Day n is n days after the hand-over on 4 May 2026, 09:00.
 *
 * Hires and machines are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { hireInvoices, publishedEarlier } from '../helpers/hire-invoices.js';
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
  local: 'custom_machine_hires',
  label: 'Machine hires',
  tools: 'Machines',
  schedule: 'days7',
  rule: 'Daily',
  units: ['day'],
  prices: ['30'],
  downTime: true,
  chargeStop: true,
} as const satisfies HireRule;
const NS = 'northstar.app:';
const START = '2026-05-04T09:00';
const at = (days: number) =>
  new Date(Date.parse('2026-05-04T15:00:00.000Z') + days * DAY).toISOString();

test(
  'PAUSE-RENT-1: the charge stops before the return, now or on a planned day',
  { timeout: 900_000 },
  async (t) => {
    await withHires(
      'charge-stop',
      [TYPE],
      false,
      async ({ app, pool, world, hire, review }) => {
        type Hire = Awaited<ReturnType<typeof hire>>;
        const { step, down, stop } = pauseSteps({ pool, world }, TYPE);
        const priced = await hire(TYPE, START, 20);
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
        const out = async () => {
          const on = await hire(TYPE, START, 20);
          await on.out(null);
          return on;
        };
        const page = async (on: Hire) => words(await on.get());
        const total = async (on: Hire) =>
          (await on.lines()).reduce(
            (sum, line) => sum + Number(line.cents),
            0,
          ) / 100;
        /** Back on that day, and everything billed that is due. */
        const back = async (on: Hire, day: number) => {
          await on.elapsed(day * DAY);
          await step(on, 'return');
          await on.elapsed(day * DAY + HOUR);
          for (let k = 0; k < 6; k++)
            if (/Nothing new to charge\./u.test(await on.generate())) break;
          return total(on);
        };
        const refused = (promise: Promise<unknown>, code: RegExp) =>
          assert.rejects(promise, code);

        await t.test(
          'stopped on day 10, back on day 13: 10 x 30.00 = 300.00; nobody else gets it before',
          async () => {
            const on = await out();
            await on.elapsed(10 * DAY);
            await stop(on);
            assert.match(
              await page(on),
              /The charge stopped on 2026-05-14 09:00; it is not back yet\./u,
            );
            await on.elapsed(11 * DAY);
            assert.match(
              await page(on),
              /1 day not charged: charge stopped \(since 14 May, 09:00\)\./u,
            );
            const { rows } = await pool.query<{ id: string; state: string }>(
              `SELECT d.record_id AS id, f.state FROM platform.booking_commitments f
                 JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
                 JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id=$1`,
              [on.recordId],
            );
            assert.equal(rows[0]!.state, 'inUse', 'it stays out');
            const other = await hire(TYPE, START, 20);
            await refused(
              world.invoke(`${TYPE.local}_machines_hold`, {
                recordId: other.recordId,
                expectedRevision: (await world.read(TYPE.local, other.recordId))
                  .revision,
                arguments: {
                  resourceId: rows[0]!.id,
                  quantity: '1',
                  interval: {
                    kind: 'time',
                    start: '2026-05-16T09:00',
                    end: '2026-05-18T09:00',
                  },
                },
              }),
              /booking\./u,
            );
            assert.equal(await back(on, 13), 300);
            assert.match(
              await page(on),
              /3 days not charged: charge stopped \(14 May, 09:00 to 17 May, 09:00\)\./u,
            );
            assert.doesNotMatch(await page(on), /not back yet/u);
          },
        );

        await t.test(
          'planned for day 12, moved to day 11, back on day 20: 11 x 30.00 = 330.00',
          async () => {
            const on = await out();
            await on.elapsed(8 * DAY);
            await stop(on, at(12));
            assert.match(
              await page(on),
              /The charge stops on 2026-05-16 09:00, as planned\./u,
            );
            await stop(on, at(11));
            assert.match(
              await page(on),
              /The charge stops on 2026-05-15 09:00, as planned\./u,
            );
            await on.elapsed(12 * DAY);
            // The button that takes down time off does not reach a stop.
            const {
              rows: [planned],
            } = await pool.query<{ id: string; revision: number }>(
              `SELECT u.evidence_id AS id, u.revision FROM platform.booking_use_revisions u
                 JOIN platform.booking_commitments f USING (tenant_id,environment_id,booking_id)
                 JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
                WHERE o.record_id=$1 AND u.evidence_kind='pause' ORDER BY u.voided, u.recorded_at DESC, u.revision DESC LIMIT 1`,
              [on.recordId],
            );
            await refused(
              step(on, 'down_undo', {
                evidenceId: planned!.id,
                evidenceRevision: planned!.revision,
                void: true,
              }),
              /booking\.(?:invalidCorrection|staleEvidence)/u,
            );
            // It has begun: a second stop has nothing to stop.
            await refused(stop(on, at(13)), /booking\.invalidPause/u);
            assert.equal(await back(on, 20), 330);
          },
        );

        await t.test(
          'planned and taken back: 10 x 30.00 = 300.00; back before it: the return goes through, 9 x 30.00 = 270.00',
          async () => {
            const kept = await out();
            await kept.elapsed(5 * DAY);
            await stop(kept, at(8));
            await step(kept, 'charge_go_on');
            assert.doesNotMatch(await page(kept), /as planned/u);
            assert.equal(await back(kept, 10), 300);
            const early = await out();
            await early.elapsed(5 * DAY);
            await stop(early, at(12));
            assert.equal(await back(early, 9), 270);
            assert.doesNotMatch(await page(early), /as planned|not charged/u);
          },
        );

        await t.test(
          'used on after the stop: days 4 to 6 are not charged, 8 x 30.00 = 240.00',
          async () => {
            const on = await out();
            await on.elapsed(4 * DAY);
            await stop(on);
            await on.elapsed(7 * DAY);
            await step(on, 'charge_go_on', { effectiveAt: at(6) });
            assert.equal(await back(on, 10), 240);
          },
        );

        await t.test(
          'down when it stops: told once, and in use again when the charge goes on',
          async () => {
            const on = await out();
            await on.elapsed(3 * DAY);
            await down(on, at(3));
            await on.elapsed(4 * DAY);
            await stop(on, at(5));
            await on.elapsed(6 * DAY);
            const said = await page(on);
            assert.match(
              said,
              /2 days not charged: unit down \(since 7 May, 09:00\)\. 1 day not charged: charge stopped \(since 9 May, 09:00\)\./u,
            );
            await step(on, 'charge_go_on', { effectiveAt: at(6) });
            assert.doesNotMatch(await page(on), /marked as down/u);
            // Days 0 to 3 and 6 to 10: 7 x 30.00 = 210.00.
            assert.equal(await back(on, 10), 210);
            // Left as it is, both end with the return: 3 x 30.00 = 90.00.
            const left = await out();
            await left.elapsed(3 * DAY);
            await down(left, at(3));
            await left.elapsed(5 * DAY);
            await stop(left);
            assert.equal(await back(left, 9), 90);
          },
        );

        await t.test(
          'the charge cannot start again inside time an issued invoice has settled',
          async () => {
            const on = await out();
            await on.elapsed(4 * DAY);
            await stop(on);
            await on.elapsed(7 * DAY + HOUR);
            await on.generate();
            // Week 1: 4 x 30.00.
            assert.equal(await total(on), 120);
            const [line] = await ready.standing(on);
            await books.issue(line!, '2026-05-11', '120');
            await on.elapsed(9 * DAY);
            await refused(
              step(on, 'charge_go_on', { effectiveAt: at(5) }),
              /booking\.stopInvoiced/u,
            );
            await step(on, 'charge_go_on', { effectiveAt: at(7) });
            // Days 0 to 4 and 7 to 14: 11 x 30.00 = 330.00 in all.
            assert.equal(await back(on, 14), 330);
          },
        );

        await t.test('the page says it before the yes', async () => {
          const on = await out();
          await on.elapsed(2 * DAY);
          const press = async (
            verb: string,
            inputs: Record<string, string>,
          ) => {
            const name = `${TYPE.local}_machines_${verb}`;
            const launch = { compositionAction: `${NS}action.${name}` };
            const opened = await on.post(launch);
            const taskToken = /name="taskToken" value="([^"]+)"/u.exec(
              opened.html,
            )?.[1];
            assert.ok(taskToken, words(opened.html).slice(-900));
            const shown = await on.post({
              ...launch,
              taskToken,
              taskStage: 'prepare',
              ...Object.fromEntries(
                Object.entries(inputs).map(([key, value]) => [
                  key.startsWith('booking') ? key : `${NS}input.${name}_${key}`,
                  value,
                ]),
              ),
            });
            const preparedId = /name="preparedId" value="([^"]+)"/u.exec(
              shown.html,
            )?.[1];
            assert.ok(preparedId, words(shown.html).slice(-900));
            const yes = await on.post({
              ...launch,
              taskToken,
              preparedId,
              taskStage: 'confirm',
            });
            assert.match(words(yes.html), /done/u, words(yes.html).slice(-900));
            return words(shown.html);
          };
          const shown = await press('charge_stop', { reason: 'They are done' });
          assert.match(
            shown,
            /Nothing is charged from then on\. It stays out, and nobody else can have it, until its return is recorded\./u,
          );
          assert.match(await page(on), /it is not back yet/u);
          await on.elapsed(4 * DAY);
          const goes = await press('charge_go_on', {});
          assert.match(
            goes,
            /The charge stopped on 2026-05-06 09:00: 2 days not charged\. Time from then on is charged\./u,
          );
          assert.equal(await back(on, 5), 90);
        });
      },
      { onTestClock: true },
    );
  },
);
