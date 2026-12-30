"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-540 (estimate 230 s)
/**
 * COMBINED-BUSINESS-1, operating shard: rental. The combined rental, repair
 * and distribution application (all fifteen publishable changes installed;
 * each is published through review and activation in its own publishing
 * shard, combined-business-publish-*) rents one unit out and back: the quote
 * is approved, accepted and reserved; the tracked Unit booking is held,
 * confirmed, handed over and returned; the order moves Out and Returned. Who
 * approves the quote is named in combined-business-rental-approval. Every
 * step the combined business cannot do through owner-configurable blocks is
 * observed as a named gap (test/helpers/combined-business-gaps.ts), never
 * worked around.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const combined_business_rental_js_1 = require("../helpers/combined-business-rental.js");
const combined_business_world_js_1 = require("../helpers/combined-business-world.js");
(0, node_test_1.default)('the combined business rents a unit out and back', { timeout: 470_000 }, async (t) => {
    const batches = (0, combined_business_world_js_1.combinedBatches)();
    await (0, combined_business_world_js_1.withCombinedBusiness)('combined-rental', { from: batches.length, to: batches.length }, async (w) => {
        const { world, app } = w;
        const observed = new Set();
        const movements = async () => (await world.list((0, arrange_js_1.q)('inventory_movement_list'))).length;
        const startMovements = await movements();
        // G10: no rate-plan binding survives into the combined application.
        strict_1.default.ok(batches
            .flatMap((b) => (b.kind === 'changeSet' ? b.patches : [b]))
            .every((m) => m.kind !== 'bindRatePlan'));
        observed.add('G10-rental-charges');
        const unit = await world.create('custom_equipment', {
            name: 'Excavator 7',
            serial: 'EX-7',
            status: `${agent_world_js_1.NS}:option.custom_equipment_status_ready`,
        });
        const { order, revision, move, viewAs, ask } = await (0, combined_business_rental_js_1.rentalOrder)(w);
        // Approved by whoever may approve, as the installed design says.
        const approvalId = await ask();
        strict_1.default.equal(await viewAs('manager', (view) => app.runtime.recordApprovals.decide(view, approvalId, 'APPROVED', 'Rate and dates checked')), 'decided');
        for (const action of ['approve', 'accept', 'reserve'])
            await move(action, order);
        await t.test('the unit is booked, handed over and returned; the order goes Out and back', async () => {
            const call = async (verb, args) => {
                const r = await world.invoke(`${combined_business_rental_js_1.ORDER}_unit_${verb}`, {
                    recordId: order,
                    expectedRevision: await revision(order),
                    arguments: args,
                }, combined_business_rental_js_1.EMPLOYEE);
                strict_1.default.equal(r.outcome, 'succeeded', JSON.stringify(r));
                return r.capabilityResult;
            };
            // Booked from the next whole minute (a booking cannot start in
            // the past); the hand-over waits for it (it must fall inside the
            // agreed hours). The booking engine reads the database clock.
            const next = Math.ceil(Date.now() / 60_000) * 60_000;
            const from = next - Date.now() < 15_000 ? next + 60_000 : next;
            const held = await call('hold', {
                resourceId: unit.recordId,
                quantity: '1',
                interval: {
                    kind: 'time',
                    start: (0, combined_business_rental_js_1.civil)(new Date(from)),
                    end: (0, combined_business_rental_js_1.civil)(new Date(from + 8 * 3_600_000)),
                },
            });
            strict_1.default.equal(held.state, 'hold');
            const confirmed = await call('confirm', {
                bookingId: held.bookingId,
                bookingRevision: held.revision,
            });
            strict_1.default.equal(confirmed.state, 'confirmed');
            await new Promise((done) => setTimeout(done, Math.max(0, from - Date.now()) + 3_000));
            const out = await call('start', {
                bookingId: held.bookingId,
                bookingRevision: confirmed.revision,
                effectiveAt: new Date(Date.now() - 1_000).toISOString(),
                reason: 'Handed over at the yard',
            });
            strict_1.default.equal(out.state, 'inUse');
            await move('send_out', order);
            const back = await call('return', {
                bookingId: held.bookingId,
                bookingRevision: out.revision,
                reason: null,
            });
            strict_1.default.equal(back.state, 'returned');
            await move('return', order);
            // G12: the unit went out and came back with no stock movement.
            strict_1.default.equal(await movements(), startMovements);
            observed.add('G12-rental-not-stock');
        });
        (0, combined_business_rental_js_1.assertGapsSeen)('postgres/combined-business-rental.test.ts', observed);
    });
});
