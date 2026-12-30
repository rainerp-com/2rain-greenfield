"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-501 (estimate 215 s)
/**
 * BOOKING-SLOT-2 (docs/design-notes/BOOKING-SLOT.md §3.2, test P): a tracked
 * role built by the Customize members hands a unit over (Start) and takes it
 * back (Return), each confirmed by a person, a late record bounded by the
 * role's days; the record page offers each step only in its state; and the
 * hand-over and return are the use facts billing from possession reads
 * (docs/design-notes/BILLING-BINDINGS.md §3, `bookingPossession`).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const service_evidence_js_1 = require("../../packages/canonical-model/src/service-evidence.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const booking_rule_fixture_js_1 = require("../helpers/booking-rule-fixture.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const op = (verb) => `custom_visit_rental_${verb}`;
const label = (verb) => `${verb} Rental unit`;
/** The Visit -> Equipment release plus a tracked role "Rental unit" (one
 * day late at most), drafted and applied through the members. */
function trackedRelease(maxBackdateDays = 1) {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const chain = (0, booking_rule_fixture_js_1.bookingRuleChain)(base);
    const before = (0, index_js_2.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(before.status, 'applied');
    const a = before.authored;
    const slot = (0, index_js_2.draftBookingSlot)((0, index_js_2.bookableResourceTargets)(a), (0, index_js_2.bookingOwnerTargets)(a), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: booking_rule_fixture_js_1.visitId,
            resourceEntityId: booking_rule_fixture_js_1.equipmentId,
            role: 'rental',
            roleLabel: 'Rental unit',
            fulfilment: 'tracked',
            maxBackdateDays,
        },
    }, [chain.at(-2)]);
    const result = (0, index_js_2.applyCustomizationPatches)(base, [
        ...chain,
        slot,
    ]);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 600));
    const authored = result.authored;
    authored.package = base.package;
    return {
        slotId: slot.slotId,
        release: (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored)),
    };
}
(0, node_test_1.default)('a tracked role hands a unit over and takes it back; late records are bounded; billing reads the use', async () => {
    const { slotId, release } = trackedRelease();
    const { world, unit } = await (0, booking_slot_ui_world_js_1.visitWorld)('booking-slot-tracked', release);
    const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
    try {
        const u7 = await unit('U-7');
        const order = await world.create('custom_visit', { name: 'Order A' });
        const invoke = async (verb, args) => (await world.invoke(op(verb), {
            recordId: order.recordId,
            expectedRevision: (await world.read('custom_visit', order.recordId))
                .revision,
            arguments: args,
        })).capabilityResult;
        const held = await invoke('hold', {
            resourceId: u7.recordId,
            quantity: '1',
            interval: (0, booking_slot_ui_world_js_1.interval)('09:00', '17:00'),
        });
        strict_1.default.equal(held.state, 'hold');
        const confirmed = await invoke('confirm', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
        });
        strict_1.default.equal(confirmed.state, 'confirmed');
        // A bare button cannot carry the booking: Hand over and Return are never
        // plain record-page commands (BOOKING-SLOT-1 DEFECT 2, extended).
        const bare = await (0, booking_slot_ui_world_js_1.run)(world, async (view) => (0, surface_contract_js_1.readCompiledSurfaceManifest)(view)
            .surfaces.filter((s) => (0, surface_contract_js_1.surfaceSourceEntityId)(view, s) === booking_rule_fixture_js_1.visitId)
            .flatMap((s) => (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(view, s).operations)
            .filter((o) => /_rental_(start|return)$/u.test(o.operationId))
            .map((o) => o.operationId));
        strict_1.default.deepEqual(bare, [], 'the record page offers a bare hand-over or return button');
        const page = (0, booking_slot_ui_world_js_1.taskDriver)(world, order.recordId);
        const offered = async () => {
            const html = await page.page();
            return ['Hand over', 'Return', 'Cancel', 'Confirm'].filter((v) => html.includes(label(v)));
        };
        // Confirmed: Hand over and Cancel, not Return.
        strict_1.default.deepEqual(await offered(), ['Hand over', 'Cancel']);
        const agreed = (await admin.query('SELECT lower(agreed_interval) FROM platform.booking_commitments WHERE booking_id=$1', [held.bookingId])).rows[0].lower;
        const at = (minutes) => new Date(agreed.getTime() + minutes * 60_000).toISOString();
        // The booking engine's clock, an hour into the booked hours.
        await admin.query('CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)');
        await admin.query('INSERT INTO public.booking_test_clock VALUES ($1)', [
            at(60),
        ]);
        await admin.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$');
        const start = (effectiveAt, reason) => invoke('start', {
            bookingId: held.bookingId,
            bookingRevision: confirmed.revision,
            effectiveAt,
            reason,
        });
        // Bounded backdating: two days back is past the role's one day.
        await strict_1.default.rejects(start(at(-2 * 24 * 60), 'Forgot to record it'), {
            message: 'booking.effectiveTimeOutsideBound',
        });
        // Recording earlier than now needs a reason.
        await strict_1.default.rejects(start(at(30), null), {
            message: 'booking.backdateReasonRequired',
        });
        const out = await start(at(30), 'Collected before the paperwork');
        strict_1.default.equal(out.state, 'inUse');
        // Handed over: Return only; Cancel is gone while the unit is out.
        strict_1.default.deepEqual(await offered(), ['Return']);
        // Change hours while the unit is out (review nit d), pinned by
        // BOOKING-START-GUARD-1: moving the start is refused, nothing moves.
        await strict_1.default.rejects(invoke('change_interval', {
            bookingId: held.bookingId,
            bookingRevision: out.revision,
            interval: (0, booking_slot_ui_world_js_1.interval)('10:00', '18:00'),
        }), { message: 'booking.startHandedOver' });
        const afterMove = (await admin.query('SELECT state, lower(agreed_interval) AS start FROM platform.booking_commitments WHERE booking_id=$1', [held.bookingId])).rows[0];
        strict_1.default.equal(afterMove.state, 'inUse', 'Change hours moved the state');
        strict_1.default.equal(afterMove.start.toISOString(), agreed.toISOString());
        const outRevision = out.revision;
        await admin.query('UPDATE public.booking_test_clock SET instant=$1', [
            at(180),
        ]);
        const back = await invoke('return', {
            bookingId: held.bookingId,
            bookingRevision: outRevision,
            reason: null,
        });
        strict_1.default.equal(back.state, 'returned');
        strict_1.default.deepEqual(await offered(), []);
        // The facts billing from possession reads: the owner's bookings read in
        // full mode, decoded by the public service-use provider.
        const usage = await (0, booking_slot_ui_world_js_1.liveRead)(world, order.recordId, {
            from: at(-24 * 60),
            until: at(48 * 60),
        });
        const snapshot = (0, service_evidence_js_1.serviceUseProvider)(index_js_1.BOOKING_USAGE_BINDING).decode(usage);
        const engagement = snapshot.engagements.find((e) => e.id === held.bookingId);
        strict_1.default.ok(engagement, JSON.stringify(snapshot).slice(0, 800));
        strict_1.default.equal(engagement.subjectId, slotId);
        strict_1.default.equal(engagement.mode, 'actual');
        strict_1.default.equal(engagement.unit, 'each');
        strict_1.default.deepEqual(engagement.legs.map((l) => [Date.parse(l.start), Date.parse(l.end)]), [[Date.parse(at(30)), Date.parse(at(180))]]);
    }
    finally {
        await admin.end();
        await world.close();
    }
});
(0, node_test_1.default)('a 0-day role records an earlier time on the same business day with a reason, never on a previous day', async () => {
    const { release } = trackedRelease(0);
    const { world, unit } = await (0, booking_slot_ui_world_js_1.visitWorld)('booking-slot-tracked-0', release);
    const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
    try {
        const u7 = await unit('U-7');
        const order = await world.create('custom_visit', { name: 'Order B' });
        const invoke = async (verb, args) => (await world.invoke(op(verb), {
            recordId: order.recordId,
            expectedRevision: (await world.read('custom_visit', order.recordId))
                .revision,
            arguments: args,
        })).capabilityResult;
        const held = await invoke('hold', {
            resourceId: u7.recordId,
            quantity: '1',
            interval: (0, booking_slot_ui_world_js_1.interval)('09:00', '17:00'),
        });
        const confirmed = await invoke('confirm', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
        });
        const agreed = (await admin.query('SELECT lower(agreed_interval) FROM platform.booking_commitments WHERE booking_id=$1', [held.bookingId])).rows[0].lower;
        const at = (minutes) => new Date(agreed.getTime() + minutes * 60_000).toISOString();
        await admin.query('CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)');
        await admin.query('INSERT INTO public.booking_test_clock VALUES ($1)', [
            at(60),
        ]);
        await admin.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$');
        const start = (effectiveAt, reason) => invoke('start', {
            bookingId: held.bookingId,
            bookingRevision: confirmed.revision,
            effectiveAt,
            reason,
        });
        // The previous business day is past a 0-day bound, reason or not.
        await strict_1.default.rejects(start(at(-24 * 60), 'Forgot to record it'), {
            message: 'booking.effectiveTimeOutsideBound',
        });
        // The same day, earlier, needs a reason.
        await strict_1.default.rejects(start(at(30), null), {
            message: 'booking.backdateReasonRequired',
        });
        // The preview sentence for a 0-day role says exactly this: later the same
        // day, with a reason, is accepted.
        const out = await start(at(30), 'Collected before the paperwork');
        strict_1.default.equal(out.state, 'inUse');
    }
    finally {
        await admin.end();
        await world.close();
    }
});
