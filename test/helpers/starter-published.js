"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.draftedRounds = draftedRounds;
exports.publishRounds = publishRounds;
/**
 * STARTER-2: the first rounds of the starter, live on a company nothing is
 * entered in, published as an owner's own changes through Customize's service
 * (draft, approval, activation). A journey that clicks only a later round
 * begins here: all five rounds in one go take longer than a test file may.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/domain/src/starters/index.js");
const starter_rounds_js_1 = require("./starter-rounds.js");
/** Every round as the page hands it over: drafted, not yet recorded. */
function draftedRounds(starter) {
    const shop = (0, starter_rounds_js_1.company)(starter);
    const rounds = [];
    for (let open = shop.ticked(); open.length; open = shop.ticked()) {
        const set = shop.draft(open.map((step) => ({ step: step.id, ...step.names })));
        strict_1.default.ok('change' in set, JSON.stringify(set));
        shop.put(set.change);
        rounds.push({
            change: set.change,
            steps: open.map((step) => step.id),
        });
    }
    return rounds;
}
/** Each group of rounds (counted from 0) as one change. */
async function publishRounds(world, groups, starter = index_js_1.DISTRIBUTION_STARTER) {
    const rounds = draftedRounds(starter);
    const opened = await (0, composition_root_js_1.openCustomizeService)(world.server);
    try {
        for (const group of groups) {
            const patches = group.flatMap((round) => {
                const { change } = rounds[round];
                return change.kind === 'changeSet' ? [...change.patches] : [change];
            });
            const drafted = await opened.service.draft({ kind: 'changeSet', patches }, 'visualBuilder');
            strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const live = await opened.service.activate(drafted.patchId);
            strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
        }
    }
    finally {
        await opened.close();
    }
    return groups.flat().flatMap((round) => rounds[round].steps);
}
