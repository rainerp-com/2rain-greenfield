import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  bindOpenItems,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  checkCustomerCreditRefund,
  customerCreditRefundPatches,
  customerCreditRefundPreview,
  customerCreditRefundTargets,
  draftCustomerCreditRefund,
  matchesCustomerCreditRefund,
  savedCustomerCreditRefund,
} from '../../packages/customization/src/customer-credit-refund.js';
import {
  applyCustomizationPatches,
  draftCustomerReceipt,
  draftLinkedDocument,
  draftSupplierSettlement,
  matchesLinkedDocument,
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
  staffLineReferenceTargets,
  staffReceiptTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { applicationDocument } from '../../packages/customization/src/linked-document-draft.js';
import { CUSTOMIZATION_MEMBER_SCHEMAS } from '../../packages/customization/src/patch.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import {
  savedStaffChanges,
  staffRefundDisplay,
  staffRefundPreview,
} from '../../packages/postgres-provider/src/staff-field-preview.js';

type Json = Record<string, unknown>;
const authored = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Json;
const CASH = 'northstar.ledger:role.cash';
const invoice = 'northstar.app:entity.custom_customer_bill';
const receipt = 'northstar.app:entity.custom_customer_receipt';
const party = 'northstar.app:entity.party';
const refund = 'northstar.app:entity.custom_customer_refund';
const choice = {
  credit: receipt,
  applicationLabel: 'Refund allocation',
  prefix: 'RF',
};

function patch(input: unknown): CustomizationPatch {
  const parsed = parseCustomizationPatch(input);
  if (parsed.status !== 'parsed')
    throw new Error(`test patch did not parse: ${JSON.stringify(parsed)}`);
  return preparePatchForRecording(parsed.patch);
}
function apply(base: Json, input: unknown): Json {
  const result = applyCustomizationPatches(
    base,
    [patch(input)],
    undefined,
    true,
  );
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 800));
  return result.authored as Json;
}

// A posted invoice type and a posted customer receipt applied to it: the
// receipt is the customer credit a refund draws on.
function receiptBase(): Json {
  const withInvoice = apply(
    authored,
    draftLinkedDocument(
      authored,
      'northstar.app:entity.location',
      'Dispatch orders',
      'exactDecimal',
      {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        stock: 'demandAndTake',
        reference: { label: 'Goods', target: 'northstar.app:entity.item' },
        headerReference: { label: 'Buyer', target: party },
        columns: [{ label: 'Gross', format: 'money' }],
        invoice: { label: 'Customer bill', prefix: 'CB', amountLabel: 'Gross' },
      },
    ),
  );
  return apply(
    withInvoice,
    draftCustomerReceipt(withInvoice, 'Customer receipt', {
      target: invoice,
      prefix: 'RC',
      applicationLabel: 'Payment allocation',
    }),
  );
}
const base = receiptBase();

// What the engine's binder accepts (the posting rule Customize cannot yet
// author): the refund's own counter role, set on the compiled definition.
function withRefundPosting(definition: Json, roles: readonly string[]): Json {
  const next = structuredClone(definition) as Json & {
    openItemPostings: Json[];
  };
  next.openItemPostings = [
    ...next.openItemPostings,
    {
      id: 'northstar.app:posting.custom_refund_probe',
      version: 1,
      openItemEntityId: refund,
      counterRole: { defaultRoleId: roles[0], allowedRoleIds: [...roles] },
    },
  ];
  return next;
}
function unpostedRefund(targetIssue = true): Json {
  const drafted = customerCreditRefundPatches(base, 'Customer refund', {
    ...choice,
    targetIssue,
  });
  assert.ok(drafted);
  return apply(base, {
    kind: 'changeSet',
    patches: drafted.patches.filter(
      (p) => (p as Json).kind !== 'declareOpenItemPosting',
    ),
  });
}

test('customer credit refund offers only posted receivable credits with a readable customer', () => {
  const readable = staffLineReferenceTargets(base);
  assert.deepEqual(
    customerCreditRefundTargets(base, readable).map((c) => [
      c.credit,
      c.customer,
    ]),
    [[receipt, party]],
    'refund offered a debit-side invoice as a customer credit',
  );
  for (const hidden of [receipt, party])
    assert.deepEqual(
      customerCreditRefundTargets(
        base,
        readable.filter((r) => r.target !== hidden),
      ),
      [],
      'refund offered a credit whose record or customer is unreadable',
    );
  const unposted = structuredClone(base) as Json & { openItemPostings: Json[] };
  unposted.openItemPostings = unposted.openItemPostings.filter(
    (rule) => rule.openItemEntityId !== receipt,
  );
  assert.deepEqual(
    customerCreditRefundTargets(unposted, readable),
    [],
    'refund offered a credit that never posted',
  );
  assert.equal(
    draftCustomerCreditRefund(base, 'Customer refund', {
      ...choice,
      credit: invoice,
    }).status,
    'creditNotEligible',
  );
  // A posted supplier payment is a payable credit of the same party type:
  // never a customer credit.
  const supplier = apply(
    base,
    draftSupplierSettlement(base, 'Supplier bill', {
      target: party,
      prefix: 'SB',
      paymentLabel: 'Supplier payment',
      paymentPrefix: 'SP',
      applicationLabel: 'Supplier allocation',
    }),
  );
  assert.deepEqual(
    customerCreditRefundTargets(
      supplier,
      staffLineReferenceTargets(supplier),
    ).map((c) => c.credit),
    [receipt],
    'refund offered a payable credit as a customer credit',
  );
  assert.equal(
    draftCustomerCreditRefund(supplier, 'Customer refund', {
      ...choice,
      credit: 'northstar.app:entity.custom_supplier_payment',
    }).status,
    'creditNotEligible',
  );
});

test('customer credit refund draft posts Dr receivable / Cr cash and applies the credit to it', () => {
  const drafted = draftCustomerCreditRefund(base, 'Customer refund', choice);
  assert.ok(
    drafted.status === 'drafted',
    'refund draft did not apply: ' + JSON.stringify(drafted),
  );
  assert.equal(
    (drafted.change.patches.at(-1) as Json).kind,
    'declareOpenItemPosting',
  );
  const next = apply(base, drafted.change);
  assert.deepEqual(checkCustomerCreditRefund(next, refund), {
    status: 'ready',
    refund,
    credits: [receipt],
    customer: party,
    targetIssue: true,
    targetIssueCredit: receipt,
  });
  const result = bindOpenItems(normalizeApplicationPackage(next));
  assert.ok(result.status === 'bound');
  const ops = [...result.binding.operations.values()];
  // The refund's issue is the combined operation: its posted issue binding
  // sits inside it (OPEN-ITEM-TARGET-AUTHOR-1).
  const combined = ops.find(
    (op) =>
      op.bindingVersion === 'openItem.issueApply/v2' &&
      op.issue.item.entityId === refund,
  );
  assert.ok(combined?.bindingVersion === 'openItem.issueApply/v2');
  const issue = combined.issue;
  assert.ok(issue.bindingVersion === 'openItem.issue/v2');
  // The poster books the control on the item's side and every counter on
  // the other (open_item_post_plan): a receivable debit is Dr receivable,
  // so its only counter, cash, is credited. Cash leaves; the customer's
  // receivable is restored.
  assert.deepEqual(
    [
      issue.item.direction,
      issue.item.side,
      issue.item.lines,
      issue.item.posting?.counterRole.allowedRoleIds,
    ],
    ['receivable', 'debit', undefined, [CASH]],
  );
  const move = ops.find(
    (op) =>
      op.bindingVersion === 'openItem.apply/v1' &&
      op.target.entityId === refund,
  );
  assert.ok(move?.bindingVersion === 'openItem.apply/v1');
  assert.deepEqual(
    [
      move.source.entityId,
      move.source.side,
      move.source.direction,
      move.target.entityId,
    ],
    [receipt, 'credit', 'receivable', refund],
  );
  // The credit keeps its own posting and void, untouched.
  for (const key of ['openItems', 'openItemPostings'] as const)
    assert.deepEqual(
      (next[key] as Json[]).find(
        (i) => i.entityId === receipt || i.openItemEntityId === receipt,
      ),
      (base[key] as Json[]).find(
        (i) => i.entityId === receipt || i.openItemEntityId === receipt,
      ),
    );
  for (const invalid of [
    { ...choice, prefix: 'rf' },
    { ...choice, applicationLabel: '' },
    { ...choice, applicationLabel: 'Customer refund' },
    { ...choice, applicationLabel: 'Payment allocation' },
  ])
    assert.equal(
      draftCustomerCreditRefund(base, 'Customer refund', invalid).status,
      'invalidChoice',
      'refund draft accepted an unusable label or prefix',
    );
  assert.equal(
    draftCustomerCreditRefund(base, 'Customer receipt', choice).status,
    'invalidChoice',
    'refund draft reused an existing record type',
  );
});

test('customer credit refund patches build a cash refund of the same customer and leave the credit untouched', () => {
  const drafted = customerCreditRefundPatches(base, 'Customer refund', choice);
  assert.ok(drafted);
  const posting = drafted.patches.find(
    (p) => (p as Json).kind === 'declareOpenItemPosting',
  ) as Json;
  assert.deepEqual(
    [posting.entity, posting.defaultRoleId, posting.allowedRoleIds],
    [refund, CASH, [CASH]],
  );
  const declared = drafted.patches.find(
    (p) => (p as Json).kind === 'declareOpenItem',
  ) as Json;
  assert.deepEqual(
    [declared.direction, declared.side, declared.lines],
    ['receivable', 'debit', undefined],
  );
  // Nothing in the change voids, reverses or edits the credit.
  for (const p of drafted.patches)
    assert.notEqual((p as Json).entity, receipt, 'refund changed the credit');

  const next = unpostedRefund();
  const voidOf = (definition: Json) =>
    (definition.openItems as Json[]).find((i) => i.entityId === receipt)?.void;
  assert.deepEqual(voidOf(next), voidOf(base));
  // With target issue the binder itself refuses a refund that cannot post;
  // the earlier form reaches the refund check's own refusal.
  assert.deepEqual(
    checkCustomerCreditRefund(next, refund),
    {
      status: 'refused',
      reason: 'The definition does not bind its open items.',
    },
    'refund check accepted a target-issued refund that posts nothing',
  );
  assert.deepEqual(
    checkCustomerCreditRefund(unpostedRefund(false), refund),
    {
      status: 'refused',
      reason: 'A refund must post: its issue pays cash out.',
    },
    'refund check accepted a refund that posts nothing',
  );

  const ready = withRefundPosting(next, [CASH]);
  assert.deepEqual(checkCustomerCreditRefund(ready, refund), {
    status: 'ready',
    refund,
    credits: [receipt],
    customer: party,
    targetIssue: true,
    targetIssueCredit: receipt,
  });
  const result = bindOpenItems(normalizeApplicationPackage(ready));
  assert.ok(result.status === 'bound');
  const ops = [...result.binding.operations.values()];
  const move = ops.find(
    (op) =>
      op.bindingVersion === 'openItem.apply/v1' &&
      op.target.entityId === refund,
  );
  assert.ok(move?.bindingVersion === 'openItem.apply/v1');
  assert.deepEqual(
    [move.source.entityId, move.source.side, move.source.direction],
    [receipt, 'credit', 'receivable'],
  );
  assert.deepEqual(
    [move.target.side, move.target.direction, move.target.lines],
    ['debit', 'receivable', undefined],
  );
  assert.notEqual(move.target.currencyFieldId, move.source.currencyFieldId);
  assert.deepEqual(move.target.posting?.counterRole.allowedRoleIds, [CASH]);
  const relation = (id: string) =>
    (ready.relations as Json[]).find((r) => r.relationId === id)
      ?.targetEntity as Json | undefined;
  assert.equal(relation(move.source.counterpartyRelationId)?.targetId, party);
  assert.equal(relation(move.target.counterpartyRelationId)?.targetId, party);
});

test('customer credit refund check refuses every counter but cash', () => {
  const next = unpostedRefund();
  assert.equal(
    checkCustomerCreditRefund(
      withRefundPosting(next, ['northstar.ledger:role.revenue']),
      refund,
    ).status,
    'refused',
    'refund check accepted a revenue counter',
  );
  assert.equal(
    checkCustomerCreditRefund(
      withRefundPosting(next, [CASH, 'northstar.ledger:role.revenue']),
      refund,
    ).status,
    'refused',
    'refund check accepted a second counter',
  );
  const unpostedCredit = withRefundPosting(next, [CASH]) as Json & {
    openItemPostings: Json[];
  };
  unpostedCredit.openItemPostings = unpostedCredit.openItemPostings.filter(
    (rule) => rule.openItemEntityId !== receipt,
  );
  assert.equal(
    checkCustomerCreditRefund(unpostedCredit, refund).status,
    'refused',
    'refund check accepted a credit that never posted',
  );
  // Target issue makes the binder refuse that credit first. A refund saved
  // before target issue still binds, so only this check refuses it.
  const legacyCredit = withRefundPosting(unpostedRefund(false), [
    CASH,
  ]) as Json & {
    openItemPostings: Json[];
  };
  legacyCredit.openItemPostings = legacyCredit.openItemPostings.filter(
    (rule) => rule.openItemEntityId !== receipt,
  );
  assert.deepEqual(
    checkCustomerCreditRefund(legacyCredit, refund),
    {
      status: 'refused',
      reason: 'The credit never posted, so there is nothing to refund.',
    },
    'refund check accepted a credit that never posted',
  );
  assert.equal(
    checkCustomerCreditRefund(withRefundPosting(next, [CASH]), invoice).status,
    'refused',
    'refund check accepted an invoice as a refund',
  );
  assert.deepEqual(
    checkCustomerCreditRefund(withRefundPosting(next, [CASH]), receipt),
    {
      status: 'refused',
      reason: 'A refund is a receivable debit: it pays the customer.',
    },
    'refund check accepted a customer credit as a refund',
  );
});

// The refund patches with the posting moved or the structure changed.
function refundPatches(definition: Json = base): Json[] {
  const drafted = customerCreditRefundPatches(
    definition,
    'Customer refund',
    choice,
  );
  assert.ok(drafted);
  return drafted.patches as Json[];
}
function refusal(definition: Json, patches: readonly Json[]) {
  const result = applyCustomizationPatches(
    definition,
    [patch({ kind: 'changeSet', patches })],
    undefined,
    true,
  );
  return result.status === 'applied'
    ? 'applied'
    : (result as { code?: string }).code;
}
const isPosting = (p: Json) => p.kind === 'declareOpenItemPosting';

test('customer credit refund cash counter needs the application to a posted credit of the same customer', () => {
  const patches = refundPatches();
  const posting = patches.find(isPosting)!;
  const document = patches.slice(0, 4);
  assert.equal(
    refusal(base, [...document, posting]),
    'CUSTOMIZE_POSTING_CONFLICT',
    'cash counter admitted without an application to a credit',
  );
  assert.equal(
    refusal(base, [
      ...document,
      posting,
      ...patches.slice(4).filter((p) => !isPosting(p)),
    ]),
    'CUSTOMIZE_POSTING_CONFLICT',
    'cash counter admitted before its application was declared',
  );
  assert.equal(
    refusal(
      base,
      patches.map((p) =>
        isPosting(p)
          ? { ...p, allowedRoleIds: [CASH, 'northstar.ledger:role.revenue'] }
          : p,
      ),
    ),
    'CUSTOMIZE_POSTING_CONFLICT',
    'cash counter admitted beside an income role',
  );
  const unposted = structuredClone(base) as Json & { openItemPostings: Json[] };
  unposted.openItemPostings = unposted.openItemPostings.filter(
    (rule) => rule.openItemEntityId !== receipt,
  );
  assert.equal(
    refusal(unposted, patches),
    'CUSTOMIZE_POSTING_CONFLICT',
    'cash counter admitted against a credit that never posted',
  );
  assert.equal(
    refusal(
      base,
      patches.map((p) =>
        p.kind === 'addLink' && p.entity === refund
          ? { ...p, target: 'northstar.app:entity.item' }
          : p,
      ),
    ),
    'CUSTOMIZE_POSTING_CONFLICT',
    'cash counter admitted for a refund naming another customer type',
  );
  // An ordinary line-less receivable charge keeps its income roles.
  assert.equal(
    refusal(
      base,
      patches.map((p) =>
        isPosting(p)
          ? {
              ...p,
              defaultRoleId: 'northstar.ledger:role.revenue',
              allowedRoleIds: ['northstar.ledger:role.revenue'],
            }
          : p,
      ),
    ),
    'applied',
  );
});

test('customer credit refund cash counter stays closed to a payable debit', () => {
  const supplier = apply(
    base,
    draftSupplierSettlement(base, 'Supplier bill', {
      target: party,
      prefix: 'SB',
      paymentLabel: 'Supplier payment',
      paymentPrefix: 'SP',
      applicationLabel: 'Supplier allocation',
    }),
  );
  const payment = 'northstar.app:entity.custom_supplier_payment';
  const patches = refundPatches(supplier).map((p) =>
    p.kind === 'declareOpenItem'
      ? { ...p, direction: 'payable' }
      : p.kind === 'addLink' && p.target === receipt
        ? { ...p, target: payment }
        : p,
  );
  assert.equal(
    refusal(
      supplier,
      patches.filter((p) => !isPosting(p)),
    ),
    'applied',
  );
  assert.equal(
    refusal(supplier, patches),
    'CUSTOMIZE_POSTING_CONFLICT',
    'cash counter admitted on a payable debit',
  );
});

test('customer credit refund refuses a later application from an unposted credit, in one change, a later change and replay', () => {
  const drafted = draftCustomerCreditRefund(base, 'Customer refund', choice);
  assert.ok(drafted.status === 'drafted');
  // A second receivable credit of the same customer type and scale; posted
  // or not, it settles the invoice as before.
  const second = (posted: boolean) =>
    (
      draftCustomerReceipt(base, 'Customer credit note', {
        target: invoice,
        prefix: 'CN',
        applicationLabel: 'Credit allocation',
      })!.patches as Json[]
    ).filter((p) => posted || p.kind !== 'declareOpenItemPosting');
  const note = 'northstar.app:entity.custom_customer_credit_note';
  const extra = applicationDocument(
    'northstar.app:entity.custom_second_refund_allocation',
    'Second refund allocation',
    note,
    refund,
    'Credit',
    'Refund',
  ) as Json[];
  const unposted = { kind: 'changeSet', patches: second(false) };
  // An unposted credit still settles the invoice as before.
  const noteBase = apply(base, unposted);
  assert.equal(
    refusal(noteBase, [...(drafted.change.patches as Json[]), ...extra]),
    'CUSTOMIZE_OPEN_ITEM_CONFLICT',
    'refund accepted an unposted credit in the same change',
  );
  const refunded = apply(base, drafted.change);
  const withNote = apply(refunded, unposted);
  assert.equal(
    refusal(withNote, extra),
    'CUSTOMIZE_OPEN_ITEM_CONFLICT',
    'refund accepted an unposted credit in a later change',
  );
  const chain = [
    patch(drafted.change),
    patch(unposted),
    patch({ kind: 'changeSet', patches: extra }),
  ];
  assert.notEqual(
    replayCustomizationPatches(base, chain).status,
    'applied',
    'replay accepted an unposted credit into a refund',
  );
  assert.equal(
    replayCustomizationPatches(base, chain.slice(0, 2)).status,
    'applied',
  );
  // A posted second credit still refunds through its own application.
  const valid = apply(
    apply(refunded, { kind: 'changeSet', patches: second(true) }),
    { kind: 'changeSet', patches: extra },
  );
  assert.deepEqual(checkCustomerCreditRefund(valid, refund), {
    status: 'ready',
    refund,
    credits: [note, receipt].sort(),
    customer: party,
    // A later application moves another credit in; the refund's own issue
    // still applies only the credit it was drafted for.
    targetIssue: true,
    targetIssueCredit: receipt,
  });
});

test('customer credit refund is never offered as an invoice for a new receipt', () => {
  const drafted = draftCustomerCreditRefund(base, 'Customer refund', choice);
  assert.ok(drafted.status === 'drafted');
  const refunded = apply(base, drafted.change);
  assert.deepEqual(
    staffReceiptTargets(refunded, staffLineReferenceTargets(refunded)).map(
      (t) => t.target,
    ),
    [invoice],
    'a refund was offered as an invoice to settle',
  );
  // A refund saved before target issue keeps the bare issue an invoice has;
  // only its cash counter tells the two apart.
  const legacy = draftCustomerCreditRefund(base, 'Customer refund', {
    ...choice,
    targetIssue: false,
  });
  assert.ok(legacy.status === 'drafted');
  const legacyRefunded = apply(base, legacy.change);
  assert.deepEqual(
    staffReceiptTargets(
      legacyRefunded,
      staffLineReferenceTargets(legacyRefunded),
    ).map((t) => t.target),
    [invoice],
    'a refund was offered as an invoice to settle',
  );
  assert.equal(
    draftCustomerReceipt(refunded, 'Refund receipt', {
      target: refund,
      prefix: 'RR',
      applicationLabel: 'Refund receipt allocation',
    }),
    null,
    'a receipt was drafted against a refund',
  );
  // An ordinary posted invoice still takes a second receipt.
  const receipt2 = draftCustomerReceipt(refunded, 'Second receipt', {
    target: invoice,
    prefix: 'SR',
    applicationLabel: 'Second receipt allocation',
  });
  assert.ok(receipt2, 'the invoice lost its receipt');
  apply(refunded, receipt2);
});

// BUILDER-REFUND-REPLAY-1: what save records, and what staff review accepts.
function savedRefund(
  definition: Json = base,
  chosen: Parameters<typeof draftCustomerCreditRefund>[2] = choice,
  label = 'Customer refund',
) {
  const drafted = draftCustomerCreditRefund(definition, label, chosen);
  assert.ok(drafted.status === 'drafted');
  const recorded = preparePatchForRecording(
    (parseCustomizationPatch(drafted.change) as { patch: CustomizationPatch })
      .patch,
  );
  const saved = pinCompiledPostings(
    recorded,
    normalizeApplicationPackage(apply(definition, drafted.change)),
  );
  assert.ok(saved?.kind === 'changeSet');
  return { recorded, saved };
}
type Members = Json[];
const edit = (
  saved: { patches: unknown[] },
  change: (m: Members) => Members,
) => ({ ...saved, patches: change(structuredClone(saved.patches) as Members) });
const at = (members: Members, index: number, value: Json) =>
  members.map((m, i) => (i === index ? { ...m, ...value } : m));

test('staff review replays a saved refund only from the active parent, posting pins included', () => {
  const { recorded, saved } = savedRefund();
  assert.ok(
    matchesCustomerCreditRefund(base, saved),
    'staff review refused a saved refund',
  );
  assert.equal(
    matchesCustomerCreditRefund(base, recorded),
    false,
    'staff review accepted a refund without its posting pin',
  );
  const posting = saved.patches.length - 1;
  const credit = 5;
  for (const [what, tampered] of [
    [
      'a revenue counter',
      edit(saved, (m) =>
        at(m, posting, {
          defaultRoleId: 'northstar.ledger:role.revenue',
          allowedRoleIds: ['northstar.ledger:role.revenue'],
        }),
      ),
    ],
    [
      'a second counter',
      edit(saved, (m) =>
        at(m, posting, {
          allowedRoleIds: [CASH, 'northstar.ledger:role.revenue'],
        }),
      ),
    ],
    [
      'an edited posting pin',
      edit(saved, (m) =>
        at(m, posting, {
          shape: { ...(m[posting]!.shape as Json), side: 'credit' },
        }),
      ),
    ],
    [
      'a payable direction',
      edit(saved, (m) => at(m, 3, { direction: 'payable' })),
    ],
    ['a credit side', edit(saved, (m) => at(m, 3, { side: 'credit' }))],
    [
      'another customer type',
      edit(saved, (m) => at(m, 2, { target: 'northstar.app:entity.item' })),
    ],
    [
      'the invoice as the credit',
      edit(saved, (m) => at(m, credit, { target: invoice })),
    ],
    [
      'the credit linked twice',
      edit(saved, (m) => at(m, 6, { target: receipt })),
    ],
    [
      'an edited field',
      edit(saved, (m) =>
        at(m, 0, { fields: [...(m[0]!.fields as Json[]).slice(0, -1)] }),
      ),
    ],
    ['an optional customer', edit(saved, (m) => at(m, 2, { required: false }))],
    [
      'a hidden extra edit',
      edit(saved, (m) => [
        ...m,
        {
          kind: 'addField',
          entity: receipt,
          field: { type: 'text', label: 'Note' },
        },
      ]),
    ],
    [
      'a reordered change',
      edit(saved, (m) => [
        m[0]!,
        m[1]!,
        m[2]!,
        m[3]!,
        m[8]!,
        m[4]!,
        m[5]!,
        m[6]!,
        m[7]!,
      ]),
    ],
    ['a single patch', saved.patches[0]],
  ] as const)
    assert.equal(
      matchesCustomerCreditRefund(base, tampered),
      false,
      'staff review accepted ' + what,
    );
  // A stale or invalid parent rebuilds nothing.
  const refunded = apply(base, saved);
  const unposted = structuredClone(base) as Json & { openItemPostings: Json[] };
  unposted.openItemPostings = unposted.openItemPostings.filter(
    (rule) => rule.openItemEntityId !== receipt,
  );
  for (const [what, parent] of [
    ['a parent that already holds the refund', refunded],
    ['a parent whose credit never posted', unposted],
    ['an empty parent', {}],
  ] as const)
    assert.equal(
      matchesCustomerCreditRefund(parent, saved),
      false,
      'staff review accepted ' + what,
    );
});

test('staff review keeps other saved proposals apart from refunds', () => {
  const { saved } = savedRefund();
  assert.equal(
    matchesLinkedDocument(base, saved),
    false,
    'the linked-document matcher accepted a refund',
  );
  const receiptDraft = draftCustomerReceipt(base, 'Second receipt', {
    target: invoice,
    prefix: 'SR',
    applicationLabel: 'Second receipt allocation',
  });
  const change = preparePatchForRecording(
    (parseCustomizationPatch(receiptDraft) as { patch: CustomizationPatch })
      .patch,
  );
  const receiptSaved = pinCompiledPostings(
    change,
    normalizeApplicationPackage(apply(base, receiptDraft)),
  );
  assert.ok(
    matchesLinkedDocument(base, receiptSaved),
    'a receipt lost its review',
  );
  assert.equal(
    matchesCustomerCreditRefund(base, receiptSaved),
    false,
    'the refund matcher accepted a receipt',
  );
});

// BUILDER-REFUND-STAFF-1: the signed-in preview, under the actor's live reads.
function gateway(hidden: ReadonlySet<string> = new Set()) {
  return {
    async previewEligibility(_view: unknown, queryId: string) {
      return hidden.has(queryId)
        ? ('ineligible' as const)
        : ('eligible' as const);
    },
  };
}
const issued = {} as Parameters<typeof staffRefundPreview>[1];
const released = (definition: Json = base) =>
  normalizeApplicationPackage(definition);
const queriesOf = (entityId: string) =>
  staffLineReferenceTargets(base).find((t) => t.target === entityId)!.queries;
const request = {
  label: 'Customer refund',
  credit: receipt,
  applicationLabel: 'Refund allocation',
  prefix: 'RF',
};

test('staff refund preview offers a readable posted credit and shows cash leaving against it', async () => {
  const ready = await staffRefundPreview(gateway(), issued, released());
  assert.ok(ready.status === 'ready');
  assert.deepEqual(
    ready.choices.map((c) => [c.credit, c.customer]),
    [[receipt, party]],
  );
  const preview = await staffRefundPreview(
    gateway(),
    issued,
    released(),
    request,
  );
  assert.ok(
    preview.status === 'preview',
    'staff refund preview refused a readable credit: ' +
      JSON.stringify(preview),
  );
  assert.deepEqual(
    [
      preview.refund.entityId,
      preview.refund.credit,
      preview.refund.customer,
      preview.refund.issue,
    ],
    [
      refund,
      receipt,
      party,
      {
        debitRoleId: 'northstar.ledger:role.receivable',
        creditRoleId: CASH,
      },
    ],
  );
  // The previewed change is the one save records and review replays.
  const next = apply(base, preview.change);
  assert.deepEqual(checkCustomerCreditRefund(next, refund).status, 'ready');
  const saved = pinCompiledPostings(
    patch(preview.change),
    normalizeApplicationPackage(next),
  );
  assert.ok(matchesCustomerCreditRefund(base, saved));
});

test('staff refund preview refuses hidden, altered and stale choices', async () => {
  for (const [what, hidden] of [
    ['an unreadable credit', queriesOf(receipt)],
    ['an unreadable customer', queriesOf(party)],
    ['a credit with one unreadable query', queriesOf(receipt).slice(-1)],
  ] as const) {
    const result = await staffRefundPreview(
      gateway(new Set(hidden)),
      issued,
      released(),
      request,
    );
    assert.equal(
      result.status,
      'invalid',
      'staff refund preview accepted ' + what,
    );
    assert.deepEqual(result.choices, [], 'staff refund preview listed ' + what);
  }
  for (const [what, altered] of [
    ['an extra term', { ...request, customer: 'northstar.app:entity.item' }],
    ['a missing term', { label: request.label, credit: receipt, prefix: 'RF' }],
    ['a non-text prefix', { ...request, prefix: 7 }],
    ['the invoice as the credit', { ...request, credit: invoice }],
    [
      'an unknown credit',
      { ...request, credit: 'northstar.app:entity.custom_nothing' },
    ],
    ['a taken name', { ...request, label: 'Customer receipt' }],
    ['an invalid prefix', { ...request, prefix: 'rf' }],
    ['a list', [request]],
    ['nothing', null],
  ] as const)
    assert.equal(
      (await staffRefundPreview(gateway(), issued, released(), altered)).status,
      'invalid',
      'staff refund preview accepted ' + what,
    );
  const unposted = structuredClone(base) as Json & { openItemPostings: Json[] };
  unposted.openItemPostings = unposted.openItemPostings.filter(
    (rule) => rule.openItemEntityId !== receipt,
  );
  const refunded = apply(base, savedRefund().saved);
  for (const [what, definition] of [
    ['a credit that no longer posts', unposted],
    ['a refund already released', refunded],
  ] as const)
    assert.equal(
      (
        await staffRefundPreview(
          gateway(),
          issued,
          released(definition),
          request,
        )
      ).status,
      'invalid',
      'staff refund preview accepted ' + what,
    );
});

// BUILDER-REFUND-ACTIVE-1: staff see display fields, never the change.
test('staff refund display shows the cash refund of the chosen credit without the change', async () => {
  const preview = await staffRefundPreview(
    gateway(),
    issued,
    released(),
    request,
  );
  const shown = staffRefundDisplay(preview, 'Location');
  assert.equal(
    'change' in shown,
    false,
    'staff refund display exposed the change',
  );
  assert.deepEqual(shown, {
    status: 'preview',
    entityLabel: 'Location',
    choices: [
      {
        credit: receipt,
        label: 'Customer receipt',
        customerLabel: preview.choices[0]!.customerLabel,
      },
    ],
    refund: {
      label: 'Customer refund',
      applicationLabel: 'Refund allocation',
      prefix: 'RF',
      credit: receipt,
      creditLabel: 'Customer receipt',
      customerLabel: preview.choices[0]!.customerLabel,
      debitRoleId: 'northstar.ledger:role.receivable',
      creditRoleId: CASH,
    },
  });
  const refused = staffRefundDisplay(
    await staffRefundPreview(gateway(), issued, released(), {
      ...request,
      credit: invoice,
    }),
    'Location',
  );
  assert.deepEqual(Object.keys(refused).sort(), [
    'choices',
    'entityLabel',
    'status',
  ]);
  assert.equal(refused.status, 'invalid');
});

test('the two Builder panels share one saved-design read only for the same snapshot, author and release', async () => {
  type Args = Parameters<typeof savedStaffChanges>;
  const page = (): Args[1] => {
    const memo = new Map<string, Promise<unknown>>();
    return {
      policyVersion: '1',
      openingRead: () => undefined,
      memo<T>(key: string, load: () => Promise<T>) {
        if (!memo.has(key)) memo.set(key, load());
        return memo.get(key) as Promise<T>;
      },
      memoAtEpoch<T>(key: string, load: () => Promise<T>) {
        return this.memo(`epoch:${key}`, load);
      },
    };
  };
  const actor = {
    tenantId: 'tenant',
    environmentId: 'environment',
    principalId: 'author',
  } as unknown as Args[2];
  const row = (text: string) => ({
    payload: Buffer.from(text),
    payload_digest: createHash('sha256').update(text).digest('hex'),
  });
  const calls: string[][] = [];
  const client = {
    async query(_sql: string, scope: string[]) {
      calls.push(scope);
      return {
        rows: [
          { ...row('{"invalid":true}'), payload_digest: 'stale' },
          row('invalid'),
          row(JSON.stringify({ scope })),
        ],
      };
    },
  } as unknown as Args[0];
  const snapshot = page();
  const read = (who = actor, release = 'release', current = snapshot) =>
    savedStaffChanges(client, current, who, release);
  const expected = ['tenant', 'environment', 'release', 'author'];
  for (const result of await Promise.all([read(), read()]))
    assert.deepEqual(
      result,
      [{ scope: expected }],
      'saved changes included a damaged payload',
    );
  assert.deepEqual(calls, [expected], 'the same page read saved designs twice');
  for (const [field, index] of [
    ['principalId', 3],
    ['tenantId', 0],
    ['environmentId', 1],
  ] as const) {
    const scope = expected.with(index, 'different');
    assert.deepEqual(
      await read({ ...actor, [field]: 'different' }),
      [{ scope }],
      'saved designs reused across owners or environments',
    );
  }
  assert.deepEqual(await read(actor, 'next'), [
    { scope: expected.with(2, 'next') },
  ]);
  await read(actor, 'release', page());
  assert.equal(
    calls.length,
    6,
    'saved designs leaked across scopes or snapshots',
  );
});

test('refund preview checks only the picker queries needed for a posted credit and its customer', async () => {
  const checked: string[] = [];
  const queries = {
    async previewEligibility(view: unknown, queryId: string, scope: unknown) {
      assert.equal(view, issued);
      assert.equal(scope, null);
      checked.push(queryId);
      return 'eligible' as const;
    },
  };
  const preview = await staffRefundPreview(queries, issued, released());
  const required = [...queriesOf(receipt), ...queriesOf(party)];
  assert.ok(required.length > 0);
  assert.deepEqual(
    preview.choices.map((c) => c.credit),
    [receipt],
  );
  assert.equal(
    checked.length,
    required.length,
    'refund preview checked unrelated pickers',
  );
  assert.deepEqual(checked.sort(), required.sort());
  checked.length = 0;
  const empty = await staffRefundPreview(queries, issued, released(authored));
  assert.deepEqual(empty.choices, []);
  assert.deepEqual(
    checked,
    [],
    'a company without posted credits needs no picker checks',
  );
});

// OPEN-ITEM-TARGET-AUTHOR-1: a new refund issues only with its credit
// applied (`targetIssue`), persisted in the change; a refund saved before
// the choice existed replays exactly as it was saved.
const issueOf = (definition: Json, entity: string) =>
  (
    (definition.openItems as Json[]).find((i) => i.entityId === entity)
      ?.issue as Json | undefined
  )?.operationId;
const applicationOf = (definition: Json, entity: string) =>
  (definition.openItemApplications as Json[]).find(
    (a) => a.entityId === entity,
  );
function boundOps(definition: Json) {
  const result = bindOpenItems(normalizeApplicationPackage(definition));
  assert.ok(result.status === 'bound', JSON.stringify(result).slice(0, 600));
  return [...result.binding.operations.values()];
}
const allocation = 'northstar.app:entity.custom_refund_allocation';

test('target issue: a new refund persists the choice and its issue applies the credit, never posting alone', () => {
  for (const [label, chosen] of [
    ['Customer refund', choice],
    [
      'Cash payback',
      { credit: receipt, applicationLabel: 'Payback allocation', prefix: 'PB' },
    ],
  ] as const) {
    const drafted = draftCustomerCreditRefund(base, label, chosen);
    assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
    const declared = drafted.change.patches[7] as Json;
    assert.equal(declared.kind, 'declareOpenItemApplication');
    assert.equal(declared.targetIssue, true, 'the choice was not persisted');
    const next = apply(base, drafted.change);
    const application = applicationOf(next, drafted.application)!;
    assert.deepEqual(application.targetIssue, {
      operationId: issueOf(next, drafted.refund),
    });
    const ops = boundOps(next);
    const combined = ops.filter(
      (op) => op.bindingVersion === 'openItem.issueApply/v2',
    );
    assert.equal(combined.length, 1);
    const [op] = combined;
    assert.ok(op?.bindingVersion === 'openItem.issueApply/v2');
    assert.deepEqual(
      [
        op.applyOperationId,
        op.apply.source.entityId,
        op.apply.target.entityId,
        op.issue.item.entityId,
        op.issue.item.posting?.counterRole.allowedRoleIds,
      ],
      [
        application.applyOperationId,
        receipt,
        drafted.refund,
        drafted.refund,
        [CASH],
      ],
    );
    // No bare issue of the refund remains: the payout is only the combined one.
    assert.equal(
      ops.some(
        (o) =>
          (o.bindingVersion === 'openItem.issue/v1' ||
            o.bindingVersion === 'openItem.issue/v2') &&
          o.item.entityId === drafted.refund,
      ),
      false,
      'the refund kept a bare issue',
    );
    // The credit's own issue is untouched.
    assert.ok(
      ops.some(
        (o) =>
          o.bindingVersion === 'openItem.issue/v2' &&
          o.item.entityId === receipt,
      ),
    );
  }
  // The earlier form, drafted only on request, keeps the bare issue.
  const legacy = draftCustomerCreditRefund(base, 'Customer refund', {
    ...choice,
    targetIssue: false,
  });
  assert.ok(legacy.status === 'drafted');
  assert.equal('targetIssue' in (legacy.change.patches[7] as Json), false);
  const legacyNext = apply(base, legacy.change);
  assert.equal('targetIssue' in applicationOf(legacyNext, allocation)!, false);
  const legacyOps = boundOps(legacyNext);
  assert.equal(
    legacyOps.some((o) => o.bindingVersion === 'openItem.issueApply/v2'),
    false,
  );
  assert.deepEqual(checkCustomerCreditRefund(legacyNext, refund), {
    status: 'ready',
    refund,
    credits: [receipt],
    customer: party,
    targetIssue: false,
  });
  for (const bad of ['yes', 1, null])
    assert.equal(
      draftCustomerCreditRefund(base, 'Customer refund', {
        ...choice,
        targetIssue: bad as unknown as boolean,
      }).status,
      'invalidChoice',
      'refund draft accepted a non-boolean target issue choice',
    );
});

test('target issue: the shared application member is opt-in, written only as true, and checked at apply', () => {
  const member = CUSTOMIZATION_MEMBER_SCHEMAS.declareOpenItemApplication!;
  const drafted = refundPatches();
  const declared = drafted[7]!;
  assert.equal(member.safeParse(declared).success, true);
  const { targetIssue: _flag, ...plain } = declared;
  void _flag;
  assert.equal(member.safeParse(plain).success, true);
  for (const bad of [false, 'true', { operationId: issueOf(base, invoice) }])
    assert.equal(
      member.safeParse({ ...plain, targetIssue: bad }).success,
      false,
      'the application member accepted target issue as ' + JSON.stringify(bad),
    );
  // A target without its void cannot be corrected: refused at apply.
  const noVoid = drafted.map((p) =>
    p.kind === 'declareOpenItem' ? { ...p, void: undefined } : p,
  );
  assert.equal(
    refusal(base, noVoid),
    'CUSTOMIZE_OPEN_ITEM_CONFLICT',
    'target issue accepted a target with no void',
  );
  // The plain member still applies there as before.
  assert.equal(
    refusal(
      base,
      noVoid.map((p) => (p.kind === 'declareOpenItemApplication' ? plain : p)),
    ),
    'applied',
  );
  // One application issues each target type.
  const second = applicationDocument(
    'northstar.app:entity.custom_second_refund_allocation',
    'Second refund allocation',
    receipt,
    refund,
    'Credit',
    'Refund',
  ).map((p) =>
    (p as Json).kind === 'declareOpenItemApplication'
      ? { ...(p as Json), targetIssue: true }
      : p,
  ) as Json[];
  const refunded = apply(base, { kind: 'changeSet', patches: drafted });
  assert.equal(
    refusal(refunded, second),
    'CUSTOMIZE_OPEN_ITEM_CONFLICT',
    'a second application issued the same target',
  );
  assert.equal(
    refusal(
      refunded,
      second.map((p) =>
        p.kind === 'declareOpenItemApplication'
          ? { ...p, targetIssue: undefined }
          : p,
      ),
    ),
    'applied',
    'a plain second application of a posted credit was refused',
  );
});

test('target issue: staff review replays legacy refunds as saved and new ones only with their choice', () => {
  const { saved } = savedRefund();
  assert.deepEqual(savedCustomerCreditRefund(base, saved), {
    label: 'Customer refund',
    credit: receipt,
    applicationLabel: 'Refund allocation',
    prefix: choice.prefix,
    targetIssue: true,
  });
  const legacy = savedRefund(base, { ...choice, targetIssue: false }).saved;
  assert.ok(matchesCustomerCreditRefund(base, legacy), 'legacy refund refused');
  assert.deepEqual(savedCustomerCreditRefund(base, legacy), {
    label: 'Customer refund',
    credit: receipt,
    applicationLabel: 'Refund allocation',
    prefix: choice.prefix,
  });
  // Replaying the legacy refund changes nothing about it: its issue stays bare.
  assert.equal(
    boundOps(apply(base, legacy)).some(
      (o) => o.bindingVersion === 'openItem.issueApply/v2',
    ),
    false,
    'a legacy refund gained target issue on replay',
  );
  // The choice is the only difference between the two saved forms.
  assert.deepEqual(
    edit(legacy, (m) => at(m, 7, { targetIssue: true })),
    saved,
  );
  // Renamed variants replay with their own names and keep the choice.
  const renamed = savedRefund(
    base,
    { credit: receipt, applicationLabel: 'Payback allocation', prefix: 'PB' },
    'Cash payback',
  ).saved;
  assert.deepEqual(savedCustomerCreditRefund(base, renamed), {
    label: 'Cash payback',
    credit: receipt,
    applicationLabel: 'Payback allocation',
    prefix: 'PB',
    targetIssue: true,
  });
  for (const [what, tampered] of [
    [
      'target issue written as false',
      edit(saved, (m) => at(m, 7, { targetIssue: false })),
    ],
    [
      'target issue as an operation',
      edit(saved, (m) =>
        at(m, 7, { targetIssue: { operationId: issueOf(base, invoice) } }),
      ),
    ],
    [
      'swapped ends',
      edit(saved, (m) =>
        at(m, 7, { source: m[7]!.target, target: m[7]!.source }),
      ),
    ],
    [
      'another amount field',
      edit(saved, (m) => at(m, 7, { amountField: (m[3] as Json).totalField })),
    ],
    [
      'a renamed application under the old ids',
      edit(renamed, (m) => at(m, 4, { label: 'Refund allocation' })),
    ],
    [
      'a refund without its void',
      edit(saved, (m) => at(m, 3, { void: undefined })),
    ],
  ] as const)
    assert.equal(
      matchesCustomerCreditRefund(base, tampered),
      false,
      'staff review accepted ' + what,
    );
});

test('target issue: the preview both routes share drafts the choice and refuses a bare payout request', () => {
  const readable = staffLineReferenceTargets(base);
  const request = {
    label: 'Customer refund',
    credit: receipt,
    applicationLabel: 'Refund allocation',
    prefix: 'RF',
  };
  const preview = customerCreditRefundPreview(base, readable, request);
  assert.ok(preview.status === 'preview', JSON.stringify(preview));
  assert.equal(preview.refund.targetIssue, true);
  assert.equal((preview.change.patches[7] as Json).targetIssue, true);
  const explicit = customerCreditRefundPreview(base, readable, {
    ...request,
    targetIssue: true,
  });
  assert.ok(explicit.status === 'preview');
  assert.deepEqual(explicit.change, preview.change);
  for (const bad of [false, 'true', null])
    assert.equal(
      customerCreditRefundPreview(base, readable, {
        ...request,
        targetIssue: bad,
      }).status,
      'invalid',
      'refund preview accepted target issue as ' + JSON.stringify(bad),
    );
  // An unreadable credit is still refused with the choice.
  assert.equal(
    customerCreditRefundPreview(
      base,
      readable.filter((r) => r.target !== receipt),
      { ...request, targetIssue: true },
    ).status,
    'invalid',
  );
});
