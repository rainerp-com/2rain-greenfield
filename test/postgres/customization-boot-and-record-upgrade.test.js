"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-280 (estimate 375 s)
const receivables_capability_executor_js_1 = require("../../packages/postgres-provider/src/receivables-capability-executor.js");
const payables_capability_executor_js_1 = require("../../packages/postgres-provider/src/payables-capability-executor.js");
const fulfillment_capability_executor_js_1 = require("../../packages/postgres-provider/src/fulfillment-capability-executor.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const postgres_js_1 = require("../helpers/postgres.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const customization_upgrade_suite_js_1 = require("../helpers/customization-upgrade-suite.js");
(0, node_test_1.default)('standard boot diagnoses an invalid or refused successor and serializes its verified swap', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('boot-verified', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const options = { databaseUrl, tenantSlug: 'verified-standard-boot' };
        const installed = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
        const previous = installed.activeReleaseId;
        const { tenantId, environmentId } = installed.identity;
        await installed.close();
        const next = (0, customization_upgrade_suite_js_1.platformLabelVariant)('New catalog code');
        const malformed = (0, customization_upgrade_suite_js_1.platformLabelVariant)('Wrong predecessor', false, undefined, next.envelope);
        malformed.envelope.applications.splice(-2, 1);
        async function assertServesPrevious(compiledApplication) {
            const boot = await (0, composition_root_js_1.openComposedApplicationRuntime)({
                ...options,
                compiledApplication,
            });
            try {
                strict_1.default.equal(boot.activeReleaseId, previous);
                strict_1.default.equal(boot.customizationUpgrade?.status, 'refused');
                strict_1.default.equal(await boot.entry.run({}, (view) => view.release.releaseId), previous);
            }
            finally {
                await boot.close();
            }
        }
        const unreadable = await (0, composition_root_js_1.openComposedApplicationRuntime)({
            ...options,
            get compiledApplication() {
                throw new SyntaxError('malformed successor JSON');
            },
        });
        try {
            strict_1.default.equal(unreadable.activeReleaseId, previous);
            strict_1.default.equal(unreadable.customizationUpgrade?.status, 'refused');
        }
        finally {
            await unreadable.close();
        }
        await assertServesPrevious(malformed.envelope);
        await pool.query(`CREATE FUNCTION public.refuse_successor() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'test successor refused'; END $$;
      CREATE TRIGGER refuse_successor BEFORE UPDATE ON platform.active_release_pointers
        FOR EACH ROW EXECUTE FUNCTION public.refuse_successor()`);
        try {
            await assertServesPrevious(next.envelope);
        }
        finally {
            await pool.query('DROP TRIGGER refuse_successor ON platform.active_release_pointers');
        }
        const holder = await pool.connect();
        let opening;
        try {
            await holder.query('BEGIN');
            await holder.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`northstar.release-scope:${tenantId}:${environmentId}`]);
            const holderPid = (await holder.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
            opening = (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
                ...options,
                compiledApplication: next.envelope,
                localDemoIdentity: true,
                migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
                providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
                writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
                capabilityOperationExecutorFactories: [
                    inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                    receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
                    fulfillment_capability_executor_js_1.FULFILLMENT_CAPABILITY_EXECUTOR_FACTORY,
                    receivables_capability_executor_js_1.RECEIVABLES_CAPABILITY_EXECUTOR_FACTORY,
                    payables_capability_executor_js_1.PAYABLES_CAPABILITY_EXECUTOR_FACTORY,
                ],
            });
            void opening.catch(() => undefined);
            const deadline = performance.now() + 120_000;
            // Observe from a separate autocommit session so a statistics
            // snapshot taken before the boot connected cannot hide it.
            while (!(await pool.query('SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))', [holderPid])).rowCount) {
                if (performance.now() > deadline)
                    throw new Error('boot did not reach the release scope lock');
                await new Promise((resolve) => setTimeout(resolve, 50));
            }
            const physical = await holder.query('SELECT release_id FROM platform.active_release_pointers WHERE tenant_id=$1 AND environment_id=$2', [tenantId, environmentId]);
            strict_1.default.equal(physical.rows[0].release_id, previous, 'first-party boot waits for the lock before swapping');
        }
        finally {
            await holder.query('ROLLBACK');
            holder.release();
            if (opening) {
                const boot = await opening;
                try {
                    strict_1.default.equal(boot.releaseRoot, next.envelope.applications.at(-1).releaseRoot);
                    const client = await pool.connect();
                    try {
                        await client.query('BEGIN');
                        const current = (await client.query(`SELECT pointer_id AS "pointerId", release_id AS "releaseId", fence::int AS fence
                     FROM platform.active_release_pointers WHERE tenant_id=$1 AND environment_id=$2`, [tenantId, environmentId])).rows[0];
                        await client.query('UPDATE platform.inventory_posting_configurations SET contract_release_root=$3 WHERE tenant_id=$1 AND environment_id=$2', [tenantId, environmentId, installed.releaseRoot]);
                        strict_1.default.equal(await (0, composed_application_runtime_js_1.reconcileInventoryScopeToPointer)(client, boot.identity, { ...current, fence: current.fence - 1 }), null);
                        const scopes = await client.query('SELECT DISTINCT contract_release_root FROM platform.inventory_posting_configurations WHERE tenant_id=$1 AND environment_id=$2', [tenantId, environmentId]);
                        strict_1.default.deepEqual(scopes.rows, [
                            { contract_release_root: installed.releaseRoot },
                        ]);
                        strict_1.default.equal(await (0, composed_application_runtime_js_1.reconcileInventoryScopeToPointer)(client, boot.identity, current), boot.releaseRoot);
                    }
                    finally {
                        await client.query('ROLLBACK');
                        client.release();
                    }
                }
                finally {
                    await boot.close();
                }
            }
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('a record-type upgrade stages for approval and an unknown live kind can roll back', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('refused-upgrade', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'refused-record-type',
        };
        const installed = {
            ...options,
            compiledApplication: (0, customization_upgrade_suite_js_1.platformLabelVariant)('Original stock identifier', true).envelope,
        };
        const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)(installed);
        const original = await (0, composition_root_js_1.openCustomizeService)(installed);
        const recordId = (0, node_crypto_1.randomUUID)();
        const base = runtime.activeReleaseId;
        let source;
        let patchId;
        try {
            const change = await original.service.draft(customization_fixture_js_1.equipment, 'declarativeEditor');
            strict_1.default.ok(change.status === 'drafted');
            patchId = change.patchId;
            await original.service.approve(patchId);
            source = (await original.service.activate(patchId)).releaseId;
            strict_1.default.equal((await (0, customization_fixture_js_1.createEquipment)(runtime, recordId)).outcome, 'succeeded');
        }
        finally {
            await original.close();
            await runtime.close();
        }
        const next = options;
        for (const kind of ['addRecordType', 'futurePatchKind']) {
            if (kind === 'futurePatchKind') {
                // Model a row written by a newer parser in this disposable tenant.
                await pool.query('ALTER TABLE platform.customization_patches DROP CONSTRAINT customization_patches_shape');
                await pool.query('ALTER TABLE platform.customization_patches DISABLE RULE customization_patches_reject_update');
                const payload = Buffer.from(JSON.stringify({ kind }));
                await pool.query('UPDATE platform.customization_patches SET patch_kind=$1,payload=$2,payload_digest=$3 WHERE patch_id=$4', [
                    kind,
                    payload,
                    (0, node_crypto_1.createHash)('sha256').update(payload).digest('hex'),
                    patchId,
                ]);
                await pool.query('ALTER TABLE platform.customization_patches ENABLE RULE customization_patches_reject_update');
                // That newer version's approval names the change as it wrote it.
                await pool.query('ALTER TABLE platform.release_approvals DISABLE RULE release_approvals_reject_update');
                await pool.query(`UPDATE platform.release_approvals
                  SET approved_changes = jsonb_build_array(jsonb_build_object('patch',$1::text,'digest',$2::text))
                WHERE approved_changes @> jsonb_build_array(jsonb_build_object('patch',$1::text))`, [patchId, (0, node_crypto_1.createHash)('sha256').update(payload).digest('hex')]);
                await pool.query('ALTER TABLE platform.release_approvals ENABLE RULE release_approvals_reject_update');
            }
            const boot = await (0, composition_root_js_1.openComposedApplicationRuntime)(next);
            const opened = await (0, composition_root_js_1.openCustomizeService)(next);
            try {
                strict_1.default.equal(boot.activeReleaseId, source);
                strict_1.default.deepEqual((await (0, customization_fixture_js_1.listEquipment)(boot)).records.map((r) => r.recordId), [recordId]);
                const status = await opened.service.status();
                if (kind === 'addRecordType') {
                    strict_1.default.equal(boot.customizationUpgrade?.status, 'drafted');
                    strict_1.default.equal(status.upgradeRefusal, null);
                }
                else {
                    strict_1.default.equal(boot.customizationUpgrade?.status, 'refused');
                    strict_1.default.equal(status.upgradeRefusal?.code, 'KIND_NOT_ADMITTED');
                }
                strict_1.default.equal(status.activeChain[0]?.kind, kind);
                if (kind === 'futurePatchKind') {
                    const cli = (0, node_child_process_1.execFileSync)(process.execPath, [
                        '--import',
                        'tsx',
                        'apps/api/scripts/customize-cli.ts',
                        'status',
                    ], {
                        encoding: 'utf8',
                        env: {
                            ...process.env,
                            DATABASE_URL: options.databaseUrl,
                            NORTH_STAR_TENANT_SLUG: options.tenantSlug,
                        },
                    });
                    strict_1.default.match(cli, /Platform upgrade refused: KIND_NOT_ADMITTED/u);
                    strict_1.default.match(cli, /futurePatchKind/u);
                    // STARTER-2: the page itself opens and offers the way back.
                    const page = await (0, customize_screen_js_1.renderCustomizeScreen)(opened.service, '/?customize', null);
                    strict_1.default.equal(page.statusCode, 200, page.html);
                    strict_1.default.match(page.html, /Platform upgrade refused/u);
                    strict_1.default.match(page.html, /Roll back the latest change/u);
                    strict_1.default.match(page.html, /data-starter-unreadable/u);
                    const step = await opened.service.draftStarter('distribution', [
                        { step: 'purchase-orders', name: 'Purchase orders' },
                    ]);
                    strict_1.default.ok(step.outcome.status === 'refused');
                    strict_1.default.match(step.outcome.message, /cannot be read now/u);
                    const report = status.upgradeRefusal?.report;
                    strict_1.default.ok(report);
                    strict_1.default.deepEqual(JSON.parse(cli.split('\n').find((line) => line.startsWith('{'))), report);
                    const target = (0, composed_application_runtime_js_1.parseCompiledApplication)(customization_fixture_js_1.compiledApplication).application;
                    const pkg = (0, index_js_1.normalizeApplicationPackage)(customization_fixture_js_1.firstPartyAuthored).package;
                    const identity = {
                        version: 'northstar.upgrade-report/v1',
                        tenantId: boot.identity.tenantId,
                        environmentId: boot.identity.environmentId,
                        sourceReleaseId: source,
                        sourceFence: String(status.activeFence),
                        targetPackageId: pkg.packageId,
                        targetVersion: pkg.version,
                        targetRoot: target.compiled.releaseRoot,
                        approvalMode: 'Manual',
                    };
                    strict_1.default.deepEqual({ ...report, findings: [], blocked: [] }, {
                        ...identity,
                        upgradeId: (0, node_crypto_1.createHash)('sha256')
                            .update((0, index_js_1.canonicalize)(identity))
                            .digest('hex'),
                        findings: [],
                        blocked: [],
                    });
                    const log = t.mock.method(console, 'error', () => { });
                    await pool.query('ALTER TABLE platform.customization_patches RENAME TO unavailable_patches');
                    try {
                        const transient = await opened.service.prepareUpgrade();
                        strict_1.default.ok(transient.status === 'refused');
                        strict_1.default.equal(transient.code, 'UPGRADE_PREPARATION_FAILED');
                    }
                    finally {
                        await pool.query('ALTER TABLE platform.unavailable_patches RENAME TO customization_patches');
                    }
                    strict_1.default.deepEqual(log.mock.calls.map((call) => call.arguments), [
                        [
                            'UPGRADE_PREPARATION_FAILED',
                            { errorClass: 'DatabaseError', errorCode: '42P01' },
                        ],
                    ]);
                    // Fail only the disclosure read of the customized revision. The
                    // independent KIND_NOT_ADMITTED verdict has already been computed.
                    const query = pg_1.default.Client.prototype.query;
                    let disclosureReads = 0;
                    const fault = t.mock.method(pg_1.default.Client.prototype, 'query', function (...args) {
                        if (typeof args[0] === 'string' &&
                            args[0].startsWith('SELECT desired_state, content_hash FROM platform.app_package_revisions')) {
                            disclosureReads++;
                            throw new Error('private disclosure read detail');
                        }
                        return Reflect.apply(query, this, args);
                    });
                    // Metered pools bind each client's query method on connection.
                    const disclosure = await (0, composition_root_js_1.openCustomizeService)(next);
                    try {
                        const transient = await disclosure.service.prepareUpgrade();
                        strict_1.default.equal(disclosureReads, 1);
                        strict_1.default.ok(transient.status === 'refused');
                        strict_1.default.equal(transient.code, 'UPGRADE_PREPARATION_FAILED');
                    }
                    finally {
                        fault.mock.restore();
                        await disclosure.close();
                    }
                    strict_1.default.deepEqual(log.mock.calls.at(-1)?.arguments, [
                        'UPGRADE_PREPARATION_FAILED',
                        { errorClass: 'Error', errorCode: 'UNKNOWN' },
                    ]);
                    log.mock.restore();
                    strict_1.default.deepEqual((await opened.service.status()).upgradeRefusal, status.upgradeRefusal);
                    strict_1.default.equal(report.sourceReleaseId, source);
                    strict_1.default.equal(report.sourceFence, String(status.activeFence));
                    strict_1.default.deepEqual(report.findings.map((f) => [f.patchId, f.code, f.subject]), [[patchId, 'KIND_NOT_ADMITTED', kind]]);
                    await strict_1.default.rejects(opened.service.rollback(base), /live release changed/iu);
                    await strict_1.default.rejects(opened.service.rollback(source, String(status.activeFence - 1)), /live release changed/iu);
                    strict_1.default.equal((await opened.service.rollback(source, String(status.activeFence))).releaseId, base);
                    strict_1.default.equal((await opened.service.status()).activeChain.length, 0);
                }
            }
            finally {
                await opened.close();
                await boot.close();
            }
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
