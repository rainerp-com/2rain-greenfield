import assert from 'node:assert/strict';
import test from 'node:test';

import {
  normalizeApplicationPackage,
  planPostingRuleEntry,
  holdPosted,
  postingRulePreview,
  postingRuleProblem,
  postingRulesOf,
  type AccountDesignation,
  type HeldPosition,
  type PostingBooks,
  type PostingDocumentSnapshot,
  type PostingEntryLine,
  type PostingRuleDeclaration,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { compileOpenItems } from '../helpers/open-item-fixture.js';
import { choosesKinds, kindChoice } from '../helpers/drafting-kind-choice.js';
import {
  CUSTOMER,
  DEPOSIT,
  DEPOSIT_CLIENT,
  TRANSFER,
  deposit,
  forfeitMember,
  postingRuleCustomized,
  role,
  state,
  transferLine,
  transferMember,
  type Authored,
} from '../helpers/posting-rule-fixture.js';

// POSTING-RULES-1: a declarative posting rule on owner-built documents that
// no engine covers (a forfeited customer deposit, an internal cost transfer
// with lines), stated through the Customize member and the AI drafter, proved
// at compile and planned at run time as the difference from what is held.

const COMPANY = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const RECORD = '33333333-3333-4333-8333-333333333333';
const CLIENT = '44444444-4444-4444-8444-444444444444';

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
  minorUnits: { CAD: 2, USD: 2 },
  designations,
});

const depositBooks = books([
  designation('customer_deposits', '2300'),
  designation('other_income', '4900'),
]);

const depositDoc = (
  stateId: string,
  kept = '150.00',
  revision = 2,
): PostingDocumentSnapshot => ({
  sourceTypeId: DEPOSIT,
  recordId: RECORD,
  companyId: COMPANY,
  revision,
  state: stateId,
  date: '2026-12-10',
  currency: 'CAD',
  values: { [deposit('amount')]: '400.00', [deposit('kept')]: kept },
  links: { [DEPOSIT_CLIENT]: { entityId: CUSTOMER, recordId: CLIENT } },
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

const permissive = {
  companyOwnedEntity: () => true,
  companyScopedRelation: () => true,
  storedLink: () => true,
};

function compileRule(authored: Authored, bindings: readonly unknown[]) {
  const result = compileOpenItems(authored, bindings);
  return result.status === 'failed'
    ? result.diagnostics.map((d) => (d as { rule?: string }).rule ?? d.code)
    : [];
}

test('the forfeiture and cost transfer rules from Customize are proved by the compiler', () => {
  const { authored, bindings } = customized([forfeitMember, transferMember]);
  const rule = ruleOf(authored, DEPOSIT);
  assert.equal(rule.version, 1);
  assert.match(
    rule.ruleId,
    /^northstar\.app:posting\.custom_rule_[0-9a-f]{32}$/u,
  );
  assert.deepEqual(
    rule.legs.map((l) => l.roleId),
    [role('customer_deposits'), role('other_income')],
  );
  assert.equal(postingRuleProblem(normalized(authored), permissive), undefined);
  assert.deepEqual(compileRule(authored, bindings), []);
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

test('the compiler refuses roles, open items, states and amounts a rule may not use', () => {
  const { authored } = customized([forfeitMember, transferMember]);
  const cases: [string, (rule: Authored) => void][] = [
    [
      'postingRule.role:kept_from_deposit',
      (r) => (r.legs[0].roleId = role('inventory_asset')),
    ],
    [
      'postingRule.openItem:kept_from_deposit',
      (r) => delete r.legs[0].openItem,
    ],
    ['postingRule.openItem:forfeit_income', (r) => (r.legs[1].openItem = true)],
    ['postingRule.openItem:kept_from_deposit', (r) => delete r.partyRelationId],
    [
      'postingRule.state',
      (r) => (r.postedStates = [state('cost_transfer_approved')]),
    ],
    ['postingRule.state', (r) => (r.postedStates = [state('deposit_held')])],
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

test('the drafter states the same rule the visual builder records', async () => {
  const { authored } = customized([]);
  const definition = normalized(authored);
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
    'When a deposit is forfeited, book the kept amount as other income out of the client deposit.',
    customization.customizationTargets(definition),
    { definition: definition as unknown as Authored },
  );
  assert.ok(drafted.status === 'parsed', JSON.stringify(drafted));
  assert.deepEqual(
    drafted.patch,
    customization.CustomizationPatchSchema.parse(forfeitMember),
  );
});

test('a forfeited deposit plans one balanced entry by role, with the client on the deposit leg', () => {
  const rule = ruleOf(customized([forfeitMember]).authored, DEPOSIT);
  assert.deepEqual(
    planPostingRuleEntry(
      rule,
      depositDoc(state('deposit_held')),
      depositBooks,
      null,
    ),
    { status: 'nothing' },
  );
  const plan = planPostingRuleEntry(
    rule,
    depositDoc(state('deposit_forfeited')),
    depositBooks,
    null,
  );
  assert.ok(plan.status === 'post', JSON.stringify(plan));
  assert.deepEqual(
    plan.request.lines.map((l) => [l.accountCode, l.side, l.amountMinor]),
    [
      ['2300', 'D', '15000'],
      ['4900', 'C', '15000'],
    ],
  );
  assert.deepEqual(plan.request.lines[0]!.party, {
    entityId: CUSTOMER,
    recordId: CLIENT,
  });
  assert.equal(plan.request.lines[0]!.subledger, 'customer');
  assert.equal(plan.request.lines[1]!.party, null);
  assert.equal(plan.request.kind, 'posting');
  const preview = postingRulePreview(plan.request, 2);
  assert.deepEqual(preview.rows, [
    {
      accountCode: '2300',
      role: 'Customer deposits',
      debit: '150.00',
      credit: '',
      party: CLIENT,
      dimension: null,
    },
    {
      accountCode: '4900',
      role: 'Other income',
      debit: '',
      credit: '150.00',
      party: null,
      dimension: null,
    },
  ]);
  assert.equal(preview.totalDebit, preview.totalCredit);
  assert.equal(preview.postingDigest, plan.request.postingDigest);
});

test('replaying a posted document plans nothing', () => {
  const rule = ruleOf(customized([forfeitMember]).authored, DEPOSIT);
  const doc = depositDoc(state('deposit_forfeited'));
  const first = planPostingRuleEntry(rule, doc, depositBooks, null);
  assert.ok(first.status === 'post');
  const held = holdPosted(null, first.request);
  assert.deepEqual(
    planPostingRuleEntry(rule, doc, depositBooks, held),
    { status: 'nothing' },
    'replay posted twice',
  );
  // The same version always asks the kernel under the same key.
  const again = planPostingRuleEntry(rule, doc, depositBooks, null);
  assert.ok(again.status === 'post');
  assert.equal(again.request.requestKey, first.request.requestKey);
});

test('leaving the posted states plans the exact mirror of what is held', () => {
  const rule = ruleOf(customized([forfeitMember]).authored, DEPOSIT);
  const posted = planPostingRuleEntry(
    rule,
    depositDoc(state('deposit_forfeited')),
    depositBooks,
    null,
  );
  assert.ok(posted.status === 'post');
  const restored = planPostingRuleEntry(
    rule,
    depositDoc(state('deposit_held'), '150.00', 3),
    depositBooks,
    holdPosted(null, posted.request),
  );
  assert.ok(restored.status === 'post');
  const mirror = (lines: readonly PostingEntryLine[]) =>
    lines.map((l) => ({ ...l, side: l.side === 'D' ? 'C' : 'D' }));
  assert.deepEqual(
    restored.request.lines,
    mirror(posted.request.lines),
    'reversal does not mirror exactly',
  );
  assert.notEqual(restored.request.requestKey, posted.request.requestKey);
});

test('a rule never resolves another company’s account', () => {
  const rule = ruleOf(customized([forfeitMember]).authored, DEPOSIT);
  const doc = depositDoc(state('deposit_forfeited'));
  const otherCompanyOnly = books([
    designation('customer_deposits', '2300', OTHER),
    designation('other_income', '4900', OTHER),
  ]);
  assert.deepEqual(
    planPostingRuleEntry(rule, doc, otherCompanyOnly, null),
    {
      status: 'refused',
      reason: 'postingRule.roleUnmapped:' + role('customer_deposits'),
    },
    'resolved another company’s account',
  );
  const crossed = books([
    designation('customer_deposits', '2300', COMPANY, OTHER),
    designation('other_income', '4900'),
  ]);
  assert.deepEqual(planPostingRuleEntry(rule, doc, crossed, null), {
    status: 'refused',
    reason: 'postingRule.foreignAccount:' + role('customer_deposits'),
  });
  assert.deepEqual(
    planPostingRuleEntry(
      rule,
      { ...doc, companyId: OTHER },
      depositBooks,
      null,
    ),
    { status: 'refused', reason: 'postingRule.companyMismatch' },
  );
});

test('a posting is refused without a mapped role, in a closed period or for a fraction of a cent', () => {
  const rule = ruleOf(customized([forfeitMember]).authored, DEPOSIT);
  const doc = depositDoc(state('deposit_forfeited'));
  const refused = (plan: ReturnType<typeof planPostingRuleEntry>) =>
    plan.status === 'refused' ? plan.reason : plan.status;
  assert.equal(
    refused(
      planPostingRuleEntry(
        rule,
        doc,
        books([designation('customer_deposits', '2300')]),
        null,
      ),
    ),
    'postingRule.roleUnmapped:' + role('other_income'),
  );
  assert.equal(
    refused(
      planPostingRuleEntry(
        rule,
        doc,
        { ...depositBooks, closedThrough: '2026-12-10' },
        null,
      ),
    ),
    'postingRule.closedPeriod',
  );
  assert.equal(
    refused(
      planPostingRuleEntry(
        rule,
        depositDoc(state('deposit_forfeited'), '150.005'),
        depositBooks,
        null,
      ),
    ),
    'postingRule.fractionalMinorUnit:kept_from_deposit',
  );
  const inactive = depositBooks.designations.map((d) =>
    d.roleId === role('other_income') ? { ...d, active: false } : d,
  );
  assert.equal(
    refused(planPostingRuleEntry(rule, doc, books(inactive), null)),
    'postingRule.accountInactive:' + role('other_income'),
  );
  // A negative kept amount posts on the opposite sides, still balanced.
  const negative = planPostingRuleEntry(
    rule,
    depositDoc(state('deposit_forfeited'), '-20.00'),
    depositBooks,
    null,
  );
  assert.ok(negative.status === 'post');
  assert.deepEqual(
    negative.request.lines.map((l) => [l.accountCode, l.side, l.amountMinor]),
    [
      ['2300', 'C', '2000'],
      ['4900', 'D', '2000'],
    ],
  );
});

test('a cost transfer posts each line to expense and their sum out of prepaid, and a later edit posts only the difference', () => {
  const { authored } = customized([transferMember]);
  assert.equal(postingRuleProblem(normalized(authored), permissive), undefined);
  const rule = ruleOf(authored, TRANSFER);
  const transferBooks = books([
    designation('expense', '6000'),
    designation('prepaid_expense', '1400'),
  ]);
  const doc = (amounts: readonly string[], revision: number) => ({
    sourceTypeId: TRANSFER,
    recordId: RECORD,
    companyId: COMPANY,
    revision,
    state: state('cost_transfer_approved'),
    date: '2026-12-12',
    currency: 'CAD',
    values: {},
    links: {},
    lines: amounts.map((amount, index) => ({
      lineId: `line-${index + 1}`,
      values: { [transferLine('amount')]: amount },
      links: {},
    })),
  });
  const first = planPostingRuleEntry(
    rule,
    doc(['10.00', '32.50'], 4),
    transferBooks,
    null,
  );
  assert.ok(first.status === 'post');
  assert.deepEqual(
    first.request.lines.map((l) => [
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
  const held: HeldPosition = holdPosted(null, first.request);
  const edited = planPostingRuleEntry(
    rule,
    doc(['10.00', '30.00'], 5),
    transferBooks,
    held,
  );
  assert.ok(edited.status === 'post');
  assert.deepEqual(
    edited.request.lines.map((l) => [
      l.accountCode,
      l.lineId,
      l.side,
      l.amountMinor,
    ]),
    [
      ['6000', 'line-2', 'C', '250'],
      ['1400', null, 'D', '250'],
    ],
    'edit did not post exactly its difference',
  );
});

test('a balance leg takes what the other legs leave', () => {
  const member = {
    ...forfeitMember,
    legs: [
      forfeitMember.legs[0],
      {
        legId: 'deposit_rest',
        side: 'credit',
        roleId: role('other_income'),
        scope: 'header',
        amount: { kind: 'balance' },
      },
    ],
  };
  const { authored } = customized([member]);
  assert.equal(postingRuleProblem(normalized(authored), permissive), undefined);
  const plan = planPostingRuleEntry(
    ruleOf(authored, DEPOSIT),
    depositDoc(state('deposit_forfeited'), '75.25'),
    depositBooks,
    null,
  );
  assert.ok(plan.status === 'post');
  assert.deepEqual(
    plan.request.lines.map((l) => [l.legId, l.side, l.amountMinor]),
    [
      ['kept_from_deposit', 'D', '7525'],
      ['deposit_rest', 'C', '7525'],
    ],
  );
});
