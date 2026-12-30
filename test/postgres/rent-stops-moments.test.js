"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-738 (estimate 200 s)
/**
 * RENT-STOPS-1 on PostgreSQL: the four moments of one booking, 30.00 a day:
 * their order, each put right or taken back with a reason, before and after an
 * issued invoice, and the unit that nobody else gets until it is home. Every
 * amount is worked out by hand. Day n is n days after the hand-over on 4 May
 * 2026, 09:00.
 *
 * Hires and machines are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const pause_steps_js_1 = require("../helpers/pause-steps.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const ready_to_bill_js_1 = require("../helpers/ready-to-bill.js");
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
};
const START = '2026-05-04T09:00';
const at = (days) => new Date(Date.parse('2026-05-04T15:00:00.000Z') + days * rate_hires_js_1.DAY).toISOString();
const STOP = 'operatorRequested';
(0, node_test_1.default)('RENT-STOPS-1: out, stopped, collected, back', { timeout: 900_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('rent-stops-moments', [TYPE], false, async ({ app, pool, world, hire, review }) => {
        const { step, down, stop, collect, correctMoment, lateMoment, moment, notBack, returnedAt, } = (0, pause_steps_js_1.pauseSteps)({ pool, world }, TYPE);
        const priced = await hire(TYPE, START, 5);
        const done = await priced.post((0, rate_hires_js_1.controls)((await review(priced, TYPE.prices)).html, 'confirmationGrant'));
        strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const out = async () => {
            const on = await hire(TYPE, START, 60);
            await on.out(null);
            return on;
        };
        const page = async (on) => (0, rate_hires_js_1.words)(await on.get());
        const ready = (0, ready_to_bill_js_1.readyPages)({ app, pool }, TYPE.local);
        /** What stands, without what a draft made anew has taken off. */
        const total = async (on) => (await ready.standing(on)).reduce((sum, l) => sum + +l.cents, 0) /
            100;
        const generated = async (on) => {
            for (let k = 0; k < 6; k++)
                if (/Nothing new to charge\./u.test(await on.generate()))
                    break;
            return total(on);
        };
        const back = async (on, day) => {
            await on.elapsed(day * rate_hires_js_1.DAY);
            await step(on, 'return');
            await on.elapsed(day * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
        };
        const refused = (press, code) => strict_1.default.rejects(press, new RegExp(`booking\\.(?:${code})`, 'u'));
        const state = async (on) => (await pool.query(`SELECT f.state, d.record_id AS unit FROM platform.booking_commitments f
                 JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
                 JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id=$1`, [on.recordId])).rows[0];
        const collectedFirst = async () => {
            const on = await out();
            await on.elapsed(3 * rate_hires_js_1.DAY);
            await collect(on);
            return (await moment(on, 'collected'));
        };
        await t.test('called on day 8, collected on day 9, home on day 10: 240.00; nobody else gets it before', async () => {
            const on = await out();
            await on.elapsed(8 * rate_hires_js_1.DAY);
            await stop(on);
            await on.elapsed(9 * rate_hires_js_1.DAY);
            await collect(on);
            strict_1.default.match(await page(on), /The charge stopped on 2026-05-12 09:00; it is not back yet\. It was collected on 2026-05-13 09:00 and is on its way back\./u);
            const { state: now, unit } = await state(on);
            strict_1.default.equal(now, 'inUse');
            const other = await hire(TYPE, START, 60);
            await refused(other.step('hold', {
                resourceId: unit,
                quantity: '1',
                interval: {
                    kind: 'time',
                    start: '2026-05-14T09:00',
                    end: '2026-05-16T09:00',
                },
            }), '');
            await back(on, 10);
            strict_1.default.equal(await generated(on), 240);
            strict_1.default.match(await page(on), /2 days not charged: charge stopped \(12 May, 09:00 to 14 May, 09:00\)\./u);
        });
        await t.test('no stop: 270.00; no collection: 240.00; neither: 300.00; two days off: 180.00', async () => {
            const collected = await out();
            await collected.elapsed(9 * rate_hires_js_1.DAY);
            await collect(collected);
            await back(collected, 10);
            strict_1.default.equal(await generated(collected), 270);
            strict_1.default.match(await page(collected), /1 day not charged: collected \(13 May, 09:00 to 14 May, 09:00\)\./u);
            const stopped = await out();
            await stopped.elapsed(8 * rate_hires_js_1.DAY);
            await stop(stopped);
            await back(stopped, 10);
            strict_1.default.equal(await generated(stopped), 240);
            const neither = await out();
            await back(neither, 10);
            strict_1.default.equal(await generated(neither), 300);
            const off = await out();
            await off.elapsed(5 * rate_hires_js_1.DAY);
            await down(off, at(3), at(5));
            await off.elapsed(8 * rate_hires_js_1.DAY);
            await stop(off);
            await off.elapsed(9 * rate_hires_js_1.DAY);
            await collect(off);
            await back(off, 10);
            strict_1.default.equal(await generated(off), 180);
        });
        await t.test('another order is refused, and nothing moves', async () => {
            const on = await out();
            await on.elapsed(5 * rate_hires_js_1.DAY);
            await stop(on);
            await on.elapsed(9 * rate_hires_js_1.DAY);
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
            await refused(step(on, 'exchange', { replacementResourceId: await on.unit() }), 'collectedAlready');
            // Back before it was collected, on the same day.
            await correctMoment(on, 'collected', at(9));
            await on.elapsed(9 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            await refused(step(on, 'return', { effectiveAt: at(9 - 1 / 24) }), 'inconsistentTimeline');
            const late = await out();
            await late.elapsed(6 * rate_hires_js_1.DAY);
            await collect(late, at(5));
            await refused(stop(late, at(6)), 'momentOrder');
            await stop(late, at(4));
            await back(late, 7);
            strict_1.default.equal(await generated(late), 120, 'called on day 4');
            // One that is still to come is taken off by the collection.
            const early = await out();
            await early.elapsed(5 * rate_hires_js_1.DAY);
            await stop(early, at(9));
            await collect(early);
            strict_1.default.equal(await moment(early, STOP), undefined);
            await back(early, 6);
            strict_1.default.equal(await generated(early), 150);
        });
        await t.test('each is put right or taken back, with a reason, also after the return', async () => {
            const on = await out();
            await on.elapsed(8 * rate_hires_js_1.DAY);
            await stop(on);
            await on.elapsed(9 * rate_hires_js_1.DAY);
            await collect(on);
            await correctMoment(on, STOP, at(7));
            await back(on, 10);
            strict_1.default.equal(await generated(on), 210, 'called on day 7');
            await correctMoment(on, STOP, at(6));
            strict_1.default.equal(await generated(on), 180);
            // No stop: it ends when it was collected; not collected: when back.
            await correctMoment(on, STOP);
            strict_1.default.equal(await generated(on), 270);
            await correctMoment(on, 'collected', at(8));
            strict_1.default.equal(await generated(on), 240);
            await correctMoment(on, 'collected');
            strict_1.default.equal(await generated(on), 300);
            const { rows: [kept], } = await pool.query(`SELECT count(*)::int AS n FROM platform.booking_history h
                 JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
                WHERE o.record_id=$1 AND h.reason='It stopped'`, [on.recordId]);
            strict_1.default.equal(kept.n, 8, 'every change stands with its reason');
            await refused(step(on, 'correct_moment', {
                evidenceId: (await collectedFirst()).id,
                evidenceRevision: 1,
                void: true,
            }), 'staleEvidence');
        });
        await t.test('this button reaches the two moments only, never the hand-over', async () => {
            const on = await out();
            await on.elapsed(4 * rate_hires_js_1.DAY);
            const use = async () => (await pool.query(`SELECT DISTINCT ON (u.evidence_id) u.evidence_id AS id, u.revision, u.effective_start AS start
                     FROM platform.booking_use_revisions u
                     JOIN platform.booking_commitments f USING (tenant_id,environment_id,booking_id)
                     JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
                    WHERE o.record_id=$1 AND u.evidence_kind='use' ORDER BY u.evidence_id, u.revision DESC`, [on.recordId])).rows[0];
            const was = await use();
            await refused(step(on, 'correct_moment', {
                evidenceId: was.id,
                evidenceRevision: was.revision,
                start: at(1),
            }), 'invalidCorrection');
            strict_1.default.deepEqual(await use(), was);
        });
        await t.test('down time that a moment ended ends with it as it stands', async () => {
            const on = await out();
            await on.elapsed(6 * rate_hires_js_1.DAY);
            await down(on, at(5));
            await on.elapsed(8 * rate_hires_js_1.DAY);
            await stop(on);
            // Taken back: it still does not work, as nobody said otherwise.
            await correctMoment(on, STOP);
            await back(on, 10);
            strict_1.default.equal(await generated(on), 150, '5 days before it was down');
            // Moved instead: 5 days too, not the days between.
            const moved = await out();
            await moved.elapsed(6 * rate_hires_js_1.DAY);
            await down(moved, at(5));
            await moved.elapsed(8 * rate_hires_js_1.DAY);
            await stop(moved);
            await moved.elapsed(9 * rate_hires_js_1.DAY);
            await correctMoment(moved, STOP, at(9));
            await back(moved, 10);
            strict_1.default.equal(await generated(moved), 150);
            // The same once a return that never was is taken back with it.
            const again = await out();
            await again.elapsed(6 * rate_hires_js_1.DAY);
            await down(again, at(5));
            await again.elapsed(8 * rate_hires_js_1.DAY);
            await stop(again);
            await back(again, 10);
            await notBack(again);
            await correctMoment(again, STOP);
            await back(again, 12);
            strict_1.default.equal(await generated(again), 150);
        });
        await t.test('a planned stop that a collection took off counts again without it', async () => {
            // Planned for day 11, collected by mistake on day 8, home on 14.
            const on = await out();
            await on.elapsed(7 * rate_hires_js_1.DAY);
            await stop(on, at(11));
            await on.elapsed(8 * rate_hires_js_1.DAY);
            await collect(on);
            await correctMoment(on, 'collected');
            await back(on, 14);
            strict_1.default.equal(await generated(on), 330);
            // Corrected to day 12 after the return: still day 11.
            const late = await out();
            await late.elapsed(7 * rate_hires_js_1.DAY);
            await stop(late, at(11));
            await late.elapsed(8 * rate_hires_js_1.DAY);
            await collect(late);
            await back(late, 14);
            await correctMoment(late, 'collected', at(12));
            strict_1.default.equal(await generated(late), 330);
            // Its return never was, and it was never collected: day 11 again.
            const again = await out();
            await again.elapsed(7 * rate_hires_js_1.DAY);
            await stop(again, at(11));
            await again.elapsed(8 * rate_hires_js_1.DAY);
            await collect(again);
            await back(again, 10);
            await notBack(again);
            await correctMoment(again, 'collected');
            await back(again, 14);
            strict_1.default.equal(await generated(again), 330);
        });
        /** What the page says before the yes of a correction of a moment. */
        const reads = async (on, verb, when) => {
            const own = (kind, rest) => `northstar.app:${kind}.custom_hires_pumps_${rest}`;
            const launch = { compositionAction: own('action', verb) };
            const task = await on.post(launch);
            const taskToken = /name="taskToken" value="([^"]+)"/u.exec(task.html)?.[1];
            strict_1.default.ok(taskToken, (0, rate_hires_js_1.words)(task.html).slice(-900));
            const day = `2026-05-${String(4 + (when ?? 0)).padStart(2, '0')}`;
            const seen = await on.post({
                ...launch,
                taskToken,
                taskStage: 'prepare',
                [own('input', `${verb}_reason`)]: 'It was another one',
                ...(when !== undefined && {
                    bookingWhen: `${day}T09:00`,
                }),
            });
            return (0, rate_hires_js_1.words)(seen.html);
        };
        await t.test('a planned stop is never lost, in whichever order the mistake is taken back', async () => {
            // Planned for day 11; the wrong one was booked as collected and back.
            const mistaken = async () => {
                const on = await out();
                await on.elapsed(7 * rate_hires_js_1.DAY);
                await stop(on, at(11));
                await on.elapsed(8 * rate_hires_js_1.DAY);
                await collect(on);
                await back(on, 10);
                await correctMoment(on, 'collected');
                return on;
            };
            const first = await mistaken();
            await notBack(first);
            await back(first, 14);
            strict_1.default.equal(await generated(first), 330);
            const moved = await mistaken();
            await moved.elapsed(14 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            await returnedAt(moved, at(14));
            strict_1.default.equal(await generated(moved), 330);
            // The one moment others may count to: day 11, not the return.
            const { rows: [ended], } = await pool.query(`SELECT north_star_internal.booking_charge_ended(f) AS at FROM platform.booking_commitments f
                 JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id=$1`, [moved.recordId]);
            strict_1.default.equal(ended.at.toISOString(), at(11));
        });
        await t.test('the page prices the stop that counts again, while it is out and once it is back', async () => {
            const again = /The charge was to stop on 2026-05-15 09:00, and that stop was taken off\. It counts again/u;
            const on = await out();
            await on.elapsed(7 * rate_hires_js_1.DAY);
            await stop(on, at(11));
            await on.elapsed(8 * rate_hires_js_1.DAY);
            await collect(on);
            await on.elapsed(9 * rate_hires_js_1.DAY);
            const early = await reads(on, 'moment_undo');
            strict_1.default.match(early, again);
            strict_1.default.match(early, /CAD 330\.00 before tax/u);
            await back(on, 14);
            const never = await reads(on, 'moment_undo');
            strict_1.default.match(never, again);
            strict_1.default.match(never, /Price: CAD 330\.00 before tax/u);
            const later = await reads(on, 'correct_collected', 12);
            strict_1.default.match(later, again);
            strict_1.default.match(later, /Price: CAD 330\.00 before tax/u);
            // Before it: that stop stays off, and nobody says otherwise.
            const sooner = await reads(on, 'correct_collected', 9);
            strict_1.default.doesNotMatch(sooner, /It counts again/u);
            strict_1.default.match(sooner, /Price: CAD 270\.00 before tax/u);
            await correctMoment(on, 'collected');
            strict_1.default.equal(await generated(on), 330);
        });
        await t.test('a mistaken collection or return is always taken back; a stop comes back only where no other stands', async () => {
            // Planned for day 11; she had called on day 7.
            const on = await out();
            await on.elapsed(7 * rate_hires_js_1.DAY);
            await stop(on, at(11));
            await on.elapsed(8 * rate_hires_js_1.DAY);
            await collect(on);
            await stop(on, at(7));
            await correctMoment(on, 'collected');
            await back(on, 14);
            strict_1.default.equal(await generated(on), 210);
            const returned = async () => {
                const one = await out();
                await one.elapsed(7 * rate_hires_js_1.DAY);
                await stop(one, at(11));
                await back(one, 8);
                await lateMoment(one, 'stop', at(7));
                return one;
            };
            const undone = await returned();
            await notBack(undone);
            await back(undone, 14);
            strict_1.default.equal(await generated(undone), 210);
            const moved = await returned();
            await moved.elapsed(13 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            await returnedAt(moved, at(13));
            strict_1.default.equal(await generated(moved), 210);
            // She never called on day 7 either: day 11 again.
            const neither = await out();
            await neither.elapsed(7 * rate_hires_js_1.DAY);
            await stop(neither, at(11));
            await neither.elapsed(8 * rate_hires_js_1.DAY);
            await collect(neither);
            await stop(neither, at(7));
            await correctMoment(neither, 'collected');
            await correctMoment(neither, STOP);
            await back(neither, 14);
            strict_1.default.equal(await generated(neither), 330);
        });
        await t.test('a stop heard of after the return is entered by who may correct', async () => {
            const on = await out();
            await back(on, 10);
            strict_1.default.equal(await generated(on), 300);
            await refused(lateMoment(on, 'stop', at(11)), 'effective|momentOrder');
            await refused(lateMoment(on, 'stop', at(-1)), 'momentOrder');
            await lateMoment(on, 'stop', at(8));
            strict_1.default.equal(await generated(on), 240);
            await refused(lateMoment(on, 'stop', at(7)), 'staleEvidence');
            await refused(lateMoment(on, 'collected', at(7)), 'momentOrder');
            await lateMoment(on, 'collected', at(9));
            await correctMoment(on, STOP);
            strict_1.default.equal(await generated(on), 270);
        });
        await t.test('a billed day changes by the next bill or by a credit, never on the invoice', async () => {
            const on = await out();
            await on.elapsed(8 * rate_hires_js_1.DAY);
            await stop(on);
            await on.elapsed(9 * rate_hires_js_1.DAY);
            await collect(on);
            await back(on, 10);
            strict_1.default.equal(await generated(on), 240);
            const issued = await on.lines();
            await on.issue();
            // Really stopped on day 9: 30.00 more, on the next bill.
            await correctMoment(on, STOP, at(9));
            strict_1.default.equal(await generated(on), 270);
            for (const line of issued)
                strict_1.default.ok((await on.lines()).some((one) => one.line === line.line && one.cents === line.cents), 'what was issued stands');
            // Really on day 6: 180.00, and 60.00 too much stands issued.
            await correctMoment(on, STOP, at(6));
            strict_1.default.match(await page(on), /60\.00 more than the time costs|60\.00 too much/u);
        });
    }, { onTestClock: true });
});
