"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.storedBytes = exports.recordedChanges = void 0;
exports.appliedToStored = appliedToStored;
exports.assertSameBothWays = assertSameBothWays;
exports.takenBy = takenBy;
/**
 * WRITTEN-AT-APPLY-1: a change applied to the stored design of the changes
 * before it, beside the same change applied to all of them made again.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const recordedChanges = (chain) => chain.map((change) => index_js_2.CustomizationPatchSchema.parse(change));
exports.recordedChanges = recordedChanges;
const storedBytes = (definition) => new TextEncoder().encode((0, index_js_1.canonicalizeNormalized)(definition));
exports.storedBytes = storedBytes;
/** Bound and normalized below; the header reads are asked at a save. */
const unasked = () => ({ status: 'bound' });
function applied(result) {
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return {
        definition: (0, index_js_1.normalizeApplicationPackage)(result.authored),
        // The compiler reads them by permission, never by place.
        bindings: result.permissionBindings
            .map((binding) => (0, index_js_1.canonicalize)(binding))
            .sort(),
    };
}
/** The last of `chain`, applied to the stored design of the ones before it. */
function appliedToStored(parent, chain) {
    return (0, index_js_2.applyCustomizationPatches)((0, index_js_2.authoredOfStored)((0, exports.storedBytes)(parent)), chain, undefined, true, unasked, undefined, undefined, true, chain.length - 1);
}
/**
 * Every step of `chain`, both ways: the same design and the same rights. And
 * the whole of it as a platform upgrade makes it, which is another function.
 */
function assertSameBothWays(name, source, chain) {
    const applier = (0, index_js_2.createChainApplier)();
    let parent = (0, index_js_1.normalizeApplicationPackage)(source);
    for (let length = 1; length <= chain.length; length += 1) {
        const changes = chain.slice(0, length);
        const replayed = applied((0, index_js_2.applyCustomizationPatches)(source, changes, undefined, true, unasked, applier, undefined, true));
        const stored = applied(appliedToStored(parent, changes));
        const step = `${name}, change ${String(length)} (${changes.at(-1).kind})`;
        strict_1.default.ok((0, index_js_1.canonicalizeNormalized)(stored.definition) ===
            (0, index_js_1.canonicalizeNormalized)(replayed.definition), `${step}: another design from the stored release than from the chain`);
        strict_1.default.deepEqual(stored.bindings, replayed.bindings, step);
        parent = replayed.definition;
    }
    const upgraded = applied((0, upgrade_replay_js_1.replayCustomizationPatches)(source, chain));
    strict_1.default.ok((0, index_js_1.canonicalizeNormalized)(upgraded.definition) ===
        (0, index_js_1.canonicalizeNormalized)(parent), `${name}: another design from a platform upgrade than from the chain`);
    return chain.length;
}
/**
 * BUILT-IN-OUT-1: of a chain that was recorded when the application still had
 * orders and bills of its own, the changes that the application as it ships
 * takes, each on top of those before it. Whoever asks says how many there are.
 */
function takenBy(source, chain) {
    const applier = (0, index_js_2.createChainApplier)();
    const taken = [];
    for (const change of chain) {
        const { status } = (0, index_js_2.applyCustomizationPatches)(source, [...taken, change], undefined, true, unasked, applier, undefined, true);
        if (status === 'applied')
            taken.push(change);
    }
    return taken;
}
