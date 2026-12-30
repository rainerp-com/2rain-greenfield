"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-463 (estimate 196 s)
// STORAGE-DEADLOCK-1: preparing a change's storage must take a live table's
// lock BEFORE it changes that table's grants. A grant rewrites the table's
// catalog row without locking the table; statistics gathering (autovacuum's
// ANALYZE) holds the table and then wants that row. The old order (row, then
// table) made the two wait for each other and PostgreSQL cancelled the change
// with "deadlock detected". A second session plays autovacuum's part here, in
// a fixed order, so nothing depends on when autovacuum happens to run.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const line_totals_suite_js_1 = require("../helpers/line-totals-suite.js");
const module_storage_retire_harness_js_1 = require("../helpers/module-storage-retire-harness.js");
/** The application plus its changes, as Customize builds it. */
function changed(change) {
    const applied = (0, index_js_2.applyCustomizationPatches)((0, line_stock_fixture_js_1.base)(), (Array.isArray(change) ? change : [change]).map(line_stock_fixture_js_1.parse));
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const { authored } = applied;
    // This harness compiles without the sandbox gate; storage is the same.
    authored.package.provenance = 'firstParty';
    return authored;
}
const storageTarget = (compiled) => (0, module_storage_retire_harness_js_1.projectionPayload)(compiled, index_js_1.PROJECTION_FAMILY_IDS.storageTarget);
const tableOf = (staged, entityId) => storageTarget(staged.compiled).entities.find((entity) => entity.entityId === entityId).physicalTableName;
/** Wait until the storage login waits for `table`'s own lock. */
async function storageWaitsFor(harness, table) {
    for (let attempt = 0; attempt < 6000; attempt += 1) {
        const { rows } = await harness.admin.query(`SELECT EXISTS (
         SELECT 1 FROM pg_locks AS held
           JOIN pg_stat_activity AS session ON session.pid = held.pid
          WHERE session.usename = 'north_star_module_materializer'
            AND held.relation = $1::regclass
            AND held.mode = 'ShareRowExclusiveLock' AND NOT held.granted
       ) AS waiting`, [table]);
        if (rows[0].waiting)
            return;
        await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new Error(`the preparation never waited for ${table}`);
}
/** One preparation of `change` while another session gathers statistics on
 *  `lockedEntity`: both must finish. */
async function meetsStatistics(harness, live, change, lockedEntity, 
/** What runs while the other session holds the table. */
run) {
    const staged = await (0, module_storage_retire_harness_js_1.stage)(harness, changed(change), live.compiled);
    const work = run ? await run(staged) : () => (0, module_storage_retire_harness_js_1.prepare)(harness, staged);
    const table = `north_star_module."${tableOf(live, lockedEntity)}"`;
    const statistics = await harness.admin.connect();
    let preparing;
    try {
        await statistics.query('BEGIN');
        // The preparation, not this session, is the one that reports a cycle.
        await statistics.query("SET LOCAL deadlock_timeout = '30s'");
        // The lock ANALYZE takes first, and autovacuum with it.
        await statistics.query(`LOCK TABLE ${table} IN SHARE UPDATE EXCLUSIVE MODE`);
        preparing = work().then(() => 'prepared', (error) => `refused: ${error.message}`);
        await storageWaitsFor(harness, table);
        // Its last step: the table's catalog row.
        await statistics.query(`ANALYZE ${table}`);
        await statistics.query('COMMIT');
    }
    finally {
        // Never leave the preparation waiting behind a failed step.
        await statistics.query('ROLLBACK').catch(() => undefined);
        statistics.release();
        await preparing;
    }
    strict_1.default.equal(await preparing, 'prepared');
}
(0, node_test_1.default)('a storage preparation and statistics gathering on the same live table both finish', async (t) => {
    await (0, module_storage_retire_harness_js_1.withLineageHarness)('storage-lock-order', async (harness) => {
        const empty = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.emptyModuleDefinition)(), null);
        await (0, module_storage_retire_harness_js_1.goLive)(harness, empty);
        await (0, composed_application_runtime_js_1.provisionInventoryScope)(harness.admin, {
            environmentId: harness.context.environmentId,
            principalId: harness.context.principalId,
            tenantId: harness.context.tenantId,
        }, '0'.repeat(64), composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE);
        const live = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, line_stock_fixture_js_1.base)(), empty.compiled);
        await (0, module_storage_retire_harness_js_1.prepare)(harness, live);
        const verification = new release_verification_service_js_1.PostgresReleaseVerificationService(harness.runtime, inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS, [
            inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
        ]);
        await (0, module_storage_retire_harness_js_1.goLive)(harness, live, verification);
        const before = await (0, line_totals_suite_js_1.deadlocks)(harness.admin);
        await t.test('a new record type that belongs to a company', () => meetsStatistics(harness, live, {
            kind: 'addRecordType',
            label: 'Lock order company',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        }, storageTarget(live.compiled).entities.find((entity) => entity.legalEntityMaster !== undefined).entityId));
        await t.test('a new link to an existing record type', () => meetsStatistics(harness, live, {
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addRecordType',
                    label: 'Lock order link',
                    fields: [{ label: 'Name', type: 'text', required: true }],
                },
                {
                    kind: 'addLink',
                    entity: (0, line_stock_fixture_js_1.ent)('lock_order_link'),
                    label: 'Place',
                    target: `${line_stock_fixture_js_1.NS}:entity.location`,
                },
            ],
        }, `${line_stock_fixture_js_1.NS}:entity.location`));
        // BATCH-253: the case of a type in use. Both tables are there already, so
        // the link is made by a step of the approved go-live, not by the review.
        await t.test('a new link between two existing record types, in a go-live step', async () => {
            const visit = {
                kind: 'addRecordType',
                label: 'Lock order visit',
                fields: [{ label: 'Name', type: 'text', required: true }],
            };
            const inUse = await (0, module_storage_retire_harness_js_1.stage)(harness, changed(visit), live.compiled);
            await (0, module_storage_retire_harness_js_1.prepare)(harness, inUse);
            await (0, module_storage_retire_harness_js_1.goLive)(harness, inUse, verification);
            await meetsStatistics(harness, inUse, [
                visit,
                {
                    kind: 'addLink',
                    entity: (0, line_stock_fixture_js_1.ent)('lock_order_visit'),
                    label: 'Place',
                    target: `${line_stock_fixture_js_1.NS}:entity.location`,
                },
            ], `${line_stock_fixture_js_1.NS}:entity.location`, async (staged) => {
                const ready = await (0, module_storage_retire_harness_js_1.prepareForAttempt)(harness, staged);
                await (0, module_storage_retire_harness_js_1.recordPreparation)(harness, staged, ready);
                return () => (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, staged, ready, {
                    recorded: true,
                    failBeforeSwap: true,
                });
            });
        });
        strict_1.default.equal(await (0, line_totals_suite_js_1.deadlocks)(harness.admin, before), before, 'PostgreSQL cancelled a deadlock');
    });
});
