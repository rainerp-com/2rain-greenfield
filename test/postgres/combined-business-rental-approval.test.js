"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-393 (estimate 310 s)
/**
 * COMBINED-BUSINESS-1, operating shard: the rental quote's approval. On the
 * combined rental, repair and distribution application (all fifteen
 * publishable changes installed) the owner names the quote's approver in
 * Customize (OWNER-APPROVER-1: a staff role, published through draft,
 * independent approval and go-live), the named approver decides the request
 * on the record page, and the quote is accepted and reserved. The unit goes
 * out and back in combined-business-rental; the role goes live in
 * combined-business-rental-role (two go-lives in one file left no room under
 * its limit on a slow runner).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_rental_js_1 = require("../helpers/combined-business-rental.js");
const combined_business_world_js_1 = require("../helpers/combined-business-world.js");
const staff_role_assignment_js_1 = require("../helpers/staff-role-assignment.js");
(0, node_test_1.default)('the combined business approves a rental quote', { timeout: 470_000 }, async (t) => {
    const batches = (0, combined_business_world_js_1.combinedBatches)();
    await (0, combined_business_world_js_1.withCombinedBusiness)('combined-rental-approval', { from: batches.length, to: batches.length }, async (w) => {
        const { app } = w;
        const observed = new Set();
        const { order, move, viewAs, ask } = await (0, combined_business_rental_js_1.rentalOrder)(w);
        await t.test('the owner names the approver; the named approver decides on the record page; then accepted and reserved', async () => {
            await strict_1.default.rejects(move('approve', order), /This action needs an approval of the current version of the record\./u);
            // The owner, in Customize, names the "Rental desk" role as the
            // quote's approver: draft, an independent approval and go-live.
            // The role is installed; combined-business-rental-role publishes
            // it the same way.
            await (0, combined_business_rental_js_1.publishChange)(w, {
                kind: 'requireApproval',
                entity: `${agent_world_js_1.NS}:entity.${combined_business_rental_js_1.ORDER}`,
                action: 'Approve',
                approver: { kind: 'role', roleKey: 'rental-desk' },
            });
            // The owner gives the manager that role in the company, by a signed
            // staff decision. Disclosed fixtures: the accounts and the owner's
            // session are rows, and the manager and buyer act by demo cookie.
            const [tenantId, environmentId, managerId] = await viewAs('manager', async (view) => [
                view.tenantId,
                view.environmentId,
                view.principalId,
            ]);
            const admin = new pg_1.default.Pool({ ...w.database.connection, max: 2 });
            try {
                await (0, staff_role_assignment_js_1.withStaffOwner)(admin, w.database.connection, { tenantId, environmentId }, async ({ account, give }) => give(await account('Mo Manager', managerId), 'Rental desk'));
                const approvalId = await ask();
                const recordPage = new URL('/', app.baseUrl);
                recordPage.searchParams.set('surface', `${agent_world_js_1.NS}:surface.${combined_business_rental_js_1.ORDER}_detail`);
                recordPage.searchParams.set('record', order);
                recordPage.searchParams.set(`${agent_world_js_1.NS}:parameter.${combined_business_rental_js_1.ORDER}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
                const pageOf = async (actor) => (await fetch(recordPage, {
                    headers: { cookie: `northstar-demo-actor=${actor}` },
                })).text();
                const offered = (html) => html.includes('data-record-approval-decide') &&
                    html.includes(`name="approvalId" value="${approvalId}"`);
                strict_1.default.equal(offered(await pageOf('buyer')), false, 'the record page offers the decision to someone the owner did not name');
                strict_1.default.ok(offered(await pageOf('manager')), 'the named approver sees the request on the record page');
                const decisions = new URL('/?recordApprovals', app.baseUrl);
                const press = await fetch(decisions, {
                    method: 'POST',
                    headers: {
                        origin: decisions.origin,
                        cookie: 'northstar-demo-actor=manager',
                    },
                    body: new URLSearchParams({
                        approvalId,
                        decision: 'APPROVED',
                        reason: 'Rate and dates checked',
                    }),
                });
                strict_1.default.equal(press.status, 200);
                const decided = (await admin.query(`SELECT d.decided_by::text, d.decided_as
                     FROM platform.record_move_approval_decisions d
                    WHERE d.approval_id = $1`, [approvalId])).rows;
                strict_1.default.deepEqual(decided, [
                    { decided_by: managerId, decided_as: 'named-approver' },
                ]);
            }
            finally {
                await admin.end();
            }
            // The form that names an approver by clicking is walked in
            // owner-clicks-approval-people; here the change is drafted.
            observed.add('G11-rental-approval');
            await move('approve', order);
            await move('accept', order);
            await move('reserve', order);
        });
        (0, combined_business_rental_js_1.assertGapsSeen)('postgres/combined-business-rental-approval.test.ts', observed);
    }, 'fifteen', [combined_business_rental_js_1.RENTAL_DESK]);
});
