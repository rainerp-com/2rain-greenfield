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
 * TIME-RULES-1: what a clock asks, as the form, the assistant, the approver and
 * the compiler see it, and the two sums a page shares with the writer; on
 * PostgreSQL in time-rules and time-rules-approved.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const clock_asks_js_1 = require("../../packages/canonical-model/src/clock-asks.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const step_catalog_js_1 = require("../../packages/canonical-model/src/step-catalog.js");
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const clock_ask_words_js_1 = require("../../packages/customization/src/clock-ask-words.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const time_rules_fixture_js_1 = require("../helpers/time-rules-fixture.js");
const NS = 'northstar.app';
const ENTITY = `${NS}:entity.${time_rules_fixture_js_1.FIRING}`;
const before = (0, time_rules_fixture_js_1.beforeRules)().authored;
const run = (design, patch) => customization.applyCustomizationPatches(design, [
    customization.CustomizationPatchSchema.parse(patch),
]);
const applied = (design, patch) => {
    const outcome = run(design, patch);
    strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome).slice(0, 500));
    return outcome.authored;
};
const refused = (design, more) => {
    const outcome = run(design, {
        kind: 'declareClockAsks',
        entity: ENTITY,
        ...more,
    });
    strict_1.default.equal(outcome.status, 'refused');
    return outcome.message;
};
const after = applied(before, time_rules_fixture_js_1.FIRING_ASKS);
const normal = (design) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(design));
const targets = customization.customizationTargets(normal(before));
const pageOf = (design) => design.surfaces.find((one) => one.surfaceId === `${NS}:surface.${time_rules_fixture_js_1.FIRING}_detail`).composition;
(0, node_test_1.default)('a break is the longer of the two, never their sum, and never longer than the time', () => {
    const asks = { afterSeconds: 18_000, offSeconds: 1_800 };
    const pressed = (from, to) => [{ from, to }];
    strict_1.default.equal((0, clock_asks_js_1.breakSecondsOf)(asks, [], 0, 18_000), 0, 'five hours sharp');
    strict_1.default.equal((0, clock_asks_js_1.breakSecondsOf)(asks, [], 0, 18_001), 1_800);
    strict_1.default.equal((0, clock_asks_js_1.breakSecondsOf)(asks, pressed(100, 700), 0, 21_600), 1_800);
    strict_1.default.equal((0, clock_asks_js_1.breakSecondsOf)(asks, pressed(100, 2_800), 0, 21_600), 2_700);
    strict_1.default.equal((0, clock_asks_js_1.breakSecondsOf)(asks, pressed(-50, null), 0, 600), 600);
    strict_1.default.equal((0, clock_asks_js_1.breakSecondsOf)(null, [], 0, 90_000), 0);
    strict_1.default.deepEqual(['5.00', '0.5', '0.33', '12', '1.234', '-1', ''].map(clock_asks_js_1.hoursToSeconds), [18_000, 1_800, 1_188, 43_200, null, null, null]);
});
(0, node_test_1.default)('a day lies in one week, two weeks or month, before and after the day the company names', () => {
    const at = (every, from, day) => Object.values((0, clock_asks_js_1.timePeriodOf)({ every, from }, day)).join(' ');
    strict_1.default.equal(at('week', '2025-01-06', '2025-05-11'), '2025-05-05 2025-05-11');
    strict_1.default.equal(at('week', '2025-01-06', '2024-12-31'), '2024-12-30 2025-01-05');
    strict_1.default.equal(at('twoWeeks', '2025-01-06', '2025-01-20'), '2025-01-20 2025-02-02');
    strict_1.default.equal(at('month', '2025-01-26', '2025-03-01'), '2025-02-26 2025-03-25');
    strict_1.default.equal(at('month', '2025-01-01', '2024-02-29'), '2024-02-01 2024-02-29');
    strict_1.default.deepEqual((0, clock_asks_js_1.endedPeriods)({ every: 'week', from: '2025-01-06' }, '2025-05-12', 2), [
        { from: '2025-05-05', to: '2025-05-11' },
        { from: '2025-04-28', to: '2025-05-04' },
    ]);
});
(0, node_test_1.default)('the choice stands in the clock’s own binding, asks for the new reader, and comes off without a trace', () => {
    const asks = (0, clock_asks_js_1.clockAsksOf)(after, ENTITY);
    strict_1.default.deepEqual(asks.atEnd.map(({ kind }) => kind), ['text', 'choice', 'photo']);
    strict_1.default.deepEqual(asks.breaks, {
        name: 'Tea',
        pressed: true,
        rule: { afterSeconds: 18_000, offSeconds: 1_800 },
    });
    const floors = (design) => (0, document_posting_engines_js_1.postingOperationReaderFloors)(normal(design));
    strict_1.default.ok(floors(after).includes(clock_asks_js_1.CLOCK_ASKS_OPERATION_READER));
    strict_1.default.ok(!floors(before).includes(clock_asks_js_1.CLOCK_ASKS_OPERATION_READER));
    const { approveEvery: _every, approveFrom: _from, ...plain } = time_rules_fixture_js_1.FIRING_ASKS;
    void _every;
    void _from;
    const once = applied(before, plain);
    const off = applied(once, { kind: 'declareClockAsks', entity: ENTITY });
    strict_1.default.deepEqual(off.operations, before.operations);
    strict_1.default.deepEqual(pageOf(off).actions, pageOf(before).actions);
    // Approved hours can still be opened again after the rule is gone.
    const none = applied(after, { kind: 'declareClockAsks', entity: ENTITY });
    const acts = (design) => ((0, step_catalog_js_1.buttonOffers)(design).get(ENTITY) ?? []).map(({ entry }) => entry.kind);
    strict_1.default.ok(acts(none).includes('takeHoursBack'));
    strict_1.default.ok(!acts(none).includes('approveHours'));
    strict_1.default.ok(!acts(before).includes('takeHoursBack'));
});
(0, node_test_1.default)('Clock out asks in the words and with the choices the fields have now', () => {
    const asked = (design) => (0, clock_asks_js_1.withClockAsks)(design, pageOf(design)).actions.find(({ actionId }) => actionId === `${NS}:action.${time_rules_fixture_js_1.FIRING}_clock_out`).inputs.map(({ label, required }) => [label, required]);
    strict_1.default.deepEqual(asked(after), [
        ['Note', false],
        ['What came out', true],
        ['Glaze', true],
        ['What kept you? (if your day began after 07:00)', false],
        ['Why more hours than planned? (if the hours pass the plan)', false],
    ]);
    strict_1.default.match(String((0, clock_asks_js_1.withClockAsks)(after, pageOf(after)).actions.find(({ actionId }) => actionId === `${NS}:action.${time_rules_fixture_js_1.FIRING}_clock_out`).description), /picture to this record under “Kiln picture”; where you cannot, the time says so\. When it ran longer than 5\.00 hours, 0\.50 hours are taken off as “Tea”\.$/u);
    // Names of fields may be long; the page takes 240 characters of it.
    const long = structuredClone(after);
    long.documentFields.find((one) => one.entityId === ENTITY).label = 'Kiln '.repeat(40).trim();
    const told = String((0, clock_asks_js_1.withClockAsks)(long, pageOf(long)).actions.find(({ actionId }) => actionId === `${NS}:action.${time_rules_fixture_js_1.FIRING}_clock_out`).description);
    strict_1.default.ok(told.length <= 240, told);
    strict_1.default.match(told, /the pictures this record asks for.*taken off as “Tea”/u);
    const renamed = structuredClone(after);
    const field = renamed.fields.find((f) => f.fieldId === time_rules_fixture_js_1.RESULT);
    field.label = 'How the glaze came out';
    strict_1.default.equal(asked(renamed)[2][0], 'How the glaze came out');
    // Nothing of it is stored in the design, and nothing is asked elsewhere.
    strict_1.default.deepEqual((0, clock_asks_js_1.withClockAsks)(before, pageOf(before)), pageOf(before));
    strict_1.default.equal(pageOf(after).actions.filter(({ label }) => /Tea/u.test(String(label)))
        .length, 2);
});
(0, node_test_1.default)('refused in words: what the type does not have, half a rule, a day that is none, and approval without a corrector', () => {
    strict_1.default.match(refused(before, {}), /asks nothing yet/u);
    const { kind: _kind, entity: _entity, ...same } = time_rules_fixture_js_1.FIRING_ASKS;
    void _kind;
    void _entity;
    strict_1.default.match(refused(after, same), /asks this already/u);
    strict_1.default.match(refused(before, { atEnd: [`${NS}:field.${time_rules_fixture_js_1.FIRING}_planned_hours`] }), /texts, choices and files/u);
    strict_1.default.match(refused(before, { breakAfter: '5' }), /Say both/u);
    strict_1.default.match(refused(before, { breakAfter: '5', breakOff: '5' }), /shorter than/u);
    strict_1.default.match(refused(before, { breakAfter: 'five', breakOff: '1' }), /for example 5\.00/u);
    strict_1.default.match(refused(before, { lateAfter: '7:00' }), /07:00/u);
    strict_1.default.match(refused(before, { overField: time_rules_fixture_js_1.DONE }), /hours planned/u);
    strict_1.default.match(refused(before, { approveEvery: 'week', approveFrom: '2025-02-30' }), /YYYY-MM-DD/u);
    strict_1.default.match(refused(before, { approveEvery: 'month', approveFrom: '2025-01-31' }), /first 28 days/u);
    const alone = structuredClone(after);
    alone.operations = alone.operations.filter((one) => one.timeClock?.operation !== 'correct');
    strict_1.default.match((0, clock_asks_js_1.clockAsksProblem)(alone).rule, /Add “Correct time” first/u);
    // What the compiler writes is never an author's.
    const worded = structuredClone(after);
    const clockIn = worded.operations.find((one) => one.timeClock?.operation === 'clockIn' &&
        one.timeClock.entityId === ENTITY);
    clockIn.timeClock.asks.atEnd[0].label =
        'Something else';
    strict_1.default.ok((0, clock_asks_js_1.clockAsksProblem)(worded));
});
(0, node_test_1.default)('the approver reads what is asked, that the longer break counts, and that nobody gets a new right', () => {
    const said = (0, clock_ask_words_js_1.clockAsksChangeSentences)(before, after).join('\n');
    for (const words of [
        /Before a clock on Glaze firings ends, its person answers: What came out, Glaze, Kiln picture/u,
        /longer than 5\.00 hours, 0\.50 hours are taken off as “Tea”/u,
        /The longer of the two breaks counts, never both\./u,
        /starts later than 07:00, they are asked: “What kept you\?”/u,
        /pass its Planned hours/u,
        /can approve the hours of a week once it is over/u,
        /It gives nobody a new right\./u,
    ])
        strict_1.default.match(said, words);
    strict_1.default.deepEqual((0, clock_ask_words_js_1.clockAsksChangeSentences)(after, after), []);
    strict_1.default.match((0, clock_ask_words_js_1.clockAsksChangeSentences)(after, before).join('\n'), /What was approved stays closed until the approval is taken back\./u);
});
(0, node_test_1.default)('declareClockAsks: the form and the assistant propose the same member', async () => {
    const offers = customization.changeKindOffers(index_js_2.clockAsksKind, targets);
    const offer = offers.find((one) => one.entityId === ENTITY);
    const { kind: _kind, entity: _entity, ...typed } = time_rules_fixture_js_1.FIRING_ASKS;
    void _kind;
    void _entity;
    const input = customization.changeKindFormInput(index_js_2.clockAsksKind, offer, {
        ...Object.fromEntries(Object.entries(typed).filter(([name]) => name !== 'atEnd')),
        ...Object.fromEntries(typed.atEnd.map((id) => [`atEnd:${id}`, 'yes'])),
    });
    strict_1.default.deepEqual(input, time_rules_fixture_js_1.FIRING_ASKS);
    const [built] = customization.changeKindMembers(index_js_2.clockAsksKind, input, targets);
    const seen = [];
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareClockAsks'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const result = await customization.draftPatchFromRequest({
        modelId: 'declare-clock-asks',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer
                    ? [{ id: `c${String(seen.length)}`, ...answer }]
                    : [],
            });
        },
    }, 'Nobody clocks out without saying what came out of the kiln', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
});
