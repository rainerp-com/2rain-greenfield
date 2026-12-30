"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.roleLabel = exports.roleArchive = exports.roleUpdate = exports.roleRead = exports.roleCreate = exports.roleTransaction = exports.selectedRole = exports.ns = void 0;
exports.publishStockAction = publishStockAction;
exports.proposedRoleRelease = proposedRoleRelease;
/**
 * CI-SPEED-1: the shared world of ../postgres/staff-published-assignment.test.ts's parts,
 * moved here unchanged when the file was split by top-level test
 * (scripts/split-test-file.mjs). Importing it registers the suite's hooks.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const staff_planning_session_js_1 = require("./staff-planning-session.js");
const staff_preview_client_js_1 = require("./staff-preview-client.js");
const staff_priced_receipt_js_1 = require("./staff-priced-receipt.js");
const node_fs_1 = require("node:fs");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const staff_role_selection_js_1 = require("../../packages/customization/src/staff-role-selection.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const composed_application_suite_js_1 = require("./composed-application-suite.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
// BUILDER-STAFF-ASSIGN-1: the company role assignment path for an
// owner-published stock action, driven by real passkey sign-ins. The only
// staff member who could assign the role is the owner, and a staff owner may
// grant only with a release approver eligibility (0118 staff_membership_
// authority). OWNER-SEAT-1: the attended install step records that licence,
// so no operator supplies it; the owner still cannot assign a role to
// themself (0118's self-assignment refusal).
//
// BUILDER-STAFF-PUBLISHED-GRANT-1: the supported workflow: the owner assigns
// and later removes the published Admin version on the decisions page with a
// passkey, the verifier login applies each proof, and the invited member's
// own signed-in session shows the published stock action available only
// between the verified grant and the verified revocation.
//
// BUILDER-STAFF-ASSIGNED-WRITE-1: an invited member must be able to
// create both kinds of order against existing parties. Opening either
// order must leave physical inventory unchanged. Stock list access is separate
// from reading these two order types and remains an open issue.
// The member receives the published role only through the verified
// assignment above.
exports.ns = 'northstar.app:';
/** Publish both directions before choosing the company role version. */
async function publishStockAction(f) {
    const session = await (0, staff_planning_session_js_1.planningSession)(f);
    const { pool, review, handle, visit, builder, tenantId, environmentId } = session;
    const stock = (0, index_js_1.deriveLineStockIds)(exports.ns + 'entity.custom_dispatch_orders_lines');
    const publish = async (settings) => {
        const before = await session.active();
        const form = new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'),
            previewHeaderLink: exports.ns + 'entity.party',
            previewLink: exports.ns + 'entity.item',
            previewLinkLabel: 'Product',
            previewLines: 'Entries',
            previewValue: 'Requested',
            previewType: 'exactDecimal',
            ...settings,
        });
        const proposal = await visit(builder, form);
        strict_1.default.equal(proposal.status, 200, 'expected a stock proposal');
        form.set('previewSave', (0, staff_preview_client_js_1.field)(proposal.html, 'previewSave'));
        const saved = await visit(builder, form);
        strict_1.default.equal(saved.status, 200, 'expected a saved plan');
        form.delete('previewSave');
        const token = (0, staff_preview_client_js_1.field)(saved.html, 'previewReview');
        form.set('previewReview', token);
        const sent = await visit(builder, form);
        strict_1.default.ok(sent.html.includes('Sent for review'));
        const patch = token.split('.')[0];
        const terms = (await pool.query(`SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
         FROM platform.release_activation_preparations
        WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, patch])).rows[0].terms;
        await review.approve(terms.preparation, session.actor.principalId);
        strict_1.default.equal((await review.activate(patch)).status, 'activated');
        const live = await session.active();
        strict_1.default.notEqual(live.release, before.release);
        return live;
    };
    const outbound = await publish({
        previewLabel: 'Dispatch orders',
        previewHeaderLinkLabel: 'Customer',
        previewStock: 'demandAndTakeWithCost',
    });
    strict_1.default.deepEqual(outbound.flows.map((flow) => flow.settledStockOperationId), [stock.takeOperationId]);
    const live = await publish({
        previewLabel: 'Source requests',
        previewHeaderLinkLabel: 'Supplier',
        previewStock: 'supply',
        previewColumn1: 'Unit',
        previewFormat1: 'shortCode',
        previewColumn2: 'Unit rate',
        previewFormat2: 'exactDecimal',
        previewColumn3: 'Amount',
        previewFormat3: 'money',
    });
    const supply = live.flows.find((flow) => flow.quantityFieldId ===
        exports.ns + 'field.custom_source_requests_lines_requested');
    strict_1.default.ok(supply && supply.direction === 'supply');
    strict_1.default.deepEqual(supply.states, [exports.ns + 'state.custom_source_requests_open']);
    strict_1.default.deepEqual(live.flows, [...outbound.flows, supply], 'publishing supply must keep the demand plan');
    // The owner creates the customer. A company role need not include
    // authority to create a new shared customer for an employee to use one.
    const { create } = await (0, staff_priced_receipt_js_1.staffStockCommands)(f, handle);
    const customer = await create('party', {
        number: 'C-01',
        name: 'Customer A',
    });
    const supplier = await create('party', {
        number: 'S-01',
        name: 'Supplier A',
    });
    const item = await (0, staff_preview_client_js_1.createMaterial)(f, handle);
    return {
        stock,
        live,
        owner: session.actor.principalId,
        customer,
        supplier,
        item,
    };
}
// BUILDER-ROLE-CATALOG-PROOF-1: a staff role made by proposeStaffRole, not the
// Admin role. The test installs a release whose staff roles are exactly the
// proposal, through the existing test-only installation paths
// (compileCandidateEnvelope runs the release compiler on the edited authored
// definition; withStaffBrowser's `initial` installs that envelope). This is
// NOT a product path: no reviewed Customize change adds a staff role yet.
// The first grantor is the same disclosed test-only operator setup as above.
// Everything else is the supported signed-in workflow: the owner assigns the
// proposed role version on the decisions page with a passkey, the verifier
// login applies the proof, and only the member's own session shows its effect.
exports.selectedRole = {
    roleKey: 'stock-count-desk',
    label: 'Stock count desk',
    permissionIds: [
        exports.ns + 'permission.inventory_transaction_create',
        exports.ns + 'permission.inventory_transaction_read',
    ],
};
async function proposedRoleRelease() {
    const authored = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const compiled = (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled');
    const released = (0, index_js_2.parseNormalizedApplicationPackageJson)((0, composed_application_runtime_js_1.parseCompiledApplication)(compiled).application.normalizedDefinitionBytes);
    const proposal = (0, staff_role_selection_js_1.proposeStaffRole)(released, exports.selectedRole);
    strict_1.default.equal(proposal.status, 'proposed', JSON.stringify(proposal));
    if (proposal.status !== 'proposed')
        throw new Error('unreachable');
    strict_1.default.deepEqual(proposal.role, {
        roleKey: exports.selectedRole.roleKey,
        label: exports.selectedRole.label,
        applicationPermissions: [...exports.selectedRole.permissionIds].sort(),
        manageStaff: false,
    });
    // The authored and normalized role lists share one shape.
    const candidate = {
        ...authored,
        staffRoles: structuredClone(proposal.staffRoles),
    };
    return {
        authored: candidate,
        compiled: await (0, composed_application_suite_js_1.compileCandidateEnvelope)(compiled, candidate, false),
        proposal,
    };
}
// ROLE-PUBLISH-SIGNED-1: the signed-in owner composes a company staff role in
// the Builder from permissions the published definition declares, as an
// ordinary reviewed Customize change: preview, save, send for review, a
// different person's passkey approval, and the existing activation. The owner
// then assigns it with the existing passkey flow; the employee can do exactly
// the two selected things, in the assigned company only, until revocation.
//
// Disclosed test-only operator setup (another packet owns first grants in a
// blank company): the owner's Customize author grant (grantPreview, inside
// planningSessionFor), the reviewer's decision membership and approver
// eligibility (inviteReviewer), and the owner's approver eligibility, which a
// staff owner needs to grant a role (staff-published-assignment.test.ts).
// Activation after approval is the same service call every Customize change
// uses today.
exports.roleTransaction = exports.ns + 'entity.inventory_transaction';
exports.roleCreate = exports.ns + 'permission.inventory_transaction_create';
exports.roleRead = exports.ns + 'permission.inventory_transaction_read';
exports.roleUpdate = exports.ns + 'permission.inventory_transaction_update';
exports.roleArchive = exports.ns + 'permission.inventory_transaction_archive';
exports.roleLabel = 'Stock count desk';
