"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.installSecondCompany = installSecondCompany;
exports.firstCompany = firstCompany;
exports.secondCompany = secondCompany;
// STORAGE-ON-1: a second company in the staff fixture's database, installed
// and run as a deployment runs it: its own realm, its owner's session, the
// staff drafting service on the runtime login and the staff worker's own
// publishing service and passes. Both companies share the managed tables.
const strict_1 = __importDefault(require("node:assert/strict"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const staff_decisions_js_1 = require("../../apps/api/src/staff-decisions.js");
const staff_drafting_js_1 = require("../../apps/api/src/staff-drafting.js");
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const staff_publisher_js_1 = require("../../apps/api/src/staff-publisher.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const staff_decision_checks_js_1 = require("./staff-decision-checks.js");
const staff_preview_client_js_1 = require("./staff-preview-client.js");
/** The fixture's `afterInstall` step: the installer adds one more company. */
async function installSecondCompany(installed) {
    const app = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
        authenticateRequest: async () => null,
        compiledApplication: installed.compiled,
        databaseUrl: installed.databaseUrl('postgres'),
        tenantSlug: 'staff-second',
        migrationsDirectory: 'db/migrations',
        providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
        capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
    });
    try {
        return {
            environmentId: app.identity.environmentId,
            tenantId: app.identity.tenantId,
        };
    }
    finally {
        await app.close();
    }
}
async function companyOf(f, parts) {
    const review = f.review;
    const { environmentId, tenantId } = f.realm;
    const handle = await (0, staff_preview_client_js_1.ownerSession)(f);
    const owner = await (0, request_context_js_1.staffRequestEntry)(review.runtime, () => ({
        tenantId,
        environmentId,
        digest: (0, staff_protocol_js_1.digest)(handle),
        foreground: false,
    })).enter({});
    const base = async () => {
        const live = await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, owner);
        strict_1.default.ok(live);
        return {
            pointerId: live.pointerId,
            releaseId: live.releaseId,
            fence: live.fence,
        };
    };
    const row = async (patch) => (await f.pool.query(`SELECT request_id, generation_id, preparation_id
           FROM platform.staff_customize_review_requests
          WHERE patch_id=$1 ORDER BY requested_at DESC, request_id LIMIT 1`, [patch])).rows[0];
    return {
        realm: f.realm,
        row,
        send: async (change) => {
            const outcome = await parts.drafting.draftStaffPreview(change, owner, await base());
            strict_1.default.equal(outcome.status, 'drafted', JSON.stringify(outcome));
            const { patchId } = outcome;
            await parts.drafting.requestStaffReview(patchId, owner, await base());
            return patchId;
        },
        pass: async () => (await parts.pass()).map((outcome) => outcome.status === 'REFUSED'
            ? (outcome.code ?? 'REFUSED')
            : outcome.status),
        approve: async (patch) => {
            const { preparation_id: preparation } = await row(patch);
            strict_1.default.ok(preparation, 'no review was prepared');
            return (await parts.approve(preparation, owner.principalId))
                .attempt;
        },
        activations: parts.activations,
    };
}
/** The fixture's own company. */
function firstCompany(f) {
    const review = f.review;
    return companyOf(f, {
        approve: review.approve,
        drafting: review.drafting,
        pass: review.prepareRequested,
        activations: async (worker) => (await review.activations(worker)).map((outcome) => outcome.status),
    });
}
/** The company `installSecondCompany` added; closed with the fixture. */
async function secondCompany(f, ids, connection) {
    const review = f.review;
    const realm = { ...f.realm, ...ids };
    await (0, staff_identity_js_1.bootstrapStaff)(f.pool, realm, {
        name: 'Pilot owner',
        contact: 'attended channel',
    });
    const release = await (0, staff_publisher_js_1.readStaffRelease)('apps/web/release/app.authored.json', 'apps/web/release/app.compiled');
    const drafts = await (0, staff_drafting_js_1.openStaffDraftingService)(review.databaseUrl('north_star_runtime'), realm, release);
    review.onClose(async () => {
        await drafts.close();
    });
    const published = await (0, staff_publisher_js_1.openStaffPublisher)(review.databaseUrl('postgres'), realm, review.verifier, release);
    review.onClose(async () => {
        await published.close();
    });
    const failures = new Map();
    return companyOf({ ...f, realm }, {
        approve: (target, author) => (0, staff_decision_checks_js_1.approveSubmittedField)(f.pool, connection, realm, target, author),
        drafting: drafts.drafting,
        pass: () => published.publisher.prepareRequestedReviews(),
        activations: async (worker) => (await (0, staff_decisions_js_1.runStaffWorkerPass)({
            verifier: review.verifier,
            publisher: published.publisher,
            failures,
            staging: new Map(),
            ...worker,
        }, realm)).activations.map((outcome) => outcome.status),
    });
}
