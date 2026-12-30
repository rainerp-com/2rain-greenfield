"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const tenant_completeness_js_1 = require("../../packages/dev-tooling/src/tenant-completeness.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("../helpers/postgres.js");
const manifestPath = (0, node_path_1.resolve)('test/architecture/tenant-completeness.manifest.json');
const snapshotPath = (0, node_path_1.resolve)('db/schema.snapshot.json');
(0, node_test_1.default)('the checked manifest classifies every current table exactly once', () => {
    const manifest = loadManifest();
    const tables = (0, tenant_completeness_js_1.enumerateTenantTablesFromSnapshot)(loadSnapshot());
    const verified = (0, tenant_completeness_js_1.verifyTenantCompleteness)(manifest, tables);
    // No hand-typed totals: the table count derives from the snapshot, and the
    // tenant-independent set (the isolation boundary) is pinned by name, so an
    // added or removed table reds by name and parallel packets that add
    // tenant-scoped tables merge cleanly.
    strict_1.default.equal(verified.tableCount, tables.length);
    strict_1.default.equal(verified.tenantScopedCount + verified.tenantIndependentCount, verified.tableCount);
    strict_1.default.deepEqual(verified.classifications
        .filter(({ classification }) => classification === 'tenant-independent')
        .map(({ schema, table }) => `${schema}.${table}`)
        .sort(), [
        'north_star_internal.analysis_operator_controls',
        'north_star_internal.card_guard_registry',
        'north_star_internal.module_fold_function_ddl_witnesses',
        'north_star_internal.module_storage_elements',
        'north_star_internal.schema_migrations',
        'north_star_internal.staff_store_mode',
        'north_star_internal.workflow_start_limits',
        'platform.capability_engine_grants',
        'platform.immutable_release_write_guard',
        'platform.ledger_chart_starter_accounts',
        'platform.ledger_core_roles',
        'platform.ledger_currencies',
        'platform.receipt_key_events',
        'platform.receipt_signing_keys',
        'platform.release_activation_write_guard',
        'platform.release_artifact_blobs',
        'platform.staff_decision_kinds',
        'platform.tax_jurisdictions',
        'platform.tax_starter_codes',
        'platform.tax_starter_components',
        'platform.tax_starter_rates',
        'platform.trust_immutable_write_guard',
    ]);
    strict_1.default.equal(verified.classifications.find(({ schema, table }) => schema === 'platform' && table === 'tenants')?.classification, 'tenant-scoped');
    strict_1.default.equal(verified.classifications.find(({ schema, table }) => schema === 'platform' && table === 'release_artifact_blobs')?.classification, 'tenant-independent');
});
(0, node_test_1.default)('empty and unknown-kind enumerations fail closed', (context) => {
    const manifest = loadManifest();
    const empty = expectDiagnostic(() => (0, tenant_completeness_js_1.verifyTenantCompleteness)(manifest, []), 'TENANT_ENUMERATION_EMPTY');
    context.diagnostic(empty.message);
    const snapshot = loadSnapshot();
    const first = snapshot.relations[0];
    strict_1.default.ok(first);
    const unknown = expectDiagnostic(() => (0, tenant_completeness_js_1.enumerateTenantTablesFromSnapshot)({
        ...snapshot,
        relations: [{ ...first, kind: '?' }, ...snapshot.relations.slice(1)],
    }), 'TENANT_ENUMERATION_OBJECT_KIND_UNKNOWN');
    context.diagnostic(unknown.message);
});
(0, node_test_1.default)('duplicate, independent-authority, and missing-column classifications fail', (context) => {
    const tables = (0, tenant_completeness_js_1.enumerateTenantTablesFromSnapshot)(loadSnapshot());
    const manifest = loadManifest();
    const duplicate = expectDiagnostic(() => (0, tenant_completeness_js_1.verifyTenantCompleteness)({
        ...manifest,
        tables: [...manifest.tables, manifest.tables[0]],
    }, tables), 'TENANT_CLASSIFICATION_DUPLICATE');
    context.diagnostic(duplicate.message);
    const wrongIndependentAuthority = mutateClassification(manifest, 'platform.release_artifact_blobs', {
        classification: 'tenant-independent',
        reason: 'Content-addressed canonical release bytes are immutable and deliberately shared; tenant reachability is recorded by tenant-release links.',
        reasonCode: 'shared-immutable-catalog',
        schema: 'platform',
        table: 'release_artifact_blobs',
    });
    const authority = expectDiagnostic(() => (0, tenant_completeness_js_1.verifyTenantCompleteness)(wrongIndependentAuthority, tables), 'TENANT_INDEPENDENT_AUTHORITY_INVALID');
    context.diagnostic(authority.message);
    const missingColumn = mutateClassification(manifest, 'platform.saved_master_filters', {
        classification: 'tenant-scoped',
        schema: 'platform',
        table: 'saved_master_filters',
        tenantColumn: 'missing_tenant_id',
    });
    const missing = expectDiagnostic(() => (0, tenant_completeness_js_1.verifyTenantCompleteness)(missingColumn, tables), 'TENANT_COLUMN_MISSING');
    context.diagnostic(missing.message);
});
(0, node_test_1.default)('absence of a tenant column is not an independence reason', (context) => {
    const raw = JSON.parse((0, node_fs_1.readFileSync)(manifestPath, 'utf8'));
    const classification = raw.tables.find(({ schema, table }) => schema === 'north_star_internal' && table === 'schema_migrations');
    strict_1.default.ok(classification);
    classification.reason =
        'No tenant column exists, so this deliberately invalid declaration calls the table independent.';
    const error = expectDiagnostic(() => (0, tenant_completeness_js_1.parseTenantCompletenessManifest)(raw), 'TENANT_INDEPENDENT_REASON_INVALID');
    context.diagnostic(error.message);
});
(0, node_test_1.default)('count mismatches and malformed classifications fail closed', (context) => {
    const raw = JSON.parse((0, node_fs_1.readFileSync)(manifestPath, 'utf8'));
    const parserCount = expectDiagnostic(() => (0, tenant_completeness_js_1.parseTenantCompletenessManifest)({
        ...raw,
        expectedTableCount: raw.expectedTableCount + 1,
    }), 'TENANT_TABLE_COUNT_MISMATCH');
    context.diagnostic(`parser: ${parserCount.message}`);
    const manifest = loadManifest();
    const tables = (0, tenant_completeness_js_1.enumerateTenantTablesFromSnapshot)(loadSnapshot());
    const verifierCount = expectDiagnostic(() => (0, tenant_completeness_js_1.verifyTenantCompleteness)({
        ...manifest,
        expectedTableCount: manifest.expectedTableCount + 1,
    }, tables), 'TENANT_TABLE_COUNT_MISMATCH');
    context.diagnostic(`verifier: ${verifierCount.message}`);
    const malformed = JSON.parse((0, node_fs_1.readFileSync)(manifestPath, 'utf8'));
    strict_1.default.ok(malformed.tables[0]);
    malformed.tables[0].unreviewedDefault = true;
    const malformedError = expectDiagnostic(() => (0, tenant_completeness_js_1.parseTenantCompletenessManifest)(malformed), 'TENANT_MANIFEST_INVALID');
    context.diagnostic(malformedError.message);
});
(0, node_test_1.default)('stale and untrusted tenant-column declarations fail closed', (context) => {
    const manifest = loadManifest();
    const tables = (0, tenant_completeness_js_1.enumerateTenantTablesFromSnapshot)(loadSnapshot());
    const stale = expectDiagnostic(() => (0, tenant_completeness_js_1.verifyTenantCompleteness)({
        ...manifest,
        expectedTableCount: manifest.expectedTableCount + 1,
        tables: [
            ...manifest.tables,
            {
                classification: 'tenant-scoped',
                schema: 'platform',
                table: 'removed_business_records',
                tenantColumn: 'tenant_id',
            },
        ],
    }, tables), 'TENANT_CLASSIFICATION_STALE');
    context.diagnostic(stale.message);
    const wrongUuid = mutateClassification(manifest, 'platform.saved_master_filters', {
        classification: 'tenant-scoped',
        schema: 'platform',
        table: 'saved_master_filters',
        tenantColumn: 'environment_id',
    });
    const wrongUuidError = expectDiagnostic(() => (0, tenant_completeness_js_1.verifyTenantCompleteness)(wrongUuid, tables), 'TENANT_COLUMN_INVALID');
    context.diagnostic(wrongUuidError.message);
    for (const [label, column] of [
        ['nullable', { dataType: 'uuid', isNullable: true, name: 'tenant_id' }],
        ['non-uuid', { dataType: 'text', isNullable: false, name: 'tenant_id' }],
    ]) {
        const invalidTables = mutateEnumeratedColumn(tables, 'platform.saved_master_filters', 'tenant_id', column);
        const error = expectDiagnostic(() => (0, tenant_completeness_js_1.verifyTenantCompleteness)(manifest, invalidTables), 'TENANT_COLUMN_INVALID');
        strict_1.default.match(error.message, /platform\.saved_master_filters\.tenant_id/u);
        context.diagnostic(`${label}: ${error.message}`);
    }
});
(0, node_test_1.default)('partitioned, foreign, managed-module, and tenant-root branches fail closed', (context) => {
    const manifest = loadManifest();
    const snapshot = loadSnapshot();
    for (const [kind, expectedKind, table] of [
        ['p', 'partitioned-table', 'unclassified_partitioned_records'],
        ['f', 'foreign-table', 'unclassified_foreign_records'],
    ]) {
        const enumerated = (0, tenant_completeness_js_1.enumerateTenantTablesFromSnapshot)({
            ...snapshot,
            columns: [
                ...snapshot.columns,
                {
                    column_name: 'tenant_id',
                    data_type: 'uuid',
                    is_nullable: false,
                    relation: table,
                    schema: 'g3_p2a_relation_kinds',
                },
            ],
            relations: [
                ...snapshot.relations,
                {
                    kind,
                    relation: table,
                    schema: 'g3_p2a_relation_kinds',
                },
            ],
        });
        strict_1.default.equal(enumerated.find((entry) => entry.schema === 'g3_p2a_relation_kinds' && entry.table === table)?.kind, expectedKind);
        const error = expectDiagnostic(() => (0, tenant_completeness_js_1.verifyTenantCompleteness)(manifest, enumerated), 'TENANT_TABLE_UNCLASSIFIED');
        context.diagnostic(error.message);
    }
    const managedModule = {
        columns: [{ dataType: 'uuid', isNullable: false, name: 'record_id' }],
        kind: 'table',
        schema: 'north_star_module',
        table: 'managed_business_records',
    };
    const managedError = expectDiagnostic(() => (0, tenant_completeness_js_1.verifyTenantCompleteness)({
        ...manifest,
        expectedTableCount: manifest.expectedTableCount + 1,
        tables: [
            ...manifest.tables,
            {
                classification: 'tenant-independent',
                reason: 'This deliberately invalid managed-module declaration claims a shared catalog identity for business records.',
                reasonCode: 'shared-immutable-catalog',
                schema: managedModule.schema,
                table: managedModule.table,
            },
        ],
    }, [...(0, tenant_completeness_js_1.enumerateTenantTablesFromSnapshot)(snapshot), managedModule]), 'TENANT_INDEPENDENT_BUSINESS_TABLE');
    context.diagnostic(managedError.message);
    const rootIndependent = mutateClassification(manifest, 'platform.tenants', {
        classification: 'tenant-independent',
        reason: 'This deliberately invalid declaration treats the global tenant identity registry as a shared immutable catalog.',
        reasonCode: 'shared-immutable-catalog',
        schema: 'platform',
        table: 'tenants',
    });
    const rootError = expectDiagnostic(() => (0, tenant_completeness_js_1.verifyTenantCompleteness)(rootIndependent, (0, tenant_completeness_js_1.enumerateTenantTablesFromSnapshot)(snapshot)), 'TENANT_INDEPENDENT_BUSINESS_TABLE');
    context.diagnostic(rootError.message);
});
(0, node_test_1.default)('ADR-0011 enumeration discovers unclassified tables in known and new schemas', async (context) => {
    const manifest = loadManifest();
    await (0, postgres_js_1.withEphemeralPostgres)('tenant-completeness', async ({ pool }) => {
        const client = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)((0, node_path_1.resolve)('db/migrations')));
            strict_1.default.equal((0, tenant_completeness_js_1.verifyTenantCompleteness)(manifest, await (0, tenant_completeness_js_1.enumerateTenantTables)(client))
                .tableCount, manifest.expectedTableCount);
            await client.query(`CREATE TABLE platform.g3_p2a_tenantless_business_records (
           record_id uuid NOT NULL PRIMARY KEY,
           display_name text NOT NULL
         )`);
            const tenantlessBusinessTables = await (0, tenant_completeness_js_1.enumerateTenantTables)(client);
            const tenantlessBusinessTable = tenantlessBusinessTables.find(({ schema, table }) => schema === 'platform' &&
                table === 'g3_p2a_tenantless_business_records');
            strict_1.default.ok(tenantlessBusinessTable);
            strict_1.default.equal(tenantlessBusinessTable.columns.some(({ name }) => name === 'tenant_id'), false);
            const forgedIndependentManifest = {
                ...manifest,
                expectedTableCount: manifest.expectedTableCount + 1,
                tables: [
                    ...manifest.tables,
                    {
                        classification: 'tenant-independent',
                        reason: 'Business records are incorrectly presented as a shared immutable catalog across every tenant for this negative control.',
                        reasonCode: 'shared-immutable-catalog',
                        schema: 'platform',
                        table: 'g3_p2a_tenantless_business_records',
                    },
                ],
            };
            const forgedIndependentError = expectDiagnostic(() => (0, tenant_completeness_js_1.verifyTenantCompleteness)(forgedIndependentManifest, tenantlessBusinessTables), 'TENANT_INDEPENDENT_AUTHORITY_INVALID');
            context.diagnostic(forgedIndependentError.message);
            await client.query('DROP TABLE platform.g3_p2a_tenantless_business_records');
            await client.query(`CREATE TABLE platform.g3_p2a_unclassified_probe (
           tenant_id uuid NOT NULL,
           record_id uuid NOT NULL PRIMARY KEY
         )`);
            const existingSchemaTables = await (0, tenant_completeness_js_1.enumerateTenantTables)(client);
            const observedExistingSchemaError = captureDiagnostic(() => (0, tenant_completeness_js_1.verifyTenantCompleteness)(manifest, existingSchemaTables));
            strict_1.default.equal(observedExistingSchemaError.code, 'TENANT_TABLE_UNCLASSIFIED');
            strict_1.default.match(observedExistingSchemaError.message, /platform\.g3_p2a_unclassified_probe/u);
            context.diagnostic(observedExistingSchemaError.message);
            await client.query('DROP TABLE platform.g3_p2a_unclassified_probe');
            await client.query('CREATE SCHEMA g3_p2a_unlisted_plane');
            await client.query(`CREATE TABLE g3_p2a_unlisted_plane.shadow_business_records (
           tenant_id uuid NOT NULL,
           record_id uuid NOT NULL PRIMARY KEY
         )`);
            const newSchemaTables = await (0, tenant_completeness_js_1.enumerateTenantTables)(client);
            strict_1.default.ok(newSchemaTables.some(({ schema, table }) => schema === 'g3_p2a_unlisted_plane' &&
                table === 'shadow_business_records'));
            const newSchemaError = captureDiagnostic(() => (0, tenant_completeness_js_1.verifyTenantCompleteness)(manifest, newSchemaTables));
            strict_1.default.equal(newSchemaError.code, 'TENANT_TABLE_UNCLASSIFIED');
            strict_1.default.match(newSchemaError.message, /g3_p2a_unlisted_plane\.shadow_business_records/u);
            context.diagnostic(newSchemaError.message);
        }
        finally {
            client.release();
        }
    });
});
function loadManifest() {
    return (0, tenant_completeness_js_1.parseTenantCompletenessManifest)(JSON.parse((0, node_fs_1.readFileSync)(manifestPath, 'utf8')));
}
function loadSnapshot() {
    return JSON.parse((0, node_fs_1.readFileSync)(snapshotPath, 'utf8'));
}
function mutateClassification(manifest, key, replacement) {
    return {
        ...manifest,
        tables: manifest.tables.map((classification) => `${classification.schema}.${classification.table}` === key
            ? replacement
            : classification),
    };
}
function mutateEnumeratedColumn(tables, key, columnName, replacement) {
    return tables.map((table) => `${table.schema}.${table.table}` === key
        ? {
            ...table,
            columns: table.columns.map((column) => column.name === columnName ? replacement : column),
        }
        : table);
}
function expectDiagnostic(run, code) {
    const error = captureDiagnostic(run);
    strict_1.default.equal(error.code, code);
    return error;
}
function captureDiagnostic(run) {
    try {
        run();
    }
    catch (error) {
        strict_1.default.ok(error instanceof tenant_completeness_js_1.TenantCompletenessError);
        return error;
    }
    strict_1.default.fail('expected tenant-completeness verification to fail');
}
