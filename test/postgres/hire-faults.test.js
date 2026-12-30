"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-352 (estimate 330 s)
/**
 * HIRE-FAULTS-2 (PROOF-2, HIRE S23): a hand-over that was taken back is
 * recorded again after the agreed hours are over. The clock marks such a
 * booking one step before the hand-over, whichever of the two comes first.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const hire_faults_world_js_1 = require("../helpers/hire-faults-world.js");
const proof_hire_stock_js_1 = require("../helpers/proof-hire-stock.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
(0, node_test_1.default)('taken back, and out again after the agreed end', { timeout: 900_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('hire-faults', hire_faults_world_js_1.FAULT_STEPS, async (w) => {
        await w.books();
        const alder = await w.party('Alder');
        const birk = await w.party('Birk');
        const s = await (0, hire_faults_world_js_1.lateHires)(w);
        const { d } = s;
        const holder = await (await s.pumps()).booked(birk, (await s.pumps()).p1, d(1), d(2));
        await w.publish(proof_hire_stock_js_1.HIRE, holder.id, 'Hire rate', {
            day: '90',
            week: '330',
            fourWeek: '840',
        });
        await t.test('S23 the clock marks it in the same press: 2/1, then 3/0 and 270.00', async () => {
            const y = await s.pumps();
            const one = await y.booked(alder, y.p1);
            const page = await s.takenBack(one);
            strict_1.default.equal(await y.pieces(), '3/0');
            strict_1.default.equal((await s.bookingOf(one.id)).state, 'confirmed');
            await s.press(one, d(1), page);
            strict_1.default.equal(await y.pieces(), '2/1');
            strict_1.default.equal((await s.bookingOf(one.id)).state, 'inUse');
            await s.back(one, d(4));
            strict_1.default.equal(await y.pieces(), '3/0');
            await s.billed(one, ['270.00']);
        });
        await t.test('the clock marked it before the page was read: rent from the time typed, 180.00', async () => {
            const y = await s.pumps();
            const one = await y.booked(alder, y.p1);
            await s.takenBack(one);
            await s.sweep();
            strict_1.default.equal((await s.bookingOf(one.id)).state, 'noShow');
            await s.press(one, d(2), await s.read(one.id));
            strict_1.default.equal(await y.pieces(), '2/1');
            await s.back(one, d(4));
            await s.billed(one, ['180.00']);
        });
        await t.test('the clock marked it between the page and the press: 2/1', async () => {
            const y = await s.pumps();
            const one = await y.booked(alder, y.p1);
            const page = await s.takenBack(one);
            await s.sweep();
            await s.press(one, d(1), page);
            strict_1.default.equal(await y.pieces(), '2/1');
        });
        await t.test('taken back twice, out a third time: 2/1', async () => {
            const y = await s.pumps();
            const one = await y.booked(alder, y.p1);
            await s.press(one, d(1), await s.takenBack(one));
            await s.neverHappened(one.id);
            strict_1.default.equal(await y.pieces(), '3/0');
            await s.press(one, d(3), await s.read(one.id));
            strict_1.default.equal(await y.pieces(), '2/1');
            await s.back(one, d(4));
            await s.billed(one, ['90.00']);
        });
        await t.test('exchanged after it was taken back: the other pump goes out', async () => {
            const y = await s.pumps();
            const one = await y.booked(alder, y.p1, d(1), d(8));
            await s.takenBack(one);
            await one.step('exchange', {
                ...(await s.read(one.id)),
                replacementResourceId: y.p2,
                reason: 'It broke',
            }, y.p2);
            const page = await s.read(one.id);
            await w.clock(d(9));
            await s.press(one, d(3), page);
            strict_1.default.equal(await y.pieces(), '2/1');
            await s.back(one, d(4));
            strict_1.default.equal(await y.pieces(), '3/0');
            await s.billed(one, ['90.00']);
            await w.clock(Date.now());
        });
        await t.test('really out before the time that was taken back: 270.00', async () => {
            for (const settled of [false, true]) {
                const y = await s.pumps();
                const one = await y.booked(alder, y.p1);
                await s.takenBack(one, d(2));
                if (settled)
                    await s.sweep();
                await s.press(one, d(1), await s.read(one.id));
                strict_1.default.equal(await y.pieces(), '2/1');
                await s.back(one, d(4));
                strict_1.default.equal(await y.pieces(), '3/0');
                await s.billed(one, ['270.00']);
            }
        });
        await t.test('the same press sent twice moves the pump once, also another pump after an exchange', async () => {
            for (const exchanged of [false, true]) {
                const y = await s.pumps();
                const one = await y.booked(alder, y.p1, d(1), d(exchanged ? 8 : 4));
                await s.takenBack(one);
                if (exchanged) {
                    await one.step('exchange', {
                        ...(await s.read(one.id)),
                        replacementResourceId: y.p2,
                        reason: 'It broke',
                    }, y.p2);
                    await w.clock(d(9));
                }
                const [first, second] = await s.pressTwice(one, d(3), await s.read(one.id));
                strict_1.default.deepEqual(second, first);
                strict_1.default.equal(await y.pieces(), '2/1');
                await s.back(one, d(4));
                strict_1.default.equal(await y.pieces(), '3/0');
                await s.billed(one, ['90.00']);
                await w.clock(Date.now());
            }
        });
        await t.test('it was down before the take-back: that goes with it, 270.00', async () => {
            const y = await s.pumps();
            const one = await y.booked(alder, y.p1);
            await one.out((0, hire_faults_world_js_1.iso)(d(1)));
            await s.pauses.down({ recordId: one.id }, (0, hire_faults_world_js_1.iso)(d(2)), (0, hire_faults_world_js_1.iso)(d(3)));
            await s.neverHappened(one.id);
            strict_1.default.equal(await y.pieces(), '3/0');
            await s.press(one, d(1), await s.read(one.id));
            strict_1.default.equal(await y.pieces(), '2/1');
            await s.back(one, d(4));
            await s.billed(one, ['270.00']);
        });
        await t.test('exchanged, then a job’s Delivered earlier than what was taken back: 2/1', async () => {
            const y = await s.pumps();
            const one = await y.booked(alder, y.p1, d(1), d(8));
            await s.takenBack(one, d(3));
            await one.step('exchange', {
                ...(await s.read(one.id)),
                replacementResourceId: y.p2,
                reason: 'It broke',
            }, y.p2);
            await s.delivered(one.id, d(2));
            strict_1.default.equal(await y.pieces(), '2/1');
        });
        await t.test('a job’s Delivered does the same: 2/1', async () => {
            const y = await s.pumps();
            const one = await y.booked(alder, y.p1);
            await s.takenBack(one);
            await s.delivered(one.id, d(1));
            strict_1.default.equal(await y.pieces(), '2/1');
        });
        await t.test('a job’s Delivered before the time that was taken back', async () => {
            const y = await s.pumps();
            const one = await y.booked(alder, y.p1);
            await s.takenBack(one, d(2));
            const review = await s.delivery(one.id, d(1));
            strict_1.default.equal(review.grant, undefined, 'it asks for a yes');
            strict_1.default.match(JSON.stringify(review.review), /booking\.outBeforeTakenBack/u);
            strict_1.default.equal(await y.pieces(), '3/0');
            await s.press(one, d(1), await s.read(one.id));
            strict_1.default.equal(await y.pieces(), '2/1');
        });
        await t.test('refused, and nothing moves: outside the agreed hours, and while another hire had it', async () => {
            const y = await s.pumps();
            const one = await y.booked(alder, y.p1);
            const page = await s.takenBack(one);
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(s.press(one, d(5), page)), /booking\.invalidStart/u);
            strict_1.default.equal(await y.pieces(), '3/0');
            // Booked and out since, by the next customer.
            await w.clock(d(9));
            const other = await y.bookedNow(birk, y.p1, d(10), d(12));
            await w.clock(d(10));
            await other.out();
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(s.press(one, d(1), page)), /booking\.capacityTaken/u);
            strict_1.default.equal(await y.pieces(), '2/1');
            strict_1.default.notEqual((await s.bookingOf(one.id)).state, 'inUse');
            await w.clock(Date.now());
        });
    });
});
