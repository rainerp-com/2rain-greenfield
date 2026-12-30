"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-531 (estimate 225 s)
/**
 * X17-S4b1 (docs/design-notes/X17-S4.md §2, §5, §6): a booking set built only
 * by Customize members, served through the merged X17-S3 writer and the
 * owner's record page: a confirmed 20-position group after retire. Control H6 is in
 * test/evidence/X17-S4B1.expected-red.json.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const booking_set_fixture_js_1 = require("../helpers/booking-set-fixture.js");
const booking_set_dispatch_js_1 = require("../helpers/booking-set-dispatch.js");
const resource_rows_fixture_js_1 = require("../helpers/resource-rows-fixture.js");
const ids = (0, index_js_1.bookingSetIds)(resource_rows_fixture_js_1.DELIVERY, 'crew');
const hours = (from, to, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [
    ['start' + String(i), booking_set_dispatch_js_1.setDay + 'T' + from],
    ['end' + String(i), booking_set_dispatch_js_1.setDay + 'T' + to],
]).flat());
const live = (states) => !!states?.length && states.every((s) => s === 'hold' || s === 'confirmed');
(0, node_test_1.default)('confirmed 20-position set cancellable after retire', async () => {
    const w = (0, booking_set_fixture_js_1.wideFixture)();
    const units = w.kinds.map((kind, i) => [
        kind === resource_rows_fixture_js_1.TRUCK ? 'custom_truck' : 'custom_technician',
        'P-' + String(i),
    ]);
    await (0, booking_set_dispatch_js_1.withSetDispatch)([...w.chain, w.calendar, w.crew], units, ['D-40'], async (d) => {
        const held = await d.approve('D-40', {
            bookingSet: ids.operationIds.hold,
            day: booking_set_dispatch_js_1.setDay,
            ...Object.fromEntries(units.map(([, name], i) => ['resource' + String(i), d.units[name]])),
            ...hours('08:00', '09:00', 20),
        });
        strict_1.default.equal(held.status, 200, held.html.slice(-1600));
        const [groupId, states] = [...(await d.groups('D-40'))][0];
        strict_1.default.equal(states.length, 20);
        const confirmed = await d.approve('D-40', {
            bookingSet: ids.operationIds.confirm,
            groupId: groupId,
            day: booking_set_dispatch_js_1.setDay,
        });
        strict_1.default.equal(confirmed.status, 200, confirmed.html.slice(-1600));
        strict_1.default.deepEqual((await d.groups('D-40')).get(groupId), Array(20).fill('confirmed'));
        await d.publish((0, booking_set_fixture_js_1.retireSet)(w.published));
        const page = await d.page('D-40');
        strict_1.default.ok(!page.includes(d.button(ids.operationIds.hold)), 'a retired set still offers Hold');
        strict_1.default.ok(page.includes(`<input type="hidden" name="groupId" value="${groupId}"><button name="bookingSet" value="${ids.operationIds.cancel}">`), 'the retired set must still offer Cancel Delivery crew on the confirmed group');
        const cancelled = await d.approve('D-40', {
            bookingSet: ids.operationIds.cancel,
            groupId: groupId,
            day: booking_set_dispatch_js_1.setDay,
        });
        strict_1.default.equal(cancelled.status, 200, cancelled.html.slice(-1600));
        strict_1.default.ok(!live((await d.groups('D-40')).get(groupId)));
    });
});
