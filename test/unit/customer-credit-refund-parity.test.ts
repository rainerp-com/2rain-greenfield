/**
 * BUILDER-REFUND-PARITY-1: one cash-refund intent driven through the
 * Customize staff preview and through the AI drafter's real entry point
 * (draftPatchFromRequest, scripted model: no key, no spend), against the same
 * release and the same refund choices.
 *
 * Proved: for two distinct credit sources, the change the AI entry point
 * returns normalizes to exactly the staff preview's change, and both pin to
 * the same reviewed change that staff review replay accepts.
 *
 * Boundary (docs/execution/audits/BUILDER-REFUND-PARITY-1-boundary.md): the
 * AI entry point has no listed refund choice. The model writes every ID of
 * the change set itself, so a credit outside the refund choices (a bill, an
 * unknown type, a credit the author cannot read) is still returned as a
 * parsed draft. Apply and review refuse the bill and the unknown type; only
 * the staff preview refuses the unreadable credit. The gap assertions below
 * pin today's behaviour so the bridge flips them deliberately.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  customerCreditRefundPreview,
  matchesCustomerCreditRefund,
} from '../../packages/customization/src/customer-credit-refund.js';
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
  type CustomizationPatch,
  type DraftingModel,
} from '../../packages/customization/src/index.js';

type Json = Record<string, unknown>;
const ns = 'northstar.app:';
const party = ns + 'entity.party';
const bill = ns + 'entity.custom_customer_bill';
const receipt = ns + 'entity.custom_customer_receipt';
const deposit = ns + 'entity.custom_customer_deposit';

function recorded(input: unknown): CustomizationPatch {
  const parsed = parseCustomizationPatch(input);
  if (parsed.status !== 'parsed')
    throw new Error(`patch did not parse: ${JSON.stringify(parsed)}`);
  return preparePatchForRecording(parsed.patch);
}
function applied(base: Json, patch: CustomizationPatch) {
  return applyCustomizationPatches(base, [patch], undefined, true);
}
function apply(base: Json, input: unknown): Json {
  const result = applied(base, recorded(input));
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 600));
  return result.authored as Json;
}

// A posted customer bill and two posted credit sources of the same customer
// type, each published from the existing receipt blocks under its own name.
const base = (() => {
  const authored = JSON.parse(
    readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
  ) as Json;
  let next = apply(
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
  for (const [label, prefix, application] of [
    ['Customer receipt', 'RC', 'Payment allocation'],
    ['Customer deposit', 'DP', 'Deposit allocation'],
  ] as const)
    next = apply(
      next,
      draftCustomerReceipt(next, label, {
        target: bill,
        prefix,
        applicationLabel: application,
      }),
    );
  return next;
})();
const readable = staffLineReferenceTargets(base);
// The release context the AI drafter reads: the same definition.
const targets = customizationTargets(
  normalizeApplicationPackage(base) as unknown as Parameters<
    typeof customizationTargets
  >[0],
);

const intent = (credit: string) => ({
  label: 'Customer refund',
  credit,
  applicationLabel: 'Refund allocation',
  prefix: 'RF',
});
function staffChange(
  credit: string,
  shown: typeof readable = readable,
): { kind: 'changeSet'; patches: unknown[] } {
  const preview = customerCreditRefundPreview(base, shown, intent(credit));
  assert.equal(preview.status, 'preview', 'no staff preview of ' + credit);
  assert.ok(preview.status === 'preview');
  return preview.change;
}

/**
 * The AI entry point, scripted to choose the change's own member kinds and
 * then draft `change`. Returns what draftPatchFromRequest returns.
 */
async function aiDraft(change: { patches: unknown[] }) {
  const kinds = [
    'changeSet',
    ...new Set(change.patches.map((p) => (p as Json).kind as string)),
  ];
  const answers = [
    { name: CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds } },
    { name: DRAFT_CUSTOMIZATION_TOOL, input: change },
  ];
  let turn = 0;
  const model: DraftingModel = {
    modelId: 'refund-parity',
    next() {
      const answer = answers[turn];
      turn += 1;
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: `c${String(turn)}`, ...answer }] : [],
      });
    },
  };
  return draftPatchFromRequest(
    model,
    'Refund a customer their available credit in cash',
    targets,
    { definition: base, maximumRepairs: 0 },
  );
}
function parsedPatch(result: Awaited<ReturnType<typeof aiDraft>>) {
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  return result.patch;
}
// The reviewed form: recorded, then posting pins compiled from the result.
function reviewed(patch: CustomizationPatch) {
  const result = applied(base, patch);
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 400));
  return pinCompiledPostings(
    patch,
    normalizeApplicationPackage(result.authored as Json),
  );
}
const swapped = (change: unknown, from: string, to: string) =>
  JSON.parse(JSON.stringify(change).replaceAll(from, to)) as {
    kind: 'changeSet';
    patches: unknown[];
  };

test('one cash-refund intent drafts the same reviewed change through Customize and the AI entry point, for two credit sources', async () => {
  const offered = customerCreditRefundPreview(base, readable);
  assert.deepEqual(
    offered.choices.map((choice) => choice.credit).sort(),
    [deposit, receipt],
    'both credit sources are refund choices',
  );
  const pinned = new Map<string, unknown>();
  for (const credit of [receipt, deposit]) {
    const change = staffChange(credit);
    const staff = recorded(change);
    const ai = preparePatchForRecording(parsedPatch(await aiDraft(change)));
    assert.deepEqual(
      ai,
      staff,
      'the AI entry point normalized another change for ' + credit,
    );
    const pins = reviewed(ai);
    assert.deepEqual(pins, reviewed(staff));
    assert.ok(
      matchesCustomerCreditRefund(base, pins),
      'staff review refuses the AI draft of ' + credit,
    );
    pinned.set(credit, pins);
  }
  // Two distinct source mappings: only the credit the application draws on
  // differs between the two refunds.
  assert.notDeepEqual(pinned.get(receipt), pinned.get(deposit));
  assert.deepEqual(
    swapped(pinned.get(receipt), receipt, deposit),
    pinned.get(deposit),
    'the two refunds differ in more than their credit source',
  );
});

test('a credit outside the refund choices is refused by the staff preview, and by apply or review on the AI path', async () => {
  const change = staffChange(receipt);
  // A bill (debit side) and an unknown type are never refund choices; apply
  // refuses each at its own check (a bill is not a credit; the type is not
  // there), before the cash posting gate.
  for (const [outside, code] of [
    [bill, 'CUSTOMIZE_OPEN_ITEM_CONFLICT'],
    [ns + 'entity.custom_unlisted_credit', 'CUSTOMIZE_TARGET_NOT_FOUND'],
  ] as const) {
    const preview = customerCreditRefundPreview(
      base,
      readable,
      intent(outside),
    );
    assert.equal(
      preview.status,
      'invalid',
      'parity: staff preview offered ' + outside,
    );
    const ai = parsedPatch(await aiDraft(swapped(change, receipt, outside)));
    const result = applied(base, preparePatchForRecording(ai));
    assert.equal(
      result.status === 'refused' ? result.code : result.status,
      code,
      'parity: a refund drawing on ' + outside + ' was not refused as such',
    );
  }
  // A posted credit the author cannot read is not a choice for them.
  const hidden = readable.filter((t) => t.target !== receipt);
  const preview = customerCreditRefundPreview(base, hidden, intent(receipt));
  assert.equal(
    preview.status,
    'invalid',
    'parity: staff preview offered a credit the author cannot read',
  );
  // GAP: the AI entry point takes no author reads, so the same change is
  // still drafted and passes the definition-only review replay.
  const ai = parsedPatch(await aiDraft(change));
  assert.ok(
    matchesCustomerCreditRefund(base, reviewed(preparePatchForRecording(ai))),
  );
});
