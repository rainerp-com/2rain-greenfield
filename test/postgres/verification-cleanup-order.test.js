"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-81 (estimate 594 s)
/**
 * PUBLISH-SPEED-3-CLEANUP on PostgreSQL: release verification archives its
 * probe records in dependency order on three workers, and that changes no
 * outcome.
 *
 * A layout-only change is drafted twice, with two labels, through the
 * Customize service a person uses: two candidates with one plan. Approval verifies a
 * candidate; one approval runs the serial cleanup (one group, newest first:
 * the cleanup before this packet), the other the scheduled cleanup. Approval
 * writes no business data, so after each:
 *
 * - no live probe row remains: every record an audited operation wrote during
 *   the approval has its archive as its last change document, and the live
 *   rows no audited write leaves (per-company rows a trigger adds) match the
 *   serial run's;
 * - the scheduled run archived the same records and wrote the same audit rows
 *   as the serial run: per table, the same number of archived rows, and per
 *   record type and archive operation, the same number of archiving change
 *   documents and operation receipts. (Other change documents are not
 *   compared: a scenario rewrites one price list entry a varying number of
 *   times before any cleanup starts, in serial runs too.)
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const verification_cleanup_order_js_1 = require("../../packages/postgres-provider/src/verification-cleanup-order.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const measured_entry_fixture_js_1 = require("../helpers/measured-entry-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
/** A change document that archives its record. */
const ARCHIVED = `'[{"fieldId": "archiveStatus", "newState": {"state": "VALUE", "value": true}}]'::jsonb`;
async function snapshot(pool) {
    const tables = await pool.query(`SELECT table_name FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND column_name = 'archived_at'
      ORDER BY table_name`);
    const at = (await pool.query('SELECT clock_timestamp()::text AS at')).rows[0].at;
    const rows = {};
    for (const { table_name } of tables.rows) {
        const counted = await pool.query(`SELECT count(*) FILTER (WHERE archived_at IS NULL)::int AS live,
              count(*) FILTER (WHERE archived_at IS NOT NULL)::int AS archived
         FROM north_star_module."${table_name.replace(/"/gu, '""')}"`);
        rows[table_name] = [counted.rows[0].live, counted.rows[0].archived];
    }
    const changes = {};
    for (const row of (await pool.query(`SELECT record_type || ' | ' || action_id AS key, count(*)::int AS n
         FROM platform.trust_business_change_documents
        WHERE changes @> ${ARCHIVED} GROUP BY 1`)).rows)
        changes[row.key] = row.n;
    const receipts = {};
    for (const row of (await pool.query(`SELECT action_id AS key, count(*)::int AS n
         FROM platform.semantic_operation_receipts
        WHERE action_id IN (SELECT action_id
                              FROM platform.trust_business_change_documents
                             WHERE changes @> ${ARCHIVED})
        GROUP BY 1`)).rows)
        receipts[row.key] = row.n;
    return { at, rows, changes, receipts };
}
function delta(before, after) {
    const out = {};
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
        const d = (after[key] ?? 0) - (before[key] ?? 0);
        if (d !== 0)
            out[key] = d;
    }
    return Object.fromEntries(Object.entries(out).sort());
}
/**
 * Records written through an audited operation between two snapshots whose
 * last change document is not their archive: probe records left live, by
 * record type and last operation. Every record verification writes goes
 * through the operation gateway, so it has change documents; the cleanup's
 * archive is the last one of each.
 */
async function liveProbeRecords(pool, from, to) {
    const { rows } = await pool.query(`WITH last AS (
       SELECT DISTINCT ON (record_type, record_id) record_type, action_id, changes
         FROM platform.trust_business_change_documents
        WHERE recorded_at >= $1::timestamptz AND recorded_at < $2::timestamptz
        ORDER BY record_type, record_id, revision DESC, recorded_at DESC)
     SELECT record_type || ' | ' || action_id AS key, count(*)::int AS n
       FROM last
      WHERE NOT changes @> ${ARCHIVED}
      GROUP BY 1 ORDER BY 1`, [from.at, to.at]);
    return Object.fromEntries(rows.map((row) => [row.key, row.n]));
}
function left(before, after) {
    const column = (s, i) => Object.fromEntries(Object.entries(s.rows).map(([table, counts]) => [table, counts[i]]));
    return {
        liveAdded: delta(column(before, 0), column(after, 0)),
        archived: delta(column(before, 1), column(after, 1)),
        changes: delta(before.changes, after.changes),
        receipts: delta(before.receipts, after.receipts),
    };
}
(0, node_test_1.default)('the scheduled cleanup leaves no live probe row and archives exactly what the serial cleanup archives', { timeout: 900_000 }, async () => {
    const label = 'cleanup-order';
    // A layout-only change: it alters no storage, so both candidates verify
    // against one schema.
    const change = (text) => ({
        kind: 'arrangeLayout',
        surface: 'northstar.app:surface.item_list',
        relabel: [{ field: 'northstar.app:field.item_name', label: text }],
    });
    await (0, postgres_js_1.withEphemeralPostgres)(label, async (database) => {
        const { connection } = database;
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl,
            tenantSlug: label,
            port: 0,
            seedProfile: 'distributor',
        });
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl,
            tenantSlug: label,
        });
        try {
            // Two drafts on one live parent that differ only in a label: two
            // candidates with one verification plan, each with its own
            // release id (so its own probe tokens).
            const draft = async (text) => {
                const drafted = await opened.service.draft(change(text), 'declarativeEditor');
                strict_1.default.equal(drafted.status, 'drafted', JSON.stringify(drafted));
                return drafted.patchId;
            };
            const serialPatch = await draft('Warehouse name');
            const scheduledPatch = await draft('Stock name');
            // Approval verifies the candidate.
            const s0 = await snapshot(database.pool);
            let began = performance.now();
            const serialReports = [];
            const serialApproval = await verification_cleanup_order_js_1.cleanupReports.run(serialReports, () => verification_cleanup_order_js_1.serialVerificationCleanup.run(true, () => opened.service.approve(serialPatch)));
            strict_1.default.equal(serialApproval.status, 'approved');
            // Review M4: the serial arm really ran the serial cleanup.
            strict_1.default.equal(serialReports.length, 1, JSON.stringify(serialReports));
            strict_1.default.deepEqual({
                serialReason: serialReports[0].serialReason,
                groups: serialReports[0].groups,
                workers: serialReports[0].workers,
                maxInFlight: serialReports[0].maxInFlight,
            }, {
                serialReason: 'serial order requested',
                groups: 1,
                workers: 1,
                maxInFlight: 1,
            }, 'the serial arm did not run the serial cleanup');
            strict_1.default.equal(serialReports[0].archived, serialReports[0].created);
            console.log(`${label} serial approval ms ${String(Math.round(performance.now() - began))}`);
            const s1 = await snapshot(database.pool);
            began = performance.now();
            const scheduledReports = [];
            const scheduledApproval = await verification_cleanup_order_js_1.cleanupReports.run(scheduledReports, () => opened.service.approve(scheduledPatch));
            strict_1.default.equal(scheduledApproval.status, 'approved');
            strict_1.default.equal(scheduledReports.length, 1);
            const scheduledReport = scheduledReports[0];
            console.log(`${label} scheduled ${JSON.stringify(scheduledReport)}`);
            strict_1.default.equal(scheduledReport.serialReason, null);
            strict_1.default.ok(scheduledReport.groups > 1);
            strict_1.default.ok(scheduledReport.maxInFlight <= scheduledReport.workers);
            strict_1.default.equal(scheduledReport.created, serialReports[0].created);
            strict_1.default.equal(scheduledReport.archived, scheduledReport.created);
            console.log(`${label} scheduled approval ms ${String(Math.round(performance.now() - began))}`);
            const s2 = await snapshot(database.pool);
            const serial = left(s0, s1);
            const scheduled = left(s1, s2);
            strict_1.default.deepEqual(await liveProbeRecords(database.pool, s1, s2), {}, 'a live probe row remained after verification');
            strict_1.default.deepEqual(await liveProbeRecords(database.pool, s0, s1), {}, 'a live probe row remained after the serial cleanup');
            // Rows no audited write touched (per-company rows a trigger adds)
            // are left alike by both cleanups.
            strict_1.default.deepEqual(scheduled.liveAdded, serial.liveAdded, 'the scheduled cleanup left other live rows than the serial one');
            const archivedTotal = Object.values(scheduled.archived).reduce((a, b) => a + b, 0);
            console.log(`${label} archived ${String(archivedTotal)}`);
            strict_1.default.ok(archivedTotal > 100, `verification archived ${String(archivedTotal)}`);
            strict_1.default.deepEqual(scheduled.archived, serial.archived, 'the scheduled cleanup archived other records than the serial one');
            strict_1.default.deepEqual(scheduled.changes, serial.changes, 'the scheduled cleanup wrote other archive change documents than the serial one');
            strict_1.default.deepEqual(scheduled.receipts, serial.receipts, 'the scheduled cleanup wrote other archive receipts than the serial one');
            // Review H1: a cleanup that fails leaves the release unapproved,
            // and a second approval does not admit the probe rows it left.
            const faultPatch = await draft('Depot name');
            const s3 = await snapshot(database.pool);
            const outcome = async (run) => {
                try {
                    return JSON.stringify(await run());
                }
                catch (error) {
                    return `threw: ${String(error?.message ?? error)}`;
                }
            };
            const failed = await outcome(() => verification_cleanup_order_js_1.verificationCleanupFault.run((archivedSoFar) => {
                if (archivedSoFar === 5)
                    throw new Error('injected cleanup failure');
            }, () => opened.service.approve(faultPatch)));
            strict_1.default.match(failed, /injected cleanup failure/u, failed);
            const s4 = await snapshot(database.pool);
            // No evidence was written for it.
            const evidence = await database.pool.query(`SELECT count(*)::int AS n FROM platform.release_verification_evidence
              WHERE created_at >= $1::timestamptz`, [s3.at]);
            strict_1.default.equal(evidence.rows[0].n, 0, 'evidence was written for a failed cleanup');
            const leftLive = await liveProbeRecords(database.pool, s3, s4);
            strict_1.default.notDeepEqual(leftLive, {}, 'the failed cleanup archived everything');
            // PUBLISH-RETRY-1: the second approval archives the probe rows
            // the failed cleanup left live, through the same cleanup, before any
            // scenario runs, names them in its report, and is approved with no
            // probe row left live. (Before, it was refused by name for good.)
            const retryReports = [];
            const retried = await outcome(() => verification_cleanup_order_js_1.cleanupReports.run(retryReports, () => opened.service.approve(faultPatch)));
            strict_1.default.match(retried, /"status":"approved"/u, `a second approval after a failed cleanup was not approved: ${retried.slice(0, 300)}`);
            const recovery = retryReports.find((report) => report.leftovers !== undefined);
            strict_1.default.equal(recovery?.leftovers, Object.values(leftLive).reduce((a, b) => a + b, 0), `the second approval did not archive the probe rows left live first: ${JSON.stringify(retryReports)}`);
            strict_1.default.deepEqual(await liveProbeRecords(database.pool, s3, await snapshot(database.pool)), {}, 'a probe row was left live after the second approval');
            // The scheduled candidate still activates.
            const activated = await opened.service.activate(scheduledPatch);
            strict_1.default.equal(activated.status, 'activated', JSON.stringify(activated).slice(0, 800));
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('a release whose verification takes the fixture-clear path is cleaned up in the scheduled order with nothing left live', { timeout: 900_000 }, async () => {
    // Review H2 and ruling 5: two measured (quantity-entry) record types, so
    // verification clears coupled-record fixtures before archiving them.
    const fixture = (0, measured_entry_fixture_js_1.measuredFixture)();
    const baseOnly = (0, measured_entry_fixture_js_1.measuredFixture)(true);
    const ancestor = (0, line_totals_fixture_js_1.rentalApplication)(baseOnly.authored, baseOnly.bindings);
    const head = (0, line_totals_fixture_js_1.rentalApplication)(fixture.authored, fixture.bindings, (0, composed_application_runtime_js_1.parseCompiledApplication)(ancestor).application.compiled);
    const application = {
        schemaVersion: 'northstar.web:compiled-application-release/v2',
        bootstrap: ancestor.bootstrap,
        applications: [ancestor.application, head.application],
    };
    await (0, postgres_js_1.withEphemeralPostgres)('cleanup-fixture', async ({ pool, connection }) => {
        const client = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)('db/migrations'));
        }
        finally {
            client.release();
        }
        const scope = await (0, composed_application_runtime_js_1.ensureScope)(pool, 'cleanup-fixture', 'production');
        const parsed = (0, composed_application_runtime_js_1.parseCompiledApplication)(application);
        await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, scope.runtime, (0, serving_gateways_js_1.releasePolicyBindings)(parsed.application.normalizedDefinitionBytes, true));
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const s0 = await snapshot(pool);
        const reports = [];
        // Starting the runtime verifies and admits both releases.
        const runtime = await verification_cleanup_order_js_1.cleanupReports.run(reports, () => (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'cleanup-fixture', {
            compiledApplication: application,
        }));
        try {
            const s1 = await snapshot(pool);
            console.log(`cleanup-fixture ${JSON.stringify(reports)}`);
            const cleared = reports.filter((report) => report.fixtureClears > 0);
            strict_1.default.ok(cleared.length > 0, `no verification took the fixture-clear path: ${JSON.stringify(reports)}`);
            for (const report of reports) {
                strict_1.default.equal(report.serialReason, null, JSON.stringify(report));
                strict_1.default.ok(report.groups > 1);
                strict_1.default.ok(report.maxInFlight <= report.workers);
                strict_1.default.equal(report.archived, report.created);
            }
            strict_1.default.deepEqual(await liveProbeRecords(pool, s0, s1), {}, 'a live probe row remained after a verification with fixture clears');
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
