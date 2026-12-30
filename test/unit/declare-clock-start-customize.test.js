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
 * CLOCKS-1: how a clock starts, as the form, the assistant, the approver and
 * the compiler see it; on PostgreSQL in clocks-repair and clocks-fabrication.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const clock_starts_js_1 = require("../../packages/canonical-model/src/clock-starts.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const clock_start_words_js_1 = require("../../packages/customization/src/clock-start-words.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const clocks_fixture_js_1 = require("../helpers/clocks-fixture.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const time_totals_fixture_js_1 = require("../helpers/time-totals-fixture.js");
const NS = 'northstar.app';
const base = (0, time_totals_fixture_js_1.readApp)();
const before = (0, line_host_fixture_js_1.applied)(base, (0, clocks_fixture_js_1.repairBefore)(base));
const after = (0, line_host_fixture_js_1.applied)(before, clocks_fixture_js_1.REPAIR_CHOICES);
const normal = (design) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(design));
const refusal = (design, patch) => {
    const outcome = customization.applyCustomizationPatches(design, [
        customization.CustomizationPatchSchema.parse(patch),
    ]);
    strict_1.default.equal(outcome.status, 'refused');
    return outcome.message;
};
const targets = customization.customizationTargets(normal(before));
(0, node_test_1.default)('both choices stand in the clock’s own binding, ask for the new reader, and come off without a trace', () => {
    const clocks = JSON.stringify(after.operations);
    strict_1.default.match(clocks, /"startsWithJob":\{/u);
    strict_1.default.match(clocks, /"jobAtEnd":"asks"/u);
    strict_1.default.match(clocks, /"named":\{/u);
    const floors = (design) => (0, document_posting_engines_js_1.postingOperationReaderFloors)(normal(design));
    strict_1.default.ok(floors(after).includes(clock_starts_js_1.CLOCK_START_OPERATION_READER));
    strict_1.default.ok(!floors(before).includes(clock_starts_js_1.CLOCK_START_OPERATION_READER));
    const off = (0, line_host_fixture_js_1.applied)(after, [(0, clocks_fixture_js_1.start)(clocks_fixture_js_1.DAY, null), (0, clocks_fixture_js_1.start)(line_host_fixture_js_1.TASK, null)]);
    strict_1.default.deepEqual(off.operations, before.operations);
});
(0, node_test_1.default)('it is offered for the day and for work that belongs to a record, with the fields that can take the words', () => {
    strict_1.default.deepEqual(targets.clockStartOffers.map(({ label, sort, of, fields }) => [
        label,
        sort,
        of,
        fields.map((field) => field.label),
    ]), [
        ['Tasks', 'work', 'Job', ['Description']],
        ['Work day', 'day', undefined, ['Name']],
    ]);
});
(0, node_test_1.default)('refused in words: nothing to change, no field, no answer for the end, a price that fills itself in', () => {
    strict_1.default.match(refusal(after, (0, clocks_fixture_js_1.start)(clocks_fixture_js_1.DAY, 'name', 'asks')), /already/u);
    strict_1.default.match(refusal(before, (0, clocks_fixture_js_1.start)(clocks_fixture_js_1.DAY, null)), /no such choice/u);
    strict_1.default.match(refusal(before, (0, clocks_fixture_js_1.start)(clocks_fixture_js_1.DAY, 'name')), /Say what End the day/u);
    strict_1.default.match(refusal(before, (0, clocks_fixture_js_1.start)(line_host_fixture_js_1.TASK, 'line_number')), /Choose one text field of Tasks: Description/u);
    strict_1.default.match(refusal(before, {
        kind: 'declareClockStart',
        entity: line_host_fixture_js_1.JOB_ID,
        wordsField: `${NS}:field.custom_job_name`,
    }), /only where its records belong to one other record/u);
    strict_1.default.equal((0, clock_starts_js_1.clockStartProblem)(after), null);
    const design = structuredClone(after);
    const [out] = design.operations.filter((one) => one.timeClock?.jobAtEnd);
    delete out.timeClock.jobAtEnd;
    strict_1.default.match((0, clock_starts_js_1.clockStartProblem)(design).rule, /The day can start with/u);
    // A name that numbers itself takes no words any more.
    const numbered = structuredClone(after);
    numbered.fields.find((one) => one.fieldId === `${NS}:field.${clocks_fixture_js_1.DAY}_name`).numbering = { kind: 'documentSequence' };
    strict_1.default.match((0, clock_starts_js_1.clockStartProblem)(numbered).rule, /The day can start with/u);
    // A price that starts from the record it belongs to would charge it.
    const priced = structuredClone(after);
    const price = `${NS}:field.${line_host_fixture_js_1.TASK}_price`;
    priced.fields.push({
        fieldId: price,
        label: 'Price',
        entity: { targetId: `${NS}:entity.${line_host_fixture_js_1.TASK}` },
        fieldType: { kind: 'exactDecimalFieldType' },
    });
    priced.resolvedValues = [
        {
            kind: 'start',
            entityId: `${NS}:entity.${line_host_fixture_js_1.TASK}`,
            fieldId: price,
            relationId: `${NS}:relation.${line_host_fixture_js_1.TASK}_parent`,
        },
    ];
    strict_1.default.match((0, clock_starts_js_1.clockStartProblem)(priced).rule, /“Price” of Tasks fills itself in/u);
});
(0, node_test_1.default)('a price that is worked out charges named work too: refused with the choice, before it or after it; one without a value stays allowed', () => {
    const refused = (design, step) => {
        const outcome = customization.applyCustomizationPatches(design, [
            customization.CustomizationPatchSchema.parse(step),
        ]);
        // A change that is not refused where it is made is refused by the compiler.
        return outcome.status === 'refused'
            ? outcome.message
            : ((0, clock_starts_js_1.clockStartProblem)(outcome.authored)?.rule ??
                'nothing said');
    };
    const filled = /“Amount” of Tasks fills itself in, so a Tasks somebody only named would be charged with nobody pricing it/u;
    const priced = (0, line_host_fixture_js_1.applied)(before, [...clocks_fixture_js_1.TASK_PRICES, clocks_fixture_js_1.TASK_AMOUNT]);
    strict_1.default.match(refused(priced, clocks_fixture_js_1.REPAIR_CHOICES[1]), filled);
    strict_1.default.ok(!customization
        .customizationTargets(normal(priced))
        .clockStartOffers.some((one) => one.sort === 'work'), 'a type that prices itself is offered');
    // The formula comes after the choice.
    strict_1.default.match(refused((0, line_host_fixture_js_1.applied)(after, clocks_fixture_js_1.TASK_PRICES), clocks_fixture_js_1.TASK_AMOUNT), filled, 'a formula added later charges named work');
    // Price times quantity with both empty has no value: nobody is charged.
    const open = (0, line_host_fixture_js_1.applied)(before, [...clocks_fixture_js_1.TASK_PRICES, clocks_fixture_js_1.TASK_AMOUNT_OPEN]);
    strict_1.default.equal((0, clock_starts_js_1.clockStartProblem)((0, line_host_fixture_js_1.applied)(open, clocks_fixture_js_1.REPAIR_CHOICES)), null);
    // The other shop: the step takes its price from its work.
    const works = (0, line_host_fixture_js_1.applied)((0, clocks_fixture_js_1.fabricationAuthored)(false), [clocks_fixture_js_1.WORK_STEP_PRICE]);
    const choice = (0, clocks_fixture_js_1.start)(clocks_fixture_js_1.STEP, 'name');
    strict_1.default.equal((0, clock_starts_js_1.clockStartProblem)((0, line_host_fixture_js_1.applied)(works, [choice])), null);
    strict_1.default.match(refused((0, line_host_fixture_js_1.applied)(works, [clocks_fixture_js_1.STEP_PRICE]), choice), /“Price” of Step fills itself in/u);
    strict_1.default.match(refused((0, line_host_fixture_js_1.applied)(works, [choice]), clocks_fixture_js_1.STEP_PRICE), /“Price” of Step fills itself in/u);
});
(0, node_test_1.default)('the approver reads what starts, what ends, who cannot, and that nothing charges named work', () => {
    const said = (0, clock_start_words_js_1.clockStartChangeSentences)(before, after).join('\n');
    for (const part of [
        /The first clock a person starts on a job that day also starts their day, at the same minute: a Work day is made/u,
        /End the day asks first/u,
        /Who may not add a Work day or start the day cannot clock in on a job either/u,
        /On a Job a person may type what they do and clock in: a Tasks with that text in Description is made/u,
        /nothing charges it until somebody gives it one/u,
    ])
        strict_1.default.match(said, part);
    // Where a button bills hours at a rate kept elsewhere, that is said instead.
    const bills = (rate) => ({
        ...after,
        documentGenerations: [
            {
                sourceEntityId: `${NS}:entity.${line_host_fixture_js_1.TASK}`,
                target: { lines: { kind: 'time', rate } },
            },
        ],
    });
    const words = (design) => (0, clock_start_words_js_1.clockStartChangeSentences)(before, design).join('\n');
    strict_1.default.match(words(bills({ kind: 'linked' })), /It has no price: only its hours are billed, by the button that bills the time/u);
    strict_1.default.match(words(bills({ kind: 'field' })), /nothing charges it until/u);
    strict_1.default.deepEqual((0, clock_start_words_js_1.clockStartChangeSentences)(after, after), []);
    strict_1.default.match((0, clock_start_words_js_1.clockStartChangeSentences)(after, before).join('\n'), /no longer starts the day/u);
});
(0, node_test_1.default)('the bar asks before a day takes a job’s clock with it', () => {
    const entry = {
        entryId: 'a',
        revision: 1,
        entityId: `${NS}:entity.${clocks_fixture_js_1.DAY}`,
        recordId: 'r',
        blockId: 'b',
        startedAt: '2031-05-06T14:00:00Z',
        zone: null,
        stale: false,
        title: 'Ana Ruiz 2031-05-06',
    };
    const mine = {
        name: 'Ana Ruiz',
        flagOpenAfterHours: 12,
        entries: [
            { ...entry, day: true },
            { ...entry, entryId: 'j', title: 'Strip <it>' },
        ],
    };
    const bar = (ask) => (0, surface_composition_js_1.renderTimeClockIndicator)(mine, () => 'Task', new Date('2031-05-06T15:00:00Z'), '/', ask);
    strict_1.default.doesNotMatch(bar(false), /jobToo/u);
    strict_1.default.match(bar(true), /name="jobToo" value="yes"><button type="submit">End the day and the clock on Strip &lt;it&gt;</u);
});
(0, node_test_1.default)('declareClockStart: the form and the assistant propose the same member', async () => {
    const offers = customization.changeKindOffers(index_js_2.clockStartKind, targets);
    const offer = offers.find((one) => one.sort === 'day');
    const input = customization.changeKindFormInput(index_js_2.clockStartKind, offer, {
        wordsField: `${NS}:field.${clocks_fixture_js_1.DAY}_name`,
        jobAtEnd: 'asks',
    });
    strict_1.default.deepEqual(input, clocks_fixture_js_1.REPAIR_CHOICES[0]);
    const [built] = customization.changeKindMembers(index_js_2.clockStartKind, input, targets);
    const seen = [];
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareClockStart'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const result = await customization.draftPatchFromRequest({
        modelId: 'declare-clock-start',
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
    }, 'Clocking in on a job starts the day', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
});
