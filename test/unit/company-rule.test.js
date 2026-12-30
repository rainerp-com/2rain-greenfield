"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * COMPANY-RULES-1 slice 1: a customer's own rule as the design holds it. The
 * result is a yes or no for each prepared step; one merged list is what every
 * check reads; a rule that does not go with its action is refused in either
 * order of adding; taking it off gives the earlier bytes back; and an
 * application without a rule is byte for byte what it was before this packet
 * (test/fixtures/company-rule-pins.json, taken from the commit before it).
 * Each refusal is asserted by its reason. Controls:
 * test/evidence/COMPANY-RULES-1.expected-red.json.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const move_condition_js_1 = require("../../packages/canonical-model/src/move-condition.js");
const posting_rule_js_1 = require("../../packages/canonical-model/src/posting-rule.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const opened_record_js_1 = require("../../packages/canonical-model/src/opened-record.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const ai_draft_js_1 = require("../../packages/customization/src/ai-draft.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const company_rule_review_js_1 = require("../../packages/customization/src/company-rule-review.js");
const ai_draft_kinds_js_1 = require("../../packages/customization/src/ai-draft-kinds.js");
const logic_block_draft_js_1 = require("../../packages/customization/src/logic-block-draft.js");
const step_list_words_js_1 = require("../../packages/customization/src/step-list-words.js");
const linked_step_js_1 = require("../../packages/customization/src/linked-step.js");
const logic_block_binding_js_1 = require("../../packages/postgres-provider/src/logic-block-binding.js");
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const logic_block_runtime_js_1 = require("../../packages/postgres-provider/src/logic-block-runtime.js");
const company_rule_fixture_js_1 = require("../helpers/company-rule-fixture.js");
const id = (local) => `northstar.app:${local}`;
const RAISE = id('operation.custom_hire_extra_charge_generate');
const pins = JSON.parse((0, node_fs_1.readFileSync)('test/fixtures/company-rule-pins.json', 'utf8'));
/** As the compiler asks: the rule's own refusals first, then every step's. */
const refusal = (authored) => {
    const design = (0, index_js_1.mergedSteps)(authored);
    return ((0, index_js_1.companyRuleProblem)(design) ??
        (0, opened_record_js_1.openedRecordsProblem)(design) ??
        (0, index_js_1.compiledLinkedSteps)(design).problem)?.rule;
};
const compiledRule = (...change) => {
    const block = (0, company_rule_fixture_js_1.cleaningRuleBlock)(...change);
    return {
        kind: 'saveLogicBlock',
        block: { ...block, compiled: (0, logic_block_compile_js_1.compileLogicBlock)(block) },
    };
};
const returnedSteps = (authored) => {
    const design = (0, index_js_1.mergedSteps)(authored);
    const transition = design.stateMachines
        .flatMap((machine) => machine.transitions)
        .find((one) => one.transitionId === company_rule_fixture_js_1.RETURNED);
    return (0, index_js_1.stepsOfMove)(design, transition).map((step) => step.stepId);
};
const issuesOf = (block) => {
    const parsed = index_js_1.LogicBlockDefinitionSchema.safeParse(block);
    return parsed.success
        ? 'accepted'
        : parsed.error.issues.map(({ message }) => message).join(' | ');
};
(0, node_test_1.default)('customer B and customer A without a rule are byte for byte what they were before this packet', () => {
    strict_1.default.equal((0, company_rule_fixture_js_1.releaseDigests)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'))
        .releaseRoot, pins.base, 'the application this tree ships changed: take the pins again from a commit without company rules (test/helpers/company-rule-fixture.ts, releaseDigests)');
    strict_1.default.deepEqual((0, company_rule_fixture_js_1.releaseDigests)((0, company_rule_fixture_js_1.hireRelease)((0, company_rule_fixture_js_1.customerBAuthored)())), pins.customerB, 'customer B changed');
    strict_1.default.deepEqual((0, company_rule_fixture_js_1.releaseDigests)((0, company_rule_fixture_js_1.hireRelease)((0, company_rule_fixture_js_1.hireAuthored)())), pins.customerABefore, 'an application without a rule changed');
});
(0, node_test_1.default)('no word, form or choice changes for customer B: the form’s offers, the assistant’s prompt and schemas, the approver’s text', () => {
    const normalized = (authored) => (0, index_js_1.normalizeApplicationPackage)({
        ...authored,
        package: (0, company_rule_fixture_js_1.hireBase)().package,
    });
    const live = normalized((0, company_rule_fixture_js_1.customerBAuthored)());
    const targets = (0, index_js_2.customizationTargets)(live);
    const digest = (text) => (0, node_crypto_1.createHash)('sha256').update(text).digest('hex');
    strict_1.default.deepEqual({
        targets: digest(JSON.stringify(targets)),
        prompt: digest((0, ai_draft_js_1.draftingSystemPrompt)(targets)),
        schema: digest(JSON.stringify(ai_draft_kinds_js_1.DRAFTER_KIND_NAMES.map((kind) => (0, ai_draft_kinds_js_1.drafterToolSchema)([kind])))),
        words: digest(ai_draft_kinds_js_1.DRAFTER_KIND_NAMES.map(ai_draft_kinds_js_1.describeDrafterKind).join('\n')),
        diff: digest((0, render_js_1.renderReleaseDiff)({
            diff: { changes: [], canonicalDiffDigest: '' },
            from: normalized((0, company_rule_fixture_js_1.hireBase)()),
            to: live,
            storage: [],
        }).text),
    }, pins.customerBWords, 'customer B reads something else than before company rules');
});
(0, node_test_1.default)('taking the only rule off gives the earlier bytes back, and putting it on again gives the same release', () => {
    const rule = compiledRule();
    const on = (0, company_rule_fixture_js_1.releaseDigests)((0, company_rule_fixture_js_1.hireRelease)((0, company_rule_fixture_js_1.hireAuthored)([rule])));
    strict_1.default.notDeepEqual(on, pins.customerABefore);
    const off = (0, company_rule_fixture_js_1.hireAuthored)([rule, company_rule_fixture_js_1.takeOffCleaningRule]);
    strict_1.default.ok(!('logicBlocks' in off), 'an empty part was left behind');
    strict_1.default.deepEqual((0, company_rule_fixture_js_1.releaseDigests)((0, company_rule_fixture_js_1.hireRelease)(off)), pins.customerABefore, 'taking the rule off left something behind');
    strict_1.default.deepEqual((0, company_rule_fixture_js_1.releaseDigests)((0, company_rule_fixture_js_1.hireRelease)((0, company_rule_fixture_js_1.hireAuthored)([rule, company_rule_fixture_js_1.takeOffCleaningRule, rule]))), on);
});
(0, node_test_1.default)('only a company rule is taken off this way, and never as part of a set', () => {
    const calculation = {
        kind: 'saveLogicBlock',
        block: {
            logicBlockId: 'twice',
            label: 'Twice',
            description: 'Twice the hours.',
            inputs: [{ key: 'n', label: 'N', type: 'integer' }],
            outputs: [{ key: 'm', label: 'M', type: 'integer' }],
            body: 'return { m: input.n * 2 };',
            examples: [{ label: 'One', input: { n: 1 }, output: { m: 2 } }],
        },
    };
    const outcome = (...patches) => (0, index_js_2.applyCustomizationPatches)((0, company_rule_fixture_js_1.hireAuthored)(), patches);
    for (const missing of ['twice', 'nothing-here'])
        strict_1.default.equal(outcome(calculation, {
            ...company_rule_fixture_js_1.takeOffCleaningRule,
            logicBlockId: missing,
        }).message, `There is no company rule, query or drawing ${missing}.`);
    // A rule beside a calculation goes alone; the calculation stays.
    const left = outcome(calculation, (0, company_rule_fixture_js_1.cleaningRule)(), company_rule_fixture_js_1.takeOffCleaningRule);
    strict_1.default.ok(left.status === 'applied', JSON.stringify(left).slice(0, 300));
    strict_1.default.deepEqual(left.authored.logicBlocks.map((one) => one.logicBlockId), ['twice']);
    // Neither becomes the other under one ID.
    strict_1.default.match(outcome(calculation, (0, company_rule_fixture_js_1.cleaningRule)({ block: { logicBlockId: 'twice' } })).message, /“Twice” is a calculation already\./u);
    for (const member of [company_rule_fixture_js_1.takeOffCleaningRule, (0, company_rule_fixture_js_1.cleaningRule)()])
        strict_1.default.notEqual((0, index_js_2.parseCustomizationPatch)({
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addField',
                    entity: company_rule_fixture_js_1.HIRE,
                    field: { label: 'N', type: 'text' },
                },
                member,
            ],
        }).status, 'parsed', `${member.kind} was admitted in a set`);
});
(0, node_test_1.default)('a rule answers yes or no to each prepared step and gives nothing else', () => {
    strict_1.default.equal(issuesOf((0, company_rule_fixture_js_1.cleaningRuleBlock)()), 'accepted');
    const use = (0, company_rule_fixture_js_1.cleaningRuleBlock)().uses[0];
    const cases = [
        [
            'an amount',
            {
                ...(0, company_rule_fixture_js_1.cleaningRuleBlock)(),
                outputs: [
                    { key: 'service', label: 'S', type: 'boolean' },
                    { key: 'charge', label: 'C', type: 'integer' },
                ],
            },
            /charge is not a yes-or-no output; a rule only answers yes or no to a step/u,
        ],
        [
            'an answer to no step',
            (0, company_rule_fixture_js_1.cleaningRuleBlock)({
                use: { proposes: { ...use.proposes, steps: [(0, company_rule_fixture_js_1.serviceStep)()] } },
            }),
            /charge decides no step/u,
        ],
        [
            'one answer for two steps',
            (0, company_rule_fixture_js_1.cleaningRuleBlock)({
                steps: [(0, company_rule_fixture_js_1.serviceStep)(), (0, company_rule_fixture_js_1.chargeStep)()],
                use: {
                    proposes: {
                        ...use.proposes,
                        steps: [(0, company_rule_fixture_js_1.serviceStep)(), (0, company_rule_fixture_js_1.chargeStep)(), (0, company_rule_fixture_js_1.chargeStep)('service')],
                    },
                },
            }),
            /an answer decides two steps/u,
        ],
        [
            'a rule that also sets a field',
            (0, company_rule_fixture_js_1.cleaningRuleBlock)({
                use: { sets: [{ port: 'charge', fieldId: company_rule_fixture_js_1.HOURS, when: 'always' }] },
            }),
            /a rule that proposes steps sets no field and guards no save/u,
        ],
        [
            'a rule that also guards a save',
            (0, company_rule_fixture_js_1.cleaningRuleBlock)({
                use: { guards: [{ port: 'charge', message: 'No' }] },
            }),
            /a rule that proposes steps sets no field and guards no save/u,
        ],
        [
            'a block that calculates in one use and proposes in another',
            (0, company_rule_fixture_js_1.cleaningRuleBlock)({
                block: {
                    uses: [
                        use,
                        {
                            entityId: company_rule_fixture_js_1.HIRE,
                            inputs: use.inputs,
                            sets: [],
                            guards: [{ port: 'charge', message: 'No' }],
                        },
                    ],
                },
            }),
            /a block either calculates or proposes steps, never both/u,
        ],
        [
            'no example without a step',
            (0, company_rule_fixture_js_1.cleaningRuleBlock)({
                block: {
                    examples: [
                        {
                            label: '251',
                            input: { hours: 2510 },
                            output: { service: true, charge: true },
                        },
                    ],
                },
            }),
            /a rule has an example in which it proposes nothing/u,
        ],
        [
            'a step no example asks for',
            (0, company_rule_fixture_js_1.cleaningRuleBlock)({
                block: {
                    examples: [
                        {
                            label: '249',
                            input: { hours: 2490 },
                            output: { service: false, charge: false },
                        },
                        {
                            label: '251',
                            input: { hours: 2510 },
                            output: { service: true, charge: false },
                        },
                    ],
                },
            }),
            /none answers yes to charge/u,
        ],
    ];
    for (const [what, block, reason] of cases)
        strict_1.default.match(issuesOf(block), reason, what);
});
(0, node_test_1.default)('the assistant and the calculation form know no rule', () => {
    strict_1.default.equal(index_js_1.CalculationDefinitionSchema.safeParse((0, company_rule_fixture_js_1.cleaningRuleBlock)()).success, false);
    strict_1.default.doesNotMatch(JSON.stringify((0, ai_draft_kinds_js_1.drafterToolSchema)(['saveLogicBlock'])) +
        (0, ai_draft_kinds_js_1.describeDrafterKind)('saveLogicBlock'), /proposes|position/u);
    const block = (0, company_rule_fixture_js_1.cleaningRuleBlock)();
    const said = (0, logic_block_draft_js_1.logicBlockFromForm)({
        id: 'cleaning-rule',
        label: 'Cleaning rule',
        description: 'x',
        inputs: 'hours | integer | Hours used',
        outputs: 'service | boolean | Service\ncharge | boolean | Charge',
        body: String(block.body),
        examples: '1 | {"hours":1} | {"service":false,"charge":false}',
        uses: JSON.stringify(block.uses),
    });
    strict_1.default.match(String(said), /proposes/u);
});
(0, node_test_1.default)('the closed list is two kinds of step, marked in platform code; nothing that posts is on it', () => {
    strict_1.default.deepEqual(Object.values(index_js_1.STEP_CATALOG)
        .filter((entry) => entry.proposable)
        .map(({ kind }) => kind)
        .sort(), ['makeRecord', 'move']);
    strict_1.default.ok(Object.values(index_js_1.STEP_CATALOG).every((entry) => !(entry.proposable && entry.posts)));
});
const NOT_LISTED = /A company rule can ask for two kinds of step/u;
(0, node_test_1.default)('a step outside the closed list is refused at drafting, by its reason', () => {
    const with_ = (steps, before = []) => refusal((0, company_rule_fixture_js_1.hireAuthored)([(0, company_rule_fixture_js_1.cleaningRule)({ steps })], before)) ?? 'accepted';
    strict_1.default.equal(with_([(0, company_rule_fixture_js_1.serviceStep)(), (0, company_rule_fixture_js_1.chargeStep)()]), 'accepted');
    const edit = id('operation.custom_hire_update');
    const cases = [
        [
            'setting a field',
            [
                (0, company_rule_fixture_js_1.proposed)('service', edit, {
                    operationKind: 'action',
                    setField: {
                        fieldId: id('field.custom_hire_name'),
                        value: { kind: 'fixed', value: 'x' },
                    },
                }),
            ],
            [],
            NOT_LISTED,
        ],
        [
            'a button on another record',
            [
                (0, company_rule_fixture_js_1.proposed)('service', RAISE, {
                    operationKind: 'action',
                    relationId: company_rule_fixture_js_1.HIRE_LOADER,
                }),
            ],
            [],
            NOT_LISTED,
        ],
        [
            'a hand-over',
            [(0, company_rule_fixture_js_1.proposed)('service', company_rule_fixture_js_1.NEEDS_SERVICE, { relationId: company_rule_fixture_js_1.HIRE_LOADER })],
            [],
            NOT_LISTED,
        ],
        [
            'a step that may stay undone',
            [
                (0, company_rule_fixture_js_1.proposed)('service', company_rule_fixture_js_1.NEEDS_SERVICE, {
                    relationId: company_rule_fixture_js_1.HIRE_LOADER,
                    operationKind: 'move',
                    whenRefused: 'goOn',
                }),
            ],
            [],
            /happens or stops the action; it cannot be left undone/u,
        ],
        [
            'a move that needs an approval',
            [(0, company_rule_fixture_js_1.serviceStep)()],
            [{ kind: 'requireApproval', entity: company_rule_fixture_js_1.LOADER, action: 'Needs service' }],
            /a move that needs an approval of its own/u,
        ],
    ];
    for (const [what, steps, before, reason] of cases)
        strict_1.default.match(with_(steps, before), reason, what);
    // STEPS-2 and BOOKING-EDGES-1 keys of a step, on a rule's.
    strict_1.default.match(with_([
        (0, company_rule_fixture_js_1.proposed)('service', company_rule_fixture_js_1.NEEDS_SERVICE, {
            relationId: company_rule_fixture_js_1.HIRE_LOADER,
            operationKind: 'move',
            keeps: true,
        }),
    ]), /never keeps the other record for this one/u);
    strict_1.default.match(with_([
        (0, company_rule_fixture_js_1.proposed)('charge', RAISE, {
            operationKind: 'action',
            madeBy: id('linkedstep.rule_service'),
        }),
    ]), /an action that posts to the books or the stock/u);
    // A button that bills lines: an action may do it itself, a rule may not.
    const bills = (0, company_rule_fixture_js_1.hireAuthored)([(0, company_rule_fixture_js_1.cleaningRule)({ steps: [(0, company_rule_fixture_js_1.chargeStep)()] })]);
    bills.documentGenerations[0].target = {
        kind: 'bill',
        lines: { kind: 'relation' },
        repeat: 'once',
    };
    strict_1.default.match(refusal(bills) ?? 'accepted', NOT_LISTED, 'a rule was bound to billing lines');
    // The same button, drawn to make another record at every press.
    const again = (0, company_rule_fixture_js_1.hireAuthored)([(0, company_rule_fixture_js_1.cleaningRule)({ steps: [(0, company_rule_fixture_js_1.chargeStep)()] })]);
    const [button] = again.documentGenerations;
    button.target.repeat = 'eachPress';
    strict_1.default.match(refusal(again) ?? 'accepted', /only a button that makes its record once for each record/u);
});
(0, node_test_1.default)('a rule that does not go with its action is refused in either order of adding, by the same reason', () => {
    const rule = (0, company_rule_fixture_js_1.cleaningRule)();
    const own = (rest) => ({
        kind: 'addLinkedStep',
        entity: company_rule_fixture_js_1.HIRE,
        action: 'Returned',
        ...rest,
    });
    const cases = [
        [
            'an approval',
            { kind: 'requireApproval', entity: company_rule_fixture_js_1.HIRE, action: 'Returned' },
            /cannot stand on an action that needs an approval/u,
        ],
        [
            'a field step on the field the rule reads',
            own({
                operation: id('operation.custom_hire_update'),
                setField: {
                    fieldId: id('field.custom_hire_returned_on'),
                    value: { kind: 'today' },
                },
            }),
            /The action itself writes Returned on, which the rule reads/u,
        ],
        [
            'the same step twice',
            own({ operation: RAISE }),
            /does the same action on the same record only once/u,
        ],
    ];
    for (const [what, change, reason] of cases) {
        const put = what.startsWith('a field step')
            ? (0, company_rule_fixture_js_1.cleaningRule)({
                use: {
                    inputs: [
                        { port: 'hours', fieldId: id('field.custom_hire_returned_on') },
                    ],
                },
                block: {
                    inputs: [{ key: 'hours', label: 'Back on', type: 'date' }],
                    examples: [
                        {
                            label: 'early',
                            input: { hours: '2026-01-01' },
                            output: { service: false, charge: false },
                        },
                        {
                            label: 'late',
                            input: { hours: '2026-02-01' },
                            output: { service: true, charge: true },
                        },
                    ],
                },
            })
            : rule;
        const ruleLast = refusal((0, company_rule_fixture_js_1.hireAuthored)([change, put]));
        const ruleFirst = refusal((0, company_rule_fixture_js_1.hireAuthored)([put, change]));
        strict_1.default.match(ruleLast ?? 'accepted', reason, `${what}, the rule last`);
        strict_1.default.equal(ruleFirst, ruleLast, `${what}, the rule first`);
    }
});
(0, node_test_1.default)('a rule on an action that is a step, the first move of an opened record, or that posts is refused by its reason', () => {
    const authored = (0, company_rule_fixture_js_1.hireAuthored)([(0, company_rule_fixture_js_1.cleaningRule)()]);
    // Another record type whose action does "Returned" on the hire it links to.
    const visit = [
        {
            kind: 'addRecordType',
            label: 'Close out',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text' }],
        },
        {
            kind: 'addLink',
            entity: id('entity.custom_close_out'),
            label: 'Hire',
            target: company_rule_fixture_js_1.HIRE,
        },
        {
            kind: 'declareLifecycle',
            entity: id('entity.custom_close_out'),
            initial: 'Open',
            states: [{ label: 'Open' }, { label: 'Closed' }],
            transitions: [{ from: 'Open', to: 'Closed', label: 'Close' }],
        },
    ];
    const stepped = {
        kind: 'addLinkedStep',
        entity: id('entity.custom_close_out'),
        action: 'Close',
        link: id('relation.custom_close_out_hire'),
        operation: company_rule_fixture_js_1.RETURNED_OP,
    };
    const reason = /cannot stand on an action that another action does as a step/u;
    strict_1.default.match(refusal((0, company_rule_fixture_js_1.hireAuthored)([...visit, stepped, (0, company_rule_fixture_js_1.cleaningRule)()])), reason);
    strict_1.default.match(refusal((0, company_rule_fixture_js_1.hireAuthored)([(0, company_rule_fixture_js_1.cleaningRule)(), ...visit, stepped])), reason);
    const edited = (change) => {
        const design = structuredClone(authored);
        change(design);
        // The rule's own check alone: these cut-down designs hold only what it reads.
        return (0, index_js_1.companyRuleProblem)((0, index_js_1.mergedSteps)(design))?.rule ?? 'accepted';
    };
    const operation = (design, operationId) => design.operations.find((op) => op.operationId === operationId);
    strict_1.default.match(edited((design) => {
        operation(design, company_rule_fixture_js_1.NEEDS_SERVICE).opens = {
            entityId: company_rule_fixture_js_1.HIRE,
            links: [{ relationId: company_rule_fixture_js_1.HIRE_LOADER, to: 'record' }],
            moves: [company_rule_fixture_js_1.RETURNED_OP],
        };
    }), /the first move of a record that another action opens/u);
    strict_1.default.match(edited((design) => {
        operation(design, company_rule_fixture_js_1.RETURNED_OP).documentPosting = {};
    }), /an action that posts to the books or the stock/u);
    strict_1.default.match(edited((design) => {
        design.postingRules = [
            {
                ruleId: id('posting-rule.hire'),
                sourceTypeId: company_rule_fixture_js_1.HIRE,
                postStepId: company_rule_fixture_js_1.RETURNED,
                legs: [],
            },
        ];
    }), /an action that posts to the books or the stock/u);
    // BATCH-267, DELIVER-UNIT-1: its own Hand over moves the unit's stock, or its
    // own Return opens a record.
    const handing = (more, booking = {}) => edited((design) => {
        const HAND_OVER = id('operation.unit_start');
        design.operations.push({
            operationId: HAND_OVER,
            lifecycle: 'active',
            effect: { kind: 'capabilityEffect' },
            booking: { operation: 'start', ...booking },
            ...more,
        });
        design.stateMachines
            .flatMap((machine) => machine.transitions)
            .find((one) => one.transitionId === company_rule_fixture_js_1.RETURNED).linkedSteps = [
            {
                kind: 'linkedStep',
                stepId: id('linkedstep.own_hand_over'),
                operationId: HAND_OVER,
                relationId: company_rule_fixture_js_1.HIRE_LOADER,
                time: 'confirmation',
            },
        ];
    });
    strict_1.default.doesNotMatch(handing({}), /posts to|opens another/u);
    strict_1.default.match(handing({}, { stock: { item: 'item' } }), /an action that posts to the books or the stock/u, 'a rule stands on an action that moves stock');
    strict_1.default.match(handing({ opens: { entityId: company_rule_fixture_js_1.HIRE, links: [] } }), /an action that opens another record/u);
    // Its own list posts what it makes.
    strict_1.default.match(edited((design) => {
        const transition = design.stateMachines
            .flatMap((machine) => machine.transitions)
            .find((one) => one.transitionId === company_rule_fixture_js_1.RETURNED);
        transition.linkedSteps = [
            { ...(0, company_rule_fixture_js_1.chargeStep)().step, stepId: id('linkedstep.own') },
            {
                ...(0, company_rule_fixture_js_1.chargeStep)().step,
                stepId: id('linkedstep.own_two'),
                madeBy: id('linkedstep.own'),
            },
        ];
    }), /an action that posts to the books or the stock/u);
});
(0, node_test_1.default)('a rule reads no value the action’s form asks for, no stage, and stands on no built-in record type or missing action', () => {
    const edited = (change) => {
        const design = structuredClone((0, company_rule_fixture_js_1.hireAuthored)([(0, company_rule_fixture_js_1.cleaningRule)()]));
        const transition = design.stateMachines
            .flatMap((machine) => machine.transitions)
            .find((one) => one.transitionId === company_rule_fixture_js_1.RETURNED);
        change(design, transition, design.logicBlocks[0]);
        return refusal(design) ?? 'accepted';
    };
    const use = (block) => block.uses[0];
    strict_1.default.match(edited((_design, transition) => {
        transition.argumentFields = [{ targetId: company_rule_fixture_js_1.HOURS }];
    }), /The action itself writes Hours used, which the rule reads/u);
    strict_1.default.match(edited((_design, _transition, block) => {
        use(block).inputs = [
            {
                port: 'hours',
                fieldId: id('derived_state_field.machine.custom_hire'),
            },
        ];
    }), /The action itself writes the stage, which the rule reads/u);
    strict_1.default.match(edited((_design, _transition, block) => {
        use(block).proposes.transitionId = id('transition.gone');
    }), /The action this rule is on is not there/u);
    strict_1.default.match(edited((design, _transition, block) => {
        const machine = design.stateMachines.find((one) => one.entity.targetId === company_rule_fixture_js_1.HIRE);
        machine.entity = {
            ...machine.entity,
            targetId: id('entity.sales_order'),
        };
        use(block).entityId = id('entity.sales_order');
    }), /an action of a record type you built/u);
    // The action also opens a record: who has the loader then would be read from
    // the action's own steps only.
    strict_1.default.match(edited((design) => {
        const press = design.operations.find((one) => one.operationId === company_rule_fixture_js_1.RETURNED_OP);
        press.opens = { entityId: company_rule_fixture_js_1.CHARGE, links: [] };
    }), /cannot stand on an action that opens another record/u);
});
(0, node_test_1.default)('one merged list: an own step and a rule’s step are refused by the same rule, and two rules run in the order of their positions', () => {
    // The wrong step as the action's own, and as a rule's.
    const wrong = [
        ['a link that is not there', { relationId: id('relation.gone') }],
        [
            'an operation that is no move of the loader',
            { operationId: company_rule_fixture_js_1.RETURNED_OP },
        ],
    ];
    for (const [what, change] of wrong) {
        const step = { ...(0, company_rule_fixture_js_1.serviceStep)().step, ...change };
        const own = structuredClone((0, company_rule_fixture_js_1.hireAuthored)());
        own.stateMachines
            .flatMap((machine) => machine.transitions)
            .find((one) => one.transitionId === company_rule_fixture_js_1.RETURNED).linkedSteps = [step];
        const ruled = structuredClone((0, company_rule_fixture_js_1.hireAuthored)([(0, company_rule_fixture_js_1.cleaningRule)()]));
        const steps = ruled.logicBlocks[0].uses[0].proposes.steps;
        steps.splice(0, 1, { port: 'service', step });
        const said = refusal(own);
        strict_1.default.ok(said, `${what}: the own step was accepted`);
        // On an action that is a step, a rule has its own reason; not these.
        strict_1.default.equal((0, index_js_1.compiledLinkedSteps)((0, index_js_1.mergedSteps)(ruled)).problem?.rule, said, what);
    }
    const first = (0, company_rule_fixture_js_1.cleaningRule)({
        steps: [(0, company_rule_fixture_js_1.serviceStep)()],
        block: { logicBlockId: 'z-first', label: 'First' },
    });
    const second = (0, company_rule_fixture_js_1.cleaningRule)({
        steps: [(0, company_rule_fixture_js_1.chargeStep)()],
        use: {
            proposes: { transitionId: company_rule_fixture_js_1.RETURNED, position: 2, steps: [(0, company_rule_fixture_js_1.chargeStep)()] },
        },
        block: { logicBlockId: 'a-second', label: 'Second' },
    });
    const order = [id('linkedstep.rule_service'), id('linkedstep.rule_charge')];
    strict_1.default.deepEqual(returnedSteps((0, company_rule_fixture_js_1.hireAuthored)([first, second])), order);
    strict_1.default.deepEqual(returnedSteps((0, company_rule_fixture_js_1.hireAuthored)([second, first])), order);
    // Two moves, so that only the position decides.
    const done = (0, company_rule_fixture_js_1.proposed)('done', id('operation.custom_loader_action_service_done'), {
        relationId: id('relation.custom_hire_spare'),
        operationKind: 'move',
    });
    const spare = {
        kind: 'addLink',
        entity: company_rule_fixture_js_1.HIRE,
        label: 'Spare',
        target: company_rule_fixture_js_1.LOADER,
    };
    const third = (0, company_rule_fixture_js_1.cleaningRule)({
        steps: [done],
        use: { proposes: { transitionId: company_rule_fixture_js_1.RETURNED, position: 2, steps: [done] } },
        block: { logicBlockId: 'a-third', label: 'Third' },
    });
    const both = (0, company_rule_fixture_js_1.hireAuthored)([third, first], [spare]);
    strict_1.default.equal(refusal(both), undefined);
    strict_1.default.deepEqual(returnedSteps(both), [id('linkedstep.rule_service'), id('linkedstep.rule_done')], 'the rules do not run by position');
    strict_1.default.match(refusal((0, company_rule_fixture_js_1.hireAuthored)([
        first,
        (0, company_rule_fixture_js_1.cleaningRule)({
            steps: [done],
            block: { logicBlockId: 'a-third', label: 'Third' },
        }),
    ], [spare])), /Two rules of one action have the same place in the order/u);
    // The approver and the compiled catalogue show that same order.
    const text = (0, step_list_words_js_1.stepListSentences)((0, company_rule_fixture_js_1.hireAuthored)([], [spare]), both).join(' ');
    strict_1.default.match(text, /1\. “Needs service”.*\(only when the company rule “First” says yes\); 2\. “Service done”.*\(only when the company rule “Third” says yes\)/u);
    strict_1.default.deepEqual((0, index_js_1.compiledLinkedSteps)((0, index_js_1.mergedSteps)(both))
        .moves.get(company_rule_fixture_js_1.RETURNED_OP)
        .map(({ stepId, rule }) => [stepId, rule?.logicBlockId]), [
        [id('linkedstep.rule_service'), 'z-first'],
        [id('linkedstep.rule_done'), 'a-third'],
    ]);
});
(0, node_test_1.default)('a rule’s steps and the action’s own must be a list that can finish, and at most four steps stand on one action', () => {
    // The charge button works only once the hire is Lost, and Returned leads
    // elsewhere: refused as an own step would be.
    const design = structuredClone((0, company_rule_fixture_js_1.hireAuthored)([(0, company_rule_fixture_js_1.cleaningRule)()]));
    design.documentGenerations[0].gateStateIds = [
        id('state.custom_hire_lost'),
    ];
    strict_1.default.match(refusal(design), /button does not work in the stage the action leads to/u);
    // Own buttons of the loader beside the rule's move of it.
    const gated = structuredClone((0, company_rule_fixture_js_1.hireAuthored)([(0, company_rule_fixture_js_1.cleaningRule)({ steps: [(0, company_rule_fixture_js_1.serviceStep)()] })]));
    const transition = gated.stateMachines
        .flatMap((machine) => machine.transitions)
        .find((one) => one.transitionId === company_rule_fixture_js_1.RETURNED);
    const buttons = ['one', 'two'].map((name, at) => {
        const operationId = id(`operation.loader_${name}`);
        gated.operations.push({
            operationId,
            confirmation: 'humanRequired',
            effect: {
                kind: 'registeredCapabilityEffect',
                capability: { targetId: 'northstar.docgen:capability.generate' },
            },
        });
        gated.documentGenerations.push({
            operationId,
            sourceEntityId: company_rule_fixture_js_1.LOADER,
            gateStateIds: at
                ? [id('state.custom_loader_in_service')]
                : [
                    id('state.custom_loader_in_service'),
                    id('state.custom_loader_ready'),
                ],
            target: { kind: 'create', repeat: 'once' },
        });
        return operationId;
    });
    gated.documentGenerations[1].gateStateIds = [
        id('state.custom_loader_in_service'),
    ];
    gated.documentGenerations.at(-1).gateStateIds = [
        id('state.custom_loader_in_service'),
    ];
    const own = buttons.map((operationId, at) => ({
        ...(0, company_rule_fixture_js_1.chargeStep)().step,
        operationId,
        relationId: company_rule_fixture_js_1.HIRE_LOADER,
        stepId: id(`linkedstep.own_${String(at)}`),
    }));
    transition.linkedSteps = own;
    strict_1.default.equal(refusal(gated), undefined, 'both work in the same stage');
    // Now one of them does not work where the rule brings the loader.
    gated.documentGenerations.at(-1).gateStateIds = [
        id('state.custom_loader_ready'),
    ];
    strict_1.default.match(refusal(gated) ?? 'accepted', /does not work in the stage this list moves the linked record to/u);
    const five = structuredClone((0, company_rule_fixture_js_1.hireAuthored)([(0, company_rule_fixture_js_1.cleaningRule)()]));
    five.stateMachines
        .flatMap((machine) => machine.transitions)
        .find((one) => one.transitionId === company_rule_fixture_js_1.RETURNED).linkedSteps = own
        .concat(own)
        .slice(0, 3)
        .map((step, at) => ({
        ...step,
        stepId: id(`linkedstep.more_${String(at)}`),
    }));
    strict_1.default.match(refusal(five), /up to 4 steps, its own and the rules’ together/u);
});
(0, node_test_1.default)('every check sees a rule’s step: a posting it would skip, a condition it may not bring about, and the compiler as a whole', () => {
    const ruled = (0, company_rule_fixture_js_1.hireAuthored)([(0, company_rule_fixture_js_1.cleaningRule)()]);
    const inService = id('state.custom_loader_in_service');
    const posting = {
        ...ruled,
        postingRules: [
            {
                ruleId: id('posting-rule.loader'),
                sourceTypeId: company_rule_fixture_js_1.LOADER,
                postStepId: id('transition.custom_loader_needs_service'),
                legs: [],
            },
        ],
    };
    strict_1.default.equal((0, posting_rule_js_1.linkedStepBypassesRule)(posting), id('posting-rule.loader'), 'a rule’s step skipped a posting unseen');
    // “Only when the loader is In service”: an own step brings that about, so
    // the action does not wait for it; a rule may answer no, so it does.
    const waits = (authored) => !(0, move_condition_js_1.doneByOwnStep)(authored, (0, index_js_1.mergedSteps)(authored).stateMachines
        .flatMap((machine) => machine.transitions)
        .find((one) => one.transitionId === company_rule_fixture_js_1.RETURNED), {
        kind: 'linkedIn',
        relationId: company_rule_fixture_js_1.HIRE_LOADER,
        stateIds: [inService],
    });
    strict_1.default.ok(waits(ruled), 'the condition was left out because of a rule');
    const own = (0, company_rule_fixture_js_1.hireAuthored)([
        {
            kind: 'addLinkedStep',
            entity: company_rule_fixture_js_1.HIRE,
            action: 'Returned',
            link: company_rule_fixture_js_1.HIRE_LOADER,
            operation: company_rule_fixture_js_1.NEEDS_SERVICE,
        },
    ]);
    strict_1.default.ok(!waits(own));
    // The compiler itself: the compiled action carries the whole list, and a
    // rule that does not go with its action does not compile.
    const { compiled } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, company_rule_fixture_js_1.hireRelease)((0, company_rule_fixture_js_1.hireAuthored)([compiledRule()]))).application;
    const text = compiled.stagedArtifacts
        .map((artifact) => Buffer.from(artifact.canonicalBytes).toString())
        .join('\n');
    for (const port of ['service', 'charge'])
        strict_1.default.ok(text.includes(`"rule":{"logicBlockId":"cleaning-rule","port":"${port}"}`), `the compiled action does not name ${port}`);
    strict_1.default.throws(() => (0, company_rule_fixture_js_1.hireRelease)((0, company_rule_fixture_js_1.hireAuthored)([
        compiledRule(),
        { kind: 'requireApproval', entity: company_rule_fixture_js_1.HIRE, action: 'Returned' },
    ])), 'a rule on an action that needs an approval compiled');
});
(0, node_test_1.default)('the reader number is written only when a rule is there', () => {
    const floors = (authored) => (0, index_js_1.postingOperationReaderFloors)(authored);
    strict_1.default.ok(floors((0, company_rule_fixture_js_1.hireAuthored)([(0, company_rule_fixture_js_1.cleaningRule)()])).includes(index_js_1.COMPANY_RULE_OPERATION_READER));
    for (const [what, authored] of [
        ['customer B', (0, company_rule_fixture_js_1.customerBAuthored)()],
        ['after removal', (0, company_rule_fixture_js_1.hireAuthored)([(0, company_rule_fixture_js_1.cleaningRule)(), company_rule_fixture_js_1.takeOffCleaningRule])],
    ])
        strict_1.default.ok(!floors(authored).includes(index_js_1.COMPANY_RULE_OPERATION_READER), `${what} asks for the reader of a rule`);
});
(0, node_test_1.default)('a rule never runs on a save, and the form that takes steps off lists only the action’s own', () => {
    const design = (0, company_rule_fixture_js_1.hireAuthored)([(0, company_rule_fixture_js_1.cleaningRule)()]);
    strict_1.default.deepEqual((0, logic_block_binding_js_1.logicBlocksUsedOn)(design, company_rule_fixture_js_1.HIRE), []);
    strict_1.default.deepEqual((0, linked_step_js_1.linkedStepRemovals)(design), []);
    strict_1.default.equal((0, linked_step_js_1.linkedStepRemovals)((0, company_rule_fixture_js_1.customerBAuthored)()).length, 1);
});
(0, node_test_1.default)('the approver reads the rule, its steps in order, what it reads, where it does not run, and each example as a sentence', () => {
    const lines = (0, company_rule_review_js_1.companyRuleReviewLines)((0, company_rule_fixture_js_1.hireAuthored)(), (0, company_rule_fixture_js_1.hireAuthored)([(0, company_rule_fixture_js_1.cleaningRule)()]));
    const text = lines.join('\n');
    for (const sentence of [
        'Adds company rule “Cleaning rule” (cleaning-rule), for this application only.',
        '  > More than 250 hours: the loader goes to service and the cleaning is charged.',
        'It runs when a person presses “Returned” on a Hire, and at no other time: not on a save, not on a timer, and not for a workflow, an import or the assistant.',
        'It reads only “Hours used” of the Hire, as stored.',
        'If one of these fields is empty and the rule needs it, “Returned” waits until it is filled in. If the rule itself cannot be worked out, the person is told so and may go on with “Returned” without its steps; the history says so.',
        '“Found” leads to the same stage, and the rule does not run there.',
        'Example “250 hours”: Hours used 250: nothing to add.',
    ])
        strict_1.default.ok(lines.includes(sentence), `missing: ${sentence}\n${text}`);
    strict_1.default.match(text, /It can ask for these steps and no others: 1\. “Needs service” on the Loader.*; 2\. “Raise cleaning charge”/u);
    strict_1.default.match(text, /Example “251 hours”: Hours used 251: asks for “Needs service”.* and “Raise cleaning charge”/u);
    strict_1.default.match(text, /It cannot post, issue, approve or act by itself/u);
    strict_1.default.match(text, / {2}\| const over = input\.hours > 2500;/u);
    strict_1.default.deepEqual((0, company_rule_review_js_1.companyRuleReviewLines)((0, company_rule_fixture_js_1.hireAuthored)([(0, company_rule_fixture_js_1.cleaningRule)()]), (0, company_rule_fixture_js_1.hireAuthored)()), [
        'Takes off company rule “Cleaning rule” (cleaning-rule): “Returned” no longer asks for its steps. Records it already moved or made stay as they are.',
    ]);
    // A workflow that presses the action is named: a person must read the steps
    // from now on. Where the action had steps of its own that was so before.
    const workflow = {
        workflows: [
            {
                workflowId: 'close-hires',
                grants: { operations: [company_rule_fixture_js_1.RETURNED_OP], queries: [] },
            },
        ],
    };
    const refusedWorkflow = (from) => (0, company_rule_review_js_1.companyRuleReviewLines)({ ...from, ...workflow }, {
        ...from,
        ...workflow,
        logicBlocks: (0, company_rule_fixture_js_1.hireAuthored)([(0, company_rule_fixture_js_1.cleaningRule)()]).logicBlocks,
    }).filter((line) => line.includes('close-hires'));
    strict_1.default.deepEqual(refusedWorkflow((0, company_rule_fixture_js_1.hireAuthored)()), [
        'From now on “Returned” is refused to the workflow “close-hires”, because a person must read the steps.',
    ]);
    strict_1.default.deepEqual(refusedWorkflow((0, company_rule_fixture_js_1.customerBAuthored)()), []);
    strict_1.default.doesNotMatch(text, /cannot ask the rule yet/u);
    // Nothing about rules is said of an application that has none.
    strict_1.default.deepEqual((0, company_rule_review_js_1.companyRuleReviewLines)((0, company_rule_fixture_js_1.hireAuthored)(), (0, company_rule_fixture_js_1.customerBAuthored)()), []);
});
(0, node_test_1.default)('a changed result of the engine is named by the rule and its example', async () => {
    const { block } = compiledRule();
    strict_1.default.deepEqual(await (0, logic_block_runtime_js_1.releaseLogicBlockIssues)({ logicBlocks: [block] }), []);
    const changed = {
        ...block,
        compiled: {
            executable: block.compiled.executable.replace('2500', '2400'),
        },
    };
    strict_1.default.deepEqual(await (0, logic_block_runtime_js_1.releaseLogicBlockIssues)({ logicBlocks: [changed] }), [
        '“Cleaning rule”, example “249 hours”: gave {"charge":true,"service":true}, expected {"charge":false,"service":false}.',
        '“Cleaning rule”, example “250 hours”: gave {"charge":true,"service":true}, expected {"charge":false,"service":false}.',
    ]);
});
