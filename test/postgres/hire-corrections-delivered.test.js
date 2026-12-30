"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-278 (estimate 376 s)
/**
 * HIRE-CORRECT-1 beside DELIVER-UNIT-1: a delivery put a unit that is stock out
 * by mistake, and that is taken back. The delivery that really takes it later,
 * and the pickup that brings it back, move it as the booking's own buttons do:
 * once each, on a way out of its own.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_slot_corrections_js_1 = require("../../packages/customization/src/booking-slot-corrections.js");
const delivered_unit_fixture_js_1 = require("../helpers/delivered-unit-fixture.js");
const delivered_unit_world_js_1 = require("../helpers/delivered-unit-world.js");
const hire_correct_world_js_1 = require("../helpers/hire-correct-world.js");
const unit_stock_fixture_js_1 = require("../helpers/unit-stock-fixture.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
const SLOT = 'northstar.app:slot.custom_visit_rental';
const release = () => {
    const authored = (0, delivered_unit_fixture_js_1.deliveredUnitAuthored)();
    const { choices } = (0, booking_slot_corrections_js_1.slotCorrectionsMember)(SLOT, true);
    strict_1.default.equal((0, booking_slot_corrections_js_1.applySlotCorrections)(authored, SLOT, choices, 'Rental unit'), null);
    return (0, unit_stock_fixture_js_1.unitStockRelease)(authored);
};
(0, node_test_1.test)('delivered by mistake and taken back: the next delivery and its pickup move the unit once each, and stock says what the hire says', async () => {
    await (0, agent_world_js_1.withAgentWorlds)('hire-corrections-delivered', async (worlds) => {
        const world = await worlds.fresh('hire-corrections-delivered', release());
        const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
        try {
            const u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin);
            const j = (0, delivered_unit_world_js_1.jobsWorld)(world, admin);
            const { correct, last } = (0, hire_correct_world_js_1.corrector)(world, 'custom_visit', 'rental');
            const s = await u.stockedUnit();
            const v = await u.confirmedVisit(s.unit);
            const wrong = await j.job('delivery', v.visit);
            strict_1.default.equal((await wrong.press()).outcome, 'succeeded');
            strict_1.default.deepEqual(await u.sides(s), [0, 1]);
            await correct(v.visit, { takeBack: true });
            strict_1.default.equal((await u.booked(v.bookingId)).state, 'confirmed');
            strict_1.default.deepEqual(await u.sides(s), [1, 0], 'it is on its shelf again');
            const real = await j.job('delivery', v.visit);
            const review = await real.review();
            const [line] = review.review.lines;
            strict_1.default.equal(line.outcome, 'handOver', JSON.stringify(line));
            strict_1.default.deepEqual([line.stock.from.recordId, line.stock.to.recordId], [s.from, s.out]);
            const key = crypto.randomUUID();
            strict_1.default.equal((await real.confirm(review, key)).outcome, 'succeeded');
            strict_1.default.deepEqual(await u.sides(s), [0, 1], 'it did not leave stock');
            // The same press again moves nothing.
            await real.confirm(review, key).catch(() => undefined);
            strict_1.default.deepEqual(await u.sides(s), [0, 1], 'it left twice');
            strict_1.default.equal((await last(v.visit)).state, 'inUse');
            // That one is taken back too, and the booking's own button goes on.
            await correct(v.visit, { takeBack: true });
            strict_1.default.deepEqual(await u.sides(s), [1, 0]);
            const third = await j.job('delivery', v.visit);
            strict_1.default.equal((await third.press()).outcome, 'succeeded');
            strict_1.default.deepEqual(await u.sides(s), [0, 1]);
            const pickup = await j.job('pickup', v.visit);
            strict_1.default.equal((await pickup.press()).outcome, 'succeeded');
            strict_1.default.equal((await u.booked(v.bookingId)).state, 'returned');
            strict_1.default.deepEqual(await u.sides(s), [1, 0], 'it did not come back');
            // Three times out, three times back, and nothing else.
            const left = (await u.transfers(v.bookingId)).filter(({ effect, location }) => effect === 'transferOut' && location === s.from);
            strict_1.default.equal(left.length, 3);
        }
        finally {
            await admin.end();
            await world.close();
        }
    });
});
