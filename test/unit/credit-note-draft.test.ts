/**
 * OWNER-PURCHASE-2: a credit note against an open bill or invoice, through
 * the Customize form's builder (draftSettlement with an account) and through
 * the AI drafter's real entry point (scripted model: no key, no spend), over
 * the same release and readable list. The credit posts against the account
 * the author named, never cash; approval rebuilds the whole change; an
 * account of the other direction is refused.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  draftLinkedDocument,
  draftSettlement,
  draftSupplierSettlement,
  matchesLinkedDocument,
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
  staffLineReferenceTargets,
  type CustomizationPatch,
  type DraftingModel,
} from '../../packages/customization/src/index.js';

type Json = Record<string, unknown>;
const ns = 'northstar.app:';
const party = ns + 'entity.party';
const bill = ns + 'entity.custom_supplier_bill';
const invoice = ns + 'entity.custom_customer_bill';
const role = (name: string) => 'northstar.ledger:role.' + name;

function recorded(input: unknown): CustomizationPatch {
  const parsed = parseCustomizationPatch(input);
  if (parsed.status !== 'parsed')
    throw new Error(`patch did not parse: ${JSON.stringify(parsed)}`);
  return preparePatchForRecording(parsed.patch);
}
function apply(authored: Json, patch: CustomizationPatch) {
  const result = applyCustomizationPatches(authored, [patch], undefined, true);
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 400));
  return result.authored as Json;
}

const release = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Json;
const withBill = apply(
  release,
  recorded(
    draftSupplierSettlement(release, 'Supplier bill', {
      target: party,
      prefix: 'SB',
      paymentLabel: 'Outgoing funds',
      paymentPrefix: 'OUT',
      applicationLabel: 'Allocate funds',
    }),
  ),
);
const base = apply(
  withBill,
  recorded(
    draftLinkedDocument(
      withBill,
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
  ),
);
const readable = staffLineReferenceTargets(base);
const supplierCredit = {
  target: bill,
  label: 'Supplier credit',
  prefix: 'SC',
  applicationLabel: 'Use supplier credit',
  creditRole: role('expense'),
};
const customerCredit = {
  target: invoice,
  label: 'Customer credit',
  prefix: 'CC',
  applicationLabel: 'Use customer credit',
  creditRole: role('discounts_given'),
};

function drafted(intent: typeof supplierCredit) {
  return recorded(draftSettlement(base, intent.label, intent));
}
const members = (patch: CustomizationPatch) =>
  (patch as unknown as { patches: Json[] }).patches;

for (const [direction, intent] of [
  ['payable', supplierCredit],
  ['receivable', customerCredit],
] as const)
  test(`a ${direction} credit note posts against the named account and approval rebuilds it`, () => {
    const change = drafted(intent);
    const note = members(change).find((p) => p.kind === 'declareOpenItem')!;
    assert.deepEqual([note.direction, note.side], [direction, 'credit']);
    const posting = members(change).find(
      (p) => p.kind === 'declareOpenItemPosting',
    )!;
    assert.deepEqual(
      [posting.defaultRoleId, posting.allowedRoleIds],
      [intent.creditRole, [intent.creditRole]],
      'the credit does not go against the account the author named',
    );
    const reviewed = pinCompiledPostings(
      change,
      normalizeApplicationPackage(apply(base, change)),
    );
    assert.equal(
      matchesLinkedDocument(base, reviewed),
      true,
      'staged-change approval does not rebuild the credit note',
    );
    // The same change with another account recorded is not the reviewed one.
    const swapped = structuredClone(reviewed) as unknown as {
      patches: Json[];
    };
    swapped.patches.find(
      (p) => p.kind === 'declareOpenItemPosting',
    )!.defaultRoleId = role('fixed_asset');
    assert.equal(matchesLinkedDocument(base, swapped), false);
  });

test('a credit note never takes cash, stock or the other direction’s account', () => {
  for (const [intent, account] of [
    [supplierCredit, 'cash'],
    [supplierCredit, 'inventory_asset'],
    [supplierCredit, 'cost_of_sales'],
    [supplierCredit, 'revenue'],
    [customerCredit, 'expense'],
    [customerCredit, 'undeposited_funds'],
  ] as const)
    assert.equal(
      draftSettlement(base, intent.label, {
        ...intent,
        creditRole: role(account),
      }),
      null,
      account,
    );
  // Without an account it stays the payment it always was.
  const { creditRole: _none, ...payment } = supplierCredit;
  void _none;
  const posting = members(
    recorded(draftSettlement(base, payment.label, payment)),
  ).find((p) => p.kind === 'declareOpenItemPosting')!;
  assert.equal(posting.defaultRoleId, role('cash'));
});

async function aiDraft(selection: Json) {
  const answers = [
    {
      name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
    },
    {
      name: DRAFT_CUSTOMIZATION_TOOL,
      input: { kind: 'changeSet', selection },
    },
  ];
  let turn = 0;
  const model: DraftingModel = {
    modelId: 'credit-note-choice',
    next() {
      const answer = answers[turn++];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: 'c' + String(turn), ...answer }] : [],
      });
    },
  };
  return draftPatchFromRequest(
    model,
    'Record what a supplier takes off a bill, against expense',
    customizationTargets(
      normalizeApplicationPackage(base) as unknown as Parameters<
        typeof customizationTargets
      >[0],
    ),
    {
      definition: normalizeApplicationPackage(base) as unknown as Json,
      maximumRepairs: 0,
      receiptReadable: readable,
    },
  );
}

test('the AI drafter drafts exactly the Customize credit note, and refuses a wrong account', async () => {
  for (const intent of [supplierCredit, customerCredit]) {
    const result = await aiDraft({ kind: 'creditNote', ...intent });
    assert.ok(
      'status' in result && result.status === 'parsed',
      JSON.stringify(result).slice(0, 400),
    );
    assert.deepEqual(preparePatchForRecording(result.patch), drafted(intent));
  }
  const crossed = await aiDraft({
    kind: 'creditNote',
    ...supplierCredit,
    creditRole: role('revenue'),
  });
  assert.ok('status' in crossed && crossed.status === 'invalid');
  const stranger = await aiDraft({
    kind: 'creditNote',
    ...supplierCredit,
    target: party,
  });
  assert.ok('status' in stranger && stranger.status === 'invalid');
});
