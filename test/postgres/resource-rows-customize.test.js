"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-586 (estimate 114 s)
/**
 * X17-S4a (docs/design-notes/X17-S4.md §1.6, §6): a resource-row calendar
 * built only by Customize members serves D-31 on its truck and technician
 * rows; without See Delivery work order bookings only Busy remains.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const dispatch_customize_js_1 = require("../helpers/dispatch-customize.js");
const BOOKINGS = 'northstar.app:permission.custom_delivery_work_order_bookings';
(0, node_test_1.default)('a member-built calendar shows the booking; without the bookings grant only Busy', async () => {
    await (0, dispatch_customize_js_1.withCustomizeDispatch)(async ({ admin, owner, units, window }) => {
        for (const [index, unit] of [
            [0, 'T-12'],
            [1, 'Bea'],
        ]) {
            const shown = await window(index, [units[unit]]);
            strict_1.default.ok(shown.segments.some((s) => s.kind === 'booking' && s.ownerId === owner), JSON.stringify(shown));
        }
        const idle = await window(0, [units['T-14']]);
        strict_1.default.equal(idle.segments.length, 0, JSON.stringify(idle));
        const hidden = await admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL RETURNING role_id', [BOOKINGS]);
        strict_1.default.ok(hidden.rowCount, 'the manager holds See Delivery work order bookings');
        const busy = await window(0, [units['T-12']]);
        strict_1.default.deepEqual(busy.segments.map((s) => s.kind), ['busy'], 'without the bookings grant a viewer sees only Busy');
        strict_1.default.ok(!JSON.stringify(busy).includes(owner));
    });
});
