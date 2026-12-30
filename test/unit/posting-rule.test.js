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
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const ai_draft_kinds_js_1 = require("../../packages/customization/src/ai-draft-kinds.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const helpers_js_1 = require("../compiler/helpers.js");
const posted_amounts_js_1 = require("../../packages/canonical-model/src/posted-amounts.js");
const documents_js_1 = require("../../packages/compiler/src/documents.js");
const linked_step_admission_js_1 = require("../../packages/compiler/src/linked-step-admission.js");
const posting_rule_step_js_1 = require("../../packages/postgres-provider/src/posting-rule-step.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const posting_rule_fixture_js_1 = require("../helpers/posting-rule-fixture.js");
// POSTING-RULES-1: a declarative posting rule on owner-built documents that
// no engine covers (a forfeited deposit, an internal cost transfer with
// lines), stated through the Customize member and the AI drafter, proved at
// compile and planned per named step (owner ruling 4). The PostgreSQL proof
// that the kernel writes it is test/postgres/posting-rule-step.test.ts.
const COMPANY = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const RECORD = '33333333-3333-4333-8333-333333333333';
const designation = (roleName, accountCode, company = COMPANY, accountCompany = company) => ({
    companyId: company,
    roleId: (0, posting_rule_fixture_js_1.role)(roleName),
    accountId: `acct-${accountCompany}-${accountCode}`,
    accountCode,
    accountCompanyId: accountCompany,
    active: true,
});
const books = (designations, closedThrough = null) => ({
    companyId: COMPANY,
    booksStart: '2026-01-01',
    closedThrough,
    today: '2026-12-18',
    minorUnits: { CAD: 2, USD: 2 },
    designations,
});
const depositBooks = books([
    designation('other_current_liability', '2300'),
    designation('other_income', '4900'),
]);
const depositDoc = (kept = '150.00', revision = 2, date = '2026-12-10') => ({
    sourceTypeId: posting_rule_fixture_js_1.DEPOSIT,
    recordId: RECORD,
    companyId: COMPANY,
    revision,
    date,
    currency: 'CAD',
    values: { [(0, posting_rule_fixture_js_1.deposit)('amount')]: '400.00', [(0, posting_rule_fixture_js_1.deposit)('kept')]: kept },
    links: {},
    lines: [],
});
function customized(extra) {
    return (0, posting_rule_fixture_js_1.postingRuleCustomized)(extra);
}
function normalized(authored) {
    return (0, index_js_1.normalizeApplicationPackage)({
        ...authored,
        package: { ...authored.package, provenance: 'firstParty' },
    });
}
function ruleOf(authored, entity) {
    const rule = (0, index_js_1.postingRulesOf)(normalized(authored)).find((r) => r.sourceTypeId === entity);
    strict_1.default.ok(rule, 'rule recorded');
    return rule;
}
const permissive = {
    companyOwnedEntity: () => true,
    companyScopedRelation: () => true,
    storedLink: () => true,
    kernelMovedMachine: () => false,
};
function compileRule(authored, bindings) {
    const result = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
    return result.status === 'failed'
        ? result.diagnostics.map((d) => d.rule ?? d.code)
        : [];
}
const refusedAs = (plan) => plan.status === 'refused' ? plan.reason : plan.status;
(0, node_test_1.default)('the forfeiture and cost transfer rules from Customize are proved by the compiler', () => {
    const { authored, bindings } = customized([posting_rule_fixture_js_1.forfeitMember, posting_rule_fixture_js_1.transferMember]);
    const rule = ruleOf(authored, posting_rule_fixture_js_1.DEPOSIT);
    strict_1.default.equal(rule.version, 1);
    strict_1.default.match(rule.ruleId, /^northstar\.app:posting\.custom_rule_[0-9a-f]{32}$/u);
    strict_1.default.equal(rule.postStepId, (0, posting_rule_fixture_js_1.step)('deposit_forfeit'));
    strict_1.default.equal(rule.reverseStepId, (0, posting_rule_fixture_js_1.step)('deposit_restore'));
    strict_1.default.equal((0, index_js_1.postingRuleProblem)(normalized(authored), permissive), undefined);
    strict_1.default.deepEqual(compileRule(authored, bindings), []);
    // The kernel's catalog carries the compiled steps and journal sides.
    const catalog = (0, index_js_1.postingRuleCatalog)(normalized(authored));
    const entry = catalog?.rules.find((r) => r.sourceTypeId === posting_rule_fixture_js_1.DEPOSIT);
    strict_1.default.deepEqual(entry?.post, {
        transitionId: (0, posting_rule_fixture_js_1.step)('deposit_forfeit'),
        fromStateId: 'northstar.app:state.custom_deposit_held',
        toStateId: 'northstar.app:state.custom_deposit_forfeited',
    });
    strict_1.default.deepEqual(entry?.legs.map((l) => [l.side, l.roleId]), [
        ['D', (0, posting_rule_fixture_js_1.role)('other_current_liability')],
        ['C', (0, posting_rule_fixture_js_1.role)('other_income')],
    ]);
});
(0, node_test_1.default)('an unbalanced posting rule is refused on apply and at compile', () => {
    const unbalanced = {
        ...posting_rule_fixture_js_1.forfeitMember,
        legs: [
            posting_rule_fixture_js_1.forfeitMember.legs[0],
            {
                ...posting_rule_fixture_js_1.forfeitMember.legs[1],
                amount: { kind: 'field', fieldId: (0, posting_rule_fixture_js_1.deposit)('amount') },
            },
        ],
    };
    const refused = customization.applyCustomizationPatches((0, posting_rule_fixture_js_1.postingRuleCustomized)().authored, [customization.CustomizationPatchSchema.parse(unbalanced)]);
    strict_1.default.equal(refused.status, 'refused', 'unbalanced rule admitted on apply');
    // The same rule written past the member still fails the compiler's proof.
    const { authored, bindings } = customized([posting_rule_fixture_js_1.forfeitMember]);
    authored.postingRules[0].legs[1].amount = {
        kind: 'field',
        fieldId: (0, posting_rule_fixture_js_1.deposit)('amount'),
    };
    strict_1.default.deepEqual(compileRule(authored, bindings), ['postingRule.unbalanced'], 'unbalanced rule admitted at compile');
});
(0, node_test_1.default)('owner ruling 1: no rule may post retained earnings or any system-controlled role', () => {
    for (const name of [
        'receivable',
        'payable',
        'customer_deposits',
        'customer_credit',
        'supplier_prepayments',
        'supplier_credit',
        'retained_earnings',
        'currency_clearing',
        'rounding_difference',
        'opening_balance',
        'inventory_asset',
        'cost_of_sales',
        'purchase_price_variance',
        'tax_payable',
    ])
        strict_1.default.equal(index_js_1.POSTING_RULE_ROLES[(0, posting_rule_fixture_js_1.role)(name)], undefined, `system-controlled role ${name} admitted`);
    const { authored } = customized([posting_rule_fixture_js_1.forfeitMember]);
    for (const name of ['customer_deposits', 'retained_earnings']) {
        const changed = structuredClone(authored);
        changed.postingRules[0].legs[0].roleId = (0, posting_rule_fixture_js_1.role)(name);
        strict_1.default.equal((0, index_js_1.postingRuleProblem)(normalized(changed), permissive)?.reason, 'postingRule.role:kept_from_deposit', `system-controlled role ${name} admitted`);
    }
    // The member refuses it before the candidate compiles; a party or open
    // item cannot even be stated (the rule schema has no such field).
    const member = {
        ...posting_rule_fixture_js_1.forfeitMember,
        legs: [
            { ...posting_rule_fixture_js_1.forfeitMember.legs[0], roleId: (0, posting_rule_fixture_js_1.role)('receivable') },
            posting_rule_fixture_js_1.forfeitMember.legs[1],
        ],
    };
    const refused = customization.applyCustomizationPatches((0, posting_rule_fixture_js_1.postingRuleCustomized)().authored, [customization.CustomizationPatchSchema.parse(member)]);
    strict_1.default.equal(refused.status, 'refused');
    strict_1.default.throws(() => customization.CustomizationPatchSchema.parse({
        ...posting_rule_fixture_js_1.forfeitMember,
        legs: [
            { ...posting_rule_fixture_js_1.forfeitMember.legs[0], openItem: true },
            posting_rule_fixture_js_1.forfeitMember.legs[1],
        ],
    }));
    // A cash role is allowed, and always named on its own line.
    const cash = (0, index_js_1.postingRuleLegRows)([
        { ...posting_rule_fixture_js_1.forfeitMember.legs[0], roleId: (0, posting_rule_fixture_js_1.role)('cash') },
        posting_rule_fixture_js_1.forfeitMember.legs[1],
    ]);
    strict_1.default.equal(cash.cashNotice, 'This posting moves money in Cash outside the payment path.');
    strict_1.default.equal((0, index_js_1.postingRuleLegRows)(posting_rule_fixture_js_1.forfeitMember.legs).cashNotice, null);
});
(0, node_test_1.default)('the compiler refuses steps, amounts and dimension links a rule may not use', () => {
    const { authored } = customized([posting_rule_fixture_js_1.forfeitMember, posting_rule_fixture_js_1.transferMember]);
    const cases = [
        [
            'postingRule.role:kept_from_deposit',
            (r) => (r.legs[0].roleId = (0, posting_rule_fixture_js_1.role)('inventory_asset')),
        ],
        ['postingRule.step', (r) => (r.postStepId = (0, posting_rule_fixture_js_1.step)('cost_transfer_approve'))],
        ['postingRule.step', (r) => (r.postStepId = (0, posting_rule_fixture_js_1.step)('deposit_nowhere'))],
        ['postingRule.reverseStep', (r) => (r.reverseStepId = r.postStepId)],
        [
            'postingRule.amount:forfeit_income',
            (r) => (r.legs[1].amount.fieldId = (0, posting_rule_fixture_js_1.deposit)('name')),
        ],
        ['postingRule.lines:kept_from_deposit', (r) => (r.legs[0].scope = 'line')],
        [
            'postingRule.dimension:kept_from_deposit',
            (r) => (r.legs[0].dimensionRelationId = posting_rule_fixture_js_1.DEPOSIT_CLIENT),
        ],
        ['postingRule.date', (r) => (r.dateFieldId = (0, posting_rule_fixture_js_1.deposit)('currency'))],
    ];
    for (const [reason, mutate] of cases) {
        const changed = structuredClone(authored);
        mutate(changed.postingRules.find((r) => r.sourceTypeId === posting_rule_fixture_js_1.DEPOSIT));
        strict_1.default.deepEqual((0, index_js_1.postingRuleProblem)(normalized(changed), permissive)?.reason, reason);
    }
    const owned = (0, index_js_1.postingRuleProblem)(normalized(authored), {
        ...permissive,
        companyOwnedEntity: (id) => id !== posting_rule_fixture_js_1.TRANSFER,
    });
    strict_1.default.equal(owned?.reason, 'postingRule.source');
});
(0, node_test_1.default)('a step a capability moves never carries a rule (review L4)', () => {
    // A capability's state writer moves records without the posting kernel: a
    // rule on such an edge would leave the books behind the document.
    const { authored } = customized([posting_rule_fixture_js_1.forfeitMember]);
    strict_1.default.equal((0, index_js_1.postingRuleProblem)(normalized(authored), permissive), undefined);
    for (const moved of [(0, posting_rule_fixture_js_1.step)('deposit_forfeit'), (0, posting_rule_fixture_js_1.step)('deposit_restore')]) {
        const definition = structuredClone(normalized(authored));
        definition.operations.push({
            operationId: 'northstar.app:operation.custom_deposit_capability_move',
            lifecycle: 'active',
            effect: {
                kind: 'registeredCapabilityEffect',
                transitions: [{ targetId: moved }],
            },
        });
        strict_1.default.equal((0, index_js_1.postingRuleProblem)(definition, permissive)?.reason, moved === (0, posting_rule_fixture_js_1.step)('deposit_forfeit')
            ? 'postingRule.step'
            : 'postingRule.reverseStep', 'a rule was admitted on a step a capability moves');
    }
    // Nor a step out of the posted state: only the reverse step leaves it.
    // (Recheck shares Restore's edge, so the case needs an edge of its own.)
    const definition = structuredClone(normalized(authored));
    const machine = definition.stateMachines.find((m) => m.entity.targetId === posting_rule_fixture_js_1.DEPOSIT && m.lifecycle === 'active');
    machine.transitions.push({
        transitionId: (0, posting_rule_fixture_js_1.step)('deposit_write_off'),
        fromState: { targetId: 'northstar.app:state.custom_deposit_forfeited' },
        toState: { targetId: 'northstar.app:state.custom_deposit_returned' },
    });
    definition.operations.push({
        operationId: 'northstar.app:operation.custom_deposit_capability_move',
        lifecycle: 'active',
        effect: {
            kind: 'registeredCapabilityEffect',
            transitions: [{ targetId: (0, posting_rule_fixture_js_1.step)('deposit_write_off') }],
        },
    });
    strict_1.default.equal((0, index_js_1.postingRuleProblem)(definition, permissive)?.reason, 'postingRule.capabilityLeavesPosted', 'a capability may move a posted record out of its posted state');
});
(0, node_test_1.default)('a customer decision never takes a ruled step or touches the posted state (fourth review R1)', () => {
    // Orchestrator ruling 1 (fourth round): a customer link's Approve/Decline
    // moves the record by the contact writer (migration 0127), never the
    // posting kernel or the lock. Deposit: Held -Forfeit-> Forfeited (posted),
    // Restore is the reverse step.
    const { authored } = customized([posting_rule_fixture_js_1.forfeitMember]);
    const action = (local) => `northstar.app:operation.custom_deposit_action_${local}`;
    const none = 'northstar.app:operation.custom_deposit_none';
    const withLink = (approve, decline, change) => {
        const definition = structuredClone(normalized(authored));
        change?.(definition);
        definition.customerLinks = [
            {
                schemaVersion: 'v6',
                definitionId: 'northstar.app:customer_link.custom_deposit_decide',
                entityId: posting_rule_fixture_js_1.DEPOSIT,
                purpose: {
                    kind: 'decide',
                    approveOperationId: approve,
                    declineOperationId: decline,
                },
            },
        ];
        return definition;
    };
    const writeOff = (definition) => {
        // A move out of the posted state that is neither the post nor the
        // reverse step (Recheck shares Restore's edge, so it gets its own).
        definition.stateMachines
            .find((m) => m.entity.targetId === posting_rule_fixture_js_1.DEPOSIT)
            .transitions.push({
            transitionId: (0, posting_rule_fixture_js_1.step)('deposit_write_off'),
            fromState: { targetId: (0, posting_rule_fixture_js_1.state)('deposit_forfeited') },
            toState: { targetId: (0, posting_rule_fixture_js_1.state)('deposit_returned') },
        });
        definition.operations.push({
            operationId: action('write_off'),
            lifecycle: 'active',
            effect: {
                kind: 'transitionStateEffect',
                transition: { targetId: (0, posting_rule_fixture_js_1.step)('deposit_write_off') },
            },
        });
    };
    const reverseOnReturn = (definition) => {
        // L1: the reverse step need not start in the posted state, so the
        // reverse branch is proved on its own (Return: Held to Returned).
        definition.postingRules[0].reverseStepId = (0, posting_rule_fixture_js_1.step)('deposit_return');
    };
    const cases = [
        ['post step', withLink(action('forfeit'), none)],
        ['reverse step', withLink(action('return'), none, reverseOnReturn)],
        ['leaves the posted state', withLink(action('write_off'), none, writeOff)],
    ];
    for (const [branch, definition] of cases) {
        strict_1.default.equal((0, index_js_1.postingRuleProblem)(definition, permissive)?.reason, 'postingRule.customerDecision', `a customer decision on the ${branch} was admitted`);
        const link = definition.customerLinks[0].purpose;
        strict_1.default.equal((0, documents_js_1.customerDecisionRefusal)(definition, posting_rule_fixture_js_1.DEPOSIT, [
            link.approveOperationId,
            link.declineOperationId,
        ]), index_js_1.POSTING_RULE_CUSTOMER_DECISION_REFUSAL, `the customer link check admitted a decision on the ${branch}`);
    }
    // Admitted: a decide link on the ruled type whose moves never touch the
    // posted state (Return: Held to Returned, with Restore the reverse step).
    const clear = withLink(action('return'), none);
    strict_1.default.equal((0, index_js_1.postingRuleProblem)(clear, permissive), undefined);
    strict_1.default.notEqual((0, documents_js_1.customerDecisionRefusal)(clear, posting_rule_fixture_js_1.DEPOSIT, [
        action('return'),
        none,
    ]), index_js_1.POSTING_RULE_CUSTOMER_DECISION_REFUSAL);
    // Without a rule the customer link check says nothing about posting.
    const unruled = structuredClone(clear);
    delete unruled.postingRules;
    strict_1.default.notEqual((0, documents_js_1.customerDecisionRefusal)(unruled, posting_rule_fixture_js_1.DEPOSIT, [
        action('forfeit'),
        action('return'),
    ]), index_js_1.POSTING_RULE_CUSTOMER_DECISION_REFUSAL);
});
(0, node_test_1.default)('a linked step never takes a ruled step or touches the posted state (POSTING-RULES-2, review H1)', () => {
    // Orchestrator ruling 1 (refuse): a linked step runs the Deposit's move by
    // the press's shared preparation and never calls the posting kernel.
    // Deposit: Held -Forfeit-> Forfeited (posted); Restore is the reverse step;
    // Recheck leaves the posted state by another edge; Return never touches it.
    const refusedMoves = ['forfeit', 'restore', 'recheck'];
    for (const move of refusedMoves) {
        for (const [order, members] of [
            ['rule first', [posting_rule_fixture_js_1.forfeitMember, ...posting_rule_fixture_js_1.handoffPatches, (0, posting_rule_fixture_js_1.handoffStep)(move)]],
            ['step first', [...posting_rule_fixture_js_1.handoffPatches, (0, posting_rule_fixture_js_1.handoffStep)(move), posting_rule_fixture_js_1.forfeitMember]],
        ]) {
            const { authored, bindings } = customized(members);
            const definition = normalized(authored);
            strict_1.default.equal((0, index_js_1.postingRuleProblem)(definition, permissive)?.reason, 'postingRule.linkedStep', `the model admitted a linked step on ${move} (${order})`);
            strict_1.default.equal((0, linked_step_admission_js_1.linkedStepProblem)(definition, undefined, {
                progressOperationIds: new Set(),
                revision: definition,
            })?.rule, index_js_1.POSTING_RULE_LINKED_STEP_REFUSAL, `the linked-step check admitted a step on ${move} (${order})`);
            // Saved through Customize, the candidate's compile refuses it by the
            // plain sentence.
            strict_1.default.ok(compileRule(authored, bindings).includes(index_js_1.POSTING_RULE_LINKED_STEP_REFUSAL), `the compiler admitted a linked step on ${move} (${order}): ${compileRule(authored, bindings).join(' | ')}`);
        }
    }
    // Admitted: the step on Return (Held to Returned) never meets the rule.
    const { authored, bindings } = customized([
        posting_rule_fixture_js_1.forfeitMember,
        ...posting_rule_fixture_js_1.handoffPatches,
        (0, posting_rule_fixture_js_1.handoffStep)('return'),
    ]);
    const clear = normalized(authored);
    strict_1.default.equal((0, index_js_1.postingRuleProblem)(clear, permissive), undefined);
    strict_1.default.notEqual((0, linked_step_admission_js_1.linkedStepProblem)(clear, undefined, {
        progressOperationIds: new Set(),
        revision: clear,
    })?.rule, index_js_1.POSTING_RULE_LINKED_STEP_REFUSAL);
    strict_1.default.deepEqual(compileRule(authored, bindings), []);
    // Without a rule the step on Forfeit is an ordinary linked move.
    const unruled = customized([...posting_rule_fixture_js_1.handoffPatches, (0, posting_rule_fixture_js_1.handoffStep)('forfeit')]);
    strict_1.default.deepEqual(compileRule(unruled.authored, unruled.bindings), []);
});
(0, node_test_1.default)('the linked move refuses a ruled step at run time too (POSTING-RULES-3, review M-2)', () => {
    // The interpreter's backstop reads the release's own query catalog and the
    // linked move's compiled effect. A release the compiler admits (the step
    // on Return) gives it real inputs; the other deposit moves are the ones
    // the compile refuses beside a linked step.
    const { authored, bindings } = customized([
        posting_rule_fixture_js_1.forfeitMember,
        ...posting_rule_fixture_js_1.handoffPatches,
        (0, posting_rule_fixture_js_1.handoffStep)('return'),
    ]);
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
    strict_1.default.ok(compiled.status === 'compiled');
    const queries = (0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog);
    const moves = new Map((0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)((0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog))
        .filter((operation) => operation.effect.kind === 'transitionStateEffect')
        .map((operation) => [
        operation.operationId,
        {
            transitionId: operation.effect.transition.targetId,
            fromStateId: operation.effect.fromStateId,
            toStateId: operation.effect.toStateId,
        },
    ]));
    const move = (local) => moves.get((0, posting_rule_fixture_js_1.depositAction)(local));
    for (const local of ['forfeit', 'restore', 'recheck'])
        strict_1.default.equal((0, posting_rule_step_js_1.linkedMoveBypassesRule)(queries, posting_rule_fixture_js_1.DEPOSIT, move(local)), true, `a linked move took the deposit's ${local} past its posting rule at run time`);
    strict_1.default.equal((0, posting_rule_step_js_1.linkedMoveBypassesRule)(queries, posting_rule_fixture_js_1.DEPOSIT, move('return')), false);
    strict_1.default.equal((0, posting_rule_step_js_1.linkedMoveBypassesRule)(queries, posting_rule_fixture_js_1.HANDOFF, move('forfeit')), false);
    // A catalog the compile would refuse beside this step: Return is the post.
    const returnAsPost = structuredClone(queries);
    returnAsPost.postingRules.rules[0].post.transitionId =
        move('return').transitionId;
    strict_1.default.equal((0, posting_rule_step_js_1.linkedMoveBypassesRule)(returnAsPost, posting_rule_fixture_js_1.DEPOSIT, move('return')), true, "a linked move took a posting rule's post step at run time");
    strict_1.default.equal((0, posting_rule_step_js_1.postingRuleRefusalMessage)('postingRule.linkedStep'), index_js_1.POSTING_RULE_LINKED_STEP_REFUSAL);
});
(0, node_test_1.default)('a type whose machine a platform engine moves never carries a rule (fourth review census)', () => {
    // The sales order, purchase order and bookkeeping draft machines are moved
    // by engine writers that declare no moves and never meet the kernel.
    const { authored } = customized([posting_rule_fixture_js_1.forfeitMember]);
    strict_1.default.equal((0, index_js_1.postingRuleProblem)(normalized(authored), {
        ...permissive,
        kernelMovedMachine: (id) => id === 'northstar.app:machine.custom_deposit',
    })?.reason, 'postingRule.kernelMoved', 'a rule was admitted on an engine-moved machine');
    // Through the compiler: a rule on the sales order's generic Cancel (Draft
    // to Cancelled) while the fulfilment engine's Cancel also reaches Cancelled.
    const onOrder = structuredClone(authored);
    Object.assign(onOrder.postingRules[0], {
        sourceTypeId: 'northstar.app:entity.sales_order',
        postStepId: 'northstar.app:transition.sales_order_draft_cancel',
    });
    delete onOrder.postingRules[0].reverseStepId;
    strict_1.default.ok(compileRule(onOrder, (0, posting_rule_fixture_js_1.postingRuleCustomized)([posting_rule_fixture_js_1.forfeitMember]).bindings).includes('postingRule.kernelMoved'), 'the compiler admitted a rule on an engine-moved machine');
});
(0, node_test_1.default)('admission refuses a release whose posting rule catalog differs from the definition', async () => {
    const { authored, bindings } = customized([posting_rule_fixture_js_1.forfeitMember]);
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
    strict_1.default.ok(compiled.status === 'compiled', 'the rule compiles');
    const { documentPostingReleaseProblem } = await import('../../packages/compiler/src/document-posting-admission.js');
    const { projectionPayload } = await import('../compiler/helpers.js');
    const { PROJECTION_FAMILY_IDS } = await import('../../packages/compiler/src/protocol.js');
    const operations = projectionPayload(compiled, PROJECTION_FAMILY_IDS.operationCatalog);
    const queries = projectionPayload(compiled, PROJECTION_FAMILY_IDS.queryCatalog);
    const storage = projectionPayload(compiled, PROJECTION_FAMILY_IDS.storageTarget);
    const definition = normalized(authored);
    strict_1.default.equal(documentPostingReleaseProblem(definition, operations, queries, storage), undefined);
    // The kernel posts what the query catalog says: a catalog whose leg moved
    // to the other side is refused, never posted.
    const tampered = structuredClone(queries);
    const leg = tampered.postingRules.rules[0].legs[0];
    leg.side = leg.side === 'D' ? 'C' : 'D';
    strict_1.default.equal(documentPostingReleaseProblem(definition, operations, tampered, storage)
        ?.reason, 'postingRuleCatalog', 'a tampered posting rule catalog was admitted');
});
(0, node_test_1.default)('a dimension link must keep the company on both ends (review D3)', () => {
    // A company-owned cost object reached through the line's link: admitted
    // only when the relation's key carries the company on both ends.
    const { authored } = customized([posting_rule_fixture_js_1.transferMember]);
    const definition = structuredClone(normalized(authored));
    const lines = definition.relations.find((r) => r.ownership === 'parentScopedChild' &&
        r.targetEntity.targetId === posting_rule_fixture_js_1.TRANSFER);
    const link = 'northstar.app:relation.custom_cost_transfer_lines_charge_to';
    definition.costObjects = [{ entityId: posting_rule_fixture_js_1.TRANSFER }];
    definition.relations.push({
        ...structuredClone(lines),
        relationId: link,
        ownership: 'reference',
        cardinality: 'manyToOne',
        required: false,
    });
    definition.postingRules[0].legs[0].dimensionRelationId = link;
    const problem = (context) => (0, index_js_1.postingRuleProblem)(definition, { ...permissive, ...context })?.reason;
    strict_1.default.equal(problem({}), undefined);
    strict_1.default.equal(problem({ companyScopedRelation: (id) => id !== link }), 'postingRule.dimension:to_expense', 'a dimension link that crosses companies was admitted');
    // A tenant-shared target is never a cost object.
    strict_1.default.equal(problem({ companyOwnedEntity: (id) => id !== posting_rule_fixture_js_1.TRANSFER }), 'postingRule.source');
    // On a balance-sheet role a dimension is refused.
    definition.postingRules[0].legs[1].dimensionRelationId = link;
    definition.postingRules[0].legs[1].scope = 'line';
    definition.postingRules[0].legs[1].amount = {
        kind: 'field',
        fieldId: (0, posting_rule_fixture_js_1.transferLine)('amount'),
    };
    strict_1.default.equal(problem({}), 'postingRule.dimension:out_of_prepaid');
});
(0, node_test_1.default)('the drafter states the same rule the visual builder records, with its targets listed', async () => {
    const { authored } = customized([]);
    const definition = normalized(authored);
    const targets = customization.customizationTargets(definition);
    const deposit = targets.postingRuleTargets?.find((t) => t.entityId === posting_rule_fixture_js_1.DEPOSIT);
    strict_1.default.ok(deposit, 'the drafter is offered the deposit type');
    strict_1.default.ok(deposit.steps.some((s) => s.transitionId === (0, posting_rule_fixture_js_1.step)('deposit_forfeit')));
    strict_1.default.ok(deposit.roleIds.includes((0, posting_rule_fixture_js_1.role)('other_income')));
    strict_1.default.ok(!deposit.roleIds.includes((0, posting_rule_fixture_js_1.role)('receivable')), 'the drafter is offered a system-controlled role');
    const drafted = await customization.draftPatchFromRequest({
        modelId: 'scripted',
        next: async (request) => {
            if ((0, drafting_kind_choice_js_1.choosesKinds)(request))
                return (0, drafting_kind_choice_js_1.kindChoice)([{ kind: 'addPostingRule' }]);
            return {
                text: '',
                toolCalls: [
                    {
                        id: 'PR01',
                        name: customization.DRAFT_CUSTOMIZATION_TOOL,
                        input: posting_rule_fixture_js_1.forfeitMember,
                    },
                ],
            };
        },
    }, 'When a deposit is forfeited, book the kept amount as other income out of the deposits held.', targets, { definition: definition });
    strict_1.default.ok(drafted.status === 'parsed', JSON.stringify(drafted));
    strict_1.default.deepEqual(drafted.patch, customization.CustomizationPatchSchema.parse(posting_rule_fixture_js_1.forfeitMember));
});
(0, node_test_1.default)('a posting rule is in the one derivation of frozen values, active or ended (POSTING-RULES-2, review M1)', () => {
    // An ended rule on a stored total of the lines: the ticket's posted state
    // holds it, the total and every line amount it is computed from are frozen.
    const { authored, bindings } = customized([
        posting_rule_fixture_js_1.forfeitMember,
        ...posting_rule_fixture_js_1.endedTotalPatches,
        ...(0, posting_rule_fixture_js_1.endedTotalRule)(),
    ]);
    const queryCatalog = {
        postingRules: (0, index_js_1.postingRuleCatalog)(normalized(authored)),
    };
    const rules = (0, posted_amounts_js_1.catalogPostingRules)(queryCatalog);
    const ticketRule = rules.find((r) => r.sourceTypeId === posting_rule_fixture_js_1.JOB_TICKET);
    strict_1.default.equal(ticketRule?.retired, true, 'the ticket rule is ended');
    // Every ID-bearing key of a catalog rule is classified (none falls to
    // the unclassified default), and a rule reads exactly its date,
    // currency and amounts.
    const keys = new Set();
    const walk = (value, key) => {
        if (typeof value === 'string') {
            if (/^[a-z][a-z0-9.]*:[a-z]/u.test(value))
                keys.add(key);
        }
        else if (Array.isArray(value))
            value.forEach((v) => walk(v, key));
        else if (value && typeof value === 'object')
            for (const [k, v] of Object.entries(value))
                walk(v, k);
    };
    for (const rule of rules)
        walk(rule, '');
    strict_1.default.deepEqual([...keys].filter((key) => !Object.hasOwn(posted_amounts_js_1.POSTING_REFERENCE_CLASS, key)), [], 'a posting rule key is neither frozen, free nor structural');
    strict_1.default.deepEqual([...(0, posted_amounts_js_1.postingRuleReadIds)(ticketRule)].sort(), [
        (0, posting_rule_fixture_js_1.jobTicket)('currency'),
        (0, posting_rule_fixture_js_1.jobTicket)('ticket_date'),
        (0, posting_rule_fixture_js_1.jobTicket)('total'),
    ].sort());
    // The compiled operation catalog of the same definition.
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
    strict_1.default.ok(compiled.status === 'compiled');
    const catalog = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)((0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog));
    strict_1.default.ok(catalog.length > 0, 'no operation catalog');
    const frozen = (0, posted_amounts_js_1.frozenValueIds)(catalog, [], rules);
    for (const id of [
        (0, posting_rule_fixture_js_1.jobTicket)('total'),
        (0, posting_rule_fixture_js_1.jobTicketLine)('amount'),
        (0, posting_rule_fixture_js_1.deposit)('kept'),
        (0, posting_rule_fixture_js_1.deposit)('received_on'),
    ])
        strict_1.default.ok(frozen.has(id), `${id} is not frozen`);
    strict_1.default.equal(frozen.has((0, posting_rule_fixture_js_1.deposit)('name')), false, 'a free field froze');
    // Without the rules nothing of theirs is frozen.
    strict_1.default.equal((0, posted_amounts_js_1.frozenValueIds)(catalog).has((0, posting_rule_fixture_js_1.jobTicket)('total')), false);
    // Posted in the post step's to-state, the header and (through the stored
    // total) its lines.
    const posted = `northstar.app:state.custom_job_ticket_posted`;
    // (A document posting's line rule is offered for every type and applied
    // only where its link starts, so only the rules' own are compared.)
    const ruled = (entity, given = rules) => (0, posted_amounts_js_1.postedAmountRules)(catalog, entity, given)
        .filter((r) => r.posted === posted)
        .map((r) => [r.relationId, r.postingRule]);
    strict_1.default.deepEqual(ruled(posting_rule_fixture_js_1.JOB_TICKET), [[null, true]], 'a ruled record is not held in its posted state');
    strict_1.default.deepEqual(ruled(posting_rule_fixture_js_1.JOB_TICKET_LINES), [['northstar.app:relation.custom_job_ticket_lines_parent', true]], 'the lines a ruled total reads do not follow their document');
    strict_1.default.deepEqual(ruled(posting_rule_fixture_js_1.JOB_TICKET_LINES, []), []);
    // BATCH-249C: an ended rule's hold names its rule and is marked ended, so
    // the freeze asks the kernel whether the rule still holds the record.
    strict_1.default.deepEqual((0, posted_amounts_js_1.postedAmountRules)(catalog, posting_rule_fixture_js_1.JOB_TICKET, rules)
        .filter((r) => r.posted === posted)
        .map((r) => [r.ruleId, r.retired]), [[ticketRule?.ruleId, true]], 'an ended rule holds every record in its posted state');
});
(0, node_test_1.default)('the drafter keeps its posting-rule sentences (POSTING-RULES-2, review M3)', () => {
    const kinds = ai_draft_kinds_js_1.DRAFTER_KINDS;
    const add = kinds.addPostingRule.guidance;
    strict_1.default.match(add, /post to the books when it takes a named step/u);
    strict_1.default.match(add, /Debits and credits must read the same amounts/u);
    strict_1.default.match(add, /No linked step, customer decision or capability/u);
    strict_1.default.match(kinds.endPostingRule.guidance, /its reverse step still reverses what it posted/u);
});
(0, node_test_1.default)('a member replaces or ends a rule through the same path; an ended rule still reverses', () => {
    const { authored } = customized([posting_rule_fixture_js_1.forfeitMember]);
    const again = customization.applyCustomizationPatches(authored, [
        customization.CustomizationPatchSchema.parse(posting_rule_fixture_js_1.forfeitMember),
    ]);
    strict_1.default.equal(again.status, 'refused', 'a second rule was added silently');
    const replaced = customization.applyCustomizationPatches(authored, [
        customization.CustomizationPatchSchema.parse({
            ...posting_rule_fixture_js_1.forfeitMember,
            replace: true,
            legs: [
                {
                    ...posting_rule_fixture_js_1.forfeitMember.legs[0],
                    amount: { kind: 'field', fieldId: (0, posting_rule_fixture_js_1.deposit)('amount') },
                },
                {
                    ...posting_rule_fixture_js_1.forfeitMember.legs[1],
                    amount: { kind: 'field', fieldId: (0, posting_rule_fixture_js_1.deposit)('amount') },
                },
            ],
        }),
    ]);
    strict_1.default.ok(replaced.status === 'applied', JSON.stringify(replaced));
    const next = ruleOf(replaced.authored, posting_rule_fixture_js_1.DEPOSIT);
    strict_1.default.equal(next.version, 2);
    // Review L6: a replacement that drops the reverse step would leave every
    // record the rule posted with no way back.
    const withoutReverse = { ...posting_rule_fixture_js_1.forfeitMember };
    delete withoutReverse.reverseStep;
    const stranded = customization.applyCustomizationPatches(authored, [
        customization.CustomizationPatchSchema.parse({
            ...withoutReverse,
            replace: true,
        }),
    ]);
    strict_1.default.equal(stranded.status, 'refused', 'a replacement dropped the reverse step of posted records');
    // BATCH-249C: review R3's step check would refuse this too; the L6
    // refusal answers first and says why.
    strict_1.default.ok(stranded.status === 'refused');
    strict_1.default.match(stranded.message, /a replacement keeps one, so every record it posted can still be reversed/u, 'a replacement dropped the reverse step of posted records');
    strict_1.default.equal(next.ruleId, ruleOf(authored, posting_rule_fixture_js_1.DEPOSIT).ruleId);
    const ended = customization.applyCustomizationPatches(authored, [
        customization.CustomizationPatchSchema.parse({
            kind: 'endPostingRule',
            schemaVersion: 'v6',
            entity: posting_rule_fixture_js_1.DEPOSIT,
        }),
    ]);
    strict_1.default.ok(ended.status === 'applied', JSON.stringify(ended));
    const retired = ruleOf(ended.authored, posting_rule_fixture_js_1.DEPOSIT);
    strict_1.default.equal(retired.retired, true);
    strict_1.default.equal((0, index_js_1.postingRuleProblem)(normalized(ended.authored), permissive), undefined);
    // The ended rule's post step posts nothing; its reverse step still mirrors.
    const posted = (0, index_js_1.planPostingRuleEntry)(ruleOf(authored, posting_rule_fixture_js_1.DEPOSIT), depositDoc(), depositBooks, index_js_1.NOTHING_HELD, 'post');
    strict_1.default.ok(posted.status === 'post');
    const held = (0, index_js_1.holdPosted)(index_js_1.NOTHING_HELD, posted.request);
    strict_1.default.deepEqual((0, index_js_1.planPostingRuleEntry)(retired, depositDoc(), depositBooks, index_js_1.NOTHING_HELD, 'post'), { status: 'nothing' });
    strict_1.default.equal((0, index_js_1.planPostingRuleEntry)(retired, depositDoc(), depositBooks, held, 'reverse')
        .status, 'post');
    // The approver reads every leg before approving, and the end.
    const text = (from, to) => customization.renderReleaseDiff({
        diff: { changes: [] },
        from: normalized(from),
        to: normalized(to),
        storage: [],
    }).text;
    const added = text(customized([]).authored, authored);
    strict_1.default.match(added, /Posts Deposit to the books on “Forfeit”/u);
    strict_1.default.match(added, /Debit Other current liability: Kept/u);
    strict_1.default.match(added, /Credit Other income: Kept/u);
    strict_1.default.match(added, /“Restore” posts the exact mirror/u);
    strict_1.default.match(added, /While posted, a Deposit cannot be changed where the rule reads it, archived, or moved by any step but “Restore”/u);
    strict_1.default.match(text(authored, ended.authored), /Ends the posting rule of Deposit/u);
    // Orchestrator ruling (third round): held from the post step even when it
    // posted nothing.
    strict_1.default.match(added, /A Deposit that has taken “Forfeit” is held this way even when it posted nothing\./u);
});
(0, node_test_1.default)('the compiler refuses a rule whose posted state is the initial state (orchestrator ruling, third round)', () => {
    const { authored } = customized([posting_rule_fixture_js_1.forfeitMember, posting_rule_fixture_js_1.transferMember]);
    const definition = normalized(authored);
    strict_1.default.equal((0, index_js_1.postingRuleProblem)(definition, permissive), undefined);
    const deposits = (changed) => changed.postingRules.find((r) => r.sourceTypeId === posting_rule_fixture_js_1.DEPOSIT);
    // Ruling (third round): no record is created standing in the posted state.
    const initial = structuredClone(authored);
    deposits(initial).postStepId = (0, posting_rule_fixture_js_1.step)('deposit_restore');
    delete deposits(initial).reverseStepId;
    strict_1.default.equal((0, index_js_1.postingRuleProblem)(normalized(initial), permissive)?.reason, 'postingRule.postedInitial', 'a rule posting into the initial state was admitted');
});
(0, node_test_1.default)('a line fill on a ruled type may not name the posted state (third review R1 (b))', () => {
    const id = (kind, local) => `northstar.app:${kind}.custom_${local}`;
    const fillOf = (states) => {
        const { authored, bindings } = customized([
            posting_rule_fixture_js_1.transferMember,
            {
                kind: 'addRecordType',
                label: 'Pattern',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Batch', type: 'decimal', scale: 2 },
                ],
            },
            {
                kind: 'addLineTable',
                entity: id('entity', 'pattern'),
                label: 'Lines',
                fields: [{ label: 'Note', type: 'text' }],
            },
            {
                kind: 'addField',
                entity: posting_rule_fixture_js_1.TRANSFER,
                field: { label: 'Ordered', type: 'decimal', scale: 2 },
            },
            {
                kind: 'addLink',
                entity: posting_rule_fixture_js_1.TRANSFER,
                label: 'Pattern',
                target: id('entity', 'pattern'),
            },
        ]);
        authored.lineFills = [
            {
                id: id('operation', 'cost_transfer_fill'),
                targetEntity: posting_rule_fixture_js_1.TRANSFER,
                targetLines: id('relation', 'cost_transfer_lines_parent'),
                sourceLink: id('relation', 'cost_transfer_pattern'),
                sourceLines: id('relation', 'pattern_lines_parent'),
                scale: {
                    targetQuantityField: id('field', 'cost_transfer_ordered'),
                    sourceBatchField: id('field', 'pattern_batch'),
                },
                map: [
                    {
                        from: id('field', 'pattern_lines_note'),
                        to: id('field', 'cost_transfer_lines_note'),
                        scaled: false,
                    },
                ],
                allowedStates: states.map((s) => id('state', `cost_transfer_${s}`)),
            },
        ];
        return compileRule(authored, bindings);
    };
    strict_1.default.deepEqual(fillOf(['draft']), []);
    strict_1.default.deepEqual(fillOf(['draft', 'approved']), ['lineFill.frozenState'], 'a fill could append lines to a posted record');
});
(0, node_test_1.default)('the post step plans one balanced entry by role; the preview names every line', () => {
    const rule = ruleOf(customized([posting_rule_fixture_js_1.forfeitMember]).authored, posting_rule_fixture_js_1.DEPOSIT);
    const plan = (0, index_js_1.planPostingRuleEntry)(rule, depositDoc(), depositBooks, index_js_1.NOTHING_HELD, 'post');
    strict_1.default.ok(plan.status === 'post', JSON.stringify(plan));
    strict_1.default.deepEqual(plan.request.lines.map((l) => [l.accountCode, l.side, l.amountMinor]), [
        ['2300', 'D', '15000'],
        ['4900', 'C', '15000'],
    ]);
    strict_1.default.equal(plan.request.kind, 'posting');
    strict_1.default.equal(plan.request.reasonCode, 'postingRule.post');
    strict_1.default.equal(plan.request.provenance.sourceLineSetVersion, 1);
    const preview = (0, index_js_1.postingRulePreview)(plan.request, 2);
    strict_1.default.deepEqual(preview.rows, [
        {
            accountCode: '2300',
            role: 'Other current liability',
            debit: '150.00',
            credit: '',
            dimension: null,
        },
        {
            accountCode: '4900',
            role: 'Other income',
            debit: '',
            credit: '150.00',
            dimension: null,
        },
    ]);
    strict_1.default.equal(preview.totalDebit, preview.totalCredit);
    strict_1.default.equal(preview.cashNotice, null);
    strict_1.default.equal(preview.postingDigest, plan.request.postingDigest);
    // The reverse step with nothing held plans nothing.
    strict_1.default.deepEqual((0, index_js_1.planPostingRuleEntry)(rule, depositDoc(), depositBooks, index_js_1.NOTHING_HELD, 'reverse'), { status: 'nothing' });
});
(0, node_test_1.default)('replaying a posted document plans nothing', () => {
    const rule = ruleOf(customized([posting_rule_fixture_js_1.forfeitMember]).authored, posting_rule_fixture_js_1.DEPOSIT);
    const doc = depositDoc();
    const first = (0, index_js_1.planPostingRuleEntry)(rule, doc, depositBooks, index_js_1.NOTHING_HELD, 'post');
    strict_1.default.ok(first.status === 'post');
    const held = (0, index_js_1.holdPosted)(index_js_1.NOTHING_HELD, first.request);
    strict_1.default.deepEqual((0, index_js_1.planPostingRuleEntry)(rule, doc, depositBooks, held, 'post'), { status: 'nothing' }, 'replay posted twice');
});
(0, node_test_1.default)('changed amounts or date while posted refuse until reversed (review D4)', () => {
    const rule = ruleOf(customized([posting_rule_fixture_js_1.forfeitMember]).authored, posting_rule_fixture_js_1.DEPOSIT);
    const first = (0, index_js_1.planPostingRuleEntry)(rule, depositDoc(), depositBooks, index_js_1.NOTHING_HELD, 'post');
    strict_1.default.ok(first.status === 'post');
    const held = (0, index_js_1.holdPosted)(index_js_1.NOTHING_HELD, first.request);
    strict_1.default.equal(refusedAs((0, index_js_1.planPostingRuleEntry)(rule, depositDoc('160.00'), depositBooks, held, 'post')), 'postingRule.alreadyPosted');
    strict_1.default.equal(refusedAs((0, index_js_1.planPostingRuleEntry)(rule, depositDoc('150.00', 3, '2026-12-05'), depositBooks, held, 'post')), 'postingRule.dateChanged', 'a changed date left the entry in the old period');
    // Reversed, the changed document posts afresh under the next ordinal.
    const reversed = (0, index_js_1.planPostingRuleEntry)(rule, depositDoc(), depositBooks, held, 'reverse');
    strict_1.default.ok(reversed.status === 'post');
    const after = (0, index_js_1.holdPosted)(held, reversed.request);
    const fresh = (0, index_js_1.planPostingRuleEntry)(rule, depositDoc('160.00'), depositBooks, after, 'post');
    strict_1.default.ok(fresh.status === 'post');
    strict_1.default.equal(fresh.request.provenance.sourceLineSetVersion, 3);
});
(0, node_test_1.default)('the request key changes with the lines and the date, never only with the header revision (review D2)', () => {
    const { authored } = customized([posting_rule_fixture_js_1.transferMember]);
    const rule = ruleOf(authored, posting_rule_fixture_js_1.TRANSFER);
    const transferBooks = books([
        designation('expense', '6000'),
        designation('prepaid_expense', '1400'),
    ]);
    const doc = (amounts, date = '2026-12-12') => ({
        sourceTypeId: posting_rule_fixture_js_1.TRANSFER,
        recordId: RECORD,
        companyId: COMPANY,
        revision: 4,
        date,
        currency: 'CAD',
        values: {},
        links: {},
        lines: amounts.map((amount, index) => ({
            lineId: `line-${index + 1}`,
            values: { [(0, posting_rule_fixture_js_1.transferLine)('amount')]: amount },
            links: {},
        })),
    });
    const key = (amounts, date) => {
        const plan = (0, index_js_1.planPostingRuleEntry)(rule, doc(amounts, date), transferBooks, index_js_1.NOTHING_HELD, 'post');
        strict_1.default.ok(plan.status === 'post', JSON.stringify(plan));
        return plan.request.requestKey;
    };
    // Same header revision, one line changed: a different key.
    strict_1.default.notEqual(key(['10.00', '32.50']), key(['10.00', '35.00']), 'lines changed under one key');
    strict_1.default.notEqual(key(['10.00', '32.50']), key(['10.00', '32.50'], '2026-12-11'), 'date changed under one key');
    strict_1.default.equal(key(['10.00', '32.50']), key(['10.00', '32.50']));
    const lines = [];
    const base = {
        companyId: COMPANY,
        sourceTypeId: posting_rule_fixture_js_1.TRANSFER,
        recordId: RECORD,
        ruleId: rule.ruleId,
        ruleVersion: 1,
        step: 'post',
        date: '2026-12-12',
        currency: 'CAD',
        lines,
    };
    strict_1.default.notEqual((0, index_js_1.postingRequestKey)({ ...base, ordinal: 1 }), (0, index_js_1.postingRequestKey)({ ...base, ordinal: 3 }));
});
(0, node_test_1.default)('the reverse step plans the exact mirror of what is held, dated as the original (owner ruling 2, corrected)', () => {
    const rule = ruleOf(customized([posting_rule_fixture_js_1.forfeitMember]).authored, posting_rule_fixture_js_1.DEPOSIT);
    const posted = (0, index_js_1.planPostingRuleEntry)(rule, depositDoc(), depositBooks, index_js_1.NOTHING_HELD, 'post');
    strict_1.default.ok(posted.status === 'post');
    const held = (0, index_js_1.holdPosted)(index_js_1.NOTHING_HELD, posted.request);
    const restored = (0, index_js_1.planPostingRuleEntry)(rule, depositDoc('999.00', 3), depositBooks, held, 'reverse');
    strict_1.default.ok(restored.status === 'post');
    const mirror = (lines) => lines.map((l) => ({ ...l, side: l.side === 'D' ? 'C' : 'D' }));
    strict_1.default.deepEqual(restored.request.lines, mirror(posted.request.lines), 'reversal does not mirror exactly');
    strict_1.default.equal(restored.request.date, '2026-12-10');
    strict_1.default.equal(restored.request.reasonCode, 'postingRule.reverse');
    strict_1.default.notEqual(restored.request.requestKey, posted.request.requestKey);
    // Owner ruling 2 (corrected by the orchestrator): the original period
    // closed since, so the reversal is refused, never moved to another day;
    // a reopen lets the same step post on the original day.
    const heldInNovember = (0, index_js_1.holdPosted)(index_js_1.NOTHING_HELD, {
        ...posted.request,
        date: '2026-11-20',
    });
    const closed = (0, index_js_1.planPostingRuleEntry)(rule, depositDoc(), { ...depositBooks, closedThrough: '2026-11-30' }, heldInNovember, 'reverse');
    strict_1.default.equal(refusedAs(closed), 'postingRule.closedPeriod');
    const reopened = (0, index_js_1.planPostingRuleEntry)(rule, depositDoc(), depositBooks, heldInNovember, 'reverse');
    strict_1.default.ok(reopened.status === 'post');
    strict_1.default.equal(reopened.request.date, '2026-11-20');
});
(0, node_test_1.default)('a rule never resolves another company’s account', () => {
    const rule = ruleOf(customized([posting_rule_fixture_js_1.forfeitMember]).authored, posting_rule_fixture_js_1.DEPOSIT);
    const doc = depositDoc();
    const otherCompanyOnly = books([
        designation('other_current_liability', '2300', OTHER),
        designation('other_income', '4900', OTHER),
    ]);
    strict_1.default.deepEqual((0, index_js_1.planPostingRuleEntry)(rule, doc, otherCompanyOnly, index_js_1.NOTHING_HELD, 'post'), {
        status: 'refused',
        reason: 'postingRule.roleUnmapped:' + (0, posting_rule_fixture_js_1.role)('other_current_liability'),
    }, 'resolved another company’s account');
    const crossed = books([
        designation('other_current_liability', '2300', COMPANY, OTHER),
        designation('other_income', '4900'),
    ]);
    strict_1.default.deepEqual((0, index_js_1.planPostingRuleEntry)(rule, doc, crossed, index_js_1.NOTHING_HELD, 'post'), {
        status: 'refused',
        reason: 'postingRule.foreignAccount:' + (0, posting_rule_fixture_js_1.role)('other_current_liability'),
    });
    strict_1.default.deepEqual((0, index_js_1.planPostingRuleEntry)(rule, { ...doc, companyId: OTHER }, depositBooks, index_js_1.NOTHING_HELD, 'post'), { status: 'refused', reason: 'postingRule.companyMismatch' });
});
(0, node_test_1.default)('a posting refuses without a mapped role, in a closed period, for a fraction of a cent or a negative amount', () => {
    const rule = ruleOf(customized([posting_rule_fixture_js_1.forfeitMember]).authored, posting_rule_fixture_js_1.DEPOSIT);
    const doc = depositDoc();
    const plan = (d, b) => refusedAs((0, index_js_1.planPostingRuleEntry)(rule, d, b, index_js_1.NOTHING_HELD, 'post'));
    strict_1.default.equal(plan(doc, books([designation('other_current_liability', '2300')])), 'postingRule.roleUnmapped:' + (0, posting_rule_fixture_js_1.role)('other_income'));
    strict_1.default.equal(plan(doc, { ...depositBooks, closedThrough: '2026-12-10' }), 'postingRule.closedPeriod');
    strict_1.default.equal(plan(depositDoc('150.005'), depositBooks), 'postingRule.fractionalMinorUnit:kept_from_deposit');
    strict_1.default.equal(plan(depositDoc('1.5e2'), depositBooks), 'postingRule.amountInvalid:kept_from_deposit');
    strict_1.default.equal(plan(depositDoc('150.00', 2, '2026-12-20'), depositBooks), 'postingRule.forwardDate');
    const inactive = depositBooks.designations.map((d) => d.roleId === (0, posting_rule_fixture_js_1.role)('other_income') ? { ...d, active: false } : d);
    strict_1.default.equal(plan(doc, books(inactive)), 'postingRule.accountInactive:' + (0, posting_rule_fixture_js_1.role)('other_income'));
    // Owner ruling 3: a negative kept amount refuses, never flips sides.
    strict_1.default.equal(plan(depositDoc('-20.00'), depositBooks), 'postingRule.negativeAmount:kept_from_deposit', 'a negative amount was posted on the other side');
});
(0, node_test_1.default)('a cost transfer posts each line to expense and their sum out of prepaid', () => {
    const { authored } = customized([posting_rule_fixture_js_1.transferMember]);
    strict_1.default.equal((0, index_js_1.postingRuleProblem)(normalized(authored), permissive), undefined);
    const rule = ruleOf(authored, posting_rule_fixture_js_1.TRANSFER);
    const transferBooks = books([
        designation('expense', '6000'),
        designation('prepaid_expense', '1400'),
    ]);
    const plan = (0, index_js_1.planPostingRuleEntry)(rule, {
        sourceTypeId: posting_rule_fixture_js_1.TRANSFER,
        recordId: RECORD,
        companyId: COMPANY,
        revision: 4,
        date: '2026-12-12',
        currency: 'CAD',
        values: {},
        links: {},
        lines: [
            {
                lineId: 'line-2',
                values: { [(0, posting_rule_fixture_js_1.transferLine)('amount')]: '32.50' },
                links: {},
            },
            {
                lineId: 'line-1',
                values: { [(0, posting_rule_fixture_js_1.transferLine)('amount')]: '10.00' },
                links: {},
            },
        ],
    }, transferBooks, index_js_1.NOTHING_HELD, 'post');
    strict_1.default.ok(plan.status === 'post');
    strict_1.default.deepEqual(plan.request.lines.map((l) => [
        l.accountCode,
        l.lineId,
        l.side,
        l.amountMinor,
    ]), [
        ['6000', 'line-1', 'D', '1000'],
        ['6000', 'line-2', 'D', '3250'],
        ['1400', null, 'C', '4250'],
    ]);
});
(0, node_test_1.default)('a balance leg takes what the other legs leave, and a negative remainder refuses', () => {
    const member = {
        ...posting_rule_fixture_js_1.forfeitMember,
        legs: [
            {
                legId: 'deposit_rest',
                side: 'credit',
                roleId: (0, posting_rule_fixture_js_1.role)('other_income'),
                scope: 'header',
                amount: { kind: 'balance' },
            },
            posting_rule_fixture_js_1.forfeitMember.legs[0],
        ],
    };
    const { authored } = customized([member]);
    strict_1.default.equal((0, index_js_1.postingRuleProblem)(normalized(authored), permissive), undefined);
    const rule = ruleOf(authored, posting_rule_fixture_js_1.DEPOSIT);
    const plan = (0, index_js_1.planPostingRuleEntry)(rule, depositDoc('75.25'), depositBooks, index_js_1.NOTHING_HELD, 'post');
    strict_1.default.ok(plan.status === 'post');
    // The balance leg is journaled last (the kernel's order too).
    strict_1.default.deepEqual(plan.request.lines.map((l) => [l.legId, l.side, l.amountMinor]), [
        ['kept_from_deposit', 'D', '7525'],
        ['deposit_rest', 'C', '7525'],
    ]);
    // Debit the amount, credit the kept part, debit the balance: when the
    // amount exceeds what is kept the remainder is negative and refuses.
    const negative = customized([
        {
            ...posting_rule_fixture_js_1.forfeitMember,
            legs: [
                {
                    ...posting_rule_fixture_js_1.forfeitMember.legs[0],
                    amount: { kind: 'field', fieldId: (0, posting_rule_fixture_js_1.deposit)('amount') },
                },
                posting_rule_fixture_js_1.forfeitMember.legs[1],
                {
                    legId: 'rest',
                    side: 'debit',
                    roleId: (0, posting_rule_fixture_js_1.role)('other_expense'),
                    scope: 'header',
                    amount: { kind: 'balance' },
                },
            ],
        },
    ]);
    strict_1.default.equal(refusedAs((0, index_js_1.planPostingRuleEntry)(ruleOf(negative.authored, posting_rule_fixture_js_1.DEPOSIT), depositDoc('150.00'), books([
        designation('other_current_liability', '2300'),
        designation('other_income', '4900'),
        designation('other_expense', '6900'),
    ]), index_js_1.NOTHING_HELD, 'post')), 'postingRule.negativeAmount:rest');
});
(0, node_test_1.default)('every write to a ruled type or its lines reaches the kernel (orchestrator ruling 2)', async () => {
    const { postingRuleWriteOf } = await import('../../packages/postgres-provider/src/posting-rule-step.js');
    const catalog = (0, index_js_1.postingRuleCatalog)(normalized(customized([posting_rule_fixture_js_1.forfeitMember, posting_rule_fixture_js_1.transferMember]).authored));
    const queries = { postingRules: catalog };
    strict_1.default.equal(postingRuleWriteOf(queries, posting_rule_fixture_js_1.DEPOSIT, (0, posting_rule_fixture_js_1.step)('deposit_forfeit')), 'post');
    strict_1.default.equal(postingRuleWriteOf(queries, posting_rule_fixture_js_1.DEPOSIT, (0, posting_rule_fixture_js_1.step)('deposit_restore')), 'reverse');
    strict_1.default.equal(postingRuleWriteOf(queries, posting_rule_fixture_js_1.DEPOSIT, (0, posting_rule_fixture_js_1.step)('deposit_recheck')), 'edit', 'a step out of the posted state skipped the posted-record guard');
    strict_1.default.equal(postingRuleWriteOf(queries, posting_rule_fixture_js_1.DEPOSIT, null), 'edit', 'an edit skipped the posted-record guard');
    strict_1.default.equal(postingRuleWriteOf(queries, posting_rule_fixture_js_1.TRANSFER_LINES, null), 'edit', 'a line write skipped the posted-record guard');
    strict_1.default.equal(postingRuleWriteOf(queries, posting_rule_fixture_js_1.CUSTOMER, null), null);
});
/** BATCH-249C: apply members in order; the refusal message or the authored. */
function applied(authored, members) {
    return customization.applyCustomizationPatches(authored, members.map((m) => customization.CustomizationPatchSchema.parse(m)));
}
const END_DEPOSIT = {
    kind: 'endPostingRule',
    schemaVersion: 'v6',
    entity: posting_rule_fixture_js_1.DEPOSIT,
};
const KEEPS_STEPS = 'A new rule keeps the step that posts (“Forfeit”) and the step that reverses (“Restore”), as the rule before it: records that rule posted stay where its step left them until its reverse step. Accounts, amounts, dates and dimensions may change.';
(0, node_test_1.default)('after its end, a rule is added again with the same steps and no replace (BATCH-249C, review R1)', () => {
    const { authored } = customized([posting_rule_fixture_js_1.forfeitMember]);
    const again = applied(authored, [END_DEPOSIT, posting_rule_fixture_js_1.forfeitMember]);
    strict_1.default.ok(again.status === 'applied', `a rule could not be added after its end: ${JSON.stringify(again)}`);
    const rule = ruleOf(again.authored, posting_rule_fixture_js_1.DEPOSIT);
    strict_1.default.equal(rule.version, 3, 'the ended rule was not kept in the definition');
    strict_1.default.equal(rule.retired, undefined, 'the new rule was added as ended');
    strict_1.default.equal(rule.postStepId, (0, posting_rule_fixture_js_1.step)('deposit_forfeit'));
    // The new rule is in force: it is ended again, and replacing it needs replace.
    strict_1.default.equal(applied(again.authored, [posting_rule_fixture_js_1.forfeitMember]).status, 'refused');
    strict_1.default.equal(applied(again.authored, [END_DEPOSIT]).status, 'applied');
    // An ended rule may be replaced with `replace` as well.
    strict_1.default.equal(applied(authored, [END_DEPOSIT, { ...posting_rule_fixture_js_1.forfeitMember, replace: true }])
        .status, 'applied');
});
(0, node_test_1.default)('a rule over one in force or ended keeps its post and reverse steps, on every road (BATCH-249C, review R3)', () => {
    const { authored } = customized([posting_rule_fixture_js_1.forfeitMember]);
    const refusedWith = (members, why) => {
        const result = applied(authored, members);
        strict_1.default.ok(result.status === 'refused', `${why}: ${JSON.stringify(result)}`);
        strict_1.default.equal(result.message, `${posting_rule_fixture_js_1.DEPOSIT} — ${KEEPS_STEPS}`, why);
    };
    // In force, replaced: another post step, another reverse step, none.
    refusedWith([{ ...posting_rule_fixture_js_1.forfeitMember, replace: true, postStep: (0, posting_rule_fixture_js_1.step)('deposit_return') }], 'a replacement moved the step that posts');
    refusedWith([{ ...posting_rule_fixture_js_1.forfeitMember, replace: true, reverseStep: (0, posting_rule_fixture_js_1.step)('deposit_recheck') }], 'a replacement moved the step that reverses');
    // Ended, then added again in one draft (a change set) or in two.
    refusedWith([
        {
            kind: 'changeSet',
            patches: [
                END_DEPOSIT,
                { ...posting_rule_fixture_js_1.forfeitMember, postStep: (0, posting_rule_fixture_js_1.step)('deposit_return') },
            ],
        },
    ], 'ending the rule and adding another in the same draft moved its step');
    refusedWith([END_DEPOSIT, { ...posting_rule_fixture_js_1.forfeitMember, reverseStep: (0, posting_rule_fixture_js_1.step)('deposit_recheck') }], 'a rule added after the end moved the step that reverses');
    // A rule with no reverse step is followed by none.
    const bare = { ...posting_rule_fixture_js_1.forfeitMember };
    delete bare.reverseStep;
    const noReverse = customized([bare]).authored;
    const added = applied(noReverse, [{ ...posting_rule_fixture_js_1.forfeitMember, replace: true }]);
    strict_1.default.ok(added.status === 'refused', 'a reverse step was added to a rule');
    strict_1.default.match(added.message, /and no step that reverses, as the rule before it/u);
    // Accounts, amounts and dates may change.
    const changed = applied(authored, [
        END_DEPOSIT,
        {
            ...posting_rule_fixture_js_1.forfeitMember,
            legs: [
                {
                    ...posting_rule_fixture_js_1.forfeitMember.legs[0],
                    roleId: (0, posting_rule_fixture_js_1.role)('other_current_asset'),
                    amount: { kind: 'field', fieldId: (0, posting_rule_fixture_js_1.deposit)('amount') },
                },
                {
                    ...posting_rule_fixture_js_1.forfeitMember.legs[1],
                    amount: { kind: 'field', fieldId: (0, posting_rule_fixture_js_1.deposit)('amount') },
                },
            ],
        },
    ]);
    strict_1.default.ok(changed.status === 'applied', JSON.stringify(changed));
});
(0, node_test_1.default)('no member renames or removes the step or state a rule names, or removes the rule (BATCH-249C, review R3)', () => {
    const { authored } = customized([posting_rule_fixture_js_1.forfeitMember]);
    // The lifecycle grows add-only: it is not declared again, and no new state
    // or action takes an existing name (so none takes an existing ID).
    strict_1.default.match(JSON.stringify(applied(authored, [
        {
            kind: 'declareLifecycle',
            entity: posting_rule_fixture_js_1.DEPOSIT,
            initial: 'Held',
            states: [{ label: 'Held' }, { label: 'Kept' }],
            transitions: [{ label: 'Forfeit', from: 'Held', to: 'Kept' }],
        },
    ])), /This record type already has a lifecycle\./u, 'a ruled lifecycle was declared again');
    strict_1.default.match(JSON.stringify(applied(authored, [
        {
            kind: 'extendLifecycle',
            entity: posting_rule_fixture_js_1.DEPOSIT,
            states: [{ label: 'Kept' }],
            transitions: [{ label: 'Forfeit', from: 'Held', to: 'Kept' }],
        },
    ])), /CUSTOMIZE_DUPLICATE_LABEL/u, 'a new action took the name of the step that posts');
    strict_1.default.match(JSON.stringify(applied(authored, [
        {
            kind: 'extendLifecycle',
            entity: posting_rule_fixture_js_1.DEPOSIT,
            states: [{ label: 'Forfeited' }],
            transitions: [],
        },
    ])), /CUSTOMIZE_DUPLICATE_LABEL/u, 'a new state took the name of the posted state');
    const machineOf = (from) => JSON.stringify(from.stateMachines.find((m) => m.entity.targetId === posting_rule_fixture_js_1.DEPOSIT));
    const grown = applied(authored, [
        {
            kind: 'extendLifecycle',
            entity: posting_rule_fixture_js_1.DEPOSIT,
            states: [{ label: 'Settled' }],
            transitions: [{ label: 'Settle', from: 'Forfeited', to: 'Settled' }],
        },
    ]);
    strict_1.default.ok(grown.status === 'applied', JSON.stringify(grown));
    const before = JSON.parse(machineOf(authored));
    const after = JSON.parse(machineOf(grown.authored));
    strict_1.default.deepEqual(after.states.slice(0, before.states.length), before.states);
    strict_1.default.deepEqual(after.transitions.slice(0, before.transitions.length), before.transitions, 'extending the lifecycle changed a step the rule names');
    // Only the posting-rule members write the rules, and neither removes one.
    const root = (0, node_path_1.resolve)('packages/customization/src');
    const writers = (0, node_fs_1.readdirSync)(root, { recursive: true })
        .map(String)
        .filter((file) => file.endsWith('.ts'))
        .filter((file) => /\.postingRules\s*=(?!=)/u.test((0, node_fs_1.readFileSync)((0, node_path_1.resolve)(root, file), 'utf8')));
    strict_1.default.deepEqual(writers, ['apply/posting-rule.ts']);
    const source = (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(root, 'apply/posting-rule.ts'), 'utf8');
    strict_1.default.doesNotMatch(source, /postingRules\.filter|\.filter\(/u, 'a posting-rule member removes a rule');
});
