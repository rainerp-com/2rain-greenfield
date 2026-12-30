"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FIFTEEN_STEP_SET_CAP = exports.ADAPTED = exports.BUSINESSES = exports.tip = exports.base = exports.acknowledgement = void 0;
exports.keptAlone = keptAlone;
exports.composeBusinesses = composeBusinesses;
exports.compileChain = compileChain;
exports.publishBatches = publishBatches;
exports.publishSets = publishSets;
exports.installableRelease = installableRelease;
/**
 * COMBINED-BUSINESS-1: the rental, repair and distribution discovery
 * configurations composed into ONE application, change by change, over the
 * shipped first-party release. Every step goes through the same parser and
 * apply path as the discovery tests (publish-time link check on). A step is
 * kept exactly when its own discovery test keeps it (accepted, not a probe,
 * and compiling when that test compiles it). Where two businesses build the
 * same thing, the owner of the combined business does what the screen offers
 * (`ADAPTED`), and the test records it; nothing is renamed or skipped silently.
 */
const node_path_1 = require("node:path");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const dist_discovery_steps_js_1 = require("./dist-discovery-steps.js");
const handyman_discovery_steps_js_1 = require("./handyman-discovery-steps.js");
const rental_discovery_steps_js_1 = require("./rental-discovery-steps.js");
Object.defineProperty(exports, "acknowledgement", { enumerable: true, get: function () { return rental_discovery_steps_js_1.acknowledgement; } });
Object.defineProperty(exports, "base", { enumerable: true, get: function () { return rental_discovery_steps_js_1.base; } });
Object.defineProperty(exports, "tip", { enumerable: true, get: function () { return rental_discovery_steps_js_1.tip; } });
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
exports.BUSINESSES = [
    ['rental', rental_discovery_steps_js_1.STEPS],
    ['repair', handyman_discovery_steps_js_1.STEPS],
    ['distribution', dist_discovery_steps_js_1.STEPS],
];
/** Whether the step's own discovery test keeps it in its chain. */
function keptAlone(step) {
    return (step.build !== undefined &&
        step.expect === 'accepted' &&
        step.keep !== false &&
        (step.compile === undefined || step.compile === 'compiled'));
}
const key = (business, id) => `${business}:${id.split(' ')[0]}`;
const NS = 'northstar.app';
/**
 * What the combined owner does instead of a step another business already
 * built: `null` = nothing (already there), a change = that change through
 * the same parser and apply path. Asserted by the composing test.
 */
exports.ADAPTED = {
    // SHARED-RECORD-TYPE-1 (G01 closed): the rental business already built an
    // Invoice (S19) that is a receivable posting to revenue (S20, S21). The
    // repair business's own Invoice set (H35) and its receivable rules (H36)
    // arrive as one incoming set with the owner's "use the existing Invoice"
    // choice; the block maps every same part and adds only the Job link its
    // "Raise invoice" button needs (H37b). Nothing is added by hand.
    'repair:H35': {
        kind: 'changeSet',
        patches: ['H35 ', 'H36 '].flatMap((id) => handyman_discovery_steps_js_1.STEPS.find((s) => s.id.startsWith(id)).build(rental_discovery_steps_js_1.base, []).patches),
        reuse: [
            {
                incoming: 'Invoice',
                use: { kind: 'existing', entity: `${NS}:entity.custom_invoice` },
            },
        ],
    },
    // Its receivable rules arrive in the H35 set above (listed there as same).
    'repair:H36': null,
};
/** A change set of one member is sent as that member (the screen's `timeEntriesChange`). */
function single(input) {
    const set = input;
    return set.kind === 'changeSet' && set.patches?.length === 1
        ? set.patches[0]
        : input;
}
/**
 * Replay the three kept chains, in order, into one application.
 *
 * Each step is checked as the chain so far plus that step. Without an
 * `applier` every check replays the whole chain from the base (the composing
 * unit test does this). With one (`createChainApplier`, COMPILE-PERF-2), a
 * check continues from the package the previous accepted check built, and
 * replays from the base whenever the applier cannot prove the prefix is the
 * same; the result is the package a replay builds. The PostgreSQL shards pass
 * one: with randomUUID made deterministic, both ways gave the same chain,
 * authored package, kept and refused lists and fifteen changes, in 19 s
 * instead of 50 s on the laptop.
 */
function composeBusinesses(applier) {
    let authored = rental_discovery_steps_js_1.base;
    const chain = [];
    const kept = [];
    const refused = {};
    const reused = {};
    for (const [business, steps] of exports.BUSINESSES)
        for (const step of steps) {
            if (!keptAlone(step))
                continue;
            const k = key(business, step.id);
            let input;
            if (k in exports.ADAPTED) {
                if (exports.ADAPTED[k] === null)
                    continue;
                input = exports.ADAPTED[k];
            }
            else
                try {
                    input = single(step.build(authored, chain));
                }
                catch (error) {
                    refused[k] = `drafter: ${error.message}`;
                    continue;
                }
            const parsed = (0, index_js_3.parseCustomizationPatch)(input);
            if (parsed.status !== 'parsed') {
                refused[k] =
                    parsed.status === 'invalid'
                        ? parsed.issues.join(' | ')
                        : parsed.message;
                continue;
            }
            // SHARED-RECORD-TYPE-1: an incoming set carrying the owner's reuse
            // choice is resolved before drafting, as the Customize service does.
            let patch = parsed.patch;
            if (patch.kind === 'changeSet' && patch.reuse) {
                const resolved = (0, index_js_3.resolveRecordTypeReuse)({
                    namespace: NS,
                    chain,
                    change: patch,
                });
                if (resolved.status !== 'resolved') {
                    refused[k] = `${resolved.code}: ${resolved.message}`;
                    continue;
                }
                const again = (0, index_js_3.parseCustomizationPatch)(resolved.change);
                if (again.status !== 'parsed') {
                    refused[k] = `resolved: ${JSON.stringify(again)}`;
                    continue;
                }
                reused[k] = resolved.report;
                patch = again.patch;
            }
            const applied = (0, index_js_3.applyCustomizationPatches)(rental_discovery_steps_js_1.base, [...chain, patch], undefined, true, undefined, applier);
            if (applied.status !== 'applied') {
                refused[k] =
                    applied.status === 'refused'
                        ? `${applied.code}: ${applied.message}`
                        : applied.message;
                continue;
            }
            authored = applied.authored;
            chain.push(patch);
            kept.push(k);
        }
    return { authored, chain, kept, refused, reused };
}
const IN_PROCESS = {
    kind: 'processIsolatedCompile',
    heapLimitBytes: 2 * 1024 * 1024 * 1024,
    wallClockLimitMilliseconds: 120_000,
};
/** The real compiler, in process, over a prefix of the chain. */
function compileChain(chain) {
    return (0, index_js_3.compileCustomizationCandidate)({
        acknowledgement: rental_discovery_steps_js_1.acknowledgement,
        base: rental_discovery_steps_js_1.base,
        chain,
        parent: rental_discovery_steps_js_1.tip,
        sandbox: IN_PROCESS,
    });
}
/**
 * The member cap the fifteen-step publishing chain was packed under (before
 * PUBLISH-SET-1). Kept so those shards publish the same fifteen changes until
 * the orchestrator retires them.
 */
exports.FIFTEEN_STEP_SET_CAP = 16;
/**
 * Members of the chain packed, in order, into changes of at most `cap`
 * members (a change's own members stay together).
 */
function publishBatches(chain, cap = exports.FIFTEEN_STEP_SET_CAP) {
    const packs = [];
    for (const change of chain) {
        const members = change.kind === 'changeSet' ? [...change.patches] : [change];
        const last = packs.at(-1);
        if (last && last.length + members.length <= cap)
            last.push(...members);
        else
            packs.push(members);
    }
    return packs.map((members) => index_js_3.CustomizationPatchSchema.parse(members.length === 1
        ? members[0]
        : { kind: 'changeSet', patches: members }));
}
/** PUBLISH-SET-1: the chain in as few sets as the shared member cap allows. */
function publishSets(chain) {
    return publishBatches(chain, index_js_3.MAX_CUSTOMIZATION_CHANGE_PATCHES);
}
/**
 * The installable release of the shipped application plus `chain`, compiled
 * as the deployment's own application: a shard's STARTING POINT for the
 * batches an earlier shard already published through review and activation
 * (the same compiler; the install path runs release verification).
 */
function installableRelease(chain, 
/** TOTALS-KEPT-1: design data no change kind writes yet. */
place) {
    const applied = (0, index_js_3.applyCustomizationPatches)(rental_discovery_steps_js_1.base, chain);
    if (applied.status !== 'applied')
        throw new Error(JSON.stringify(applied));
    const authored = applied.authored;
    place?.(authored);
    const { bootstrap } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
    const normalized = (0, index_js_1.normalizeApplicationPackage)({
        ...authored,
        package: {
            ...authored.package,
            provenance: 'firstParty',
        },
    });
    const normalizedDefinitionBytes = new TextEncoder().encode((0, index_js_1.canonicalize)(normalized));
    const ack = (0, unbound_permission_acknowledgement_js_1.narrowAcknowledgementToDeclared)((0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), normalized.package.packageId), new Set(normalized.permissions.map((p) => p.permissionId)));
    const compiled = (0, index_js_2.compileApplicationRelease)({
        kind: 'compilerInput',
        dependencies: [],
        expectedActiveRelease: (0, index_js_2.expectedActiveReleaseFrom)(bootstrap.compiled),
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes,
        profile: {
            ...index_js_2.MODULE_COMPILER_PROFILE,
            languageVersion: normalized.languageVersion,
            normalizationProfileVersion: normalized.normalizationProfileVersion,
        },
    }, {
        ...ack,
        evaluatorBindings: [
            ...(ack.evaluatorBindings ?? []),
            ...applied.permissionBindings,
        ],
    });
    if (compiled.status !== 'compiled')
        throw new Error(JSON.stringify(compiled.diagnostics).slice(0, 2000));
    return {
        schemaVersion: 'northstar.web:compiled-application-release/v1',
        application: (0, index_js_3.serializeRelease)({ compiled, normalizedDefinitionBytes }),
        bootstrap: (0, index_js_3.serializeRelease)(bootstrap),
    };
}
