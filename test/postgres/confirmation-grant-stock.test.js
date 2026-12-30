"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-347 (estimate 146 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
// TASKS-SURVIVE-2 (ruling 3): the attested stock doors keep single use where
// it is today. A stock document reviewed on a server with issuing on (a
// stored `g2.` grant) is posted on a second server, pressed again there, on
// the first and after a "restart" (a fresh runtime): every press returns the
// one committed posting; one movement, one consumed attestation. Another
// person's press is refused.
const BUYER = { headers: { cookie: 'northstar-demo-actor=buyer' } };
function databaseUrl(pool) {
    const o = pool.options;
    return `postgresql://${o.user}@${o.host}:${String(o.port)}/${o.database}`;
}
for (const effect of ['issue', 'receive'])
    (0, node_test_1.default)(`TASKS-SURVIVE-2: a reviewed stock document (${effect === 'issue' ? 'Take from stock' : 'Receive stock'}) is posted once from a stored grant on any server`, { timeout: 900_000 }, async (t) => (0, document_stock_world_js_1.withStockDocuments)(false, async ({ f, pool, manager, draft, review, post }) => {
        const slug = effect === 'receive' ? 'document-stock-receive' : 'document-stock';
        const counts = async () => (await pool.query(`SELECT (SELECT count(*)::int FROM platform.inventory_movement_facts WHERE source_record_id=$1) AS facts,
                    (SELECT count(*)::int FROM platform.inventory_document_grants WHERE source_record_id=$1 AND consumed_at IS NOT NULL) AS posts`, [d.id])).rows[0];
        const server = () => (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            compiledApplication: f.application,
            databaseUrl: databaseUrl(pool),
            tenantSlug: slug,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            localDemoIdentity: true,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        });
        const d = await draft('2', undefined, true);
        const ready = await review(d.id);
        strict_1.default.match(ready.grant, /^g2\.[A-Za-z0-9_-]{43}$/u);
        const pressOn = (other, key, who = manager) => other.entry.run(who, (view) => other.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: f.operation.operationId,
            input: ready.review.input,
            confirmationGrant: ready.grant,
            idempotencyKey: key,
        }, other.operationMediation.issueInvocation(view, 'UI')));
        let second = await server();
        try {
            await t.test('another person cannot post the reviewed page', async () => {
                await strict_1.default.rejects(pressOn(second, (0, node_crypto_1.randomUUID)(), BUYER), /confirmation grant is expired or unknown/u);
                strict_1.default.deepEqual(await counts(), { facts: 0, posts: 0 });
            });
            const key = (0, node_crypto_1.randomUUID)();
            const first = await pressOn(second, key);
            strict_1.default.equal(first.outcome, 'succeeded');
            await t.test('pressed again on the same server, on the first and after a restart: one posting', async () => {
                strict_1.default.deepEqual((await pressOn(second, key)).trust, first.trust);
                strict_1.default.deepEqual((await post(ready, key)).trust, first.trust);
                await second.close();
                second = await server();
                strict_1.default.deepEqual((await pressOn(second, key)).trust, first.trust);
                strict_1.default.deepEqual(await counts(), { facts: 1, posts: 1 });
                const { rows: [fact], } = await pool.query('SELECT quantity_delta::text AS q FROM platform.inventory_movement_facts WHERE source_record_id=$1', [d.id]);
                strict_1.default.equal(fact?.q, effect === 'issue'
                    ? '-2.000000000000000000'
                    : '2.000000000000000000');
            });
        }
        finally {
            await second.close();
        }
    }, false, false, effect, 'issue'));
