"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.planningSession = planningSession;
exports.passkeyPlanningSession = passkeyPlanningSession;
exports.ownerOnlySession = ownerOnlySession;
exports.assertEnrolledAuthor = assertEnrolledAuthor;
exports.planningSessionFor = planningSessionFor;
exports.planGrant = planGrant;
exports.ownerHolds = ownerHolds;
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_builder_preview_js_1 = require("./staff-builder-preview.js");
const staff_browser_sign_in_js_1 = require("./staff-browser-sign-in.js");
const staff_passkey_review_js_1 = require("./staff-passkey-review.js");
const staff_preview_client_js_1 = require("./staff-preview-client.js");
const staff_worker_process_js_1 = require("./staff-worker-process.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const item_flow_js_1 = require("../../packages/canonical-model/src/item-flow.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
async function planningSession(f) {
    return beginPlanning(f, await (0, staff_preview_client_js_1.ownerSession)(f));
}
// The owner enrolls and signs in through Chromium. Continue over the existing
// HTTPS transport with that same application session. The preview permission
// and reviewer eligibility still come from the fixture.
async function passkeyPlanningSession(f, beforeGrant = 'browser') {
    strict_1.default.ok(f.review);
    const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
    f.review.onClose(() => browser.close());
    const { context, page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
    const cookie = (await context.cookies(f.realm.erpOrigin)).find((entry) => entry.name === '__Host-erp-session');
    strict_1.default.ok(cookie?.secure && cookie.httpOnly && cookie.value);
    const approve = await (0, staff_passkey_review_js_1.inviteReviewer)(f, browser, page, beforeGrant);
    await context.close();
    const session = await beginPlanning(f, cookie.value);
    return { ...session, review: { ...session.review, approve } };
}
/**
 * OWNER-JOURNEYS-2: the from-blank owner, with no operator or service step.
 * The owner enrols and signs in through Chromium on a blank company (no
 * seeded location), creates the first location on its signed-in form, and
 * invites and names the design reviewer (`inviteNamedReviewer`). The
 * deployment's staff worker process runs for the rest of the journey and
 * makes each approved design live.
 */
async function ownerOnlySession(f, 
// OWNER-JOURNEYS-4 (review B1): a click-through journey clicks the first
// location in the owner's own page and returns its record id; otherwise
// the signed-in form post the test assembles (`createLocation`).
firstLocation) {
    strict_1.default.ok(f.review);
    strict_1.default.equal(f.locationId, '', 'the fixture seeded a location');
    const worker = (0, staff_worker_process_js_1.startStaffWorkerProcess)(f);
    const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
    f.review.onClose(() => browser.close());
    const { context, page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
    const cookie = (await context.cookies(f.realm.erpOrigin)).find((entry) => entry.name === '__Host-erp-session');
    strict_1.default.ok(cookie?.secure && cookie.httpOnly && cookie.value);
    f.locationId = firstLocation
        ? await firstLocation(page)
        : await (0, staff_preview_client_js_1.createLocation)(f, cookie.value);
    const session = await beginPlanning(f, cookie.value);
    const approve = await (0, staff_passkey_review_js_1.inviteNamedReviewer)(f, browser, page, session.actor.principalId, worker);
    // OWNER-JOURNEYS-4: the owner's own signed-in browser page (scripts and
    // styles on, the cookie its sign-in set), for the click-through journeys.
    return {
        ...session,
        worker,
        owner: { browser, context, page },
        review: { ...session.review, approve },
    };
}
// Check the author observed by the workflow independently of the login helper.
// The fixture-only owner session has no registered credential.
async function assertEnrolledAuthor(session) {
    const owner = await session.pool.query(`SELECT 1 FROM platform.staff_accounts a
         JOIN platform.staff_credentials c USING (tenant_id, environment_id, principal_id)
        WHERE a.tenant_id=$1 AND a.environment_id=$2 AND a.principal_id=$3
          AND a.display_name='Pilot owner' AND a.status='active' AND c.revoked_at IS NULL`, [session.tenantId, session.environmentId, session.actor.principalId]);
    strict_1.default.equal(owner.rowCount, 1, 'expected the enrolled owner as author');
}
// ROLE-PUBLISH-SIGNED-1: a planning session over an ERP session the caller
// already signed in (for example the owner's own Chromium session).
function planningSessionFor(f, handle) {
    return beginPlanning(f, handle);
}
async function beginPlanning(f, handle) {
    const { pool, review, realm } = f;
    strict_1.default.ok(review);
    // OWNER-SEAT-1 (owner ruling 3): the install seat holds the Customize
    // author grant; no fixture or operator supplies it.
    const author = await pool.query(`SELECT FROM platform.current_policy_permission_grants g
       JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
       JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
       JOIN platform.staff_accounts a USING (tenant_id,environment_id,principal_id)
      WHERE r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
        AND a.display_name='Pilot owner' AND m.revoked_at IS NULL AND r.revoked_at IS NULL
        AND g.revoked_at IS NULL AND g.permission_id='northstar.runtime:permission.customize_author'`, [realm.tenantId, realm.environmentId]);
    strict_1.default.equal(author.rowCount, 1, 'the install seat did not give the owner the Customize author grant');
    const visit = (0, staff_preview_client_js_1.transport)(f, handle);
    const { builder } = (0, staff_builder_preview_js_1.previewPaths)(f);
    const { tenantId, environmentId } = realm;
    const actor = await (0, request_context_js_1.staffRequestEntry)(review.runtime, () => ({
        tenantId,
        environmentId,
        digest: (0, staff_protocol_js_1.digest)(handle),
        foreground: false,
    })).enter({});
    const active = async () => {
        const serving = await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, actor);
        strict_1.default.ok(serving);
        const revision = await pool.query(`SELECT convert_from(v.desired_state,'UTF8')::jsonb AS definition
       FROM platform.tenant_releases r
       JOIN platform.app_package_revisions v ON (v.tenant_id,v.revision_id)=(r.tenant_id,r.app_package_revision_id)
       WHERE r.tenant_id=$1 AND r.environment_id=$2 AND r.release_id=$3`, [tenantId, environmentId, serving.releaseId]);
        strict_1.default.equal(revision.rowCount, 1);
        return {
            release: serving.releaseId,
            generation: {
                releaseId: serving.releaseId,
                pointerId: serving.pointerId,
                fence: serving.fence,
            },
            definition: revision.rows[0]
                .definition,
            permissions: revision.rows[0].definition.permissions,
            relations: revision.rows[0].definition.relations,
            flows: (0, item_flow_js_1.itemFlowsOf)(revision.rows[0].definition),
        };
    };
    return {
        pool,
        review,
        handle,
        visit,
        builder,
        tenantId,
        environmentId,
        actor,
        active,
        // OWNER-JOURNEYS-4: the journey's scoreboard, where the design helpers
        // record the steps a person does not yet click (absent for older tests).
        debts: f.debts,
    };
}
function planGrant(f, permissions) {
    const { pool, realm: { tenantId, environmentId }, } = f;
    const bindings = (0, current_policy_js_1.currentPolicyBindingsFromPermissions)(permissions);
    const grant = async (id) => {
        const permission = bindings.find((p) => p.permissionId === id);
        strict_1.default.ok(permission, 'missing plan grant ' + id);
        // OWNER-JOURNEYS-2: a from-blank journey writes nothing here. The
        // re-synced seat must already hold the permission; anything else would
        // be the retired operator grant, which fails the journey.
        if (f.debts) {
            if (!(await ownerHoldsNow(pool, { tenantId, environmentId }, permission)))
                f.debts.record('operatorGrantsPublishedPermission');
            return;
        }
        // The seat re-sync normally already holds it; a seat row a test revoked
        // (`unseatOwner`, disclosed fixture state) is restored.
        await ownerHolds(pool, { tenantId, environmentId }, permission);
    };
    return grant;
}
/** The owner seat holds `binding` now (not revoked). Reads only. */
async function ownerHoldsNow(pool, realm, binding) {
    const held = await pool.query(`SELECT FROM platform.current_policy_permission_grants g
       JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      WHERE r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner' AND r.revoked_at IS NULL
        AND (g.permission_id,g.resource_id)=($3,$4) AND g.revoked_at IS NULL`, [
        realm.tenantId,
        realm.environmentId,
        binding.permissionId,
        binding.resourceId,
    ]);
    return held.rowCount === 1;
}
/**
 * OWNER-SEAT-1: makes `binding` held by the owner: a no-op when seated, it
 * restores a row a test revoked, and adds a row the seat does not cover.
 */
async function ownerHolds(pool, realm, binding) {
    await pool.query(`INSERT INTO platform.current_policy_permission_grants
       (tenant_id,environment_id,role_id,permission_id,resource_id)
     SELECT tenant_id,environment_id,role_id,$3,$4 FROM platform.current_policy_roles
      WHERE tenant_id=$1 AND environment_id=$2 AND role_key='staff-owner' AND revoked_at IS NULL
     ON CONFLICT (tenant_id,environment_id,role_id,permission_id)
     DO UPDATE SET revoked_at=NULL WHERE current_policy_permission_grants.revoked_at IS NOT NULL`, [
        realm.tenantId,
        realm.environmentId,
        binding.permissionId,
        binding.resourceId,
    ]);
    const held = await pool.query(`SELECT FROM platform.current_policy_permission_grants g
       JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      WHERE r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner' AND r.revoked_at IS NULL
        AND (g.permission_id,g.resource_id)=($3,$4) AND g.revoked_at IS NULL`, [
        realm.tenantId,
        realm.environmentId,
        binding.permissionId,
        binding.resourceId,
    ]);
    strict_1.default.equal(held.rowCount, 1, 'the owner does not hold ' + binding.permissionId);
}
