/**
 * BANK-RECONCILIATION-1: the customer receipt whose money waits in
 * undeposited funds for a bank deposit, through the Customize receipt form's
 * builder (draftCustomerReceipt, the same call the staff preview makes for a
 * receivable target) and through the AI drafter's real entry point
 * (draftPatchFromRequest, scripted model: no key, no spend), over the same
 * release and readable list. The drafted change is accepted by staged-change
 * approval (matchesLinkedDocument rebuilds it), and the receipt type posts to
 * undeposited funds, which is what a bank deposit takes.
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
  draftCustomerReceipt,
  draftLinkedDocument,
  draftPatchFromRequest,
  draftSettlement,
  draftSupplierSettlement,
  matchesLinkedDocument,
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
  staffLineReferenceTargets,
  staffReceiptTargets,
  type CustomizationPatch,
  type DraftingModel,
} from '../../packages/customization/src/index.js';

type Json = Record<string, unknown>;
type Request = Parameters<DraftingModel['next']>[0];
const ns = 'northstar.app:';
const party = ns + 'entity.party';
const invoice = ns + 'entity.custom_customer_bill';

function recorded(input: unknown): CustomizationPatch {
  const parsed = parseCustomizationPatch(input);
  if (parsed.status !== 'parsed')
    throw new Error(`patch did not parse: ${JSON.stringify(parsed)}`);
  return preparePatchForRecording(parsed.patch);
}

const base = (() => {
  const authored = JSON.parse(
    readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
  ) as Json;
  const result = applyCustomizationPatches(
    authored,
    [
      recorded(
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
            invoice: {
              label: 'Customer bill',
              prefix: 'CB',
              amountLabel: 'Gross',
            },
          },
        ),
      ),
    ],
    undefined,
    true,
  );
  assert.ok(result.status === 'applied');
  return result.authored as Json;
})();
const readable = staffLineReferenceTargets(base);
const targets = customizationTargets(
  normalizeApplicationPackage(base) as unknown as Parameters<
    typeof customizationTargets
  >[0],
);
const intent = {
  target: invoice,
  label: 'Customer receipt',
  prefix: 'RC',
  applicationLabel: 'Receipt allocation',
};
const selection = (extra: Json = {}) => ({
  kind: 'changeSet',
  selection: { kind: 'customerReceipt', ...intent, ...extra },
});

async function aiDraft(draft: unknown, receiptReadable?: typeof readable) {
  const seen: Request[] = [];
  const answers = [
    {
      name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
    },
    { name: DRAFT_CUSTOMIZATION_TOOL, input: draft },
  ];
  const model: DraftingModel = {
    modelId: 'receipt-choice',
    next(request) {
      seen.push(request);
      const answer = answers[seen.length - 1];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: `r${String(seen.length)}`, ...answer }] : [],
      });
    },
  };
  const result = await draftPatchFromRequest(
    model,
    'Record customer payments that we deposit to the bank later',
    targets,
    {
      definition: normalizeApplicationPackage(base) as unknown as Json,
      maximumRepairs: 0,
      ...(receiptReadable && { receiptReadable }),
    },
  );
  return { result, seen };
}
interface Variant {
  properties: { kind: { const: string }; target: { enum: string[] } };
}
const offeredTargets = (request: Request) => {
  const schema = (
    request.tools[0]!.inputSchema.properties as Record<string, Json>
  ).selection as
    (Variant & { anyOf?: Variant[]; oneOf?: Variant[] }) | undefined;
  // OWNER-PURCHASE-2: a credit note is offered beside the receipt.
  const variants = schema?.anyOf ?? schema?.oneOf ?? (schema ? [schema] : []);
  return variants
    .find((v) => v.properties.kind.const === 'customerReceipt')
    ?.properties.target.enum.toSorted();
};

test('the drafter offers the customer receipt selection over the readable invoice types only', async () => {
  const { seen } = await aiDraft(selection(), readable);
  const offered = offeredTargets(seen[1]!);
  assert.deepEqual(
    offered,
    staffReceiptTargets(base, readable)
      .map((t) => t.target)
      .toSorted(),
  );
  assert.ok(offered?.includes(invoice));
  assert.match(seen[1]!.system, /undeposited funds/u);
  assert.match(seen[0]!.system, /Customer receipts deposited to the bank/u);
  const none = await aiDraft(selection());
  assert.equal(offeredTargets(none.seen[1]!), undefined);
  assert.ok(
    'status' in none.result && none.result.status === 'invalid',
    'a receipt selection was accepted without the provider list',
  );
});

test('a customer receipt selection drafts exactly the Customize form change, which approval replays and which posts to undeposited funds', async () => {
  const { result } = await aiDraft(selection(), readable);
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  const ai = preparePatchForRecording(result.patch);
  const manual = recorded(draftCustomerReceipt(base, intent.label, intent));
  assert.deepEqual(
    ai,
    manual,
    'parity: the drafter built another receipt change than the form',
  );
  const applied = applyCustomizationPatches(base, [ai], undefined, true);
  assert.ok(applied.status === 'applied');
  // The reviewed form approval reads: recorded, posting pins compiled.
  const reviewed = pinCompiledPostings(
    ai,
    normalizeApplicationPackage(applied.authored as Json),
  );
  assert.equal(
    matchesLinkedDocument(base, reviewed),
    true,
    'staged-change approval does not rebuild the drafted receipt',
  );
  // The receipt's posting debits undeposited funds: what a deposit takes.
  const posting = (
    ai as unknown as { patches: { kind: string; defaultRoleId?: string }[] }
  ).patches.find((p) => p.kind === 'declareOpenItemPosting');
  assert.equal(
    posting?.defaultRoleId,
    'northstar.ledger:role.undeposited_funds',
  );
});

test('the drafter refuses an unlisted target or altered terms', async () => {
  const stranger = await aiDraft(selection({ target: party }), readable);
  assert.ok(
    'status' in stranger.result && stranger.result.status === 'invalid',
    'parity: an unlisted target was drafted',
  );
  const lower = await aiDraft(selection({ prefix: 'rc' }), readable);
  assert.ok('status' in lower.result && lower.result.status === 'invalid');
  const extra = await aiDraft(selection({ account: 'B1000' }), readable);
  assert.ok('status' in extra.result && extra.result.status === 'invalid');
});

test('MONEY-TO-BANK-1: a payment type may go straight to the bank; nothing else changes, and the drafter saves the same', async () => {
  type Member = { kind: string; allowedRoleIds?: string[] };
  const patchesOf = (change: unknown) =>
    (change as { patches: Member[] }).patches;
  const plain = draftCustomerReceipt(base, intent.label, intent);
  const direct = draftCustomerReceipt(base, intent.label, {
    ...intent,
    goesTo: 'bank',
  });
  const role = (change: unknown) =>
    patchesOf(change).find((m) => m.kind === 'declareOpenItemPosting');
  assert.deepEqual(role(plain)!.allowedRoleIds, [
    'northstar.ledger:role.undeposited_funds',
  ]);
  assert.deepEqual(role(direct)!.allowedRoleIds, [
    'northstar.ledger:role.cash',
  ]);
  const rest = (change: unknown) =>
    patchesOf(change).filter((m) => m.kind !== 'declareOpenItemPosting');
  assert.deepEqual(rest(direct), rest(plain));
  // The drafter saves the form's own change.
  const { result } = await aiDraft(selection({ goesTo: 'bank' }), readable);
  assert.ok('status' in result && result.status === 'parsed');
  assert.ok(
    JSON.stringify(result).includes('northstar.ledger:role.cash'),
    'the drafted receipt does not go to the bank',
  );
  const refused = await aiDraft(selection({ goesTo: 'till' }), readable);
  assert.ok('status' in refused.result && refused.result.status === 'invalid');
});

test('MONEY-TO-BANK-1: approval rebuilds a payment type that goes straight to the bank, and compares the whole change', async () => {
  // The change as approval reads it: recorded, posting pins compiled.
  const reviewed = (change: CustomizationPatch) => {
    const applied = applyCustomizationPatches(base, [change], undefined, true);
    assert.ok(applied.status === 'applied', JSON.stringify(applied));
    return pinCompiledPostings(
      change,
      normalizeApplicationPackage(applied.authored as Json),
    );
  };
  const form = recorded(
    draftCustomerReceipt(base, intent.label, { ...intent, goesTo: 'bank' }),
  );
  const { result } = await aiDraft(selection({ goesTo: 'bank' }), readable);
  assert.ok('status' in result && result.status === 'parsed');
  for (const [who, change] of [
    ['the form', form],
    ['the drafter', preparePatchForRecording(result.patch)],
  ] as const)
    assert.equal(
      matchesLinkedDocument(base, reviewed(change)),
      true,
      `a payment type straight to the bank, made by ${who}, cannot be approved`,
    );

  // The saved change with other accounts in its posting is never approved.
  const cash = 'northstar.ledger:role.cash';
  const waits = 'northstar.ledger:role.undeposited_funds';
  const edited = (from: unknown, roles: string[], usual: string) => {
    const copy = structuredClone(from) as {
      patches: (Json & { kind: string })[];
    };
    const posting = copy.patches.find(
      (member) => member.kind === 'declareOpenItemPosting',
    )!;
    posting.defaultRoleId = usual;
    posting.allowedRoleIds = roles;
    return copy;
  };
  const bank = reviewed(form);
  const waiting = reviewed(
    recorded(draftCustomerReceipt(base, intent.label, intent)),
  );
  // The helper itself changes nothing else.
  assert.equal(matchesLinkedDocument(base, edited(bank, [cash], cash)), true);
  const revenue = 'northstar.ledger:role.revenue';
  for (const [roles, usual] of [
    [[revenue], revenue],
    [[cash, waits], cash],
    [[waits, cash], cash],
    [[cash, waits], waits],
    [[cash], waits],
    [[waits], cash],
  ] as const)
    for (const from of [bank, waiting])
      assert.equal(
        matchesLinkedDocument(base, edited(from, [...roles], usual)),
        false,
        `approval accepts ${roles.join(' and ')} with ${usual} first`,
      );
});

test('MONEY-TO-BANK-1: a supplier payment posts to cash without the choice, is approved as before, and never takes it', () => {
  const pinned = (authored: Json, change: CustomizationPatch) => {
    const applied = applyCustomizationPatches(
      authored,
      [change],
      undefined,
      true,
    );
    assert.ok(applied.status === 'applied', JSON.stringify(applied));
    const after = applied.authored as Json;
    return {
      after,
      saved: pinCompiledPostings(change, normalizeApplicationPackage(after)),
    };
  };
  const { after: billed } = pinned(
    base,
    recorded(
      draftSupplierSettlement(base, 'Expense bill', {
        target: party,
        prefix: 'EB',
        paymentLabel: 'Expense payment',
        paymentPrefix: 'EP',
        applicationLabel: 'Expense allocation',
      }),
    ),
  );
  const choice = {
    target: ns + 'entity.custom_expense_bill',
    prefix: 'SP',
    applicationLabel: 'Second allocation',
  };
  const { saved } = pinned(
    billed,
    recorded(draftSettlement(billed, 'Second payment', choice)),
  );
  assert.ok(JSON.stringify(saved).includes('northstar.ledger:role.cash'));
  assert.equal(
    matchesLinkedDocument(billed, saved),
    true,
    'a supplier payment can no longer be approved',
  );
  assert.equal(
    draftSettlement(billed, 'Second payment', { ...choice, goesTo: 'bank' }),
    null,
    'money paid out was offered the received-money choice',
  );
});
