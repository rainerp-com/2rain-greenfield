"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOOKING-EDGES-1, review round 1 (B1): the order in which an owner makes two
 * changes decides nothing. A rule on a move and a linked step on the same move
 * give one design; a step taken off leaves the rule; and a design in which two
 * records wait for each other is refused when drafted and when compiled.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const move_condition_js_1 = require("../../packages/canonical-model/src/move-condition.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const linked_step_js_2 = require("../../packages/customization/src/linked-step.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const guard_move_js_1 = require("../../packages/customization/src/guard-move.js");
const posting_rule_js_1 = require("../../packages/canonical-model/src/posting-rule.js");
const normalize_js_1 = require("../../packages/canonical-model/src/normalize.js");
const progress_js_1 = require("../../packages/canonical-model/src/progress.js");
const linked_step_admission_js_1 = require("../../packages/compiler/src/linked-step-admission.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const older_designs_js_1 = require("../helpers/older-designs.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const NS = 'northstar.app';
// Read inside each test: a design that cannot be made is that test's failure.
const composed = three_in_one_setup_js_1.composeThreeInOne;
const chain = () => composed().changes.map((change) => change.patch);
const apply = (...more) => (0, apply_js_1.applyCustomizationPatches)(composed().base, [
    ...chain(),
    ...more,
]);
const authored = (outcome) => {
    strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome).slice(0, 400));
    return outcome.authored;
};
const JOB = `${NS}:entity.${three_in_one_setup_js_1.TYPES.job}`;
const UNIT = `${NS}:entity.${three_in_one_setup_js_1.TYPES.unit}`;
const UNIT_LINK = `${NS}:relation.${three_in_one_setup_js_1.TYPES.job}_fleet_unit`;
/** Every job move, with what it still waits for once compiled. */
const waitsOf = (of) => {
    const machine = of.stateMachines.find((m) => m.entity.targetId === JOB);
    return Object.fromEntries(machine.transitions.map((t) => [
        t.label,
        (0, move_condition_js_1.compiledMoveConditions)(of, machine, t)?.length ?? 0,
    ]));
};
const placed = (name) => composed().changes.findIndex((change) => change.name === name);
const RULE_AT = () => placed('A job does not close while its unit is in repair');
const STEP_AT = () => placed('Take unit in moves the unit too');
const GIVE = 'Return unit to service';
const closeRule = () => chain()[RULE_AT()];
/** The same changes, with this rule before the two linked steps. */
const ruleFirst = (rule) => {
    const rest = chain().filter((_, index) => index !== RULE_AT());
    return (0, apply_js_1.applyCustomizationPatches)(composed().base, [
        ...rest.slice(0, STEP_AT()),
        rule,
        ...rest.slice(STEP_AT()),
    ]);
};
(0, node_test_1.default)('a rule on a move and a linked step on it give the same design, whichever came first', () => {
    const first = authored(ruleFirst(closeRule()));
    strict_1.default.equal(waitsOf(first)[GIVE], 0, 'the job waits for the unit it alone can bring back');
    strict_1.default.deepEqual(waitsOf(first), waitsOf(composed().authored));
    strict_1.default.deepEqual(waitsOf(first), {
        Open: 0,
        Close: 1,
        Cancel: 0,
        'Take unit in': 0,
        [GIVE]: 0,
    });
    strict_1.default.deepEqual(first.stateMachines, composed().authored.stateMachines);
});
(0, node_test_1.default)('taking the step off keeps the owner’s rule on that move, and says so', () => {
    const off = authored(apply({ kind: 'addLinkedStep', entity: JOB, action: GIVE, remove: true }));
    strict_1.default.equal(waitsOf(off)[GIVE], 1, 'the rule was dropped with the step: the job closes while its unit is in repair');
    strict_1.default.deepEqual((0, guard_move_js_1.moveConditionLines)(composed().authored, off), [
        `Close and ${GIVE} on Jobs is refused while the linked Fleet units is not Available. A Jobs that links to none is not affected.`,
    ]);
    const without = authored((0, apply_js_1.applyCustomizationPatches)(composed().base, chain().slice(0, RULE_AT())));
    strict_1.default.deepEqual((0, guard_move_js_1.moveConditionLines)(without, composed().authored), [
        `Close on Jobs is refused while the linked Fleet units is not Available. A Jobs that links to none is not affected. ${GIVE} on Jobs does not wait: its own linked step makes the Fleet units Available, unless another record still holds it. If that step is taken off, it waits too.`,
    ]);
});
(0, node_test_1.default)('a rule that stops the giving-back move itself is refused in either order, naming both changes', () => {
    const always = {
        kind: 'guardMove',
        entity: JOB,
        action: 'Close',
        requires: { kind: 'linkedIn', link: UNIT_LINK, states: ['Available'] },
    };
    const said = (outcome) => {
        strict_1.default.equal(outcome.status, 'refused', 'a dead end was accepted');
        return outcome.message;
    };
    const after = said(apply(always));
    // The rule first: the change that says a unit in repair cannot be booked
    // completes the dead end, and is the one refused.
    const steps = chain().slice(STEP_AT(), placed('A unit in repair cannot be booked') + 1);
    const before = chain().slice(0, STEP_AT());
    strict_1.default.equal(said((0, apply_js_1.applyCustomizationPatches)(composed().base, [...before, always, ...steps])), after);
    strict_1.default.equal(after, `“${GIVE}” on Jobs waits until the linked Fleet units is Available, but the linked step of “${GIVE}” on Jobs is what lets the Fleet units go from In repair. Neither could ever be done. Make the rule leave out a record with no Fleet units linked: then it does not stop the action that brings the Fleet units there itself. If that rule is live already, leave the linked step off “${GIVE}” instead.`);
});
/** A dead end as it would stand, had nobody looked when it was drafted: the
 * older kind of rule on Return itself, or a new one on an earlier action. */
const deadEnd = (rule) => {
    if (rule === 'older') {
        const tampered = structuredClone(composed().authored);
        tampered.formulaRules = authored((0, apply_js_1.applyCustomizationPatches)(composed().base, [
            ...chain().slice(0, STEP_AT()),
            {
                kind: 'guardMove',
                entity: JOB,
                action: 'Close',
                requires: {
                    kind: 'linkedIn',
                    link: UNIT_LINK,
                    states: ['Available'],
                },
            },
        ])).formulaRules;
        return tampered;
    }
    const step = { kind: 'addLinkedStep', entity: JOB };
    const tampered = authored(apply({
        kind: 'extendLifecycle',
        entity: JOB,
        states: [{ label: 'Ready', role: 'inProgress' }],
        transitions: [
            { label: 'Mark ready', from: 'Unit in repair', to: 'Ready' },
            { label: 'Return later', from: 'Ready', to: 'Closed' },
        ],
    }, { ...step, action: GIVE, remove: true }, {
        ...step,
        action: 'Return later',
        link: UNIT_LINK,
        operation: `${NS}:operation.${three_in_one_setup_js_1.TYPES.unit}_action_back_in_service`,
    }));
    const moves = tampered.stateMachines.find((m) => m.entity.targetId === JOB).transitions;
    const of = (label) => moves.find((one) => one.label === label);
    strict_1.default.ok(of('Close').conditions);
    of('Mark ready').conditions = structuredClone(of('Close').conditions);
    tampered.package = composed().base.package;
    return tampered;
};
const compile = (design) => () => (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), design, (0, apply_js_1.customPermissionBindings)(design));
(0, node_test_1.default)('the compiler refuses the dead end too, whatever wrote it; one that could be live before is not in the way of other changes', () => {
    strict_1.default.throws(compile(deadEnd('newer')), /waits until the linked Fleet units is Available, but the linked step of “Return later” on Jobs/u, 'the compiler accepted a design in which two records wait for each other');
    // Only the older kind of rule waits: a company may have it live, from
    // before a record had its unit, and every change compiles its whole design.
    const older = deadEnd('older');
    strict_1.default.doesNotThrow(compile(older), 'a live design blocks every other change');
    const base = { ...older, package: composed().base.package };
    const other = (0, apply_js_1.applyCustomizationPatches)(base, [
        {
            kind: 'addField',
            entity: `${NS}:entity.${three_in_one_setup_js_1.TYPES.unit}`,
            field: { label: 'Colour', type: 'text' },
        },
    ]);
    strict_1.default.equal(other.status, 'applied', `a live design blocks every other change: ${JSON.stringify(other).slice(0, 300)}`);
});
(0, node_test_1.default)('no design is refused because of who has a unit: a plain undo is accepted, and has nothing', () => {
    authored(apply({
        kind: 'extendLifecycle',
        entity: JOB,
        states: [],
        transitions: [
            { label: 'Repair again', from: 'Closed', to: 'Unit in repair' },
        ],
    }));
});
(0, node_test_1.default)('a move the runtime does in place of a step’s own is one the compiler admits, and the other way round', () => {
    // With a line table that moves, beside the company's own types.
    const lines = `${NS}:entity.${three_in_one_setup_js_1.TYPES.rental}_lines`;
    const design = authored(apply({
        kind: 'addLineTable',
        entity: `${NS}:entity.${three_in_one_setup_js_1.TYPES.rental}`,
        label: 'Machines',
        fields: [{ label: 'Note', type: 'text' }],
    }, {
        kind: 'declareLifecycle',
        entity: lines,
        initial: 'Planned',
        states: [
            { label: 'Planned', role: 'draft' },
            { label: 'With customer', role: 'inProgress' },
        ],
        transitions: [
            { label: 'Hand over', from: 'Planned', to: 'With customer' },
        ],
    }));
    // Installed as the application's own release, as the company itself is.
    design.package = composed().base.package;
    const app = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), design, (0, apply_js_1.customPermissionBindings)(design)).applications.at(-1);
    const payload = app.artifacts
        .map(({ canonicalBytesBase64: bytes }) => Buffer.from(bytes, 'base64').toString('utf8'))
        .find((text) => text.includes('"kind":"operationCatalogPayload"'));
    const catalog = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(JSON.parse(payload));
    // As the compiler reads it: normalized, with its own list of the moves
    // that record progress.
    const read = (0, normalize_js_1.normalizeApplicationPackage)(design);
    const progress = (0, progress_js_1.bindProgress)(read);
    strict_1.default.equal(progress.status, 'bound');
    const recording = new Set(progress.status === 'bound' ? progress.operations.keys() : []);
    const NEEDS_STORAGE = 'A linked step needs stored record types.';
    /** What the compiler says of a step that does this move, up to the rules
     * about company and ownership, which the two moves of one type share. */
    const compiler = (operationId, type, extra = {}, records = recording.has(operationId)) => {
        const revision = {
            ...read,
            stateMachines: [
                ...read.stateMachines,
                {
                    entity: { targetId: 't:entity.holder' },
                    transitions: [
                        {
                            transitionId: 't:transition.holder',
                            linkedSteps: [
                                {
                                    stepId: 't:step.holder',
                                    operationKind: 'move',
                                    operationId,
                                    relationId: 't:relation.holder',
                                },
                            ],
                        },
                    ],
                },
            ],
            relations: [
                ...read.relations,
                {
                    relationId: 't:relation.holder',
                    ownership: 'reference',
                    sourceEntity: { targetId: 't:entity.holder' },
                    targetEntity: { targetId: type },
                },
            ],
            operations: [
                ...read.operations.map((one) => one.operationId === operationId ? { ...one, ...extra } : one),
                {
                    operationId: 't:operation.holder',
                    confirmation: 'humanRequired',
                    effect: {
                        kind: 'transitionStateEffect',
                        transition: { targetId: 't:transition.holder' },
                    },
                },
            ],
        };
        const rule = (0, linked_step_admission_js_1.linkedStepProblem)(revision, undefined, {
            progressOperationIds: new Set(records ? [operationId] : []),
            revision,
        })?.rule;
        // One that waits for an approval is admitted as a step of its own, whose
        // review asks for it; in place of another it is left to a person.
        return (0, linked_step_js_1.linkableMove)(revision, operationId, type)?.needsApproval
            ? 'needs an approval'
            : rule === NEEDS_STORAGE
                ? null
                : (rule ?? 'no answer');
    };
    let admitted = 0;
    let refused = 0;
    for (const operation of catalog) {
        if (operation.lifecycle !== 'active' ||
            operation.effect.kind !== 'transitionStateEffect')
            continue;
        const rule = compiler(operation.operationId, operation.effect.entity.targetId);
        if (
        // Asked where the step runs (`linkedMoveBypassesRule`), of every way.
        rule === posting_rule_js_1.POSTING_RULE_LINKED_STEP_REFUSAL ||
            // True of the whole type, so of the step's own move before this one.
            rule?.includes('customers sign or decide'))
            continue;
        strict_1.default.equal((0, semantic_operation_gateway_js_1.ordinaryMove)(operation), rule === null, `${operation.operationId}: the compiler says ${String(rule)}`);
        if (rule === null)
            admitted += 1;
        else
            refused += 1;
    }
    strict_1.default.ok(admitted > 3 && refused > 3, `${admitted} and ${refused}`);
    // What the company has none of: each binding, on a move both admit.
    const unit = `${NS}:entity.${three_in_one_setup_js_1.TYPES.unit}`;
    const plain = catalog.find((one) => one.operationId.endsWith(`${three_in_one_setup_js_1.TYPES.unit}_action_back_in_service`));
    const both = (extra, records = false) => [
        (0, semantic_operation_gateway_js_1.ordinaryMove)({
            ...plain,
            ...extra,
            ...(records ? { progress: {} } : {}),
        }),
        compiler(plain.operationId, unit, extra, records) === null,
    ];
    strict_1.default.deepEqual(both({}), [true, true]);
    strict_1.default.deepEqual(both({}, true), [false, false]);
    for (const key of [
        'booking',
        'changeApproval',
        'custody',
        'documentPosting',
        'stagedChangeWriter',
        'stockBinding',
    ])
        strict_1.default.deepEqual(both({ [key]: {} }), [false, false], key);
    strict_1.default.deepEqual(both({ confirmation: 'none' }), [false, false]);
});
/** The company with a stage in which a unit waits for its repair, and a job
 * that fetches it from there: the step first, then the list. */
const NEEDS = 'Needs repair';
const FETCHING = [
    {
        kind: 'extendLifecycle',
        entity: UNIT,
        states: [{ label: NEEDS, role: 'attention' }],
        transitions: [
            { label: 'Report a fault', from: 'Available', to: NEEDS },
            { label: 'Fetch for repair', from: NEEDS, to: 'In repair' },
        ],
    },
    {
        kind: 'extendLifecycle',
        entity: JOB,
        states: [{ label: 'Fetched', role: 'inProgress' }],
        transitions: [
            { label: 'Fetch unit', from: 'Open', to: 'Fetched' },
            { label: 'Bring back', from: 'Fetched', to: 'Closed' },
        ],
    },
    step('Bring back', 'back_in_service'),
];
function step(action, move, keeps = false) {
    return {
        kind: 'addLinkedStep',
        entity: JOB,
        action,
        link: UNIT_LINK,
        operation: `${NS}:operation.${three_in_one_setup_js_1.TYPES.unit}_action_${move}`,
        ...(keeps ? { keeps: true } : {}),
    };
}
const stage = (local) => `${NS}:state.${three_in_one_setup_js_1.TYPES.unit}_${local}`;
const LIST = ['needs_repair', 'in_repair'].map(stage);
/** The list the company has now, exchanged for this one. */
const list = (of, values, steps) => {
    const offers = (0, booking_rules_js_1.bookingRuleTargets)(of);
    const { fieldId } = offers.blocks.find((b) => b.resourceEntity === UNIT)
        .current.predicate;
    return {
        kind: 'changeSet',
        patches: (0, booking_rules_js_1.draftResourceStatusChange)(offers, UNIT, { fieldId, values: [...values] }, steps),
    };
};
/** As a change that is being saved, not one that is replayed. */
const save = (...more) => (0, apply_js_1.applyCustomizationPatches)(composed().base, [...chain(), ...more], undefined, true);
/** As the service applies recorded changes before every save: each one in its
 * turn the last, with the link check on, and told that it is recorded. */
const replayed = (...more) => {
    const patches = [...chain(), ...more];
    const { base } = composed();
    const applier = (0, apply_js_1.createChainApplier)();
    let last;
    for (let length = 1; length <= patches.length; length += 1) {
        last = (0, apply_js_1.applyCustomizationPatches)(base, patches.slice(0, length), undefined, true, undefined, applier, undefined, true);
        if (last.status !== 'applied')
            return last;
    }
    return last;
};
const stepsOf = (of) => of.stateMachines.find((m) => m.entity.targetId === JOB)
    .transitions.map((t) => [t.label, t.linkedSteps ?? null]);
const reads = (from, to) => {
    const [a, b] = [from, to].map((of) => (0, normalize_js_1.normalizeApplicationPackage)(structuredClone({ ...of, package: composed().base.package })));
    return (0, render_js_1.renderReleaseDiff)({
        diff: { changes: (0, index_js_1.diffSemanticModels)(a, b) },
        from: a,
        storage: [],
        to: b,
    }).text;
};
(0, node_test_1.default)('the stages that stop bookings and a step between them give the same design in either order, with the owner’s answer', () => {
    for (const keeps of [true, false]) {
        const answer = [
            { entity: JOB, action: 'Fetch unit', link: UNIT_LINK, keeps },
        ];
        const stepFirst = authored(apply(...FETCHING, step('Fetch unit', 'fetch_for_repair')));
        const listLast = authored(save(...FETCHING, step('Fetch unit', 'fetch_for_repair'), list(stepFirst, LIST, answer)));
        const before = authored(apply(...FETCHING));
        const listFirst = authored(save(...FETCHING, list(before, LIST), step('Fetch unit', 'fetch_for_repair', keeps)));
        strict_1.default.deepEqual(stepsOf(listLast), stepsOf(listFirst), 'the order of two changes decides whether a repair has its unit');
        strict_1.default.equal((0, linked_step_js_2.liveMoveSteps)(listLast).find((s) => s.action === 'Fetch unit').keeps, keeps);
        // The approver reads the job, its action and the answer.
        const told = reads(stepFirst, listLast);
        strict_1.default.ok(told.includes(`“Fetch unit” on Jobs (it also does “Fetch for repair” on the Fleet units): ${keeps
            ? 'After this the jobs still has the fleet units: the fleet units cannot be booked until the jobs lets it go.'
            : 'After this the jobs no longer has the fleet units: it passes it on as it stands, for whoever may bring it back.'} This counts from the next time somebody does it.`), `the approver does not read what the list changes: ${told}`);
        // Steps the list does not touch are not named.
        strict_1.default.doesNotMatch(told, /“Bring back” on Jobs/u);
        // A plan or another list later carries the answer on, and it can be changed.
        const kept = (0, booking_rules_js_1.draftResourceStatusChange)((0, booking_rules_js_1.bookingRuleTargets)(listLast), UNIT, {
            fieldId: (0, booking_rules_js_1.bookingRuleTargets)(listLast).blocks[0].current
                .predicate.fieldId,
            values: LIST,
        });
        strict_1.default.deepEqual(kept.at(-1).choices?.steps, answer);
        // Taken off the list again, the job takes the unit by itself, and the
        // approver reads that too.
        const narrower = authored(save(...FETCHING, step('Fetch unit', 'fetch_for_repair'), list(stepFirst, LIST, answer), list(listLast, [stage('in_repair')])));
        strict_1.default.match(reads(listLast, narrower), /“Fetch unit” on Jobs \(it also does “Fetch for repair” on the Fleet units\): it now takes the fleet units, which cannot be booked until the jobs lets it go\./u);
    }
});
(0, node_test_1.default)('a list that leaves the meaning of a step in use open is refused by name, whoever wrote it; a live one is in nobody’s way', () => {
    const inUse = [...FETCHING, step('Fetch unit', 'fetch_for_repair')];
    const now = authored(apply(...inUse));
    const said = /“Fetch unit” on Jobs \(it also does “Fetch for repair” on the Fleet units\)\. It goes between two stages in which Fleet units cannot be booked\. Say yes or no for it\. After this, does this record still have the Fleet units\?/u;
    strict_1.default.throws(() => list(now, LIST), said);
    // Written past the form and the assistant: refused where it is saved.
    const answered = list(now, LIST, [
        { entity: JOB, action: 'Fetch unit', link: UNIT_LINK, keeps: true },
    ]);
    const silent = structuredClone(answered);
    delete silent.patches.at(-1).choices.steps;
    const refused = save(...inUse, silent);
    strict_1.default.equal(refused.status, 'refused', 'nobody was asked');
    strict_1.default.match(refused.message, said);
    // The same change live from before it asked: applied again as every save
    // does first (`#reproduce`: the check on, each recorded change in its turn
    // the last), and the company's next change goes through.
    const live = authored(replayed(...inUse, silent));
    strict_1.default.equal((0, linked_step_js_2.liveMoveSteps)(live).find((s) => s.action === 'Fetch unit').keeps, false);
    authored(save(...inUse, silent, {
        kind: 'addRecordType',
        label: 'Notes',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    }));
    // Another link of the same action is another step: it asks for itself.
    strict_1.default.throws(() => list(now, LIST, [
        {
            entity: JOB,
            action: 'Fetch unit',
            link: `${NS}:relation.${three_in_one_setup_js_1.TYPES.job}_customer`,
            keeps: true,
        },
    ]), /“Fetch unit” does not go between two of the stages/u, 'an answer about another link was taken for this step');
    // An answer about an action that does not ask is refused, too.
    strict_1.default.throws(() => list(now, LIST, [
        { entity: JOB, action: 'Fetch unit', link: UNIT_LINK, keeps: true },
        { entity: JOB, action: 'Bring back', link: UNIT_LINK, keeps: true },
    ]), /“Bring back” does not go between two of the stages/u);
});
/** A unit with a third stage, and a job that takes it in, paints it and gives
 * it back: three actions, each with a step. */
const PAINT = 'In paint';
const PAINTING = [
    {
        kind: 'extendLifecycle',
        entity: UNIT,
        states: [
            { label: NEEDS, role: 'attention' },
            { label: PAINT, role: 'attention' },
        ],
        transitions: [
            { label: 'Report a fault', from: 'Available', to: NEEDS },
            { label: 'Fetch for repair', from: NEEDS, to: 'In repair' },
            { label: 'Paint', from: 'In repair', to: PAINT },
            { label: 'Paint is dry', from: PAINT, to: 'Available' },
        ],
    },
    {
        kind: 'extendLifecycle',
        entity: JOB,
        states: [
            { label: 'Fetched', role: 'inProgress' },
            { label: 'Painting', role: 'inProgress' },
        ],
        transitions: [
            { label: 'Fetch unit', from: 'Open', to: 'Fetched' },
            { label: 'To paint', from: 'Fetched', to: 'Painting' },
            { label: 'Finish', from: 'Painting', to: 'Closed' },
        ],
    },
];
/** In the order a job does them. */
const DONE = [
    { action: 'Fetch unit', move: 'fetch_for_repair', from: 'needs_repair' },
    { action: 'To paint', move: 'paint', from: 'in_repair', to: 'in_paint' },
    { action: 'Finish', move: 'paint_is_dry', from: 'in_paint' },
];
/** What the page asks when this is submitted: the action, and the answer that
 * is ticked before the owner touches it; and what it says of that answer. */
const asksFor = async (of, submission) => {
    const { html } = await (0, customize_screen_js_1.renderCustomizeScreen)({
        status: () => Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 2,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            activeReleaseRoot: 'a'.repeat(64),
            patches: [],
        }),
        targets: () => Promise.resolve((0, index_js_2.customizationTargets)(of)),
        draft: () => Promise.resolve({ status: 'refused', message: 'stop here' }),
    }, '/?customize', { action: 'draft', ...submission });
    return Object.fromEntries([
        ...html.matchAll(/<fieldset[^>]*data-linked-step-keeps[^>]*>.*?<\/fieldset>/gsu),
    ].map(([part]) => [
        /<legend>(.*?) on Jobs:/u.exec(part)?.[1] ?? 'the step',
        {
            ticked: /value="(yes|no)" checked/u.exec(part)?.[1],
            noLater: part.includes('No later action'),
        },
    ]));
};
const listForm = (of, values) => ({
    kind: 'declareResourceBlock',
    resourceEntity: UNIT,
    statusField: (0, booking_rules_js_1.bookingRuleTargets)(of).blocks.find((b) => b.resourceEntity === UNIT).current.predicate.fieldId,
    ...Object.fromEntries(values.map((value) => [`status:${value}`, 'on'])),
});
const YES = { ticked: 'yes', noLater: false };
const NO = { ticked: 'no', noLater: true };
(0, node_test_1.default)('the proposal looks at the list being chosen: the steps first and the list last, a list made longer, and a last action', async () => {
    const steps = DONE.map(({ action, move }) => step(action, move));
    const inUse = authored(apply(...PAINTING, ...steps));
    const ALL = ['needs_repair', 'in_repair', 'in_paint'].map(stage);
    strict_1.default.deepEqual(await asksFor(inUse, listForm(inUse, ALL)), { 'Fetch unit': YES, 'To paint': YES }, 'with the list last, the page proposes that a job at work has nothing');
    // One stage more than today: “Finish” starts in the very stage added.
    strict_1.default.deepEqual(await asksFor(inUse, listForm(inUse, ['in_repair', 'in_paint'].map(stage))), { 'To paint': YES }, 'with one stage added, the page proposes that a job at work has nothing');
    // A job whose last action moves the unit never brings it back.
    const last = authored(apply(...PAINTING, ...steps.slice(0, 2)));
    strict_1.default.deepEqual(await asksFor(last, listForm(last, ALL)), {
        'Fetch unit': YES,
        'To paint': NO,
    });
});
/** What the page reads for its questions: which steps are asked about, and
 * the answer it proposes for each (the page itself is above). */
const listAsks = (of, values) => {
    const block = (0, booking_rules_js_1.bookingRuleTargets)(of).blocks.find((b) => b.resourceEntity === UNIT);
    const chosen = {
        fieldId: block.current.predicate.fieldId,
        values: [...values],
    };
    return Object.fromEntries((0, booking_rules_js_1.askedByBlock)(block, chosen).map((one) => [
        one.action,
        (0, booking_rules_js_1.proposesToKeep)(one, chosen) ? 'yes' : 'no',
    ]));
};
const stepAsks = (of, { action, move }) => {
    const offer = (0, linked_step_js_2.linkedStepTargets)(of).find((one) => one.entityId === JOB);
    const one = offer.steps.find((s) => s.link === UNIT_LINK &&
        s.operation === `${NS}:operation.${three_in_one_setup_js_1.TYPES.unit}_action_${move}`);
    return one.asksKeeps
        ? {
            [action]: offer.moves
                .find((m) => m.action === action)
                .movesLater?.includes(one.link)
                ? 'yes'
                : 'no',
        }
        : {};
};
(0, node_test_1.default)('in every order of three steps and their list, what is proposed is what the later actions do', () => {
    const ALL = ['needs_repair', 'in_repair', 'in_paint'];
    let orders = 0;
    const go = (done, made, now) => {
        if (done.length === 4) {
            orders += 1;
            return;
        }
        for (const next of [0, 1, 2, 3].filter((n) => !done.includes(n))) {
            // Worked out here from the three actions themselves, not from the design.
            const stops = next === 3 || done.includes(3) ? ALL : ['in_repair'];
            const inPlace = [...done, next].filter((n) => n < 3);
            const between = (n) => n < 2 && stops.includes(DONE[n].from) && stops.length === 3;
            const proposal = (n) => inPlace.some((m) => m > n && stops.includes(DONE[m].from));
            const asked = (next === 3 ? inPlace : [next]).filter(between);
            const change = DONE[next];
            const page = change
                ? stepAsks(now, change)
                : listAsks(now, ALL.map(stage));
            const order = [...done, next].join(' ');
            strict_1.default.deepEqual(page, Object.fromEntries(asked.map((n) => [DONE[n].action, proposal(n) ? 'yes' : 'no'])), `order ${order}: the page proposes what no action does`);
            const patch = change
                ? step(change.action, change.move, asked.includes(next) && proposal(next))
                : list(now, ALL.map(stage), asked.map((n) => ({
                    entity: JOB,
                    action: DONE[n].action,
                    link: UNIT_LINK,
                    keeps: proposal(n),
                })));
            // The list takes a rule of the company off, so it is saved after all of
            // its changes; a step is saved on the design as it stands.
            go([...done, next], [...made, patch], authored(change
                ? (0, apply_js_1.applyCustomizationPatches)(now, [patch], undefined, true)
                : save(...PAINTING, ...made, patch)));
        }
    };
    go([], [], authored(apply(...PAINTING)));
    strict_1.default.equal(orders, 24);
});
(0, node_test_1.default)('changes recorded in batch 259 compile again to the same releases, and one of each company is refused when it is saved', () => {
    const { shipped, ...companies } = (0, older_designs_js_1.olderDesigns)();
    for (const { changes, offending } of Object.values(companies)) {
        const chain = changes.map(({ change }) => change);
        const recorded = (0, older_designs_js_1.compiled)(chain, { recorded: true });
        strict_1.default.ok(recorded.status === 'compiled', `a recorded change is refused: ${JSON.stringify(recorded)}`);
        if (shipped === (0, older_designs_js_1.shippedNow)())
            strict_1.default.deepEqual(recorded.steps.map((step) => step.release.releaseRoot), changes.map(({ releaseRoot }) => releaseRoot));
        // Saved today, each before it is accepted and that one is not.
        const saved = (0, older_designs_js_1.compiled)(chain);
        strict_1.default.equal(saved.status, 'refused');
        strict_1.default.equal(saved.patchIndex, offending);
        // The next change is asked about itself, not about the recorded ones.
        const next = (0, older_designs_js_1.compiled)(chain, {
            startAt: chain.length - 1,
            tip: recorded.steps.at(-2).release,
        });
        strict_1.default.equal(next.status, chain.length - 1 === offending ? 'refused' : 'compiled', JSON.stringify(next).slice(0, 400));
    }
});
