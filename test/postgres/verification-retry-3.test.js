"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-50 (estimate 669 s)
/**
 * PUBLISH-RETRY-1 review round (H1, H2, M1), in the Customize service a
 * person uses, on the distributor business: a recovery of another draft's
 * leftovers that is itself killed is approved on the next try; an abandoned
 * draft's leftover that cannot be archived is logged by name and refuses
 * nothing; a leftover of this release that someone else edits after its
 * proof (a change document and a revision) is refused as touched.
 *
 * PUBLISH-RETRY-1, item 6: verification writes no first change document the
 * cleanup never archives, on the combined rental, repair and distribution
 * business's definition (all changes but the last verified at start-up, the last
 * verified by approval through Customize).
 *
 * Verification reaches the database only through the operation gateway
 * (every write leaves a change document); registered capability effects
 * (postings, receipts) are refused inside verification by contract
 * (`declaredCapabilityVerificationRefusals`); a transition writes a change
 * document on the record it moves, which verification created. A side effect
 * that created a record of its own (a generated document, a booking, a stock
 * hold) would show here: a record first written under a verified release
 * before its evidence whose last change document is not its archive.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const verification_cleanup_order_js_1 = require("../../packages/postgres-provider/src/verification-cleanup-order.js");
const verification_leftovers_js_1 = require("../../packages/postgres-provider/src/verification-leftovers.js");
const combined_business_world_js_1 = require("../helpers/combined-business-world.js");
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
/** Runs `run`, returning its outcome and every `console.warn` line it wrote. */
async function warned(run) {
    const warnings = [];
    const original = console.warn;
    console.warn = (...args) => {
        warnings.push(args.map(String).join(' '));
        original(...args);
    };
    try {
        return { result: await outcome(run), warnings };
    }
    finally {
        console.warn = original;
    }
}
(0, node_test_1.default)('verification of the combined business leaves no record it first wrote unarchived', { timeout: 900_000 }, async () => {
    await (0, combined_business_world_js_1.withCombinedBusiness)('retry-combined', { from: (0, combined_business_world_js_1.combinedBatches)().length - 1, to: (0, combined_business_world_js_1.combinedBatches)().length }, async (w) => {
        const { verified, unarchived } = await (0, verification_retry_js_1.unarchivedVerificationWrites)(w.database.pool);
        console.log(`retry-combined ${JSON.stringify({ verified, unarchived: unarchived.slice(0, 40) })}`);
        strict_1.default.ok(verified.length >= 2, `expected the start-up and the approval verifications: ${JSON.stringify(verified)}`);
        strict_1.default.ok(verified.every((release) => release.firstWrites > 100));
        strict_1.default.deepEqual(unarchived, [], 'verification wrote a first change document the cleanup never archived');
        // Review M2: a fresh install's intermediate releases (admitted in their
        // own table only, each the live pointer in turn) are never leftover
        // candidates, though they have neither a tenant admission nor
        // evidence of their own.
        const intermediates = await w.database.pool.query(`SELECT tenant_id::text, environment_id::text, release_id::text
             FROM platform.fresh_tenant_intermediate_release_admissions`);
        strict_1.default.ok(intermediates.rows.length > 0, 'the combined business was installed with no intermediate release');
        const client = await w.database.pool.connect();
        try {
            for (const row of intermediates.rows) {
                const candidates = await (0, verification_leftovers_js_1.leftoverCandidateReleases)(client, { tenantId: row.tenant_id, environmentId: row.environment_id }, row.release_id, true);
                strict_1.default.ok(!candidates.includes(row.release_id), `a fresh install's intermediate release ${row.release_id} is a leftover candidate`);
            }
        }
        finally {
            client.release();
        }
    });
});
(0, node_test_1.default)("a recovery killed while clearing another draft's leftovers is approved on the next try; another draft's leftover that cannot be archived refuses nothing; a leftover changed after its proof is refused as touched", { timeout: 1_200_000 }, async () => {
    const label = 'retry-recovery';
    const change = (text) => ({
        kind: 'arrangeLayout',
        surface: 'northstar.app:surface.item_list',
        relabel: [{ field: 'northstar.app:field.item_name', label: text }],
    });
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
        const draft = async (text) => {
            const drafted = await opened.service.draft(change(text), 'declarativeEditor');
            strict_1.default.equal(drafted.status, 'drafted', JSON.stringify(drafted));
            return drafted.patchId;
        };
        const kill = async (patchId, killAt) => {
            const killed = await (0, verification_retry_js_1.killChild)({
                run: 'approve',
                databaseUrl,
                slug: label,
                patchId,
                killAt,
            });
            strict_1.default.equal(killed.signal, 'SIGKILL', `the child was not killed: ${killed.output.slice(-800)}`);
        };
        try {
            // H1: draft D is killed and leaves its probe records; the approval
            // of another change R is killed while it clears D's leftovers (R
            // has created nothing of its own yet). R is approved on the next
            // try, and nothing is left live.
            const abandoned = await draft('Name abandoned');
            const from = await (0, verification_retry_js_1.now)(pool);
            await kill(abandoned, 'beforeCleanup');
            const leftovers = await (0, verification_retry_js_1.liveSince)(pool, from);
            strict_1.default.ok(leftovers.length > 5, 'the kill left too little live');
            const next = await draft('Name next');
            const recoveryAt = await (0, verification_retry_js_1.now)(pool);
            await kill(next, 'recovery');
            // Nothing that existed before the abandoned attempt (the seeded
            // business, written as the same local person the check runs as,
            // under the live release) is taken for a leftover.
            strict_1.default.deepEqual(await (0, verification_retry_js_1.archivedOlder)(pool, recoveryAt, from), [], 'the recovery archived a record that existed before the abandoned attempt');
            const cut = await (0, verification_retry_js_1.liveSince)(pool, from);
            const archivedByRecovery = leftovers.length - cut.length;
            strict_1.default.ok(archivedByRecovery > 0 && cut.length > 0, `the recovery was not cut part way: ${JSON.stringify({ leftovers: leftovers.length, live: cut.length })}`);
            const ownBeforeRetry = await (0, verification_retry_js_1.liveSince)(pool, recoveryAt);
            strict_1.default.deepEqual(ownBeforeRetry, [], 'the killed approval created records of its own before its recovery finished');
            const retryAt = await (0, verification_retry_js_1.now)(pool);
            const reports = [];
            const retried = await outcome(() => verification_cleanup_order_js_1.cleanupReports.run(reports, () => verification_cleanup_order_js_1.serialVerificationCleanup.run(true, () => opened.service.approve(next))));
            console.log(`${label} H1 ${JSON.stringify({ leftovers: leftovers.length, archivedByRecovery, retried: retried.slice(0, 600), tail: retried.slice(-400) })}`);
            strict_1.default.match(retried, /"status":"approved"/u, `a change whose recovery of another draft's leftovers was killed is not approved on the next try: ${retried.slice(0, 600)}`);
            strict_1.default.deepEqual(await (0, verification_retry_js_1.liveSince)(pool, from), [], 'probe records were left live after the retry');
            strict_1.default.deepEqual(await (0, verification_retry_js_1.archivedOlder)(pool, recoveryAt, from), [], 'the recovery archived a record that existed before the abandoned attempt');
            // The retry's first archive is of the same record type as the
            // killed recovery's first (serial, newest first, 7 archived): an
            // unsalted retry replays that idempotency key with another record.
            const firstArchive = async (since, before) => (await pool.query(`SELECT record_type FROM platform.trust_business_change_documents
                  WHERE recorded_at >= $1::timestamptz AND recorded_at < $2::timestamptz
                    AND changes @> '[{"fieldId": "archiveStatus"}]'::jsonb
                  ORDER BY recorded_at LIMIT 1`, [since, before])).rows[0]?.record_type;
            strict_1.default.equal(await firstArchive(retryAt, await (0, verification_retry_js_1.now)(pool)), await firstArchive(recoveryAt, retryAt), 'precondition: the retry does not start on the record type the killed recovery started on');
            // H2: draft D2 is killed; its probe company is then changed by
            // someone else, so D2's records in that company cannot be archived
            // (their company is not one a verification proved it created).
            // The next change is approved anyway, and the records left are
            // logged by name.
            const stuck = await draft('Name stuck');
            const stuckFrom = await (0, verification_retry_js_1.now)(pool);
            await kill(stuck, 'beforeCleanup');
            const stuckTo = await (0, verification_retry_js_1.now)(pool);
            const company = await (0, verification_retry_js_1.probeCompanyBetween)(pool, stuckFrom, stuckTo);
            await (0, verification_retry_js_1.touchAsSomeoneElse)(pool, company.recordType, company.recordId);
            const third = await draft('Name third');
            const thirdAt = await (0, verification_retry_js_1.now)(pool);
            const h2 = await warned(() => opened.service.approve(third));
            const log = h2.warnings.find((line) => line.startsWith('VERIFICATION_LEFTOVERS_ARCHIVED'));
            console.log(`${label} H2 ${JSON.stringify({ result: h2.result.slice(0, 600), log: log?.slice(0, 600) })}`);
            strict_1.default.match(h2.result, /"status":"approved"/u, `another draft's leftover that cannot be archived refused this change: ${h2.result.slice(0, 600)}`);
            strict_1.default.match(log ?? '', /could not be cleared/u, `the leftovers that could not be cleared are not logged: ${log ?? '(no log line)'}`);
            const stillLive = await (0, verification_retry_js_1.liveSince)(pool, stuckFrom);
            strict_1.default.ok(stillLive.length > 0, 'nothing of D2 was left to log');
            strict_1.default.ok(stillLive.some((key) => log?.includes(key)), `the log does not name a record left live: ${log ?? ''}`);
            strict_1.default.deepEqual(await (0, verification_retry_js_1.liveSince)(pool, thirdAt), [], "this change's own probe records were left live");
            // M1, re-pointed in review round 2 (H3): draft M is killed during
            // its scenarios (its recovery runs first and archives, so a kill at
            // the first archive would stop it before any scenario). The next
            // approval of M proves its leftovers; then, before its first
            // archive, someone else edits one of them (a change document by
            // another principal and the row revision one higher). That
            // approval refuses it as touched, by name, and does not archive it.
            const moved = await draft('Name moved');
            const movedFrom = await (0, verification_retry_js_1.now)(pool);
            await kill(moved, 'scenarios');
            const mine = await (0, verification_retry_js_1.liveSince)(pool, movedFrom);
            strict_1.default.ok(mine.length > 1);
            const victim = mine[mine.length - 1];
            const [victimId, victimType] = victim.split(' of ');
            let edited = false;
            const m1 = await outcome(() => verification_cleanup_order_js_1.verificationCleanupFault.run(async () => {
                if (edited)
                    return;
                edited = true;
                await (0, verification_retry_js_1.editAsSomeoneElse)(pool, victimType, victimId);
            }, () => verification_cleanup_order_js_1.serialVerificationCleanup.run(true, () => opened.service.approve(moved))));
            strict_1.default.ok(edited, 'the edit after the proof was never made');
            console.log(`${label} M1 ${m1.slice(0, 600)}`);
            strict_1.default.doesNotMatch(m1, /"status":"approved"/u, 'a leftover changed after its proof was archived over and the change approved');
            strict_1.default.match(m1, /VERIFICATION_PROBE_RECORDS_TOUCHED|someone has changed them/u, `a leftover changed after its proof is not refused as touched: ${m1.slice(0, 600)}`);
            strict_1.default.ok(m1.includes(victim), `the refusal does not name the changed record: ${m1.slice(0, 600)}`);
            strict_1.default.ok((await (0, verification_retry_js_1.liveSince)(pool, movedFrom)).includes(victim), 'a leftover a person changed after its proof was archived');
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
