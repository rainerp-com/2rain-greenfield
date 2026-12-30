"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-293 (estimate 369 s)
/**
 * PUBLISH-RETRY-1 on PostgreSQL, item 3 (split from verification-retry, which
 * ran over 5 minutes alone): an abandoned draft's leftovers (another release
 * id) are archived at the next verification of the application, by the same
 * rule, before its scenarios; and the abandoned draft is still approvable.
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
(0, node_test_1.default)("an abandoned draft's leftovers are archived at the next verification of the application, and the abandoned draft is still approvable", { timeout: 900_000 }, async () => {
    const label = 'retry-abandoned';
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
            // Item 3: an abandoned draft's leftovers (another release id) are
            // archived at the next verification of the application, by the
            // same rule, before its scenarios.
            const abandoned = await opened.service.draft(change('Name abandoned'), 'declarativeEditor');
            const abandonedId = abandoned.patchId;
            const from = await (0, verification_retry_js_1.now)(database.pool);
            const killed = await (0, verification_retry_js_1.killChild)({
                run: 'approve',
                databaseUrl,
                slug: label,
                patchId: abandonedId,
                killAt: 'beforeCleanup',
            });
            strict_1.default.equal(killed.signal, 'SIGKILL', killed.output.slice(-800));
            const leftovers = await (0, verification_retry_js_1.liveSince)(database.pool, from);
            strict_1.default.ok(leftovers.length > 0);
            const next = await opened.service.draft(change('Name next'), 'declarativeEditor');
            const nextAt = await (0, verification_retry_js_1.now)(database.pool);
            const reports = [];
            const approved = await outcome(() => verification_cleanup_order_js_1.cleanupReports.run(reports, () => opened.service.approve(next.patchId)));
            console.log(`${label} abandoned ${JSON.stringify({ leftovers: leftovers.length, approved: approved.slice(0, 300), reports })}`);
            strict_1.default.match(approved, /"status":"approved"/u, approved);
            strict_1.default.equal(reports.find((report) => report.leftovers !== undefined)?.leftovers, leftovers.length, "the next verification did not archive the abandoned draft's leftovers");
            strict_1.default.deepEqual(await (0, verification_retry_js_1.liveSince)(database.pool, from), []);
            strict_1.default.deepEqual(await (0, verification_retry_js_1.archivedOlder)(database.pool, nextAt, from), [], 'the next verification archived a record that existed before the abandoned attempt');
            // The abandoned draft is still approvable: its records are
            // archived (by the other release's verification), so its retry
            // finds no leftover, and its own probe tokens take a fresh salt.
            const again = await outcome(() => opened.service.approve(abandonedId));
            strict_1.default.match(again, /"status":"approved"/u, again);
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
