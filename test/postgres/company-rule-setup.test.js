"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-275 (estimate 378 s)
/**
 * COMPANY-RULES-1 slice 1, the first thing to prove: how our own setup puts a
 * company rule into the application of a customer whose people sign in. Before
 * the customer's sign-in is opened, the installer's Customize service drafts,
 * approves and makes it live as any change, and the staff server then serves
 * that release. Afterwards the database refuses the same call by design (0055):
 * docs/execution/packets/COMPANY-RULES-1-question.md. A signed-in person can
 * neither write a rule nor take one off, in code and in SQL.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const promises_1 = require("node:fs/promises");
const node_test_1 = __importDefault(require("node:test"));
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const company_rule_fixture_js_1 = require("../helpers/company-rule-fixture.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
/** One change by our own setup: the installer's service and its login. */
async function setUp(installed, change) {
    const authoredPath = 'apps/web/release/app.authored.json';
    const authored = JSON.parse(await (0, promises_1.readFile)(authoredPath, 'utf8'));
    const customize = await (0, customization_service_js_1.openCustomizationService)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, authored.package.packageId),
        firstPartyAuthored: authored,
        compiledApplication: installed.compiled,
        databaseUrl: installed.databaseUrl('postgres'),
        tenantSlug: 'staff-browser',
        migrationsDirectory: 'db/migrations',
        capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
        providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
    });
    try {
        const draft = await customize.service.draft(change, 'visualBuilder');
        strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
        await customize.service.approve(draft.patchId);
        const live = await customize.service.activate(draft.patchId);
        return { patchId: draft.patchId, releaseId: live.releaseId };
    }
    finally {
        await customize.close();
    }
}
(0, node_test_1.default)('our setup puts a rule into a customer’s application before their sign-in opens, the staff server serves it, and nobody signed in can write one', { timeout: 900_000 }, async () => {
    let installed;
    let rule;
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const review = f.review;
        const { tenantId, environmentId } = f.realm;
        const handle = await (0, staff_preview_client_js_1.ownerSession)(f);
        const owner = await (0, request_context_js_1.staffRequestEntry)(review.runtime, () => ({
            tenantId,
            environmentId,
            digest: (0, staff_protocol_js_1.digest)(handle),
            foreground: false,
        })).enter({});
        const live = await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, owner);
        strict_1.default.ok(live);
        strict_1.default.equal(live.releaseId, rule.releaseId, 'the staff server serves another release than the one with the rule');
        const { rows } = await f.pool.query(`SELECT platform.document_app($1,$2,$3)->'logicBlocks' AS blocks`, [tenantId, environmentId, live.releaseId]);
        strict_1.default.deepEqual(rows[0].blocks.map((one) => one.logicBlockId), [company_rule_fixture_js_1.CLEANING_RULE]);
        // The signed-in owner's own pages come from that release.
        const visit = (0, staff_preview_client_js_1.transport)(f, handle);
        const list = await visit('/?surface=northstar.app%3Asurface.custom_hire_list');
        // The page first chooses the owner's company, then answers.
        const page = list.location ? await visit(list.location) : list;
        strict_1.default.equal(page.status, 200, page.location);
        strict_1.default.match(page.html, /Hires?\b/u, 'the customer’s own type is not served');
        const base = {
            pointerId: live.pointerId,
            releaseId: live.releaseId,
            fence: live.fence,
        };
        // A signed-in person: neither written nor taken off.
        for (const change of [(0, company_rule_fixture_js_1.cleaningRule)(), company_rule_fixture_js_1.takeOffCleaningRule]) {
            const outcome = await review.drafting.draftStaffPreview(change, owner, base);
            strict_1.default.equal(outcome.status === 'unsupported' && outcome.missingCapability, 'company rules here', `${change.kind}: ${JSON.stringify(outcome)}`);
        }
        // Nor is the one we wrote sent for review by them.
        await strict_1.default.rejects(review.drafting.requestStaffReview(rule.patchId, owner, base), /This saved change is unavailable/u);
        // In SQL: a real review of an approval stops being one when the stored
        // change is a rule, or takes one off.
        const saved = await review.drafting.draftStaffPreview({
            kind: 'requireApproval',
            entity: 'northstar.app:entity.purchase_order',
            action: 'Release order',
        }, owner, base);
        strict_1.default.ok(saved.status === 'drafted', JSON.stringify(saved));
        const { preparationId } = await review.prepare(saved.patchId, owner, base);
        const termsWith = async (change) => {
            const client = await f.pool.connect();
            try {
                await client.query('BEGIN');
                await client.query("SET LOCAL session_replication_role = 'replica'");
                if (change)
                    await client.query(`UPDATE platform.customization_patches k SET payload=c.bytes, patch_kind=$2::jsonb->>'kind', payload_digest=encode(sha256(c.bytes),'hex')
                   FROM (SELECT convert_to($2::jsonb::text,'UTF8') AS bytes) c WHERE k.patch_id=$1`, [saved.patchId, JSON.stringify(change)]);
                await client.query("SET LOCAL session_replication_role = 'origin'");
                return (await client.query(`SELECT north_star_internal.staff_release_terms($1,$2,$3,'customize') AS terms`, [tenantId, environmentId, preparationId])).rows[0].terms;
            }
            finally {
                await client.query('ROLLBACK');
                client.release();
            }
        };
        strict_1.default.ok(await termsWith(null), 'the approval itself is reviewable');
        for (const change of [(0, company_rule_fixture_js_1.cleaningRule)(), company_rule_fixture_js_1.takeOffCleaningRule])
            strict_1.default.equal(await termsWith(change), null, `the database shows a reviewer ${change.kind}`);
        // And from now on our own setup is refused by the database.
        await strict_1.default.rejects(setUp(installed, company_rule_fixture_js_1.takeOffCleaningRule), (error) => {
            strict_1.default.equal(error.code, '42501', String(error.message));
            strict_1.default.match(String(error.message), /permission denied for table customization_patches/u);
            return true;
        });
    }, {
        drafts: true,
        afterInstall: async (at) => {
            installed = at;
            await setUp(at, { kind: 'changeSet', patches: (0, company_rule_fixture_js_1.hireDesign)() });
            rule = await setUp(at, (0, company_rule_fixture_js_1.cleaningRule)());
        },
    });
});
