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
 * SERVICE-DUE-1 in Customize: what each of the two kinds writes, what it
 * refuses and in which words, that a design without them keeps its bytes, that
 * an older runtime is refused, and that the form and the scripted AI drafter
 * propose the same member.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const due_again_offers_js_1 = require("../../packages/customization/src/due-again-offers.js");
const meter_readings_js_1 = require("../../packages/postgres-provider/src/meter-readings.js");
const build_eval_cases_js_1 = require("../agent/build-eval-cases.js");
const due_fixture_js_1 = require("../helpers/due-fixture.js");
const types = { kind: 'changeSet', patches: (0, due_fixture_js_1.dueTypes)() };
const live = (0, due_fixture_js_1.dueDefinition)();
const before = (0, due_fixture_js_1.dueAuthored)([types]);
const withReadings = (0, due_fixture_js_1.dueAuthored)([types, (0, due_fixture_js_1.jobReading)(), (0, due_fixture_js_1.plainReading)()]);
/** Applies one member over a design and gives its refusal, or null. */
const refusal = (over, member) => {
    const applied = (0, due_fixture_js_1.applyDueChain)([member], structuredClone(over));
    if (applied.status === 'applied')
        return null;
    strict_1.default.equal(applied.status, 'refused', JSON.stringify(applied));
    const { code, message } = applied;
    strict_1.default.equal(code, member.kind === 'declareDue'
        ? 'CUSTOMIZE_DUE_INVALID'
        : 'CUSTOMIZE_METER_READING_INVALID');
    return message;
};
(0, node_test_1.default)('both kinds write one entry each and give nobody a permission', () => {
    const after = (0, due_fixture_js_1.dueAuthored)([
        types,
        (0, due_fixture_js_1.jobReading)(),
        (0, due_fixture_js_1.plainReading)(),
        (0, due_fixture_js_1.serviceDue)(),
    ]);
    for (const key of Object.keys(after))
        if (key !== 'meterReadings' && key !== 'dueRules')
            strict_1.default.equal((0, index_js_1.canonicalize)(after[key]), (0, index_js_1.canonicalize)(before[key]), key);
    strict_1.default.equal(after.meterReadings.length, 2);
    strict_1.default.equal(after.dueRules.length, 1);
});
(0, node_test_1.default)('a design without them keeps its bytes and its reader', () => {
    const plain = (0, due_fixture_js_1.dueDefinition)([types]);
    strict_1.default.ok(!('dueRules' in plain) && !('meterReadings' in plain));
    strict_1.default.ok(!(0, index_js_1.postingOperationReaderFloors)(plain).includes(index_js_1.DUE_AGAIN_OPERATION_READER));
    strict_1.default.deepEqual((0, due_again_offers_js_1.dueAgainChangeSentences)(before, before), []);
    // Taking the last rule off leaves no empty list behind.
    const taken = (0, due_fixture_js_1.applyDueChain)([
        {
            kind: 'declareDue',
            entity: due_fixture_js_1.DUE.plan,
            followUp: due_fixture_js_1.DUE.relation('job_plan'),
            label: due_fixture_js_1.DUE.service,
            remove: 'yes',
        },
    ], (0, due_fixture_js_1.dueAuthored)());
    strict_1.default.equal(taken.status, 'applied');
    strict_1.default.ok(!('dueRules' in taken.authored));
});
(0, node_test_1.default)('a design with them asks for a runtime that keeps them', () => {
    strict_1.default.deepEqual((0, index_js_1.postingOperationReaderFloors)(live), [
        index_js_1.DUE_AGAIN_OPERATION_READER,
    ]);
    strict_1.default.ok((0, index_js_1.postingOperationReaderFloors)((0, due_fixture_js_1.dueDefinition)([types, (0, due_fixture_js_1.jobReading)()])).includes(index_js_1.DUE_AGAIN_OPERATION_READER), 'readings alone ask for it too');
});
(0, node_test_1.default)('the rule is resolved: who does it, when it is open, which button', () => {
    const [rule] = (0, index_js_1.bindDueAgain)(live).rules;
    strict_1.default.deepEqual(rule.followUp.openStateIds, [
        due_fixture_js_1.DUE.state('job_open'),
        due_fixture_js_1.DUE.state('job_working'),
    ]);
    strict_1.default.deepEqual(rule.followUp.operationIds, [due_fixture_js_1.DUE.button]);
    strict_1.default.equal(rule.followUp.readingFieldId, due_fixture_js_1.DUE.field('job_hours'));
    strict_1.default.equal(rule.about?.entityId, due_fixture_js_1.DUE.machine);
});
(0, node_test_1.default)('what does not hold together is refused in words', () => {
    const cases = [
        [
            before,
            { ...(0, due_fixture_js_1.jobReading)(), link: due_fixture_js_1.DUE.relation('plan_machine') },
            /Choose the link from Job/u,
        ],
        [
            before,
            { ...(0, due_fixture_js_1.jobReading)(), readingField: due_fixture_js_1.DUE.field('job_reason') },
            /number on Job/u,
        ],
        [
            before,
            { ...(0, due_fixture_js_1.jobReading)(), dayField: due_fixture_js_1.DUE.field('job_hours') },
            /date on Job/u,
        ],
        [
            before,
            { ...(0, due_fixture_js_1.jobReading)(), reasonField: due_fixture_js_1.DUE.field('job_hours') },
            /says why/u,
        ],
        [
            before,
            { ...(0, due_fixture_js_1.jobReading)(), newMeterField: due_fixture_js_1.DUE.field('job_reason') },
            /yes\/no/u,
        ],
        [
            before,
            { ...(0, due_fixture_js_1.jobReading)(), entity: 'northstar.app:entity.party' },
            /you built/u,
        ],
        [withReadings, (0, due_fixture_js_1.jobReading)(), /already records a reading of Hours/u],
        [withReadings, { ...(0, due_fixture_js_1.jobReading)(), meter: ' hours ' }, /already records/u],
        [before, (0, due_fixture_js_1.serviceDue)(), /Nothing records a reading of Hours/u],
        [
            withReadings,
            (0, due_fixture_js_1.serviceDue)({ doneStates: [due_fixture_js_1.DUE.state('job_open')] }),
            /a new one is not done/u,
        ],
        [
            withReadings,
            (0, due_fixture_js_1.serviceDue)({ doneStates: [] }),
            /stages that mean it is done/u,
        ],
        [
            withReadings,
            (0, due_fixture_js_1.serviceDue)({ doneDay: due_fixture_js_1.DUE.field('job_hours') }),
            /date on Job/u,
        ],
        [
            withReadings,
            (0, due_fixture_js_1.serviceDue)({ everyField: due_fixture_js_1.DUE.field('plan_every_hours') }),
            /whole number on Plan/u,
        ],
        [withReadings, (0, due_fixture_js_1.serviceDue)({ every: '6' }), /one of the two/u],
        [withReadings, (0, due_fixture_js_1.serviceDue)({ unit: undefined }), /days or months/u],
        [
            withReadings,
            (0, due_fixture_js_1.serviceDue)({ meter: undefined }),
            /meter the use is counted on/u,
        ],
        [
            withReadings,
            (0, due_fixture_js_1.serviceDue)({ useField: undefined, useAmount: '0' }),
            /more than zero/u,
        ],
        [
            withReadings,
            (0, due_fixture_js_1.serviceDue)({ startDay: undefined }),
            /date that goes with the reading/u,
        ],
        [
            withReadings,
            (0, due_fixture_js_1.serviceDue)({ followUp: due_fixture_js_1.DUE.relation('plan_machine') }),
            /own link to Plan/u,
        ],
        [withReadings, (0, due_fixture_js_1.serviceDue)({ about: undefined }), /for Plan yet/u],
        [withReadings, (0, due_fixture_js_1.serviceDue)({ remove: 'yes' }), /nothing due called/u],
    ];
    for (const [over, member, words] of cases)
        strict_1.default.match(refusal(over, JSON.parse(JSON.stringify(member))) ??
            'it was accepted', words, JSON.stringify(member));
});
(0, node_test_1.default)('a button that creates it only once is refused, in both orders', () => {
    const words = /only once for a Plan/u;
    const once = (0, due_fixture_js_1.dueAuthored)([
        types,
        (0, due_fixture_js_1.jobReading)(),
        (0, due_fixture_js_1.plainReading)(),
        (0, due_fixture_js_1.createJob)('once'),
    ]);
    strict_1.default.match(refusal(once, (0, due_fixture_js_1.serviceDue)()) ?? 'accepted', words);
    // The button added after the rule: the compiler asks the same question.
    const later = (0, due_fixture_js_1.applyDueChain)([(0, due_fixture_js_1.createJob)('once')], (0, due_fixture_js_1.dueAuthored)([types, (0, due_fixture_js_1.jobReading)(), (0, due_fixture_js_1.plainReading)(), (0, due_fixture_js_1.serviceDue)()]));
    strict_1.default.equal(later.status, 'applied');
    strict_1.default.match((0, index_js_1.dueAgainProblem)(later.authored)?.message ??
        'accepted', words);
});
(0, node_test_1.default)('two rules that one finished record would clear are refused', () => {
    const words = /One finished Job would count for both “Service” and “Grease” of the Plan.*Use one record for each kind of work/u;
    strict_1.default.match(refusal((0, due_fixture_js_1.dueAuthored)(), (0, due_fixture_js_1.serviceDue)({ label: 'Grease' })) ?? 'accepted', words);
    // The other order, and a definition written without the form.
    const grease = (0, due_fixture_js_1.dueAuthored)([
        types,
        (0, due_fixture_js_1.jobReading)(),
        (0, due_fixture_js_1.plainReading)(),
        (0, due_fixture_js_1.serviceDue)({ label: 'Grease' }),
    ]);
    strict_1.default.match(refusal(grease, (0, due_fixture_js_1.serviceDue)()) ?? 'accepted', /for both “Grease” and “Service”/u);
    const both = (0, due_fixture_js_1.dueAuthored)();
    const [rule] = both.dueRules;
    both.dueRules.push({
        ...rule,
        id: 'northstar.app:due.custom_plan_grease',
        label: 'Grease',
    });
    strict_1.default.match((0, index_js_1.dueAgainProblem)(both)?.message ?? 'accepted', words);
    // One name twice is no way round it, and other stages are.
    both.dueRules[1].label = ' service ';
    strict_1.default.match((0, index_js_1.dueAgainProblem)(both)?.message ?? 'accepted', /already has/u);
    strict_1.default.equal(refusal((0, due_fixture_js_1.dueAuthored)(), (0, due_fixture_js_1.serviceDue)({
        label: 'Grease',
        doneStates: [due_fixture_js_1.DUE.state('job_cancelled')],
    })), null);
});
(0, node_test_1.default)('a name is known whole, in any script', () => {
    const names = [
        'Замена масла',
        'Осмотр',
        'Replace the hydraulic oil and the filter, left',
        'Replace the hydraulic oil and the filter, right',
    ];
    const stages = ['job_working', 'job_done', 'job_cancelled'];
    let design = withReadings;
    for (const [at, label] of names.slice(0, 2).entries()) {
        const applied = (0, due_fixture_js_1.applyDueChain)([(0, due_fixture_js_1.serviceDue)({ label, doneStates: [due_fixture_js_1.DUE.state(stages[at])] })], structuredClone(design));
        strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
        design = applied.authored;
    }
    strict_1.default.deepEqual(design.dueRules.map((r) => r.label), names.slice(0, 2), 'the second name replaced the first');
    strict_1.default.equal(new Set(names.map(index_js_1.nameLocal)).size, names.length);
    strict_1.default.equal((0, index_js_1.nameLocal)('Yearly  check '), (0, index_js_1.nameLocal)('yearly check'));
    strict_1.default.equal((0, index_js_1.nameLocal)('Yearly check'), 'yearly_check');
    for (const meter of ['Часы', 'Пробег']) {
        const applied = (0, due_fixture_js_1.applyDueChain)([{ ...(0, due_fixture_js_1.jobReading)(), meter }], structuredClone(before));
        strict_1.default.equal(applied.status, 'applied');
    }
    strict_1.default.notEqual((0, index_js_1.nameLocal)('Часы'), (0, index_js_1.nameLocal)('Пробег'));
});
(0, node_test_1.default)('a cancelled stage that can be opened again holds nothing up', () => {
    const design = structuredClone((0, due_fixture_js_1.dueAuthored)());
    const machine = design.stateMachines.find((m) => m.entity.targetId === due_fixture_js_1.DUE.job);
    const moves = machine.transitions;
    const cancel = moves.find((t) => t.toState.targetId === due_fixture_js_1.DUE.state('job_cancelled'));
    moves.push({
        ...cancel,
        transitionId: 'northstar.app:transition.custom_job_reopen',
        fromState: cancel.toState,
        toState: cancel.fromState,
    });
    const open = () => (0, index_js_1.bindDueAgain)(design).rules[0].followUp.openStateIds;
    strict_1.default.ok(open().includes(due_fixture_js_1.DUE.state('job_cancelled')));
    cancel.meaning = 'cancels';
    strict_1.default.deepEqual(open(), [due_fixture_js_1.DUE.state('job_open'), due_fixture_js_1.DUE.state('job_working')], 'a cancelled job still holds the button');
});
(0, node_test_1.default)('a button waits for every rule behind it', () => {
    const applied = (0, due_fixture_js_1.applyDueChain)([(0, due_fixture_js_1.serviceDue)({ label: 'Begun', doneStates: [due_fixture_js_1.DUE.state('job_working')] })], (0, due_fixture_js_1.dueAuthored)());
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const binding = (0, index_js_1.bindDueAgain)(applied.authored);
    strict_1.default.deepEqual((0, index_js_1.dueRulesBehind)(binding, due_fixture_js_1.DUE.button)
        .map((rule) => rule.label)
        .sort(), ['Begun', due_fixture_js_1.DUE.service], 'a rule behind the button is not asked');
    strict_1.default.deepEqual((0, index_js_1.dueRulesBehind)(binding, 'northstar.app:operation.x'), []);
});
(0, node_test_1.default)('the approver reads that any such record counts for the thing itself', () => {
    const from = (0, due_fixture_js_1.dueAuthored)();
    const applied = (0, due_fixture_js_1.applyDueChain)([(0, due_fixture_js_1.checkDue)()], structuredClone(from));
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    strict_1.default.match((0, due_again_offers_js_1.dueAgainChangeSentences)(from, applied.authored).join(' '), /Every such Job counts, whatever work it was made for, also one made for a Plan\./u);
});
(0, node_test_1.default)('naming a rule again changes it, and the approver reads what it means', () => {
    const from = (0, due_fixture_js_1.dueAuthored)();
    const applied = (0, due_fixture_js_1.applyDueChain)([(0, due_fixture_js_1.serviceDue)({ everyField: undefined, every: '6' })].map((m) => JSON.parse(JSON.stringify(m))), structuredClone(from));
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const to = applied.authored;
    strict_1.default.equal(to.dueRules.length, 1);
    strict_1.default.deepEqual((0, due_again_offers_js_1.dueAgainChangeSentences)(from, to), [
        'Changes “Service”: a Plan is due again after 6 months or the use in “Every hours” on Hours, whichever comes first, and due soon 14 days before or 25 on Hours before.',
        'It was last done on the day “Done on” of the latest Job that links to it and is Done, or on “Last done” of the Plan itself when that is later. What is due is worked out when somebody looks; nothing is created, sent or refused by itself.',
        'The button that creates a Job waits while the last one is not finished.',
    ]);
    const [reading] = (0, due_again_offers_js_1.dueAgainChangeSentences)(before, from);
    strict_1.default.equal(reading, '“Hours” on Job is a reading of the Hours of the Machine it links to, on “Done on”. A reading lower than the one before it is refused unless “Reason” says why or “New meter” says the meter is new. This holds for every way a Job is written. Records already stored are not changed; those with a day and a reading count too. Where a stored reading is lower than the one before it and does not say why, the use reads “not known” from that day until the reading is explained or corrected.');
});
(0, node_test_1.default)('the form and the AI drafter propose the same member', async () => {
    const asForm = (member, skip) => Object.fromEntries(Object.entries(member).flatMap(([key, value]) => skip.includes(key)
        ? []
        : Array.isArray(value)
            ? value.map((one) => [`${key}:${String(one)}`, 'yes'])
            : [[key, String(value)]]));
    for (const [descriptor, over, member, skip] of [
        [index_js_2.meterReadingKind, before, (0, due_fixture_js_1.jobReading)(), ['kind', 'entity']],
        [index_js_2.dueKind, withReadings, (0, due_fixture_js_1.serviceDue)(), ['kind', 'entity', 'followUp']],
    ]) {
        const targets = customization.customizationTargets(over);
        const offer = customization
            .changeKindOffers(descriptor, targets)
            .find((o) => Object.entries(descriptor.builder.offerInput(o)).every(([key, value]) => member[key] === value));
        strict_1.default.ok(offer, `the form offers ${descriptor.kind}`);
        const input = customization.changeKindFormInput(descriptor, offer, asForm(member, skip));
        strict_1.default.deepEqual(input, member);
        const [built] = customization.changeKindMembers(descriptor, input, targets);
        const answers = [
            {
                name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                input: { kinds: [descriptor.kind] },
            },
            { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
        ];
        const seen = [];
        const drafted = await customization.draftPatchFromRequest({
            modelId: 'scripted',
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
        }, 'Say when this is due again', targets, { maximumRepairs: 0 });
        strict_1.default.ok('status' in drafted && drafted.status === 'parsed', JSON.stringify(drafted).slice(0, 400));
        strict_1.default.deepEqual(drafted.patch, built);
    }
});
(0, node_test_1.default)('the scored drafting cases accept the asked change and no other', () => {
    for (const [id, over, member] of [
        ['MR01', before, (0, due_fixture_js_1.jobReading)()],
        [
            'DA01',
            before,
            {
                kind: 'declareDue',
                entity: due_fixture_js_1.DUE.plan,
                followUp: due_fixture_js_1.DUE.relation('job_plan'),
                label: 'Service',
                everyField: due_fixture_js_1.DUE.field('plan_months'),
                unit: 'month',
                soonDays: '14',
                doneStates: [due_fixture_js_1.DUE.state('job_done')],
                doneDay: due_fixture_js_1.DUE.field('job_done_on'),
            },
        ],
    ]) {
        const { expect } = build_eval_cases_js_1.BUILD_CASES.find((c) => c.id === id);
        strict_1.default.ok(expect.outcome === 'meterReading' || expect.outcome === 'dueAgain');
        strict_1.default.equal(refusal(over, member), null, id);
        strict_1.default.equal((0, build_eval_cases_js_1.dueDraftProblem)(expect, member), null, id);
        strict_1.default.ok((0, build_eval_cases_js_1.dueDraftProblem)(expect, { ...member, entity: due_fixture_js_1.DUE.machine }));
    }
    strict_1.default.equal((0, due_fixture_js_1.dueChain)().length, 4);
});
(0, node_test_1.default)('a refused reading names its figure only to who may open the list', async () => {
    // The check itself, over a meter that stands at 640; what the store answers
    // is given here, because a person who may write one of these types may
    // always read it too, so no page reaches the other case today.
    const dueAgain = (0, index_js_1.bindDueAgain)(live);
    const reading = dueAgain.readings.find((r) => r.entityId === due_fixture_js_1.DUE.reading);
    const named = [
        reading.dayFieldId,
        reading.readingFieldId,
        reading.reasonFieldId,
        reading.newMeterFieldId,
    ];
    const entity = (entityId, ids) => ({
        entityId,
        legalEntity: {},
        recordIdentity: { column: 'record_id' },
        archive: { archivedAtColumn: 'archived_at' },
        physicalTableName: entityId.replace(/\W/gu, '_'),
        columns: ids.map((id) => ({
            canonicalFieldId: id,
            physicalName: id.replace(/\W/gu, '_'),
        })),
        derivedStateFields: [],
    });
    const rule = dueAgain.rules[0];
    const job = dueAgain.readings.find((r) => r.entityId === due_fixture_js_1.DUE.job);
    const storage = {
        entities: [
            entity(due_fixture_js_1.DUE.reading, named),
            entity(due_fixture_js_1.DUE.job, [
                job.dayFieldId,
                job.readingFieldId,
                job.reasonFieldId,
                job.newMeterFieldId,
            ]),
            entity(due_fixture_js_1.DUE.plan, [
                rule.titleFieldId,
                rule.start.dayFieldId,
                rule.start.readingFieldId,
            ]),
        ],
        relations: [
            ...[reading, job].map((r) => [r.relationId, r.entityId]),
            [rule.aboutRelationId, due_fixture_js_1.DUE.plan],
        ].map(([relationId, sourceEntityId]) => ({
            relationId,
            sourceEntityId,
            relationColumn: { physicalName: relationId.replace(/\W/gu, '_') },
        })),
    };
    /** `first`: a plan line's own figure at which the meter went down. */
    const refusedTo = async (open, first = false) => {
        const asked = [];
        const write = {
            effectKind: 'createRecordEffect',
            entityId: due_fixture_js_1.DUE.reading,
            recordId: '00000000-0000-4000-8000-000000000001',
            patch: {
                [reading.dayFieldId]: '2026-06-11',
                [reading.readingFieldId]: '5',
            },
            relations: {
                [reading.relationId]: '00000000-0000-4000-8000-000000000002',
            },
            company: () => Promise.resolve('00000000-0000-4000-8000-000000000003'),
            mayOpen: (queryId) => {
                asked.push(queryId);
                return Promise.resolve(open);
            },
        };
        const client = {
            query: (sql) => Promise.resolve({
                rows: / AS late$/u.test(sql)
                    ? [{ late: false }]
                    : /^WITH others/u.test(sql)
                        ? first
                            ? [
                                {
                                    rule_no: 0,
                                    title: 'Oil',
                                    day: '2026-06-09',
                                    figure: '3.0',
                                },
                            ]
                            : []
                        : /planned/u.test(sql)
                            ? [
                                {
                                    own: true,
                                    lastEntity: due_fixture_js_1.DUE.reading,
                                    lastValue: '640.0',
                                    lastDay: '2026-06-10',
                                },
                            ]
                            : [],
            }),
        };
        const words = await (0, meter_readings_js_1.requireMeterReading)(client, storage, { dueAgain }, write, (message) => new Error(message)).then(() => 'stored', (error) => error.message);
        strict_1.default.deepEqual(asked, [first ? rule.listQueryId : reading.listQueryId]);
        return words;
    };
    strict_1.default.match(await refusedTo(true), /higher than this one: 640 on 2026-06-10\. Say why/u);
    strict_1.default.match(await refusedTo(false), /higher than this one\. Say why/u, 'a figure was named to somebody who may not read it');
    // A first figure stands on a plan line: its own list is asked about.
    strict_1.default.match(await refusedTo(true, true), /^“Last hours” of “Oil” is 3 on 2026-06-09, .* First add a record in “Reading”/u);
    const hidden = await refusedTo(false, true);
    strict_1.default.doesNotMatch(hidden, /Oil|2026|\b3\b/u, 'a first figure was named to somebody who may not read it');
    strict_1.default.match(hidden, /at a first figure on a Plan/u);
});
