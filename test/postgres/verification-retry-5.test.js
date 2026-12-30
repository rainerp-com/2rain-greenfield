"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-49 (estimate 682 s)
/**
 * PUBLISH-RETRY-1, second review round (H3), on the combined rental, repair
 * and distribution business (its whole chain installed) with one more change
 * through Customize: a record type with a line table and a total over its
 * lines (a count). The combined chain itself has no stored total over lines;
 * this change gives it one. The check of that change is killed after its
 * scenarios: its probe header's stored total was refreshed by its probe
 * line's write, filed in the line's change document, so the header's row
 * revision is ahead of its own last change document though nobody touched it
 * (the recovery's archive of the line does the same to the header before the
 * header's turn). The retry of the same change archives every leftover and is
 * approved; nothing is left live.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const combined_business_world_js_1 = require("../helpers/combined-business-world.js");
const verification_retry_js_1 = require("../helpers/verification-retry.js");
async function outcome(run) {
    try {
        return JSON.stringify(await run());
    }
    catch (error) {
        return `threw: ${String(error?.message ?? error)}`;
    }
}
(0, node_test_1.default)('a killed check on the combined business, whose probe header carries a total over its lines, is approved on the retry', { timeout: 1_200_000 }, async () => {
    const label = 'retry-totalled';
    const installed = (0, combined_business_world_js_1.combinedBatches)().length;
    const { order, change: totalled } = (0, verification_retry_js_1.totalledOrderChange)();
    await (0, combined_business_world_js_1.withCombinedBusiness)(label, { from: installed, to: installed }, async (w) => {
        const { pool } = w.database;
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl: w.databaseUrl,
            tenantSlug: label,
            compiledApplication: (0, combined_business_js_1.installableRelease)((0, combined_business_world_js_1.combinedBatches)().slice(0, installed)),
        });
        const draft = async (change, how) => {
            const drafted = await opened.service.draft(change, how);
            strict_1.default.equal(drafted.status, 'drafted', JSON.stringify(drafted));
            return drafted.patchId;
        };
        try {
            // The totalled record type goes live first (checked, approved and
            // activated on empty tables).
            const live = await draft(totalled, 'declarativeEditor');
            await opened.service.approve(live);
            const activated = await opened.service.activate(live);
            strict_1.default.equal(activated.status, 'activated', JSON.stringify(activated).slice(0, 800));
            // The check of the next change (it probes every record type,
            // the totalled one too) is killed after its scenarios.
            const patchId = await draft({
                kind: 'arrangeLayout',
                surface: 'northstar.app:surface.item_list',
                relabel: [
                    { field: 'northstar.app:field.item_name', label: 'Name H3' },
                ],
            }, 'declarativeEditor');
            const from = await (0, verification_retry_js_1.now)(pool);
            const killed = await (0, verification_retry_js_1.killChild)({
                run: 'approve',
                databaseUrl: w.databaseUrl,
                slug: label,
                patchId,
                killAt: 'beforeCleanup',
                combined: installed,
            });
            strict_1.default.equal(killed.signal, 'SIGKILL', `the child was not killed: ${killed.output.slice(-800)}`);
            const leftovers = await (0, verification_retry_js_1.liveSince)(pool, from);
            const ahead = await (0, verification_retry_js_1.revisionAheadOfChangeDocuments)(pool, leftovers);
            console.log(`${label} killed ${JSON.stringify({ leftovers: leftovers.length, ahead: ahead.slice(0, 10), aheadCount: ahead.length })}`);
            strict_1.default.ok(leftovers.length > 100, 'the kill left too little live');
            strict_1.default.ok(leftovers.some((key) => key.endsWith(` of ${order}`)), 'precondition: no probe header of the totalled record type was left live');
            const retryAt = await (0, verification_retry_js_1.now)(pool);
            const retried = await outcome(() => opened.service.approve(patchId));
            console.log(`${label} retried ${retried.slice(0, 600)} ${retried.slice(-300)}`);
            strict_1.default.match(retried, /"status":"approved"/u, `a killed check whose probe header carries a total over its lines is not approved on the retry: ${retried.slice(0, 800)}`);
            strict_1.default.deepEqual(await (0, verification_retry_js_1.liveSince)(pool, from), [], 'probe records were left live after the retry');
            strict_1.default.deepEqual(await (0, verification_retry_js_1.archivedOlder)(pool, retryAt, from), [], 'the retry archived a record that existed before the killed attempt');
            // The case under test happened: a leftover header was archived at a
            // row revision ahead of its own last change document (a line write,
            // before the kill or the archive of its line in the recovery,
            // refreshed its stored total with no change document of its own).
            const recovered = await (0, verification_retry_js_1.archivedAheadOfChangeDocuments)(pool, retryAt, from);
            console.log(`${label} recovered ${JSON.stringify({ count: recovered.length, sample: recovered.slice(0, 5) })}`);
            strict_1.default.ok(ahead.length > 0 || recovered.length > 0, 'precondition: no leftover header whose row revision a line write moved past its own change documents');
        }
        finally {
            await opened.close();
        }
    });
});
