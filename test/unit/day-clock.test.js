"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * CLOCK-FIX-1: the clock of a person's whole day, as the form, the assistant,
 * the approver and the compiler see it. What of a day is on jobs is worked out by
 * the list “Whole days” (`test/postgres/time-sources.test.ts`).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const clock_stages_js_1 = require("../../packages/canonical-model/src/clock-stages.js");
const time_totals_js_1 = require("../../packages/canonical-model/src/time-totals.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const declare_labour_cost_js_1 = require("../../packages/customization/src/apply/declare-labour-cost.js");
const time_billing_fixture_js_1 = require("../helpers/time-billing-fixture.js");
const time_corrections_fixture_js_1 = require("../helpers/time-corrections-fixture.js");
const NS = 'northstar.app';
const DAY_ID = `${NS}:entity.${time_corrections_fixture_js_1.DAY}`;
const before = (0, time_billing_fixture_js_1.timeBillingAuthored)(undefined, time_corrections_fixture_js_1.DAY_STEPS.slice(0, 1))
    .authored;
const after = (0, time_billing_fixture_js_1.timeBillingAuthored)(undefined, time_corrections_fixture_js_1.DAY_STEPS.slice(0, 2))
    .authored;
const normal = (design) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(design));
const targetsOf = (design) => customization.customizationTargets(normal(design));
const refusal = (design, patch) => {
    const outcome = customization.applyCustomizationPatches(design, [
        customization.CustomizationPatchSchema.parse(patch),
    ]);
    strict_1.default.equal(outcome.status, 'refused');
    return outcome.message;
};
const clocks = (design) => design.operations.filter((one) => one.timeClock?.entityId === DAY_ID);
(0, node_test_1.default)('both clock operations carry the mark, and only then the new reader is asked for', () => {
    strict_1.default.deepEqual(clocks(after).map((one) => [one.label, one.timeClock.day]), [
        ['Start the day', true],
        ['End the day', true],
    ]);
    const floors = (design) => (0, document_posting_engines_js_1.postingOperationReaderFloors)(normal(design));
    strict_1.default.ok(floors(after).includes(clock_stages_js_1.CLOCK_STAGE_OPERATION_READER));
    strict_1.default.ok(!floors(before).includes(clock_stages_js_1.CLOCK_STAGE_OPERATION_READER));
    strict_1.default.ok(!JSON.stringify(before).includes('"day"'));
});
(0, node_test_1.default)('it is offered beside a clock on jobs, on a record type of its own', () => {
    const offers = targetsOf(before).dayClockOffers.map((one) => one.label);
    strict_1.default.ok(offers.includes('Work day'), offers.join());
    strict_1.default.ok(!offers.includes('Jobs') && !offers.includes('Work lines'));
    strict_1.default.ok(!targetsOf(after).dayClockOffers.some((o) => o.entityId === DAY_ID));
    strict_1.default.match(refusal(before, { kind: 'declareDayClock', entity: `${NS}:entity.${time_billing_fixture_js_1.JOB}` }), /has no time entries yet/u);
    const alone = structuredClone(before);
    delete alone.timeClockRules;
    strict_1.default.match(refusal(alone, { kind: 'declareDayClock', entity: DAY_ID }), /Add time entries to the record type people work on first/u);
});
(0, node_test_1.default)('a day is no job’s hours: nothing bills it, costs it or totals it', () => {
    const targets = targetsOf(after);
    const offer = targets.timeEntries.find((one) => one.entityId === DAY_ID);
    strict_1.default.equal(offer.day, true);
    // A visit has a customer and a rate, so its time is billed; the same visit
    // is offered on no bill, and compiles with no button, once its clock is a day.
    const asDay = (design) => {
        const marked = structuredClone(design);
        for (const one of marked.operations) {
            const clock = one.timeClock;
            if (clock?.entityId === `${NS}:entity.${time_billing_fixture_js_1.VISIT}`)
                clock.day = true;
        }
        return marked;
    };
    const billable = (design) => customization
        .timeBillingTargets(normal(design))
        .some((one) => one.mapping.includes(`${NS}:entity.${time_billing_fixture_js_1.VISIT}`));
    const unbilled = (0, time_billing_fixture_js_1.timeBillingAuthored)(time_billing_fixture_js_1.BEFORE_BUTTONS).authored;
    strict_1.default.ok(billable(unbilled));
    strict_1.default.ok(!billable(asDay(unbilled)), 'the time of a day is offered on a bill');
    const problem = (design) => (0, index_js_1.documentGenerationProblems)(normal(design))
        .map((one) => one.message)
        .join();
    strict_1.default.equal(problem(after), '');
    strict_1.default.match(problem(asDay(after)), /Add time entries to Visits before billing its time/u, 'a button that bills the time of a day compiles');
    strict_1.default.ok(!(0, declare_labour_cost_js_1.labourCostHosts)(after).some((one) => one.entityId === DAY_ID));
    // The compiler asks this for every total of clocked time, and for a total
    // of those totals over linked records.
    strict_1.default.ok((0, time_totals_js_1.timeTotalRead)(normal(after), `${NS}:entity.${time_billing_fixture_js_1.JOB}`));
    strict_1.default.equal((0, time_totals_js_1.timeTotalRead)(normal(after), DAY_ID), null, 'the time of a day can be totalled as hours');
});
(0, node_test_1.default)('the compiler refuses half a mark, pay rates on a day and a day on lines', () => {
    const said = (change) => {
        const design = structuredClone(after);
        change(design);
        return (0, index_js_1.timeClockDeclarationProblem)(normal(design))?.rule ?? '';
    };
    strict_1.default.equal(said(() => undefined), '');
    strict_1.default.match(said((design) => {
        delete clocks(design)[1].timeClock.day;
    }), /A clock for the whole day/u, 'a day could be ended by the clock of a job');
    strict_1.default.match(said((design) => {
        for (const one of design.operations) {
            const clock = one.timeClock;
            if (clock?.entityId === `${NS}:entity.${time_billing_fixture_js_1.JOB}` &&
                clock.operation !== 'setRate')
                clock.day = true;
        }
    }), /A clock for the whole day/u, 'a job with pay rates became a day');
});
(0, node_test_1.default)('the approver reads what a day is and what it is not', () => {
    const read = JSON.stringify(customization.renderReleaseDiff({
        diff: { changes: [] },
        from: before,
        storage: [],
        to: after,
    }));
    for (const sentence of [
        'Adds to the Work day page: Start the day, End the day and a Time list.',
        'it can run while they are clocked in on a job, and one person has one day at a time.',
        'it is not billed, costed or totalled.',
        'New permissions: Clock in on Work days; See Work day time.',
    ])
        strict_1.default.ok(read.includes(sentence), `${sentence}\n---\n${read}`);
});
(0, node_test_1.default)('the form and the assistant propose the same change', async () => {
    const targets = targetsOf(before);
    const offer = targets.dayClockOffers.find((o) => o.entityId === DAY_ID);
    const input = customization.changeKindFormInput(index_js_2.dayClockKind, offer, {});
    strict_1.default.deepEqual(input, { kind: 'declareDayClock', entity: DAY_ID });
    const [built] = customization.changeKindMembers(index_js_2.dayClockKind, input, targets);
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareDayClock'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    let asked = 0;
    const drafted = await customization.draftPatchFromRequest({
        modelId: 'day-clock',
        next: () => {
            const answer = answers[asked++];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
            });
        },
    }, 'I want to see when people arrive and leave, beside their time on jobs', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in drafted && drafted.status === 'parsed', JSON.stringify(drafted).slice(0, 400));
    strict_1.default.deepEqual(drafted.patch, built);
});
