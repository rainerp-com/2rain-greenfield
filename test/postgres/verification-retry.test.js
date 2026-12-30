"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-140 (estimate 483 s)
/**
 * PUBLISH-RETRY-1 on PostgreSQL: an interrupted or failed verification can
 * always be tried again.
 *
 * A verification is killed outright (SIGKILL, in a child process: no
 * `finally`, no cleanup) during its scenarios, after its scenarios and before
 * its cleanup, and during its cleanup. The same change is approved again, in
 * the Customize service a person uses: the probe records the killed attempt
 * left live are archived first, through the same cleanup, and named in the
 * report; then the scenarios run and the change is approved, with no probe
 * record left live. The abandoned-draft case (item 3) is in
 * verification-retry-4 (split: this file ran over 5 minutes alone).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const verification_cleanup_order_js_1 = require("../../packages/postgres-provider/src/verification-cleanup-order.js");
const verification_retry_js_1 = require("../helpers/verification-retry.js");
const postgres_js_1 = require("../helpers/postgres.js");
async function outcome(run) {
    try {
        return JSON.stringify(await run());
    }
    catch (error) {
        return `threw: ${String(error?.message ?? error)}`;
    }
}
(0, node_test_1.default)('a verification killed during its scenarios, before its cleanup or during its cleanup is approved on the next try, with its leftovers archived first', { timeout: 1_200_000 }, async () => {
    const label = 'retry-customize';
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
        const seen = [];
        try {
            for (const killAt of [
                'scenarios',
                'beforeCleanup',
                'cleanup',
            ]) {
                const drafted = await opened.service.draft(change(`Name ${killAt}`), 'declarativeEditor');
                strict_1.default.equal(drafted.status, 'drafted', JSON.stringify(drafted));
                const patchId = drafted.patchId;
                const from = await (0, verification_retry_js_1.now)(database.pool);
                const killed = await (0, verification_retry_js_1.killChild)({
                    run: 'approve',
                    databaseUrl,
                    slug: label,
                    patchId,
                    killAt,
                });
                strict_1.default.equal(killed.signal, 'SIGKILL', `${killAt}: the child was not killed: ${killed.output.slice(-800)}`);
                const leftovers = await (0, verification_retry_js_1.liveSince)(database.pool, from);
                const retryAt = await (0, verification_retry_js_1.now)(database.pool);
                const reports = [];
                const retried = await outcome(() => verification_cleanup_order_js_1.cleanupReports.run(reports, () => opened.service.approve(patchId)));
                const after = await (0, verification_retry_js_1.liveSince)(database.pool, from);
                // The retry archived nothing that existed before the killed
                // attempt started (the seeded business records among them).
                strict_1.default.deepEqual(await (0, verification_retry_js_1.archivedOlder)(database.pool, retryAt, from), [], `${killAt}: the retry archived a record that existed before the killed attempt`);
                const entry = {
                    killAt,
                    leftovers: leftovers.length,
                    retried: retried.slice(0, 600),
                    reports,
                    liveAfter: after.length,
                };
                console.log(`${label} ${JSON.stringify(entry)}`);
                seen.push(entry);
            }
            for (const entry of seen) {
                const { killAt, leftovers, retried, reports, liveAfter } = entry;
                strict_1.default.ok(leftovers > 0, `${killAt}: the kill left nothing live`);
                strict_1.default.match(retried, /"status":"approved"/u, `${killAt}: the same change was not approved on the next try: ${retried}`);
                strict_1.default.equal(liveAfter, 0, `${killAt}: probe records were left live after the retry`);
                const recovery = reports.find((report) => report.leftovers !== undefined);
                strict_1.default.equal(recovery?.leftovers, leftovers, `${killAt}: the retry did not report the leftovers it archived: ${JSON.stringify(reports)}`);
            }
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
