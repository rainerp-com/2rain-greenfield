"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-166 (estimate 460 s)
/**
 * X17-S4b1 (docs/design-notes/X17-S4.md §2, §5, §6): a booking set built only
 * by Customize members, served through the merged X17-S3 writer and the
 * owner's record page; the 20-position retire and block journeys are in
 * booking-set-customize-retire (shard 72). Control H6 is in
 * test/evidence/X17-S4B1.expected-red.json.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const booking_set_fixture_js_1 = require("../helpers/booking-set-fixture.js");
const booking_set_dispatch_js_1 = require("../helpers/booking-set-dispatch.js");
const resource_rows_fixture_js_1 = require("../helpers/resource-rows-fixture.js");
const ids = (0, index_js_1.bookingSetIds)(resource_rows_fixture_js_1.DELIVERY, 'crew');
const BOOKINGS = `${resource_rows_fixture_js_1.NS}:permission.custom_delivery_work_order_bookings`;
const UNITS = [
    ['custom_truck', 'T-12'],
    ['custom_truck', 'T-14'],
    ['custom_technician', 'Bea'],
    ['custom_technician', 'Ivo'],
];
const hours = (from, to, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [
    ['start' + String(i), booking_set_dispatch_js_1.setDay + 'T' + from],
    ['end' + String(i), booking_set_dispatch_js_1.setDay + 'T' + to],
]).flat());
const live = (states) => !!states?.length && states.every((s) => s === 'hold' || s === 'confirmed');
(0, node_test_1.default)('rollback past the set keeps the confirmed group occupied; re-activation offers Cancel on the same group', async () => {
    const f = (0, booking_set_fixture_js_1.setFixture)();
    const viewed = [...f.chain, f.calendar];
    await (0, booking_set_dispatch_js_1.withSetDispatch)(viewed, UNITS, ['D-32', 'D-33'], async (d) => {
        strict_1.default.ok(!(await d.page('D-32')).includes(d.button(ids.operationIds.hold)));
        const setPatch = await d.publish(f.crew);
        strict_1.default.ok((await d.page('D-32')).includes(d.button(ids.operationIds.hold)), 'the published set offers Hold Delivery crew');
        const held = await d.approve('D-32', {
            bookingSet: ids.operationIds.hold,
            day: booking_set_dispatch_js_1.setDay,
            resource0: d.units['T-12'],
            resource1: d.units['Bea'],
            ...hours('08:00', '11:00', 2),
        });
        strict_1.default.equal(held.status, 200, held.html.slice(-1600));
        const [groupId, states] = [...(await d.groups('D-32'))][0];
        strict_1.default.deepEqual(states, ['hold', 'hold']);
        const confirmed = await d.approve('D-32', {
            bookingSet: ids.operationIds.confirm,
            groupId: groupId,
            day: booking_set_dispatch_js_1.setDay,
        });
        strict_1.default.equal(confirmed.status, 200, confirmed.html.slice(-1600));
        strict_1.default.deepEqual((await d.groups('D-32')).get(groupId), [
            'confirmed',
            'confirmed',
        ]);
        // Roll back past the set: the group stays occupied, no set button shows.
        strict_1.default.equal((await d.service.rollback()).status, 'rolledBack');
        strict_1.default.deepEqual((await d.groups('D-32')).get(groupId), [
            'confirmed',
            'confirmed',
        ]);
        const without = await d.page('D-32');
        for (const verb of ['hold', 'confirm', 'cancel'])
            strict_1.default.ok(!without.includes(d.button(ids.operationIds[verb])));
        // Re-activating offers Cancel on the same group (same set ID and pin).
        await d.service.approve(setPatch);
        const again = await d.service.activate(setPatch);
        strict_1.default.equal(again.status, 'activated', JSON.stringify(again));
        const back = await d.page('D-32');
        strict_1.default.ok(back.includes(`<input type="hidden" name="groupId" value="${groupId}"><button name="bookingSet" value="${ids.operationIds.cancel}">`), 're-activation must offer Cancel Delivery crew on the confirmed group');
        const cancelled = await d.approve('D-32', {
            bookingSet: ids.operationIds.cancel,
            groupId: groupId,
            day: booking_set_dispatch_js_1.setDay,
        });
        strict_1.default.equal(cancelled.status, 200, cancelled.html.slice(-1600));
        strict_1.default.ok(!live((await d.groups('D-32')).get(groupId)));
        // Amendment 6: without See Delivery work order bookings no set button
        // shows, Hold included (the Task could not read the groups).
        strict_1.default.ok((await d.page('D-33')).includes(d.button(ids.operationIds.hold)));
        const revoked = await d.admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp() WHERE permission_id=$1 AND revoked_at IS NULL', [BOOKINGS]);
        strict_1.default.ok(revoked.rowCount);
        strict_1.default.ok(!(await d.page('D-33')).includes(d.button(ids.operationIds.hold)), 'Hold Delivery crew is offered without See Delivery work order bookings');
    });
});
(0, node_test_1.default)('held group stays cancellable after a set revision adds a role', async () => {
    const f = (0, booking_set_fixture_js_1.setFixture)();
    await (0, booking_set_dispatch_js_1.withSetDispatch)([...f.chain, f.calendar, f.crew], UNITS, ['D-33'], async (d) => {
        const held = await d.approve('D-33', {
            bookingSet: ids.operationIds.hold,
            day: booking_set_dispatch_js_1.setDay,
            resource0: d.units['T-14'],
            resource1: d.units['Ivo'],
            ...hours('13:00', '15:00', 2),
        });
        strict_1.default.equal(held.status, 200, held.html.slice(-1600));
        const [groupId, states] = [...(await d.groups('D-33'))][0];
        strict_1.default.deepEqual(states, ['hold', 'hold']);
        await d.publish((0, booking_set_fixture_js_1.addRoles)(f.published, [booking_set_fixture_js_1.HELPER_SLOT]));
        const open = await d.post('D-33', {
            bookingSet: ids.operationIds.hold,
            day: booking_set_dispatch_js_1.setDay,
        });
        strict_1.default.equal((open.html.match(/<fieldset>/gu) ?? []).length, 3, 'Hold Delivery crew now asks for Truck, Technician and Helper');
        const cancelled = await d.approve('D-33', {
            bookingSet: ids.operationIds.cancel,
            groupId: groupId,
            day: booking_set_dispatch_js_1.setDay,
        });
        strict_1.default.equal(cancelled.status, 200, cancelled.html.slice(-1600));
        strict_1.default.ok(!live((await d.groups('D-33')).get(groupId)), 'the group held before the revision was not released');
    });
});
