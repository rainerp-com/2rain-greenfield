"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-712 (estimate 420 s)
/**
 * BATCH-277: EXCHANGE-ASKS-1 and KIND-COUNT-1. An exchange takes another one of
 * the kind while nobody asked for it. The last one, which somebody did ask for,
 * is refused where the company chose "stop"; where it chose to be told, it goes
 * and the booking that is short is named. Machines are a test case only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const batch_277_kind_steps_js_1 = require("../helpers/batch-277-kind-steps.js");
const kind_count_world_js_1 = require("../helpers/kind-count-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_js_1 = require("../helpers/several-units.js");
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** The exchange as its page presses it; 'succeeded' or why not. */
const exchange = async (w, y, line, other, reason) => {
    const booked = (await y.live(line, several_units_js_1.SLOT));
    const { entry, operationGateway } = w.world.runtime;
    const moves = await entry.run(manager, (view) => operationGateway.previewUnitStock(view, `${proof_world_js_1.N}operation.${several_units_js_1.UNIT}_pump_exchange`, line, booked.bookingId, agent_world_js_1.COMPANY, other));
    return w.tried(`${several_units_js_1.UNIT}_pump_exchange`, await w.onRecord(several_units_js_1.UNIT, line, {
        bookingId: booked.bookingId,
        bookingRevision: booked.revision,
        replacementResourceId: other,
        reason,
        ...moves?.arguments,
    }));
};
for (const short of ['stop', 'warn'])
    (0, node_test_1.default)(`BATCH-277: an exchange beside what is asked for by kind (${short})`, {
        timeout: 900_000,
    }, () => (0, proof_world_js_1.withProofWorld)(`batch-277-kind-exchange-${short}`, (0, batch_277_kind_steps_js_1.exchangeAsks)(short), async (w) => {
        await w.clock('2027-06-01T09:00');
        const y = await (0, kind_count_world_js_1.kindYard)(w, '', { stocked: '7' });
        for (const pump of y.pumps)
            strict_1.default.equal(await y.belongs('remove', y.kind, pump), 'succeeded');
        const [small, big] = [
            await w.create(batch_277_kind_steps_js_1.SIZE, { name: 'Small' }),
            await w.create(batch_277_kind_steps_js_1.SIZE, { name: 'Big' }),
        ];
        const machine = async (name, size) => {
            const id = await w.create(several_units_js_1.PUMP, { name }, { stock_item: y.item, kept_at: y.depot, out_at: y.out, size });
            strict_1.default.equal(await y.belongs('add', y.kind, id), 'succeeded');
            return id;
        };
        const [s1, s2, s3] = [
            await machine('S-1', small),
            await machine('S-2', small),
            await machine('S-3', small),
        ];
        const large = await w.create(several_units_js_1.PUMP, { name: 'B-1' }, { stock_item: y.item, kept_at: y.depot, out_at: y.out, size: big });
        const [alder, birk] = [
            await y.lineOf('Alder'),
            await y.lineOf('Birk'),
        ];
        await alder.unit.hold(s1);
        await alder.unit.confirm();
        strict_1.default.equal(await birk.asks.hold('1'), 'succeeded');
        strict_1.default.equal(await birk.asks.confirm(), 'succeeded');
        strict_1.default.equal(await y.free(), 1);
        // S-1 breaks: S-2 and S-3 are there, one of them for Birk.
        await w.move(several_units_js_1.PUMP, s1, 'break');
        strict_1.default.equal(await y.free(), 1);
        const { line } = alder.unit;
        strict_1.default.notEqual(await exchange(w, y, line, large, 'It broke'), 'succeeded', 'another size');
        strict_1.default.notEqual(await exchange(w, y, line, s2, null), 'succeeded', 'no reason');
        strict_1.default.equal(await exchange(w, y, line, s2, 'It broke'), 'succeeded');
        strict_1.default.equal(await y.free(), 0);
        strict_1.default.equal(await y.short(y.kind), null);
        // S-2 breaks too: only S-3 is there, and Birk asked for one.
        await w.move(several_units_js_1.PUMP, s2, 'break');
        const last = await exchange(w, y, line, s3, 'It broke too');
        const told = await y.short(y.kind);
        const holder = async () => (await w.pool.query(`SELECT d.record_id::text AS id FROM platform.booking_commitments f
                 JOIN platform.booking_resources d USING (resource_key)
                WHERE f.booking_id=$1`, [(await y.live(line, several_units_js_1.SLOT)).bookingId])).rows[0].id;
        if (short === 'stop') {
            strict_1.default.match(last, /booking\.classCapacityTaken/u);
            strict_1.default.equal(await holder(), s2, 'it moved all the same');
            strict_1.default.equal(told, null);
            strict_1.default.equal(await birk.asks.choose(s3), 'succeeded');
        }
        else {
            strict_1.default.equal(last, 'succeeded');
            strict_1.default.equal(await holder(), s3);
            strict_1.default.deepEqual(told.lines.map(({ by, asked, missing }) => [
                by.recordId,
                asked,
                missing,
            ]), [[birk.unit.line, 1, 1]]);
        }
        strict_1.default.equal(await y.free(), 0);
    }));
