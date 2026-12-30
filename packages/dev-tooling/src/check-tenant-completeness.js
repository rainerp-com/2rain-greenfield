"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
const tenant_completeness_js_1 = require("./tenant-completeness.js");
const manifestPath = argumentValue('--manifest') ??
    'test/architecture/tenant-completeness.manifest.json';
const snapshotPath = argumentValue('--snapshot') ?? 'db/schema.snapshot.json';
const recognizedArguments = new Set(['--list', '--manifest', '--snapshot']);
for (let index = 2; index < process.argv.length; index += 1) {
    const argument = process.argv[index];
    if (!argument || !recognizedArguments.has(argument)) {
        failUsage(`unknown argument ${String(argument)}`);
    }
    if (argument === '--manifest' || argument === '--snapshot')
        index += 1;
}
async function main() {
    const manifest = (0, tenant_completeness_js_1.parseTenantCompletenessManifest)(JSON.parse(await (0, promises_1.readFile)((0, node_path_1.resolve)(manifestPath), 'utf8')));
    const snapshot = JSON.parse(await (0, promises_1.readFile)((0, node_path_1.resolve)(snapshotPath), 'utf8'));
    const verified = (0, tenant_completeness_js_1.verifyTenantCompleteness)(manifest, (0, tenant_completeness_js_1.enumerateTenantTablesFromSnapshot)(snapshot));
    process.stdout.write(`tenant-completeness: PASS (${String(verified.tableCount)} tables; ${String(verified.tenantScopedCount)} tenant-scoped; ${String(verified.tenantIndependentCount)} tenant-independent)\n`);
    if (process.argv.includes('--list')) {
        process.stdout.write((0, tenant_completeness_js_1.formatTenantClassifications)(verified));
    }
}
function argumentValue(name) {
    const index = process.argv.indexOf(name);
    if (index < 0)
        return undefined;
    const value = process.argv[index + 1];
    if (!value || value.startsWith('--')) {
        failUsage(`${name} requires a path`);
    }
    return value;
}
function failUsage(message) {
    process.stderr.write(`${message}\nusage: node --import tsx packages/dev-tooling/src/check-tenant-completeness.ts [--manifest PATH] [--snapshot PATH] [--list]\n`);
    process.exit(2);
}
void main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
});
