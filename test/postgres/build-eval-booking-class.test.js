"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-180 (estimate 441 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const build_eval_js_1 = require("../agent/build-eval.js");
const build_eval_suite_js_1 = require("../helpers/build-eval-suite.js");
const drafts = {
    BC01: {
        resource: { entityId: `${build_eval_suite_js_1.NS}:entity.custom_room_type` },
        member: { entityId: `${build_eval_suite_js_1.NS}:entity.custom_room` },
        owner: { entityId: `${build_eval_suite_js_1.NS}:entity.custom_stay` },
    },
    BC02: {
        resource: { entityId: `${build_eval_suite_js_1.NS}:entity.custom_technician_team` },
        member: { entityId: `${build_eval_suite_js_1.NS}:entity.custom_technician` },
    },
};
(0, node_test_1.default)('drafted classes enroll members and reserve places through the released commands', async (t) => {
    await (0, agent_world_js_1.withAgentWorlds)('class-customize', async (worlds) => {
        for (const [id, endpoints] of Object.entries(drafts)) {
            await t.test(id, async () => {
                const world = await worlds.fresh(id);
                try {
                    const result = await (0, build_eval_js_1.runBuildCase)(world, (0, build_eval_suite_js_1.byId)(id), {
                        log: () => { },
                        provider: () => (0, drafting_kind_choice_js_1.scriptedDrafter)([
                            (0, build_eval_suite_js_1.draft)({
                                kind: 'declareBookingClass',
                                bookingClass: { action: 'declare', ...endpoints },
                            }),
                        ]),
                    });
                    strict_1.default.ok(result.e2e && result.behaviour, JSON.stringify(result));
                }
                finally {
                    await world.close();
                }
            });
        }
    });
});
