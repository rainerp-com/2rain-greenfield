"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const migration_list_js_1 = require("../helpers/migration-list.js");
const read = (path) => (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(path), 'utf8');
(0, node_test_1.default)('Freeze C ports consume Freeze A/B without a compiler or activation authority', () => {
    const contractsManifest = JSON.parse(read('packages/platform-runtime/package.json'));
    const contracts = read('packages/platform-runtime/src/release-records.ts');
    const provider = read('packages/postgres-provider/src/release-repository.ts');
    strict_1.default.equal(contractsManifest.name, '@north-star/platform-runtime');
    strict_1.default.deepEqual(contractsManifest.dependencies, undefined);
    strict_1.default.match(provider, /import \{[\s\S]*type CompileSuccess[\s\S]*\} from '@north-star\/compiler'/);
    strict_1.default.doesNotMatch(provider, /\bcompileApplication\s*\(/);
    strict_1.default.doesNotMatch(contracts, /@north-star\/compiler/);
    strict_1.default.doesNotMatch(contracts, /\b(?:activate|approve|rollback|compareAndSwap|update|delete)[A-Z]\w*\s*\(/);
    strict_1.default.match(contracts, /interface ActiveReleasePointerIdentity/);
    strict_1.default.match(contracts, /interface ReleaseApprovalIdentity/);
    strict_1.default.match(contracts, /interface ReleaseActivationAttemptIdentity/);
    strict_1.default.match(contracts, /interface VerificationEvidenceIdentity/);
});
(0, node_test_1.default)('migration owns one immutable RLS release schema with no blob hash oracle', () => {
    const migrationNames = (0, node_fs_1.readdirSync)((0, node_path_1.resolve)('db/migrations'))
        .filter((name) => name.endsWith('.sql'))
        .sort();
    strict_1.default.deepEqual(migrationNames, (0, migration_list_js_1.expectedMigrationNames)());
    const migration = read('db/migrations/0003_immutable_release_persistence.sql');
    const blobTable = migration.match(/CREATE TABLE platform\.release_artifact_blobs \(([\s\S]*?)\n\);/)?.[1];
    strict_1.default.ok(blobTable);
    strict_1.default.doesNotMatch(blobTable, /tenant_id|environment_id|principal_id|coordinator_id/);
    strict_1.default.doesNotMatch(migration, /GRANT\s+SELECT[^;]*release_artifact_blobs/i);
    strict_1.default.match(migration, /REVOKE ALL ON platform\.release_artifact_blobs FROM PUBLIC/);
    strict_1.default.equal([
        ...migration.matchAll(/CREATE RULE .*_reject_(?:update|delete)\nAS ON (?:UPDATE|DELETE)/g),
    ].length, 12);
    strict_1.default.equal([...migration.matchAll(/FORCE ROW LEVEL SECURITY/g)].length, 5);
    strict_1.default.equal([
        ...migration.matchAll(/CREATE POLICY .*_(?:select|insert)_trusted_context/g),
    ].length, 10);
    strict_1.default.doesNotMatch(migration, /FOR (?:ALL|UPDATE|DELETE)\b/);
    strict_1.default.match(migration, /CREATE FUNCTION platform\.read_tenant_release_artifacts\(requested_release_id uuid\)/);
    strict_1.default.doesNotMatch(migration, /CREATE (?:TABLE|VIEW|FUNCTION) platform\.[^(\s]*(?:approval|activation|active_release_pointer)/i);
});
(0, node_test_1.default)('registered release verification precedes root insertion and serving code never compiles', () => {
    const provider = read('packages/postgres-provider/src/release-repository.ts');
    const postgresTest = read('test/postgres/releases.test.ts');
    const verification = provider.indexOf('const verified = verifyCompiledRelease(command.compiledRelease, revision)');
    const transaction = provider.indexOf('await withTrustedRequestTransaction(this.pool, context', verification);
    const rootInsert = provider.indexOf('await insertReleaseRoot(client, command, verified)', transaction);
    strict_1.default.ok(verification > 0);
    strict_1.default.ok(transaction > verification);
    strict_1.default.ok(rootInsert > transaction);
    strict_1.default.match(postgresTest, /const bootstrap = mustCompile\(bootstrapBytes\)/);
    strict_1.default.match(postgresTest, /const repository = new PostgresImmutableReleaseRepository/);
    strict_1.default.ok(postgresTest.indexOf('const bootstrap = mustCompile(bootstrapBytes)') <
        postgresTest.indexOf('const repository = new PostgresImmutableReleaseRepository'));
});
