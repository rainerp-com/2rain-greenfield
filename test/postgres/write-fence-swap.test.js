"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-231 (estimate 407 s)
/**
 * WRITE-FENCE-1 fix round (reads/WF1-review.md, LEAD-C2 rulings F3 and F4):
 * the swap holds the pointer FOR UPDATE for the shortest time, and what
 * Customize tells the operator about a swap it could not settle is true.
 *
 *  (F3) a storage migration of another tenant holds the migration lock: the
 *       X12 probe tries the shared form ONCE under the pointer and the swap
 *       rolls back at once (55P03); Customize backs off outside the
 *       transaction and ends "Waiting for in-flight changes" in seconds, not
 *       after a retry loop per attempt under the pointer.
 *  (F4) the swap commits and its acknowledgment is lost, and the kernel
 *       stays unreachable through the retries: Customize reports the outcome
 *       as UNCONFIRMED, never "Nothing was switched yet", and the same change
 *       reports the committed verification status once the kernel is reachable.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_net_1 = require("node:net");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/platform-runtime/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const module_storage_transition_js_1 = require("../../packages/platform-runtime/src/module-storage-transition.js");
const release_activation_service_js_1 = require("../../packages/postgres-provider/src/release-activation-service.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const derived_chains_fixture_js_1 = require("../helpers/derived-chains-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const write_fence_race_js_1 = require("../helpers/write-fence-race.js");
/**
 * Forward the selected transaction's COMMIT, then drop its reply and cut all
 * subsequent connections through the proxy.
 */
async function withAcknowledgmentLost(port, phase, run) {
    const marker = Buffer.from(phase === 'swap'
        ? 'UPDATE platform.active_release_pointers'
        : 'INSERT INTO platform.release_activation_verification_receipts');
    let cut = false;
    const sockets = new Set();
    const server = (0, node_net_1.createServer)((downstream) => {
        sockets.add(downstream);
        downstream.on('close', () => sockets.delete(downstream));
        downstream.on('error', () => undefined);
        if (cut) {
            downstream.destroy();
            return;
        }
        const upstream = (0, node_net_1.connect)(port, '127.0.0.1');
        upstream.on('error', () => downstream.destroy());
        let selected = false;
        let dropping = false;
        downstream.on('data', (chunk) => {
            if (cut && !dropping) {
                downstream.destroy();
                upstream.destroy();
                return;
            }
            if (chunk.includes(marker))
                selected = true;
            if (selected && chunk.includes(Buffer.from('COMMIT'))) {
                cut = true;
                dropping = true;
            }
            upstream.write(chunk);
        });
        upstream.on('data', (chunk) => {
            if (dropping) {
                // The server commits; its answer never arrives.
                downstream.destroy();
                upstream.end();
                return;
            }
            if (!downstream.destroyed)
                downstream.write(chunk);
        });
        downstream.on('close', () => {
            if (!dropping)
                upstream.destroy();
        });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    strict_1.default.ok(address && typeof address === 'object');
    try {
        return await run(address.port, () => cut);
    }
    finally {
        for (const socket of sockets)
            socket.destroy();
        await new Promise((resolve) => server.close(() => resolve()));
    }
}
(0, node_test_1.default)('WRITE-FENCE-1 fix round: a swap behind a migration lock rolls back at once, and a swap whose acknowledgment was lost is reported unconfirmed', { timeout: 1_200_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('write-fence-swap', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)((0, derived_chains_fixture_js_1.chainPatchedAuthored)());
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'write-fence-swap', {
            compiledApplication,
        });
        try {
            const opened = await (0, composition_root_js_1.openCustomizeService)({
                databaseUrl,
                tenantSlug: 'write-fence-swap',
                compiledApplication: compiledApplication,
            });
            try {
                const service = opened.service;
                const drafted = await service.draft(derived_chains_fixture_js_1.DRAFTED_CHAIN, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await service.approve(drafted.patchId);
                await service.activate(drafted.patchId);
                const createOnly = async (field) => {
                    const change = await service.draft({
                        kind: 'addDerivedValue',
                        schemaVersion: 'v6',
                        entity: `${line_totals_fixture_js_1.NS}:entity.custom_rental_contract_lines`,
                        value: { kind: 'createOnly', fieldId: (0, line_totals_fixture_js_1.l)(field) },
                    }, 'visualBuilder');
                    strict_1.default.ok(change.status === 'drafted', JSON.stringify(change));
                    const approval = await service.approve(change.patchId);
                    return {
                        change,
                        activationAttemptId: approval.activationAttemptId,
                    };
                };
                const fence = async () => Number((await pool.query(`SELECT pointer.fence FROM platform.active_release_pointers AS pointer
                       JOIN platform.tenants AS tenant ON tenant.id = pointer.tenant_id
                      WHERE tenant.slug = $1`, ['write-fence-swap'])).rows[0]?.fence);
                // (F3) a migration of another tenant holds the migration lock
                // exclusively; the swap's X12 probe (a stored computation over
                // the lines table) must not wait or retry under the pointer.
                const behindMigration = await createOnly('item');
                const before = await fence();
                await (0, write_fence_race_js_1.holding)(pool, (blocker) => blocker.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
                    module_storage_transition_js_1.MODULE_STORAGE_MIGRATION_LOCK.key,
                ]), async (release) => {
                    const started = Date.now();
                    const waited = await (0, write_fence_race_js_1.within)((0, write_fence_race_js_1.settle)(service.activate(behindMigration.change.patchId)), 15_000);
                    const elapsed = Date.now() - started;
                    await release();
                    strict_1.default.ok(waited !== 'pending', `the swap retried the migration lock under the pointer (still pending after ${String(elapsed)} ms)`);
                    strict_1.default.equal((0, write_fence_race_js_1.codeOf)(waited), 'CUSTOMIZE_ACTIVATION_WAITING', `a swap behind a migration lock did not end as a retryable wait: ${JSON.stringify(waited)}`);
                });
                strict_1.default.equal(await fence(), before, 'a refused swap moved');
                const { tenantId, environmentId } = runtime.identity;
                const system = await (0, composed_application_runtime_js_1.trustedContext)({
                    tenantId,
                    environmentId,
                    principalId: index_js_1.SYSTEM_EXECUTION_PRINCIPAL.principalId,
                });
                const repeatableRead = new pg_1.default.Pool({
                    ...connection,
                    user: 'north_star_runtime',
                    options: '-c default_transaction_isolation=repeatable\\ read',
                });
                try {
                    const reader = new release_activation_service_js_1.PostgresReleaseActivationService(repeatableRead);
                    // A shared pointer lock lets the retry prepare, then stops its
                    // swap while it owns the attempt. The evidence reader queues on
                    // that attempt before the receipt exists.
                    await (0, write_fence_race_js_1.holding)(pool, (client) => client.query('SELECT 1 FROM platform.active_release_pointers WHERE tenant_id=$1 AND environment_id=$2 FOR SHARE', [tenantId, environmentId]), async (release) => {
                        const retry = (0, write_fence_race_js_1.settle)(service.activate(behindMigration.change.patchId));
                        strict_1.default.ok(await (0, write_fence_race_js_1.waiters)(pool, 1, retry), 'the swap did not reach the held pointer');
                        const evidence = (0, write_fence_race_js_1.settle)(reader.readSwapEvidence(system, {
                            activationAttemptId: behindMigration.activationAttemptId,
                        }));
                        strict_1.default.ok(await (0, write_fence_race_js_1.waiters)(pool, 2, evidence), 'the evidence reader did not wait on the swapping attempt');
                        await release();
                        const [settled, observed] = await Promise.all([
                            retry,
                            evidence,
                        ]);
                        strict_1.default.ok(settled.ok, `the same change did not settle once the migration finished: ${String((0, write_fence_race_js_1.codeOf)(settled))}`);
                        strict_1.default.ok(observed.ok &&
                            observed.value !== 'NOT_SWAPPED' &&
                            observed.value.status === 'SWAPPED_VERIFY_PENDING', 'the evidence reader missed the receipt committed while it waited');
                        strict_1.default.equal(observed.value.activationAttemptId, behindMigration.activationAttemptId);
                        strict_1.default.equal(observed.value.releaseId, behindMigration.change.releaseId);
                    });
                }
                finally {
                    await repeatableRead.end();
                }
                strict_1.default.equal(await fence(), before + 1);
                for (const { phase, readable, field } of [
                    { phase: 'verification', readable: true, field: 'daily_rate' },
                    { phase: 'swap', readable: true, field: 'discount' },
                    { phase: 'swap', readable: false, field: 'days' },
                ]) {
                    const { change, activationAttemptId } = await createOnly(field);
                    const beforeLost = await fence();
                    const expected = {
                        status: 'activated',
                        releaseId: change.releaseId,
                        releaseRoot: change.releaseRoot,
                    };
                    await withAcknowledgmentLost(Number(connection.port), phase, async (proxyPort, cut) => {
                        const disconnected = new pg_1.default.Pool({
                            ...connection,
                            host: '127.0.0.1',
                            port: proxyPort,
                            user: 'north_star_runtime',
                        });
                        disconnected.on('error', () => undefined);
                        disconnected.on('connect', (client) => client.on('error', () => undefined));
                        let sawReceipt = false;
                        const retrying = await (0, composition_root_js_1.openCustomizeService)({
                            databaseUrl,
                            tenantSlug: 'write-fence-swap',
                            compiledApplication: compiledApplication,
                            activationKernel: (runtimePool) => readable
                                ? new (class extends release_activation_service_js_1.PostgresReleaseActivationService {
                                    async readSwapEvidence(...args) {
                                        const evidence = await new release_activation_service_js_1.PostgresReleaseActivationService(runtimePool).readSwapEvidence(...args);
                                        sawReceipt = evidence !== 'NOT_SWAPPED';
                                        strict_1.default.equal(args[1].activationAttemptId, activationAttemptId);
                                        // G2: a later connection loss on the same ID cannot
                                        // discard the receipt just read.
                                        const retry = await super.activate(...args);
                                        strict_1.default.equal(retry.status, 'RECONCILING');
                                        return evidence;
                                    }
                                })(disconnected)
                                : new release_activation_service_js_1.PostgresReleaseActivationService(disconnected),
                        });
                        try {
                            const reported = await (0, write_fence_race_js_1.settle)(retrying.service.activate(change.patchId));
                            strict_1.default.ok(cut(), `the ${phase} never reached its commit`);
                            if (!readable) {
                                strict_1.default.notEqual((0, write_fence_race_js_1.codeOf)(reported), 'CUSTOMIZE_ACTIVATION_WAITING', `a committed swap was reported as "Nothing was switched yet": ${JSON.stringify(reported)}`);
                                strict_1.default.equal((0, write_fence_race_js_1.codeOf)(reported), 'CUSTOMIZE_ACTIVATION_UNCONFIRMED');
                                strict_1.default.match(reported.error.message, /^We could not confirm whether the switch happened; checking again/u);
                            }
                            else {
                                strict_1.default.ok(sawReceipt, 'the lost-ack recovery never saw its swap receipt');
                                if (phase === 'verification')
                                    strict_1.default.deepEqual(reported, { ok: true, value: expected }, 'the lost verification acknowledgment did not return the receipted release');
                                else
                                    strict_1.default.equal((0, write_fence_race_js_1.codeOf)(reported), 'CUSTOMIZE_ACTIVATION_UNVERIFIED');
                            }
                        }
                        finally {
                            await retrying.close();
                            await disconnected.end();
                        }
                    });
                    // Retry the same patch through a healthy connection. The receipts
                    // for this attempt must already justify the answer.
                    const receipts = await pool.query(`SELECT swap.activated_release_id, release.content_hash, verification.status
                 FROM platform.release_activation_swap_receipts AS swap
                 LEFT JOIN platform.release_activation_verification_receipts AS verification
                   USING (tenant_id, environment_id, activation_attempt_id, pointer_id, activated_release_id, fence)
                 JOIN platform.tenant_releases AS release
                   ON (release.tenant_id, release.environment_id, release.release_id) =
                      (swap.tenant_id, swap.environment_id, swap.activated_release_id)
                WHERE swap.tenant_id = $1 AND swap.environment_id = $2 AND swap.activation_attempt_id = $3`, [tenantId, environmentId, activationAttemptId]);
                    strict_1.default.deepEqual(receipts.rows, [
                        {
                            activated_release_id: change.releaseId,
                            content_hash: change.releaseRoot,
                            status: phase === 'verification' ? 'SWAPPED_VERIFIED' : null,
                        },
                    ]);
                    if (phase === 'verification') {
                        strict_1.default.deepEqual(await service.activate(change.patchId), expected);
                        // A verified successor must not supply its IDs for an earlier patch.
                        strict_1.default.deepEqual(await service.activate(behindMigration.change.patchId), {
                            status: 'activated',
                            releaseId: behindMigration.change.releaseId,
                            releaseRoot: behindMigration.change.releaseRoot,
                        });
                    }
                    else {
                        await strict_1.default.rejects(service.activate(change.patchId), {
                            code: 'CUSTOMIZE_ACTIVATION_UNVERIFIED',
                        });
                        if (readable)
                            await service.recover(); // Verify explicitly before drafting the next case.
                    }
                    strict_1.default.equal(await fence(), beforeLost + 1);
                }
            }
            finally {
                await opened.close();
            }
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
