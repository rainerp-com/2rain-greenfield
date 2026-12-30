"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.designs = void 0;
exports.refused = refused;
exports.company = company;
/**
 * BOOKING-EDGES-1, review round 9 (the GENERAL RULE): a company with a change
 * that would be refused today goes on changing its application. The changes of
 * three companies go through the Customize service, each with the root batch
 * 259 gave it (`test/helpers/older-designs.ts`). One change of each can no
 * longer be saved, so it is recorded here as a draft of that time: the rows
 * the service writes, with the release compiled in process by the replay of a
 * platform upgrade, which asks neither question.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const customization_upgrade_suite_js_1 = require("./customization-upgrade-suite.js");
const older_designs_js_1 = require("./older-designs.js");
const postgres_js_1 = require("./postgres.js");
exports.designs = (0, older_designs_js_1.olderDesigns)();
const LOCKED = 'the company is locked out of Customize';
/** What the service answers, or that it can no longer be used at all. */
const open = (run) => run.catch((error) => strict_1.default.fail(`${LOCKED}: ${String(error)}`));
async function save(service, change) {
    const outcome = await open(service.draft(change, 'visualBuilder'));
    strict_1.default.ok(outcome.status === 'drafted', `${LOCKED}: ${JSON.stringify(outcome)}`);
    return outcome;
}
/** Read by the approver, approved and live. */
async function goLive(service, patchId) {
    await open(service.reviewChange(patchId));
    await open(service.approve(patchId));
    strict_1.default.equal((await open(service.activate(patchId))).status, 'activated');
}
async function refused(service, change, said) {
    for (const channel of ['visualBuilder', 'conversationalAi']) {
        const outcome = await open(service.draft(change, channel));
        strict_1.default.equal(outcome.status, 'refused', `a new change brings the problem: ${JSON.stringify(outcome)}`);
        strict_1.default.match(outcome.message, said);
    }
}
/** The body of one company's test. */
function company(name, said, 
/** Once the platform is upgraded. */
afterwards) {
    return async (t) => {
        const { changes, offending } = exports.designs[name];
        const sameRoot = (index, root) => exports.designs.shipped === (0, older_designs_js_1.shippedNow)()
            ? strict_1.default.equal(root, changes[index].releaseRoot, 'another release')
            : t.diagnostic('the shipped application changed: no roots');
        await (0, postgres_js_1.withEphemeralPostgres)('booking-edges-recorded', async ({ connection, pool }) => {
            const options = {
                databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
                tenantSlug: 'booking-edges-recorded',
            };
            const old = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
            const first = await (0, composition_root_js_1.openCustomizeService)(options);
            const { service } = first;
            const publish = async (from, to) => {
                for (let index = from; index < to; index += 1) {
                    const drafted = await save(service, changes[index].change);
                    sameRoot(index, drafted.releaseRoot);
                    await goLive(service, drafted.patchId);
                }
            };
            try {
                await publish(0, offending);
                // Nobody can save it any more: not a person, not the assistant.
                await refused(service, changes[offending].change, said);
                // As it was recorded before.
                const chain = changes
                    .slice(0, offending + 1)
                    .map(({ change }) => change);
                const before = (0, older_designs_js_1.compiled)(chain.slice(0, -1));
                strict_1.default.ok(before.status === 'compiled');
                const replay = (0, older_designs_js_1.compiled)(chain, {
                    tip: before.steps.at(-1).release,
                    upgradeBaseRoot: before.steps.at(-1).release.releaseRoot,
                });
                strict_1.default.ok(replay.status === 'compiled', JSON.stringify(replay));
                const release = (0, index_js_2.parseSerializedRelease)(replay.steps[0].release);
                sameRoot(offending, release.compiled.releaseRoot);
                const live = await service.status();
                const patchId = (0, node_crypto_1.randomUUID)();
                const runtimePool = (0, composed_application_runtime_js_1.rolePool)(options.databaseUrl, 'north_star_runtime', 2);
                try {
                    const [parent] = (await pool.query(`SELECT app_package_revision_id AS revision_id
                   FROM platform.tenant_releases WHERE release_id=$1`, [live.activeReleaseId])).rows;
                    const stored = await (0, composed_application_runtime_js_1.ensurePersistedRelease)(runtimePool, await (0, composed_application_runtime_js_1.trustedContext)(old.identity), release, parent.revision_id, 'tenantAuthored');
                    const payload = Buffer.from((0, index_js_1.canonicalize)(chain.at(-1)));
                    const written = await pool.query(`INSERT INTO platform.customization_patches
               SELECT (jsonb_populate_record(p, $2::jsonb)).*
                 FROM platform.customization_patches p WHERE patch_id=$1`, [
                        live.activeChain.at(-1).patchId,
                        {
                            patch_id: patchId,
                            patch_kind: chain.at(-1).kind,
                            payload: '\\x' + payload.toString('hex'),
                            payload_digest: (0, node_crypto_1.createHash)('sha256')
                                .update(payload)
                                .digest('hex'),
                            display_label: 'A change of that time',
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
                // Everything after it: what puts it right, and an unrelated change.
                await publish(offending + 1, changes.length);
            }
            finally {
                await first.close();
                await old.close();
            }
            const next = {
                ...options,
                compiledApplication: (0, customization_upgrade_suite_js_1.platformLabelVariant)('New catalog code').envelope,
            };
            const boot = await (0, composition_root_js_1.openComposedApplicationRuntime)(next);
            const second = await (0, composition_root_js_1.openCustomizeService)(next);
            try {
                const upgrade = boot.customizationUpgrade;
                strict_1.default.ok(upgrade?.status === 'drafted', `the platform upgrade is refused: ${JSON.stringify(upgrade)}`);
                await open(second.service.approve(upgrade.upgradeId));
                strict_1.default.equal((await open(second.service.activate(upgrade.upgradeId))).status, 'activated');
                strict_1.default.equal((await second.service.status()).activeChain.length, changes.length);
                await save(second.service, older_designs_js_1.note);
                await afterwards?.(second.service);
            }
            finally {
                await second.close();
                await boot.close();
            }
        }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
    };
}
