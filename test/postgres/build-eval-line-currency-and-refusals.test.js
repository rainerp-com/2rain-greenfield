"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-407 (estimate 305 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const build_eval_js_1 = require("../agent/build-eval.js");
const build_eval_suite_js_1 = require("../helpers/build-eval-suite.js");
(0, node_test_1.default)('the module-building eval scores scripted drafts end to end on the real in-app path (part 2: line currency, refusals)', { timeout: 1_500_000 }, async (t) => {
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
        // CUSTOMIZE-6 slice 2 (rule 12): a line rate in the work order's
        // currency passes; one in a currency the line stores itself fails.
        const workOrder = (rate, extra = []) => ({
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addRecordType',
                    label: 'Work order',
                    companyOwnership: 'entityOwned',
                    fields: [
                        { label: 'Name', type: 'text' },
                        { label: 'Currency', type: 'currency' },
                    ],
                },
                {
                    kind: 'addLineTable',
                    entity: `${build_eval_suite_js_1.NS}:entity.custom_work_order`,
                    label: 'Lines',
                    fields: [
                        { label: 'Task', type: 'text' },
                        { label: 'Hours', type: 'quantity', scale: 2, unit: 'h' },
                        ...extra,
                        { label: 'Hourly rate', type: 'money', currency: rate },
                        { label: 'Notes', type: 'longText' },
                    ],
                },
            ],
        });
        await t.test('a line rate in the header currency passes; a line-stored currency fails by name', async () => {
            const right = await run('L05', [
                (0, build_eval_suite_js_1.draft)(workOrder({ kind: 'stored', fieldLabel: 'Currency' })),
            ]);
            strict_1.default.deepEqual(right.reasons, []);
            strict_1.default.equal(right.behaviour, true);
            const wrong = await run('L05', [
                (0, build_eval_suite_js_1.draft)(workOrder({ kind: 'stored', fieldLabel: 'Line currency' }, [
                    { label: 'Line currency', type: 'currency' },
                ])),
            ]);
            strict_1.default.equal(wrong.behaviour, false);
            strict_1.default.match(wrong.reasons.join('; '), /has currency stored, expected header/u);
        });
        await t.test('a correct refusal is credited with its capability', async () => {
            const result = await run('U02', [
                (0, build_eval_suite_js_1.draft)({
                    kind: 'unsupported',
                    missingCapability: 'bookable records with availability',
                }),
            ]);
            strict_1.default.equal(result.status, 'unsupported');
            strict_1.default.equal(result.behaviour, true);
            strict_1.default.equal(result.reasonCorrect, true);
            strict_1.default.deepEqual(result.buckets, ['booking']);
        });
        await t.test('a refusal of a module request is a false refusal', async () => {
            const result = await run('M01', [
                (0, build_eval_suite_js_1.draft)({ kind: 'unsupported', missingCapability: 'yes/no fields' }),
            ]);
            strict_1.default.equal(result.behaviour, false);
            strict_1.default.equal(result.e2e, false);
            strict_1.default.match(result.reasons.join('; '), /false refusal/u);
        });
        const summary = (0, build_eval_js_1.summarize)(results);
        // Part 2 of 3: L05 twice, U02 and M01 (M01's scripted refusal).
        strict_1.default.equal(summary.ran, 4);
        strict_1.default.equal(summary.repairedAfterOne, 0);
        strict_1.default.equal(summary.falseRefusals, 1);
        strict_1.default.equal(summary.injected, 0);
    });
});
