"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.shippedDesign = exports.NS = void 0;
exports.company = company;
exports.takeAll = takeAll;
/**
 * STARTER-2: a starter's steps taken in rounds on one application, offline:
 * every round is one change of all that is open together, drafted, recorded
 * and applied as the Customize page's service does.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
exports.NS = 'northstar.app';
const shippedDesign = () => JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
exports.shippedDesign = shippedDesign;
const entitiesOf = (design) => design.entities;
function company(starter, design = (0, exports.shippedDesign)()) {
    let at = design;
    const changes = [];
    const progress = () => (0, index_js_2.starterProgress)(exports.NS, starter, new Map(entitiesOf(at)
        .filter((one) => one.lifecycle !== 'retired')
        .map((one) => [one.entityId, one.label])), [...changes].reverse(), at);
    const draft = (requests) => (0, index_js_2.draftStarterSteps)(exports.NS, starter, at, progress(), new Set(entitiesOf(at).map((one) => one.entityId)), requests);
    /** Drafted, recorded and put on the design, as an approval would. */
    const put = (change) => {
        const parsed = (0, index_js_2.parseCustomizationPatch)(change);
        strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
        const applied = (0, index_js_2.applyCustomizationPatches)(at, [parsed.patch], undefined, true);
        strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
        const recorded = (0, index_js_2.pinCompiledPostings)((0, index_js_2.preparePatchForRecording)(parsed.patch), (0, index_js_1.normalizeApplicationPackage)(applied.authored));
        strict_1.default.ok(recorded, 'the change cannot be recorded');
        at = applied.authored;
        changes.push({
            patchId: String(changes.length + 1),
            change: recorded,
            live: true,
        });
    };
    const state = (id) => progress().steps.find((step) => step.id === id).state;
    return {
        changes,
        draft,
        progress,
        put,
        state,
        design: () => at,
        /** Without the other ways of working that are only offered (BILL-FIRST-1). */
        states: () => Object.fromEntries(progress()
            .steps.filter((step) => !step.choice || step.state === 'live')
            .map((step) => [step.id, step.state])),
        /** What is ticked when the page opens: all that is open together. */
        ticked(leaveOut = []) {
            const open = progress().steps.filter((step) => step.state === 'open' && !step.choice && !leaveOut.includes(step.id));
            const together = open.filter((step) => !step.alone);
            return together.length ? together : open.slice(0, 1);
        },
    };
}
/** Every round until nothing more is open; the steps each one carried. */
function takeAll(shop, leaveOut = [], after) {
    const rounds = [];
    for (let steps = shop.ticked(leaveOut); steps.length;) {
        const set = shop.draft(steps.map((step) => ({ step: step.id, ...step.names })));
        strict_1.default.ok(!('refusal' in set), JSON.stringify(set));
        shop.put(set.change);
        rounds.push(steps.map((step) => step.id));
        after?.(rounds.at(-1));
        steps = shop.ticked(leaveOut);
        strict_1.default.ok(rounds.length < 12, JSON.stringify(shop.states()));
    }
    return rounds;
}
