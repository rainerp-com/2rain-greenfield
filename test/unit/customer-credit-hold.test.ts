import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  heldMoneyRows,
  heldMoneyWarning,
} from '../../apps/web/src/surface-runtime.js';
import {
  bindOpenItems,
  HELD_MONEY_ROLE,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  checkCustomerCreditRefund,
  customerCreditRefundPreview,
  draftCustomerCreditRefund,
  heldRecordTargets,
  matchesCustomerCreditRefund,
  savedCustomerCreditRefund,
} from '../../packages/customization/src/customer-credit-refund.js';
import { applicationDocument } from '../../packages/customization/src/linked-document-draft.js';
import {
  applyCustomizationPatches,
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftCustomerReceipt,
  draftLinkedDocument,
  draftPatchFromRequest,
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
  staffLineReferenceTargets,
  staffReceiptTargets,
  type DraftingModel,
} from '../../packages/customization/src/index.js';

// DEPOSIT-HOLD-1: the refund block holds a customer credit for a record. The
// hold credits a liability, never income or cash, names its record and issues
// only with the credit that funds it.
type Json = Record<string, unknown>;
const ns = 'northstar.app:';
const party = ns + 'entity.party';
const receipt = ns + 'entity.custom_customer_receipt';
const order = ns + 'entity.custom_dispatch_orders';
const hold = ns + 'entity.custom_held_money';
const RECEIVABLE = 'northstar.ledger:role.receivable';

function recorded(input: unknown) {
  const parsed = parseCustomizationPatch(input);
  assert.ok(parsed.status === 'parsed', JSON.stringify(parsed).slice(0, 400));
  return preparePatchForRecording(parsed.patch);
}
const applied = (base: Json, input: unknown) =>
  applyCustomizationPatches(base, [recorded(input)], undefined, true);
function apply(base: Json, input: unknown): Json {
  const result = applied(base, input);
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 600));
  return result.authored as Json;
}
const base = (() => {
  const authored = JSON.parse(
    readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
  ) as Json;
  const invoiced = apply(
    authored,
    draftLinkedDocument(
      authored,
      ns + 'entity.location',
      'Dispatch orders',
      'exactDecimal',
      {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        stock: 'demandAndTake',
        reference: { label: 'Goods', target: ns + 'entity.item' },
        headerReference: { label: 'Buyer', target: party },
        columns: [{ label: 'Gross', format: 'money' }],
        invoice: { label: 'Customer bill', prefix: 'CB', amountLabel: 'Gross' },
      },
    ),
  );
  return apply(
    invoiced,
    draftCustomerReceipt(invoiced, 'Customer receipt', {
      target: ns + 'entity.custom_customer_bill',
      prefix: 'RC',
      applicationLabel: 'Payment allocation',
    }),
  );
})();
const readable = staffLineReferenceTargets(base);
const intent = {
  label: 'Held money',
  credit: receipt,
  applicationLabel: 'Hold allocation',
  prefix: 'HM',
  heldFor: order,
};
const { label: _label, ...choice } = intent;
void _label;

test('held money posts Dr receivable / Cr the liability, for one required record, funded by its own issue', () => {
  const drafted = draftCustomerCreditRefund(base, 'Held money', choice);
  assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
  const next = apply(base, drafted.change);
  assert.deepEqual(checkCustomerCreditRefund(next, hold), {
    status: 'ready',
    refund: hold,
    credits: [receipt],
    customer: party,
    targetIssue: true,
    targetIssueCredit: receipt,
    heldFor: order,
  });
  const bound = bindOpenItems(normalizeApplicationPackage(next));
  assert.ok(bound.status === 'bound');
  const issue = [...bound.binding.operations.values()].find(
    (op) =>
      op.bindingVersion === 'openItem.issueApply/v2' &&
      op.issue.item.entityId === hold,
  );
  assert.ok(issue?.bindingVersion === 'openItem.issueApply/v2');
  const liability = 'northstar.ledger:role.other_current_liability';
  assert.deepEqual(
    issue.issue.item.posting?.counterRole,
    { defaultRoleId: liability, allowedRoleIds: [liability] },
    'held money was not booked as owed back',
  );
  const link = (next.relations as Json[]).find(
    (r) =>
      (r.sourceEntity as Json).targetId === hold &&
      (r.targetEntity as Json).targetId === order,
  );
  assert.equal(link?.required, true, 'a hold names no record');
  // It is no invoice: a new receipt is never offered against it.
  assert.ok(
    !staffReceiptTargets(next, staffLineReferenceTargets(next)).some(
      (t) => t.target === hold,
    ),
    'a hold was offered as an invoice',
  );
});

test('the liability counter needs the funding step and admits nothing beside it', () => {
  const drafted = draftCustomerCreditRefund(base, 'Held money', choice);
  assert.ok(drafted.status === 'drafted');
  const patches = drafted.change.patches as Json[];
  const changed = (edit: (member: Json) => Json) => ({
    kind: 'changeSet',
    patches: patches.map((member) => edit(structuredClone(member))),
  });
  // Without target issue money would show as held with nothing received.
  const unfunded = applied(
    base,
    changed((member) => {
      if (member.kind === 'declareOpenItemApplication')
        delete member.targetIssue;
      return member;
    }),
  );
  assert.equal(unfunded.status, 'refused', 'an unfunded hold was admitted');
  for (const role of ['revenue', 'other_income'])
    assert.equal(
      applied(
        base,
        changed((member) =>
          member.kind === 'declareOpenItemPosting'
            ? {
                ...member,
                allowedRoleIds: [
                  HELD_MONEY_ROLE,
                  'northstar.ledger:role.' + role,
                ],
              }
            : member,
        ),
      ).status,
      'refused',
      'held money could count as ' + role,
    );
});

test('a hold never draws on a credit the books did not record, whenever it is added', () => {
  // The same receipt type without its posting, beside the posted one.
  const receipts = draftCustomerReceipt(base, 'Unposted receipt', {
    target: ns + 'entity.custom_customer_bill',
    prefix: 'UR',
    applicationLabel: 'Unposted allocation',
  }) as { patches: Json[] };
  const drafted = draftCustomerCreditRefund(base, 'Held money', choice);
  assert.ok(drafted.status === 'drafted');
  const held = apply(
    apply(base, {
      kind: 'changeSet',
      patches: receipts.patches.filter(
        (member) => member.kind !== 'declareOpenItemPosting',
      ),
    }),
    drafted.change,
  );
  const later = applied(held, {
    kind: 'changeSet',
    patches: applicationDocument(
      ns + 'entity.custom_other_allocation',
      'Other allocation',
      ns + 'entity.custom_unposted_receipt',
      hold,
      'Credit',
      'Hold',
    ),
  });
  assert.equal(later.status, 'refused', 'a hold accepted an unposted credit');
  assert.match(JSON.stringify(later), /customer credit that has posted/u);
});

test('the preview offers company records a person creates, and refuses every other target', () => {
  const offered = customerCreditRefundPreview(base, readable);
  assert.deepEqual(offered.heldTargets, [
    { target: order, label: 'Dispatch orders' },
  ]);
  const preview = customerCreditRefundPreview(base, readable, intent);
  assert.ok(preview.status === 'preview', JSON.stringify(preview));
  assert.deepEqual(preview.refund.issue, {
    debitRoleId: RECEIVABLE,
    creditRoleId: HELD_MONEY_ROLE,
  });
  assert.equal(preview.refund.heldForLabel, 'Dispatch orders');
  for (const heldFor of [party, receipt, hold, '', undefined, 7])
    assert.equal(
      customerCreditRefundPreview(base, readable, { ...intent, heldFor })
        .status,
      'invalid',
      'held for ' + String(heldFor),
    );
  // A record type this author cannot read is not offered or accepted.
  const hidden = readable.filter((t) => t.target !== order);
  assert.deepEqual(heldRecordTargets(base, hidden), []);
  assert.equal(
    customerCreditRefundPreview(base, hidden, intent).status,
    'invalid',
  );
});

test('staff review replays a saved hold exactly and tells it from a refund', () => {
  const pinned = (request: Json) => {
    const preview = customerCreditRefundPreview(base, readable, request);
    assert.ok(preview.status === 'preview', JSON.stringify(preview));
    const patch = recorded(preview.change);
    const saved = pinCompiledPostings(
      patch,
      normalizeApplicationPackage(apply(base, preview.change)),
    );
    assert.ok(saved);
    return saved as unknown as { patches: Json[] };
  };
  const saved = pinned(intent);
  assert.ok(matchesCustomerCreditRefund(base, saved));
  assert.deepEqual(savedCustomerCreditRefund(base, saved), {
    ...intent,
    targetIssue: true,
  });
  const { heldFor: _held, ...refund } = intent;
  void _held;
  assert.deepEqual(savedCustomerCreditRefund(base, pinned(refund)), {
    ...refund,
    targetIssue: true,
  });
  // The record dropped, or made optional, is not the reviewed change.
  const tampered = structuredClone(saved);
  tampered.patches[3]!.required = false;
  assert.ok(!matchesCustomerCreditRefund(base, tampered));
  tampered.patches.splice(3, 1);
  assert.ok(!matchesCustomerCreditRefund(base, tampered));
});

test('the AI drafter drafts the same hold from the same lists, and nothing outside them', async () => {
  const definition = normalizeApplicationPackage(base) as unknown as Json;
  const draft = async (selection: Json, lists = readable) => {
    const answers = [
      {
        name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
        input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
      },
      {
        name: DRAFT_CUSTOMIZATION_TOOL,
        input: {
          kind: 'changeSet',
          selection: { kind: 'customerCreditHold', ...selection },
        },
      },
    ];
    const seen: string[] = [];
    const model: DraftingModel = {
      modelId: 'hold-choice',
      next(request) {
        seen.push(request.system + request.tools[0]!.description);
        const answer = answers[seen.length - 1]!;
        return Promise.resolve({
          text: '',
          toolCalls: [{ id: 'c' + String(seen.length), ...answer }],
        });
      },
    };
    const result = await draftPatchFromRequest(
      model,
      'Hold a customer deposit for a dispatch order',
      customizationTargets(
        definition as unknown as Parameters<typeof customizationTargets>[0],
      ),
      {
        definition,
        maximumRepairs: 0,
        refundReadable: readable.filter((t) =>
          [receipt, party].includes(t.target),
        ),
        receiptReadable: lists,
      },
    );
    return { result, seen };
  };
  const { result, seen } = await draft(intent);
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  const manual = customerCreditRefundPreview(base, readable, intent);
  assert.ok(manual.status === 'preview');
  assert.deepEqual(result.patch, recorded(manual.change));
  assert.match(seen[1]!, /changeSet selection customerCreditHold: /u);
  for (const bad of [
    { ...intent, heldFor: party },
    { ...intent, credit: order },
    { ...intent, extra: 'x' },
  ]) {
    const refused = (await draft(bad)).result;
    assert.ok('status' in refused && refused.status === 'invalid');
  }
  // Without a readable record type the hold is not offered at all.
  const none = await draft(
    intent,
    readable.filter((t) => t.target !== order),
  );
  assert.doesNotMatch(none.seen[1]!, /changeSet selection customerCreditHold/u);
  assert.ok('status' in none.result && none.result.status === 'invalid');
});

test('the record shows issued holds only, and nothing when a figure is missing', () => {
  const drafted = draftCustomerCreditRefund(base, 'Held money', choice);
  assert.ok(drafted.status === 'drafted');
  const bound = bindOpenItems(
    normalizeApplicationPackage(apply(base, drafted.change)),
  );
  assert.ok(bound.status === 'bound');
  const issue = [...bound.binding.operations.values()].find(
    (op) => op.bindingVersion === 'openItem.issueApply/v2',
  );
  assert.ok(issue?.bindingVersion === 'openItem.issueApply/v2');
  const { item } = issue.issue;
  const row = (state: string, balance: string | null, total = '300.05') =>
    ({
      entityId: hold,
      archived: false,
      values: {
        [item.stateFieldId]: state,
        [item.totalFieldId]: total,
        [item.balanceFieldId]: balance,
        [item.numberFieldId]: 'HM-1',
        [item.currencyFieldId]: 'CAD',
      },
    }) as unknown as Parameters<typeof heldMoneyRows>[1][number];
  const { draft, open, settled } = item.states;
  assert.deepEqual(
    heldMoneyRows(item, [
      row(draft, null),
      row(settled, '0'),
      row(open, '300.05'),
      row(item.states.void, '0'),
    ])?.map(({ units, held, funded }) => [units, held, funded]),
    [
      [30005n, true, true],
      [30005n, true, false],
      [30005n, false, true],
    ],
    'a released hold still counts, or a draft does',
  );
  // OWNER-DEPOSIT-1: the same rows warn on a move's confirmation page.
  assert.match(
    heldMoneyWarning(heldMoneyRows(item, [row(settled, '0')])) ?? '',
    /^Still held for this record and owed back: CAD 300\.05\./u,
    'a record closes without a word about the money it holds',
  );
  assert.match(
    heldMoneyWarning(null) ?? '',
    /could not be shown/u,
    'unreadable holds are passed over in silence',
  );
  assert.equal(
    heldMoneyWarning(heldMoneyRows(item, [row(item.states.void, '0')])),
    undefined,
  );
  assert.equal(heldMoneyRows(item, [row(settled, null)]), null);
  assert.equal(heldMoneyRows(item, [row('other', '0')]), null);
});
