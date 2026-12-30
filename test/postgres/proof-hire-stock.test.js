"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-227 (estimate 409 s)
/**
 * PROOF-1, SCENARIOS-HIRE.md S14 to S16, S18 to S24, S26 to S30 and S44, with
 * pumps that are stock: booking, hand-over, return, exchange, check, repair,
 * loss, and removing a hire. "TODAY WRONG" states what the program does now
 * and what the scenario expects; it turns red when the cure is in. S16, S18,
 * S20 and S44 were turned round by HIRE-RIGHT-1.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const proof_hire_stock_js_1 = require("../helpers/proof-hire-stock.js");
const proof_hire_price_js_1 = require("../helpers/proof-hire-price.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const BLOCKED = /booking\.resourceBlocked/u;
const TAKEN = /booking\.(?:noLongerAvailable|capacityTaken)/u;
(0, node_test_1.default)('hires of pumps that are stock', { timeout: 900_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('proof-hire-stock', proof_hire_stock_js_1.CHECK_STEPS, async (w) => {
        await w.books();
        const alder = await w.party('Alder');
        const birk = await w.party('Birk');
        const cedar = await w.party('Cedar');
        const state = (pump) => w.state(proof_hire_stock_js_1.PUMP, pump);
        const all = (type) => w.world.list(`${proof_world_js_1.N}query.${type}_list`);
        /** The records of a type that `run` adds. */
        const opened = async (type, run) => {
            const before = new Set((await all(type)).map((r) => r.recordId));
            await run();
            return (await all(type))
                .map((r) => r.recordId)
                .filter((id) => !before.has(id));
        };
        const remove = async (type, id) => w.tried(`${type}_archive`, await w.onRecord(type, id));
        // Typed late runs by the real clock, before any test moves it on.
        const today = (0, proof_hire_price_js_1.later)(new Date().toISOString().slice(0, 10) + 'T09:00', 0);
        const day = (n, time = '09:00') => (0, proof_hire_price_js_1.later)(today, n).slice(0, 11) + time;
        const iso = (civil) => new Date((0, proof_world_js_1.at)(civil)).toISOString();
        const late = await (0, proof_hire_stock_js_1.stocked)(w, { code: '-L', since: iso(day(-6)) });
        {
            const holder = await late.hire(alder, day(-6), day(-5));
            await w.publish(proof_hire_stock_js_1.HIRE, holder.id, 'Hire rate', {
                day: '90',
                week: '330',
                fourWeek: '840',
            });
        }
        /** Agreed and booked some days ago; now it is today. */
        const bookedEarlier = async (pump, from, to) => {
            await w.clock(day(-6, '10:00'));
            const one = await late.booked(birk, pump, day(from), day(to));
            await w.clock(Date.now());
            return one;
        };
        await t.test('S20 a hand-over typed late, the hire still on', async () => {
            const one = await bookedEarlier(late.p1, -3, 2);
            await one.out(iso(day(-3)));
            strict_1.default.equal(await late.pieces(), '2/1');
            await w.clock(Date.now());
            await one.back(iso(day(-1)));
            strict_1.default.equal(await late.pieces(), '3/0');
            strict_1.default.equal(await one.generate(), 'succeeded');
            strict_1.default.deepEqual(await one.amounts(), ['180.00']);
        });
        await t.test('S20 a hand-over typed after the agreed end is recorded, once', async () => {
            const one = await bookedEarlier(late.p2, -4, -3);
            // Not for now, which is after the agreed end; and never for a time
            // before or after the agreed hours.
            for (const at of [undefined, iso(day(-5)), iso(day(-2))])
                strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(one.out(at)), /booking\.invalidStart/u);
            // Behind the clock's own step only: a page from before the booking was
            // confirmed is still an old page.
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(one.step('start', {
                bookingId: one.booking().bookingId,
                bookingRevision: one.booking().revision - 1,
                effectiveAt: iso(day(-4)),
                reason: 'Written down later',
            })), /booking\.staleRevision/u, 'a page older than the confirmation handed it over');
            strict_1.default.equal(await late.pieces(), '3/0');
            await one.out(iso(day(-4)));
            strict_1.default.equal(await late.pieces(), '2/1');
            // The same press again moves nothing.
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(one.out(iso(day(-4)))), /booking\.invalidStart/u);
            strict_1.default.equal(await late.pieces(), '2/1');
            await one.back(iso(day(-3)));
            strict_1.default.equal(await late.pieces(), '3/0');
            strict_1.default.equal(await one.generate(), 'succeeded');
            strict_1.default.deepEqual(await one.amounts(), ['90.00']);
            strict_1.default.equal(await one.generate(), 'succeeded');
            strict_1.default.deepEqual(await one.amounts(), ['90.00']);
        });
        await t.test('S20 the same after another booking settled it: the page still offers it', async () => {
            const one = await bookedEarlier(late.p3, -4, -3);
            const [inside, outside] = (await late.pieces()).split('/').map(Number);
            const other = await late.hire(cedar, day(2), day(3));
            await other.move('agree');
            await other.hold(late.p3);
            const page = await one.page();
            strict_1.default.ok(page.includes('Hold Pump'));
            strict_1.default.ok(page.includes('Hand over Pump'));
            strict_1.default.ok(!page.includes('Return Pump'));
            // Two people at once: one hand-over.
            const said = await Promise.all([0, 1].map(() => (0, proof_hire_stock_js_1.refusal)(one.out(iso(day(-4, '15:00'))))));
            strict_1.default.equal(said.filter((x) => x === 'done').length, 1, String(said));
            strict_1.default.equal(await late.pieces(), `${String(inside - 1)}/${String(outside + 1)}`);
            await one.back(iso(day(-2, '15:00')));
            strict_1.default.equal(await one.generate(), 'succeeded');
            strict_1.default.deepEqual(await one.amounts(), ['180.00']);
            // The next customer's booking stands.
            const { rows } = await w.pool.query('SELECT state FROM platform.booking_commitments WHERE booking_id=$1', [other.booking().bookingId]);
            strict_1.default.deepEqual(rows, [{ state: 'hold' }]);
        });
        await t.test('S20 not for a time another customer had the pump, held or handed over', async () => {
            const y = await (0, proof_hire_stock_js_1.stocked)(w, { code: '-M', since: iso(day(-6)) });
            await w.clock(day(-6, '10:00'));
            const one = await y.booked(birk, y.p1, day(-5), day(-4));
            const next = await y.booked(cedar, y.p1, day(-3), day(2));
            await w.clock(Date.now());
            await next.out(iso(day(-3)));
            const before = await y.pieces();
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(one.out(iso(day(-5)))), TAKEN);
            strict_1.default.equal(await y.pieces(), before);
            // Only booked for the next customer: the same.
            await w.clock(day(-6, '10:00'));
            const two = await y.booked(birk, y.p2, day(-5), day(-4));
            await y.booked(cedar, y.p2, day(-3), day(2));
            await w.clock(Date.now());
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(two.out(iso(day(-5)))), TAKEN);
            strict_1.default.equal(await y.pieces(), before);
        });
        // Every scenario below has three pumps of its own, one week after another.
        let month = Date.parse('2027-06-01T15:00:00Z');
        let set = 0;
        const scenario = async () => {
            const start = (0, proof_hire_price_js_1.later)('2027-06-01T09:00', 30 * set);
            month = (0, proof_world_js_1.at)(start);
            set += 1;
            await w.clock(month - 10 * proof_world_js_1.DAY);
            const y = await (0, proof_hire_stock_js_1.stocked)(w, { code: `-${String(set)}` });
            const d = (n) => (0, proof_hire_price_js_1.later)(start, n - 1);
            return { ...y, d, go: (n) => w.clock(d(n)) };
        };
        const agreed = async (y, customer, from, to) => {
            const one = await y.hire(customer, y.d(from), y.d(to));
            await one.move('agree');
            return one;
        };
        const post = async (type, id, body) => {
            const url = w.urlOf(type, id);
            const answer = await fetch(url, {
                method: 'POST',
                headers: {
                    cookie: 'northstar-demo-actor=manager',
                    origin: url.origin,
                },
                body: new URLSearchParams(body),
            });
            return answer.text();
        };
        /** Presses a button of the record's page, and its Confirm, as words. */
        const pressed = async (type, id, action) => {
            const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
            const operation = `${proof_world_js_1.N}operation.${type}_${action}`;
            const form = (html) => html
                .split('<form')
                .find((one) => one.includes(`value="${operation}"`) ||
                one.includes('confirmationGrant'))
                ?.split('</form>')[0];
            const fields = (html) => Object.fromEntries([
                ...html.matchAll(/<(?:input|button)[^>]*name="([^"]+)"[^>]*value="([^"]*)"/gu),
            ].map(([, name, value]) => [name, value]));
            const first = form(await (await fetch(w.urlOf(type, id), manager)).text());
            strict_1.default.ok(first, `the page offers no ${action}`);
            const answer = await post(type, id, fields(first));
            const confirm = form(answer);
            return (0, proof_world_js_1.words)(confirm?.includes('confirmationGrant')
                ? await post(type, id, fields(confirm))
                : answer);
        };
        /** What a person reads before they hold a pump. */
        const holdReview = async (id, pump, start, end) => {
            const compositionAction = `${proof_world_js_1.N}action.${proof_hire_stock_js_1.HIRE}_pump_hold`;
            const input = `${proof_world_js_1.N}input.${proof_hire_stock_js_1.HIRE}_pump_hold`;
            const task = await post(proof_hire_stock_js_1.HIRE, id, { compositionAction });
            return (0, proof_world_js_1.words)(await post(proof_hire_stock_js_1.HIRE, id, {
                compositionAction,
                taskToken: /name="taskToken" value="([^"]+)"/u.exec(task)[1],
                taskStage: 'prepare',
                [`${input}_when:start`]: start,
                [`${input}_when:end`]: end,
                [`${input}_resource`]: pump,
            }));
        };
        await t.test('S20 hand-over and return', async () => {
            const y = await scenario();
            const one = await y.booked(alder, y.p1, y.d(1), y.d(4));
            await y.go(1);
            await one.out();
            strict_1.default.equal(await y.pieces(), '2/1');
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(one.out()), /booking\.invalidStart/u);
            strict_1.default.equal(await y.pieces(), '2/1');
            await y.go(4);
            await one.back();
            strict_1.default.equal(await y.pieces(), '3/0');
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(one.back()), /booking\.closed/u);
            strict_1.default.equal(await one.generate(), 'succeeded');
            strict_1.default.deepEqual(await one.amounts(), ['270.00']);
            const [charge] = await w.charges(one.id);
            strict_1.default.equal(await w.issue(proof_hire_stock_js_1.INVOICE, charge.invoice, y.d(4).slice(0, 10)), 'succeeded');
            strict_1.default.equal(await w.voided(proof_hire_stock_js_1.INVOICE, charge.invoice), 'succeeded');
            strict_1.default.equal(await y.pieces(), '3/0');
            strict_1.default.equal(await w.state(proof_hire_stock_js_1.HIRE, one.id), 'agreed');
        });
        await t.test('S14 one pump, no two hires at once', async () => {
            const y = await scenario();
            await y.booked(alder, y.p1, y.d(1), y.d(4));
            const second = await y.booked(birk, y.p1, y.d(4), y.d(6));
            const third = await agreed(y, cedar, 3, 5);
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(third.hold(y.p1)), TAKEN);
            // The page says who has it, before anything is confirmed.
            const review = await holdReview(third.id, y.p1, y.d(3), y.d(5));
            strict_1.default.match(review, /P-1-\d+ is not available: booked .* by Hires Hire from /u);
            const both = [await agreed(y, alder, 1, 3), await agreed(y, birk, 1, 3)];
            const said = await Promise.all(both.map((h) => (0, proof_hire_stock_js_1.refusal)(h.hold(y.p2))));
            strict_1.default.equal(said.filter((one) => one === 'done').length, 1);
            strict_1.default.equal(said.filter((one) => TAKEN.test(one)).length, 1);
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(w.create(proof_hire_stock_js_1.HIRE, {
                name: 'Nobody',
                currency: 'CAD',
                starts_at: (0, proof_world_js_1.when)(y.d(1)),
                ends_at: (0, proof_world_js_1.when)(y.d(2)),
            })), /MODULE_REQUIRED_RELATION_MISSING/u);
            const backwards = await agreed(y, alder, 5, 4);
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(backwards.hold(y.p3)), /booking\.elapsedInterval/u);
            // Undo: Birk cancels; the 3rd is still Alder's, the 4th is free.
            await second.cancel();
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(third.hold(y.p1)), TAKEN);
            await (await agreed(y, cedar, 4, 5)).hold(y.p1);
        });
        await t.test('S15 which pumps cannot be booked', async () => {
            const y = await scenario();
            for (const [move, undo] of [
                ['report_lost', 'found_again'],
                ['move_to_another_depot', 'arrive'],
            ]) {
                await w.move(proof_hire_stock_js_1.PUMP, y.p1, move);
                const one = await agreed(y, alder, 1, 2);
                strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(one.hold(y.p1)), BLOCKED, move);
                await w.move(proof_hire_stock_js_1.PUMP, y.p1, undo);
                await one.hold(y.p1);
                await one.cancel();
            }
            await w.move(proof_hire_stock_js_1.PUMP, y.p1, 'note_a_remark');
            const noted = await agreed(y, alder, 1, 2);
            await noted.hold(y.p1);
            await noted.cancel();
            // Confirmed, then lost before the hand-over.
            const one = await y.booked(birk, y.p2, y.d(1), y.d(3));
            await w.move(proof_hire_stock_js_1.PUMP, y.p2, 'report_lost');
            await y.go(1);
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(one.out()), BLOCKED);
            strict_1.default.equal(await y.pieces(), '3/0');
            await w.move(proof_hire_stock_js_1.PUMP, y.p2, 'write_off');
            const last = await agreed(y, alder, 5, 6);
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(last.hold(y.p2)), BLOCKED);
        });
        await t.test('S6 and S15 kept past the agreed end, the next customer booked', async () => {
            const y = await scenario();
            const one = await y.booked(alder, y.p1, y.d(1), y.d(4));
            const next = await y.booked(birk, y.p1, y.d(5), y.d(7));
            await y.go(1);
            await one.out();
            await y.go(5);
            // Nobody else gets it, not even who booked it, until it is back.
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(next.out()), TAKEN);
            const other = await y.hire(cedar, (0, proof_hire_price_js_1.later)(y.d(5), 0.1), y.d(6));
            await other.move('agree');
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(other.hold(y.p1)), TAKEN);
            strict_1.default.equal(await y.pieces(), '2/1');
            await y.go(6);
            await one.back();
            strict_1.default.equal(await y.pieces(), '3/0');
            strict_1.default.equal(await one.generate(), 'succeeded');
            strict_1.default.deepEqual(await one.amounts(), ['330.00']);
        });
        await t.test('S16 a pump in repair is booked for later, and handed over only when it is back', async () => {
            const y = await scenario();
            const repair = await w.create(proof_hire_stock_js_1.REPAIR, { name: 'Repair' }, { pump: y.p3 });
            await w.move(proof_hire_stock_js_1.REPAIR, repair, 'take_the_pump_in');
            strict_1.default.equal(await state(y.p3), 'in_repair');
            // The words come before the yes.
            const one = await agreed(y, alder, 6, 9);
            const review = await holdReview(one.id, y.p3, y.d(6), y.d(9));
            strict_1.default.match(review, /P-3-\d+ is In repair now\. It can be booked/u);
            strict_1.default.doesNotMatch(review, /is not available/u);
            await one.hold(y.p3);
            await one.confirm();
            // Its day comes, and it is still in repair.
            await y.go(6);
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(one.out()), BLOCKED);
            strict_1.default.equal(await y.pieces(), '3/0');
            // Nor is it booked from now on.
            const now = await y.hire(birk, (0, proof_hire_price_js_1.later)(y.d(5), 0.5), y.d(7));
            await now.move('agree');
            strict_1.default.notEqual(await (0, proof_hire_stock_js_1.refusal)(now.hold(y.p3)), 'done');
            await w.move(proof_hire_stock_js_1.REPAIR, repair, 'finish');
            await one.out();
            strict_1.default.equal(await y.pieces(), '2/1');
            await y.go(9);
            await one.back();
            // Undo: cancelled, the pump stays in repair and nothing else changes.
            await w.move(proof_hire_stock_js_1.PUMP, y.p2, 'send_to_repair');
            const two = await y.booked(cedar, y.p2, y.d(12), y.d(13));
            await two.cancel();
            strict_1.default.equal(await state(y.p2), 'in_repair');
        });
        await t.test('S18 changing the end of a hire that is out', async () => {
            const y = await scenario();
            const one = await y.booked(alder, y.p1, y.d(1), y.d(4));
            await y.booked(cedar, y.p1, y.d(7), y.d(9));
            await y.go(1);
            await one.out();
            const to = async (n) => {
                const { rows } = await w.pool.query('SELECT revision::int FROM platform.booking_commitments WHERE booking_id=$1', [one.booking().bookingId]);
                return (0, proof_hire_stock_js_1.refusal)(one.step('change_interval', {
                    bookingId: one.booking().bookingId,
                    bookingRevision: rows[0].revision,
                    interval: { kind: 'time', start: y.d(1), end: y.d(n) },
                }));
            };
            const agreedEnd = async () => {
                const [end] = (await w.pool.query('SELECT upper(agreed_interval) AS "end" FROM platform.booking_commitments WHERE booking_id=$1', [one.booking().bookingId])).rows;
                return end.end.getTime();
            };
            strict_1.default.equal(await to(6), 'done');
            strict_1.default.match(await to(9), TAKEN);
            strict_1.default.equal(await agreedEnd(), (0, proof_world_js_1.at)(y.d(6)));
            strict_1.default.match(await to(0), /booking\.elapsedInterval/u);
            strict_1.default.equal(await to(4), 'done');
            strict_1.default.equal(await agreedEnd(), (0, proof_world_js_1.at)(y.d(4)));
        });
        await t.test('S18 the end of the hire is the end of its booking, and never another', async () => {
            const y = await scenario();
            const one = await y.booked(alder, y.p1, y.d(1), y.d(4));
            await y.booked(cedar, y.p1, y.d(7), y.d(9));
            const ends = (n) => (0, proof_hire_stock_js_1.refusal)(w.edit(proof_hire_stock_js_1.HIRE, one.id, { ends_at: (0, proof_world_js_1.when)(y.d(n)) }));
            strict_1.default.match(await ends(9), /MODULE_BOOKED_DATE_KEPT “Ends at” is also the end of this record's booking \(Pump\).*cancel the booking, change the dates here and hold Pump again\./u);
            await y.go(1);
            await one.out();
            strict_1.default.match(await ends(9), /Pump is handed over already, so what counts now is when it really comes back: record that with Return\./u);
            // The other fields of the hire can still be written.
            await w.edit(proof_hire_stock_js_1.HIRE, one.id, { name: 'Alder, June' });
            const { values } = await w.world.read(proof_hire_stock_js_1.HIRE, one.id);
            const end = values[`${proof_world_js_1.N}field.${proof_hire_stock_js_1.HIRE}_ends_at`];
            const { rows } = await w.pool.query('SELECT upper(agreed_interval) AS "end" FROM platform.booking_commitments WHERE booking_id=$1', [one.booking().bookingId]);
            strict_1.default.equal(rows[0].end.getTime(), (0, proof_world_js_1.at)(y.d(4)));
            strict_1.default.equal(Date.parse(end.instant), (0, proof_world_js_1.at)(y.d(4)));
            // Once it is back, the dates are the hire's own again.
            await y.go(5);
            await one.back();
            strict_1.default.equal(await ends(3), 'done');
        });
        await t.test('S19 calling a booking off', async () => {
            const y = await scenario();
            const one = await y.booked(alder, y.p1, y.d(1), y.d(3));
            const job = await w.create(proof_hire_stock_js_1.JOB, { name: 'Deliver' }, { hire: one.id });
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(one.move('back_to_draft')), /MODULE_MOVE_BOOKINGS_OPEN .*Pump \(confirmed\)\. Cancel or return the booking first/u);
            await one.cancel();
            await one.move('back_to_draft');
            strict_1.default.equal(await y.pieces(), '3/0');
            // The unused delivery job is not called off by it; a person does that.
            strict_1.default.equal(await w.state(proof_hire_stock_js_1.JOB, job), 'planned');
            await w.move(proof_hire_stock_js_1.JOB, job, 'call_off');
            const out = await y.booked(birk, y.p2, y.d(1), y.d(3));
            await y.go(1);
            await out.out();
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(out.move('back_to_draft')), /Pump \(in use\).*a booking in use is returned, not cancelled/u);
            await one.move('agree');
            const again = await y.booked(alder, y.p1, y.d(2), y.d(3));
            strict_1.default.ok(again.id);
        });
        await t.test('S21 a delivery job may hand over a pump that is stock (run in hire-right-delivery)', () => {
            const made = (0, index_js_1.applyCustomizationPatches)(w.authored(), [
                proof_hire_stock_js_1.deliveredHandsOver.draft({}),
            ]);
            strict_1.default.equal(made.status, 'applied', JSON.stringify(made).slice(0, 900));
        });
        await t.test('S22 to S26: a hire has a button that corrects, takes back or stops the rent only once its owner adds it (run in proof2-hire-stock)', () => {
            const made = w.authored().operations.flatMap((operation) => operation.booking?.operation ?? []);
            strict_1.default.deepEqual([...new Set(made)].sort(), [
                'cancel',
                'changeInterval',
                'confirm',
                'hold',
                'return',
                'start',
                'swap',
            ]);
        });
        await t.test('S27 and S28 exchange, then the check, then the repair, then the bill', async () => {
            const y = await scenario();
            const one = await y.booked(alder, y.p1, y.d(1), y.d(11));
            await y.go(1);
            await one.out();
            await y.go(5);
            const [check, ...more] = await opened(proof_hire_stock_js_1.CHECK, () => one.exchange(y.p2));
            strict_1.default.ok(check && !more.length, 'the exchange opens one check');
            strict_1.default.equal(await y.pieces(), '2/1');
            strict_1.default.deepEqual([await state(y.p1), await state(y.p2)], ['in_check', 'available']);
            const next = await agreed(y, cedar, 12, 13);
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(next.hold(y.p1)), BLOCKED);
            // Two points, one of them failed: a repair opens with that one.
            const points = [];
            for (const point of ['Seal', 'Hose'])
                points.push(await w.create(`${proof_hire_stock_js_1.CHECK}_lines`, { line_number: String(points.length + 1), point }, { parent: check }));
            await w.move(`${proof_hire_stock_js_1.CHECK}_lines`, points[0], 'failed');
            await w.move(`${proof_hire_stock_js_1.CHECK}_lines`, points[1], 'good');
            await w.edit(proof_hire_stock_js_1.CHECK, check, { damage: true, note: 'Seal torn' });
            const [repair] = await opened(proof_hire_stock_js_1.REPAIR, () => w.move(proof_hire_stock_js_1.CHECK, check, 'damaged'));
            const findings = await w.world.list(`${proof_world_js_1.N}query.${proof_hire_stock_js_1.REPAIR}_lines_list`, {
                parentScope: {
                    recordId: repair,
                    relationId: `${proof_world_js_1.N}relation.${proof_hire_stock_js_1.REPAIR}_lines_parent`,
                },
            });
            strict_1.default.deepEqual(findings.map((f) => f.values[`${proof_world_js_1.N}field.${proof_hire_stock_js_1.REPAIR}_lines_finding`]), ['Seal']);
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(next.hold(y.p1)), BLOCKED);
            await w.move(proof_hire_stock_js_1.REPAIR, repair, 'finish');
            strict_1.default.equal(await state(y.p1), 'available');
            // Exchanged again, for the third; one bill for the whole hire.
            await y.go(7);
            await one.exchange(y.p3);
            await y.go(11);
            await one.back();
            strict_1.default.equal(await y.pieces(), '3/0');
            for (let press = 0; press < 2; press += 1)
                strict_1.default.equal(await one.generate(), 'succeeded');
            strict_1.default.deepEqual(await one.amounts(), ['600.00']);
        });
        await t.test('S28 a check that finds the pump in order', async () => {
            const y = await scenario();
            const one = await y.booked(alder, y.p1, y.d(1), y.d(3));
            await y.go(1);
            await one.out();
            await y.go(3);
            const [check] = await opened(proof_hire_stock_js_1.CHECK, () => one.back());
            strict_1.default.equal(await y.pieces(), '3/0');
            const next = await agreed(y, birk, 4, 5);
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(next.hold(y.p1)), BLOCKED);
            await w.move(proof_hire_stock_js_1.CHECK, check, 'in_order');
            await next.hold(y.p1);
        });
        await t.test('S29 closing: refused while the pump is out', async () => {
            const y = await scenario();
            const one = await y.booked(alder, y.p1, y.d(1), y.d(3));
            await y.go(1);
            await one.out();
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(one.move('close')), /MODULE_MOVE_BOOKINGS_OPEN .*Pump \(in use\)/u);
            await y.go(3);
            await one.back();
            await one.move('close');
            await one.move('reopen');
            strict_1.default.equal(await w.state(proof_hire_stock_js_1.HIRE, one.id), 'agreed');
        });
        await t.test('TODAY WRONG S29: a lost pump that is written off stays in stock, 2/1, expected 2/0; its hire cannot be closed without a return, expected closed', async () => {
            // Written off by hand on the pump's own page: this company has no “Report
            // lost” list, whose action (LOST-UNIT-2) does take the unit out of stock.
            // By the real clock: an adjustment of stock is recorded when it is made.
            const y = await (0, proof_hire_stock_js_1.stocked)(w, { code: '-W', since: iso(day(-6)) });
            await w.clock(day(-6, '10:00'));
            const one = await y.booked(alder, y.p1, day(-3), day(-1));
            await w.clock(Date.now());
            await one.out(iso(day(-3)));
            await w.move(proof_hire_stock_js_1.PUMP, y.p1, 'report_lost');
            await w.move(proof_hire_stock_js_1.PUMP, y.p1, 'write_off');
            strict_1.default.equal(await state(y.p1), 'written_off');
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(one.move('close')), /MODULE_MOVE_BOOKINGS_OPEN .*Pump \(in use\)/u);
            // Written off as a pump; the stock still says it is with customers.
            strict_1.default.equal(await y.pieces(), '2/1');
            // Nor does a write-off of the stock itself take it out.
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(y.writtenOff('1')), /INVENTORY_STOCK_BOOKED.*is out with somebody on a booking, so it is not free to take\. Nothing was moved\. Return it or cancel its booking first/u);
            strict_1.default.equal(await y.pieces(), '2/1');
            // The same write-off of a pump nobody has goes through.
            await y.writtenOff('1', y.depot);
            strict_1.default.equal(await y.pieces(), '1/1');
        });
        await t.test('S30 lost at the customer, and found again', async () => {
            const y = await scenario();
            const one = await y.booked(alder, y.p1, y.d(1), y.d(9));
            await y.go(1);
            await one.out();
            await y.go(3);
            await w.move(proof_hire_stock_js_1.PUMP, y.p1, 'report_lost');
            const next = await agreed(y, birk, 10, 11);
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(next.hold(y.p1)), BLOCKED);
            // The rent runs on until it is back.
            await w.move(proof_hire_stock_js_1.PUMP, y.p1, 'found_again');
            await y.go(4);
            const [check] = await opened(proof_hire_stock_js_1.CHECK, () => one.back());
            strict_1.default.equal(await one.generate(), 'succeeded');
            strict_1.default.deepEqual(await one.amounts(), ['270.00']);
            await w.move(proof_hire_stock_js_1.CHECK, check, 'in_order');
            await next.hold(y.p1);
        });
        await t.test('S44 removing a hire', async () => {
            const y = await scenario();
            const empty = await y.hire(alder, y.d(1), y.d(2));
            const { values, revision } = await w.world.read(proof_hire_stock_js_1.HIRE, empty.id);
            strict_1.default.equal(await remove(proof_hire_stock_js_1.HIRE, empty.id), 'succeeded');
            strict_1.default.equal(await w.tried(`${proof_hire_stock_js_1.HIRE}_restore`, {
                recordId: empty.id,
                expectedRevision: revision + 1,
            }), 'succeeded');
            strict_1.default.deepEqual((await w.world.read(proof_hire_stock_js_1.HIRE, empty.id)).values, values);
            const one = await y.booked(alder, y.p1, y.d(1), y.d(3));
            const said = { booked: await remove(proof_hire_stock_js_1.HIRE, one.id) };
            await y.go(1);
            await one.out();
            said.out = await remove(proof_hire_stock_js_1.HIRE, one.id);
            await y.go(3);
            await one.back();
            said.returned = await remove(proof_hire_stock_js_1.HIRE, one.id);
            await one.generate();
            said.drafted = await remove(proof_hire_stock_js_1.HIRE, one.id);
            await one.move('close');
            said.closed = await remove(proof_hire_stock_js_1.HIRE, one.id);
            const why = [
                ['booked', /^MODULE_ARCHIVE_BOOKED .*Cancel the booking first/u],
                ['out', /^MODULE_ARCHIVE_BOOKED .*still out\. Return it first/u],
                ['returned', /^MODULE_ARCHIVE_RESTRICTED /u],
                ['drafted', /^MODULE_ARCHIVE_RESTRICTED /u],
                ['closed', /^MODULE_ARCHIVE_RESTRICTED /u],
            ];
            for (const [when, reason] of why)
                strict_1.default.match(String(said[when]), reason);
            // What a person reads: which kinds of record are in the way, by name.
            strict_1.default.match(await pressed(proof_hire_stock_js_1.HIRE, one.id, 'archive'), /This record is still used by: .+\. Archive those first\./u);
            for (const [when, answer] of Object.entries(said))
                strict_1.default.notEqual(answer, 'succeeded', `removed while ${when}`);
        });
    });
});
