"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * FACTS-1, without a database: one table of facts, the bytes the older facts
 * had, and the two new ones drafted alike by the form and the assistant, read
 * by the approver, and refused where they cannot be asked.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const record_fact_forms_js_1 = require("../../apps/web/src/record-fact-forms.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const move_condition_js_1 = require("../../packages/canonical-model/src/move-condition.js");
const line_stock_js_1 = require("../../packages/canonical-model/src/line-stock.js");
const record_fact_js_1 = require("../../packages/canonical-model/src/record-fact.js");
const record_hold_js_1 = require("../../packages/canonical-model/src/record-hold.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const guard_move_js_1 = require("../../packages/customization/src/guard-move.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const record_facts_setup_js_1 = require("../helpers/record-facts-setup.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const returned_unit_setup_js_1 = require("../helpers/returned-unit-setup.js");
const line_own_stages_js_1 = require("../helpers/line-own-stages.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const full = (0, record_facts_setup_js_1.composeFacts)();
const bare = (0, record_facts_setup_js_1.composeFacts)([record_facts_setup_js_1.visitsStep]);
const targets = (0, index_js_1.customizationTargets)((0, three_in_one_setup_js_1.normalized)(bare.authored));
const { job } = three_in_one_setup_js_1.TYPES;
const NS = 'northstar.app';
const stage = (local) => `${NS}:state.${record_facts_setup_js_1.VISIT}_${local}`;
const compiledOf = (of) => of.stateMachines.flatMap((machine) => machine.transitions.flatMap((t) => {
    const c = (0, move_condition_js_1.compiledMoveConditions)(of, machine, t);
    return c ? [{ id: String(t.transitionId), c }] : [];
}));
const member = (change) => {
    const result = (0, index_js_1.parseCustomizationPatch)(change);
    strict_1.default.ok(result.status === 'parsed', JSON.stringify(result).slice(0, 600));
    return result.patch;
};
const issues = (change) => {
    const result = (0, index_js_1.parseCustomizationPatch)(change);
    strict_1.default.equal(result.status, 'invalid');
    return result.issues;
};
const refusedBy = (change) => {
    const outcome = (0, apply_js_1.applyCustomizationPatches)(full.base, [
        ...bare.changes.map((one) => one.patch),
        member(change),
    ]);
    strict_1.default.notEqual(outcome.status, 'applied', 'the rule was accepted');
    return JSON.stringify(outcome);
};
async function assistant(input) {
    const answers = [
        { name: index_js_1.CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: ['guardMove'] } },
        { name: index_js_1.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    return (0, index_js_1.draftPatchFromRequest)({
        modelId: 'record-facts-scripted',
        next() {
            const answer = answers.shift();
            return Promise.resolve({
                text: '',
                toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
            });
        },
    }, 'Make the change the owner asked for', targets);
}
(0, node_test_1.default)('the five older facts compile to the bytes they had before the table', () => {
    const of = compiledOf((0, returned_unit_setup_js_1.composeReturnedUnit)().authored);
    strict_1.default.deepEqual([...new Set(of.flatMap((o) => o.c.map((c) => c.kind)))], ['notBooked', 'linkedIn', 'partsTaken', 'clocksStopped', 'linesIn']);
    // Taken from the merged base, before `record-fact.ts` existed.
    strict_1.default.equal((0, node_crypto_1.createHash)('sha256').update(JSON.stringify(of)).digest('hex'), '4af3996952bcb3a28831f01928e30c74be55b3c798b55ffb4bf25806e4831933', 'an old design compiles to other bytes');
});
(0, node_test_1.default)('lines with stages of their own are asked for those, as before a condition could look through a line', () => {
    for (const hireHasStages of [true, false]) {
        const { authored } = (0, three_in_one_setup_js_1.composeSteps)((0, line_own_stages_js_1.hireSteps)(hireHasStages));
        // Taken from 2d55460ef, before PARTS-BY-SECTION-1.
        strict_1.default.deepEqual(compiledOf(authored).flatMap((one) => one.c), [
            {
                kind: 'linkedHereIn',
                relationId: (0, three_in_one_setup_js_1.relation)('custom_hires_lines_machine'),
                sourceEntityId: (0, three_in_one_setup_js_1.entity)('custom_hires_lines'),
                sourceStateFieldId: `${NS}:derived_state_field.machine.custom_hires_lines`,
                stateIds: [`${NS}:state.custom_hires_lines_back`],
                whenNone: 'allow',
                readQueryId: `${NS}:query.custom_hires_lines_get`,
                otherwise: 'refuse',
            },
        ], 'an approved condition on the stage of a line compiles to other bytes');
        strict_1.default.ok(!(0, document_posting_engines_js_1.postingOperationReaderFloors)(authored).includes(line_stock_js_1.LINE_COST_OPERATION_READER), 'an old design asks for a newer reader');
    }
});
(0, node_test_1.default)('a release carries both new facts whole, on its own reader rung', () => {
    const { compiled } = (0, three_in_one_setup_js_1.companyInitial)(full);
    const text = compiled.application.artifacts
        .map((a) => Buffer.from(a.canonicalBytesBase64, 'base64').toString())
        .join('\n');
    // The compiled shapes, which only the operation catalog has.
    for (const compiledShape of [
        /"kind":"countedInFull"[^{}]*"remainingQueryId":/u,
        /"kind":"linkedHereIn"[^{}]*"sourceStateFieldId":/u,
    ])
        strict_1.default.ok(compiledShape.test(text), 'a condition was lost on the way into the release');
    const definition = (0, three_in_one_setup_js_1.normalized)(full.authored);
    for (const { c } of compiledOf(definition))
        strict_1.default.ok(move_condition_js_1.CompiledMoveConditions.safeParse(c).success);
    // Provisional numbers: GREEN-TAG-1's three stand above this one until the
    // join puts it on top, so the floor is asked for, not the number alone.
    strict_1.default.ok((0, move_condition_js_1.declaresRecordFacts)(definition));
    strict_1.default.ok(Math.max(...(0, document_posting_engines_js_1.postingOperationReaderFloors)(definition)) >=
        move_condition_js_1.RECORD_FACT_OPERATION_READER);
    strict_1.default.ok(!(0, move_condition_js_1.declaresRecordFacts)((0, three_in_one_setup_js_1.normalized)(bare.authored)), 'a design without the facts asks for a newer reader');
});
(0, node_test_1.default)('the form and the assistant draft the same two rules', async () => {
    const of = (type) => targets.guardMoves.find((t) => t.entityId === (0, three_in_one_setup_js_1.entity)(type));
    const html = (0, customize_screen_js_1.ownWorkForms)(of(job)).join('');
    strict_1.default.match(html, /Jobs waits for every Visits record/u);
    strict_1.default.match(html, /named only to a person who may read them/u);
    const same = async (rule, form, chosen) => {
        const target = targets.guardMoves.find((t) => t.entityId === rule.entity);
        strict_1.default.deepEqual((0, customize_screen_js_1.ownWorkSubmission)(target, form), rule.requires);
        const drawn = (0, customize_screen_js_1.ownWorkForms)(target).join('');
        for (const [name, value] of Object.entries(form))
            strict_1.default.ok(drawn.includes(value === 'on'
                ? `name="${name}"`
                : `name="${name}" value="${String(value)}"`), `no form offers ${name}`);
        const drafted = await assistant({
            kind: 'guardMove',
            entity: rule.entity,
            action: target.moves.find((m) => m.label === rule.action).operationId,
            ...chosen,
        });
        strict_1.default.ok('status' in drafted && drafted.status === 'parsed', JSON.stringify(drafted).slice(0, 600));
        strict_1.default.deepEqual(drafted.patch, member(rule));
    };
    await same(record_facts_setup_js_1.FACT_RULES.close, {
        requires: 'linkedHereIn',
        linkedHere: (0, three_in_one_setup_js_1.relation)(`${record_facts_setup_js_1.VISIT}_job`),
        [`stage:${stage('finished')}`]: 'on',
        [`stage:${stage('cancelled')}`]: 'on',
        whenNone: 'allow',
    }, {
        linkedHereIn: {
            link: (0, three_in_one_setup_js_1.relation)(`${record_facts_setup_js_1.VISIT}_job`),
            states: [stage('finished'), stage('cancelled')],
            whenNone: 'allow',
        },
    });
    await same(record_facts_setup_js_1.FACT_RULES.received, { requires: 'countedInFull', count: record_facts_setup_js_1.RECEIVED }, { countedInFull: record_facts_setup_js_1.RECEIVED });
    // Nothing chosen that is not on offer.
    for (const form of [
        { requires: 'linkedHereIn', linkedHere: (0, three_in_one_setup_js_1.relation)(`${record_facts_setup_js_1.VISIT}_job`) },
        { requires: 'linkedHereIn', linkedHere: 'northstar.app:relation.other' },
        { requires: 'countedInFull', count: record_facts_setup_js_1.RECEIVED },
    ])
        strict_1.default.equal((0, record_fact_forms_js_1.recordFactSubmission)(of(job), form), null);
    const unlisted = await assistant({
        kind: 'guardMove',
        entity: (0, three_in_one_setup_js_1.entity)(job),
        action: of(job).moves[0].operationId,
        countedInFull: record_facts_setup_js_1.RECEIVED,
    });
    strict_1.default.ok(!('status' in unlisted && unlisted.status === 'parsed'), 'the assistant drafted a count the record does not have');
});
(0, node_test_1.default)('the approver reads what each rule waits for, and who is told', () => {
    const lines = (0, guard_move_js_1.moveConditionLines)((0, three_in_one_setup_js_1.normalized)(bare.authored), (0, three_in_one_setup_js_1.normalized)(full.authored));
    const line = (start) => lines.filter((one) => start.test(one));
    strict_1.default.deepEqual(line(/^Close and Return unit to service on Jobs/u), [
        'Close and Return unit to service on Jobs is refused while a Visits record that links to it is not Finished or Cancelled. Which ones is told only to a person who may read them. A Jobs that no Visits record links to is not affected. An archived one is not looked at. With more than 500 that are not archived it is refused. This is looked at when the action is made: a Visits record can still be added or reopened afterwards.',
    ]);
    strict_1.default.deepEqual(line(/^Close on Purchase orders/u), [
        'Close on Purchase orders is refused while something on its Order lines is not yet counted by Goods receipts. What is left is named only to a person who may read all that decides it. For anybody else it counts as not finished, so they cannot do this. A Purchase orders without any line is refused too.',
    ]);
    strict_1.default.match(line(/^Send to repair on Fleet units/u).join(), /warns the person, who may still confirm, while a Jobs record that links to it is not Closed\./u);
});
(0, node_test_1.default)('a fact that cannot be asked is refused in words, and an unknown key at all', () => {
    const close = record_facts_setup_js_1.FACT_RULES.close;
    strict_1.default.match(refusedBy({
        ...close,
        requires: { ...close.requires, states: ['Paid'] },
    }), /Visits has no stage \\"Paid\\"\. Its stages are: Planned, Finished, Cancelled\./u);
    strict_1.default.match(refusedBy({
        ...close,
        requires: { ...close.requires, link: (0, three_in_one_setup_js_1.relation)(`${job}_fleet_unit`) },
    }), /No record type with stages links to Jobs/u);
    strict_1.default.match(refusedBy({ ...record_facts_setup_js_1.FACT_RULES.received, entity: (0, three_in_one_setup_js_1.entity)(job) }), /Nothing counts the lines of Jobs in that way\./u);
    strict_1.default.ok(issues({
        ...close,
        requires: { ...close.requires, cost: 'below' },
    }).some((one) => /[Uu]nrecognized key/u.test(one)));
    // No filter, paper or formula asks a fact.
    strict_1.default.equal(issues({
        kind: 'saveListView',
        filters: [{ kind: 'countedInFull', count: record_facts_setup_js_1.RECEIVED }],
    }).find((one) => one === index_js_1.RECORD_FACT_ELSEWHERE), index_js_1.RECORD_FACT_ELSEWHERE);
    // The compiler refuses what Customize would not have written.
    const bent = JSON.parse(JSON.stringify((0, three_in_one_setup_js_1.normalized)(full.authored)).replaceAll(`"measureId":"${record_facts_setup_js_1.RECEIVED}","otherwise"`, '"measureId":"northstar.app:measure.other","otherwise"'));
    const everyMachine = new Set(bent.stateMachines.map((m) => String(m.machineId)));
    strict_1.default.equal((0, move_condition_js_1.moveConditionProblem)(bent, everyMachine)?.subject, `${NS}:transition.${record_facts_setup_js_1.PURCHASE}_close`);
});
(0, node_test_1.default)('a job that waits for its visits, and visits that wait for the job, are refused together', () => {
    const back = member({
        kind: 'guardMove',
        entity: (0, three_in_one_setup_js_1.entity)(record_facts_setup_js_1.VISIT),
        action: 'Finish',
        requires: {
            kind: 'linkedIn',
            link: (0, three_in_one_setup_js_1.relation)(`${record_facts_setup_js_1.VISIT}_job`),
            states: ['Closed'],
        },
    });
    const strict = member({
        ...record_facts_setup_js_1.FACT_RULES.close,
        requires: { ...record_facts_setup_js_1.FACT_RULES.close.requires, states: ['Finished'] },
    });
    const outcome = (0, apply_js_1.applyCustomizationPatches)(full.base, [
        ...bare.changes.map((one) => one.patch),
        strict,
        back,
    ]);
    strict_1.default.match(outcome.status === 'applied'
        ? ((0, record_hold_js_1.mutualWaitProblem)(outcome.authored)?.rule ?? 'accepted')
        : JSON.stringify(outcome), /Neither could ever be done/u);
    strict_1.default.equal((0, record_hold_js_1.mutualWaitProblem)(full.authored), null);
    strict_1.default.equal(record_facts_setup_js_1.FACT_STEPS.length, 4);
});
/** What the owner reads when these changes come after the company's own. */
const after = (...changes) => (0, apply_js_1.applyCustomizationPatches)(full.base, [
    ...bare.changes.map((one) => one.patch),
    ...changes.map(member),
]);
const refusedAs = (outcome, why) => {
    strict_1.default.equal(outcome.status, 'refused', why);
    return outcome.message;
};
(0, node_test_1.default)('a recorded design in which many wait for themselves is applied again and compiled; the change that brings it is refused', () => {
    const chain = [
        ...bare.changes.map((one) => one.patch),
        member({
            kind: 'addLinkedStep',
            entity: (0, three_in_one_setup_js_1.entity)(record_facts_setup_js_1.VISIT),
            action: 'Finish',
            link: (0, three_in_one_setup_js_1.relation)(`${record_facts_setup_js_1.VISIT}_job`),
            operation: `${NS}:operation.${job}_action_close`,
        }),
        member({
            ...record_facts_setup_js_1.FACT_RULES.close,
            requires: { ...record_facts_setup_js_1.FACT_RULES.close.requires, states: ['Finished'] },
        }),
    ];
    const apply = (recorded) => (0, apply_js_1.applyCustomizationPatches)(full.base, chain, undefined, true, undefined, undefined, undefined, recorded);
    const saved = apply(false);
    strict_1.default.equal(saved.status, 'refused');
    strict_1.default.match(saved.message, /could ever do “Finish”/u);
    const again = apply(true);
    strict_1.default.ok(again.status === 'applied', `the company is locked out of Customize: ${JSON.stringify(again)}`);
    strict_1.default.deepEqual((0, record_hold_js_1.pairWaits)(again.authored), []);
    strict_1.default.equal((0, record_hold_js_1.mutualWaits)(again.authored).length, 1);
});
(0, node_test_1.default)('a job that waits for every visit, and a visit that closes the job, are refused in either order', async () => {
    const everyVisit = {
        ...record_facts_setup_js_1.FACT_RULES.close,
        requires: { ...record_facts_setup_js_1.FACT_RULES.close.requires, states: ['Finished'] },
    };
    const closes = {
        kind: 'addLinkedStep',
        entity: (0, three_in_one_setup_js_1.entity)(record_facts_setup_js_1.VISIT),
        action: 'Finish',
        link: (0, three_in_one_setup_js_1.relation)(`${record_facts_setup_js_1.VISIT}_job`),
        operation: `${NS}:operation.${job}_action_close`,
    };
    const why = 'two visits could never be finished, and it was accepted';
    const said = refusedAs(after(everyVisit, closes), why);
    strict_1.default.equal(said, '“Finish” on Visits also does “Close” on the linked Jobs, and “Close” on Jobs waits until every Visits record that links to it is Finished. With two open Visits records, neither could ever do “Finish”. Leave the linked step off and do “Close” by hand, or let the rule only warn if it is not live yet.');
    strict_1.default.equal(refusedAs(after(closes, everyVisit), why), said);
    // "Cancelled" ticked too does not finish either of them.
    strict_1.default.match(refusedAs(after(closes, record_facts_setup_js_1.FACT_RULES.close), why), /With two open Visits records, neither could ever do “Finish”/u);
    // A rule that only warns stops nobody.
    strict_1.default.equal(after(closes, { ...everyVisit, otherwise: 'warn' }).status, 'applied');
    // The form and the assistant write the same rule, so they read the same.
    const target = targets.guardMoves.find((t) => t.entityId === (0, three_in_one_setup_js_1.entity)(job));
    const formed = {
        kind: 'guardMove',
        entity: (0, three_in_one_setup_js_1.entity)(job),
        action: 'Close',
        requires: (0, customize_screen_js_1.ownWorkSubmission)(target, {
            requires: 'linkedHereIn',
            linkedHere: (0, three_in_one_setup_js_1.relation)(`${record_facts_setup_js_1.VISIT}_job`),
            [`stage:${stage('finished')}`]: 'on',
            whenNone: 'allow',
        }),
    };
    strict_1.default.equal(refusedAs(after(closes, formed), why), said);
    const drafted = await assistant({
        kind: 'guardMove',
        entity: (0, three_in_one_setup_js_1.entity)(job),
        action: target.moves.find((m) => m.label === 'Close').operationId,
        linkedHereIn: {
            link: (0, three_in_one_setup_js_1.relation)(`${record_facts_setup_js_1.VISIT}_job`),
            states: [stage('finished')],
            whenNone: 'allow',
        },
    });
    strict_1.default.ok('status' in drafted && drafted.status === 'parsed');
    strict_1.default.equal(refusedAs(after(closes, drafted.patch), why), said);
    // The compiler, whatever wrote the design.
    const stepped = after(closes);
    const ruled = after(everyVisit);
    strict_1.default.ok(stepped.status === 'applied' && ruled.status === 'applied');
    const tampered = structuredClone(stepped.authored);
    const machineOf = (of) => of.stateMachines.find((m) => String(m.machineId).endsWith(`machine.${job}`));
    for (const move of machineOf(tampered).transitions) {
        const conditions = machineOf(ruled.authored).transitions.find((one) => one.transitionId === move.transitionId)?.conditions;
        if (conditions)
            move.conditions = conditions;
    }
    tampered.package = full.base.package;
    strict_1.default.match((0, record_hold_js_1.mutualWaitProblem)(tampered)?.rule ?? 'accepted', /neither could ever do “Finish”/u);
    // BATCH-262: it is asked of the change that is saved. The compiler judges
    // recorded changes at every compile, and one of those locks nobody out.
    strict_1.default.doesNotThrow(() => (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), tampered, (0, apply_js_1.customPermissionBindings)(tampered)));
});
/** A record type with stages of its own, for the designs of review round 2. */
const staged = (label, states, moves, links = []) => [
    (0, three_in_one_setup_js_1.recordType)(label, [{ label: 'Name', type: 'text', required: true }]),
    ...links,
    {
        kind: 'declareLifecycle',
        entity: (0, three_in_one_setup_js_1.entity)(`custom_${label.toLowerCase()}`),
        initial: states[0],
        states: states.map((state) => ({ label: state })),
        transitions: moves.map(([name, from, to, cancels]) => ({
            label: name,
            from,
            to,
            ...(cancels ? { cancels: true } : {}),
        })),
    },
];
const action = (of, name) => `${NS}:operation.${of}_action_${name}`;
(0, node_test_1.default)('a stage that is come out of again does not help two begun visits to finish', () => {
    const calls = (again) => staged('Calls', ['Planned', 'Started', 'Finished', 'Cancelled'], [
        ['Start', 'Planned', 'Started'],
        ['Finish', 'Started', 'Finished'],
        ['Cancel', 'Planned', 'Cancelled', true],
        ['Call off', 'Started', 'Cancelled', true],
        ...(again ? [['Plan again', 'Cancelled', 'Planned']] : []),
    ], [(0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)('custom_calls'), 'Job', (0, three_in_one_setup_js_1.entity)(job))]);
    const rule = {
        kind: 'guardMove',
        entity: (0, three_in_one_setup_js_1.entity)(job),
        action: 'Close',
        requires: {
            kind: 'linkedHereIn',
            link: (0, three_in_one_setup_js_1.relation)('custom_calls_job'),
            states: ['Finished', 'Cancelled'],
            whenNone: 'allow',
        },
    };
    const closes = {
        kind: 'addLinkedStep',
        entity: (0, three_in_one_setup_js_1.entity)('custom_calls'),
        action: 'Finish',
        link: (0, three_in_one_setup_js_1.relation)('custom_calls_job'),
        operation: action(job, 'close'),
    };
    const why = 'two begun visits could never be finished, because one can be planned again';
    for (const again of [true, false])
        for (const order of [
            [rule, closes],
            [closes, rule],
        ])
            strict_1.default.match(refusedAs(after(...calls(again), ...order), why), /^“Finish” on Calls also does “Close” on the linked Jobs, and “Close” on Jobs waits until every Calls record that links to it is Finished or Cancelled\. With two open Calls records, neither could ever do “Finish”\./u);
    for (const one of [
        [rule],
        [closes],
        [closes, { ...rule, otherwise: 'warn' }],
    ])
        strict_1.default.equal(after(...calls(true), ...one).status, 'applied');
});
(0, node_test_1.default)('a machine that goes round, free, in repair and free again, does not help two begun repairs', () => {
    const fixes = (0, three_in_one_setup_js_1.relation)('custom_fixes_machine');
    const design = [
        ...staged('Machines', ['Free', 'In repair'], [
            ['Take in', 'Free', 'In repair'],
            ['Give back', 'In repair', 'Free'],
        ]),
        ...staged('Fixes', ['Planned', 'Begun', 'Closed'], [
            ['Begin', 'Planned', 'Begun'],
            ['Close', 'Begun', 'Closed'],
        ], [(0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)('custom_fixes'), 'Machine', (0, three_in_one_setup_js_1.entity)('custom_machines'))]),
    ];
    const step = (own, does) => ({
        kind: 'addLinkedStep',
        entity: (0, three_in_one_setup_js_1.entity)('custom_fixes'),
        action: own,
        link: fixes,
        operation: action('custom_machines', does),
    });
    const [begin, close] = [step('Begin', 'take_in'), step('Close', 'give_back')];
    const rule = (...states) => ({
        kind: 'guardMove',
        entity: (0, three_in_one_setup_js_1.entity)('custom_machines'),
        action: 'Give back',
        requires: {
            kind: 'linkedHereIn',
            link: fixes,
            states,
            whenNone: 'allow',
        },
    });
    const why = 'two begun repairs of one machine could never be closed';
    for (const all of [rule('Closed'), rule('Planned', 'Closed')])
        for (const order of [
            [begin, close, all],
            [all, begin, close],
            [begin, all, close],
        ])
            strict_1.default.match(refusedAs(after(...design, ...order), why), /^“Close” on Fixes also does “Give back” on the linked Machines, and “Give back” on Machines waits until every Fixes record that links to it is (?:Planned or )?Closed\. With two open Fixes records, neither could ever do “Close”\./u);
    // The last repair is closed, and then somebody gives the machine back.
    strict_1.default.equal(after(...design, begin, rule('Planned', 'Closed')).status, 'applied');
});
/** Every order in which these can be sent. */
const orders = (of) => of.length < 2
    ? [[...of]]
    : of.flatMap((one, i) => orders([...of.slice(0, i), ...of.slice(i + 1)]).map((rest) => [
        one,
        ...rest,
    ]));
/** The same changes on a design that is applied once. */
const onto = (...design) => {
    const start = after(...design);
    strict_1.default.ok(start.status === 'applied');
    return (rules) => (0, apply_js_1.applyCustomizationPatches)(start.authored, rules.map(member));
};
/** Saved one after another, as a person does: the first that is refused, or
 * the last. What was so before a change is not held against it. */
const inTurn = (sent, order) => {
    for (let saved = 1; saved < order.length; saved += 1) {
        const outcome = sent(order.slice(0, saved));
        if (outcome.status !== 'applied')
            return outcome;
    }
    return sent(order);
};
(0, node_test_1.default)('a rule on the action itself does not hide that two can never finish', () => {
    const why = 'nobody could ever finish one of two, and it was accepted';
    const cases = {
        // Pay the bill, and its order is closed; only while the order is open.
        Bills: {
            one: 'Orders',
            many: ['Draft', 'Paid'],
            moves: [
                ['Close', 'Open', 'Closed'],
                ['Reopen', 'Closed', 'Open'],
            ],
            does: ['Pay', 'close', 'Open'],
            waits: ['Close', 'Paid'],
            to: 'Open',
        },
        Deliveries: {
            one: 'Orders',
            many: ['Planned', 'Delivered'],
            moves: [
                ['Pack', 'Open', 'Packed'],
                ['Complete', 'Packed', 'Complete'],
            ],
            does: ['Deliver', 'complete', 'Packed'],
            waits: ['Complete', 'Delivered'],
            to: 'Open',
        },
        Repairs: {
            one: 'Machines',
            many: ['Begun', 'Finished'],
            moves: [
                ['Take in', 'Free', 'In shop'],
                ['Give back', 'In shop', 'Free'],
            ],
            does: ['Finish', 'give_back', 'In shop'],
            waits: ['Give back', 'Finished'],
            to: 'Free',
        },
    };
    for (const [label, { one, many, moves, does, waits, to }] of Object.entries(cases)) {
        const [of, whole] = [
            `custom_${label.toLowerCase()}`,
            `custom_${one.toLowerCase()}`,
        ];
        const by = (0, three_in_one_setup_js_1.relation)(`${of}_${one.toLowerCase()}`);
        const design = [
            ...staged(one, [...new Set([to, ...moves.flatMap(([, a, b]) => [a, b])])], moves),
            ...staged(label, many, [[does[0], many[0], many[1]]], [(0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)(of), one, (0, three_in_one_setup_js_1.entity)(whole))]),
        ];
        const sent = onto(...design);
        const step = {
            kind: 'addLinkedStep',
            entity: (0, three_in_one_setup_js_1.entity)(of),
            action: does[0],
            link: by,
            operation: action(whole, does[1]),
        };
        const every = {
            kind: 'guardMove',
            entity: (0, three_in_one_setup_js_1.entity)(whole),
            action: waits[0],
            requires: {
                kind: 'linkedHereIn',
                link: by,
                states: [waits[1]],
                whenNone: 'allow',
            },
        };
        const only = (empty = {}) => ({
            kind: 'guardMove',
            entity: (0, three_in_one_setup_js_1.entity)(of),
            action: does[0],
            requires: { kind: 'linkedIn', link: by, states: [does[2]], ...empty },
        });
        for (const own of [only(), only({ whenEmpty: 'allow' })])
            for (const order of orders([step, every, own]))
                strict_1.default.match(refusedAs(inTurn(sent, order), `${label}: ${why}`), new RegExp(`neither could ever do “${does[0]}”`, 'u'));
        // Beside only one of the other two it stays allowed.
        for (const two of [
            [step, only()],
            [every, only()],
        ])
            strict_1.default.equal(sent(two).status, 'applied', label);
    }
    // The visits of a job, with the company's own types.
    const visits = [
        {
            kind: 'addLinkedStep',
            entity: (0, three_in_one_setup_js_1.entity)(record_facts_setup_js_1.VISIT),
            action: 'Finish',
            link: (0, three_in_one_setup_js_1.relation)(`${record_facts_setup_js_1.VISIT}_job`),
            operation: action(job, 'close'),
        },
        {
            ...record_facts_setup_js_1.FACT_RULES.close,
            requires: { ...record_facts_setup_js_1.FACT_RULES.close.requires, states: ['Finished'] },
        },
        {
            kind: 'guardMove',
            entity: (0, three_in_one_setup_js_1.entity)(record_facts_setup_js_1.VISIT),
            action: 'Finish',
            requires: {
                kind: 'linkedIn',
                link: (0, three_in_one_setup_js_1.relation)(`${record_facts_setup_js_1.VISIT}_job`),
                states: ['Open'],
            },
        },
    ];
    const visited = onto();
    for (const order of orders(visits))
        strict_1.default.match(refusedAs(inTurn(visited, order), `Visits: ${why}`), /“Finish” on Visits also does “Close” on the linked Jobs, .*neither could ever do “Finish”/u);
    // A whole and its parts, of one type.
    const by = (0, three_in_one_setup_js_1.relation)('custom_works_part_of');
    const works = [
        ...staged('Works', ['New', 'Running', 'Finished'], [
            ['Start', 'New', 'Running'],
            ['Finish', 'Running', 'Finished'],
        ]),
        (0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)('custom_works'), 'Part of', (0, three_in_one_setup_js_1.entity)('custom_works'), false),
    ];
    const guard = (requires) => ({
        kind: 'guardMove',
        entity: (0, three_in_one_setup_js_1.entity)('custom_works'),
        action: 'Finish',
        requires: { link: by, ...requires },
    });
    const parts = [
        {
            kind: 'addLinkedStep',
            entity: (0, three_in_one_setup_js_1.entity)('custom_works'),
            action: 'Finish',
            link: by,
            operation: action('custom_works', 'finish'),
        },
        guard({ kind: 'linkedHereIn', states: ['Finished'], whenNone: 'allow' }),
        guard({ kind: 'linkedIn', states: ['Running'], whenEmpty: 'allow' }),
    ];
    const worked = onto(...works);
    for (const order of orders(parts))
        strict_1.default.match(refusedAs(inTurn(worked, order), `Works: ${why}`), /neither could ever do “Finish”/u);
});
(0, node_test_1.default)('a whole that waits for its parts and parts that wait for the whole are refused in either order', () => {
    const partOf = (0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)(job), 'Part of', (0, three_in_one_setup_js_1.entity)(job), false);
    const down = {
        kind: 'guardMove',
        entity: (0, three_in_one_setup_js_1.entity)(job),
        action: 'Close',
        requires: {
            kind: 'linkedHereIn',
            link: (0, three_in_one_setup_js_1.relation)(`${job}_part_of`),
            states: ['Closed'],
            whenNone: 'allow',
        },
    };
    const up = {
        ...down,
        requires: {
            kind: 'linkedIn',
            link: (0, three_in_one_setup_js_1.relation)(`${job}_part_of`),
            states: ['Closed'],
            whenEmpty: 'allow',
        },
    };
    const why = 'a part and its whole wait for each other, and it was accepted';
    const said = refusedAs(after(partOf, down, up), why);
    strict_1.default.match(said, /^“Close” on Jobs waits until the linked Jobs is Closed\. “Close” on Jobs waits until every Jobs record that links to it is Closed\. Neither could ever be done\./u);
    strict_1.default.equal(refusedAs(after(partOf, up, down), why), said);
    for (const one of [[down], [up], [down, { ...up, otherwise: 'warn' }]])
        strict_1.default.equal(after(partOf, ...one).status, 'applied');
});
(0, node_test_1.default)('what is left to take rests on the lines of a return too, where it has any', () => {
    const read = (of) => ({
        queryId: `${of}_get`,
        queryType: 'get',
        tier: 'q0',
        sourceEntityId: of,
    });
    const reads = (lines) => (0, record_fact_js_1.partsReads)('t:take', {
        operations: [
            {
                operationId: 't:take',
                lineStock: {
                    host: { entity: 't:job', lineEntity: 't:job_lines' },
                    slip: { issueOperation: 't:issue' },
                    return: { returnOperation: 't:back' },
                },
            },
            {
                operationId: 't:issue',
                documentPosting: { header: { entity: 't:slip' } },
            },
            {
                operationId: 't:back',
                documentPosting: { header: { entity: 't:return' }, lines },
            },
        ],
        queries: [
            't:job_lines',
            't:slip',
            't:slip_lines',
            't:return',
            't:return_lines',
        ].map(read),
    }).figure?.map((one) => one.of);
    const whole = ['t:job_lines', 't:slip', 't:slip_lines', 't:return'];
    strict_1.default.deepEqual(reads(undefined), whole);
    strict_1.default.deepEqual(reads({ relation: 't:of' }), [...whole, 't:return_lines'], 'a figure that rests on return lines is told without the right to read them');
});
