"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.openWriter = openWriter;
const promises_1 = require("node:fs/promises");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
// BUILDER-SUPPLIER-CONFIRM-1: a second customization service on the staff
// browser fixture's database, used to seed AI-channel saves (optionally with
// a scripted drafting model). It never calls a live model.
async function openWriter(f, model) {
    const authoredPath = 'apps/web/release/app.authored.json';
    const authored = JSON.parse(await (0, promises_1.readFile)(authoredPath, 'utf8'));
    const port = f.pool.options.port;
    return (0, customization_service_js_1.openCustomizationService)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, authored.package.packageId),
        firstPartyAuthored: authored,
        compiledApplication: (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'),
        databaseUrl: `postgresql://postgres@127.0.0.1:${String(port)}/postgres`,
        tenantSlug: 'staff-browser',
        migrationsDirectory: 'db/migrations',
        capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
        providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        ...(model && { draftingModel: () => Promise.resolve(model) }),
    });
}
