"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.combinedBatches = combinedBatches;
exports.combinedSets = combinedSets;
exports.withCombinedBusiness = withCombinedBusiness;
exports.entitiesAddedBy = entitiesAddedBy;
exports.activeOperations = activeOperations;
exports.publishShard = publishShard;
/**
 * COMBINED-BUSINESS-1 on PostgreSQL: one shard of the combined business.
 *
 * A shard starts from the shipped release (`from` 0) or from the batches an
 * earlier shard already published, installed as this deployment's own
 * application (`installableRelease`), and then publishes ITS batches through
 * the Customize service a person uses: draft (`visualBuilder`, the isolated
 * compile), approve, activate. Every batch is published through that path in
 * exactly one publishing shard (test/postgres/combined-business-publish-*).
 * The whole chain does not fit one shard: activating the 86-record-type
 * release takes about a minute a batch (local: 931 s for all fifteen), and
 * 90 to 160 s a batch on a typical CI runner, so a publishing shard takes one
 * or two batches and the operating shards install the whole chain and
 * publish nothing (fix-243: `from` and `to` both the chain's length).
 *
 * fix-245: shard 131 ran 372.5 s and then timed out at its 470 s test limit
 * on a slower runner, publishing one change; every shard spends 100-285 s
 * on setup before it publishes. Composing the chain is the part of that this
 * helper owns: it now continues each step's check from the previous one (the
 * COMPILE-PERF-2 chain applier) instead of replaying the whole chain per step.
 * Each shard logs its setup phases (`<label> setup`) and each published batch
 * (`<label> batch`), so a slow shard shows where its time went.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("./combined-business.js");
const postgres_js_1 = require("./postgres.js");
let memo;
/** The combined chain packed into publishable changes (15 today). */
function combinedBatches() {
    if (!memo) {
        const began = performance.now();
        const batches = (0, combined_business_js_1.publishBatches)((0, combined_business_js_1.composeBusinesses)((0, index_js_1.createChainApplier)()).chain);
        memo = { batches, ms: Math.round(performance.now() - began) };
    }
    return memo.batches;
}
let setsMemo;
/**
 * PUBLISH-SET-1: the same chain packed under the shared member cap (100):
 * three reviewed sets instead of fifteen changes.
 */
function combinedSets() {
    setsMemo ??= (0, combined_business_js_1.publishSets)((0, combined_business_js_1.composeBusinesses)((0, index_js_1.createChainApplier)()).chain);
    return setsMemo;
}
const packed = (packing) => packing === 'sets' ? combinedSets() : combinedBatches();
/**
 * Install batches [0, from), publish batches [from, to) through review and
 * activation, run. `from === to` publishes nothing (the operating shards).
 */
async function withCombinedBusiness(label, range, run, packing = 'fifteen', 
/** Changes another file publishes on this company; installed after `from`. */
installed = []) {
    const began = performance.now();
    const batches = packed(packing);
    strict_1.default.ok(range.to <= batches.length && range.from <= range.to);
    const setup = {
        compose: memo?.ms ?? Math.round(performance.now() - began),
    };
    let mark = performance.now();
    const lap = (phase) => {
        const now = performance.now();
        setup[phase] = Math.round(now - mark);
        mark = now;
    };
    const start = range.from === 0
        ? undefined
        : (0, combined_business_js_1.installableRelease)([...batches.slice(0, range.from), ...installed]);
    lap('release');
    await (0, postgres_js_1.withEphemeralPostgres)(label, async (database) => {
        lap('database');
        const { connection } = database;
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl,
            tenantSlug: label,
            port: 0,
            seedProfile: 'distributor',
            ...(start ? { compiledApplication: start } : {}),
        });
        lap('app');
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl,
            tenantSlug: label,
            ...(start ? { compiledApplication: start } : {}),
        });
        lap('customize');
        console.log(`${label} setup`, JSON.stringify(setup));
        try {
            const published = [];
            const drafts = [];
            for (let batch = range.from; batch < range.to; batch++) {
                const began = performance.now();
                const drafted = await opened.service.draft(batches[batch], 'visualBuilder');
                strict_1.default.equal(drafted.status, 'drafted', `batch ${String(batch)}: ${JSON.stringify(drafted).slice(0, 800)}`);
                const draftedAt = performance.now();
                drafts.push(drafted);
                const patchId = drafted.patchId;
                await opened.service.approve(patchId);
                const activated = await opened.service.activate(patchId);
                strict_1.default.equal(activated.status, 'activated', `batch ${String(batch)}: ${JSON.stringify(activated).slice(0, 800)}`);
                const now = performance.now();
                const entry = {
                    batch,
                    ms: Math.round(now - began),
                    draftMs: Math.round(draftedAt - began),
                    activateMs: Math.round(now - draftedAt),
                };
                console.log(`${label} batch`, JSON.stringify(entry));
                published.push(entry);
            }
            await run({
                app,
                world: (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database), databaseUrl, label),
                database,
                databaseUrl,
                published,
                drafts,
                customize: opened.service,
            });
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
/** Entity ids the batches [from, to) add to the application. */
function entitiesAddedBy(from, to, packing = 'fifteen') {
    const ids = (n) => {
        const applied = (0, index_js_1.applyCustomizationPatches)(combined_business_js_1.base, packed(packing).slice(0, n));
        strict_1.default.equal(applied.status, 'applied');
        return new Set(applied.authored
            .entities.map((e) => e.entityId));
    };
    const before = ids(from);
    return [...ids(to)].filter((id) => !before.has(id)).sort();
}
/** The active release's operation ids, as the manager's request sees them. */
function activeOperations(w) {
    return w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => new Set((0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).map((o) => o.operationId)));
}
/** One publishing shard: batches [from, to), then every added record type is live. */
async function publishShard(label, from, to, packing = 'fifteen', check) {
    const added = entitiesAddedBy(from, to, packing);
    strict_1.default.ok(added.length > 0);
    await withCombinedBusiness(label, { from, to }, async (w) => {
        strict_1.default.deepEqual(w.published.map((p) => p.batch), Array.from({ length: to - from }, (_, i) => from + i));
        const live = await activeOperations(w);
        const missing = added.filter((entity) => !live.has(entity.replace(':entity.', ':operation.') + '_create'));
        strict_1.default.deepEqual(missing, [], 'record types without a live create');
        console.log(`${label} published`, JSON.stringify(w.published));
        await check?.(w);
    }, packing);
}
