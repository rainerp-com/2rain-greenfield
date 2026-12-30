"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-252 (estimate 395 s)
/**
 * HIRE-RIGHT-1 with DELIVER-UNIT-1 and PAUSE-RENT-1: a delivery written down
 * after the agreed end hands the pump over, the day it did not work is taken
 * off, and the rent is right to the cent. A delivery that is over for good
 * hands nothing over.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const booking_slot_pause_js_1 = require("../../packages/customization/src/booking-slot-pause.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const delivered_unit_world_js_1 = require("../helpers/delivered-unit-world.js");
const pause_steps_js_1 = require("../helpers/pause-steps.js");
const proof_hire_price_js_1 = require("../helpers/proof-hire-price.js");
const proof_hire_stock_js_1 = require("../helpers/proof-hire-stock.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const downTime = {
    name: 'Down time of the pump on a hire',
    draft: (authored) => (0, booking_slot_pause_js_1.draftSlotPause)((0, booking_slot_pause_js_1.slotPauseTargets)(authored), {
        action: 'recordDownTime',
        slotId: proof_hire_stock_js_1.SLOT,
    }),
};
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
(0, node_test_1.default)('a delivery written down late, with down time, is charged to the cent', { timeout: 900_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('hire-right-delivery', [...proof_hire_stock_js_1.STOCK_STEPS, proof_hire_stock_js_1.deliveredHandsOver, downTime], async (w) => {
        await w.books();
        const alder = await w.party('Alder');
        const birk = await w.party('Birk');
        const today = (0, proof_hire_price_js_1.later)(new Date().toISOString().slice(0, 10) + 'T09:00', 0);
        const day = (n, time = '09:00') => (0, proof_hire_price_js_1.later)(today, n).slice(0, 11) + time;
        const iso = (civil) => new Date((0, proof_world_js_1.at)(civil)).toISOString();
        const pauses = (0, pause_steps_js_1.pauseSteps)(w, { local: proof_hire_stock_js_1.HIRE, tools: 'Pump' });
        const runs = (0, delivered_unit_world_js_1.jobsWorld)(w.world, w.pool).runs;
        const stockOf = (code) => (0, proof_hire_stock_js_1.stocked)(w, { code, since: iso(day(-6, '08:00')) });
        const booked = async (y, customer, from, to, pump = y.p1) => {
            await w.clock(day(-6, '08:00'));
            const one = await y.booked(customer, pump, day(from), day(to));
            await w.clock(Date.now());
            return one;
        };
        /** Delivered on the job's own page: reviewed for the time, confirmed. */
        const delivered = async (job, civil) => {
            const operationId = `${proof_world_js_1.N}operation.${proof_hire_stock_js_1.JOB}_action_delivered`;
            const { entry, operationGateway, operationMediation } = w.world.runtime;
            const prepared = await entry.run(manager, (view) => operationGateway.prepareMoveReview(view, operationMediation.issueInvocation(view, 'UI'), operationId, job, agent_world_js_1.COMPANY, undefined, undefined, { at: iso(civil), reason: 'Written down later' }));
            if (!prepared.grant)
                return prepared.review;
            const done = await entry.run(manager, (view) => operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: prepared.input ?? null,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                confirmationGrant: prepared.grant,
            }, operationMediation.issueInvocation(view, 'UI')));
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return prepared.review;
        };
        const current = async (hire) => (await w.pool.query(`SELECT f.booking_id AS id, f.state, f.revision::int
                 FROM platform.booking_commitments f
                 JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
                WHERE o.record_id=$1`, [hire])).rows;
        const holder = await booked(await stockOf('-H'), birk, -6, -5);
        await w.publish(proof_hire_stock_js_1.HIRE, holder.id, 'Hire rate', {
            day: '90',
            week: '330',
            fourWeek: '840',
        });
        for (const settled of [false, true])
            await t.test(`out 3 days and 1 down: 180.00, ${settled ? 'after' : 'before'} the clock settled it`, async () => {
                const y = await stockOf(settled ? '-S' : '-N');
                const one = await booked(y, alder, -6, -2);
                if (settled)
                    await w.pool.query('SELECT platform.booking_sweep_due(128)');
                strict_1.default.equal((await current(one.id))[0].state, settled ? 'noShow' : 'confirmed');
                const job = await w.create(proof_hire_stock_js_1.JOB, { name: 'Bring it' }, { hire: one.id });
                await delivered(job, day(-6));
                strict_1.default.equal(await w.state(proof_hire_stock_js_1.JOB, job), 'done');
                strict_1.default.equal(await y.pieces(), '2/1');
                strict_1.default.deepEqual((await runs(one.id)).map((run) => run.outcome), ['handedOver']);
                const on = { recordId: one.id };
                await pauses.down(on, iso(day(-5)), iso(day(-4)));
                const [use] = await current(one.id);
                const back = await w.world.runtime.entry.run(manager, (view) => w.world.runtime.operationGateway.previewUnitStock(view, `${proof_world_js_1.N}operation.${proof_hire_stock_js_1.HIRE}_pump_return`, one.id, use.id, agent_world_js_1.COMPANY));
                await w.press(`${proof_hire_stock_js_1.HIRE}_pump_return`, await w.onRecord(proof_hire_stock_js_1.HIRE, one.id, {
                    bookingId: use.id,
                    bookingRevision: use.revision,
                    effectiveAt: iso(day(-3)),
                    reason: 'Written down later',
                    ...back?.arguments,
                }));
                strict_1.default.equal(await y.pieces(), '3/0');
                // Out 3 days at 90.00, one of them down.
                for (const press of [1, 2]) {
                    strict_1.default.equal(await one.generate(), 'succeeded');
                    strict_1.default.deepEqual(await one.amounts(), ['180.00'], `press ${String(press)}`);
                }
            });
        await t.test('the pump was with another customer since: nothing is handed over', async () => {
            const y = await stockOf('-A');
            const one = await booked(y, alder, -6, -5);
            const next = await booked(y, birk, -4, 3);
            await next.out(iso(day(-4)));
            const job = await w.create(proof_hire_stock_js_1.JOB, { name: 'Bring it' }, { hire: one.id });
            const pieces = await y.pieces();
            const said = await delivered(job, day(-6)).then((review) => JSON.stringify(review), (error) => JSON.stringify(error.details));
            strict_1.default.match(said, /"engineCode":"booking\.capacityTaken"/u);
            strict_1.default.equal(await w.state(proof_hire_stock_js_1.JOB, job), 'planned');
            strict_1.default.equal(await y.pieces(), pieces);
        });
    });
});
