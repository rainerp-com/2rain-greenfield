"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-246 (estimate 398 s)
/**
 * BATCH-266: DELIVER-UNIT-1 beside PAUSE-RENT-1. A unit went out, was marked as
 * down later, and the driver enters a pick-up from before that. The booking
 * refuses it; the page of the job says that the down time stands in the way,
 * and not that the unit went out after that time, which is false.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const booking_slot_pause_js_1 = require("../../packages/customization/src/booking-slot-pause.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const delivered_unit_fixture_js_1 = require("../helpers/delivered-unit-fixture.js");
const delivered_unit_world_js_1 = require("../helpers/delivered-unit-world.js");
const step_posting_world_js_1 = require("../helpers/step-posting-world.js");
const unit_stock_fixture_js_1 = require("../helpers/unit-stock-fixture.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
/** The delivery and pick-up jobs, on a role that also records down time. */
const release = () => (0, unit_stock_fixture_js_1.unitStockRelease)((0, delivered_unit_fixture_js_1.withJobs)((0, unit_stock_fixture_js_1.unitStockDefinition)(true, true, true, [
    (0, booking_slot_pause_js_1.slotPauseMember)(`${agent_world_js_1.NS}:slot.custom_visit_rental`, true),
]), true));
const HOUR = 3_600_000;
const fieldsOf = (html) => {
    const form = /<form (?:(?!<\/form>).)*?name="bookingWhen".*?<\/form>/su.exec(html)?.[0];
    strict_1.default.ok(form, `no form asks for the time: ${(0, step_posting_world_js_1.textOf)(html)}`);
    return Object.fromEntries(Array.from(form.matchAll(/<input[^>]*>/gu), ([input]) => {
        const read = (name) => new RegExp(`\\s${name}="([^"]*)"`, 'u').exec(input)?.[1] ?? '';
        return [read('name'), read('value').replaceAll('&quot;', '"')];
    }));
};
(0, node_test_1.test)('a pick-up entered before the unit was marked as down says so, and does nothing', async () => {
    await (0, agent_world_js_1.withAgentWorlds)('collected-while-down', async (worlds) => {
        const world = await worlds.fresh('collected-down', release());
        const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
        try {
            const u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin);
            const j = (0, delivered_unit_world_js_1.jobsWorld)(world, admin);
            const at = (hours) => new Date(Date.now() + hours * HOUR).toISOString();
            const from = await u.location('Yard');
            const out = await u.location('Out');
            const unit = await u.unitOf(from, out);
            await (0, arrange_js_1.openingStock)(world, u.item, from, '1', at(-60));
            const visit = (await world.create('custom_visit', { name: 'Down' }))
                .recordId;
            const press = async (verb, args) => (await world.invoke(`custom_visit_rental_${verb}`, {
                recordId: visit,
                expectedRevision: (await world.read('custom_visit', visit))
                    .revision,
                arguments: args,
            })).capabilityResult;
            const real = (await admin.query("SELECT pg_get_functiondef('north_star_internal.booking_now()'::regprocedure) AS sql")).rows[0].sql;
            // FIXTURE: only the booking engine's clock is set back, while the hire is
            // held and confirmed: a hold cannot start in the past.
            await admin.query(`CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp()-interval '13 hours' $$`);
            let held;
            try {
                held = await press('hold', {
                    resourceId: unit,
                    quantity: '1',
                    interval: { kind: 'time', start: u.local(-12), end: u.local(24) },
                });
                held = await press('confirm', {
                    bookingId: held.bookingId,
                    bookingRevision: held.revision,
                });
            }
            finally {
                await admin.query(real);
            }
            const delivery = await j.job('delivery', visit);
            await delivery.confirm(await delivery.review({ at: at(-10), reason: 'Pressed at the office' }));
            const booking = await u.booked(held.bookingId);
            await press('down', {
                bookingId: held.bookingId,
                bookingRevision: booking.revision,
                pauseReason: 'serviceInterrupted',
                effectiveAt: at(-3),
                reason: 'The pump stopped',
            });
            const pickup = await j.job('pickup', visit);
            const send = (fields) => {
                const url = `/?surface=${encodeURIComponent(`${agent_world_js_1.NS}:surface.custom_pickup_detail`)}&record=${pickup.recordId}&${encodeURIComponent(`${agent_world_js_1.NS}:parameter.custom_pickup_get_legal_entity_scope`)}=${agent_world_js_1.COMPANY}`;
                const { queryGateway, operationGateway, operationMediation } = world.runtime;
                return world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, url, fields, {
                    queryGateway,
                    operationGateway,
                    operationMediation,
                }));
            };
            const page = await send({
                operationId: delivered_unit_fixture_js_1.pickupCompleteOp,
                recordId: pickup.recordId,
                expectedRevision: String(await pickup.revision()),
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
            });
            const before = await j.written();
            const typed = await send({
                ...fieldsOf(page.html),
                bookingWhen: u.local(-6),
                bookingWhenNote: 'Collected earlier',
                bookingWhenUse: 'yes',
            });
            const answer = /recorded as down/u.test((0, step_posting_world_js_1.textOf)(typed.html))
                ? typed
                : await send(fieldsOf(typed.html));
            const said = (0, step_posting_world_js_1.textOf)(answer.html);
            strict_1.default.match(said, /It is recorded as down since [^,]+, so it cannot have come back before that\. Correct the down time first, or enter a later time\. Nothing was changed\./u);
            strict_1.default.doesNotMatch(said, /went out after that time/u);
            strict_1.default.deepEqual(await j.written(), before, 'something was written');
            strict_1.default.deepEqual([await u.onHand(from), await u.onHand(out)], [0, 1]);
            // From after it, the same press takes the unit back.
            await pickup.confirm(await pickup.review({ at: at(-1), reason: 'Collected' }));
            strict_1.default.deepEqual([await u.onHand(from), await u.onHand(out)], [1, 0]);
        }
        finally {
            await admin.end();
        }
    });
});
