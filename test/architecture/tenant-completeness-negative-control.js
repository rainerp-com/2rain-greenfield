"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
const tenant_completeness_js_1 = require("../../packages/dev-tooling/src/tenant-completeness.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("../helpers/postgres.js");
async function main() {
    const manifest = (0, tenant_completeness_js_1.parseTenantCompletenessManifest)(JSON.parse(await (0, promises_1.readFile)((0, node_path_1.resolve)('test/architecture/tenant-completeness.manifest.json'), 'utf8')));
    await (0, postgres_js_1.withEphemeralPostgres)('tenant-manifest-red', async ({ pool }) => {
        const client = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)((0, node_path_1.resolve)('db/migrations')));
            await client.query(`CREATE TABLE platform.g3_p2a_unclassified_probe (
           tenant_id uuid NOT NULL,
           record_id uuid NOT NULL PRIMARY KEY
         )`);
            (0, tenant_completeness_js_1.verifyTenantCompleteness)(manifest, await (0, tenant_completeness_js_1.enumerateTenantTables)(client));
        }
        finally {
            client.release();
        }
    });
}
void main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
});
