"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TAKEN = void 0;
exports.openStock = openStock;
exports.handOverWrong = handOverWrong;
exports.creditedWhole = creditedWhole;
exports.neverLeft = neverLeft;
exports.neverLeftThenOver = neverLeftThenOver;
exports.returnWrong = returnWrong;
exports.rentStops = rentStops;
exports.outOfOrder = outOfOrder;
exports.deliveryJob = deliveryJob;
exports.lostCharge = lostCharge;
exports.twoPumps = twoPumps;
exports.workKept = workKept;
/**
 * PROOF-2, SCENARIOS-HIRE.md: what goes wrong and is put right with pumps that
 * are stock, on PostgreSQL, over the company of `proof2-hire-stock-steps.ts`.
 * Each function is one scenario with three pumps and hires of its own.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:timers/promises");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const hire_corrections_js_1 = require("./hire-corrections.js");
const pause_steps_js_1 = require("./pause-steps.js");
const proof_hire_price_js_1 = require("./proof-hire-price.js");
const proof_hire_stock_js_1 = require("./proof-hire-stock.js");
const proof_world_js_1 = require("./proof-world.js");
const proof2_hire_money_js_1 = require("./proof2-hire-money.js");
const proof2_hire_tasks_js_1 = require("./proof2-hire-tasks.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const ROLE = `${proof_hire_stock_js_1.HIRE}_pump`;
exports.TAKEN = /booking\.(?:noLongerAvailable|capacityTaken)/u;
async function openStock(w, first = 0) {
    await w.books();
    const [alder, birk, cedar] = [
        await w.party('Alder'),
        await w.party('Birk'),
        await w.party('Cedar'),
    ];
    const pauses = (0, pause_steps_js_1.pauseSteps)(w, { local: proof_hire_stock_js_1.HIRE, tools: 'Pump' });
    let set = first;
    /** Three pumps of its own, thirty days after the scenario before. */
    const scenario = async () => {
        const start = (0, proof_hire_price_js_1.later)('2027-06-01T09:00', 30 * set);
        set += 1;
        await w.clock((0, proof_world_js_1.at)(start) - 10 * proof_world_js_1.DAY);
        const y = await (0, proof_hire_stock_js_1.stocked)(w, { code: `-${String(set)}` });
        /** The n-th day of the scenario's month at a time of day. */
        const d = (n, time = '09:00') => (0, proof_hire_price_js_1.later)(start, n - 1).slice(0, 11) + time;
        const go = (n, time) => w.clock(d(n, time));
        return { ...y, d, go };
    };
    {
        const { hire } = await scenario();
        const holder = await hire(alder, '2027-06-01T09:00', '2027-06-02T09:00');
        await w.publish(proof_hire_stock_js_1.HIRE, holder.id, 'Hire rate', {
            day: '90',
            week: '330',
            fourWeek: '840',
        });
    }
    /**
     * The same in the week that has just passed, for what is corrected
     * afterwards: a correction is made today, by the real clock, and stock is put
     * right at the moment a person does it, never at one to come. Day 1 was five
     * days ago.
     */
    const today = (0, proof_hire_price_js_1.later)(new Date().toISOString().slice(0, 10) + 'T09:00', 0);
    let past = first;
    const earlier = async () => {
        const d = (n, time = '09:00') => (0, proof_hire_price_js_1.later)(today, n - 6).slice(0, 11) + time;
        past += 1;
        const y = await (0, proof_hire_stock_js_1.stocked)(w, {
            code: `-E${String(past)}`,
            since: iso(d(0, '06:00')),
        });
        /** A hire of that week, booked before it began; its hand-over and its
         * return are written down today, each with its time. */
        const booked = async (customer, pump, from, to) => {
            await w.clock(d(0, '07:00'));
            const one = await y.booked(customer, pump, from, to);
            await w.clock(Date.now());
            return one;
        };
        /** Another customer has the pump now, really since `from`: handed over
         * today and corrected. */
        const takenSince = async (customer, pump, from) => {
            // The form counts minutes, and stock is never recorded backwards: the
            // hire starts at the next minute, and is waited for.
            const minute = (Math.floor(Date.now() / 60_000) + 1) * 60_000;
            await w.clock(Date.now());
            const one = await y.booked(customer, pump, (0, proof_hire_price_js_1.wall)(minute), d(12));
            await (0, promises_1.setTimeout)(minute + 500 - Date.now());
            await w.clock(Date.now());
            await one.out();
            await corrected(one.id, 'handOver', from);
            return one;
        };
        return { ...y, d, booked, takenSince };
    };
    /** The page of a hire, posted to as a browser does. */
    const on = (id) => ({
        recordId: id,
        post: async (values) => {
            const url = w.urlOf(proof_hire_stock_js_1.HIRE, id);
            const answer = await fetch(url, {
                method: 'POST',
                redirect: 'manual',
                headers: { ...MANAGER.headers, origin: url.origin },
                body: new URLSearchParams(values),
            });
            return { status: answer.status, html: await answer.text() };
        },
    });
    /** One of the three buttons that put a hand-over or a return right: what
     * its review says, and the press. */
    const correct = (id, task, when) => (0, hire_corrections_js_1.put)(on(id), task, when, ROLE);
    /** The same pressed; it must go through. */
    const corrected = async (...given) => {
        const review = await correct(...given);
        const said = await review.press();
        strict_1.default.match(said, /data-task-result|: done/u, `${review.shown.slice(-900)} THEN ${said.slice(-700)}`);
        return review.shown;
    };
    /** The same where it must not: everything the page says. */
    const uncorrected = async (...given) => {
        const review = await correct(...given);
        const said = await review.press().then((text) => text, () => review.shown);
        strict_1.default.doesNotMatch(said, /: done/u, 'it was corrected');
        return said;
    };
    /** A job's move that also moves the pump, at the clock or at an earlier
     * time the person types; what its review says. */
    const jobDone = async (job, action, civil) => {
        const operationId = `${proof_world_js_1.N}operation.${proof_hire_stock_js_1.JOB}_action_${action}`;
        const { entry, operationGateway, operationMediation } = w.world.runtime;
        const prepared = await entry.run(MANAGER, (view) => operationGateway.prepareMoveReview(view, operationMediation.issueInvocation(view, 'UI'), operationId, job, agent_world_js_1.COMPANY, undefined, undefined, ...(civil
            ? [
                {
                    at: new Date((0, proof_world_js_1.at)(civil)).toISOString(),
                    reason: 'Written down later',
                },
            ]
            : [])));
        const review = JSON.stringify(prepared.review ?? prepared);
        if (!prepared.grant)
            return { done: false, review };
        const done = await entry.run(MANAGER, (view) => operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: prepared.input ?? null,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: prepared.grant,
        }, operationMediation.issueInvocation(view, 'UI')));
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return { done: true, review };
    };
    const job = (hire, name, values = {}) => w.create(proof_hire_stock_js_1.JOB, { name, ...values }, { hire });
    /** The rent of a hire, generated; the lines that stand. */
    const billed = async (one, expected, message) => {
        strict_1.default.equal(await one.generate(), 'succeeded', message);
        strict_1.default.deepEqual(await w.amounts(one.id), expected, message);
    };
    const { fee, press, balance, issued, credit } = (0, proof2_hire_tasks_js_1.moneyTasks)(w);
    return {
        w,
        alder,
        birk,
        cedar,
        pauses,
        scenario,
        earlier,
        on,
        correct,
        corrected,
        uncorrected,
        jobDone,
        job,
        billed,
        fee,
        press,
        balance,
        issued,
        credit,
    };
}
const iso = (civil) => new Date((0, proof_world_js_1.at)(civil)).toISOString();
/** S22 the hand-over was typed wrong. */
async function handOverWrong(s) {
    const { w, alder, birk, corrected, uncorrected, billed } = s;
    const y = await s.earlier();
    const one = await y.booked(alder, y.p1, y.d(1), y.d(5));
    await one.out(iso(y.d(1)));
    await one.back(iso(y.d(5)));
    await w.clock(Date.now());
    await billed(one, ['330.00']);
    const said = await corrected(one.id, 'handOver', y.d(2));
    strict_1.default.match(said, /270\.00/u, said);
    await billed(one, ['270.00']);
    strict_1.default.equal(await y.pieces(), '3/0');
    // P-2 was with Birk until the first at 08:00: Alder cannot have had it at 07:00.
    const before = await y.booked(birk, y.p2, y.d(0), y.d(1, '08:00'));
    await before.out(iso(y.d(0)));
    await before.back(iso(y.d(1, '08:00')));
    const after = await y.takenSince(alder, y.p2, y.d(1));
    strict_1.default.match(await uncorrected(after.id, 'handOver', y.d(1, '07:00')), /was out for somebody else then: Hires Hire from .+ Nothing was changed\./u);
    strict_1.default.equal(await y.pieces(), '2/1');
    // Undo: back to the first.
    await corrected(one.id, 'handOver', y.d(1));
    await billed(one, ['330.00']);
    // On an issued invoice: the invoice stays, and what is too much is named.
    const [charge] = await w.charges(one.id);
    strict_1.default.equal(await w.issue(proof_hire_stock_js_1.INVOICE, charge.invoice, y.d(5).slice(0, 10)), 'succeeded');
    strict_1.default.match(await corrected(one.id, 'handOver', y.d(2)), /It costs CAD 270\.00, and CAD 330\.00 stands billed\. That is CAD 60\.00 too much: give a credit for CAD 60\.00 on HI-/u);
    // S38 too: credited once, 270.00 is owed, and nothing more is billed.
    const today = y.d(5).slice(0, 10);
    await s.credit(alder, charge.invoice, '60', today);
    await w.clock(Date.now());
    strict_1.default.equal(await s.balance(proof_hire_stock_js_1.INVOICE, charge.invoice), '270.00');
    await billed(one, ['330.00']);
}
/**
 * S22, S38 as written: 330.00 credited whole, and the next bill is 270.00. Left
 * as billed, the page tells a person to do it by hand; with "Bill it again" at
 * the credit (CREDIT-FREES-1) the button bills it.
 */
async function creditedWhole(s) {
    const { w, alder, corrected, billed } = s;
    const y = await s.earlier();
    const one = await y.booked(alder, y.p1, y.d(1), y.d(5));
    await one.out(iso(y.d(1)));
    await one.back(iso(y.d(5)));
    await w.clock(Date.now());
    await billed(one, ['330.00']);
    const [charge] = await w.charges(one.id);
    const day = y.d(5).slice(0, 10);
    strict_1.default.equal(await w.issue(proof_hire_stock_js_1.INVOICE, charge.invoice, day), 'succeeded');
    await corrected(one.id, 'handOver', y.d(2));
    await s.credit(alder, charge.invoice, '330', day);
    await w.clock(Date.now());
    strict_1.default.equal(await s.balance(proof_hire_stock_js_1.INVOICE, charge.invoice), '0.00');
    strict_1.default.match(await (0, proof2_hire_money_js_1.generateWords)(w, proof_hire_stock_js_1.HIRE, one.id), /No charge bills what was credited again: bill CAD 270\.00 by hand, and write “[0-9A-F]+” in the text of that invoice line, so that it is counted here\./u);
    await billed(one, ['330.00']);
    // CREDIT-FREES-1: "Bill it again" at that credit frees the time, and one
    // press drafts the 270.00 it costs now, once.
    const two = await y.booked(alder, y.p2, y.d(1), y.d(5));
    await two.out(iso(y.d(1)));
    await two.back(iso(y.d(5)));
    await w.clock(Date.now());
    await billed(two, ['330.00']);
    const [wrong] = await w.charges(two.id);
    strict_1.default.equal(await w.issue(proof_hire_stock_js_1.INVOICE, wrong.invoice, day), 'succeeded');
    await corrected(two.id, 'handOver', y.d(2));
    await s.credit(alder, wrong.invoice, '330', day, true, 'bill');
    await w.clock(Date.now());
    strict_1.default.equal(await s.balance(proof_hire_stock_js_1.INVOICE, wrong.invoice), '0.00');
    await billed(two, ['270.00']);
    const [right] = await w.charges(two.id);
    strict_1.default.notEqual(right.invoice, wrong.invoice);
    strict_1.default.equal(await w.issue(proof_hire_stock_js_1.INVOICE, right.invoice, day), 'succeeded');
    await billed(two, ['270.00']);
}
/** S23 it never left. */
async function neverLeft(s) {
    const { w, alder, cedar, corrected, uncorrected } = s;
    const y = await s.earlier();
    const one = await y.booked(alder, y.p1, y.d(1), y.d(9));
    await one.out(iso(y.d(1)));
    strict_1.default.equal(await y.pieces(), '2/1');
    await corrected(one.id, 'never');
    strict_1.default.equal(await y.pieces(), '3/0');
    strict_1.default.match(await one.generate(), /It was never handed over, so there is nothing to charge\./u);
    strict_1.default.deepEqual(await w.amounts(one.id), []);
    // Undo: handed over again, by its booking as it is now.
    await one.step('start', {
        ...(await bookingNow(s, one.id)),
        effectiveAt: iso(y.d(1)),
        reason: 'It did leave',
    });
    strict_1.default.equal(await y.pieces(), '2/1');
    // Exchanged: refused.
    const two = await y.booked(alder, y.p2, y.d(1), y.d(4));
    await two.out(iso(y.d(1)));
    await two.exchange(y.p3, iso(y.d(2)));
    strict_1.default.match(await uncorrected(two.id, 'never'), /came by an exchange, .+An exchange cannot be put right here\. Nothing was changed\./u);
    strict_1.default.equal(await y.pieces(), '1/2');
    // Back already: the return is what never happened, not the hand-over.
    const v = await s.earlier();
    const three = await v.booked(cedar, v.p3, v.d(1), v.d(2));
    await three.out(iso(v.d(1)));
    await three.back(iso(v.d(2)));
    strict_1.default.match((await s.correct(three.id, 'never')).shown, /It has been out since .+ and still is\. Press Return when it comes back\./u);
}
/**
 * S23, the undo once the agreed hours are over: handed over again at its real
 * time, 2/1, and the rent of those days is billed. Cured by HIRE-FAULTS-2.
 */
async function neverLeftThenOver(s) {
    const { alder, corrected, billed } = s;
    const y = await s.earlier();
    const one = await y.booked(alder, y.p1, y.d(1), y.d(4));
    await one.out(iso(y.d(1)));
    await corrected(one.id, 'never');
    strict_1.default.equal(await y.pieces(), '3/0');
    await one.step('start', {
        ...(await bookingNow(s, one.id)),
        effectiveAt: iso(y.d(1)),
        reason: 'It did leave',
    });
    strict_1.default.equal(await y.pieces(), '2/1');
    await one.back(iso(y.d(4)));
    strict_1.default.equal(await y.pieces(), '3/0');
    await billed(one, ['270.00']);
}
const bookingNow = async ({ w }, id) => {
    const { rows } = await w.pool.query(`SELECT f.booking_id AS id, f.revision::int, f.state FROM platform.booking_commitments f
       JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
      WHERE o.record_id=$1`, [id]);
    return { bookingId: rows[0].id, bookingRevision: rows[0].revision };
};
const backNow = async (s, one) => one.step('return', { ...(await bookingNow(s, one.id)), reason: null });
/** S24 the return was typed wrong. */
async function returnWrong(s) {
    const { w, alder, birk, corrected, uncorrected, billed } = s;
    const y = await s.earlier();
    const one = await y.booked(alder, y.p1, y.d(1), y.d(5));
    await one.out(iso(y.d(1)));
    await one.back(iso(y.d(5)));
    await w.clock(Date.now());
    await billed(one, ['330.00']);
    await corrected(one.id, 'back', y.d(4));
    await billed(one, ['270.00']);
    strict_1.default.equal(await y.pieces(), '3/0');
    strict_1.default.match(await uncorrected(one.id, 'back', y.d(0, '10:00')), /would have come back on .+, before it went out on .+\. Nothing was changed\./u);
    // P-1's next hire started on day 5 at 11:00: the first was not back at 12:00.
    await y.takenSince(birk, y.p1, y.d(5, '11:00'));
    strict_1.default.match(await uncorrected(one.id, 'back', y.d(5, '12:00')), /was out for somebody else then: Hires Hire from .+ and still\..+Nothing was changed\./u);
    await billed(one, ['270.00']);
    await corrected(one.id, 'back', y.d(5));
    await billed(one, ['330.00']);
}
/** S25 the rent stops before the pump is back. */
async function rentStops(s) {
    const { w, alder, cedar, pauses, billed, jobDone } = s;
    const y = await s.scenario();
    const one = await y.booked(alder, y.p1, y.d(1), y.d(20));
    const on = { recordId: one.id };
    await y.go(1);
    await one.out();
    await y.go(6);
    // Before the hand-over: refused.
    strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(pauses.stop(on, iso(y.d(0)))), /booking\.inconsistentTimeline/u);
    await pauses.stop(on, iso(y.d(8)));
    const collection = await s.job(one.id, 'Collect');
    await y.go(9);
    strict_1.default.equal(await y.pieces(), '2/1');
    const other = await y.hire(cedar, y.d(9, '10:00'), y.d(11));
    await other.move('agree');
    strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(other.hold(y.p1)), exports.TAKEN);
    await y.go(10);
    const done = await jobDone(collection, 'collected');
    strict_1.default.ok(done.done, done.review);
    strict_1.default.equal(await w.state(proof_hire_stock_js_1.JOB, collection), 'done');
    strict_1.default.equal(await y.pieces(), '3/0');
    await billed(one, ['330.00']);
    await billed(one, ['330.00'], 'pressed again');
    const free = await y.hire(cedar, y.d(10, '10:00'), y.d(11));
    await free.move('agree');
    await free.hold(y.p1);
    // Without a recorded stop the rent ends when it was collected: 9 days.
    const two = await y.booked(alder, y.p2, y.d(11), y.d(20));
    await y.go(11);
    await two.out();
    await y.go(20);
    await jobDone(await s.job(two.id, 'Collect'), 'collected');
    await billed(two, ['510.00']);
    // Collected on day 7, a stop planned for day 8: 6 days, one week.
    const z = await s.scenario();
    const three = await z.booked(alder, z.p3, z.d(1), z.d(20));
    await z.go(1);
    await three.out();
    await z.go(6);
    await pauses.stop({ recordId: three.id }, iso(z.d(8)));
    await z.go(7);
    const early = await jobDone(await s.job(three.id, 'Collect'), 'collected');
    strict_1.default.ok(early.done, early.review);
    await billed(three, ['330.00']);
    // Undo: the stop is taken back before the collection; the rent runs on.
    const four = await z.booked(alder, z.p1, z.d(8), z.d(20));
    await z.go(8);
    await four.out();
    await z.go(10);
    await pauses.stop({ recordId: four.id }, iso(z.d(12)));
    await pauses.step({ recordId: four.id }, 'charge_go_on');
    await z.go(17);
    await jobDone(await s.job(four.id, 'Collect'), 'collected');
    await billed(four, ['510.00']);
}
/** S26 out of order while it is with the customer. */
async function outOfOrder(s) {
    const { alder, pauses, billed } = s;
    const y = await s.scenario();
    const one = await y.booked(alder, y.p1, y.d(1), y.d(11));
    const on = { recordId: one.id };
    await y.go(1);
    await one.out();
    await y.go(5);
    strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(pauses.down(on, iso(y.d(0)))), /booking\.inconsistentTimeline/u);
    strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(pauses.down(on, iso(y.d(6)))), /booking\.effectiveTimeOutsideBound/u);
    await pauses.down(on, iso(y.d(4)));
    await y.go(6);
    // Down and not yet ended: stopped up to now.
    strict_1.default.match(await one.page(), /not charged: unit down \(since /u);
    await y.go(7);
    await pauses.step(on, 'works_again');
    await y.go(11);
    await backNow(s, one);
    await billed(one, ['330.00']);
    const [charge] = await s.w.charges(one.id);
    const [line] = await s.w.linesOf(proof_hire_stock_js_1.INVOICE, charge.invoice);
    strict_1.default.match(String(line.values[`${proof_world_js_1.N}field.${proof_hire_stock_js_1.INVOICE}_lines_item`]), /^3 days not charged: unit down \(/u);
    // Undo: the down time taken back before the bill is issued.
    await pauses.undo(on);
    await billed(one, ['600.00']);
}
/** S21 the delivery job puts the hire out; the collection job takes it back. */
async function deliveryJob(s) {
    const { w, alder, birk, jobDone, billed } = s;
    const y = await s.scenario();
    const one = await y.booked(alder, y.p1, y.d(1), y.d(4));
    const job = await s.job(one.id, 'Bring it');
    await y.go(1, '10:15');
    const done = await jobDone(job, 'delivered');
    for (const id of [y.p1, y.depot])
        strict_1.default.ok(done.review.includes(id));
    strict_1.default.equal(await w.state(proof_hire_stock_js_1.JOB, job), 'done');
    strict_1.default.equal(await y.pieces(), '2/1');
    // The office was first with another one: the job moves no second pump.
    const two = await y.booked(birk, y.p2, y.d(2), y.d(4));
    const late = await s.job(two.id, 'Bring it');
    await y.go(2, '10:00');
    await two.out();
    strict_1.default.equal(await y.pieces(), '1/2');
    await y.go(2, '10:20');
    strict_1.default.notEqual(await w.state(proof_hire_stock_js_1.JOB, late), 'done');
    const again = await jobDone(late, 'delivered');
    strict_1.default.ok(again.done, again.review);
    strict_1.default.equal(await w.state(proof_hire_stock_js_1.JOB, late), 'done');
    strict_1.default.match(again.review, /"outcome":"alreadyOut"/u);
    strict_1.default.match(again.review, /"handedOverAt":"[^"]+T1[67]:00:00\+00:00"/u);
    strict_1.default.equal(await y.pieces(), '1/2');
    await y.go(4, '10:15');
    const back = await jobDone(await s.job(one.id, 'Collect'), 'collected');
    strict_1.default.ok(back.done);
    strict_1.default.equal(await y.pieces(), '2/1');
    await billed(one, ['270.00']);
    void proof_world_js_1.HOUR;
}
/** S30 a charge for a pump that was lost, billed once and credited. */
async function lostCharge(s) {
    const { w, alder, fee, press, issued, credit, balance } = s;
    const y = await s.scenario();
    const one = await y.booked(alder, y.p1, y.d(1), y.d(9));
    await y.go(1);
    await one.out();
    await y.go(3);
    await w.move(proof_hire_stock_js_1.PUMP, y.p1, 'report_lost');
    // Nothing is charged for the pump by itself; a person adds the charge.
    strict_1.default.deepEqual(await press(one.id), []);
    const line = await fee(one.id, 'Pump lost', '1', '4500');
    strict_1.default.deepEqual(await press(one.id), ['4500.00']);
    strict_1.default.deepEqual(await press(one.id), ['4500.00'], 'billed twice');
    const invoice = await issued(one.id, y.d(3).slice(0, 10));
    strict_1.default.equal(await balance(proof_hire_stock_js_1.INVOICE, invoice), '4500.00');
    await y.go(4);
    await credit(alder, invoice, '4500.00', y.d(4).slice(0, 10));
    strict_1.default.equal(await balance(proof_hire_stock_js_1.INVOICE, invoice), '0.00');
    void line;
}
/** S40 two pumps on one order: a hire books one pump at a time. */
async function twoPumps(s) {
    const { alder } = s;
    const y = await s.scenario();
    const one = await y.booked(alder, y.p1, y.d(1), y.d(11));
    strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(one.hold(y.p2, y.d(1), y.d(5))), /booking\.slotOccupied/u);
    strict_1.default.equal(await y.pieces(), '3/0');
}
/** S19 a delivery job with half an hour of recorded work is closed, and kept. */
async function workKept(s) {
    const { w, alder } = s;
    const y = await s.scenario();
    const one = await y.booked(alder, y.p1, y.d(1), y.d(3));
    const job = await s.job(one.id, 'Bring it', { hours_worked: '0.5' });
    await one.cancel();
    await one.move('back_to_draft');
    await w.move(proof_hire_stock_js_1.JOB, job, 'call_off');
    strict_1.default.equal(await w.state(proof_hire_stock_js_1.JOB, job), 'called_off');
    const { values } = await w.world.read(proof_hire_stock_js_1.JOB, job);
    strict_1.default.equal(Number(values[`${proof_world_js_1.N}field.${proof_hire_stock_js_1.JOB}_hours_worked`]), 0.5);
    strict_1.default.equal(await y.pieces(), '3/0');
    strict_1.default.deepEqual(await w.amounts(one.id), []);
}
