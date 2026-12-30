"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_path_1 = require("node:path");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("./postgres.js");
async function main() {
    await (0, postgres_js_1.withEphemeralPostgres)('schema-check', async ({ pool }) => {
        const client = await pool.connect();
        try {
            const result = await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)((0, node_path_1.resolve)('db/migrations')));
            await (0, migrations_js_1.assertSchemaMatchesSnapshot)(client, (0, node_path_1.resolve)('db/schema.snapshot.json'));
            process.stdout.write(`migrations: PASS (${result.applied.length} applied, ${result.verified.length} verified)\n` +
                'schema-drift: PASS\n');
        }
        finally {
            client.release();
        }
    });
}
void main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exitCode = 1;
});
