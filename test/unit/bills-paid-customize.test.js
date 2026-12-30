"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * GOING-OUT-1 in Customize: "only when it is paid" on an action, from the form,
 * from the assistant and as the approver reads it; what cannot be asked is
 * refused in words; and "goes out after its booked end" on a booking role.
 * Orders, jobs and tents are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const bills_paid_form_js_1 = require("../../apps/web/src/bills-paid-form.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const bills_paid_js_1 = require("../../packages/canonical-model/src/bills-paid.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const guard_move_js_1 = require("../../packages/customization/src/guard-move.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const credit_limit_design_js_1 = require("../helpers/credit-limit-design.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const money_asks_design_js_1 = require("../helpers/money-asks-design.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const taken_billing_fixture_js_1 = require("../helpers/taken-billing-fixture.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const TYPE = `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`;
const member = (change) => {
    const parsed = (0, index_js_2.parseCustomizationPatch)(change);
    strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
    return (0, index_js_2.preparePatchForRecording)(parsed.patch);
};
const rule = (over = {}, action = 'Open') => ({
    kind: 'guardMove',
    entity: TYPE,
    action,
    requires: { kind: 'billsPaid', atOut: true, ...over },
});
const after = (...changes) => (0, apply_js_1.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, [
    (0, taken_billing_fixture_js_1.takenOrderChange)(),
    ...credit_limit_design_js_1.letThroughParts,
    // One that may be let go stands in a stage of its own.
    {
        kind: 'extendLifecycle',
        entity: TYPE,
        states: [{ label: 'Let go' }],
        transitions: [{ label: 'Let go unpaid', from: 'Draft', to: 'Let go' }],
    },
    ...changes,
].map(member));
const applied = (...changes) => {
    const outcome = after(...changes);
    strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
    return outcome.authored;
};
const refusedAs = (...changes) => {
    const outcome = after(...changes);
    strict_1.default.notEqual(outcome.status, 'applied', 'the rule was accepted');
    return outcome.message;
};
const movesOf = (design) => design.stateMachines.find((m) => m.entity.targetId === TYPE).transitions;
const through = { action: 'Let go unpaid', reason: credit_limit_design_js_1.REASON };
const plain = applied();
const asked = applied(rule({ letThrough: through }));
const before = (0, index_js_1.normalizeApplicationPackage)(plain);
const targets = (0, index_js_2.customizationTargets)(before);
const target = targets.guardMoves.find((t) => t.entityId === TYPE);
const operationOf = (label) => target.moves.find((move) => move.label === label).operationId;
(0, node_test_1.default)('every action into the stage asks, and the one that is named lets one go', () => {
    strict_1.default.deepEqual(movesOf(asked).map((move) => [
        move.label,
        (move.conditions ?? []).map((c) => [
            c.kind,
            c.otherwise,
            c.atOut,
        ]),
    ]), [
        ['Open', [['billsPaid', 'refuse', true]]],
        ['Close', []],
        ['Cancel', []],
        // It leads to the same stage: nobody goes around the rule by it.
        [credit_limit_design_js_1.OVER, [['billsPaid', 'refuse', true]]],
        [
            'Let go unpaid',
            [
                ['billsPaid', 'warn', undefined],
                ['textGiven', 'refuse', undefined],
            ],
        ],
    ]);
    const [condition] = movesOf(asked)[0].conditions;
    strict_1.default.deepEqual((0, bills_paid_js_1.compileBillsPaid)(asked, TYPE, condition).atOut, { letThroughStateIds: [`${taken_billing_fixture_js_1.NS}state.${taken_billing_fixture_js_1.ORDER}_let_go`] }, 'only the stage it was let go into is not asked again');
});
/** An action into the stage “Let go unpaid” leads to. */
const goOn = (from = 'Open', to = 'Let go') => ({
    kind: 'extendLifecycle',
    entity: TYPE,
    states: [],
    transitions: [{ label: 'Go on site', from, to }],
});
const ruleOf = (design) => movesOf(design)[0].conditions[0];
const LET_GO = `${taken_billing_fixture_js_1.NS}state.${taken_billing_fixture_js_1.ORDER}_let_go`;
const free = (design, asks = ruleOf(design)) => (0, bills_paid_js_1.compileBillsPaid)(design, TYPE, asks).atOut.letThroughStateIds;
/** The design with the rule, changed by hand as no form would. */
const changed = (change) => {
    const design = structuredClone(asked);
    change(design, movesOf(design));
    return design;
};
(0, node_test_1.default)('a stage is free of the question only while nothing else leads to it', () => {
    strict_1.default.deepEqual(free(asked), [LET_GO]);
    const into = (label, more = {}) => changed((_, moves) => {
        const own = moves.find((move) => move.label === label);
        moves.push({ ...own, transitionId: `${taken_billing_fixture_js_1.NS}x`, label: 'Go on site' });
        const copy = moves.at(-1);
        copy.toState = structuredClone(moves.find((move) => move.label === 'Let go unpaid').toState);
        copy.conditions = [];
        Object.assign(copy, more);
    });
    strict_1.default.deepEqual(free(into('Open')), [], 'an everyday action leads there');
    strict_1.default.deepEqual(free(into('Open', { conditions: [{ kind: 'billsPaid', otherwise: 'warn' }] })), [LET_GO], 'another one that lets a record go in the same way');
    for (const less of [{ share: '50' }, { held: ['some:kind'] }])
        strict_1.default.deepEqual(free(into('Open', {
            conditions: [{ kind: 'billsPaid', otherwise: 'warn', ...less }],
        })), [], 'its yes was to less than the rule asks');
    const move = movesOf(asked).find((one) => one.label === 'Let go unpaid');
    // An engine takes the same step, and asks nobody.
    const engine = (more, effect = {}) => changed((design) => {
        design.operations.push({
            operationId: `${taken_billing_fixture_js_1.NS}operation.engine`,
            label: 'Post it',
            effect: { kind: 'registeredCapabilityEffect', ...effect },
            ...more,
        });
    });
    for (const design of [
        engine({}, { transitions: [{ targetId: move.transitionId }] }),
        engine({
            documentPosting: { header: { entity: TYPE }, state: { to: LET_GO } },
        }),
        engine({
            openItem: { item: { entityId: TYPE, states: { open: LET_GO } } },
        }),
        // A customer's own answer runs no question of the action.
        changed((design) => {
            const own = design.operations.find((op) => op.label === 'Let go unpaid');
            design.customerLinks = [
                { purpose: { kind: 'decide', approveOperationId: own.operationId } },
            ];
        }),
        // Every new record, and one that is imported, begins in the first stage.
        changed((design) => {
            const machine = design.stateMachines.find((m) => m.entity.targetId === TYPE);
            machine.initialState = structuredClone(move.toState);
        }),
    ]) {
        strict_1.default.deepEqual(free(design), []);
        strict_1.default.ok((0, bills_paid_js_1.letGoStageProblem)(design), 'and it is said');
    }
    strict_1.default.equal((0, bills_paid_js_1.letGoStageProblem)(asked), null);
});
(0, node_test_1.default)('no other action may lead to the stage of the one that lets go', async () => {
    const why = /“Let go unpaid” lets a .* go unpaid and leads to “Let go”, and so does “Go on site”, which asks nobody\..*Let “Let go unpaid” lead to a stage of its own/u;
    const letsGo = rule({ letThrough: through });
    // Whichever comes last.
    strict_1.default.match(refusedAs(goOn(), letsGo), why);
    strict_1.default.match(refusedAs(letsGo, goOn()), why);
    strict_1.default.match(refusedAs(letsGo, goOn('Draft')), why);
    // Where nothing is asked at the hand-over, the stage says nothing.
    applied(rule({ letThrough: through, atOut: undefined }), goOn());
    // And one that leads back to where every record begins.
    strict_1.default.match(refusedAs({
        kind: 'extendLifecycle',
        entity: TYPE,
        states: [],
        transitions: [{ label: 'Back unpaid', from: 'Open', to: 'Draft' }],
    }, rule({ letThrough: { action: 'Back unpaid', reason: credit_limit_design_js_1.REASON } })), /leads to “Draft”, where every new .* begins/u);
    // What the assistant drafts is the same change, and is refused the same.
    const shared = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(applied(goOn())));
    const answers = [
        { name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: ['guardMove'] } },
        {
            name: index_js_2.DRAFT_CUSTOMIZATION_TOOL,
            input: {
                kind: 'guardMove',
                entity: TYPE,
                action: operationOf('Open'),
                billsPaid: {
                    atOut: true,
                    letThrough: { action: operationOf('Let go unpaid'), reason: credit_limit_design_js_1.REASON },
                },
            },
        },
    ];
    const drafted = await (0, index_js_2.draftPatchFromRequest)({
        modelId: 'bills-paid-scripted',
        next() {
            const answer = answers.shift();
            return Promise.resolve({
                text: '',
                toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
            });
        },
    }, 'Open an order only when it is paid', shared);
    strict_1.default.ok('status' in drafted && drafted.status === 'parsed');
    strict_1.default.match(refusedAs(goOn(), drafted.patch), why);
});
(0, node_test_1.default)('held money counts by the kinds that are ticked', () => {
    const kind = (0, proof_names_js_1.entity)(money_asks_design_js_1.HELD);
    const offered = (steps) => (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)((0, three_in_one_setup_js_1.composeSteps)(steps).authored)).guardMoves.find((one) => one.entityId === (0, proof_names_js_1.entity)(money_asks_design_js_1.JOB));
    const stages = {
        name: 'The stages of a job',
        draft: () => ({
            kind: 'declareLifecycle',
            entity: (0, proof_names_js_1.entity)(money_asks_design_js_1.JOB),
            initial: 'Draft',
            states: [{ label: 'Draft' }, { label: 'Ready' }],
            transitions: [{ label: 'Make ready', from: 'Draft', to: 'Ready' }],
        }),
    };
    const box = (steps) => /<input type="checkbox" name="held:[^"]*custom_deposits_held" value="yes"( checked)?> Deposits held/u.exec((0, customize_screen_js_1.billsPaidForms)(offered(steps))[0]);
    // A security that comes back is no part of the price: not ticked.
    const loose = [...money_asks_design_js_1.HIRE_STEPS, stages];
    strict_1.default.ok(box(loose) && !box(loose)[1]);
    strict_1.default.equal(box([...money_asks_design_js_1.PRICE_STEPS, stages])[1], ' checked');
    const target = offered(loose);
    const ticked = { requires: 'billsPaid', [bills_paid_form_js_1.HELD_TICK + kind]: 'yes' };
    const wanted = { kind: 'billsPaid', held: [kind] };
    strict_1.default.deepEqual((0, bills_paid_form_js_1.billsPaidSubmission)(target, ticked), wanted);
    // Another kind stands first since the form was opened, or this one is gone:
    // the tick stays with the kind that was ticked.
    const now = (held) => ({
        ...target,
        billsPaid: { ...target.billsPaid, held },
    });
    const other = { entityId: 'a:other', label: 'Bonds', partOfPrice: false };
    strict_1.default.deepEqual((0, bills_paid_form_js_1.billsPaidSubmission)(now([other, ...target.billsPaid.held]), ticked), wanted);
    strict_1.default.deepEqual((0, bills_paid_form_js_1.billsPaidSubmission)(now([other]), ticked), wanted);
    strict_1.default.deepEqual((0, bills_paid_form_js_1.billsPaidSubmission)(target, { requires: 'billsPaid' }), {
        kind: 'billsPaid',
    });
    const ruled = (held) => {
        const step = {
            name: 'only when it is paid',
            draft: () => ({
                kind: 'guardMove',
                entity: (0, proof_names_js_1.entity)(money_asks_design_js_1.JOB),
                action: 'Make ready',
                requires: { kind: 'billsPaid', ...(held ? { held } : {}) },
            }),
        };
        return (0, guard_move_js_1.moveConditionLines)((0, index_js_1.normalizeApplicationPackage)((0, three_in_one_setup_js_1.composeSteps)(loose).authored), (0, index_js_1.normalizeApplicationPackage)((0, three_in_one_setup_js_1.composeSteps)([...loose, step]).authored)).join('\n');
    };
    strict_1.default.match(ruled([kind]), /Money held for the record as Deposits held counts as paid/u);
    strict_1.default.match(ruled(), /Money held for it as Deposits held does not count/u);
    strict_1.default.throws(() => ruled([(0, proof_names_js_1.entity)(money_asks_design_js_1.BILL)]), /Only money that is held for/u);
});
(0, node_test_1.default)('the form, the assistant and the approver say the same', async () => {
    const [form] = (0, customize_screen_js_1.billsPaidForms)(target);
    strict_1.default.match(form, /only when it is paid/u);
    strict_1.default.match(form, /name="share"/u);
    const change = {
        ...rule({ share: '50', letThrough: through }),
    };
    strict_1.default.deepEqual((0, bills_paid_form_js_1.billsPaidSubmission)(target, {
        requires: 'billsPaid',
        share: '50',
        atOut: 'yes',
        letThrough: operationOf('Let go unpaid'),
        reason: credit_limit_design_js_1.REASON,
    }), change.requires);
    const answers = [
        { name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: ['guardMove'] } },
        {
            name: index_js_2.DRAFT_CUSTOMIZATION_TOOL,
            input: {
                kind: 'guardMove',
                entity: TYPE,
                action: operationOf('Open'),
                billsPaid: {
                    share: '50',
                    atOut: true,
                    letThrough: { action: operationOf('Let go unpaid'), reason: credit_limit_design_js_1.REASON },
                },
            },
        },
    ];
    const drafted = await (0, index_js_2.draftPatchFromRequest)({
        modelId: 'bills-paid-scripted',
        next() {
            const answer = answers.shift();
            return Promise.resolve({
                text: '',
                toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
            });
        },
    }, 'Open an order only when half of it is paid', targets);
    strict_1.default.ok('status' in drafted && drafted.status === 'parsed', JSON.stringify(drafted).slice(0, 600));
    strict_1.default.deepEqual(drafted.patch, member(change));
    const lines = (0, guard_move_js_1.moveConditionLines)(before, (0, index_js_1.normalizeApplicationPackage)(applied(change))).join('\n');
    strict_1.default.match(lines, /is refused until 50 %/u);
    strict_1.default.match(lines, /Who may do it is a right of its own/u);
    strict_1.default.match(lines, /not while the .* stands where “Let go unpaid” brought it\. One that “Let go unpaid” brought there before this rule was made goes out without the question too/u);
});
(0, node_test_1.default)('what cannot be asked is refused in words', () => {
    for (const share of ['0', '100', '120', 'half'])
        strict_1.default.match(refusedAs(rule({ share })), /percentage above 0 and below 100/u);
    strict_1.default.match(refusedAs(rule({ letThrough: { action: 'Open', reason: credit_limit_design_js_1.REASON } })), /Name another action of/u);
    // The stage would not tell afterwards which one was let go.
    strict_1.default.match(refusedAs(rule({ letThrough: { action: credit_limit_design_js_1.OVER, reason: credit_limit_design_js_1.REASON } })), /Let “Open over the limit” lead to a stage of its own/u);
    strict_1.default.match(refusedAs(rule(), rule()), /already looks at whether its bills/u);
    const design = structuredClone(plain);
    const own = movesOf(design);
    own.at(-1).permission = structuredClone(own[0].permission);
    strict_1.default.match((0, guard_move_js_1.applyGuardMove)(design, member(rule({ letThrough: through })))?.message ?? 'accepted', /Name an action with a right of its own/u);
});
const slotOf = (all) => all.find((one) => one.slotId.includes(money_asks_design_js_1.JOB));
const dates = {
    name: 'The dates can be changed',
    draft: (authored) => {
        const offers = (0, index_js_2.slotDatesTargets)(authored);
        return (0, index_js_2.draftSlotDates)(offers, {
            action: 'allowDates',
            slotId: slotOf(offers).slotId,
        });
    },
};
const late = {
    name: 'It goes out after its booked end',
    draft: (authored) => {
        const offers = (0, index_js_2.slotLateTargets)(authored);
        return (0, index_js_2.draftSlotLate)(offers, {
            action: 'allowLate',
            slotId: slotOf((0, index_js_2.slotDatesTargets)(authored)).slotId,
        });
    },
};
(0, node_test_1.default)('a role goes out after its booked end only where its dates may change', () => {
    strict_1.default.throws(() => (0, three_in_one_setup_js_1.composeSteps)([...money_asks_design_js_1.HIRE_STEPS, late]));
    const design = (0, three_in_one_setup_js_1.composeSteps)([...money_asks_design_js_1.HIRE_STEPS, dates, late]).authored;
    const marked = design.operations.filter((op) => op.booking?.lateEnd === true);
    strict_1.default.deepEqual(marked.map((op) => op.booking.operation).sort(), [
        'hold',
        'start',
    ]);
    strict_1.default.ok(marked.every((op) => JSON.stringify(op).includes((0, proof_names_js_1.entity)(money_asks_design_js_1.JOB))));
});
