import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  normalizeApplicationPackage,
  planPostingRuleEntry,
  holdPosted,
  NOTHING_HELD,
  POSTING_RULE_ROLES,
  postingRequestKey,
  postingRuleCatalog,
  postingRuleLegRows,
  postingRulePreview,
  postingRuleProblem,
  postingRulesOf,
  POSTING_RULE_CUSTOMER_DECISION_REFUSAL,
  POSTING_RULE_LINKED_STEP_REFUSAL,
  type AccountDesignation,
  type PostingBooks,
  type PostingDocumentSnapshot,
  type PostingEntryLine,
  type PostingRuleContext,
  type PostingRuleDeclaration,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { DRAFTER_KINDS } from '../../packages/customization/src/ai-draft-kinds.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { projectionPayload } from '../compiler/helpers.js';
import {
  catalogPostingRules,
  frozenValueIds,
  POSTING_REFERENCE_CLASS,
  postedAmountRules,
  postingRuleReadIds,
} from '../../packages/canonical-model/src/posted-amounts.js';
import { customerDecisionRefusal } from '../../packages/compiler/src/documents.js';
import { linkedStepProblem } from '../../packages/compiler/src/linked-step-admission.js';
import {
  linkedMoveBypassesRule,
  postingRuleRefusalMessage,
} from '../../packages/postgres-provider/src/posting-rule-step.js';
import { compileOpenItems } from '../helpers/open-item-fixture.js';
import { choosesKinds, kindChoice } from '../helpers/drafting-kind-choice.js';
import {
  CUSTOMER,
  DEPOSIT,
  DEPOSIT_CLIENT,
  HANDOFF,
  depositAction,
  TRANSFER,
  TRANSFER_LINES,
  TRANSFER_LINES_PARENT,
  deposit,
  endedTotalPatches,
  endedTotalRule,
  forfeitMember,
  handoffPatches,
  JOB_TICKET,
  JOB_TICKET_LINES,
  JOB_TICKET_LINES_PARENT,
  jobTicket,
  jobTicketLine,
  handoffStep,
  postingRuleCustomized,
  role,
  state,
  step,
  transferLine,
  transferMember,
  type Authored,
} from '../helpers/posting-rule-fixture.js';

// POSTING-RULES-1: a declarative posting rule on owner-built documents that
// no engine covers (a forfeited deposit, an internal cost transfer with
// lines), stated through the Customize member and the AI drafter, proved at
// compile and planned per named step (owner ruling 4). The PostgreSQL proof
// that the kernel writes it is test/postgres/posting-rule-step.test.ts.

const COMPANY = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const RECORD = '33333333-3333-4333-8333-333333333333';

const designation = (
  roleName: string,
  accountCode: string,
  company = COMPANY,
  accountCompany = company,
): AccountDesignation => ({
  companyId: company,
  roleId: role(roleName),
  accountId: `acct-${accountCompany}-${accountCode}`,
  accountCode,
  accountCompanyId: accountCompany,
  active: true,
});

const books = (
  designations: readonly AccountDesignation[],
  closedThrough: string | null = null,
): PostingBooks => ({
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

const depositDoc = (
  kept = '150.00',
  revision = 2,
  date = '2026-12-10',
): PostingDocumentSnapshot => ({
  sourceTypeId: DEPOSIT,
  recordId: RECORD,
  companyId: COMPANY,
  revision,
  date,
  currency: 'CAD',
  values: { [deposit('amount')]: '400.00', [deposit('kept')]: kept },
  links: {},
  lines: [],
});

function customized(extra: readonly unknown[]) {
  return postingRuleCustomized(extra);
}

function normalized(authored: Authored): VersionedNormalizedApplicationPackage {
  return normalizeApplicationPackage({
    ...authored,
    package: { ...authored.package, provenance: 'firstParty' },
  });
}

function ruleOf(authored: Authored, entity: string): PostingRuleDeclaration {
  const rule = postingRulesOf(normalized(authored)).find(
    (r) => r.sourceTypeId === entity,
  );
  assert.ok(rule, 'rule recorded');
  return rule;
}

const permissive: PostingRuleContext = {
  companyOwnedEntity: () => true,
  companyScopedRelation: () => true,
  storedLink: () => true,
  kernelMovedMachine: () => false,
};

function compileRule(authored: Authored, bindings: readonly unknown[]) {
  const result = compileOpenItems(authored, bindings);
  return result.status === 'failed'
    ? result.diagnostics.map((d) => (d as { rule?: string }).rule ?? d.code)
    : [];
}

const refusedAs = (plan: ReturnType<typeof planPostingRuleEntry>) =>
  plan.status === 'refused' ? plan.reason : plan.status;

test('the forfeiture and cost transfer rules from Customize are proved by the compiler', () => {
  const { authored, bindings } = customized([forfeitMember, transferMember]);
  const rule = ruleOf(authored, DEPOSIT);
  assert.equal(rule.version, 1);
  assert.match(
    rule.ruleId,
    /^northstar\.app:posting\.custom_rule_[0-9a-f]{32}$/u,
  );
  assert.equal(rule.postStepId, step('deposit_forfeit'));
  assert.equal(rule.reverseStepId, step('deposit_restore'));
  assert.equal(postingRuleProblem(normalized(authored), permissive), undefined);
  assert.deepEqual(compileRule(authored, bindings), []);
  // The kernel's catalog carries the compiled steps and journal sides.
  const catalog = postingRuleCatalog(normalized(authored));
  const entry = catalog?.rules.find((r) => r.sourceTypeId === DEPOSIT);
  assert.deepEqual(entry?.post, {
    transitionId: step('deposit_forfeit'),
    fromStateId: 'northstar.app:state.custom_deposit_held',
    toStateId: 'northstar.app:state.custom_deposit_forfeited',
  });
  assert.deepEqual(
    entry?.legs.map((l) => [l.side, l.roleId]),
    [
      ['D', role('other_current_liability')],
      ['C', role('other_income')],
    ],
  );
});

test('an unbalanced posting rule is refused on apply and at compile', () => {
  const unbalanced = {
    ...forfeitMember,
    legs: [
      forfeitMember.legs[0],
      {
        ...forfeitMember.legs[1],
        amount: { kind: 'field', fieldId: deposit('amount') },
      },
    ],
  };
  const refused = customization.applyCustomizationPatches(
    postingRuleCustomized().authored,
    [customization.CustomizationPatchSchema.parse(unbalanced)],
  );
  assert.equal(refused.status, 'refused', 'unbalanced rule admitted on apply');
  // The same rule written past the member still fails the compiler's proof.
  const { authored, bindings } = customized([forfeitMember]);
  authored.postingRules[0].legs[1].amount = {
    kind: 'field',
    fieldId: deposit('amount'),
  };
  assert.deepEqual(
    compileRule(authored, bindings),
    ['postingRule.unbalanced'],
    'unbalanced rule admitted at compile',
  );
});

test('owner ruling 1: no rule may post retained earnings or any system-controlled role', () => {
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
    assert.equal(
      POSTING_RULE_ROLES[role(name)],
      undefined,
      `system-controlled role ${name} admitted`,
    );
  const { authored } = customized([forfeitMember]);
  for (const name of ['customer_deposits', 'retained_earnings']) {
    const changed = structuredClone(authored);
    changed.postingRules[0].legs[0].roleId = role(name);
    assert.equal(
      postingRuleProblem(normalized(changed), permissive)?.reason,
      'postingRule.role:kept_from_deposit',
      `system-controlled role ${name} admitted`,
    );
  }
  // The member refuses it before the candidate compiles; a party or open
  // item cannot even be stated (the rule schema has no such field).
  const member = {
    ...forfeitMember,
    legs: [
      { ...forfeitMember.legs[0], roleId: role('receivable') },
      forfeitMember.legs[1],
    ],
  };
  const refused = customization.applyCustomizationPatches(
    postingRuleCustomized().authored,
    [customization.CustomizationPatchSchema.parse(member)],
  );
  assert.equal(refused.status, 'refused');
  assert.throws(() =>
    customization.CustomizationPatchSchema.parse({
      ...forfeitMember,
      legs: [
        { ...forfeitMember.legs[0], openItem: true },
        forfeitMember.legs[1],
      ],
    }),
  );
  // A cash role is allowed, and always named on its own line.
  const cash = postingRuleLegRows([
    { ...forfeitMember.legs[0], roleId: role('cash') },
    forfeitMember.legs[1],
  ]);
  assert.equal(
    cash.cashNotice,
    'This posting moves money in Cash outside the payment path.',
  );
  assert.equal(postingRuleLegRows(forfeitMember.legs).cashNotice, null);
});

test('the compiler refuses steps, amounts and dimension links a rule may not use', () => {
  const { authored } = customized([forfeitMember, transferMember]);
  const cases: [string, (rule: Authored) => void][] = [
    [
      'postingRule.role:kept_from_deposit',
      (r) => (r.legs[0].roleId = role('inventory_asset')),
    ],
    ['postingRule.step', (r) => (r.postStepId = step('cost_transfer_approve'))],
    ['postingRule.step', (r) => (r.postStepId = step('deposit_nowhere'))],
    ['postingRule.reverseStep', (r) => (r.reverseStepId = r.postStepId)],
    [
      'postingRule.amount:forfeit_income',
      (r) => (r.legs[1].amount.fieldId = deposit('name')),
    ],
    ['postingRule.lines:kept_from_deposit', (r) => (r.legs[0].scope = 'line')],
    [
      'postingRule.dimension:kept_from_deposit',
      (r) => (r.legs[0].dimensionRelationId = DEPOSIT_CLIENT),
    ],
    ['postingRule.date', (r) => (r.dateFieldId = deposit('currency'))],
  ];
  for (const [reason, mutate] of cases) {
    const changed = structuredClone(authored);
    mutate(
      changed.postingRules.find((r: Authored) => r.sourceTypeId === DEPOSIT),
    );
    assert.deepEqual(
      postingRuleProblem(normalized(changed), permissive)?.reason,
      reason,
    );
  }
  const owned = postingRuleProblem(normalized(authored), {
    ...permissive,
    companyOwnedEntity: (id) => id !== TRANSFER,
  });
  assert.equal(owned?.reason, 'postingRule.source');
});

test('a step a capability moves never carries a rule (review L4)', () => {
  // A capability's state writer moves records without the posting kernel: a
  // rule on such an edge would leave the books behind the document.
  const { authored } = customized([forfeitMember]);
  assert.equal(postingRuleProblem(normalized(authored), permissive), undefined);
  for (const moved of [step('deposit_forfeit'), step('deposit_restore')]) {
    const definition = structuredClone(normalized(authored));
    (definition.operations as unknown as Authored[]).push({
      operationId: 'northstar.app:operation.custom_deposit_capability_move',
      lifecycle: 'active',
      effect: {
        kind: 'registeredCapabilityEffect',
        transitions: [{ targetId: moved }],
      },
    });
    assert.equal(
      postingRuleProblem(definition, permissive)?.reason,
      moved === step('deposit_forfeit')
        ? 'postingRule.step'
        : 'postingRule.reverseStep',
      'a rule was admitted on a step a capability moves',
    );
  }
  // Nor a step out of the posted state: only the reverse step leaves it.
  // (Recheck shares Restore's edge, so the case needs an edge of its own.)
  const definition = structuredClone(normalized(authored));
  const machine = (definition.stateMachines as unknown as Authored[]).find(
    (m) => m.entity.targetId === DEPOSIT && m.lifecycle === 'active',
  )!;
  machine.transitions.push({
    transitionId: step('deposit_write_off'),
    fromState: { targetId: 'northstar.app:state.custom_deposit_forfeited' },
    toState: { targetId: 'northstar.app:state.custom_deposit_returned' },
  });
  (definition.operations as unknown as Authored[]).push({
    operationId: 'northstar.app:operation.custom_deposit_capability_move',
    lifecycle: 'active',
    effect: {
      kind: 'registeredCapabilityEffect',
      transitions: [{ targetId: step('deposit_write_off') }],
    },
  });
  assert.equal(
    postingRuleProblem(definition, permissive)?.reason,
    'postingRule.capabilityLeavesPosted',
    'a capability may move a posted record out of its posted state',
  );
});

test('a customer decision never takes a ruled step or touches the posted state (fourth review R1)', () => {
  // Orchestrator ruling 1 (fourth round): a customer link's Approve/Decline
  // moves the record by the contact writer (migration 0127), never the
  // posting kernel or the lock. Deposit: Held -Forfeit-> Forfeited (posted),
  // Restore is the reverse step.
  const { authored } = customized([forfeitMember]);
  const action = (local: string) =>
    `northstar.app:operation.custom_deposit_action_${local}`;
  const none = 'northstar.app:operation.custom_deposit_none';
  const withLink = (
    approve: string,
    decline: string,
    change?: (definition: Authored) => void,
  ) => {
    const definition = structuredClone(normalized(authored)) as Authored;
    change?.(definition);
    definition.customerLinks = [
      {
        schemaVersion: 'v6',
        definitionId: 'northstar.app:customer_link.custom_deposit_decide',
        entityId: DEPOSIT,
        purpose: {
          kind: 'decide',
          approveOperationId: approve,
          declineOperationId: decline,
        },
      },
    ];
    return definition as VersionedNormalizedApplicationPackage;
  };
  const writeOff = (definition: Authored) => {
    // A move out of the posted state that is neither the post nor the
    // reverse step (Recheck shares Restore's edge, so it gets its own).
    definition.stateMachines
      .find((m: Authored) => m.entity.targetId === DEPOSIT)
      .transitions.push({
        transitionId: step('deposit_write_off'),
        fromState: { targetId: state('deposit_forfeited') },
        toState: { targetId: state('deposit_returned') },
      });
    definition.operations.push({
      operationId: action('write_off'),
      lifecycle: 'active',
      effect: {
        kind: 'transitionStateEffect',
        transition: { targetId: step('deposit_write_off') },
      },
    });
  };
  const reverseOnReturn = (definition: Authored) => {
    // L1: the reverse step need not start in the posted state, so the
    // reverse branch is proved on its own (Return: Held to Returned).
    definition.postingRules[0].reverseStepId = step('deposit_return');
  };
  const cases: readonly [string, VersionedNormalizedApplicationPackage][] = [
    ['post step', withLink(action('forfeit'), none)],
    ['reverse step', withLink(action('return'), none, reverseOnReturn)],
    ['leaves the posted state', withLink(action('write_off'), none, writeOff)],
  ];
  for (const [branch, definition] of cases) {
    assert.equal(
      postingRuleProblem(definition, permissive)?.reason,
      'postingRule.customerDecision',
      `a customer decision on the ${branch} was admitted`,
    );
    const link = (definition as Authored).customerLinks[0].purpose;
    assert.equal(
      customerDecisionRefusal(definition as never, DEPOSIT, [
        link.approveOperationId,
        link.declineOperationId,
      ] as const),
      POSTING_RULE_CUSTOMER_DECISION_REFUSAL,
      `the customer link check admitted a decision on the ${branch}`,
    );
  }
  // Admitted: a decide link on the ruled type whose moves never touch the
  // posted state (Return: Held to Returned, with Restore the reverse step).
  const clear = withLink(action('return'), none);
  assert.equal(postingRuleProblem(clear, permissive), undefined);
  assert.notEqual(
    customerDecisionRefusal(clear as never, DEPOSIT, [
      action('return'),
      none,
    ] as const),
    POSTING_RULE_CUSTOMER_DECISION_REFUSAL,
  );
  // Without a rule the customer link check says nothing about posting.
  const unruled = structuredClone(clear) as Authored;
  delete unruled.postingRules;
  assert.notEqual(
    customerDecisionRefusal(unruled as never, DEPOSIT, [
      action('forfeit'),
      action('return'),
    ] as const),
    POSTING_RULE_CUSTOMER_DECISION_REFUSAL,
  );
});

test('a linked step never takes a ruled step or touches the posted state (POSTING-RULES-2, review H1)', () => {
  // Orchestrator ruling 1 (refuse): a linked step runs the Deposit's move by
  // the press's shared preparation and never calls the posting kernel.
  // Deposit: Held -Forfeit-> Forfeited (posted); Restore is the reverse step;
  // Recheck leaves the posted state by another edge; Return never touches it.
  const refusedMoves = ['forfeit', 'restore', 'recheck'] as const;
  for (const move of refusedMoves) {
    for (const [order, members] of [
      ['rule first', [forfeitMember, ...handoffPatches, handoffStep(move)]],
      ['step first', [...handoffPatches, handoffStep(move), forfeitMember]],
    ] as const) {
      const { authored, bindings } = customized(members);
      const definition = normalized(authored);
      assert.equal(
        postingRuleProblem(definition, permissive)?.reason,
        'postingRule.linkedStep',
        `the model admitted a linked step on ${move} (${order})`,
      );
      assert.equal(
        linkedStepProblem(definition as never, undefined, {
          progressOperationIds: new Set(),
          revision: definition,
        })?.rule,
        POSTING_RULE_LINKED_STEP_REFUSAL,
        `the linked-step check admitted a step on ${move} (${order})`,
      );
      // Saved through Customize, the candidate's compile refuses it by the
      // plain sentence.
      assert.ok(
        compileRule(authored, bindings).includes(
          POSTING_RULE_LINKED_STEP_REFUSAL,
        ),
        `the compiler admitted a linked step on ${move} (${order}): ${compileRule(authored, bindings).join(' | ')}`,
      );
    }
  }
  // Admitted: the step on Return (Held to Returned) never meets the rule.
  const { authored, bindings } = customized([
    forfeitMember,
    ...handoffPatches,
    handoffStep('return'),
  ]);
  const clear = normalized(authored);
  assert.equal(postingRuleProblem(clear, permissive), undefined);
  assert.notEqual(
    linkedStepProblem(clear as never, undefined, {
      progressOperationIds: new Set(),
      revision: clear,
    })?.rule,
    POSTING_RULE_LINKED_STEP_REFUSAL,
  );
  assert.deepEqual(compileRule(authored, bindings), []);
  // Without a rule the step on Forfeit is an ordinary linked move.
  const unruled = customized([...handoffPatches, handoffStep('forfeit')]);
  assert.deepEqual(compileRule(unruled.authored, unruled.bindings), []);
});

test('the linked move refuses a ruled step at run time too (POSTING-RULES-3, review M-2)', () => {
  // The interpreter's backstop reads the release's own query catalog and the
  // linked move's compiled effect. A release the compiler admits (the step
  // on Return) gives it real inputs; the other deposit moves are the ones
  // the compile refuses beside a linked step.
  const { authored, bindings } = customized([
    forfeitMember,
    ...handoffPatches,
    handoffStep('return'),
  ]);
  const compiled = compileOpenItems(authored, bindings);
  assert.ok(compiled.status === 'compiled');
  const queries = projectionPayload<{
    postingRules: { rules: { post: { transitionId: string } }[] };
  }>(compiled, PROJECTION_FAMILY_IDS.queryCatalog);
  const moves = new Map(
    (
      parsePinnedOperationCatalog(
        projectionPayload(compiled, PROJECTION_FAMILY_IDS.operationCatalog),
      ) as readonly {
        operationId: string;
        effect: {
          kind: string;
          fromStateId: string;
          toStateId: string;
          transition: { targetId: string };
        };
      }[]
    )
      .filter((operation) => operation.effect.kind === 'transitionStateEffect')
      .map((operation) => [
        operation.operationId,
        {
          transitionId: operation.effect.transition.targetId,
          fromStateId: operation.effect.fromStateId,
          toStateId: operation.effect.toStateId,
        },
      ]),
  );
  const move = (local: string) => moves.get(depositAction(local))!;
  for (const local of ['forfeit', 'restore', 'recheck'])
    assert.equal(
      linkedMoveBypassesRule(queries, DEPOSIT, move(local)),
      true,
      `a linked move took the deposit's ${local} past its posting rule at run time`,
    );
  assert.equal(linkedMoveBypassesRule(queries, DEPOSIT, move('return')), false);
  assert.equal(
    linkedMoveBypassesRule(queries, HANDOFF, move('forfeit')),
    false,
  );
  // A catalog the compile would refuse beside this step: Return is the post.
  const returnAsPost = structuredClone(queries);
  returnAsPost.postingRules.rules[0]!.post.transitionId =
    move('return').transitionId;
  assert.equal(
    linkedMoveBypassesRule(returnAsPost, DEPOSIT, move('return')),
    true,
    "a linked move took a posting rule's post step at run time",
  );
  assert.equal(
    postingRuleRefusalMessage('postingRule.linkedStep'),
    POSTING_RULE_LINKED_STEP_REFUSAL,
  );
});

test('a type whose machine a platform engine moves never carries a rule (fourth review census)', () => {
  // The sales order, purchase order and bookkeeping draft machines are moved
  // by engine writers that declare no moves and never meet the kernel.
  const { authored } = customized([forfeitMember]);
  assert.equal(
    postingRuleProblem(normalized(authored), {
      ...permissive,
      kernelMovedMachine: (id) => id === 'northstar.app:machine.custom_deposit',
    })?.reason,
    'postingRule.kernelMoved',
    'a rule was admitted on an engine-moved machine',
  );
  // Through the compiler: a rule on the sales order's generic Cancel (Draft
  // to Cancelled) while the fulfilment engine's Cancel also reaches Cancelled.
  const onOrder = structuredClone(authored);
  Object.assign(onOrder.postingRules[0], {
    sourceTypeId: 'northstar.app:entity.sales_order',
    postStepId: 'northstar.app:transition.sales_order_draft_cancel',
  });
  delete onOrder.postingRules[0].reverseStepId;
  assert.ok(
    compileRule(
      onOrder,
      postingRuleCustomized([forfeitMember]).bindings,
    ).includes('postingRule.kernelMoved'),
    'the compiler admitted a rule on an engine-moved machine',
  );
});

test('admission refuses a release whose posting rule catalog differs from the definition', async () => {
  const { authored, bindings } = customized([forfeitMember]);
  const compiled = compileOpenItems(authored, bindings);
  assert.ok(compiled.status === 'compiled', 'the rule compiles');
  const { documentPostingReleaseProblem } =
    await import('../../packages/compiler/src/document-posting-admission.js');
  const { projectionPayload } = await import('../compiler/helpers.js');
  const { PROJECTION_FAMILY_IDS } =
    await import('../../packages/compiler/src/protocol.js');
  const operations = projectionPayload(
    compiled,
    PROJECTION_FAMILY_IDS.operationCatalog,
  );
  const queries = projectionPayload<Authored>(
    compiled,
    PROJECTION_FAMILY_IDS.queryCatalog,
  );
  const storage = projectionPayload(
    compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  const definition = normalized(authored);
  assert.equal(
    documentPostingReleaseProblem(definition, operations, queries, storage),
    undefined,
  );
  // The kernel posts what the query catalog says: a catalog whose leg moved
  // to the other side is refused, never posted.
  const tampered = structuredClone(queries);
  const leg = tampered.postingRules.rules[0].legs[0];
  leg.side = leg.side === 'D' ? 'C' : 'D';
  assert.equal(
    documentPostingReleaseProblem(definition, operations, tampered, storage)
      ?.reason,
    'postingRuleCatalog',
    'a tampered posting rule catalog was admitted',
  );
});

test('a dimension link must keep the company on both ends (review D3)', () => {
  // A company-owned cost object reached through the line's link: admitted
  // only when the relation's key carries the company on both ends.
  const { authored } = customized([transferMember]);
  const definition = structuredClone(
    normalized(authored),
  ) as unknown as Authored;
  const lines = definition.relations.find(
    (r: Authored) =>
      r.ownership === 'parentScopedChild' &&
      r.targetEntity.targetId === TRANSFER,
  );
  const link = 'northstar.app:relation.custom_cost_transfer_lines_charge_to';
  definition.costObjects = [{ entityId: TRANSFER }];
  definition.relations.push({
    ...structuredClone(lines),
    relationId: link,
    ownership: 'reference',
    cardinality: 'manyToOne',
    required: false,
  });
  definition.postingRules[0].legs[0].dimensionRelationId = link;
  const problem = (context: Partial<PostingRuleContext>) =>
    postingRuleProblem(
      definition as unknown as VersionedNormalizedApplicationPackage,
      { ...permissive, ...context },
    )?.reason;
  assert.equal(problem({}), undefined);
  assert.equal(
    problem({ companyScopedRelation: (id) => id !== link }),
    'postingRule.dimension:to_expense',
    'a dimension link that crosses companies was admitted',
  );
  // A tenant-shared target is never a cost object.
  assert.equal(
    problem({ companyOwnedEntity: (id) => id !== TRANSFER }),
    'postingRule.source',
  );
  // On a balance-sheet role a dimension is refused.
  definition.postingRules[0].legs[1].dimensionRelationId = link;
  definition.postingRules[0].legs[1].scope = 'line';
  definition.postingRules[0].legs[1].amount = {
    kind: 'field',
    fieldId: transferLine('amount'),
  };
  assert.equal(problem({}), 'postingRule.dimension:out_of_prepaid');
});

test('the drafter states the same rule the visual builder records, with its targets listed', async () => {
  const { authored } = customized([]);
  const definition = normalized(authored);
  const targets = customization.customizationTargets(definition);
  const deposit = targets.postingRuleTargets?.find(
    (t) => t.entityId === DEPOSIT,
  );
  assert.ok(deposit, 'the drafter is offered the deposit type');
  assert.ok(
    deposit.steps.some((s) => s.transitionId === step('deposit_forfeit')),
  );
  assert.ok(deposit.roleIds.includes(role('other_income')));
  assert.ok(
    !deposit.roleIds.includes(role('receivable')),
    'the drafter is offered a system-controlled role',
  );
  const drafted = await customization.draftPatchFromRequest(
    {
      modelId: 'scripted',
      next: async (request) => {
        if (choosesKinds(request))
          return kindChoice([{ kind: 'addPostingRule' }]);
        return {
          text: '',
          toolCalls: [
            {
              id: 'PR01',
              name: customization.DRAFT_CUSTOMIZATION_TOOL,
              input: forfeitMember,
            },
          ],
        };
      },
    },
    'When a deposit is forfeited, book the kept amount as other income out of the deposits held.',
    targets,
    { definition: definition as unknown as Authored },
  );
  assert.ok(drafted.status === 'parsed', JSON.stringify(drafted));
  assert.deepEqual(
    drafted.patch,
    customization.CustomizationPatchSchema.parse(forfeitMember),
  );
});

test('a posting rule is in the one derivation of frozen values, active or ended (POSTING-RULES-2, review M1)', () => {
  // An ended rule on a stored total of the lines: the ticket's posted state
  // holds it, the total and every line amount it is computed from are frozen.
  const { authored, bindings } = customized([
    forfeitMember,
    ...endedTotalPatches,
    ...endedTotalRule(),
  ]);
  const queryCatalog = {
    postingRules: postingRuleCatalog(normalized(authored)),
  };
  const rules = catalogPostingRules(queryCatalog);
  const ticketRule = rules.find((r) => r.sourceTypeId === JOB_TICKET);
  assert.equal(ticketRule?.retired, true, 'the ticket rule is ended');
  // Every ID-bearing key of a catalog rule is classified (none falls to
  // the unclassified default), and a rule reads exactly its date,
  // currency and amounts.
  const keys = new Set<string>();
  const walk = (value: unknown, key: string): void => {
    if (typeof value === 'string') {
      if (/^[a-z][a-z0-9.]*:[a-z]/u.test(value)) keys.add(key);
    } else if (Array.isArray(value)) value.forEach((v) => walk(v, key));
    else if (value && typeof value === 'object')
      for (const [k, v] of Object.entries(value)) walk(v, k);
  };
  for (const rule of rules) walk(rule, '');
  assert.deepEqual(
    [...keys].filter((key) => !Object.hasOwn(POSTING_REFERENCE_CLASS, key)),
    [],
    'a posting rule key is neither frozen, free nor structural',
  );
  assert.deepEqual(
    [...postingRuleReadIds(ticketRule)].sort(),
    [
      jobTicket('currency'),
      jobTicket('ticket_date'),
      jobTicket('total'),
    ].sort(),
  );
  // The compiled operation catalog of the same definition.
  const compiled = compileOpenItems(authored, bindings);
  assert.ok(compiled.status === 'compiled');
  const catalog = parsePinnedOperationCatalog(
    projectionPayload(compiled, PROJECTION_FAMILY_IDS.operationCatalog),
  ) as readonly unknown[];
  assert.ok(catalog.length > 0, 'no operation catalog');
  const frozen = frozenValueIds(catalog, [], rules);
  for (const id of [
    jobTicket('total'),
    jobTicketLine('amount'),
    deposit('kept'),
    deposit('received_on'),
  ])
    assert.ok(frozen.has(id), `${id} is not frozen`);
  assert.equal(frozen.has(deposit('name')), false, 'a free field froze');
  // Without the rules nothing of theirs is frozen.
  assert.equal(frozenValueIds(catalog).has(jobTicket('total')), false);
  // Posted in the post step's to-state, the header and (through the stored
  // total) its lines.
  const posted = `northstar.app:state.custom_job_ticket_posted`;
  // (A document posting's line rule is offered for every type and applied
  // only where its link starts, so only the rules' own are compared.)
  const ruled = (entity: string, given = rules) =>
    postedAmountRules(catalog, entity, given)
      .filter((r) => r.posted === posted)
      .map((r) => [r.relationId, r.postingRule]);
  assert.deepEqual(
    ruled(JOB_TICKET),
    [[null, true]],
    'a ruled record is not held in its posted state',
  );
  assert.deepEqual(
    ruled(JOB_TICKET_LINES),
    [['northstar.app:relation.custom_job_ticket_lines_parent', true]],
    'the lines a ruled total reads do not follow their document',
  );
  assert.deepEqual(ruled(JOB_TICKET_LINES, []), []);
  // BATCH-249C: an ended rule's hold names its rule and is marked ended, so
  // the freeze asks the kernel whether the rule still holds the record.
  assert.deepEqual(
    postedAmountRules(catalog, JOB_TICKET, rules)
      .filter((r) => r.posted === posted)
      .map((r) => [r.ruleId, r.retired]),
    [[ticketRule?.ruleId, true]],
    'an ended rule holds every record in its posted state',
  );
});

test('the drafter keeps its posting-rule sentences (POSTING-RULES-2, review M3)', () => {
  const kinds = DRAFTER_KINDS as Record<string, { readonly guidance: string }>;
  const add = kinds.addPostingRule!.guidance;
  assert.match(add, /post to the books when it takes a named step/u);
  assert.match(add, /Debits and credits must read the same amounts/u);
  assert.match(add, /No linked step, customer decision or capability/u);
  assert.match(
    kinds.endPostingRule!.guidance,
    /its reverse step still reverses what it posted/u,
  );
});

test('a replacement keeps the line table that earlier entries read', () => {
  const [total, end] = endedTotalRule();
  const byLine = {
    ...total,
    lineRelation: JOB_TICKET_LINES_PARENT,
    legs: total!.legs!.map((leg) => ({
      ...leg,
      amount: { kind: 'lineSum', fieldId: jobTicketLine('amount') },
    })),
  };
  const parse = (value: unknown) =>
    customization.CustomizationPatchSchema.parse(value);
  const apply = (design: Authored, patch: unknown) =>
    customization.applyCustomizationPatches(design, [parse(patch)]);
  const { authored } = customized([...endedTotalPatches, byLine]);
  assert.equal(postingRuleProblem(normalized(authored), permissive), undefined);
  const changing = (patch: unknown) =>
    assert.equal(
      apply(authored, patch).status,
      'refused',
      'a replacement left earlier entries without their line table',
    );
  // The header Total can equal the sum of Amount on the old lines.
  // The old entry still needs those lines, including their parent link.
  changing({ ...total, replace: true });
  changing({ ...byLine, replace: true, lineRelation: TRANSFER_LINES_PARENT });
  changing({ ...total, replace: true, lineRelation: JOB_TICKET_LINES_PARENT });
  const ended = apply(authored, end);
  assert.ok(ended.status === 'applied');
  assert.equal(
    apply(ended.authored as Authored, total).status,
    'refused',
    'a rule added after an ending lost the earlier lines',
  );
  // The same table remains usable with header sums or individual legs.
  assert.equal(apply(authored, { ...byLine, replace: true }).status, 'applied');
  assert.equal(apply(ended.authored as Authored, byLine).status, 'applied');
  const sameLines = { ...transferMember, replace: true };
  const current = customized([transferMember]);
  assert.equal(apply(current.authored, sameLines).status, 'applied');
  // Rules made before companies could turn posting on have no entries.
  const old = customized([
    ...endedTotalPatches,
    { ...byLine, switchedOn: undefined },
  ]);
  assert.equal(
    apply(old.authored, { ...total, replace: true }).status,
    'applied',
  );
});

test('a member replaces or ends a rule through the same path; an ended rule still reverses', () => {
  const { authored } = customized([forfeitMember]);
  const again = customization.applyCustomizationPatches(authored, [
    customization.CustomizationPatchSchema.parse(forfeitMember),
  ]);
  assert.equal(again.status, 'refused', 'a second rule was added silently');
  const replaced = customization.applyCustomizationPatches(authored, [
    customization.CustomizationPatchSchema.parse({
      ...forfeitMember,
      replace: true,
      legs: [
        {
          ...forfeitMember.legs[0],
          amount: { kind: 'field', fieldId: deposit('amount') },
        },
        {
          ...forfeitMember.legs[1],
          amount: { kind: 'field', fieldId: deposit('amount') },
        },
      ],
    }),
  ]);
  assert.ok(replaced.status === 'applied', JSON.stringify(replaced));
  const next = ruleOf(replaced.authored as Authored, DEPOSIT);
  assert.equal(next.version, 2);
  // Review L6: a replacement that drops the reverse step would leave every
  // record the rule posted with no way back.
  const withoutReverse: Record<string, unknown> = { ...forfeitMember };
  delete withoutReverse.reverseStep;
  const stranded = customization.applyCustomizationPatches(authored, [
    customization.CustomizationPatchSchema.parse({
      ...withoutReverse,
      replace: true,
    }),
  ]);
  assert.equal(
    stranded.status,
    'refused',
    'a replacement dropped the reverse step of posted records',
  );
  // BATCH-249C: review R3's step check would refuse this too; the L6
  // refusal answers first and says why.
  assert.ok(stranded.status === 'refused');
  assert.match(
    stranded.message,
    /a replacement keeps one, so every record it posted can still be reversed/u,
    'a replacement dropped the reverse step of posted records',
  );
  assert.equal(next.ruleId, ruleOf(authored, DEPOSIT).ruleId);
  const ended = customization.applyCustomizationPatches(authored, [
    customization.CustomizationPatchSchema.parse({
      kind: 'endPostingRule',
      schemaVersion: 'v6',
      entity: DEPOSIT,
    }),
  ]);
  assert.ok(ended.status === 'applied', JSON.stringify(ended));
  const retired = ruleOf(ended.authored as Authored, DEPOSIT);
  assert.equal(retired.retired, true);
  assert.equal(
    postingRuleProblem(normalized(ended.authored as Authored), permissive),
    undefined,
  );
  // The ended rule's post step posts nothing; its reverse step still mirrors.
  const posted = planPostingRuleEntry(
    ruleOf(authored, DEPOSIT),
    depositDoc(),
    depositBooks,
    NOTHING_HELD,
    'post',
  );
  assert.ok(posted.status === 'post');
  const held = holdPosted(NOTHING_HELD, posted.request);
  assert.deepEqual(
    planPostingRuleEntry(
      retired,
      depositDoc(),
      depositBooks,
      NOTHING_HELD,
      'post',
    ),
    { status: 'nothing' },
  );
  assert.equal(
    planPostingRuleEntry(retired, depositDoc(), depositBooks, held, 'reverse')
      .status,
    'post',
  );
  // The approver reads every leg before approving, and the end.
  const text = (from: Authored, to: Authored) =>
    customization.renderReleaseDiff({
      diff: { changes: [] } as never,
      from: normalized(from) as unknown as customization.DiffDefinition,
      to: normalized(to) as unknown as customization.DiffDefinition,
      storage: [],
    }).text;
  const added = text(customized([]).authored, authored);
  assert.match(added, /Posts Deposit to the books on “Forfeit”/u);
  assert.match(added, /Debit Other current liability: Kept/u);
  assert.match(added, /Credit Other income: Kept/u);
  assert.match(added, /“Restore” posts the exact mirror/u);
  assert.match(
    added,
    /While posted, a Deposit cannot be changed where the rule reads it, archived, or moved by any step but “Restore”/u,
  );
  assert.match(
    text(authored, ended.authored as Authored),
    /Ends the posting rule of Deposit/u,
  );
  // Orchestrator ruling (third round): held from the post step even when it
  // posted nothing.
  assert.match(
    added,
    /A Deposit that has taken “Forfeit” is held this way even when it posted nothing\./u,
  );
});

test('the compiler refuses a rule whose posted state is the initial state (orchestrator ruling, third round)', () => {
  const { authored } = customized([forfeitMember, transferMember]);
  const definition = normalized(authored);
  assert.equal(postingRuleProblem(definition, permissive), undefined);
  const deposits = (changed: Authored) =>
    changed.postingRules.find((r: Authored) => r.sourceTypeId === DEPOSIT);
  // Ruling (third round): no record is created standing in the posted state.
  const initial = structuredClone(authored);
  deposits(initial).postStepId = step('deposit_restore');
  delete deposits(initial).reverseStepId;
  assert.equal(
    postingRuleProblem(normalized(initial), permissive)?.reason,
    'postingRule.postedInitial',
    'a rule posting into the initial state was admitted',
  );
});

test('a line fill on a ruled type may not name the posted state (third review R1 (b))', () => {
  const id = (kind: string, local: string) =>
    `northstar.app:${kind}.custom_${local}`;
  const fillOf = (states: readonly string[]) => {
    const { authored, bindings } = customized([
      transferMember,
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
        entity: TRANSFER,
        field: { label: 'Ordered', type: 'decimal', scale: 2 },
      },
      {
        kind: 'addLink',
        entity: TRANSFER,
        label: 'Pattern',
        target: id('entity', 'pattern'),
      },
    ]);
    authored.lineFills = [
      {
        id: id('operation', 'cost_transfer_fill'),
        targetEntity: TRANSFER,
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
  assert.deepEqual(fillOf(['draft']), []);
  assert.deepEqual(
    fillOf(['draft', 'approved']),
    ['lineFill.frozenState'],
    'a fill could append lines to a posted record',
  );
});

test('the post step plans one balanced entry by role; the preview names every line', () => {
  const rule = ruleOf(customized([forfeitMember]).authored, DEPOSIT);
  const plan = planPostingRuleEntry(
    rule,
    depositDoc(),
    depositBooks,
    NOTHING_HELD,
    'post',
  );
  assert.ok(plan.status === 'post', JSON.stringify(plan));
  assert.deepEqual(
    plan.request.lines.map((l) => [l.accountCode, l.side, l.amountMinor]),
    [
      ['2300', 'D', '15000'],
      ['4900', 'C', '15000'],
    ],
  );
  assert.equal(plan.request.kind, 'posting');
  assert.equal(plan.request.reasonCode, 'postingRule.post');
  assert.equal(plan.request.provenance.sourceLineSetVersion, 1);
  const preview = postingRulePreview(plan.request, 2);
  assert.deepEqual(preview.rows, [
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
  assert.equal(preview.totalDebit, preview.totalCredit);
  assert.equal(preview.cashNotice, null);
  assert.equal(preview.postingDigest, plan.request.postingDigest);
  // The reverse step with nothing held plans nothing.
  assert.deepEqual(
    planPostingRuleEntry(
      rule,
      depositDoc(),
      depositBooks,
      NOTHING_HELD,
      'reverse',
    ),
    { status: 'nothing' },
  );
});

test('replaying a posted document plans nothing', () => {
  const rule = ruleOf(customized([forfeitMember]).authored, DEPOSIT);
  const doc = depositDoc();
  const first = planPostingRuleEntry(
    rule,
    doc,
    depositBooks,
    NOTHING_HELD,
    'post',
  );
  assert.ok(first.status === 'post');
  const held = holdPosted(NOTHING_HELD, first.request);
  assert.deepEqual(
    planPostingRuleEntry(rule, doc, depositBooks, held, 'post'),
    { status: 'nothing' },
    'replay posted twice',
  );
});

test('changed amounts or date while posted refuse until reversed (review D4)', () => {
  const rule = ruleOf(customized([forfeitMember]).authored, DEPOSIT);
  const first = planPostingRuleEntry(
    rule,
    depositDoc(),
    depositBooks,
    NOTHING_HELD,
    'post',
  );
  assert.ok(first.status === 'post');
  const held = holdPosted(NOTHING_HELD, first.request);
  assert.equal(
    refusedAs(
      planPostingRuleEntry(
        rule,
        depositDoc('160.00'),
        depositBooks,
        held,
        'post',
      ),
    ),
    'postingRule.alreadyPosted',
  );
  assert.equal(
    refusedAs(
      planPostingRuleEntry(
        rule,
        depositDoc('150.00', 3, '2026-12-05'),
        depositBooks,
        held,
        'post',
      ),
    ),
    'postingRule.dateChanged',
    'a changed date left the entry in the old period',
  );
  // Reversed, the changed document posts afresh under the next ordinal.
  const reversed = planPostingRuleEntry(
    rule,
    depositDoc(),
    depositBooks,
    held,
    'reverse',
  );
  assert.ok(reversed.status === 'post');
  const after = holdPosted(held, reversed.request);
  const fresh = planPostingRuleEntry(
    rule,
    depositDoc('160.00'),
    depositBooks,
    after,
    'post',
  );
  assert.ok(fresh.status === 'post');
  assert.equal(fresh.request.provenance.sourceLineSetVersion, 3);
});

test('the request key changes with the lines and the date, never only with the header revision (review D2)', () => {
  const { authored } = customized([transferMember]);
  const rule = ruleOf(authored, TRANSFER);
  const transferBooks = books([
    designation('expense', '6000'),
    designation('prepaid_expense', '1400'),
  ]);
  const doc = (amounts: readonly string[], date = '2026-12-12') => ({
    sourceTypeId: TRANSFER,
    recordId: RECORD,
    companyId: COMPANY,
    revision: 4,
    date,
    currency: 'CAD',
    values: {},
    links: {},
    lines: amounts.map((amount, index) => ({
      lineId: `line-${index + 1}`,
      values: { [transferLine('amount')]: amount },
      links: {},
    })),
  });
  const key = (amounts: readonly string[], date?: string) => {
    const plan = planPostingRuleEntry(
      rule,
      doc(amounts, date),
      transferBooks,
      NOTHING_HELD,
      'post',
    );
    assert.ok(plan.status === 'post', JSON.stringify(plan));
    return plan.request.requestKey;
  };
  // Same header revision, one line changed: a different key.
  assert.notEqual(
    key(['10.00', '32.50']),
    key(['10.00', '35.00']),
    'lines changed under one key',
  );
  assert.notEqual(
    key(['10.00', '32.50']),
    key(['10.00', '32.50'], '2026-12-11'),
    'date changed under one key',
  );
  assert.equal(key(['10.00', '32.50']), key(['10.00', '32.50']));
  const lines: PostingEntryLine[] = [];
  const base = {
    companyId: COMPANY,
    sourceTypeId: TRANSFER,
    recordId: RECORD,
    ruleId: rule.ruleId,
    ruleVersion: 1,
    step: 'post' as const,
    date: '2026-12-12',
    currency: 'CAD',
    lines,
  };
  assert.notEqual(
    postingRequestKey({ ...base, ordinal: 1 }),
    postingRequestKey({ ...base, ordinal: 3 }),
  );
});

test('the reverse step plans the exact mirror of what is held, dated as the original (owner ruling 2, corrected)', () => {
  const rule = ruleOf(customized([forfeitMember]).authored, DEPOSIT);
  const posted = planPostingRuleEntry(
    rule,
    depositDoc(),
    depositBooks,
    NOTHING_HELD,
    'post',
  );
  assert.ok(posted.status === 'post');
  const held = holdPosted(NOTHING_HELD, posted.request);
  const restored = planPostingRuleEntry(
    rule,
    depositDoc('999.00', 3),
    depositBooks,
    held,
    'reverse',
  );
  assert.ok(restored.status === 'post');
  const mirror = (lines: readonly PostingEntryLine[]) =>
    lines.map((l) => ({ ...l, side: l.side === 'D' ? 'C' : 'D' }));
  assert.deepEqual(
    restored.request.lines,
    mirror(posted.request.lines),
    'reversal does not mirror exactly',
  );
  assert.equal(restored.request.date, '2026-12-10');
  assert.equal(restored.request.reasonCode, 'postingRule.reverse');
  assert.notEqual(restored.request.requestKey, posted.request.requestKey);
  // Owner ruling 2 (corrected by the orchestrator): the original period
  // closed since, so the reversal is refused, never moved to another day;
  // a reopen lets the same step post on the original day.
  const heldInNovember = holdPosted(NOTHING_HELD, {
    ...posted.request,
    date: '2026-11-20',
  });
  const closed = planPostingRuleEntry(
    rule,
    depositDoc(),
    { ...depositBooks, closedThrough: '2026-11-30' },
    heldInNovember,
    'reverse',
  );
  assert.equal(refusedAs(closed), 'postingRule.closedPeriod');
  const reopened = planPostingRuleEntry(
    rule,
    depositDoc(),
    depositBooks,
    heldInNovember,
    'reverse',
  );
  assert.ok(reopened.status === 'post');
  assert.equal(reopened.request.date, '2026-11-20');
});

test('a rule never resolves another company’s account', () => {
  const rule = ruleOf(customized([forfeitMember]).authored, DEPOSIT);
  const doc = depositDoc();
  const otherCompanyOnly = books([
    designation('other_current_liability', '2300', OTHER),
    designation('other_income', '4900', OTHER),
  ]);
  assert.deepEqual(
    planPostingRuleEntry(rule, doc, otherCompanyOnly, NOTHING_HELD, 'post'),
    {
      status: 'refused',
      reason: 'postingRule.roleUnmapped:' + role('other_current_liability'),
    },
    'resolved another company’s account',
  );
  const crossed = books([
    designation('other_current_liability', '2300', COMPANY, OTHER),
    designation('other_income', '4900'),
  ]);
  assert.deepEqual(
    planPostingRuleEntry(rule, doc, crossed, NOTHING_HELD, 'post'),
    {
      status: 'refused',
      reason: 'postingRule.foreignAccount:' + role('other_current_liability'),
    },
  );
  assert.deepEqual(
    planPostingRuleEntry(
      rule,
      { ...doc, companyId: OTHER },
      depositBooks,
      NOTHING_HELD,
      'post',
    ),
    { status: 'refused', reason: 'postingRule.companyMismatch' },
  );
});

test('without a name the only account in use stands for its kind, and two are never chosen between', () => {
  const rule = ruleOf(customized([forfeitMember]).authored, DEPOSIT);
  const held = designation('other_current_liability', '2300');
  const income = designation('other_income', '4900');
  const other = designation('other_income', '4910');
  const plan = (
    accounts: readonly AccountDesignation[],
    named: readonly AccountDesignation[] = [],
  ) =>
    planPostingRuleEntry(
      rule,
      depositDoc(),
      { ...books(named), accounts },
      NOTHING_HELD,
      'post',
    );
  const codes = (planned: ReturnType<typeof plan>) => {
    assert.ok(planned.status === 'post', JSON.stringify(planned));
    return planned.request.lines.map(({ accountCode }) => accountCode);
  };
  assert.deepEqual(codes(plan([held, income])), ['2300', '4900']);
  assert.equal(
    refusedAs(plan([held, income, other])),
    'postingRule.roleAmbiguous:' + role('other_income'),
  );
  assert.deepEqual(codes(plan([held, income, other], [other])), [
    '2300',
    '4910',
  ]);
  assert.deepEqual(codes(plan([held, income, { ...other, active: false }])), [
    '2300',
    '4900',
  ]);
  assert.equal(
    refusedAs(plan([held, designation('other_income', '4900', OTHER)])),
    'postingRule.roleUnmapped:' + role('other_income'),
  );
});

test('a posting refuses without a mapped role, in a closed period, for a fraction of a cent or a negative amount', () => {
  const rule = ruleOf(customized([forfeitMember]).authored, DEPOSIT);
  const doc = depositDoc();
  const plan = (d: PostingDocumentSnapshot, b: PostingBooks) =>
    refusedAs(planPostingRuleEntry(rule, d, b, NOTHING_HELD, 'post'));
  assert.equal(
    plan(doc, books([designation('other_current_liability', '2300')])),
    'postingRule.roleUnmapped:' + role('other_income'),
  );
  assert.equal(
    plan(doc, { ...depositBooks, closedThrough: '2026-12-10' }),
    'postingRule.closedPeriod',
  );
  assert.equal(
    plan(depositDoc('150.005'), depositBooks),
    'postingRule.fractionalMinorUnit:kept_from_deposit',
  );
  assert.equal(
    plan(depositDoc('1.5e2'), depositBooks),
    'postingRule.amountInvalid:kept_from_deposit',
  );
  assert.equal(
    plan(depositDoc('150.00', 2, '2026-12-20'), depositBooks),
    'postingRule.forwardDate',
  );
  const inactive = depositBooks.designations.map((d) =>
    d.roleId === role('other_income') ? { ...d, active: false } : d,
  );
  assert.equal(
    plan(doc, books(inactive)),
    'postingRule.accountInactive:' + role('other_income'),
  );
  // Owner ruling 3: a negative kept amount refuses, never flips sides.
  assert.equal(
    plan(depositDoc('-20.00'), depositBooks),
    'postingRule.negativeAmount:kept_from_deposit',
    'a negative amount was posted on the other side',
  );
});

test('a cost transfer posts each line to expense and their sum out of prepaid', () => {
  const { authored } = customized([transferMember]);
  assert.equal(postingRuleProblem(normalized(authored), permissive), undefined);
  const rule = ruleOf(authored, TRANSFER);
  const transferBooks = books([
    designation('expense', '6000'),
    designation('prepaid_expense', '1400'),
  ]);
  const plan = planPostingRuleEntry(
    rule,
    {
      sourceTypeId: TRANSFER,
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
          values: { [transferLine('amount')]: '32.50' },
          links: {},
        },
        {
          lineId: 'line-1',
          values: { [transferLine('amount')]: '10.00' },
          links: {},
        },
      ],
    },
    transferBooks,
    NOTHING_HELD,
    'post',
  );
  assert.ok(plan.status === 'post');
  assert.deepEqual(
    plan.request.lines.map((l) => [
      l.accountCode,
      l.lineId,
      l.side,
      l.amountMinor,
    ]),
    [
      ['6000', 'line-1', 'D', '1000'],
      ['6000', 'line-2', 'D', '3250'],
      ['1400', null, 'C', '4250'],
    ],
  );
});

test('a balance leg takes what the other legs leave, and a negative remainder refuses', () => {
  const member = {
    ...forfeitMember,
    legs: [
      {
        legId: 'deposit_rest',
        side: 'credit',
        roleId: role('other_income'),
        scope: 'header',
        amount: { kind: 'balance' },
      },
      forfeitMember.legs[0],
    ],
  };
  const { authored } = customized([member]);
  assert.equal(postingRuleProblem(normalized(authored), permissive), undefined);
  const rule = ruleOf(authored, DEPOSIT);
  const plan = planPostingRuleEntry(
    rule,
    depositDoc('75.25'),
    depositBooks,
    NOTHING_HELD,
    'post',
  );
  assert.ok(plan.status === 'post');
  // The balance leg is journaled last (the kernel's order too).
  assert.deepEqual(
    plan.request.lines.map((l) => [l.legId, l.side, l.amountMinor]),
    [
      ['kept_from_deposit', 'D', '7525'],
      ['deposit_rest', 'C', '7525'],
    ],
  );
  // Debit the amount, credit the kept part, debit the balance: when the
  // amount exceeds what is kept the remainder is negative and refuses.
  const negative = customized([
    {
      ...forfeitMember,
      legs: [
        {
          ...forfeitMember.legs[0],
          amount: { kind: 'field', fieldId: deposit('amount') },
        },
        forfeitMember.legs[1],
        {
          legId: 'rest',
          side: 'debit',
          roleId: role('other_expense'),
          scope: 'header',
          amount: { kind: 'balance' },
        },
      ],
    },
  ]);
  assert.equal(
    refusedAs(
      planPostingRuleEntry(
        ruleOf(negative.authored, DEPOSIT),
        depositDoc('150.00'),
        books([
          designation('other_current_liability', '2300'),
          designation('other_income', '4900'),
          designation('other_expense', '6900'),
        ]),
        NOTHING_HELD,
        'post',
      ),
    ),
    'postingRule.negativeAmount:rest',
  );
});

test('every write to a ruled type or its lines reaches the kernel (orchestrator ruling 2)', async () => {
  const { postingRuleWriteOf } =
    await import('../../packages/postgres-provider/src/posting-rule-step.js');
  const catalog = postingRuleCatalog(
    normalized(customized([forfeitMember, transferMember]).authored),
  );
  const queries = { postingRules: catalog };
  assert.equal(
    postingRuleWriteOf(queries, DEPOSIT, step('deposit_forfeit')),
    'post',
  );
  assert.equal(
    postingRuleWriteOf(queries, DEPOSIT, step('deposit_restore')),
    'reverse',
  );
  assert.equal(
    postingRuleWriteOf(queries, DEPOSIT, step('deposit_recheck')),
    'edit',
    'a step out of the posted state skipped the posted-record guard',
  );
  assert.equal(
    postingRuleWriteOf(queries, DEPOSIT, null),
    'edit',
    'an edit skipped the posted-record guard',
  );
  assert.equal(
    postingRuleWriteOf(queries, TRANSFER_LINES, null),
    'edit',
    'a line write skipped the posted-record guard',
  );
  assert.equal(postingRuleWriteOf(queries, CUSTOMER, null), null);
});

/** BATCH-249C: apply members in order; the refusal message or the authored. */
function applied(authored: Authored, members: readonly unknown[]) {
  return customization.applyCustomizationPatches(
    authored,
    members.map((m) => customization.CustomizationPatchSchema.parse(m)),
  );
}
const END_DEPOSIT = {
  kind: 'endPostingRule',
  schemaVersion: 'v6',
  entity: DEPOSIT,
} as const;
const KEEPS_STEPS =
  'A new rule keeps the step that posts (“Forfeit”) and the step that reverses (“Restore”), as the rule before it: records that rule posted stay where its step left them until its reverse step. Accounts, amounts, dates and dimensions may change.';

test('after its end, a rule is added again with the same steps and no replace (BATCH-249C, review R1)', () => {
  const { authored } = customized([forfeitMember]);
  const again = applied(authored, [END_DEPOSIT, forfeitMember]);
  assert.ok(
    again.status === 'applied',
    `a rule could not be added after its end: ${JSON.stringify(again)}`,
  );
  const rule = ruleOf(again.authored as Authored, DEPOSIT);
  assert.equal(
    rule.version,
    3,
    'the ended rule was not kept in the definition',
  );
  assert.equal(rule.retired, undefined, 'the new rule was added as ended');
  assert.equal(rule.postStepId, step('deposit_forfeit'));
  // The new rule is in force: it is ended again, and replacing it needs replace.
  assert.equal(
    applied(again.authored as Authored, [forfeitMember]).status,
    'refused',
  );
  assert.equal(
    applied(again.authored as Authored, [END_DEPOSIT]).status,
    'applied',
  );
  // An ended rule may be replaced with `replace` as well.
  assert.equal(
    applied(authored, [END_DEPOSIT, { ...forfeitMember, replace: true }])
      .status,
    'applied',
  );
});

test('a rule over one in force or ended keeps its post and reverse steps, on every road (BATCH-249C, review R3)', () => {
  const { authored } = customized([forfeitMember]);
  const refusedWith = (members: readonly unknown[], why: string) => {
    const result = applied(authored, members);
    assert.ok(result.status === 'refused', `${why}: ${JSON.stringify(result)}`);
    assert.equal(result.message, `${DEPOSIT} — ${KEEPS_STEPS}`, why);
  };
  // In force, replaced: another post step, another reverse step, none.
  refusedWith(
    [{ ...forfeitMember, replace: true, postStep: step('deposit_return') }],
    'a replacement moved the step that posts',
  );
  refusedWith(
    [{ ...forfeitMember, replace: true, reverseStep: step('deposit_recheck') }],
    'a replacement moved the step that reverses',
  );
  // Ended, then added again in one draft (a change set) or in two.
  refusedWith(
    [
      {
        kind: 'changeSet',
        patches: [
          END_DEPOSIT,
          { ...forfeitMember, postStep: step('deposit_return') },
        ],
      },
    ],
    'ending the rule and adding another in the same draft moved its step',
  );
  refusedWith(
    [END_DEPOSIT, { ...forfeitMember, reverseStep: step('deposit_recheck') }],
    'a rule added after the end moved the step that reverses',
  );
  // A rule with no reverse step is followed by none.
  const bare: Record<string, unknown> = { ...forfeitMember };
  delete bare.reverseStep;
  const noReverse = customized([bare]).authored;
  const added = applied(noReverse, [{ ...forfeitMember, replace: true }]);
  assert.ok(added.status === 'refused', 'a reverse step was added to a rule');
  assert.match(
    added.message,
    /and no step that reverses, as the rule before it/u,
  );
  // Accounts, amounts and dates may change.
  const changed = applied(authored, [
    END_DEPOSIT,
    {
      ...forfeitMember,
      legs: [
        {
          ...forfeitMember.legs[0],
          roleId: role('other_current_asset'),
          amount: { kind: 'field', fieldId: deposit('amount') },
        },
        {
          ...forfeitMember.legs[1],
          amount: { kind: 'field', fieldId: deposit('amount') },
        },
      ],
    },
  ]);
  assert.ok(changed.status === 'applied', JSON.stringify(changed));
});

test('no member renames or removes the step or state a rule names, or removes the rule (BATCH-249C, review R3)', () => {
  const { authored } = customized([forfeitMember]);
  // The lifecycle grows add-only: it is not declared again, and no new state
  // or action takes an existing name (so none takes an existing ID).
  assert.match(
    JSON.stringify(
      applied(authored, [
        {
          kind: 'declareLifecycle',
          entity: DEPOSIT,
          initial: 'Held',
          states: [{ label: 'Held' }, { label: 'Kept' }],
          transitions: [{ label: 'Forfeit', from: 'Held', to: 'Kept' }],
        },
      ]),
    ),
    /This record type already has a lifecycle\./u,
    'a ruled lifecycle was declared again',
  );
  assert.match(
    JSON.stringify(
      applied(authored, [
        {
          kind: 'extendLifecycle',
          entity: DEPOSIT,
          states: [{ label: 'Kept' }],
          transitions: [{ label: 'Forfeit', from: 'Held', to: 'Kept' }],
        },
      ]),
    ),
    /CUSTOMIZE_DUPLICATE_LABEL/u,
    'a new action took the name of the step that posts',
  );
  assert.match(
    JSON.stringify(
      applied(authored, [
        {
          kind: 'extendLifecycle',
          entity: DEPOSIT,
          states: [{ label: 'Forfeited' }],
          transitions: [],
        },
      ]),
    ),
    /CUSTOMIZE_DUPLICATE_LABEL/u,
    'a new state took the name of the posted state',
  );
  const machineOf = (from: Authored) =>
    JSON.stringify(
      (from.stateMachines as { entity: { targetId: string } }[]).find(
        (m) => m.entity.targetId === DEPOSIT,
      ),
    );
  const grown = applied(authored, [
    {
      kind: 'extendLifecycle',
      entity: DEPOSIT,
      states: [{ label: 'Settled' }],
      transitions: [{ label: 'Settle', from: 'Forfeited', to: 'Settled' }],
    },
  ]);
  assert.ok(grown.status === 'applied', JSON.stringify(grown));
  const before = JSON.parse(machineOf(authored)) as {
    states: unknown[];
    transitions: unknown[];
  };
  const after = JSON.parse(machineOf(grown.authored as Authored)) as {
    states: unknown[];
    transitions: unknown[];
  };
  assert.deepEqual(after.states.slice(0, before.states.length), before.states);
  assert.deepEqual(
    after.transitions.slice(0, before.transitions.length),
    before.transitions,
    'extending the lifecycle changed a step the rule names',
  );
  // Only the posting-rule members write the rules, and neither removes one.
  const root = resolve('packages/customization/src');
  const writers = readdirSync(root, { recursive: true })
    .map(String)
    .filter((file) => file.endsWith('.ts'))
    .filter((file) =>
      /\.postingRules\s*=(?!=)/u.test(
        readFileSync(resolve(root, file), 'utf8'),
      ),
    );
  assert.deepEqual(writers, ['apply/posting-rule.ts']);
  const source = readFileSync(resolve(root, 'apply/posting-rule.ts'), 'utf8');
  assert.doesNotMatch(
    source,
    /postingRules\.filter|\.filter\(/u,
    'a posting-rule member removes a rule',
  );
});

test('RULE-ACCOUNT-1: a change of before makes the rule it always made, and only a new yes switches it on', () => {
  const { switchedOn, ...ofBefore } = forfeitMember;
  assert.equal(switchedOn, true);
  // Stored before, and applied again by an upgrade or in a copy of the design.
  const still = ruleOf(customized([ofBefore]).authored, DEPOSIT);
  assert.equal(
    Object.hasOwn(still, 'switchedOn'),
    false,
    'a change of before switched its rule on',
  );
  const catalogOf = (...chain: unknown[]) =>
    postingRuleCatalog(normalized(customized(chain).authored))!.rules[0]!;
  assert.equal(
    Object.hasOwn(catalogOf(ofBefore), 'switchedOn'),
    false,
    'a change of before switched its rule on',
  );
  const { switchedOn: made, ...rest } = ruleOf(
    customized([forfeitMember]).authored,
    DEPOSIT,
  );
  assert.equal(made, 'made');
  assert.deepEqual(rest, still);
  // Said once, where a change is drafted: alone or in a set.
  const change = customization.CustomizationPatchSchema.parse(ofBefore);
  const drafted = customization.withRulesSwitchedOn(change);
  assert.deepEqual(drafted, { ...change, switchedOn: true });
  const set = customization.withRulesSwitchedOn({
    kind: 'changeSet',
    patches: [change, change],
  } as never) as unknown as { patches: { switchedOn?: true }[] };
  assert.deepEqual(
    set.patches.map((one) => one.switchedOn),
    [true, true],
  );
  // Over a rule of before, in force or ended, and ever after: from its own day.
  const again = { ...forfeitMember, replace: true };
  const end = { kind: 'endPostingRule', schemaVersion: 'v6', entity: DEPOSIT };
  for (const chain of [
    [ofBefore, again],
    [ofBefore, again, again],
    [ofBefore, end, forfeitMember],
    [ofBefore, again, end, forfeitMember],
  ])
    assert.equal(
      catalogOf(...chain).switchedOn,
      'later',
      'a rule of before books an earlier day',
    );
  assert.equal(catalogOf(forfeitMember, again).switchedOn, 'made');
  assert.equal(catalogOf(forfeitMember, end, forfeitMember).switchedOn, 'made');
});

test('RULE-ACCOUNT-1: a still rule plans nothing, and one switched on later nothing of an earlier day', () => {
  const made = ruleOf(customized([forfeitMember]).authored, DEPOSIT);
  const { switchedOn, ...still } = made;
  assert.equal(switchedOn, 'made');
  const later = { ...still, switchedOn: 'later' as const };
  const planned = (rule: PostingRuleDeclaration, since?: string) =>
    planPostingRuleEntry(
      rule,
      depositDoc(),
      {
        ...depositBooks,
        ...(since && { rulesSince: { [rule.ruleId]: since } }),
      },
      NOTHING_HELD,
      'post',
    );
  assert.equal(refusedAs(planned(still)), 'postingRule.still');
  assert.equal(refusedAs(planned(later)), 'postingRule.still');
  assert.equal(
    refusedAs(planned(later, '2026-12-11')),
    'postingRule.beforeSwitchedOn',
  );
  assert.equal(planned(later, '2026-12-10').status, 'post');
  // Nothing to book is no refusal, as before.
  assert.equal(
    planPostingRuleEntry(
      still,
      depositDoc('0.00'),
      depositBooks,
      NOTHING_HELD,
      'post',
    ).status,
    'nothing',
  );
});
