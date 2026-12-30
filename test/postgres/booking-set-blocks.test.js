"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-405 (estimate 306 s)
/**
 * X17-S4b1 (docs/design-notes/X17-S4.md §2, §5, §6): a booking set built only
 * by Customize members, served through the merged X17-S3 writer and the
 * owner's record page: a resource block declared before the set, one declared after it,
 * and the set's retire, each keep blocked units out of the set.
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
(0, node_test_1.default)('block-then-set, set-then-block and set retire keep the block', async () => {
    const b = (0, booking_set_fixture_js_1.blockFixture)();
    const ready = (type) => ({
        [(0, booking_set_fixture_js_1.CONDITION)(type)]: (0, booking_set_fixture_js_1.OPTION)(type, 'ready'),
    });
    const offline = (type) => ({
        [(0, booking_set_fixture_js_1.CONDITION)(type)]: (0, booking_set_fixture_js_1.OPTION)(type, 'offline'),
    });
    await (0, booking_set_dispatch_js_1.withSetDispatch)(b.chain, [
        ['custom_truck', 'T-12', ready('truck')],
        ['custom_truck', 'T-14', offline('truck')],
        ['custom_technician', 'Bea', ready('technician')],
        ['custom_technician', 'Ivo', offline('technician')],
    ], ['D-32', 'D-33', 'D-34'], async (d) => {
        const review = (owner, truck, tech, at) => d.post(owner, {
            bookingSet: ids.operationIds.hold,
            day: booking_set_dispatch_js_1.setDay,
            resource0: d.units[truck],
            resource1: d.units[tech],
            ...hours(at, at.replace(/^(\d\d)/u, (h) => String(Number(h) + 1).padStart(2, '0')), 2),
            review: 'yes',
        });
        const refused = (html) => html.includes('No longer available. Choose another resource or time.');
        // Block-then-set: the Truck block was declared before the set.
        const first = await review('D-32', 'T-14', 'Bea', '08:00');
        strict_1.default.ok(refused(first.html), 'an offline truck passed the set review');
        strict_1.default.equal((await d.groups('D-32')).size, 0);
        // Set-then-block: the Technician block is declared after the set.
        await d.publish(b.technicianBlock);
        const second = await review('D-33', 'T-12', 'Ivo', '10:00');
        strict_1.default.ok(refused(second.html), 'an offline technician passed the set review');
        const fine = await d.approve('D-33', {
            bookingSet: ids.operationIds.hold,
            day: booking_set_dispatch_js_1.setDay,
            resource0: d.units['T-12'],
            resource1: d.units['Bea'],
            ...hours('10:00', '11:00', 2),
        });
        strict_1.default.equal(fine.status, 200, fine.html.slice(-1600));
        strict_1.default.equal((await d.groups('D-33')).size, 1);
        // Set retire keeps the block: the members still carry it.
        await d.publish(b.retire);
        const hold = async (role, unit) => {
            const owner = await d.world.read('custom_delivery_work_order', d.owners['D-34']);
            try {
                const r = await d.world.invoke('custom_delivery_work_order_' + role + '_hold', {
                    recordId: d.owners['D-34'],
                    expectedRevision: owner.revision,
                    arguments: {
                        resourceId: d.units[unit],
                        quantity: '1',
                        interval: {
                            kind: 'time',
                            start: booking_set_dispatch_js_1.setDay + 'T14:00',
                            end: booking_set_dispatch_js_1.setDay + 'T15:00',
                        },
                    },
                });
                return JSON.stringify(r);
            }
            catch (error) {
                return String(error.message);
            }
        };
        for (const [role, unit] of [
            ['truck', 'T-14'],
            ['technician', 'Ivo'],
        ])
            strict_1.default.match(await hold(role, unit), /resourceBlocked/u, unit);
        strict_1.default.match(await hold('truck', 'T-12'), /"state":"hold"/u);
    });
});
