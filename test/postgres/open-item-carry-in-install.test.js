"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-592 (estimate 85 s)
/**
 * OO-2a fix round 2 on PostgreSQL: the composed runtime installs a release
 * declaring a carry-in (the activation parity check honours the release's
 * declared withholding marker), while the assistant still cannot see or plan
 * the carry-in: the live agent discovery withholds it by name and reason and
 * the live operation catalog keeps it. Control oo-2a-withheld-marker (unit)
 * names the marker; open-item-carry-in-customize.test.ts is the Customize path.
 */
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const open_item_capability_executor_js_1 = require("../../packages/postgres-provider/src/open-item-capability-executor.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const open_item_carry_in_live_js_1 = require("../helpers/open-item-carry-in-live.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('OO-2a: the composed runtime installs a release declaring a carry-in; the assistant is not offered it', { timeout: 1_200_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('open-item-carry-in-install', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'open-item-carry-in';
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            capabilityOperationExecutorFactories: [
                inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
                ...open_item_capability_executor_js_1.OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
            ],
            compiledApplication: (0, open_item_fixture_js_1.openItemApplication)({
                posting: true,
                carryIn: true,
            }),
            databaseUrl,
            tenantSlug,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        });
        try {
            await (0, open_item_carry_in_live_js_1.assertWithheldFromAssistant)(pool, tenantSlug);
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
