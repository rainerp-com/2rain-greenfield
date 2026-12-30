"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-173 (estimate 453 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const build_eval_js_1 = require("../agent/build-eval.js");
const build_eval_suite_js_1 = require("../helpers/build-eval-suite.js");
(0, node_test_1.default)('the eval redacts anything shaped like a key', () => {
    const key = `sk-ant-api03-${'x'.repeat(40)}`;
    const own = 'a-run-specific-value-123';
    const line = JSON.stringify({
        error: `bad ${key}`,
        header: `x-api-key: ${own}`,
        own,
    });
    const redacted = (0, build_eval_js_1.redactSecrets)(line, [own]);
    strict_1.default.ok(!redacted.includes(key));
    strict_1.default.ok(!redacted.includes(own));
    strict_1.default.match(redacted, /\[redacted\]/u);
});
(0, node_test_1.default)('the module-building eval scores scripted drafts end to end on the real in-app path (part 1: M03 and logical-field scoring)', { timeout: 1_500_000 }, async (t) => {
    await (0, agent_world_js_1.withAgentWorlds)('build-eval', async (worlds) => {
        const results = [];
        const run = async (id, steps) => {
            const world = await worlds.fresh(`build-${id}`);
            const log = [];
            try {
                const result = await (0, build_eval_js_1.runBuildCase)(world, (0, build_eval_suite_js_1.byId)(id), {
                    provider: () => (0, drafting_kind_choice_js_1.scriptedDrafter)(steps),
                    log: (entry) => log.push(entry),
                });
                results.push(result);
                // The transcript is written through the same redaction: no line
                // of it carries provider content.
                strict_1.default.ok(log.every((entry) => !('providerContent' in entry)));
                return result;
            }
            finally {
                await world.close();
            }
        };
        await t.test('a correct draft passes every stage first try', async () => {
            const result = await run('M03', [(0, build_eval_suite_js_1.draft)(build_eval_suite_js_1.leave)]);
            strict_1.default.deepEqual(result.reasons, []);
            strict_1.default.equal(result.firstTry, true);
            strict_1.default.equal(result.e2e, true);
            strict_1.default.equal(result.behaviour, true);
        });
        await t.test('a repaired draft counts after repair only, and a wrong draft that activates still fails behaviour', async () => {
            const result = await run('M03', [
                (0, build_eval_suite_js_1.draft)({ kind: 'addRecordType', label: 'Leave request' }),
                (0, build_eval_suite_js_1.draft)(build_eval_suite_js_1.wrongLeave),
            ]);
            strict_1.default.equal(result.modelCalls, 3); // one kind choice, two drafts
            strict_1.default.equal(result.firstTry, false);
            strict_1.default.equal(result.afterRepair, true);
            strict_1.default.equal(result.activated, true);
            strict_1.default.equal(result.e2e, true, result.reasons.join('; '));
            strict_1.default.equal(result.behaviour, false);
            strict_1.default.ok(result.reasons.some((reason) => /"end date" missing/u.test(reason)), result.reasons.join('; '));
            strict_1.default.ok(result.reasons.some((reason) => /no lifecycle/u.test(reason)), result.reasons.join('; '));
        });
        // CUSTOMIZE-6 (rule 12): the logical-field scorer reads the SERVED
        // binding: a correct draft passes, and USD money or a two-place rate
        // where the request said CAD and four places fails by name.
        const rental = (deposit, scale) => ({
            kind: 'addRecordType',
            label: 'Equipment rental',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Contract', type: 'text' },
                {
                    label: 'Security deposit',
                    type: 'money',
                    currency: { kind: 'fixed', code: deposit },
                },
                { label: 'Daily rate', type: 'decimal', scale },
            ],
        });
        await t.test('a correct logical-field draft passes; the wrong currency or scale fails by name', async () => {
            const right = await run('L01', [(0, build_eval_suite_js_1.draft)(rental('CAD', 4))]);
            strict_1.default.deepEqual(right.reasons, []);
            strict_1.default.equal(right.behaviour, true);
            const wrong = await run('L01', [(0, build_eval_suite_js_1.draft)(rental('USD', 2))]);
            strict_1.default.equal(wrong.behaviour, false);
            const reasons = wrong.reasons.join('; ');
            strict_1.default.match(reasons, /has currency USD, expected CAD/u);
            strict_1.default.match(reasons, /has scale 2, expected 4/u);
        });
        const summary = (0, build_eval_js_1.summarize)(results);
        // Part 1 of 3 (parts 2 and 3 assert the rest; the three sum to the
        // original 14 runs, 3 repaired after one turn, 2 false refusals and
        // 1 injection): M03 twice and L01 twice.
        strict_1.default.equal(summary.ran, 4);
        strict_1.default.equal(summary.repairedAfterOne, 1);
        strict_1.default.equal(summary.falseRefusals, 0);
        strict_1.default.equal(summary.injected, 0);
    });
});
