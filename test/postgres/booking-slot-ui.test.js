"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-527 (estimate 214 s)
/**
 * BOOKING-SLOT-UI slice 1 (docs/design-notes/BOOKING-SLOT-UI.md §3.2, §4 P):
 * the live answer of the owner's bookings read (orchestrator ruling, option
 * A): platform.booking_owner_live, selected by `usage: {live: true}`,
 * answering `booking.ownerLive/v1`. The full-mode read (booking_owner_usage,
 * `booking.ownerUsage/v1`) is unchanged. The record Tasks: test file
 * booking-slot-ui-tasks.test.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const booking_binding_schema_js_1 = require("../../packages/canonical-model/src/booking-binding-schema.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
(0, node_test_1.test)('the live answer pins its shape and is selected by usage:{live:true}', async () => {
    const { world, unit } = await (0, booking_slot_ui_world_js_1.visitWorld)('booking-live-shape');
    const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
    const runtimePool = (0, composed_application_runtime_js_1.rolePool)(world.databaseUrl, 'north_star_runtime', 2);
    try {
        const u7 = await unit('U-7');
        const visit = await world.create('custom_visit', { name: 'Order A' });
        const empty = booking_binding_schema_js_1.BookingOwnerLiveSchema.parse(await (0, booking_slot_ui_world_js_1.liveRead)(world, visit.recordId, { live: true }));
        strict_1.default.deepEqual(empty.bookings, [], 'a record with no booking is not empty');
        strict_1.default.equal(empty.ownerScope.kind, 'company');
        const held = await (0, booking_slot_ui_world_js_1.hold)(world, visit, u7.recordId, '09:00', '12:00');
        const answer = (await (0, booking_slot_ui_world_js_1.liveRead)(world, visit.recordId, {
            live: true,
        }));
        // The answer: versioned, no cursor, no history, no evidence.
        strict_1.default.deepEqual(Object.keys(answer).sort(), [
            'asOf',
            'bookings',
            'ownerRef',
            'ownerScope',
            'schemaVersion',
            'zone',
        ]);
        strict_1.default.equal(answer.schemaVersion, 'booking.ownerLive/v1');
        const [booking, ...rest] = answer.bookings;
        strict_1.default.deepEqual(rest, [], 'more than one live booking for one role');
        // The plain slot's terms, completed with its resource and deadline;
        // terms[].operation and the history list belong to full mode only.
        strict_1.default.deepEqual(Object.keys(booking).sort(), [
            'agreed',
            'assignedUnitKey',
            'bookingId',
            'deadline',
            'fulfilmentMode',
            'groupId',
            'groupKind',
            'occupied',
            'quantity',
            'requestedTarget',
            'resourceId',
            'revision',
            'slotId',
            'state',
            'unit',
        ]);
        strict_1.default.equal(booking.bookingId, held.bookingId);
        strict_1.default.equal(booking.revision, 1);
        strict_1.default.equal(booking.state, 'hold');
        strict_1.default.equal(booking.groupId, null);
        strict_1.default.equal(booking.resourceId, u7.recordId);
        strict_1.default.equal(typeof booking.deadline, 'string');
        strict_1.default.equal(booking.slotId, `${agent_world_js_1.NS}:slot.custom_visit_equipment`);
        booking_binding_schema_js_1.BookingOwnerLiveSchema.parse(answer);
        // The owner and permission check of booking_usage_owner runs in the
        // live function itself, not only in the query gateway in front of it.
        const direct = () => (0, booking_slot_ui_world_js_1.run)(world, (view) => (0, request_context_js_1.withTrustedRequestRead)(runtimePool, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), async (client) => (await client.query('SELECT platform.booking_owner_live($1,$2,$3,$4) AS usage', [
            view.release.releaseId,
            view.pointer.fence,
            booking_slot_ui_world_js_1.BOOKINGS,
            visit.recordId,
        ])).rows[0].usage));
        strict_1.default.equal(booking_binding_schema_js_1.BookingOwnerLiveSchema.parse(await direct()).bookings.length, 1);
        const tenant = world.runtime.identity.tenantId;
        await admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp() WHERE tenant_id=$1 AND permission_id=$2', [tenant, booking_slot_ui_world_js_1.BOOKINGS_PERMISSION]);
        await strict_1.default.rejects(direct(), { message: 'booking.endpointUnavailable' }, 'the live answer was served without the bookings permission');
        await admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND permission_id=$2', [tenant, booking_slot_ui_world_js_1.BOOKINGS_PERMISSION]);
        // Confirmed stays live; cancelled leaves the live answer.
        await (0, booking_slot_ui_world_js_1.verb)(world, 'confirm', visit.recordId, held.bookingId, 1);
        const confirmed = booking_binding_schema_js_1.BookingOwnerLiveSchema.parse(await (0, booking_slot_ui_world_js_1.liveRead)(world, visit.recordId, { live: true }));
        strict_1.default.equal(confirmed.bookings[0]?.state, 'confirmed');
        await (0, booking_slot_ui_world_js_1.verb)(world, 'cancel', visit.recordId, held.bookingId, 2);
        strict_1.default.deepEqual(booking_binding_schema_js_1.BookingOwnerLiveSchema.parse(await (0, booking_slot_ui_world_js_1.liveRead)(world, visit.recordId, { live: true })).bookings, []);
    }
    finally {
        await runtimePool.end();
        await admin.end();
        await world.close();
    }
});
/** The full-mode functions and the migration that last created each. */
const FULL_MODE_SOURCES = {
    'platform.booking_owner_usage(uuid,bigint,text,uuid,timestamp with time zone,timestamp with time zone,bigint,bigint,integer)': 'db/migrations/0336_booking_owner_page.sql',
    // CHARGE-FAST-1: the answer itself, 0062's, for one record and for a page;
    // charge-fast.test.ts compares both with the texts before.
    'north_star_internal.booking_usage_answer(platform.booking_owner_cursors,timestamp with time zone,timestamp with time zone,bigint,bigint,integer,timestamp with time zone)': 'db/migrations/0336_booking_owner_page.sql',
    'north_star_internal.booking_usage_terms(jsonb)': 'db/migrations/0336_booking_owner_page.sql',
};
(0, node_test_1.test)('the windowed read and its refusals are byte-identical to before', async () => {
    const { world, unit } = await (0, booking_slot_ui_world_js_1.visitWorld)('booking-window-unchanged');
    const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
    try {
        // Byte-identical: no later migration redefines either function, so its
        // stored source is still the one its own migration created.
        for (const [signature, created] of Object.entries(FULL_MODE_SOURCES)) {
            const { rows } = await admin.query('SELECT prosrc AS src FROM pg_proc WHERE oid=$1::regprocedure', [signature]);
            strict_1.default.ok((0, node_fs_1.readFileSync)(created, 'utf8').includes(rows[0].src), `${signature} no longer has the source ${created} gave it`);
        }
        const u7 = await unit('U-7');
        const visit = await world.create('custom_visit', { name: 'Order W' });
        await (0, booking_slot_ui_world_js_1.hold)(world, visit, u7.recordId, '09:00', '12:00');
        const windowed = (await (0, booking_slot_ui_world_js_1.liveRead)(world, visit.recordId, {
            from: '0001-01-01T00:00:00Z',
            until: '9999-12-30T00:00:00Z',
        }));
        strict_1.default.equal(windowed.schemaVersion, 'booking.ownerUsage/v1');
        strict_1.default.deepEqual(Object.keys(windowed).sort(), [
            'asOf',
            'bookings',
            'changes',
            'cursor',
            'evidence',
            'hasMore',
            'highWater',
            'ownerRef',
            'ownerScope',
            'schemaVersion',
        ]);
        const [full] = windowed.bookings;
        // A plain slot's full-mode terms still carry no resource and no deadline.
        strict_1.default.equal('resourceId' in full, false);
        strict_1.default.equal('deadline' in full, false);
        strict_1.default.equal(full.terms.length, 1);
        // Every refusal of the window stands as before.
        await strict_1.default.rejects((0, booking_slot_ui_world_js_1.liveRead)(world, visit.recordId, undefined));
        await strict_1.default.rejects((0, booking_slot_ui_world_js_1.liveRead)(world, visit.recordId, {}), (error) => /"from"|from/u.test(error.message));
        await strict_1.default.rejects((0, booking_slot_ui_world_js_1.liveRead)(world, visit.recordId, {
            from: '2031-03-04T10:00:00Z',
            until: '2031-03-04T10:00:00Z',
        }), { message: 'booking.invalidUsageWindow' });
        // Neither shape accepts the other's keys.
        await strict_1.default.rejects((0, booking_slot_ui_world_js_1.liveRead)(world, visit.recordId, {
            live: true,
            from: '0001-01-01T00:00:00Z',
        }));
        await strict_1.default.rejects((0, booking_slot_ui_world_js_1.liveRead)(world, visit.recordId, { live: false }));
    }
    finally {
        await admin.end();
        await world.close();
    }
});
(0, node_test_1.test)('confirm after a concurrent change is booking.staleRevision', async () => {
    const { world, unit } = await (0, booking_slot_ui_world_js_1.visitWorld)('booking-confirm-pinned');
    try {
        const u7 = await unit('U-7');
        const visit = await world.create('custom_visit', { name: 'Order S' });
        const held = await (0, booking_slot_ui_world_js_1.hold)(world, visit, u7.recordId, '09:00', '12:00');
        const page = (0, booking_slot_ui_world_js_1.taskDriver)(world, visit.recordId);
        await page.post({ compositionAction: (0, booking_slot_ui_world_js_1.task)('confirm') });
        const review = await page.post({
            compositionAction: (0, booking_slot_ui_world_js_1.task)('confirm'),
            taskStage: 'prepare',
        });
        strict_1.default.match(review, /data-task-booking><strong>U-7<\/strong>/u);
        strict_1.default.match(review, /held until/u);
        // Another person confirms the same hold between review and confirm.
        await (0, booking_slot_ui_world_js_1.verb)(world, 'confirm', visit.recordId, held.bookingId, 1);
        const result = await page.post({
            compositionAction: (0, booking_slot_ui_world_js_1.task)('confirm'),
            taskStage: 'confirm',
            preparedId: (0, booking_slot_ui_world_js_1.preparedId)(review),
        });
        strict_1.default.match(result, /This booking changed since you opened it\./u, 'the Task confirmed a booking other than the one reviewed');
    }
    finally {
        await world.close();
    }
});
