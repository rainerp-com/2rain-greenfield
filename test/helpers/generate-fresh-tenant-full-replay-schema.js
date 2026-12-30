"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
const prettier_1 = require("prettier");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const fulfillment_capability_executor_js_1 = require("../../packages/postgres-provider/src/fulfillment-capability-executor.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const receivables_capability_executor_js_1 = require("../../packages/postgres-provider/src/receivables-capability-executor.js");
const payables_capability_executor_js_1 = require("../../packages/postgres-provider/src/payables-capability-executor.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("./postgres.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
// The frozen design of `use-orders-design` has a snapshot of its own; a new
// migration changes both, so record both.
const frozen = process.argv.includes('--orders-design');
const compiledArtifactPath = (0, node_path_1.resolve)(frozen
    ? 'test/fixtures/orders-design/app.compiled'
    : 'apps/web/release/app.compiled');
const migrationsDirectory = (0, node_path_1.resolve)('db/migrations');
const snapshotPath = (0, node_path_1.resolve)(frozen ? 'test/fixtures/orders-design' : 'test/postgres', 'fresh-tenant-full-replay-schema.snapshot.json');
// ADR-0066: the disposable application now starts at its current baseline.
const servingFloorIndex = 0;
async function main() {
    const compiledApplication = (0, compiled_release_files_js_1.readCompiledRelease)(compiledArtifactPath);
    compiledApplication.applications ??= [compiledApplication.application];
    compiledApplication.schemaVersion =
        'northstar.web:compiled-application-release/v2';
    await (0, postgres_js_1.withEphemeralPostgres)('fresh-tenant-full-replay', async ({ connection, pool }) => {
        for (let index = servingFloorIndex; index < compiledApplication.applications.length; index += 1) {
            const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
                capabilityOperationExecutorFactories: [
                    inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                    receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
                    receiving_capability_executor_js_1.SUPPLIER_RETURN_CAPABILITY_EXECUTOR_FACTORY,
                    fulfillment_capability_executor_js_1.FULFILLMENT_CAPABILITY_EXECUTOR_FACTORY,
                    receivables_capability_executor_js_1.RECEIVABLES_CAPABILITY_EXECUTOR_FACTORY,
                    payables_capability_executor_js_1.PAYABLES_CAPABILITY_EXECUTOR_FACTORY,
                ],
                compiledApplication: {
                    applications: compiledApplication.applications.slice(0, index + 1),
                    bootstrap: compiledApplication.bootstrap,
                    schemaVersion: compiledApplication.schemaVersion,
                },
                databaseUrl: connectionUrl(connection),
                inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
                localDemoIdentity: true,
                migrationsDirectory,
                providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
                writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
                tenantSlug: 'fresh-tenant-full-replay',
            });
            await runtime.close();
        }
        const client = await pool.connect();
        try {
            const snapshot = await (0, migrations_js_1.captureSchemaSnapshot)(client, [
                'north_star_module',
            ]);
            await (0, promises_1.writeFile)(snapshotPath, await (0, prettier_1.format)(JSON.stringify(snapshot), { parser: 'json' }));
        }
        finally {
            client.release();
        }
    }, 
    // Room for the data, not a bound on the work. This replays every prefix of
    // the lineage, so its artifacts and write-ahead log grow faster than one
    // install: sixteen entries overflowed the 1 GB preset (sqlstate 53100).
    { dataSizeMegabytes: 2048 });
}
function connectionUrl(connection) {
    return `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
}
void main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exitCode = 1;
});
