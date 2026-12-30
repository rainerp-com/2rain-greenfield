"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-118 (estimate 519 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_rule_eval_js_1 = require("../agent/booking-rule-eval.js");
const build_eval_js_1 = require("../agent/build-eval.js");
const booking_rule_fixture_js_1 = require("../helpers/booking-rule-fixture.js");
const build_eval_suite_js_1 = require("../helpers/build-eval-suite.js");
(0, node_test_1.default)('activated resource rules govern holds and work-aware availability', async (t) => {
    await (0, agent_world_js_1.withAgentWorlds)('custom-booking-rules', async (worlds) => {
        for (const [id, input] of Object.entries(booking_rule_fixture_js_1.bookingRuleDrafts))
            await t.test(id, async () => {
                const c = (0, build_eval_suite_js_1.byId)(id), world = await (0, booking_rule_eval_js_1.freshBuildWorld)(worlds, c, id);
                try {
                    const result = await (0, build_eval_js_1.runBuildCase)(world, c, {
                        log: () => { },
                        provider: () => (0, drafting_kind_choice_js_1.scriptedDrafter)([(0, build_eval_suite_js_1.draft)(input)]),
                    });
                    strict_1.default.ok(result.e2e && result.behaviour, JSON.stringify(result));
                }
                finally {
                    await world.close();
                }
            });
    });
});
