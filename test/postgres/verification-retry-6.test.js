"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-539 (estimate 225 s)
/**
 * PUBLISH-RETRY-1, second review round (found by the H3 test): a change that
 * adds a stored computation is admitted only while its record type holds no
 * live row. A check of such a change, killed after its scenarios, leaves its
 * own probe rows live in that record type, and the retry of the same change
 * was refused for good ("A stored computed value cannot be added or changed
 * on a record type that already has records"). The approval-time check now
 * leaves out rows proven (by change documents) to be this release's own
 * probe leftovers, which the check's recovery then archives; the activation
 * kernel checks again under the swap with nothing left out.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const postgres_js_1 = require("../helpers/postgres.js");
const verification_retry_js_1 = require("../helpers/verification-retry.js");
async function outcome(run) {
    try {
        return JSON.stringify(await run());
    }
    catch (error) {
        return `threw: ${String(error?.message ?? error)}`;
    }
}
(0, node_test_1.default)('a killed check of a change that adds a stored computation is approved and activated on the retry', { timeout: 900_000 }, async () => {
    const label = 'retry-stored';
    const { order, change } = (0, verification_retry_js_1.totalledOrderChange)();
    await (0, postgres_js_1.withEphemeralPostgres)(label, async (database) => {
        const { connection, pool } = database;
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
            const drafted = await opened.service.draft(change, 'declarativeEditor');
            strict_1.default.equal(drafted.status, 'drafted', JSON.stringify(drafted));
            const patchId = drafted.patchId;
            const from = await (0, verification_retry_js_1.now)(pool);
            const killed = await (0, verification_retry_js_1.killChild)({
                run: 'approve',
                databaseUrl,
                slug: label,
                patchId,
                killAt: 'beforeCleanup',
            });
            strict_1.default.equal(killed.signal, 'SIGKILL', `the child was not killed: ${killed.output.slice(-800)}`);
            const leftovers = await (0, verification_retry_js_1.liveSince)(pool, from);
            strict_1.default.ok(leftovers.some((key) => key.endsWith(` of ${order}`)), 'precondition: no probe record of the record type the stored computation governs was left live');
            const retryAt = await (0, verification_retry_js_1.now)(pool);
            const retried = await outcome(() => opened.service.approve(patchId));
            console.log(`${label} retried ${retried.slice(0, 600)}`);
            strict_1.default.match(retried, /"status":"approved"/u, `a killed check of a change adding a stored computation is not approved on the retry: ${retried.slice(0, 800)}`);
            strict_1.default.deepEqual(await (0, verification_retry_js_1.liveSince)(pool, from), [], 'probe records were left live after the retry');
            strict_1.default.deepEqual(await (0, verification_retry_js_1.archivedOlder)(pool, retryAt, from), [], 'the retry archived a record that existed before the killed attempt');
            const activated = await outcome(() => opened.service.activate(patchId));
            strict_1.default.match(activated, /"status":"activated"/u, `the retried change was not activated: ${activated.slice(0, 800)}`);
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
