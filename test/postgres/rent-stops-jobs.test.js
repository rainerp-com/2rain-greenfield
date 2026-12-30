"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-736 (estimate 200 s)
/**
 * RENT-STOPS-1 on PostgreSQL: a job goes by the stop of a hire. It is made on
 * its day however it is stopped, moves with it, is called off with it, and is
 * left alone once somebody began; once the thing is collected or back nobody is
 * sent for it. Day n is n days after the hand-over on 4 May 2026, 09:00.
 *
 * Hires, machines and jobs are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_follows_js_1 = require("../../packages/runtime/src/record-follows.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const pause_steps_js_1 = require("../helpers/pause-steps.js");
const press_followed_js_1 = require("../helpers/press-followed.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const stop_jobs_js_1 = require("../helpers/stop-jobs.js");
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
};
const SLOT = 'northstar.app:slot.custom_hires_pumps';
const START = '2026-05-04T09:00';
const at = (days) => new Date(Date.parse('2026-05-04T15:00:00.000Z') + days * rate_hires_js_1.DAY).toISOString();
const day = (n) => `2026-05-${String(4 + n).padStart(2, '0')}`;
const STOP = 'operatorRequested';
(0, node_test_1.default)('RENT-STOPS-1: the job goes by the stop', { timeout: 900_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('rent-stops-jobs', [TYPE], false, async ({ app, pool, world, hire, review }) => {
        const { moment } = (0, pause_steps_js_1.pauseSteps)({ pool, world }, TYPE);
        const press = async (on, verb, args = {}) => {
            const { rows: [booking], } = await pool.query(`SELECT f.booking_id AS id, f.revision FROM platform.booking_commitments f
               JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id=$1`, [on.recordId]);
            return (0, press_followed_js_1.pressFollowed)(app.runtime, (0, record_follows_fixture_js_1.id)('operation', `hires_pumps_${verb}`), {
                recordId: on.recordId,
                expectedRevision: (await world.read(TYPE.local, on.recordId))
                    .revision,
                arguments: {
                    bookingId: booking.id,
                    bookingRevision: booking.revision,
                    reason: 'The customer called',
                    ...args,
                },
            });
        };
        const stop = (on, when) => press(on, 'charge_stop', {
            pauseReason: STOP,
            ...(when && { effectiveAt: when }),
        });
        const collect = (on) => press(on, 'collected', { pauseReason: 'collected' });
        const correct = async (on, reason, start) => {
            const last = (await moment(on, reason));
            return press(on, 'correct_moment', {
                evidenceId: last.id,
                evidenceRevision: last.revision,
                ...(start ? { start } : { void: true }),
            });
        };
        /** The jobs of a hire of one type: their stage and day. */
        const jobs = async (on, type) => {
            const { rows: [table], } = await pool.query(`SELECT ent->>'physicalTableName' AS name FROM platform.active_release_pointers p,
                jsonb_array_elements(north_star_internal.booking_projection(p.tenant_id,p.environment_id,p.release_id,'storageTargetPayload')->'entities') ent
              WHERE ent->>'entityId'=$1 LIMIT 1`, [(0, record_follows_fixture_js_1.id)('entity', type)]);
            const { rows } = await pool.query(`SELECT to_jsonb(f) AS row FROM north_star_module."${table.name}" f WHERE to_jsonb(f)::text LIKE '%' || $1 || '%'`, [on.recordId]);
            return rows.map(({ row }) => {
                const cells = Object.values(row).map(String);
                return {
                    recordId: String(row.record_id),
                    words: `${cells.find((v) => v.includes(`:state.custom_${type}_`))?.split(`${type}_`)[1]} ${cells.find((v) => /^\d{4}-\d\d-\d\d$/u.test(v)) ?? 'no day'}`,
                };
            });
        };
        const said = async (on, type) => (await jobs(on, type)).map((one) => one.words);
        const priced = await hire(TYPE, START, 5);
        const done = await priced.post((0, rate_hires_js_1.controls)((await review(priced, TYPE.prices)).html, 'confirmationGrant'));
        strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const out = async () => {
            const on = await hire(TYPE, START, 20);
            await on.out(null);
            return on;
        };
        const bookingOf = async (on) => (await pool.query(`SELECT f.booking_id AS "bookingId", f.revision FROM platform.booking_commitments f
                 JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id=$1`, [on.recordId])).rows[0];
        await t.test('stopped now: one job on that day; moved, put right and taken back with it', async () => {
            const on = await out();
            strict_1.default.deepEqual(await said(on, 'fetch'), []);
            await on.elapsed(8 * rate_hires_js_1.DAY);
            const told = await stop(on);
            strict_1.default.equal(told.length, 2, told.join());
            strict_1.default.match(told.join(' '), /Fetch for 12 May 2026 is planned/u);
            strict_1.default.deepEqual(await said(on, 'fetch'), [`planned ${day(8)}`]);
            strict_1.default.deepEqual(await said(on, 'visit'), [`planned ${day(8)}`]);
            const [made] = await jobs(on, 'fetch');
            await correct(on, STOP, at(7));
            strict_1.default.deepEqual(await said(on, 'fetch'), [`planned ${day(7)}`]);
            await correct(on, STOP);
            strict_1.default.deepEqual(await said(on, 'fetch'), [`not_needed ${day(7)}`]);
            // The other goes back to the last day of the hire.
            strict_1.default.deepEqual(await said(on, 'visit'), [`planned ${day(20)}`]);
            // Stopped again: the same one is taken up, never a second.
            await on.elapsed(9 * rate_hires_js_1.DAY);
            await stop(on);
            strict_1.default.deepEqual(await said(on, 'fetch'), [`planned ${day(9)}`]);
            strict_1.default.equal((await jobs(on, 'fetch'))[0].recordId, made.recordId);
        });
        await t.test('planned for a day to come, moved, and taken off by “Charge again”', async () => {
            const on = await out();
            await on.elapsed(3 * rate_hires_js_1.DAY);
            await stop(on, at(6));
            strict_1.default.deepEqual(await said(on, 'fetch'), [`planned ${day(6)}`]);
            await stop(on, at(10));
            strict_1.default.deepEqual(await said(on, 'fetch'), [`planned ${day(10)}`]);
            strict_1.default.deepEqual(await said(on, 'visit'), [`planned ${day(10)}`]);
            await press(on, 'charge_go_on');
            strict_1.default.deepEqual(await said(on, 'fetch'), [
                `not_needed ${day(10)}`,
            ]);
        });
        await t.test('somebody began: it stays, and the page says so; another stop names what is missing', async () => {
            const on = await out();
            await on.elapsed(4 * rate_hires_js_1.DAY);
            await stop(on);
            const [made] = await jobs(on, 'fetch');
            await (0, press_followed_js_1.pressFollowed)(app.runtime, (0, record_follows_fixture_js_1.act)('fetch', 'start'), {
                recordId: made.recordId,
                expectedRevision: (await world.read('custom_fetch', made.recordId)).revision,
            });
            const told = await press(on, 'charge_go_on');
            strict_1.default.match(told.join(' '), /Fetch “Hire” is started already, so it stays as it is, on 8 May 2026/u);
            await on.elapsed(7 * rate_hires_js_1.DAY);
            const again = await stop(on);
            strict_1.default.match(again.join(' '), /No other Fetch is planned for 11 May 2026/u);
            strict_1.default.deepEqual(await said(on, 'fetch'), [`under_way ${day(4)}`]);
        });
        await t.test('collected or back: nobody is sent for it any more', async () => {
            const on = await out();
            await on.elapsed(5 * rate_hires_js_1.DAY);
            await collect(on);
            strict_1.default.deepEqual(await said(on, 'fetch'), []);
            // Heard of after it: the stop was a day before.
            await stop(on, at(4));
            strict_1.default.deepEqual(await said(on, 'fetch'), []);
            const home = await out();
            await home.elapsed(5 * rate_hires_js_1.DAY);
            await press(home, 'return');
            await press(home, 'correct_moment', {
                moment: 'stop',
                start: at(4),
            });
            strict_1.default.deepEqual(await said(home, 'fetch'), []);
            // A collection that never happened: the stop it took off is planned
            // again, with its job's day.
            const back = await out();
            await back.elapsed(5 * rate_hires_js_1.DAY);
            await stop(back, at(8));
            strict_1.default.deepEqual(await said(back, 'fetch'), [`planned ${day(8)}`]);
            await collect(back);
            await correct(back, 'collected');
            strict_1.default.deepEqual(await said(back, 'fetch'), [`planned ${day(8)}`]);
        });
        await t.test('the button pressed by hand gives the day of the stop; without the yes, or by an assistant, nothing moves', async () => {
            const on = await out();
            await on.elapsed(4 * rate_hires_js_1.DAY);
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
            await strict_1.default.rejects(world.invoke('custom_hires_pumps_charge_stop', input), (error) => error instanceof record_follows_js_1.RecordFollowsReview);
            await strict_1.default.rejects(world.invoke('custom_hires_pumps_charge_stop', input, {
                channel: 'AGENT',
            }), (error) => error instanceof record_follows_js_1.RecordFollowsRefusal);
            strict_1.default.equal(await moment(on, STOP), undefined);
            await stop(on);
            const [made] = await jobs(on, 'fetch');
            await (0, press_followed_js_1.pressFollowed)(app.runtime, (0, record_follows_fixture_js_1.act)('fetch', 'call_off'), {
                recordId: made.recordId,
                expectedRevision: (await world.read('custom_fetch', made.recordId)).revision,
            });
            await (0, press_followed_js_1.pressFollowed)(app.runtime, (0, record_follows_fixture_js_1.id)('operation', 'hires_fetch_generate'), {
                recordId: on.recordId,
                expectedRevision: (await world.read(TYPE.local, on.recordId))
                    .revision,
            });
            strict_1.default.deepEqual((await said(on, 'fetch')).filter((one) => /^planned/u.test(one)), [`planned ${day(4)}`]);
        });
        await t.test('a stop just after midnight is that day', async () => {
            const on = await out();
            await on.elapsed(5 * rate_hires_js_1.DAY);
            // 00:30 of day 5 where the company is.
            await stop(on, at(5 - 8.5 / 24));
            strict_1.default.deepEqual(await said(on, 'fetch'), [`planned ${day(5)}`]);
            // 23:30 of day 4, when it is day 5 by UTC.
            await correct(on, STOP, at(5 - 9.5 / 24));
            strict_1.default.deepEqual(await said(on, 'fetch'), [`planned ${day(4)}`]);
        });
        await t.test('the page reads it before one yes', async () => {
            const on = await out();
            await on.elapsed(2 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            const shown = (0, rate_hires_js_1.words)(await on.get());
            strict_1.default.match(shown, /Pumps is charged until its charge is stopped, or it is collected or back\. “Ends at” does not end the charge\./u);
            const launch = {
                compositionAction: (0, record_follows_fixture_js_1.id)('action', 'hires_pumps_charge_stop'),
            };
            const task = await on.post(launch);
            const taskToken = /name="taskToken" value="([^"]+)"/u.exec(task.html)?.[1];
            strict_1.default.ok(taskToken, (0, rate_hires_js_1.words)(task.html).slice(-900));
            const seen = await on.post({
                ...launch,
                taskToken,
                taskStage: 'prepare',
                [(0, record_follows_fixture_js_1.id)('input', 'hires_pumps_charge_stop_reason')]: 'She called',
            });
            strict_1.default.match((0, rate_hires_js_1.words)(seen.html), /This also changes records that follow:.*Fetch for 6 May 2026 is planned/u);
            strict_1.default.deepEqual(await said(on, 'fetch'), []);
            const preparedId = /name="preparedId" value="([^"]+)"/u.exec(seen.html)?.[1];
            const confirmed = await on.post({
                ...launch,
                taskToken,
                taskStage: 'confirm',
                preparedId: preparedId,
            });
            strict_1.default.match((0, rate_hires_js_1.words)(confirmed.html), /Fetch for 6 May 2026 is planned/u);
            strict_1.default.deepEqual(await said(on, 'fetch'), [`planned ${day(2)}`]);
        });
    }, { onTestClock: true, followed: true, more: (0, stop_jobs_js_1.stopJobs)('hires', SLOT) });
});
