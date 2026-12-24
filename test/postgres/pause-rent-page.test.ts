// postgres-suite: postgres-155 (estimate 110 s)
/**
 * PAUSE-RENT-1 on the record's own page: down time is entered, read back
 * before the yes, said on the record, on the review of the charges and on the
 * invoice line, and taken off again. 100.00 a day, 600.00 a week, billed every
 * week, worked out by hand.
 *
 * Hires and machines are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { publishedEarlier } from '../helpers/hire-invoices.js';
import {
  controls,
  DAY,
  HOUR,
  withHires,
  words,
  type HireRule,
} from '../helpers/rate-hires.js';

const TYPE = {
  local: 'custom_machine_hires',
  label: 'Machine hires',
  tools: 'Machines',
  schedule: 'days7',
  rule: 'Weekly',
  units: ['day', 'week'],
  prices: ['100', '600'],
  downTime: true,
} as const satisfies HireRule;
const NS = 'northstar.app:';
const START = '2026-05-04T09:00';
const FIRST = '2 days not charged: unit down (5 May, 09:00 to 7 May, 09:00).';

test(
  'PAUSE-RENT-1: down time by clicking: said before the yes, on the record, on the review and on the invoice line',
  { timeout: 600_000 },
  async (t) => {
    await withHires(
      'pause-rent-page',
      [TYPE],
      false,
      async ({ hire, review, pool, world }) => {
        type Hire = Awaited<ReturnType<typeof hire>>;
        const task = async (
          on: Hire,
          verb: 'down' | 'works_again' | 'down_undo' | 'return',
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
          const press = async () =>
            words(
              (
                await on.post({
                  ...launch,
                  taskToken,
                  preparedId: preparedId!,
                  taskStage: 'confirm',
                })
              ).html,
            );
          return {
            shown: words(shown.html),
            prepared: Boolean(preparedId),
            press,
          };
        };
        const cents = async (on: Hire) =>
          (await on.lines()).map((line) => line.cents);
        const priced = await hire(TYPE, START, 14);
        const { status } = await priced.post(
          controls(
            (await review(priced, TYPE.prices)).html,
            'confirmationGrant',
          ),
        );
        assert.equal(status, 303);
        await publishedEarlier({ pool });

        const on = await hire(TYPE, START, 14);
        const page = async () => words(await on.get());
        const button = /Machines? is down/u;
        assert.doesNotMatch(await page(), button, 'before the hand-over');
        await on.out(null);
        assert.match(await page(), button);

        await t.test('what does not fit is said beside the field', async () => {
          await on.elapsed(4 * DAY);
          const turned = await task(on, 'down', {
            bookingWhen: '2026-05-06T09:00',
            bookingUntil: '2026-05-05T09:00',
            reason: 'The pump stopped',
          });
          assert.equal(turned.prepared, false);
          assert.match(
            turned.shown,
            /It has to work again after it stopped\./u,
          );
        });

        await t.test('entered with its end, and read back', async () => {
          const entered = await task(on, 'down', {
            bookingWhen: '2026-05-05T09:00',
            bookingUntil: '2026-05-07T09:00',
            reason: 'The pump stopped',
          });
          assert.match(
            entered.shown,
            /Down on Tuesday 5 May 2026 at 09:00 \(America\/Edmonton\)\. Works again on Thursday 7 May 2026 at 09:00/u,
          );
          assert.match(entered.shown, /2 days not charged: unit down\./u);
          assert.match(await entered.press(), /done/u);
          assert.ok(
            (await page()).includes(FIRST),
            (await page()).slice(-1500),
          );
          const again = await task(on, 'down', {
            bookingWhen: '2026-05-06T09:00',
            bookingUntil: '2026-05-08T08:00',
            reason: 'Again',
          });
          assert.match(
            again.shown,
            /It is marked as down already from 2026-05-05 09:00 to 2026-05-07 09:00\./u,
          );
        });

        await t.test(
          'week 1: 5 x 100.00, and the reason on every page',
          async () => {
            await on.elapsed(7 * DAY + HOUR);
            const shown = await on.generate();
            assert.ok(shown.includes(FIRST), shown.slice(-900));
            assert.deepEqual(await cents(on), ['50000']);
            const [line] = await on.reasons();
            assert.ok(String(line).startsWith(FIRST), String(line));
            await on.issue();
            // A drafted line is stamped with the real clock, a booking step with
            // the test's: the line is put where it stands in this story.
            const client = await pool.connect();
            try {
              await client.query('SET session_replication_role = replica');
              const { rowCount } = await client.query(
                'UPDATE platform.open_item_supplied_lines SET supplied_at=(SELECT instant FROM public.booking_test_clock)',
              );
              assert.equal(rowCount, 1);
              await client.query('RESET session_replication_role');
            } finally {
              client.release();
            }
            await on.elapsed(8 * DAY);
          },
        );

        await t.test(
          'taken off after the bill: the next one says it',
          async () => {
            const undo = await task(on, 'down_undo', {
              reason: 'Wrong machine',
            });
            assert.match(
              undo.shown,
              /Taken off: down from 2026-05-05 09:00 to 2026-05-07 09:00\. That time is charged like any other\./u,
            );
            assert.match(await undo.press(), /done/u);
            assert.doesNotMatch(await page(), /not charged/u);
            await on.elapsed(14 * DAY + HOUR);
            // 14 days are 2 weeks, 1200.00, less the 500.00 billed = 700.00.
            const back =
              '2 days charged after all: no longer marked as down (5 May, 09:00 to 7 May, 09:00).';
            const shown = await on.generate();
            assert.ok(shown.includes(back), shown.slice(-900));
            assert.deepEqual(await cents(on), ['50000', '70000']);
          },
        );

        await t.test('one that is still down, then works again', async () => {
          const open = await hire(TYPE, START, 14);
          await open.out(null);
          await open.elapsed(5 * DAY);
          const down = await task(open, 'down', { reason: 'No power' });
          assert.match(down.shown, /Down at the moment this is confirmed\./u);
          assert.match(await down.press(), /done/u);
          const now = words(await open.get());
          assert.match(
            now,
            /It is marked as down since 2026-05-09 09:00, until/u,
          );
          assert.match(now, /works again/u);
          // BATCH-266: a return before that says what stands in its way.
          const before = await task(open, 'return', {
            bookingWhen: '2026-05-08T09:00',
            reason: 'Fetched earlier',
          });
          assert.equal(before.prepared, false);
          assert.match(
            before.shown,
            /It is recorded as down since 2026-05-09 09:00, so it cannot have come back before that\. Correct the down time first, or enter a later time\./u,
          );
          await open.elapsed(6 * DAY + 12 * HOUR);
          const works = await task(open, 'works_again', {});
          assert.match(await works.press(), /done/u);
          assert.match(
            words(await open.get()),
            /1 day 12 hours not charged: unit down \(9 May, 09:00 to 10 May, 21:00\)/u,
          );
          // Out 7 days, 1.5 of them down: 5.5 days are 6 started days, 600.00,
          // no more than the week. 7 days cost the same, and that is said.
          await open.elapsed(7 * DAY);
          const {
            rows: [booking],
          } = await pool.query<{ id: string; revision: number }>(
            `SELECT f.booking_id AS id, f.revision FROM platform.booking_commitments f
               JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id=$1`,
            [open.recordId],
          );
          const returned = await world.invoke(`${TYPE.local}_machines_return`, {
            recordId: open.recordId,
            expectedRevision: (await world.read(TYPE.local, open.recordId))
              .revision,
            arguments: {
              bookingId: booking!.id,
              bookingRevision: booking!.revision,
              reason: null,
            },
          });
          assert.equal(returned.outcome, 'succeeded');
          const shown = await open.generate();
          assert.match(
            shown,
            /1 day 12 hours not charged: unit down [^.]*\. The price of the time stays the same\./u,
          );
          assert.deepEqual(await cents(open), ['60000']);
          // It is back: an end is asked for.
          const late = await task(open, 'down', { reason: 'Later' });
          assert.match(late.shown, /It came back already/u);
        });
        const { rows } = await pool.query(
          "SELECT FROM platform.booking_use_revisions WHERE evidence_kind='pause'",
        );
        assert.equal(rows.length, 4, 'every entry and every change is kept');
      },
      { onTestClock: true },
    );
  },
);
