"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-388 (estimate 313 s)
/**
 * CI-SPEED-1: part 3 of 4 of resource-allocation.test.ts, split by top-level
 * test with no test changed; the shared world is ../helpers/resource-allocation-suite.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const resource_allocation_suite_js_1 = require("../helpers/resource-allocation-suite.js");
(0, node_test_1.test)('a vehicle with capacity two takes two overlapping deliveries and refuses a third; only the Overbook action, under its own permission, exceeds it', async () => {
    const w = await (0, resource_allocation_suite_js_1.fresh)('allocation-capacity');
    try {
        const van = await w.create('custom_vehicle', {
            name: 'Van',
            capacity: '2',
        });
        const delivery = () => w.create('custom_delivery', { name: 'Drop' });
        const hold = 'custom_delivery_vehicle_hold';
        const on = 'delivery';
        const a = await (0, resource_allocation_suite_js_1.holdOn)(w, on, hold, (await delivery()).recordId, van.recordId, resource_allocation_suite_js_1.day, '09:00', '12:00');
        const b = await (0, resource_allocation_suite_js_1.holdOn)(w, on, hold, (await delivery()).recordId, van.recordId, resource_allocation_suite_js_1.day, '10:00', '11:00');
        strict_1.default.deepEqual([a.state, b.state], ['hold', 'hold']);
        const third = await delivery();
        await strict_1.default.rejects((0, resource_allocation_suite_js_1.holdOn)(w, on, hold, third.recordId, van.recordId, resource_allocation_suite_js_1.day, '10:30', '11:30'), { message: 'booking.noLongerAvailable' }, 'a third overlapping delivery was allocated on a capacity-2 vehicle');
        // After 11:00 one place is free again.
        const c = await (0, resource_allocation_suite_js_1.holdOn)(w, on, hold, (await delivery()).recordId, van.recordId, resource_allocation_suite_js_1.day, '11:00', '12:00');
        strict_1.default.equal(c.state, 'hold');
        // The Overbook action exceeds the capacity; it runs under its own
        // permission, not the delivery's edit permission.
        const over = await (0, resource_allocation_suite_js_1.holdOn)(w, on, `${hold}_overbook`, third.recordId, van.recordId, resource_allocation_suite_js_1.day, '10:30', '11:30');
        strict_1.default.equal(over.state, 'hold');
        const view = await (0, resource_allocation_suite_js_1.viewOf)(w);
        const catalog = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload);
        const permissionOf = (local) => catalog.find((o) => o.operationId === (0, resource_allocation_suite_js_1.id)(`operation.${local}`))
            .permissionId;
        strict_1.default.equal(permissionOf(`${hold}_overbook`), (0, resource_allocation_suite_js_1.id)('permission.custom_delivery_vehicle_hold_overbook'));
        strict_1.default.notEqual(permissionOf(`${hold}_overbook`), permissionOf(hold));
    }
    finally {
        await w.close();
    }
});
// ---------------------------------------------------------------------------
// Review fixes (RESOURCE-ALLOCATION-1 fix lane, orchestrator rulings 1-5).
(0, node_test_1.test)('the plan binds the technician, not the role: a Technician role added after the plan refuses 07:00, a non-working day and a day off', async () => {
    const w = await (0, resource_allocation_suite_js_1.fresh)('allocation-later-role');
    const admin = new pg_1.default.Pool({ connectionString: w.databaseUrl });
    try {
        const sam = await w.create('custom_technician', {
            name: 'Sam',
            skill: 'Electrical',
        });
        const inspection = () => w.create('custom_inspection', { name: 'Check' });
        const hold = 'custom_inspection_technician_hold';
        // The later role's own Hold carries no plan (it was declared afterwards).
        const view = await (0, resource_allocation_suite_js_1.viewOf)(w);
        const later = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((o) => o.operationId === (0, resource_allocation_suite_js_1.id)(`operation.${hold}`));
        strict_1.default.equal(later.booking.resourcePlan, undefined);
        const holdInspection = async (date, start, end) => {
            const record = await inspection();
            return (await w.invoke(hold, {
                recordId: record.recordId,
                expectedRevision: (await w.read('custom_inspection', record.recordId))
                    .revision,
                arguments: {
                    resourceId: sam.recordId,
                    quantity: '1',
                    interval: {
                        kind: 'time',
                        start: `${date}T${start}`,
                        end: `${date}T${end}`,
                    },
                },
            })).capabilityResult;
        };
        await strict_1.default.rejects(holdInspection(resource_allocation_suite_js_1.day, '03:00', '04:00'), { message: 'booking.outsideWorkingCalendar' }, 'a role added after the plan booked the technician outside working hours');
        await strict_1.default.rejects(holdInspection('2031-05-11', '09:00', '10:00'), { message: 'booking.outsideWorkingCalendar' }, 'a role added after the plan booked the technician on a Sunday');
        await w.create('custom_time_off', { name: 'Leave', from: '2031-05-08', to: '2031-05-08' }, { technician: sam.recordId });
        await strict_1.default.rejects(holdInspection('2031-05-08', '09:00', '10:00'), { message: 'booking.resourceTimeOff' }, 'a role added after the plan booked the technician on his day off');
        const ok = await holdInspection(resource_allocation_suite_js_1.day, '09:00', '10:00');
        strict_1.default.equal(ok.state, 'hold');
        // The row carries the resource's current plan, so the count sees it.
        const { rows } = await admin.query(`SELECT binding ? 'resourcePlan' AS planned FROM platform.booking_commitments WHERE booking_id=$1`, [ok.bookingId]);
        strict_1.default.equal(rows[0].planned, true);
        // And a work order's role meets the inspection's booking (one technician).
        await strict_1.default.rejects((0, resource_allocation_suite_js_1.holdIn)(w, 'work_order', 'technician', (await w.create('custom_work_order', {
            name: 'Job',
            skill: 'Electrical',
        })).recordId, sam.recordId, '09:30', '10:30'), { message: 'booking.noLongerAvailable' });
    }
    finally {
        await admin.end();
        await w.close();
    }
});
(0, node_test_1.test)('a calendar and a day off are checked again on Confirm and on Change hours', async () => {
    const w = await (0, resource_allocation_suite_js_1.fresh)('allocation-recheck');
    try {
        const sam = await w.create('custom_technician', {
            name: 'Sam',
            skill: 'Electrical',
        });
        const order = await w.create('custom_work_order', {
            name: 'Job',
            skill: 'Electrical',
        });
        const held = await (0, resource_allocation_suite_js_1.holdIn)(w, 'work_order', 'technician', order.recordId, sam.recordId, '09:00', '10:00');
        // Change hours to start before opening: refused, nothing moves.
        await strict_1.default.rejects(w.invoke('custom_work_order_technician_change_interval', {
            recordId: order.recordId,
            expectedRevision: (await w.read('custom_work_order', order.recordId))
                .revision,
            arguments: {
                bookingId: held.bookingId,
                bookingRevision: held.revision,
                interval: (0, resource_allocation_suite_js_1.interval)('06:00', '10:00'),
            },
        }), { message: 'booking.outsideWorkingCalendar' }, 'Change hours moved a booking outside the working calendar');
        // A day off recorded after the hold: Confirm is refused.
        await w.create('custom_time_off', { name: 'Sick', from: resource_allocation_suite_js_1.day, to: resource_allocation_suite_js_1.day }, { technician: sam.recordId });
        await strict_1.default.rejects((0, resource_allocation_suite_js_1.commandIn)(w, 'work_order', 'technician', 'confirm', order.recordId, held), { message: 'booking.resourceTimeOff' }, 'a booking was confirmed on a day off');
    }
    finally {
        await w.close();
    }
});
(0, node_test_1.test)('a day-off record whose To is before its From refuses that technician with a readable code, and never another technician', async () => {
    const w = await (0, resource_allocation_suite_js_1.fresh)('allocation-bad-day-off');
    try {
        const sam = await w.create('custom_technician', {
            name: 'Sam',
            skill: 'Electrical',
        });
        const kim = await w.create('custom_technician', {
            name: 'Kim',
            skill: 'Electrical',
        });
        await w.create('custom_time_off', { name: 'Typo', from: '2031-05-09', to: '2031-05-01' }, { technician: sam.recordId });
        const order = () => w.create('custom_work_order', { name: 'Job', skill: 'Electrical' });
        await strict_1.default.rejects((0, resource_allocation_suite_js_1.holdIn)(w, 'work_order', 'technician', (await order()).recordId, sam.recordId, '09:00', '10:00'), { message: 'booking.invalidResourceTimeOff' }, 'a malformed day off was ignored or answered with a range error');
        const held = await (0, resource_allocation_suite_js_1.holdIn)(w, 'work_order', 'technician', (await order()).recordId, kim.recordId, '09:00', '10:00');
        strict_1.default.equal(held.state, 'hold', "another technician's bad day off broke Kim");
    }
    finally {
        await w.close();
    }
});
