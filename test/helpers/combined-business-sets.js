"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkPublishedSet = checkPublishedSet;
/**
 * PUBLISH-SET-1: what each published set of the combined business must show
 * in its draft, and, after the last set, that the whole chain is live.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const combined_business_world_js_1 = require("./combined-business-world.js");
async function checkPublishedSet(w, index) {
    const change = (0, combined_business_world_js_1.combinedSets)()[index];
    const members = change.kind === 'changeSet' ? change.patches : [change];
    const draft = w.drafts.at(-1);
    const preview = draft.changeSet;
    strict_1.default.ok(preview, 'a published set has no member sections');
    strict_1.default.equal(preview.memberCount, members.length);
    strict_1.default.deepEqual(preview.members.map((m) => m.title), members.map((m) => (0, index_js_1.changeMemberTitle)(m)));
    for (const [i, member] of members.entries())
        for (const effect of (0, index_js_1.changeMemberKindEffects)(member))
            strict_1.default.ok(preview.effects.some((e) => e.memberIndex === i && e.effect === effect), `${effect} effect missing for change ${String(i + 1)}`);
    console.log(`combined-set-${String(index + 1)} preview`, JSON.stringify({
        members: preview.memberCount,
        effects: preview.effects.length,
        chars: preview.text.length,
    }));
    if (index !== (0, combined_business_world_js_1.combinedSets)().length - 1)
        return;
    const live = await (0, combined_business_world_js_1.activeOperations)(w);
    const missing = (0, combined_business_world_js_1.entitiesAddedBy)(0, (0, combined_business_world_js_1.combinedSets)().length, 'sets').filter((entity) => !live.has(entity.replace(':entity.', ':operation.') + '_create'));
    strict_1.default.deepEqual(missing, [], 'record types of the chain without a live create');
}
