/**
 * BUILDER-REFUND-PARITY-1 / BUILDER-REFUND-CHOICE-1: one cash-refund intent
 * through the Customize staff preview and through the AI drafter's real
 * entry point (draftPatchFromRequest, scripted model: no key, no spend),
 * against the same release and the same author's readable list.
 *
 * The drafter offers the customer credit refund as a typed changeSet
 * selection only when the trusted caller passes `refundReadable` and a
 * credit is eligible for that author. The scripted model answers with a
 * listed credit, two labels and a prefix; the drafter rebuilds the members
 * with customerCreditRefundPreview, so the staff change appears here only
 * as the expected result, never as model output.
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
  draftSupplierSettlement,
  draftPatchFromRequest,
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
  staffLineReferenceTargets,
  type CustomizationPatch,
  type DraftingModel,
} from '../../packages/customization/src/index.js';

type Json = Record<string, unknown>;
type Request = Parameters<DraftingModel['next']>[0];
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
const withoutReceipt = readable.filter((t) => t.target !== receipt);
// The release context both paths read: the same definition.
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
const selection = (credit: string, extra: Json = {}) => ({
  kind: 'changeSet',
  selection: { kind: 'customerCreditRefund', ...intent(credit), ...extra },
});

/**
 * The AI entry point, scripted to choose the open-item kinds the prompt
 * names for a refund and then send `draft`. Records each request.
 */
async function aiDraft(
  draft: unknown,
  refundReadable?: typeof readable,
  given: typeof targets = targets,
) {
  const seen: Request[] = [];
  const answers = [
    {
      name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
    },
    { name: DRAFT_CUSTOMIZATION_TOOL, input: draft },
  ];
  const model: DraftingModel = {
    modelId: 'refund-choice',
    next(request) {
      seen.push(request);
      const answer = answers[seen.length - 1];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: `c${String(seen.length)}`, ...answer }] : [],
      });
    },
  };
  const result = await draftPatchFromRequest(
    model,
    'Refund a customer their available credit in cash',
    given,
    {
      definition: normalizeApplicationPackage(base) as unknown as Json,
      maximumRepairs: 0,
      ...(refundReadable && { refundReadable }),
    },
  );
  return { result, seen };
}
function parsedPatch(result: Awaited<ReturnType<typeof aiDraft>>['result']) {
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  return result.patch;
}
function issues(result: Awaited<ReturnType<typeof aiDraft>>['result']) {
  assert.ok(
    'status' in result && result.status === 'invalid',
    'parity: the drafter accepted ' + JSON.stringify(result).slice(0, 200),
  );
  return result.issues.join(' ');
}
const offeredCredits = (request: Request) => {
  const selection = (
    request.tools[0]!.inputSchema.properties as Record<string, Json>
  ).selection as
    { properties: { credit: { enum: string[] }; kind: unknown } } | undefined;
  return selection?.properties.credit.enum.toSorted();
};
function staffChange(credit: string) {
  const preview = customerCreditRefundPreview(base, readable, intent(credit));
  assert.ok(preview.status === 'preview', 'no staff preview of ' + credit);
  return preview.change;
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

test('the drafter offers the refund selection over exactly the credits the author may refund', async () => {
  const { seen } = await aiDraft(selection(receipt), readable);
  const [choose, draft] = seen;
  assert.match(choose!.system, /guided change set/u);
  const schema = draft!.tools[0]!.inputSchema;
  const offered = (schema.properties as Record<string, Json>).selection as {
    properties: Json;
    required: string[];
  };
  assert.deepEqual(
    Object.keys(offered.properties).toSorted(),
    ['applicationLabel', 'credit', 'kind', 'label', 'prefix'],
    'parity: the refund selection takes other terms',
  );
  assert.deepEqual(offered.required.toSorted(), [
    'applicationLabel',
    'credit',
    'kind',
    'label',
    'prefix',
  ]);
  assert.deepEqual(offeredCredits(draft!), [deposit, receipt]);
  assert.match(
    draft!.tools[0]!.description,
    /- changeSet selection customerCreditRefund: /u,
  );
  for (const credit of [receipt, deposit])
    assert.ok(draft!.system.includes(JSON.stringify(credit)), credit);
  // Raw members stay offered beside it.
  assert.ok('patches' in (schema.properties as Json));

  // An author who cannot read the receipt is offered only the deposit.
  const narrowed = (await aiDraft(selection(deposit), withoutReceipt)).seen;
  assert.deepEqual(
    offeredCredits(narrowed[1]!),
    [deposit],
    'parity: an author who cannot read the receipt was offered it',
  );
  // Without the provider's readable list nothing is offered, even when the
  // caller's targets already carry a refund choice.
  const planted = {
    ...targets,
    customerCreditRefunds: customerCreditRefundPreview(base, readable).choices,
  };
  const absent = (await aiDraft(selection(receipt), undefined, planted)).seen;
  assert.equal(
    offeredCredits(absent[1]!),
    undefined,
    'parity: caller-planted refund choices were offered',
  );
  assert.doesNotMatch(absent[1]!.tools[0]!.description, /changeSet selection/u);
  assert.doesNotMatch(absent[0]!.system, /guided change set/u);
  assert.match(
    issues((await aiDraft(selection(receipt), undefined, planted)).result),
    /no customer credit can be refunded here/u,
  );
});

test('a refund selection of each credit source drafts exactly the staff change', async () => {
  const pinned = new Map<string, unknown>();
  for (const credit of [receipt, deposit]) {
    const { result } = await aiDraft(selection(credit), readable);
    const ai = preparePatchForRecording(parsedPatch(result));
    assert.deepEqual(
      ai,
      recorded(staffChange(credit)),
      'parity: the drafter rebuilt another change for ' + credit,
    );
    const pins = reviewed(ai);
    assert.ok(
      matchesCustomerCreditRefund(base, pins),
      'staff review refuses the drafted refund of ' + credit,
    );
    pinned.set(credit, pins);
  }
  // Two distinct source mappings: only the credit drawn on differs.
  assert.notDeepEqual(pinned.get(receipt), pinned.get(deposit));
  assert.deepEqual(
    JSON.parse(
      JSON.stringify(pinned.get(receipt)).replaceAll(receipt, deposit),
    ) as unknown,
    pinned.get(deposit),
  );
});

test('the drafter refuses a refund selection outside the choices or with altered terms', async () => {
  const refused = async (draft: unknown, shown = readable) =>
    issues((await aiDraft(draft, shown)).result);
  // Unavailable sources: a bill, an unknown type, an unreadable credit, and
  // any credit when the provider passed no readable list.
  assert.match(await refused(selection(bill)), /not one you can refund/u);
  assert.match(
    await refused(selection(ns + 'entity.custom_unlisted_credit')),
    /not one you can refund/u,
  );
  assert.match(
    await refused(selection(receipt), withoutReceipt),
    /not one you can refund/u,
    'parity: the drafter refunded a credit the author cannot read',
  );
  assert.match(
    issues((await aiDraft(selection(receipt))).result),
    /no customer credit can be refunded here/u,
  );
  // Altered terms.
  assert.match(
    await refused(selection(receipt, { refund: ns + 'entity.custom_x' })),
    /Choose the credit, the two names and the number prefix/u,
  );
  assert.match(
    await refused(selection(receipt, { prefix: 'rf' })),
    /number prefix/u,
  );
  assert.match(
    await refused(selection(receipt, { label: 'Customer receipt' })),
    /new refund type/u,
  );
  assert.match(
    await refused({
      ...selection(receipt),
      patches: [{ kind: 'declareOpenItem' }],
    }),
    /only kind and selection/u,
  );
  assert.match(
    await refused({ kind: 'changeSet', selection: { kind: 'voidPayment' } }),
    /selection\.kind/u,
  );
});

test('a raw change set drafts as before beside the refund selection', async () => {
  const raw = {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Equipment',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addRecordType',
        label: 'Depot',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
    ],
  };
  const draft = async (refundReadable?: typeof readable) => {
    const seen: Request[] = [];
    const answers = [
      {
        name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
        input: { kinds: ['addRecordType'] },
      },
      { name: DRAFT_CUSTOMIZATION_TOOL, input: raw },
    ];
    const model: DraftingModel = {
      modelId: 'raw-change-set',
      next(request) {
        seen.push(request);
        const answer = answers[seen.length - 1];
        return Promise.resolve({
          text: '',
          toolCalls: answer
            ? [{ id: `r${String(seen.length)}`, ...answer }]
            : [],
        });
      },
    };
    return draftPatchFromRequest(model, 'Add equipment and depots', targets, {
      definition: base,
      maximumRepairs: 0,
      ...(refundReadable && { refundReadable }),
    });
  };
  const plain = await draft();
  assert.ok('status' in plain && plain.status === 'parsed');
  assert.deepEqual(await draft(readable), plain);
});

/**
 * BUILDER-SUPPLIER-SELECTION-1: the supplier bill, payment and application,
 * through the manual builder (draftSupplierSettlement) and the drafter's
 * typed selection, over the same release and the same readable list.
 */
const location = ns + 'entity.location';
type References = readonly {
  readonly target: string;
  readonly label: string;
}[];
const supplierIntent = (target: string) => ({
  target,
  label: 'Supplier bill',
  prefix: 'SB',
  paymentLabel: 'Supplier payment',
  paymentPrefix: 'SP',
  applicationLabel: 'Bill allocation',
});
const supplier = (target: string, extra: Json = {}) => ({
  kind: 'changeSet',
  selection: {
    kind: 'supplierSettlement',
    ...supplierIntent(target),
    ...extra,
  },
});
async function supplierDraft(
  draft: unknown,
  options: {
    supplierReadable?: References;
    refundReadable?: References;
    given?: typeof targets;
    authored?: Json;
  } = {},
) {
  const seen: Request[] = [];
  const answers = [
    {
      name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
    },
    { name: DRAFT_CUSTOMIZATION_TOOL, input: draft },
  ];
  const model: DraftingModel = {
    modelId: 'supplier-choice',
    next(request) {
      seen.push(request);
      const answer = answers[seen.length - 1];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: `s${String(seen.length)}`, ...answer }] : [],
      });
    },
  };
  const result = await draftPatchFromRequest(
    model,
    'Set up supplier bills and payments',
    options.given ?? targets,
    {
      definition: normalizeApplicationPackage(
        options.authored ?? base,
      ) as unknown as Json,
      maximumRepairs: 0,
      ...(options.supplierReadable && {
        supplierReadable: options.supplierReadable,
      }),
      ...(options.refundReadable && { refundReadable: options.refundReadable }),
    },
  );
  return { result, seen };
}
/** Each offered selection kind with its listed IDs and keys. */
function offeredSelections(request: Request) {
  const selection = (
    request.tools[0]!.inputSchema.properties as Record<string, Json>
  ).selection as Json | undefined;
  if (!selection) return {};
  const variants = (selection.oneOf ?? selection.anyOf ?? [selection]) as {
    properties: Record<string, Json>;
    required: string[];
  }[];
  return Object.fromEntries(
    variants.map((v) => {
      const kind = String(v.properties.kind!.const);
      const listed = (v.properties.target ?? v.properties.credit)!
        .enum as string[];
      return [
        kind,
        {
          ids: listed.toSorted(),
          keys: Object.keys(v.properties).toSorted(),
          required: v.required.toSorted(),
        },
      ];
    }),
  );
}
const manualSupplier = (target: string) => {
  const change = draftSupplierSettlement(
    base,
    'Supplier bill',
    supplierIntent(target),
  );
  assert.ok(change, 'no manual supplier settlement for ' + target);
  return recorded(change);
};
const supplierKeys = [
  'applicationLabel',
  'kind',
  'label',
  'paymentLabel',
  'paymentPrefix',
  'prefix',
  'target',
];

test('the drafter offers the supplier selection over the readable active supplier types only', async () => {
  const stale = {
    target: ns + 'entity.custom_retired_supplier',
    label: 'Retired',
  };
  const { seen } = await supplierDraft(supplier(party), {
    supplierReadable: [
      ...withoutReceipt.filter((t) => t.target !== location),
      stale,
    ],
  });
  const offered = offeredSelections(seen[1]!);
  assert.deepEqual(Object.keys(offered), ['supplierSettlement']);
  assert.deepEqual(offered.supplierSettlement!.keys, supplierKeys);
  assert.deepEqual(offered.supplierSettlement!.required, supplierKeys);
  const ids = offered.supplierSettlement!.ids;
  assert.ok(
    ids.includes(party) && !ids.includes(location),
    'parity: supplier choices ignored readability',
  );
  assert.ok(!ids.includes(stale.target), 'parity: a stale type was offered');
  assert.ok(!ids.includes(receipt), 'parity: an unreadable type was offered');
  const active = new Set<string>(
    staffLineReferenceTargets(base).map((t) => t.target),
  );
  assert.ok(ids.every((id) => active.has(id)));
  assert.match(
    seen[0]!.system,
    /Supplier bills, payments and their application/u,
  );
  assert.ok(
    seen[1]!.system.includes(JSON.stringify({ target: party, label: 'Party' })),
  );

  // Names come from the definition, never the provider's list.
  const renamed = (
    await supplierDraft(supplier(party), {
      supplierReadable: [{ target: party, label: 'Evil\u202e name' }],
    })
  ).seen;
  assert.ok(
    renamed[1]!.system.includes(
      JSON.stringify({ target: party, label: 'Party' }),
    ),
  );
  assert.ok(!renamed[1]!.system.includes('Evil'));

  // Without the provider's list nothing is offered, even if planted.
  const planted = {
    ...targets,
    supplierSettlements: [{ target: party, label: 'Party' }],
  };
  const absent = await supplierDraft(supplier(party), { given: planted });
  assert.deepEqual(offeredSelections(absent.seen[1]!), {});
  assert.doesNotMatch(
    absent.seen[1]!.tools[0]!.description,
    /supplierSettlement/u,
  );
  assert.match(
    issues(absent.result),
    /no supplier settlement can be set up here/u,
  );
});

test('a supplier selection drafts exactly the manual change, for party and another supplier type', async () => {
  const drafted = new Map<string, CustomizationPatch>();
  for (const target of [party, location]) {
    const { result } = await supplierDraft(supplier(target), {
      supplierReadable: readable,
    });
    const ai = preparePatchForRecording(parsedPatch(result));
    assert.deepEqual(
      ai,
      manualSupplier(target),
      'parity: another change for ' + target,
    );
    assert.ok(
      applied(base, ai).status === 'applied',
      'the drafted change does not apply',
    );
    drafted.set(target, ai);
  }
  assert.deepEqual(
    JSON.parse(
      JSON.stringify(drafted.get(party)).replaceAll(party, location),
    ) as unknown,
    drafted.get(location),
    'parity: only the supplier type should differ',
  );
});

test('the drafter neither offers nor accepts supplier names that collide after control removal', async () => {
  const authored = structuredClone(base);
  const entity = (authored.entities as Json[]).find(
    (e) => e.entityId === location,
  )!;
  entity.label = 'Pa\u0001rty';
  const { result, seen } = await supplierDraft(supplier(party), {
    supplierReadable: readable,
    authored,
  });
  const ids = offeredSelections(seen[1]!).supplierSettlement?.ids ?? [];
  assert.ok(
    !ids.includes(party) && !ids.includes(location),
    'parity: ambiguous labels were offered',
  );
  assert.match(issues(result), /not a supplier type you can use/u);
});

test('the drafter refuses missing, stale, altered or mixed supplier selections', async () => {
  const refused = async (
    draft: unknown,
    supplierReadable: References | undefined = readable,
  ) =>
    issues(
      (await supplierDraft(draft, supplierReadable ? { supplierReadable } : {}))
        .result,
    );
  assert.match(
    await refused(supplier(ns + 'entity.custom_retired_supplier')),
    /not a supplier type you can use/u,
  );
  assert.match(
    await refused(
      supplier(location),
      withoutReceipt.filter((t) => t.target !== location),
    ),
    /not a supplier type you can use/u,
  );
  assert.match(
    issues((await supplierDraft(supplier(party))).result),
    /no supplier settlement can be set up here/u,
  );
  assert.match(
    await refused(supplier(party, { paymentPrefix: 'SB' })),
    /two different number prefixes/u,
  );
  assert.match(
    await refused(supplier(party, { prefix: 'sb' })),
    /number prefixes in capitals/u,
  );
  assert.match(
    await refused(supplier(party, { label: ' '.repeat(80) + 'A' })),
    /exactly kind, target/u,
  );
  assert.match(
    await refused(supplier(party, { stock: 'receive' })),
    /exactly kind, target/u,
  );
  const { applicationLabel: _dropped, ...short } = supplier(party).selection;
  void _dropped;
  assert.match(
    await refused({ kind: 'changeSet', selection: short }),
    /exactly kind, target/u,
  );
  assert.match(
    await refused({
      ...supplier(party),
      patches: [{ kind: 'declareOpenItem' }],
    }),
    /only kind and selection/u,
  );
});

test('refund and supplier selections are offered together and each drafts its own change', async () => {
  const both = { supplierReadable: readable, refundReadable: readable };
  const { seen } = await supplierDraft(supplier(party), both);
  assert.deepEqual(Object.keys(offeredSelections(seen[1]!)).toSorted(), [
    'customerCreditRefund',
    'supplierSettlement',
  ]);
  const ai = preparePatchForRecording(
    parsedPatch((await supplierDraft(supplier(party), both)).result),
  );
  assert.deepEqual(ai, manualSupplier(party));
  const refund = preparePatchForRecording(
    parsedPatch((await supplierDraft(selection(receipt), both)).result),
  );
  assert.deepEqual(refund, recorded(staffChange(receipt)));
  // One selection carries one kind: a supplier term on a refund is refused.
  assert.match(
    issues(
      (await supplierDraft(selection(receipt, { paymentPrefix: 'SP' }), both))
        .result,
    ),
    /Choose the credit, the two names and the number prefix/u,
  );
});
