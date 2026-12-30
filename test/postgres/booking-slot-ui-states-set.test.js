"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-263 (estimate 94 s)
/**
 * BOOKING-SLOT-UI slice 3 (docs/design-notes/BOOKING-SLOT-UI.md §3.6.3, S8):
 * an exact set cannot bypass a member role's state limit; booking_apply_kit
 * checks each member's own precondition at its own owner row. Split from
 * booking-slot-ui-states (shard 83) for the shard time budget. Control:
 * test/evidence/BOOKING-SLOT-UI-3.expected-red.json booking-state-limit-kit-members.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const booking_states_fixture_js_1 = require("../helpers/booking-states-fixture.js");
const booking_set_fixture_js_1 = require("../helpers/booking-set-fixture.js");
const booking_set_dispatch_js_1 = require("../helpers/booking-set-dispatch.js");
const resource_rows_fixture_js_1 = require("../helpers/resource-rows-fixture.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const SET_DAY_HOURS = (from, to) => ({
    start0: `${booking_set_dispatch_js_1.setDay}T${from}`,
    end0: `${booking_set_dispatch_js_1.setDay}T${to}`,
    start1: `${booking_set_dispatch_js_1.setDay}T${from}`,
    end1: `${booking_set_dispatch_js_1.setDay}T${to}`,
});
const deliveryLifecycle = {
    ...booking_states_fixture_js_1.lifecycle,
    entity: resource_rows_fixture_js_1.DELIVERY,
};
(0, node_test_1.test)('set hold of a Quote work order is refused; at Contract the set holds', async () => {
    const f = (0, booking_set_fixture_js_1.setFixture)();
    const roles = [...f.chain, deliveryLifecycle];
    const typed = (0, booking_states_fixture_js_1.applied)((0, resource_rows_fixture_js_1.readBase)(), roles);
    const [limit] = (0, index_js_1.draftBookingStates)((0, index_js_1.bookingStatesTargets)(typed), {
        kind: 'limitBookingStates',
        bookingStates: {
            action: 'limit',
            slotId: booking_set_fixture_js_1.TRUCK_SLOT,
            states: ['Contract'],
        },
    });
    const limited = [...roles, limit];
    const calendar = (0, index_js_1.draftResourceRowsRevision)((0, booking_states_fixture_js_1.applied)((0, resource_rows_fixture_js_1.readBase)(), limited), {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Dispatch day',
        entity: resource_rows_fixture_js_1.DELIVERY,
    });
    const viewed = [...limited, calendar];
    const crew = (0, booking_set_fixture_js_1.declare)((0, booking_states_fixture_js_1.applied)((0, resource_rows_fixture_js_1.readBase)(), viewed), [booking_set_fixture_js_1.TRUCK_SLOT, booking_set_fixture_js_1.TECH_SLOT]);
    const ids = (0, index_js_1.bookingSetIds)(resource_rows_fixture_js_1.DELIVERY, 'crew');
    await (0, booking_set_dispatch_js_1.withSetDispatch)([...viewed, crew], [
        ['custom_truck', 'T-12'],
        ['custom_technician', 'Bea'],
    ], ['D-40'], async (d) => {
        const fields = {
            bookingSet: ids.operationIds.hold,
            day: booking_set_dispatch_js_1.setDay,
            resource0: d.units['T-12'],
            resource1: d.units['Bea'],
            ...SET_DAY_HOURS('08:00', '11:00'),
        };
        const owner = d.owners['D-40'];
        const refused = await d.approve('D-40', fields);
        strict_1.default.equal((await d.groups('D-40')).size, 0, 'a set held a Quote work order');
        strict_1.default.doesNotMatch(refused.html, /Hold Delivery crew: done/u);
        // The writer refused booking.ownerStateNotAllowed (the member's limit;
        // no other code yields this sentence), and the page says so
        // naming the limited member and its own states (fix round 1).
        strict_1.default.match(refused.html, /Truck can be booked only while this Delivery work order is Contract\./u, refused.html.slice(-1600));
        for (const verb of ['accept', 'sign'])
            await d.world.invoke(`custom_delivery_work_order_action_${verb}`, {
                recordId: owner,
                expectedRevision: (await d.world.read('custom_delivery_work_order', owner)).revision,
            });
        const held = await d.approve('D-40', fields);
        strict_1.default.equal(held.status, 200, held.html.slice(-1600));
        strict_1.default.deepEqual([...(await d.groups('D-40')).values()], [['hold', 'hold']]);
    });
});
