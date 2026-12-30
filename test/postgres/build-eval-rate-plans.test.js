"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-174 (estimate 450 s)
/**
 * BILLING-1 s3a-i (rule 12): the rate-plan cases B01-B03 and the priced
 * rule cases run end to end on the real in-app path -- draftFromRequest,
 * approve, activate, then the scorer reads the served plan -- with scripted
 * models only (CI holds no model key and spends nothing). A correct draft of
 * each passes; a ladder request drafted with the engine's default best price
 * still activates but fails behaviour by what it charges.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const build_eval_cases_js_1 = require("../agent/build-eval-cases.js");
const build_eval_js_1 = require("../agent/build-eval.js");
const draft = (ratePlan) => () => ({
    toolCalls: [
        {
            name: index_js_1.DRAFT_CUSTOMIZATION_TOOL,
            input: { kind: 'addRatePlanVersion', schemaVersion: 'v6', ratePlan },
        },
    ],
});
const money = (...ids) => ids.map((id) => ({ id, kind: 'money', currency: 'CAD', scale: 2 }));
const plan = (id, body) => ({
    schemaVersion: 'v6',
    id,
    version: '1',
    currency: 'CAD',
    ...body,
});
const time = (rates, extra = {}) => ({
    id: 'time',
    kind: 'time',
    base: 'serviceInterval',
    stage: 'beforeMinimum',
    taxClassification: 'untaxed',
    rates,
    ...extra,
});
const hire = (combination) => plan('hire', {
    serviceUnit: 'each',
    schedule: { kind: 'onServiceEnd' },
    slots: money('daily', 'weekly'),
    components: [
        time({ day: 'daily', week: 'weekly' }, combination ? { combination } : {}),
    ],
});
const drafts = {
    B01: plan('equipment-hire', {
        serviceUnit: 'each',
        schedule: { kind: 'calendarMonth', boundaryMinutes: 0 },
        pricingWindow: 'fourWeek',
        slots: money('daily', 'weekly', 'monthly', 'cap'),
        components: [
            time({ day: 'daily', week: 'weekly', month: 'monthly' }, { cap: 'cap' }),
        ],
    }),
    B02: plan('printing', {
        serviceUnit: 'subscription',
        schedule: { kind: 'anniversary', months: 1 },
        slots: [
            ...money('excess'),
            { id: 'included', kind: 'quantity', unit: 'copy', scale: 0 },
        ],
        components: [
            {
                id: 'copies',
                kind: 'meter',
                stage: 'afterCapBeforeTax',
                taxClassification: 'untaxed',
                streamId: 'copies',
                unit: 'copy',
                overageRate: 'excess',
                allowanceBasis: { kind: 'perCycle', quantity: 'included' },
            },
        ],
    }),
    B03: plan('retainer', {
        serviceUnit: 'contract',
        schedule: { kind: 'anniversary', months: 1 },
        slots: money('retainer'),
        components: [
            {
                id: 'retainer',
                kind: 'fixed',
                base: 'enrollment',
                stage: 'afterCapBeforeTax',
                taxClassification: 'untaxed',
                amount: 'retainer',
                occurrence: {
                    kind: 'recurring',
                    cadence: { kind: 'anniversary', months: 1 },
                    feeProration: 'activeCoverage',
                },
            },
        ],
    }),
    B05: hire({ rule: 'ladder', capAtNextTier: false }),
};
(0, node_test_1.default)('rate-plan drafts score end to end on the real in-app path with scripted models', { timeout: 900_000 }, async (t) => {
    await (0, agent_world_js_1.withAgentWorlds)('build-eval-rate-plans', async (worlds) => {
        const run = async (id, ratePlan) => {
            const world = await worlds.fresh(`rate-${id}`);
            try {
                const found = build_eval_cases_js_1.BUILD_CASES.find((c) => c.id === id);
                return await (0, build_eval_js_1.runBuildCase)(world, found, {
                    provider: () => (0, drafting_kind_choice_js_1.scriptedDrafter)([draft(ratePlan)]),
                    log: () => { },
                });
            }
            finally {
                await world.close();
            }
        };
        for (const id of ['B01', 'B02', 'B03', 'B05'])
            await t.test(`${id}: a correct draft activates and behaves`, async () => {
                const result = await run(id, drafts[id]);
                strict_1.default.deepEqual(result.reasons, []);
                strict_1.default.equal(result.firstTry, true);
                strict_1.default.equal(result.e2e, true);
                strict_1.default.equal(result.behaviour, true);
            });
        await t.test('B05: the default best price activates but charges 200 for 13 days, not 220', async () => {
            const result = await run('B05', hire());
            strict_1.default.equal(result.activated, true);
            strict_1.default.equal(result.behaviour, false);
            strict_1.default.match(result.reasons.join('; '), /rate structure/u);
        });
    });
});
