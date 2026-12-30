"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-524 (estimate 258 s)
/**
 * HAS-NOW-1, review round 1: whoever is told to give something back first can
 * do it, and every record can finish.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const booking_edges_exchange_js_1 = require("../helpers/booking-edges-exchange.js");
const has_now_world_js_1 = require("../helpers/has-now-world.js");
const pool_of_one_js_1 = require("../helpers/pool-of-one.js");
let opened;
const shared = () => (opened ??= (0, has_now_world_js_1.hasNowWorld)('has-now-finish'));
(0, node_test_1.after)(async () => {
    await (await opened)?.close().catch(() => undefined);
});
const refusal = async (run) => run.then(() => null, (error) => error);
const local = (label) => label.toLowerCase().replaceAll(' ', '_');
/** Actions of a hire without a step; the others are reviewed first. */
const PLAIN = ['drop', 'give_up', 'write_off', 'close'];
const press = (w, hire, action) => PLAIN.includes(action) ? w.move(has_now_world_js_1.HIRE, hire, action) : w.step(hire, action);
/** Presses an action and does what every refusal says, until it is done. */
async function follow(w, hire, action) {
    const pressed = [];
    const refused = await refusal(press(w, hire, action));
    if (!refused)
        return [action];
    const said = /\. (?:Press (.+?) first|First press (.+?), in this order):/u.exec(refused.message);
    strict_1.default.ok(said, refused.message);
    for (const next of (said[1] ?? said[2]).split(', then ')) {
        await press(w, hire, local(next));
        pressed.push(local(next));
    }
    return pressed;
}
(0, node_test_1.default)('two ends that give back one of two units each: neither sends the person to the other', async () => {
    const w = await shared();
    for (const [action, gave, kept] of [
        ['end_with_loader', 0, 1],
        ['end_with_trailer', 1, 0],
    ]) {
        const units = [await w.trailer(), await w.trailer()];
        const hire = await w.hire(units[0], units[1]);
        await w.step(hire, 'start');
        await w.step(hire, 'add_trailer');
        strict_1.default.equal(await w.state(has_now_world_js_1.HIRE, hire), 'both_out');
        strict_1.default.deepEqual(await follow(w, hire, action), [action], 'one end of the record names the other, and the other names it');
        strict_1.default.equal(await w.state(has_now_world_js_1.HIRE, hire), 'closed');
        strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, units[gave])), []);
        // What nobody could give back stays said, on both pages.
        strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, units[kept])), [
            ['step', hire],
        ]);
        strict_1.default.match(await w.page(has_now_world_js_1.HIRE, hire), /source\.still_has">.*Loader \d+/u);
    }
});
(0, node_test_1.default)('an action that gives it back is named also where the end after it moves another record', async () => {
    const w = await shared();
    // Without a job nobody can say whether Close will go through (its step has
    // no record to move): Return can be pressed now, so it is named all the same.
    for (const named of [true, false]) {
        const unit = await w.trailer();
        const rental = await w.rental(unit, named);
        const act = async (action) => w.confirm(has_now_world_js_1.RENTAL, action, await w.review(has_now_world_js_1.RENTAL, rental.id, action));
        await act('start');
        strict_1.default.equal(await w.state(has_now_world_js_1.TRAILER, unit), 'out');
        const refused = await refusal(w.move(has_now_world_js_1.RENTAL, rental.id, 'write_off'));
        strict_1.default.equal(await w.state(has_now_world_js_1.RENTAL, rental.id), 'on_hire', 'the rental ended in silence with its loader out, though Return is there');
        strict_1.default.equal(refused?.message, 'Write off cannot go ahead while this record still has what Start took. Press Return first: it gives it back. Nothing was changed.');
        // Followed: the loader is home, and the job is done where there is one.
        await act('return');
        strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, unit)), []);
        strict_1.default.equal(await w.state(has_now_world_js_1.TRAILER, unit), 'available');
        if (!named)
            continue;
        await act('close');
        strict_1.default.equal(await w.state(has_now_world_js_1.RENTAL, rental.id), 'closed');
        strict_1.default.equal(await w.state(has_now_world_js_1.JOB, rental.job), 'done');
    }
});
(0, node_test_1.default)('two units that come back one after the other: the order is said, and it can be followed', async () => {
    const w = await shared();
    const units = [await w.trailer(), await w.trailer()];
    const hire = await w.hire(units[0], units[1]);
    await w.step(hire, 'start');
    await w.step(hire, 'add_escort');
    strict_1.default.equal((await refusal(w.move(has_now_world_js_1.HIRE, hire, 'give_up')))?.message, 'Give up cannot go ahead while this record still has what Start and Add escort took. First press Unhitch, then Finish, in this order: together they give them back. Nothing was changed.');
    strict_1.default.deepEqual(await follow(w, hire, 'give_up'), ['unhitch', 'finish']);
    strict_1.default.equal(await w.state(has_now_world_js_1.HIRE, hire), 'closed');
    for (const unit of units)
        strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, unit)), []);
});
(0, node_test_1.default)('a unit that is archived since cannot be given back, so nobody is told to', async () => {
    const w = await shared();
    const [first, other] = [await w.trailer(), await w.trailer()];
    const hire = await (0, booking_edges_exchange_js_1.booked)(w, has_now_world_js_1.HIRE, 'Hire archived unit', first);
    await hire.handOver();
    await hire.act('start');
    await hire.exchange(other);
    await hire.giveBack();
    await w.archive(has_now_world_js_1.TRAILER, other);
    // The only action that gives it back cannot read it, and is not offered.
    await refusal(hire.act('end'));
    strict_1.default.equal(await w.state(has_now_world_js_1.HIRE, hire.id), 'on_hire');
    strict_1.default.equal(await refusal(w.move(has_now_world_js_1.HIRE, hire.id, 'drop')), null, 'the record is told to give back a unit no action can read');
    strict_1.default.equal(await w.state(has_now_world_js_1.HIRE, hire.id), 'dropped');
});
(0, node_test_1.default)('a forgotten clock stops nothing and is named; a fresh one stops the finish', async () => {
    const w = await shared();
    const { time } = w;
    const hire = await w.hire();
    const ago = (hours) => new Date(Date.now() - hours * 3_600_000).toISOString();
    await time.clock(ago(11));
    const entry = await time.clockIn(time.ana, has_now_world_js_1.HIRE, hire);
    await time.clock(null);
    const refused = await refusal(w.move(has_now_world_js_1.HIRE, hire, 'close'));
    strict_1.default.equal(refused?.code, 'MODULE_RECORD_STILL_HAS', String(refused));
    await w.admin.query(`ALTER TABLE platform.time_entry_heads DISABLE TRIGGER USER`);
    await w.admin.query(`UPDATE platform.time_entry_heads SET started_at = started_at - interval '2 hours' WHERE entry_id = $1`, [String(entry.entryId)]);
    await w.admin.query(`ALTER TABLE platform.time_entry_heads ENABLE TRIGGER USER`);
    strict_1.default.equal(await refusal(w.move(has_now_world_js_1.HIRE, hire, 'close')), null, 'a clock its person forgot locks the hire');
    strict_1.default.equal(await w.state(has_now_world_js_1.HIRE, hire), 'closed');
    strict_1.default.match(await w.page(has_now_world_js_1.HIRE, hire), /source\.still_has">.*Ana Ruiz worker.* is clocked in since [\d: -]+\. The clock was left running: the hours of this entry need correcting\./u);
    await time.settle();
});
(0, node_test_1.default)('a unit its own design calls lost is not asked back', async () => {
    const w = await shared();
    const unit = await w.trailer();
    const hire = await (0, booking_edges_exchange_js_1.booked)(w, has_now_world_js_1.HIRE, 'Hire lost unit', unit);
    await hire.handOver();
    strict_1.default.equal((await refusal(w.move(has_now_world_js_1.HIRE, hire.id, 'close')))?.code, 'MODULE_MOVE_BOOKINGS_OPEN');
    await w.move(has_now_world_js_1.TRAILER, unit, 'miss');
    strict_1.default.equal(await refusal(w.move(has_now_world_js_1.HIRE, hire.id, 'close')), null, 'a lost unit has to be returned, which never happened, to close the hire');
    // It is said to be out, never that it came back.
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, unit)), [['booking', hire.id]]);
});
/** Whether a statement of this database waits for a lock now. */
const waits = async (w) => {
    for (let n = 0; n < 200; n += 1) {
        const { rowCount } = await w.admin.query(`SELECT FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'
          AND wait_event <> 'advisory' AND usename = 'north_star_runtime'`);
        if (rowCount)
            return true;
        await new Promise((done) => setTimeout(done, 25));
    }
    return false;
};
(0, node_test_1.default)('a clock that started first stops the close, also while its press is under way', async () => {
    const w = await shared();
    const { time } = w;
    const hire = await w.hire();
    const gate = await w.admin.connect();
    try {
        await gate.query('SELECT pg_advisory_lock(4242)');
        await gate.query('UPDATE public.time_test_clock SET gate=true');
        // It stands inside its transaction, the record already locked.
        const clocked = time.clockIn(time.ana, has_now_world_js_1.HIRE, hire);
        clocked.catch(() => undefined);
        for (let n = 0; n < 200; n += 1) {
            const { rowCount } = await gate.query("SELECT FROM pg_stat_activity WHERE datname = current_database() AND wait_event = 'advisory'");
            if (rowCount)
                break;
            await new Promise((done) => setTimeout(done, 25));
        }
        const closed = refusal(w.move(has_now_world_js_1.HIRE, hire, 'close'));
        strict_1.default.ok(await waits(w), 'the close did not wait for the clock');
        await gate.query('SELECT pg_advisory_unlock(4242)');
        await clocked;
        const refused = await closed;
        strict_1.default.equal(await w.state(has_now_world_js_1.HIRE, hire), 'open', 'the hire closed although the clock had started first');
        strict_1.default.equal(refused?.code, 'MODULE_RECORD_STILL_HAS', String(refused));
    }
    finally {
        await gate.query('SELECT pg_advisory_unlock_all()');
        await gate.query('UPDATE public.time_test_clock SET gate=false');
        gate.release();
    }
    await time.settle();
});
(0, node_test_1.default)('a line and its record pressed at one moment: no deadlock, and a line’s unit out stops the close', async () => {
    const w = await shared();
    const lineOf = async (hire) => {
        const unit = await w.trailer();
        return (0, booking_edges_exchange_js_1.booked)(w, has_now_world_js_1.LINE, 'Line', unit, false, {}, await w.line(hire));
    };
    const known = await w.hire();
    const line = await lineOf(known);
    await line.handOver();
    strict_1.default.equal((await refusal(w.move(has_now_world_js_1.HIRE, known, 'close')))?.code, 'MODULE_MOVE_BOOKINGS_OPEN', 'the hire closed while a unit of its line is out');
    await line.giveBack();
    await w.move(has_now_world_js_1.HIRE, known, 'close');
    for (let round = 0; round < 6; round += 1) {
        const hire = await w.hire();
        const both = await lineOf(hire);
        if (round % 2)
            await both.handOver();
        const answers = await (0, pool_of_one_js_1.pressedTogether)('line and header', () => [
            refusal(round % 2 ? both.giveBack() : both.handOver()),
            refusal(w.move(has_now_world_js_1.HIRE, hire, 'close')),
        ]);
        for (const answer of answers)
            strict_1.default.doesNotMatch(String(answer), /deadlock/iu);
        const [, closed] = answers;
        if (closed)
            strict_1.default.equal(closed.code, 'MODULE_MOVE_BOOKINGS_OPEN', String(closed));
        strict_1.default.equal(await w.state(has_now_world_js_1.HIRE, hire), closed ? 'open' : 'closed');
    }
});
