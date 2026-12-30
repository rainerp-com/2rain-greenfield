"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.startOn = void 0;
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const many_makers_fixture_js_1 = require("./many-makers-fixture.js");
const startOn = (connection, tenantSlug, changes) => {
    const authored = (0, many_makers_fixture_js_1.designed)(changes);
    return (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
        compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, apply_js_1.customPermissionBindings)(authored)),
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug,
        migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
        inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
        localDemoIdentity: true,
        queryPolicyNarrowing: 'none',
        capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
        providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
    });
};
exports.startOn = startOn;
