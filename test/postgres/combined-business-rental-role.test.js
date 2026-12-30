"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-480 (estimate 275 s)
/**
 * COMBINED-BUSINESS-1, operating shard: on the combined rental, repair and
 * distribution application the owner makes the "Rental desk" staff role that
 * holds the quote's approve right, in Customize: draft, an independent
 * approval and go-live; then gives it to the manager by a signed staff
 * decision. combined-business-rental-approval starts from this role and names
 * it as the approver (together the two go-lives ran up to the limit of one
 * test on GitHub).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const combined_business_rental_js_1 = require("../helpers/combined-business-rental.js");
const combined_business_world_js_1 = require("../helpers/combined-business-world.js");
const staff_role_assignment_js_1 = require("../helpers/staff-role-assignment.js");
(0, node_test_1.default)('the combined business publishes the role that approves its rental quotes', { timeout: 470_000 }, async () => {
    const at = (0, combined_business_world_js_1.combinedBatches)().length;
    await (0, combined_business_world_js_1.withCombinedBusiness)('combined-rental-role', { from: at, to: at }, async (w) => {
        const { order, move, viewAs } = await (0, combined_business_rental_js_1.rentalOrder)(w);
        await (0, combined_business_rental_js_1.publishChange)(w, combined_business_rental_js_1.RENTAL_DESK);
        const [tenantId, environmentId, managerId] = await viewAs('manager', async (view) => [view.tenantId, view.environmentId, view.principalId]);
        const admin = new pg_1.default.Pool({ ...w.database.connection, max: 2 });
        try {
            await (0, staff_role_assignment_js_1.withStaffOwner)(admin, w.database.connection, { tenantId, environmentId }, async ({ account, give }) => give(await account('Mo Manager', managerId), 'Rental desk'));
        }
        finally {
            await admin.end();
        }
        // The role alone approves nothing: the quote still asks.
        await strict_1.default.rejects(move('approve', order), /This action needs an approval of the current version of the record\./u);
    });
});
