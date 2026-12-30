"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-549 (estimate 246 s)
/**
 * BATCH-257 (CUSTOMIZE-OPEN-1, review note 7): the head start of a save, in
 * the real drafting service on the runtime login, against real go-lives made
 * by the staff worker. What was compiled is read from the step store.
 * WRITTEN-AT-APPLY-1: the live changes are never compiled again, so a head
 * start compiles nothing and a save its own change alone, on any server.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const promises_1 = require("node:fs/promises");
const node_test_1 = __importDefault(require("node:test"));
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const field = (label) => ({
    kind: 'addField',
    entity: 'northstar.app:entity.location',
    field: { type: 'text', label },
    screens: 'record',
});
(0, node_test_1.default)('a save compiles its own change only, after any number of go-lives, and the head start writes nothing', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const review = f.review;
        strict_1.default.ok(review);
        const { tenantId, environmentId } = f.realm;
        const handle = await (0, staff_preview_client_js_1.ownerSession)(f);
        const owner = await (0, request_context_js_1.staffRequestEntry)(review.runtime, () => ({
            tenantId,
            environmentId,
            digest: (0, staff_protocol_js_1.digest)(handle),
            foreground: false,
        })).enter({});
        const authoredPath = 'apps/web/release/app.authored.json';
        const authored = JSON.parse(await (0, promises_1.readFile)(authoredPath, 'utf8'));
        /** The ERP's drafting service with a store this test can read. */
        const service = () => {
            const steps = (0, index_js_1.createSandboxStepCache)();
            const drafting = new customization_service_js_1.PostgresCustomizationService({
                draftingOnly: true,
                identities: (0, composed_application_runtime_js_1.scopeIdentitiesFor)(tenantId, environmentId),
                runtimePool: review.runtime,
            }, {
                acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application'),
                capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
                compiledApplication: (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'),
                firstPartyAuthored: authored,
                providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
                stepCache: steps,
                writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
            });
            return { drafting, steps };
        };
        const live = async () => {
            const serving = await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, owner);
            strict_1.default.ok(serving);
            const { pointerId, releaseId, fence } = serving;
            return { pointerId, releaseId, fence };
        };
        const save = async (writer, label) => {
            const outcome = await writer.draftStaffPreview(field(label), owner, await live());
            strict_1.default.equal(outcome.status, 'drafted', JSON.stringify(outcome));
            return outcome;
        };
        /** Drafted, reviewed and made live by the worker, up to the last step. */
        const approved = async (label) => {
            const { patchId } = await save(review.drafting, label);
            await review.drafting.requestStaffReview(patchId, owner, await live());
            strict_1.default.deepEqual((await review.prepareRequested()).map(({ status }) => status), ['PREPARED']);
            const { rows } = await f.pool.query('SELECT preparation_id FROM platform.staff_customize_review_requests WHERE patch_id=$1', [patchId]);
            await review.approve(rows[0].preparation_id, owner.principalId);
        };
        const goLive = async () => strict_1.default.deepEqual((await review.activations()).map(({ status }) => status), ['SWAPPED_VERIFIED']);
        /** Every table's rows, and its newest row version (`xmin` is new for
         * each one written). A read may lock a row; that changes neither. */
        const written = async () => (await f.pool.query(`SELECT c.oid::regclass::text AS name, query_to_xml(format(
                 'SELECT count(*) AS n, max(xmin::text::bigint) AS x FROM %s', c.oid::regclass), false, true, '')::text AS state
               FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE c.relkind = 'r' AND n.nspname IN ('platform','north_star_internal','north_star_module')
              ORDER BY 1`)).rows;
        await approved('Dock note');
        await goLive();
        const first = (await live()).releaseId;
        const one = service();
        const before = await written();
        // Without a staff session: nothing is read.
        await one.drafting.readyToDraft({ ...owner }, first);
        await one.drafting.readyToDraft(owner, first);
        strict_1.default.equal(one.steps.size, 0, 'a live change was compiled again');
        strict_1.default.ok(before.length > 300);
        strict_1.default.deepEqual(await written(), before, 'the head start wrote');
        // A go-live between the opening and the start, and one in its middle.
        await approved('Yard note');
        const across = service();
        const running = across.drafting.readyToDraft(owner, first);
        await goLive();
        await running;
        const second = (await live()).releaseId;
        strict_1.default.notEqual(second, first);
        // The one that ran across the go-live is no obstacle to the next.
        await across.drafting.readyToDraft(owner, second);
        strict_1.default.equal(across.steps.size, 0);
        // Two live changes, and a server that has kept nothing.
        await save(across.drafting, 'Gate note');
        strict_1.default.equal(across.steps.size, 1, 'a save compiled a live change again');
    }, { drafts: true });
});
