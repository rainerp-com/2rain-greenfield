/**
 * APPROVE-BY-AMOUNT-1: who must approve from which amount, without a database:
 * the exact limit, what counts as the amount, the shape of the change, and what
 * the reviewer of the design reads.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  approvalAmountChoices,
  approvalStepsNeeded,
  compiledApprovalAmount,
  type CompiledApprovalAmount,
} from '../../packages/canonical-model/src/approval-amount.js';
import { compiledApprovalBindings } from '../../packages/canonical-model/src/move-approval.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { moveApprovalProblem } from '../../packages/compiler/src/move-approvals.js';
import {
  applyCustomizationPatches,
  composeMoveApproval,
  matchesMoveApproval,
  moveApprovalTargets,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  approvalDeciderSentence,
  openApproval,
} from '../../packages/runtime/src/record-approvals.js';
import {
  approvalForm,
  renderApprovalSlot,
} from '../../apps/web/src/component-registry.js';
import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import {
  previewApproval,
  sameApproval,
  typedLimit,
  type StaffApprovalScreen,
} from '../../apps/web/src/staff-approval-screen.js';
import {
  groupedAmount,
  recordApprovalFacts,
  recordApprovalForm,
} from '../../apps/web/src/surface-composition.js';
import {
  mayLoosenApproval,
  partWaits,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';

const NS = 'northstar.app';
const CLAIM = `${NS}:entity.custom_claim`;
const ORDER = `${NS}:entity.purchase_order`;
const field = (local: string) => `${NS}:field.${local}`;
type Json = Record<string, unknown>;
const released = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Json;
const money = (currency: Json) => ({ type: 'money', currency });
const CAD = { kind: 'fixed', code: 'CAD' };
const total = (label: string, local: string, relation: string) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: CLAIM,
  value: {
    kind: 'total',
    label,
    relationId: `${NS}:relation.${relation}`,
    operator: 'sum',
    aggregandFieldId: field(local),
  },
});
const designOf = (approves: readonly string[]) => [
  {
    kind: 'addRecordType',
    label: 'Claim',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Currency', type: 'currency', required: true },
      { label: 'Fee', ...money(CAD) },
      { label: 'Own', ...money({ kind: 'stored', fieldLabel: 'Currency' }) },
      { label: 'Hours', type: 'decimal', scale: 2 },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: CLAIM,
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'Agreed' }],
    transitions: [{ label: 'Agree', from: 'Draft', to: 'Agreed' }],
  },
  {
    kind: 'addLineTable',
    entity: CLAIM,
    label: 'Lines',
    fields: [
      { label: 'What', type: 'text' },
      { label: 'Amount', ...money(CAD) },
    ],
  },
  total('Total', 'custom_claim_lines_amount', 'custom_claim_lines_parent'),
  {
    kind: 'addRecordType',
    label: 'Visit',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Cost', ...money(CAD) },
    ],
  },
  {
    kind: 'addLink',
    entity: `${NS}:entity.custom_visit`,
    label: 'Claim',
    target: CLAIM,
  },
  total('Visits', 'custom_visit_cost', 'custom_visit_claim'),
  {
    kind: 'saveStaffRole',
    role: {
      roleKey: 'lead',
      label: 'Lead',
      applicationPermissions: [
        `${NS}:permission.custom_claim_read`,
        ...approves,
      ],
    },
  },
];
const lead = { kind: 'role', roleKey: 'lead' };
const owner = { kind: 'owner' };
const steps = [
  { above: '1000.00', approver: lead },
  { above: '10000.00', approver: owner },
];
const byAmount = (over: Json = {}) => ({
  kind: 'requireApproval',
  entity: CLAIM,
  action: 'Agree',
  amount: { fieldId: field('custom_claim_total') },
  steps,
  ...over,
});
const DESIGN = designOf([]);
function authoredOf(patches: readonly unknown[]) {
  const applied = applyCustomizationPatches(
    released,
    patches.map((patch) => {
      const parsed = parseCustomizationPatch(patch);
      assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
      return parsed.patch;
    }),
  );
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return applied.authored;
}
const normalized = (authored: unknown) =>
  normalizeApplicationPackage(
    authored as Parameters<typeof normalizeApplicationPackage>[0],
  );
const design = (...patches: readonly unknown[]) =>
  normalized(authoredOf([...DESIGN, ...patches]));
const bound = (definition: ReturnType<typeof design>) =>
  compiledApprovalBindings(
    definition as unknown as Parameters<typeof compiledApprovalBindings>[0],
  );

test('exactly the limit is not above it, whatever the spelling', () => {
  const approval = {
    amount: {
      kind: 'field',
      fieldId: field('x'),
      queryId: `${NS}:query.x`,
      currencyCode: 'CAD',
    } as CompiledApprovalAmount,
    steps: [
      { above: '1000.00', approver: { kind: 'role', roleKey: 'lead' } },
      { above: '10000.00', approver: { kind: 'owner' } },
    ] as const,
  };
  const needed = (amount: string | null, currency: string | null = 'CAD') =>
    approvalStepsNeeded(approval, { amount, currency });
  for (const [amount, steps] of [
    ['0', 0],
    ['999.999999', 0],
    ['1000', 0],
    ['1000.00', 0],
    ['1000.000000000', 0],
    ['1000.000000001', 1],
    ['1000.01', 1],
    ['10000.00', 1],
    ['10000.01', 2],
    ['99999999999999999999.99', 2],
    ['-1000.00', 0],
    ['-5000', 1],
  ] as const)
    assert.equal(
      needed(amount),
      steps,
      `APPROVE-BY-AMOUNT-1 exact: ${amount} asks for another number of approvals`,
    );
  for (const amount of [null, '', '1e9', 'NaN', '1,000.00'])
    assert.equal(
      needed(amount),
      null,
      'APPROVE-BY-AMOUNT-1 unknown: an amount nobody can work out counts as a small one',
    );
  const named = {
    ...approval,
    amount: { ...approval.amount, currencyFieldId: field('currency') },
  };
  assert.equal(approvalStepsNeeded(named, { amount: '5', currency: 'CAD' }), 0);
  for (const currency of ['USD', null])
    assert.equal(
      approvalStepsNeeded(named, { amount: '5', currency }),
      2,
      'APPROVE-BY-AMOUNT-1 currency: an amount was compared with limits in another currency',
    );
  assert.equal(approvalStepsNeeded({}, undefined), 1);
});

test('an own record type and the purchase order compile, each with its own amount', () => {
  const definition = design(byAmount(), {
    kind: 'requireApproval',
    entity: ORDER,
    action: 'Release order',
    amount: { currencyCode: 'CAD' },
    steps: [{ above: '1000.00', approver: owner }],
  });
  const { moves, problem } = bound(definition);
  assert.equal(problem, null);
  assert.deepEqual(
    moves.get(`${NS}:operation.custom_claim_action_agree`)?.amount,
    {
      kind: 'total',
      fieldId: field('custom_claim_total'),
      queryId: `${NS}:query.custom_claim_get`,
      totalIds: [field('custom_claim_total')],
      currencyCode: 'CAD',
    },
  );
  assert.deepEqual(
    moves.get(`${NS}:operation.purchase_order_release`)?.amount,
    {
      kind: 'orderTotal',
      fieldId: `${NS}:metric.order_total`,
      queryId: `${NS}:query.commercial_purchase_order_get`,
      currencyCode: 'CAD',
      currencyFieldId: field('purchase_order_currency'),
    },
  );
  // The role cannot approve yet: the engine's own sentence, for a step too.
  assert.match(
    moveApprovalProblem(definition as Parameters<typeof moveApprovalProblem>[0])
      ?.rule ?? '',
    /“Lead” is named as the approver of “Claim” but may not “Approve Agree”/u,
  );
});

test('the amounts a person may choose are the record’s own', () => {
  const definition = design() as never;
  const labels = approvalAmountChoices(definition, CLAIM).map(
    ({ fieldId, currencyCode, asksCurrency }) => [
      fieldId?.split('custom_claim_').at(-1),
      currencyCode ?? (asksCurrency ? 'asks' : 'none'),
    ],
  );
  assert.deepEqual(labels.sort(), [
    ['fee', 'CAD'],
    ['hours', 'none'],
    ['own', 'asks'],
    ['total', 'CAD'],
  ]);
  assert.deepEqual(approvalAmountChoices(definition, ORDER)[0], {
    asksCurrency: true,
  });
  const refused = compiledApprovalAmount(definition, CLAIM, {
    fieldId: field('custom_claim_visits'),
  });
  assert.match('rule' in refused ? refused.rule : '', /other records/u);
});

test('an amount that asks TODAY is no amount to approve by, itself or through a value it reads', () => {
  const value = (kind: string, label: string) => ({ kind, label });
  const literal = (kind: string, text: string) => ({ kind, value: text });
  const shown = (label: string, expression: unknown) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: CLAIM,
    value: { kind: 'derivedTotal', label, scale: 2, expression },
  });
  const twice = {
    kind: 'arithmetic',
    operator: 'multiply',
    left: value('value', 'Total'),
    right: literal('decimalLiteral', '2'),
  };
  const definition = design(
    shown('Late', {
      kind: 'conditional',
      when: {
        kind: 'compare',
        operator: 'lessThan',
        left: literal('dateLiteral', '2026-01-01'),
        right: { kind: 'call', name: 'today', args: [] },
      },
      then: twice,
      else: value('value', 'Total'),
      emptyIs: 'no',
    }),
    shown('To approve', {
      kind: 'greatest',
      left: value('value', 'Late'),
      right: value('value', 'Total'),
    }),
    shown('Twice', twice),
  ) as never;
  const compiled = (local: string) =>
    compiledApprovalAmount(definition, CLAIM, {
      fieldId: field(`custom_claim_${local}`),
    });
  for (const local of ['late', 'to_approve']) {
    const answer = compiled(local);
    assert.match(
      'rule' in answer ? answer.rule : `taken: ${JSON.stringify(answer)}`,
      /cannot ask TODAY: it changes overnight/u,
      `an approval goes by ${local}, which is another amount tomorrow`,
    );
  }
  // The same without the day stays an amount, and is the one that is offered.
  assert.ok(!('rule' in compiled('twice')));
  assert.deepEqual(
    approvalAmountChoices(definition, CLAIM)
      .map(({ fieldId }) => fieldId?.split('custom_claim_').at(-1))
      .sort(),
    ['fee', 'hours', 'own', 'total', 'twice'],
  );
});

test('what cannot stand together is refused', () => {
  const parse = (over: Json) => parseCustomizationPatch(byAmount(over)).status;
  for (const over of [
    { steps: undefined },
    { amount: undefined },
    { steps: [] },
    { approver: lead },
    { requesterMayDecide: true },
    { required: false },
    { steps: [{ above: '1000', approver: lead }] },
    { steps: [{ above: '-1.00', approver: lead }] },
    { steps: [...steps, ...steps] },
  ])
    assert.notEqual(parse(over), 'parsed', JSON.stringify(over));
  const rule = (over: Json) =>
    bound(design(byAmount(over))).problem?.rule ?? '';
  assert.match(rule({ steps: [...steps].reverse() }), /higher amount/u);
  assert.match(
    rule({ steps: [steps[0], { above: '2000.00', approver: lead }] }),
    /somebody else/u,
  );
  assert.match(
    rule({ amount: { fieldId: field('custom_claim_visits') } }),
    /other records/u,
  );
  assert.match(
    rule({ amount: { fieldId: field('custom_claim_own') } }),
    /which currency/u,
  );
  assert.match(
    rule({
      amount: { fieldId: field('custom_claim_fee'), currencyCode: 'USD' },
    }),
    /in CAD/u,
  );
  assert.match(
    rule({ amount: { fieldId: field('custom_claim_name') } }),
    /an amount or a total/u,
  );
});

const unescaped = (value: string) =>
  value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');

test('the form posts the limits it shows, and the change stores them', () => {
  // The approval is on and the role may approve; now the amounts are set.
  const on = { kind: 'requireApproval', entity: CLAIM, action: 'Agree' };
  const authored = authoredOf([
    ...designOf([]).slice(0, -1),
    on,
    ...designOf([`${NS}:permission.custom_claim_approve_agree`]).slice(-1),
  ]);
  const definition = normalized(authored);
  const screen: StaffApprovalScreen = {
    types: moveApprovalTargets(definition),
    roles: [{ roleKey: 'lead', label: 'Lead' }],
  };
  const html = unescaped(approvalForm('base', screen));
  assert.match(html, />Claim: Total \(CAD\)</u);
  assert.match(html, />Purchase order: Total with taxes and charges/u);
  const posted = {
    previewBase: 'base',
    previewLabel: 'Approval of a move',
    previewApprovalMove: `${CLAIM}|Agree`,
    previewApprovalNeed: 'yes',
    previewApprovalRole: '',
    previewApprovalAmount: `${CLAIM}|${field('custom_claim_total')}`,
    previewApprovalCurrency: '',
    previewApprovalAbove1: '1,000',
    previewApprovalBy1: 'lead',
    previewApprovalAbove2: '10,000.00',
    previewApprovalBy2: '@owner',
    previewApprovalAbove3: '',
    previewApprovalBy3: '',
  };
  const request = previewApproval(posted);
  assert.ok(request);
  const composed = composeMoveApproval(definition, authored, request);
  assert.ok(composed.status === 'proposed', JSON.stringify(composed));
  assert.deepEqual(composed.change, byAmount());
  assert.ok(sameApproval(composed.stored as typeof request, request));
  assert.ok(matchesMoveApproval(definition, authored, composed.change));
  const told = composed.sentences.join(' ');
  assert.match(
    told,
    /decided by amount \("Total"\): up to 1,000\.00 CAD nobody approves; above 1,000\.00 CAD the staff role "Lead"; above 10,000\.00 CAD the owner, after the one before/u,
    'APPROVE-BY-AMOUNT-1 told: the reviewer does not read the limits that are stored',
  );
  assert.match(told, /A change of the record after a yes asks again/u);
  // One person, one step: the form and the reviewer read the same words.
  for (const text of [told, html])
    assert.ok(
      text.includes(
        'One person gives one step. The owner may give a second one only when no other active person could give that step, or the one the owner already gave, at that moment; the history then says that one person gave both.',
      ),
    );
  const page = renderApprovalSlot('properties', 'base', {
    ...screen,
    request,
    sentences: composed.sentences,
    offer: 'f'.repeat(64),
  })!;
  const save = [...page.matchAll(/<form method="post">([\s\S]*?)<\/form>/gu)]
    .map(([, body]) => body!)
    .find((body) => body.includes('Save draft'))!;
  const again = previewApproval(
    Object.fromEntries(
      [...save.matchAll(/type="hidden" name="([^"]*)" value="([^"]*)"/gu)].map(
        ([, name, value]) => [name!, unescaped(value!)],
      ),
    ),
  );
  assert.deepEqual(again, request);
  const refusal = (over: Record<string, string>) => {
    const choice = previewApproval({ ...posted, ...over });
    assert.ok(choice);
    const outcome = composeMoveApproval(definition, authored, choice);
    return outcome.status === 'refused' ? outcome.message : outcome.status;
  };
  assert.match(refusal({ previewApprovalAbove1: '1.000,00' }), /1,000\.00/u);
  assert.match(refusal({ previewApprovalBy1: '' }), /Choose who approves/u);
  assert.match(refusal({ previewApprovalAbove2: '900' }), /higher amount/u);
  assert.match(
    refusal({ previewApprovalAmount: `${ORDER}|` }),
    /record this move belongs to/u,
  );
  assert.match(refusal({ previewApprovalAsker: 'yes' }), /does not decide/u);
  assert.match(
    refusal({ previewApprovalRole: 'lead' }),
    /in the steps by amount only/u,
  );
  // Closed until it is opened by its own name, and the owner's to write.
  assert.equal(
    partWaits(composed.change, new Set()),
    true,
    'APPROVE-BY-AMOUNT-1 closed: limits can be sent for review with nothing opened',
  );
  assert.equal(partWaits(composed.change, new Set(['approvalAmount'])), false);
  assert.equal(partWaits(on, new Set()), false);
  assert.equal(
    mayLoosenApproval(composed.change, definition as never),
    true,
    'APPROVE-BY-AMOUNT-1 seat: limits went on without the owner’s seat',
  );
});

test('a Task says in words why no approval was asked for', () => {
  for (const code of ['NOT_NEEDED', 'AMOUNT_UNKNOWN'])
    assert.equal(
      plainRefusalSentence(
        Object.assign(new Error('One fixed sentence.'), {
          name: 'ModuleRuntimeInterpreterError',
          code: 'MODULE_MOVE_APPROVAL_' + code,
        }),
      ),
      'One fixed sentence.',
    );
});

test('one spelling of a limit, and of an amount on the page', () => {
  for (const [typed, limit] of [
    ['1000', '1000.00'],
    ['1,000.5', '1000.50'],
    [' 010 ', '10.00'],
    ['1,00', '1,00'],
    ['1.000,00', '1.000,00'],
    ['', ''],
  ] as const)
    assert.equal(typedLimit(typed), limit);
  assert.equal(groupedAmount('12000.010000000'), '12,000.01');
  assert.equal(groupedAmount('-999'), '-999.00');
  assert.equal(groupedAmount('1234567.125'), '1,234,567.125');
});

test('a person who may not see the amount reads why, and is offered no Approve', () => {
  const request = {
    approvalId: 'a',
    kind: 'move',
    recordId: 'r',
    recordType: CLAIM,
    companyId: null,
    operationId: 'o',
    requestedBy: 'p',
    input: null,
    status: 'PENDING',
    decidedBy: null,
    decisionReason: null,
    viewerMayDecide: true,
    amountStep: { step: 1, of: 2, amount: '12000', currency: 'CAD' },
  } as const;
  assert.match(recordApprovalFacts(request, new Map()), /12,000\.00 CAD/u);
  assert.match(recordApprovalFacts(request, new Map()), /1 of 2/u);
  assert.match(recordApprovalForm([], request), /value="APPROVED"/u);
  for (const hidden of [
    {
      ...request,
      amountHidden: true,
      amountStep: { ...request.amountStep, amount: null },
    },
    { ...request, viewerDecidedBefore: true },
  ] as const) {
    const form = recordApprovalForm([], hidden);
    assert.doesNotMatch(form, /value="APPROVED"/u);
    assert.match(form, /value="DECLINED"/u);
    assert.match(form, /data-approval-amount-refused/u);
  }
});

test('an amount that is missing, or that could not be read, is not called a right', () => {
  const request = {
    approvalId: 'a',
    kind: 'move',
    recordId: 'r',
    recordType: ORDER,
    companyId: null,
    operationId: 'o',
    requestedBy: 'p',
    input: null,
    status: 'PENDING',
    decidedBy: null,
    decisionReason: null,
    viewerMayDecide: true,
    amountHidden: true,
    amountStep: { step: 1, of: 2, amount: null, currency: 'CAD' },
  } as const;
  for (const [amountUnread, fact, why] of [
    ['missing', /The amount is missing\./u, /missing or cannot be worked out/u],
    [
      'unavailable',
      /it could not be read just now/u,
      /could not be read just now, so this request cannot be approved/u,
    ],
  ] as const) {
    const facts = recordApprovalFacts({ ...request, amountUnread }, new Map());
    assert.match(facts, fact);
    assert.doesNotMatch(facts, /you may not see/u);
    const form = recordApprovalForm([], { ...request, amountUnread });
    assert.match(form, why);
    assert.match(form, /You can decline it\./u);
    assert.doesNotMatch(form, /value="APPROVED"|You may not see/u);
    assert.match(form, /value="DECLINED"/u);
  }
});

test('whoever gave another step reads who gives which, and the history says one person gave both', () => {
  const request = {
    approvalId: 'a',
    kind: 'move',
    recordId: 'r',
    recordType: CLAIM,
    companyId: null,
    operationId: 'o',
    requestedBy: 'p',
    input: null,
    status: 'PENDING',
    decidedBy: null,
    decisionReason: null,
    viewerDecidedBefore: true,
    amountStep: { step: 2, of: 2, amount: '12000', currency: 'CAD' },
  } as const;
  const form = (viewerInstead: { step: number; names: string[] }) =>
    recordApprovalForm([], { ...request, viewerInstead });
  assert.match(
    form({ step: 1, names: ['Ann'] }),
    /you already approved step 1 of this\. Ann can give step 1 in your place, under Record approvals; then you can approve this one\. If they cannot, .* the owner gives them the right or takes the role away from them\./u,
  );
  assert.match(
    form({ step: 2, names: ['Dee', 'Dan'] }),
    /Dee or Dan can approve this one\./u,
  );
  assert.match(form({ step: 2, names: [] }), /Nobody else can approve/u);
  assert.doesNotMatch(form({ step: 1, names: ['Ann'] }), /value="APPROVED"/u);
  const given = {
    ...request,
    status: 'APPROVED',
    decidedBy: 'q',
    decidedByName: 'Olga',
  } as const;
  assert.equal(
    approvalDeciderSentence({ ...given, gaveMoreSteps: true }),
    'One person gave more than one step of this approval: Olga. Nobody else could give them then.',
  );
  assert.equal(
    approvalDeciderSentence({
      ...given,
      lapsed: 'step',
      approver: { label: 'Lead', deciders: ['Ann'], nobody: null },
    }),
    'This approval no longer counts: one person gives one step, and only Olga can give another step of this. Waiting for Ann to replace it.',
  );
});

test('a decline of any later step asks again; a yes to every step does not', () => {
  const at = (step: number, status: 'PENDING' | 'APPROVED' | 'DECLINED') => ({
    status,
    amountStep: { step, of: 3, amount: '1', currency: null },
  });
  const yes = [at(1, 'APPROVED'), at(2, 'APPROVED')];
  assert.equal(
    openApproval([...yes, at(3, 'DECLINED')]),
    undefined,
    'the asker is not told that the third step was declined',
  );
  assert.equal(openApproval([yes[0]!, at(2, 'DECLINED')]), undefined);
  const again = at(3, 'PENDING');
  assert.equal(openApproval([...yes, at(3, 'DECLINED'), again]), again);
  const last = at(3, 'APPROVED');
  assert.equal(openApproval([...yes, at(3, 'DECLINED'), last]), last);
  // An approval without steps stays open whatever was declined after it.
  const plain = { status: 'APPROVED' } as const;
  assert.equal(openApproval([plain, { status: 'DECLINED' }]), plain);
});
