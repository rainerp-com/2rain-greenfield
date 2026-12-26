// postgres-suite: postgres-677 (estimate 200 s)
/**
 * RENT-STOPS-1 on PostgreSQL: a job goes by the stop of a hire. It is made on
 * its day however it is stopped, moves with it, is called off with it, and is
 * left alone once somebody began; once the thing is collected or back nobody is
 * sent for it. Day n is n days after the hand-over on 4 May 2026, 09:00.
 *
 * Hires, machines and jobs are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  RecordFollowsRefusal,
  RecordFollowsReview,
} from '../../packages/runtime/src/record-follows.js';
import { publishedEarlier } from '../helpers/hire-invoices.js';
import { pauseSteps } from '../helpers/pause-steps.js';
import { pressFollowed } from '../helpers/press-followed.js';
import {
  controls,
  DAY,
  HOUR,
  withHires,
  words,
  type HireRule,
} from '../helpers/rate-hires.js';
import { act, id } from '../helpers/record-follows-fixture.js';
import { stopJobs } from '../helpers/stop-jobs.js';

const TYPE = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Pumps',
  schedule: 'end',
  rule: 'Daily',
  units: ['day'],
  prices: ['30'],
  downTime: true,
  chargeStop: true,
  moments: true,
  corrections: true,
} as const satisfies HireRule;
const SLOT = 'northstar.app:slot.custom_hires_pumps';
const START = '2026-05-04T09:00';
const at = (days: number) =>
  new Date(Date.parse('2026-05-04T15:00:00.000Z') + days * DAY).toISOString();
const day = (n: number) => `2026-05-${String(4 + n).padStart(2, '0')}`;
const STOP = 'operatorRequested';

test(
  'RENT-STOPS-1: the job goes by the stop',
  { timeout: 900_000 },
  async (t) => {
    await withHires(
      'rent-stops-jobs',
      [TYPE],
      false,
      async ({ app, pool, world, hire, review }) => {
        type Hire = Awaited<ReturnType<typeof hire>>;
        const { moment } = pauseSteps({ pool, world }, TYPE);
        const press = async (
          on: Hire,
          verb: string,
          args: Record<string, unknown> = {},
        ) => {
          const {
            rows: [booking],
          } = await pool.query<{ id: string; revision: number }>(
            `SELECT f.booking_id AS id, f.revision FROM platform.booking_commitments f
               JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id=$1`,
            [on.recordId],
          );
          return pressFollowed(
            app.runtime,
            id('operation', `hires_pumps_${verb}`),
            {
              recordId: on.recordId,
              expectedRevision: (await world.read(TYPE.local, on.recordId))
                .revision,
              arguments: {
                bookingId: booking!.id,
                bookingRevision: booking!.revision,
                reason: 'The customer called',
                ...args,
              },
            } as never,
          );
        };
        const stop = (on: Hire, when?: string) =>
          press(on, 'charge_stop', {
            pauseReason: STOP,
            ...(when && { effectiveAt: when }),
          });
        const collect = (on: Hire) =>
          press(on, 'collected', { pauseReason: 'collected' });
        const correct = async (
          on: Hire,
          reason: 'operatorRequested' | 'collected',
          start?: string,
        ) => {
          const last = (await moment(on, reason))!;
          return press(on, 'correct_moment', {
            evidenceId: last.id,
            evidenceRevision: last.revision,
            ...(start ? { start } : { void: true }),
          });
        };
        /** The jobs of a hire of one type: their stage and day. */
        const jobs = async (on: Hire, type: 'fetch' | 'visit') => {
          const {
            rows: [table],
          } = await pool.query<{ name: string }>(
            `SELECT ent->>'physicalTableName' AS name FROM platform.active_release_pointers p,
                jsonb_array_elements(north_star_internal.booking_projection(p.tenant_id,p.environment_id,p.release_id,'storageTargetPayload')->'entities') ent
              WHERE ent->>'entityId'=$1 LIMIT 1`,
            [id('entity', type)],
          );
          const { rows } = await pool.query<{ row: Record<string, unknown> }>(
            `SELECT to_jsonb(f) AS row FROM north_star_module."${table!.name}" f WHERE to_jsonb(f)::text LIKE '%' || $1 || '%'`,
            [on.recordId],
          );
          return rows.map(({ row }) => {
            const cells = Object.values(row).map(String);
            return {
              recordId: String(row.record_id),
              words: `${cells.find((v) => v.includes(`:state.custom_${type}_`))?.split(`${type}_`)[1]} ${cells.find((v) => /^\d{4}-\d\d-\d\d$/u.test(v)) ?? 'no day'}`,
            };
          });
        };
        const said = async (on: Hire, type: 'fetch' | 'visit') =>
          (await jobs(on, type)).map((one) => one.words);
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
          const on = await hire(TYPE, START, 20);
          await on.out(null);
          return on;
        };

        const bookingOf = async (on: Hire) =>
          (
            await pool.query<{ bookingId: string; revision: number }>(
              `SELECT f.booking_id AS "bookingId", f.revision FROM platform.booking_commitments f
                 JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id=$1`,
              [on.recordId],
            )
          ).rows[0]!;
        await t.test(
          'stopped now: one job on that day; moved, put right and taken back with it',
          async () => {
            const on = await out();
            assert.deepEqual(await said(on, 'fetch'), []);
            await on.elapsed(8 * DAY);
            const told = await stop(on);
            assert.equal(told.length, 2, told.join());
            assert.match(told.join(' '), /Fetch for 12 May 2026 is planned/u);
            assert.deepEqual(await said(on, 'fetch'), [`planned ${day(8)}`]);
            assert.deepEqual(await said(on, 'visit'), [`planned ${day(8)}`]);
            const [made] = await jobs(on, 'fetch');
            await correct(on, STOP, at(7));
            assert.deepEqual(await said(on, 'fetch'), [`planned ${day(7)}`]);
            await correct(on, STOP);
            assert.deepEqual(await said(on, 'fetch'), [`not_needed ${day(7)}`]);
            // The other goes back to the last day of the hire.
            assert.deepEqual(await said(on, 'visit'), [`planned ${day(20)}`]);
            // Stopped again: the same one is taken up, never a second.
            await on.elapsed(9 * DAY);
            await stop(on);
            assert.deepEqual(await said(on, 'fetch'), [`planned ${day(9)}`]);
            assert.equal(
              (await jobs(on, 'fetch'))[0]!.recordId,
              made!.recordId,
            );
          },
        );
        await t.test(
          'planned for a day to come, moved, and taken off by “Charge again”',
          async () => {
            const on = await out();
            await on.elapsed(3 * DAY);
            await stop(on, at(6));
            assert.deepEqual(await said(on, 'fetch'), [`planned ${day(6)}`]);
            await stop(on, at(10));
            assert.deepEqual(await said(on, 'fetch'), [`planned ${day(10)}`]);
            assert.deepEqual(await said(on, 'visit'), [`planned ${day(10)}`]);
            await press(on, 'charge_go_on');
            assert.deepEqual(await said(on, 'fetch'), [
              `not_needed ${day(10)}`,
            ]);
          },
        );
        await t.test(
          'somebody began: it stays, and the page says so; another stop names what is missing',
          async () => {
            const on = await out();
            await on.elapsed(4 * DAY);
            await stop(on);
            const [made] = await jobs(on, 'fetch');
            await pressFollowed(app.runtime, act('fetch', 'start'), {
              recordId: made!.recordId,
              expectedRevision: (
                await world.read('custom_fetch', made!.recordId)
              ).revision,
            });
            const told = await press(on, 'charge_go_on');
            assert.match(
              told.join(' '),
              /Fetch “Hire” is started already, so it stays as it is, on 8 May 2026/u,
            );
            await on.elapsed(7 * DAY);
            const again = await stop(on);
            assert.match(
              again.join(' '),
              /No other Fetch is planned for 11 May 2026/u,
            );
            assert.deepEqual(await said(on, 'fetch'), [`under_way ${day(4)}`]);
          },
        );
        await t.test(
          'collected or back: nobody is sent for it any more',
          async () => {
            const on = await out();
            await on.elapsed(5 * DAY);
            await collect(on);
            assert.deepEqual(await said(on, 'fetch'), []);
            // Heard of after it: the stop was a day before.
            await stop(on, at(4));
            assert.deepEqual(await said(on, 'fetch'), []);
            const home = await out();
            await home.elapsed(5 * DAY);
            await press(home, 'return');
            await press(home, 'correct_moment', {
              moment: 'stop',
              start: at(4),
            });
            assert.deepEqual(await said(home, 'fetch'), []);
            // A collection that never happened: the stop it took off is planned
            // again, with its job's day.
            const back = await out();
            await back.elapsed(5 * DAY);
            await stop(back, at(8));
            assert.deepEqual(await said(back, 'fetch'), [`planned ${day(8)}`]);
            await collect(back);
            await correct(back, 'collected');
            assert.deepEqual(await said(back, 'fetch'), [`planned ${day(8)}`]);
          },
        );
        await t.test(
          'the button pressed by hand gives the day of the stop; without the yes, or by an assistant, nothing moves',
          async () => {
            const on = await out();
            await on.elapsed(4 * DAY);
            const input = {
              recordId: on.recordId,
              expectedRevision: (await world.read(TYPE.local, on.recordId))
                .revision,
              arguments: {
                ...on.ref(await bookingOf(on)),
                pauseReason: STOP,
                reason: 'The customer called',
              },
            };
            await assert.rejects(
              world.invoke('custom_hires_pumps_charge_stop', input as never),
              (error: unknown) => error instanceof RecordFollowsReview,
            );
            await assert.rejects(
              world.invoke('custom_hires_pumps_charge_stop', input as never, {
                channel: 'AGENT',
              }),
              (error: unknown) => error instanceof RecordFollowsRefusal,
            );
            assert.equal(await moment(on, STOP), undefined);
            await stop(on);
            const [made] = await jobs(on, 'fetch');
            await pressFollowed(app.runtime, act('fetch', 'call_off'), {
              recordId: made!.recordId,
              expectedRevision: (
                await world.read('custom_fetch', made!.recordId)
              ).revision,
            });
            await pressFollowed(
              app.runtime,
              id('operation', 'hires_fetch_generate'),
              {
                recordId: on.recordId,
                expectedRevision: (await world.read(TYPE.local, on.recordId))
                  .revision,
              },
            );
            assert.deepEqual(
              (await said(on, 'fetch')).filter((one) => /^planned/u.test(one)),
              [`planned ${day(4)}`],
            );
          },
        );
        await t.test('a stop just after midnight is that day', async () => {
          const on = await out();
          await on.elapsed(5 * DAY);
          // 00:30 of day 5 where the company is.
          await stop(on, at(5 - 8.5 / 24));
          assert.deepEqual(await said(on, 'fetch'), [`planned ${day(5)}`]);
          // 23:30 of day 4, when it is day 5 by UTC.
          await correct(on, STOP, at(5 - 9.5 / 24));
          assert.deepEqual(await said(on, 'fetch'), [`planned ${day(4)}`]);
        });
        await t.test('the page reads it before one yes', async () => {
          const on = await out();
          await on.elapsed(2 * DAY + HOUR);
          const shown = words(await on.get());
          assert.match(
            shown,
            /Pumps is charged until its charge is stopped, or it is collected or back\. “Ends at” does not end the charge\./u,
          );
          const launch = {
            compositionAction: id('action', 'hires_pumps_charge_stop'),
          };
          const task = await on.post(launch);
          const taskToken = /name="taskToken" value="([^"]+)"/u.exec(
            task.html,
          )?.[1];
          assert.ok(taskToken, words(task.html).slice(-900));
          const seen = await on.post({
            ...launch,
            taskToken,
            taskStage: 'prepare',
            [id('input', 'hires_pumps_charge_stop_reason')]: 'She called',
          });
          assert.match(
            words(seen.html),
            /This also changes records that follow:.*Fetch for 6 May 2026 is planned/u,
          );
          assert.deepEqual(await said(on, 'fetch'), []);
          const preparedId = /name="preparedId" value="([^"]+)"/u.exec(
            seen.html,
          )?.[1];
          const confirmed = await on.post({
            ...launch,
            taskToken,
            taskStage: 'confirm',
            preparedId: preparedId!,
          });
          assert.match(
            words(confirmed.html),
            /Fetch for 6 May 2026 is planned/u,
          );
          assert.deepEqual(await said(on, 'fetch'), [`planned ${day(2)}`]);
        });
      },
      { onTestClock: true, followed: true, more: stopJobs('hires', SLOT) },
    );
  },
);
