"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-41 (estimate 712 s)
/**
 * READ-RIGHT-1, review round 2: a company that once named an approver who may
 * not read what they approve can still change its application. Seven changes go
 * through the Customize service, each with the root the compiler gave it before
 * this packet (`test/fixtures/stored-reads/recorded-approver.json`). The fifth,
 * the naming, can no longer be saved, so it is recorded here as a draft of that
 * time: the rows the service writes, with the release compiled in process.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const customization_upgrade_suite_js_1 = require("../helpers/customization-upgrade-suite.js");
const postgres_js_1 = require("../helpers/postgres.js");
const recorded_approver_chain_js_1 = require("../helpers/recorded-approver-chain.js");
const stored_read_designs_js_1 = require("../helpers/stored-read-designs.js");
const { shipped, changes } = (0, recorded_approver_chain_js_1.recordedApprover)();
const NOBODY = /^The staff role “[^”]+” is named as the approver of “Visit” but may not “[^”]+” \(northstar\.app:permission\.custom_visit_read\), so nobody could approve\. Add it to the role first/u;
(0, node_test_1.default)('a company whose recorded changes name an approver who may not read goes on changing its application, also after a platform upgrade', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('recorded-approver', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'recorded-approver',
        };
        const old = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
        const { identity } = old;
        const first = await (0, composition_root_js_1.openCustomizeService)(options);
        const refused = async (service, change, channel = 'visualBuilder') => {
            const outcome = await service.draft(change, channel);
            strict_1.default.equal(outcome.status, 'refused', 'a new change leaves an approver who may not read: ' +
                JSON.stringify(outcome));
            strict_1.default.match(outcome.message, NOBODY);
        };
        const goLive = async (service, patchId) => {
            await service.approve(patchId);
            strict_1.default.equal((await service.activate(patchId)).status, 'activated');
        };
        const save = async (service, change) => {
            const outcome = await service.draft(change, 'visualBuilder');
            strict_1.default.ok(outcome.status === 'drafted', 'an ordinary change can no longer be saved: ' +
                JSON.stringify(outcome));
            return outcome;
        };
        try {
            const { service } = first;
            for (const { change, releaseRoot } of changes.slice(0, 4)) {
                const drafted = await save(service, change);
                if (shipped === (0, stored_read_designs_js_1.shippedDigest)())
                    strict_1.default.equal(drafted.releaseRoot, releaseRoot);
                else
                    t.diagnostic('the shipped application changed: no roots');
                await goLive(service, drafted.patchId);
            }
            // Nobody can save the fifth any more: not a person, not the assistant.
            await refused(service, changes[4].change);
            await refused(service, changes[4].change, 'conversationalAi');
            // The fifth, as it was recorded before.
            const five = changes.slice(0, 5).map(({ change }) => change);
            const compiled = (0, recorded_approver_chain_js_1.replayed)(five);
            strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled));
            const release = (0, index_js_2.parseSerializedRelease)(compiled.steps[4].release);
            const live = await service.status();
            const runtimePool = (0, composed_application_runtime_js_1.rolePool)(options.databaseUrl, 'north_star_runtime', 2);
            const patchId = (0, node_crypto_1.randomUUID)();
            try {
                const [parent] = (await pool.query(`SELECT app_package_revision_id AS revision_id
                   FROM platform.tenant_releases WHERE release_id=$1`, [live.activeReleaseId])).rows;
                const stored = await (0, composed_application_runtime_js_1.ensurePersistedRelease)(runtimePool, await (0, composed_application_runtime_js_1.trustedContext)(identity), release, parent.revision_id, 'tenantAuthored');
                const payload = Buffer.from((0, index_js_1.canonicalize)(five[4]));
                const written = await pool.query(`INSERT INTO platform.customization_patches
               SELECT (jsonb_populate_record(p, $2::jsonb)).*
                 FROM platform.customization_patches p WHERE patch_id=$1`, [
                    live.activeChain.at(-1).patchId,
                    {
                        patch_id: patchId,
                        patch_kind: five[4].kind,
                        payload: '\\x' + payload.toString('hex'),
                        payload_digest: (0, node_crypto_1.createHash)('sha256')
                            .update(payload)
                            .digest('hex'),
                        display_label: 'Approver of line changes',
                        parent_revision_id: parent.revision_id,
                        resulting_revision_id: stored.revisionId,
                        resulting_release_id: stored.releaseId,
                    },
                ]);
                strict_1.default.equal(written.rowCount, 1);
            }
            finally {
                await runtimePool.end();
            }
            await goLive(service, patchId);
            // Live with that naming: every other change can be saved, the read
            // for the role too.
            await save(service, changes[6].change);
            const read = await save(service, changes[5].change);
            if (shipped === (0, stored_read_designs_js_1.shippedDigest)())
                strict_1.default.equal(read.releaseRoot, changes[5].releaseRoot);
        }
        finally {
            await first.close();
            await old.close();
        }
        // The platform is upgraded while that naming is live.
        const next = {
            ...options,
            compiledApplication: (0, customization_upgrade_suite_js_1.platformLabelVariant)('New catalog code').envelope,
        };
        const boot = await (0, composition_root_js_1.openComposedApplicationRuntime)(next);
        const second = await (0, composition_root_js_1.openCustomizeService)(next);
        try {
            const upgrade = boot.customizationUpgrade;
            strict_1.default.ok(upgrade?.status === 'drafted', 'the platform upgrade is refused: ' + JSON.stringify(upgrade));
            await goLive(second.service, upgrade.upgradeId);
            const read = await save(second.service, changes[5].change);
            await goLive(second.service, read.patchId);
            strict_1.default.equal((await second.service.status()).activeChain.length, 6);
            await save(second.service, changes[6].change);
            // Now that nothing is wrong, the role may not lose the read again.
            await refused(second.service, changes[3].change);
        }
        finally {
            await second.close();
            await boot.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
