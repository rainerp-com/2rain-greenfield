import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
} from '../../apps/web/src/surface-contract.js';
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
  compileInSandbox,
  parseSerializedRelease,
  serializeRelease,
  type CustomizationPatch,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  CURRENT_POLICY_DECISION_VERSION,
  REQUEST_RUNTIME_PROJECTION_FAMILIES,
  type LoadedRequestRuntimeDefinition,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';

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
const shipped = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Json;
const invoicing = draftLinkedDocument(
  shipped,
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
);
const invoiced = apply(shipped, invoicing);
const receiving = draftCustomerReceipt(invoiced, 'Customer receipt', {
  target: ns + 'entity.custom_customer_bill',
  prefix: 'RC',
  applicationLabel: 'Payment allocation',
});
const base = apply(invoiced, receiving);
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
      // Released, not voided: its own line, not money still held.
      [30005n, false, false],
      [30005n, false, true],
    ],
    'a released hold still counts, or a draft does',
  );
  // Released in part: each part is counted once, as what it is.
  assert.deepEqual(
    heldMoneyRows(item, [row(item.states.partiallySettled, '100.05')])?.map(
      ({ units, held, funded }) => [units, held, funded],
    ),
    [
      [20000n, true, true],
      [10005n, false, false],
    ],
  );
  // OWNER-DEPOSIT-1: the same rows warn on a move's confirmation page.
  assert.match(
    heldMoneyWarning(heldMoneyRows(item, [row(settled, '0')])) ?? '',
    /^Still booked as held for this record and owed back: CAD 300\.05\./u,
    'a record closes without a word about the money it holds',
  );
  assert.match(
    heldMoneyWarning(null) ?? '',
    /could not be shown/u,
    'unreadable holds are passed over in silence',
  );
  assert.match(
    heldMoneyWarning(heldMoneyRows(item, [row(open, '300.05')])) ?? '',
    /^Still booked as held for this record and owed back: CAD 300\.05\. .* first void the hold/u,
    'released money still booked as held is passed over in silence',
  );
  assert.equal(
    heldMoneyWarning(heldMoneyRows(item, [row(item.states.void, '0')])),
    undefined,
  );
  assert.equal(heldMoneyRows(item, [row(settled, null)]), null);
  assert.equal(heldMoneyRows(item, [row('other', '0')]), null);
});

/** A view over the release the owner's changes compile to (no database). */
async function releasedView(
  chain: readonly CustomizationPatch[],
): Promise<RequestRuntimeView> {
  const path = resolve('apps/web/release/app.authored.json');
  const result = await compileInSandbox({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      path,
      'northstar.app:package.application',
    ),
    base: shipped,
    chain,
    tip: serializeRelease(
      parseCompiledApplication(
        readCompiledRelease(resolve('apps/web/release/app.compiled')),
      ).application,
    ),
  });
  assert.ok(result.status === 'compiled', JSON.stringify(result).slice(0, 600));
  const { bundle } = parseSerializedRelease(
    result.steps.at(-1)!.release,
  ).compiled;
  const parsed = (hash: string) =>
    JSON.parse(
      Buffer.from(
        bundle.artifacts.find((a) => a.contentHash === hash)!.canonicalBytes,
      ).toString('utf8'),
    ) as { chunks: { contentHash: string }[] };
  const projection = (familyId: string) => {
    const reference = bundle.releaseManifest.projections.find(
      (p) => p.familyId === familyId,
    )!;
    const chunk = parsed(reference.artifactRoot).chunks[0]!.contentHash;
    return { ...reference, payload: parsed(chunk) };
  };
  const identity = Object.freeze({
    environmentId: 'c2000000-0000-4000-8000-000000000002',
    principalId: 'c3000000-0000-4000-8000-000000000003',
    tenantId: 'c1000000-0000-4000-8000-000000000001',
  });
  const definition = {
    environmentId: identity.environmentId,
    pointer: { fence: 1, pointerId: 'c7000000-0000-4000-8000-000000000007' },
    projections: Object.fromEntries(
      (['agent', 'catalog', 'operation', 'query', 'surface'] as const).map(
        (key) => [key, projection(REQUEST_RUNTIME_PROJECTION_FAMILIES[key])],
      ),
    ),
    release: {
      contentHash: 'b'.repeat(64),
      releaseId: 'c8000000-0000-4000-8000-000000000008',
    },
    tenantId: identity.tenantId,
  } as unknown as LoadedRequestRuntimeDefinition;
  let issued: RequestRuntimeView | undefined;
  await new AuthenticatedRequestRuntimeEntryAdapter(
    new AuthenticatedRequestEntryAdapter(async () => identity),
    { load: async () => definition },
    {
      authorize: async () => ({
        decision: 'DENY' as const,
        decisionVersion: CURRENT_POLICY_DECISION_VERSION,
        policyVersion: 'v',
      }),
      readCurrentVersion: async () => ({ policyVersion: 'v' }),
    },
  ).run({}, (view) => {
    issued = view;
  });
  return issued!;
}

test('a second link on the hold type never counts the same hold again', async () => {
  const drafted = draftCustomerCreditRefund(base, 'Held money', choice);
  assert.ok(drafted.status === 'drafted');
  const related = {
    kind: 'addLink',
    entity: hold,
    label: 'Related order',
    target: order,
    required: false,
  };
  const linked = apply(apply(base, drafted.change), related);
  const links = (linked.relations as Json[]).filter(
    (r) =>
      (r.sourceEntity as Json).targetId === hold &&
      (r.targetEntity as Json).targetId === order,
  );
  assert.equal(links.length, 2);
  const view = await releasedView(
    [invoicing, receiving, drafted.change, related].map(recorded),
  );
  const page = readCompiledSurfaceManifest(view).surfaces.find(
    (s) => s.surfaceId === ns + 'surface.custom_dispatch_orders_detail',
  );
  assert.ok(page);
  assert.deepEqual(
    readCompiledSurfaceDataBinding(view, page).heldMoney?.map(
      ({ item, relationId }) => [item.entityId, relationId],
    ),
    [[hold, ns + 'relation.custom_held_money_held_for']],
    'one hold is counted once per link',
  );
});
