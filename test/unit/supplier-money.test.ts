import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bindOpenItems,
  normalizeApplicationPackage,
  paidAheadTypes,
} from '../../packages/canonical-model/src/index.js';
import { SUPPLIER_PREPAYMENTS_ROLE } from '../../packages/canonical-model/src/recognition.js';
import { paidAheadAt } from '../../packages/canonical-model/src/open-item-history.js';
import {
  checkCustomerCreditRefund,
  customerCreditRefundPreview,
  supplierMoneyTargets,
  draftCustomerCreditRefund,
  matchesCustomerCreditRefund,
  savedCustomerCreditRefund,
} from '../../packages/customization/src/customer-credit-refund.js';
import {
  applyCustomizationPatches,
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
  staffLineReferenceTargets,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { partWaits } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { documentPostingReleaseProblem } from '../../packages/compiler/src/document-posting-admission.js';
import {
  agreements,
  limits,
  plainApproval,
  roles,
} from '../helpers/bill-control-designs.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { compileOpenItems } from '../helpers/open-item-fixture.js';
import { projectionPayload } from '../compiler/helpers.js';
import {
  booksAuthored,
  NS,
  PAYMENT_TYPE,
  supplierTypes,
  type Json,
} from '../helpers/monthly-books-designs.js';
import {
  AHEAD,
  aheadOn,
  BACK,
  backOn,
  OTHER,
  PREPAID,
  supplierMoney,
} from '../helpers/supplier-money-designs.js';

// BILL-CONTROL-1, point 3: money paid to a supplier before the bill stands on
// the one asset account the company names, and comes back on cash.
const base = booksAuthored([supplierTypes()]);
const readable = staffLineReferenceTargets(base);
const party = `${NS}:entity.party`;
const PAYABLE = 'northstar.ledger:role.payable';
const recorded = (input: unknown) => {
  const parsed = parseCustomizationPatch(input);
  assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
  return preparePatchForRecording(parsed.patch);
};
const applied = (design: Json, input: unknown) =>
  applyCustomizationPatches(design, [recorded(input)], undefined, true);
const intent = {
  label: 'Early money',
  credit: PAYMENT_TYPE,
  applicationLabel: 'Early use',
  prefix: 'EM',
};

test('money paid ahead posts to the one account that was named, and is issued only with its payment', () => {
  for (const standsOn of [PREPAID, OTHER]) {
    const done = applied(base, aheadOn(base, standsOn));
    assert.ok(done.status === 'applied', JSON.stringify(done));
    const next = done.authored as Json;
    assert.deepEqual(checkCustomerCreditRefund(next, AHEAD), {
      status: 'ready',
      refund: AHEAD,
      credits: [PAYMENT_TYPE],
      customer: party,
      targetIssue: true,
      targetIssueCredit: PAYMENT_TYPE,
      supplier: true,
      standsOn,
    });
    const model = normalizeApplicationPackage(next);
    assert.deepEqual([...paidAheadTypes(model as never)], [AHEAD]);
    const bound = bindOpenItems(model);
    assert.ok(bound.status === 'bound');
    // No second way in: its only issue takes a payment with it.
    assert.deepEqual(
      [...bound.binding.operations.values()]
        .flatMap((op) =>
          ('item' in op && op.item.entityId === AHEAD) ||
          (op.bindingVersion === 'openItem.issueApply/v2' &&
            op.issue.item.entityId === AHEAD)
            ? [op.bindingVersion]
            : [],
        )
        .sort(),
      ['openItem.issueApply/v2', 'openItem.void/v1'],
    );
  }
  assert.deepEqual(
    [...paidAheadTypes(normalizeApplicationPackage(base) as never)],
    [],
  );
});

test('the ledger’s own account for it may be named, and by nothing else', () => {
  const change = aheadOn(base, SUPPLIER_PREPAYMENTS_ROLE);
  const done = applied(base, change);
  assert.ok(done.status === 'applied', JSON.stringify(done));
  assert.deepEqual(
    [...paidAheadTypes(normalizeApplicationPackage(done.authored) as never)],
    [AHEAD],
  );
  // A bill, or a design that lost the payment used on it, may not.
  const design = JSON.parse(JSON.stringify(done.authored)) as Json;
  for (const rule of design.openItemPostings as Json[])
    if (rule.openItemEntityId === `${NS}:entity.custom_office_bill`)
      rule.counterRole = {
        ...(rule.counterRole as Json),
        defaultRoleId: SUPPLIER_PREPAYMENTS_ROLE,
        allowedRoleIds: [SUPPLIER_PREPAYMENTS_ROLE],
      };
  assert.throws(() => {
    const bound = bindOpenItems(normalizeApplicationPackage(design) as never);
    if (bound.status !== 'bound') throw new Error(JSON.stringify(bound));
  }, /Counter roles must be/u);
});

test('money that comes back posts to cash, with the payment it comes from', () => {
  const done = applied(base, backOn(base));
  assert.ok(done.status === 'applied', JSON.stringify(done));
  const check = checkCustomerCreditRefund(done.authored, BACK);
  assert.ok(check.status === 'ready' && check.supplier && !check.standsOn);
});

test('no account is chosen silently, and no other document may take one', () => {
  const change = aheadOn(base);
  const patches = change.patches as Json[];
  const posting = patches.at(-1)!;
  const swap = (more: Json) => ({
    ...change,
    patches: [...patches.slice(0, -1), { ...posting, ...more }],
  });
  const roles = (id: string) => ({ defaultRoleId: id, allowedRoleIds: [id] });
  for (const [why, bad] of [
    ['two accounts', { allowedRoleIds: [PREPAID, OTHER] }],
    ['a cost', roles('northstar.ledger:role.expense')],
    ['cash, said to be ahead', roles('northstar.ledger:role.cash')],
    ['ahead, said to be back', { supplierMoney: 'back' }],
    ['not said', { ...roles(OTHER), supplierMoney: undefined }],
    [
      'cash, not said',
      { ...roles('northstar.ledger:role.cash'), supplierMoney: undefined },
    ],
  ] as const) {
    const result = applied(base, JSON.parse(JSON.stringify(swap(bad))));
    assert.equal(result.status, 'refused', why);
  }
  // Without the payment used on it, nothing stands as paid ahead.
  const alone = JSON.parse(
    JSON.stringify(change)
      .replace('"targetIssue":true,', '')
      .replace(',"targetIssue":true', ''),
  ) as Json;
  assert.notDeepEqual(alone, change);
  assert.equal(applied(base, alone).status, 'refused');
});

test('the form offers a payment only where that is open, and the review rebuilds the change', () => {
  const closed = customerCreditRefundPreview(base, readable);
  assert.deepEqual(closed.choices, []);
  assert.equal(
    customerCreditRefundPreview(base, readable, {
      ...intent,
      standsOn: PREPAID,
    }).status,
    'invalid',
  );
  assert.deepEqual(
    supplierMoneyTargets(base, readable).map((c) => [c.credit, c.supplier]),
    [[PAYMENT_TYPE, 'paid']],
  );
  const preview = (request: Json) =>
    customerCreditRefundPreview(base, readable, request, true);
  const shown = preview({ ...intent, standsOn: OTHER });
  assert.ok(shown.status === 'preview', JSON.stringify(shown));
  assert.deepEqual(shown.refund.issue, {
    debitRoleId: OTHER,
    creditRoleId: PAYABLE,
  });
  const done = applied(base, shown.change);
  assert.ok(done.status === 'applied');
  const saved = pinCompiledPostings(
    recorded(shown.change),
    normalizeApplicationPackage(done.authored),
  );
  assert.ok(matchesCustomerCreditRefund(base, saved));
  assert.equal(savedCustomerCreditRefund(base, saved)?.standsOn, OTHER);
  const tampered = JSON.parse(
    JSON.stringify(saved).replaceAll(OTHER, PREPAID),
  ) as Json;
  assert.ok(!matchesCustomerCreditRefund(base, { ...tampered, extra: 1 }));
  for (const bad of [
    { ...intent, standsOn: 'northstar.ledger:role.expense' },
    { ...intent, standsOn: undefined },
    { ...intent, heldFor: party },
  ])
    assert.equal(preview(bad).status, 'invalid');
  // Its own name opens it, in a set and alone.
  assert.equal(partWaits(saved, new Set()), true);
  assert.equal(partWaits(saved, new Set(['approvalLines'])), true);
  assert.equal(partWaits(saved, new Set(['supplierMoney'])), false);
});

test('a payment that never posted cannot stand as paid ahead or come back', () => {
  const unposted = JSON.parse(JSON.stringify(base)) as Json;
  unposted.openItemPostings = (unposted.openItemPostings as Json[]).filter(
    (rule) => rule.openItemEntityId !== PAYMENT_TYPE,
  );
  const made = draftCustomerCreditRefund(unposted, 'Early money', {
    credit: PAYMENT_TYPE,
    applicationLabel: 'Early use',
    prefix: 'EM',
    standsOn: PREPAID,
  });
  assert.equal(made.status, 'creditNotEligible');
});

test('the assistant drafts the same change from the same list, only where it is open', async () => {
  const definition = normalizeApplicationPackage(base) as unknown as Json;
  const draft = async (selection: Json, supplierOpen: boolean) => {
    const answers = [
      {
        name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
        input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
      },
      {
        name: DRAFT_CUSTOMIZATION_TOOL,
        input: {
          kind: 'changeSet',
          selection: { kind: 'supplierMoney', ...selection },
        },
      },
    ];
    const seen: string[] = [];
    const model: DraftingModel = {
      modelId: 'supplier-money',
      next(request) {
        seen.push(request.system + request.tools[0]!.description);
        return Promise.resolve({
          text: '',
          toolCalls: [{ id: `c${seen.length}`, ...answers[seen.length - 1]! }],
        });
      },
    };
    const result = await draftPatchFromRequest(
      model,
      'We paid the supplier before the bill, on prepaid expense',
      customizationTargets(definition as never),
      {
        definition,
        maximumRepairs: 0,
        refundReadable: readable,
        supplierMoney: supplierOpen,
      },
    );
    return { result, seen };
  };
  const { result, seen } = await draft({ ...intent, standsOn: PREPAID }, true);
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result),
  );
  assert.deepEqual(result.patch, recorded(aheadOn(base)));
  assert.match(
    seen[1]!,
    /which account is right is the accountant’s decision/u,
  );
  const closed = await draft({ ...intent, standsOn: PREPAID }, false);
  assert.ok('status' in closed.result && closed.result.status === 'invalid');
  assert.doesNotMatch(closed.seen[1]!, /selection supplierMoney/u);
});

test('paid in advance is what stands on its account that day, beside what is owed', () => {
  const item = (
    entityId: string,
    side: 'debit' | 'credit',
    total: bigint,
    more: Json = {},
  ) => ({
    key: `${entityId}/${total}`,
    entityId,
    recordId: String(total),
    partyId: 'a',
    partyTitle: 'Supplier A',
    label: 'x',
    number: 'x',
    side,
    currency: 'CAD',
    dueDate: null,
    total,
    from: '2026-01-10',
    withdrawn: null,
    ...more,
  });
  const history = {
    scale: 2,
    items: [
      item('bill', 'debit', 80000n),
      item('payment', 'credit', 50000n),
      item('ahead', 'debit', 50000n, { withdrawn: '2026-01-20' }),
    ],
    applications: [
      {
        ends: ['payment/50000', 'ahead/50000'] as const,
        amount: 50000n,
        from: '2026-01-10',
        withdrawn: '2026-01-20',
      },
    ],
  };
  const at = (day: string) => paidAheadAt(history as never, day, ['ahead']);
  assert.deepEqual(at('2026-01-19'), [
    {
      currency: 'CAD',
      rows: [
        {
          partyId: 'a',
          partyTitle: 'Supplier A',
          amount: '500.00',
          owed: '800.00',
        },
      ],
      amount: '500.00',
    },
  ]);
  assert.deepEqual(at('2026-01-20'), []);
  assert.deepEqual(paidAheadAt(history as never, '2026-01-19', []), []);
  assert.equal(supplierMoney().length, 3);
});

test('a bill that waits for a yes and money paid before the bill stand in one design', () => {
  const both = booksAuthored([
    supplierTypes(),
    ...agreements(),
    plainApproval(),
    ...roles(),
    limits(),
    ...supplierMoney().slice(1),
  ]);
  // The catalogue is compared whole here: with every part of the books placed.
  delete (both as Record<string, unknown>).placedThings;
  const compiled = compileOpenItems(both, customPermissionBindings(both));
  assert.ok(compiled.status === 'compiled', JSON.stringify(compiled));
  const operations = projectionPayload<{
    operations: { effect: Record<string, unknown> }[];
  }>(compiled, PROJECTION_FAMILY_IDS.operationCatalog);
  const queries = projectionPayload(
    compiled,
    PROJECTION_FAMILY_IDS.queryCatalog,
  );
  const problem = () =>
    documentPostingReleaseProblem(
      normalizeApplicationPackage(both),
      operations,
      queries,
    )?.reason;
  assert.equal(problem(), undefined);
  // A yes that was taken out of the published act, or changed, is refused.
  const issue = operations.operations.find(
    ({ effect }) => effect.approvedMove !== undefined,
  )!;
  const { approval, ...without } = issue.effect;
  issue.effect = without;
  assert.equal(problem(), 'catalog');
  issue.effect = {
    ...without,
    approval: { ...(approval as object), deciderResourceId: PAYMENT_TYPE },
  };
  assert.equal(problem(), 'catalog');
});
