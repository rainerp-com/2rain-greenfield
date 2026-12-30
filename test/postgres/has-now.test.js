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
// postgres-suite: postgres-484 (estimate 273 s)
/**
 * HAS-NOW-1 on PostgreSQL: one place says who has what now, whichever block
 * handed it over, and a record does not finish while it still has something a
 * person can give back.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importStar(require("node:test"));
const booking_edges_exchange_js_1 = require("../helpers/booking-edges-exchange.js");
const has_now_world_js_1 = require("../helpers/has-now-world.js");
const pool_of_one_js_1 = require("../helpers/pool-of-one.js");
let opened;
const shared = () => (opened ??= (0, has_now_world_js_1.hasNowWorld)('has-now'));
(0, node_test_1.after)(async () => {
    await (await opened)?.close().catch(() => undefined);
});
const NOBODY = { who: [], has: [], waiting: 0, zone: 'America/Edmonton' };
const refusal = async (run) => run.then(() => null, (error) => error);
(0, node_test_1.default)('a booking hands over and takes back: one answer, since when, until when, and who waits', async () => {
    const w = await shared();
    const unit = await w.trailer();
    strict_1.default.deepEqual(await w.now(has_now_world_js_1.TRAILER, unit), NOBODY);
    const hire = await (0, booking_edges_exchange_js_1.booked)(w, has_now_world_js_1.HIRE, 'Hire booked', unit);
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, unit)), []);
    strict_1.default.equal((await w.now(has_now_world_js_1.TRAILER, unit)).waiting, 1);
    await hire.handOver();
    const out = await w.now(has_now_world_js_1.TRAILER, unit);
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(out), [['booking', hire.id]], 'the hand-over is not in the one answer');
    const engine = await w.admin.query(`SELECT u.effective_start AS since, upper(f.agreed_interval) AS until
       FROM platform.booking_commitments f JOIN platform.booking_use_revisions u USING (tenant_id, environment_id, booking_id)
       JOIN platform.booking_resources d ON d.resource_key = f.resource_key
      WHERE d.record_id = $1 AND f.state = 'inUse' AND u.evidence_kind = 'use'`, [unit]);
    const at = (value) => new Date(value).getTime();
    strict_1.default.equal(at(out.who[0].since), at(engine.rows[0].since));
    strict_1.default.equal(at(out.who[0].until), at(engine.rows[0].until));
    // The holder's side of the same row, and nobody else in line.
    strict_1.default.deepEqual((await w.now(has_now_world_js_1.HIRE, hire.id)).has, out.who);
    strict_1.default.equal(out.waiting, 0);
    await hire.giveBack();
    strict_1.default.deepEqual(await w.now(has_now_world_js_1.TRAILER, unit), NOBODY);
});
(0, node_test_1.default)('given back by one block it is not free while another block still has it', async () => {
    const w = await shared();
    const unit = await w.trailer();
    const hire = await (0, booking_edges_exchange_js_1.booked)(w, has_now_world_js_1.HIRE, 'Hire both', unit);
    await hire.handOver();
    await hire.act('start');
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, unit)), [
        ['booking', hire.id],
        ['step', hire.id],
    ], 'what one of the two blocks handed over is missing from the one answer');
    await hire.giveBack();
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, unit)), [['step', hire.id]], 'the unit reads as free while the hire still has it');
    strict_1.default.equal(await w.state(has_now_world_js_1.TRAILER, unit), 'out');
    await hire.act('end');
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, unit)), []);
    strict_1.default.equal(await w.state(has_now_world_js_1.TRAILER, unit), 'available');
});
(0, node_test_1.default)('an exchange passes it on in both blocks at once', async () => {
    const w = await shared();
    const [first, other] = [await w.trailer(), await w.trailer()];
    const hire = await (0, booking_edges_exchange_js_1.booked)(w, has_now_world_js_1.HIRE, 'Hire exchanged', first);
    await hire.handOver();
    await hire.act('start');
    await hire.exchange(other);
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, first)), []);
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, other)).sort(), [
        ['booking', hire.id],
        ['exchange', hire.id],
    ], 'the unit that went out is not the one the hire has');
    await hire.giveBack();
    await hire.act('end');
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, other)), []);
});
(0, node_test_1.default)('a hire with its unit handed over does not close; returned, it does', async () => {
    const w = await shared();
    const unit = await w.trailer();
    const hire = await (0, booking_edges_exchange_js_1.booked)(w, has_now_world_js_1.HIRE, 'Hire closing', unit);
    // Booked and not handed over: it has nothing, so it may close as before.
    await hire.handOver();
    const refused = await refusal(w.move(has_now_world_js_1.HIRE, hire.id, 'close'));
    strict_1.default.equal(await w.state(has_now_world_js_1.HIRE, hire.id), 'open', 'the hire closed while its unit is out');
    strict_1.default.equal(refused?.code, 'MODULE_MOVE_BOOKINGS_OPEN', String(refused));
    strict_1.default.match(refused.message, /^Close cannot go ahead while this record has an open booking: Loader \(in use\)\. Cancel or return the booking first/u);
    await hire.giveBack();
    await w.move(has_now_world_js_1.HIRE, hire.id, 'close');
    strict_1.default.equal(await w.state(has_now_world_js_1.HIRE, hire.id), 'closed');
    // Ended by the action whose own step brings this unit back: not refused, and
    // the unit is not free before its booking is returned too.
    const next = await (0, booking_edges_exchange_js_1.booked)(w, has_now_world_js_1.HIRE, 'Hire ending', unit);
    await next.handOver();
    await next.act('start');
    await next.act('end');
    strict_1.default.equal(await w.state(has_now_world_js_1.HIRE, next.id), 'closed');
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, unit)), [['booking', next.id]]);
    await next.giveBack();
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, unit)), []);
});
(0, node_test_1.default)('a hire with a running clock does not close or get called off; clocked out, it does', async () => {
    const w = await shared();
    const [hire, other] = [await w.hire(), await w.hire()];
    const { time } = w;
    const entry = await time.clockIn(time.ana, has_now_world_js_1.HIRE, hire);
    const { has } = await w.now(has_now_world_js_1.HIRE, hire);
    strict_1.default.deepEqual(has.map((one) => [one.source, one.held.recordId, one.canEnd]), [['clock', time.ana.worker, true]], 'the running clock is not in the one answer');
    // And from the person's side: which record has them now.
    const { party } = { party: 'party' };
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(party, time.ana.worker)), [
        ['clock', hire],
    ]);
    for (const action of ['close', 'call_off']) {
        const refused = await refusal(w.move(has_now_world_js_1.HIRE, hire, action));
        strict_1.default.equal(await w.state(has_now_world_js_1.HIRE, hire), 'open', 'the hire finished while a clock runs on it');
        strict_1.default.equal(refused?.code, 'MODULE_RECORD_STILL_HAS', String(refused));
        strict_1.default.match(refused.message, /cannot go ahead while someone is still clocked in on this record\. That person presses Clock out first/u);
    }
    await time.clockOut(time.ana, has_now_world_js_1.HIRE, hire, String(entry.entryId), 1);
    strict_1.default.deepEqual((await w.now(has_now_world_js_1.HIRE, hire)).has, []);
    await w.move(has_now_world_js_1.HIRE, hire, 'close');
    strict_1.default.equal(await w.state(has_now_world_js_1.HIRE, hire), 'closed');
    // A person whose account was closed can never stop the clock: no lock-out.
    await time.clockIn(time.ben, has_now_world_js_1.HIRE, other);
    const account = (status) => w.admin.query('UPDATE platform.staff_accounts SET status=$1 WHERE principal_id=$2', [status, time.ben.principal]);
    await account('inactive');
    strict_1.default.equal(await refusal(w.move(has_now_world_js_1.HIRE, other, 'close')), null, 'a clock nobody can stop locks the hire for good');
    await account('active');
    await time.settle();
});
(0, node_test_1.default)('what a step took is given back first where an action does it; where none does, the record still finishes', async () => {
    const w = await shared();
    const unit = await w.trailer();
    const hire = await w.hire(unit);
    await w.step(hire, 'start');
    const refused = await refusal(w.move(has_now_world_js_1.HIRE, hire, 'drop'));
    strict_1.default.equal(await w.state(has_now_world_js_1.HIRE, hire), 'on_hire', 'the hire ended and kept the unit');
    strict_1.default.equal(refused?.code, 'MODULE_RECORD_STILL_HAS', String(refused));
    strict_1.default.equal(refused.message, 'Drop cannot go ahead while this record still has what Start took. Press End first: it gives it back. Nothing was changed.');
    await w.step(hire, 'end');
    strict_1.default.equal(await w.state(has_now_world_js_1.HIRE, hire), 'closed');
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, unit)), []);
    const lent = await w.hire(unit);
    await w.step(lent, 'lend');
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, unit)), [['step', lent]]);
    strict_1.default.equal(await refusal(w.move(has_now_world_js_1.HIRE, lent, 'write_off')), null, 'a record no action of which gives back can never finish');
});
(0, node_test_1.default)('a write that is rolled back leaves no hold', async () => {
    const w = await shared();
    const unit = await w.trailer();
    const hire = await (0, booking_edges_exchange_js_1.booked)(w, has_now_world_js_1.HIRE, 'Hire undone', unit);
    const client = await w.admin.connect();
    try {
        await client.query('BEGIN');
        await client.query(`UPDATE platform.booking_commitments f SET state='inUse', out_quantity=1
         FROM platform.booking_resources d WHERE d.resource_key=f.resource_key AND d.record_id=$1`, [unit]);
        const seen = await client.query("SELECT FROM platform.record_holds WHERE held_id=$1 AND source='booking' AND let_go_at IS NULL", [unit]);
        strict_1.default.equal(seen.rowCount, 1, 'the hand-over wrote no hold');
    }
    finally {
        await client.query('ROLLBACK');
        client.release();
    }
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, unit)), []);
    await hire.cancel();
});
(0, node_test_1.default)('what was out before the migration is read; a step it cannot know stays unknown', async () => {
    const w = await shared();
    const unit = await w.trailer();
    const hire = await (0, booking_edges_exchange_js_1.booked)(w, has_now_world_js_1.HIRE, 'Hire older', unit);
    await hire.handOver();
    const before = await w.now(has_now_world_js_1.TRAILER, unit);
    await w.admin.query('DELETE FROM platform.record_holds WHERE held_id=$1', [
        unit,
    ]);
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, unit)), []);
    // The migration's own statement, as it stands in the file.
    const sql = (0, node_fs_1.readFileSync)('db/migrations/0269_record_has_now.sql', 'utf8');
    const fill = /^INSERT INTO platform\.record_holds [\s\S]*?^ON CONFLICT DO NOTHING;$/mu.exec(sql);
    strict_1.default.ok(fill, 'the migration fills nothing in');
    await w.admin.query(fill[0]);
    await w.admin.query(fill[0]);
    strict_1.default.deepEqual(await w.now(has_now_world_js_1.TRAILER, unit), before);
    // A row nobody closed, as an older program could leave one: the booking says
    // it is over, so the unit is free.
    const heed = (what) => w.admin.query(`ALTER TABLE platform.booking_commitments ${what} TRIGGER record_hold_booking`);
    await heed('DISABLE');
    try {
        await hire.giveBack();
    }
    finally {
        await heed('ENABLE');
    }
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, unit)), [], 'a row whose booking is over still holds the unit');
});
(0, node_test_1.default)('an archived hire lets go of what its step took, and never stops a clock', async () => {
    const w = await shared();
    const { time } = w;
    const unit = await w.trailer();
    const hire = await w.hire(unit);
    await w.step(hire, 'lend');
    const entry = await time.clockIn(time.ana, has_now_world_js_1.HIRE, hire);
    await w.world.invoke(`${has_now_world_js_1.HIRE}_archive`, {
        recordId: hire,
        expectedRevision: (await w.world.read(has_now_world_js_1.HIRE, hire)).revision,
    });
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, unit)), []);
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now('party', time.ana.worker)), [['clock', hire]], 'the archive ended a hold whose clock still runs');
    await time.clockOut(time.ana, has_now_world_js_1.HIRE, hire, String(entry.entryId), 1);
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now('party', time.ana.worker)), []);
});
(0, node_test_1.default)('the pages say who has it; somebody who may not see the bookings learns only that it is held', async () => {
    const w = await shared();
    const unit = await w.trailer();
    const hire = await (0, booking_edges_exchange_js_1.booked)(w, has_now_world_js_1.HIRE, 'Hire on the page', unit);
    strict_1.default.doesNotMatch(await w.page(has_now_world_js_1.TRAILER, unit), /custody:source\.who_has/u);
    await hire.handOver();
    const when = String.raw `\d{4}-\d\d-\d\d \d\d:\d\d`;
    strict_1.default.match(await w.page(has_now_world_js_1.TRAILER, unit), new RegExp(`<h2>Who has it now</h2><div data-known="northstar\\.custody:source\\.who_has"><p[^>]*><a href="[^"]*${hire.id}[^"]*">Hire on the page</a> has it since ${when}, until it is given back \\(agreed until ${when}\\)\\.</p></div></section>`, 'u'));
    strict_1.default.match(await w.page(has_now_world_js_1.HIRE, hire.id), /<h2>What this record has now<\/h2><div data-known="northstar\.custody:source\.still_has"><p[^>]*><a [^>]*>Loader \d+<\/a> since /u);
    await w.without(`${has_now_world_js_1.HIRE}_bookings`, async () => {
        const page = await w.page(has_now_world_js_1.TRAILER, unit);
        const said = /<h2>Who has it now<\/h2>.*?<\/section>/u
            .exec(page)?.[0]
            .replaceAll(/<[^>]*>/gu, ' ')
            .replaceAll(/\s+/gu, ' ')
            .trim();
        strict_1.default.equal(said, 'Who has it now A record that is not shown to you has it.', 'a person who may not see the bookings is told who has the unit');
    });
    await hire.giveBack();
});
(0, node_test_1.default)('two people take one unit at one moment: exactly one gets it', async () => {
    const w = await shared();
    for (let round = 0; round < 3; round += 1) {
        const unit = await w.trailer();
        const answers = await (0, pool_of_one_js_1.pressedTogether)('two hires on one unit', () => [1, 2].map(async (n) => {
            try {
                const hire = await (0, booking_edges_exchange_js_1.booked)(w, has_now_world_js_1.HIRE, `Hire race ${String(n)}`, unit);
                await hire.handOver();
                return hire;
            }
            catch {
                return null;
            }
        }));
        const got = answers.filter((one) => one !== null);
        strict_1.default.equal(got.length, 1, 'two hires got one unit, or none did');
        strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, unit)), [
            ['booking', got[0].id],
        ]);
        await got[0].giveBack();
    }
});
(0, node_test_1.default)('closing against clocking in, and giving back against ending, pressed at one moment: no deadlock, and it all ends', async () => {
    const w = await shared();
    const { time } = w;
    for (let round = 0; round < 4; round += 1) {
        const hire = await w.hire();
        const [closed, clocked] = await (0, pool_of_one_js_1.pressedTogether)('close and clock in', () => [
            refusal(w.move(has_now_world_js_1.HIRE, hire, 'close')),
            refusal(time.clockIn(time.ana, has_now_world_js_1.HIRE, hire)),
        ]);
        for (const answer of [closed, clocked])
            strict_1.default.doesNotMatch(String(answer), /deadlock/iu);
        if (closed !== null)
            strict_1.default.equal(closed.code, 'MODULE_RECORD_STILL_HAS', String(closed));
        await time.settle();
        const unit = await w.trailer();
        const rent = await (0, booking_edges_exchange_js_1.booked)(w, has_now_world_js_1.HIRE, `Hire twice ${String(round)}`, unit);
        await rent.handOver();
        await rent.act('start');
        const answers = await (0, pool_of_one_js_1.pressedTogether)('return and end', () => [
            refusal(rent.giveBack()),
            refusal(rent.act('end')),
        ]);
        for (const answer of answers)
            strict_1.default.doesNotMatch(String(answer), /deadlock/iu);
        if ((await w.now(has_now_world_js_1.TRAILER, unit)).who.some((o) => o.source === 'booking'))
            await rent.giveBack();
        if ((await w.state(has_now_world_js_1.HIRE, rent.id)) === 'on_hire')
            await rent.act('end');
        strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, unit)), []);
        strict_1.default.equal(await w.state(has_now_world_js_1.HIRE, rent.id), 'closed');
    }
});
