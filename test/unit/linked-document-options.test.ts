/**
 * OWNER-REPAIR-1: the three boxes of the signed-in Builder's "New record with
 * lines": opening needs an approval, the cost of taken stock is recorded on
 * the record, people clock in and out on it. Each reuses an existing change
 * member; the reviewer's replay rebuilds the whole change from the boxes and
 * refuses anything else. A job is an example only.
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  applyCustomizationPatches,
  composeStaffRole,
  staffRoleChoices,
  compileCustomizationCandidate,
  draftLinkedDocument,
  draftSettlement,
  linkedDocumentStock,
  matchesLinkedDocument,
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
  recordCostJournal,
  type CustomizationPatch,
  type LinkedDocumentChoice,
} from '../../packages/customization/src/index.js';
import {
  canonicalAuthoredProjection,
  parseNormalizedApplicationPackageJson,
} from '../../packages/canonical-model/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { baseWithArrivals } from '../helpers/line-stock-fixture.js';

type Row = Record<string, unknown>;
const ns = 'northstar.app:';
const authoredPath = resolve('apps/web/release/app.authored.json');
/** With the company's own deliveries: stock is taken at cost here. */
const base = baseWithArrivals() as Row;
const tip = parseCompiledApplication(
  readCompiledRelease('apps/web/release/app.compiled'),
).application;

/** A choice given as undefined is left out. */
type Over = { readonly [K in keyof LinkedDocumentChoice]?: unknown };
const choice = (over: Over = {}) =>
  ({
    linesLabel: 'Work lines',
    valueLabel: 'Quantity',
    columns: [{ label: 'Charge', format: 'money' }],
    headerReference: { target: ns + 'entity.party', label: 'Customer' },
    reference: { target: ns + 'entity.item', label: 'Product' },
    stock: 'demandAndTakeWithCost',
    invoice: { label: 'Customer bill', amountLabel: 'Charge', prefix: 'CB' },
    ...over,
  }) as LinkedDocumentChoice;
const ALL = {
  openApproval: true,
  recordCost: true,
  timeEntries: true,
} as const;
const draft = (over: Over, on = base, name = 'Jobs') =>
  draftLinkedDocument(
    on,
    ns + 'entity.location',
    name,
    'exactDecimal',
    choice(over),
  ) as { kind: string; patches: Row[] } | null;
const parsed = (change: unknown) => {
  const result = parseCustomizationPatch(change);
  assert.equal(result.status, 'parsed', JSON.stringify(result));
  return (result as { patch: CustomizationPatch }).patch;
};
const compiled = (chain: readonly unknown[]) =>
  compileCustomizationCandidate({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      'northstar.app:package.application',
    ),
    base,
    chain: chain.map(parsed),
    parent: tip,
    sandbox: {
      kind: 'processIsolatedCompile',
      heapLimitBytes: 2 * 1024 * 1024 * 1024,
      wallClockLimitMilliseconds: 120_000,
    },
  });
const PAID = {
  label: 'Customer bill',
  amountLabel: 'Charge',
  prefix: 'CB',
  receipt: {
    label: 'Customer receipt',
    prefix: 'RC',
    applicationLabel: 'Payment allocation',
  },
} as const;
/** Not drafted at all, or drafted and refused when applied. */
const isRefused = (change: unknown) => {
  if (!change) return true;
  const result = parseCustomizationPatch(change);
  return (
    result.status !== 'parsed' ||
    applyCustomizationPatches(base, [result.patch], undefined, true).status !==
      'applied'
  );
};
const kindsOf = (change: { patches: Row[] } | null) =>
  change?.patches.map((member) => member.kind);
/** What the drafting service stores: recorded, then pinned to the release. */
const stored = (change: unknown) => {
  const result = compiled([change]);
  assert.equal(result.status, 'compiled', JSON.stringify(result));
  return pinCompiledPostings(
    preparePatchForRecording(parsed(change)),
    parseNormalizedApplicationPackageJson(
      (result as unknown as { normalizedDefinitionBytes: Uint8Array })
        .normalizedDefinitionBytes,
    ),
  ) as unknown as { patches: Row[] };
};
const parentOf = () =>
  canonicalAuthoredProjection(
    parseNormalizedApplicationPackageJson(tip.normalizedDefinitionBytes),
  );

test('no box changes nothing; each box adds only its own members', () => {
  const plain = draft({})!;
  const added = (over: Over) => {
    const left = [...kindsOf(plain)!];
    return kindsOf(draft(over))!.filter((kind) => {
      const at = left.indexOf(kind);
      if (at < 0) return true;
      left.splice(at, 1);
      return false;
    });
  };
  assert.deepEqual(added({ openApproval: true }), ['requireApproval']);
  assert.deepEqual(added({ recordCost: true }), ['declareJournalCostObject']);
  assert.deepEqual(added({ timeEntries: true }), [
    'addTimeEntries',
    'setTimeClockRules',
  ]);
  const take = (over: Over) =>
    draft(over)!.patches.find((m) => m.kind === 'declareLineStock')!;
  assert.deepEqual(take({}).take, { when: 'button' });
  // Nothing leaves stock before the approval: Take works only while Open.
  assert.deepEqual(take({ openApproval: true }).take, {
    when: 'button',
    inStates: [ns + 'state.custom_jobs_open'],
  });
  assert.equal(take({}).costObjectLink, undefined);
  assert.equal(take({ recordCost: true }).costObjectLink, 'record');
});

test('every box alone and all together compile and are rebuilt by the reviewer’s replay', () => {
  const parent = parentOf();
  for (const boxes of [
    { openApproval: true },
    { recordCost: true },
    { timeEntries: true },
    ALL,
    { ...ALL, stockLimitLabel: 'Batch size' },
    { ...ALL, invoice: undefined },
    { invoice: PAID },
    { ...ALL, invoice: PAID },
  ] as const) {
    const change = draft(boxes);
    assert.ok(change, JSON.stringify(boxes));
    const saved = stored(change);
    assert.ok(
      matchesLinkedDocument(parent, saved),
      'the replay did not rebuild ' + JSON.stringify(boxes),
    );
  }
});

test('the replay refuses a stored change that says less or other than its boxes', () => {
  const parent = parentOf();
  const saved = stored(draft(ALL));
  const altered = (edit: (patches: Row[]) => Row[]) => ({
    ...saved,
    patches: edit(structuredClone(saved.patches)),
  });
  const change = (kind: string, over: Row) =>
    altered((all) => all.map((m) => (m.kind === kind ? { ...m, ...over } : m)));
  assert.ok(matchesLinkedDocument(parent, saved));
  for (const [what, tampered] of Object.entries({
    // The approval taken out while Take keeps its step, and the reverse.
    'no approval': altered((all) =>
      all.filter((m) => m.kind !== 'requireApproval'),
    ),
    'take before the approval': change('declareLineStock', {
      take: { when: 'button' },
    }),
    'the asker may approve': change('requireApproval', {
      requesterMayDecide: true,
    }),
    'another action approved': change('requireApproval', { action: 'Close' }),
    'cost on no record': change('declareLineStock', {
      costObjectLink: undefined,
    }),
    'cost for another type': change('declareJournalCostObject', {
      entityId: ns + 'entity.location',
    }),
    'time rules left out': altered((all) =>
      all.filter((m) => m.kind !== 'setTimeClockRules'),
    ),
  }))
    assert.equal(
      matchesLinkedDocument(parent, JSON.parse(JSON.stringify(tampered))),
      false,
      what + ' was rebuilt as reviewed',
    );
});

test('the payment comes with the invoice exactly as a later payment design adds it', () => {
  const plain = draft({ invoice: { ...PAID, receipt: undefined } });
  const together = draft({ invoice: PAID });
  assert.ok(plain && together);
  const withInvoice = applyCustomizationPatches(
    base,
    [preparePatchForRecording(parsed(plain))],
    undefined,
    true,
  );
  assert.equal(withInvoice.status, 'applied');
  const later = draftSettlement(
    (withInvoice as unknown as { authored: Row }).authored,
    PAID.receipt.label,
    {
      target: ns + 'entity.custom_customer_bill',
      applicationLabel: PAID.receipt.applicationLabel,
      prefix: PAID.receipt.prefix,
    },
  );
  assert.deepEqual(together.patches, [...plain.patches, ...later!.patches]);
  for (const receipt of [
    // The invoice's own prefix, its own name, one name for both records.
    { ...PAID.receipt, prefix: 'CB' },
    { ...PAID.receipt, label: 'Customer bill' },
    { ...PAID.receipt, applicationLabel: 'Customer receipt' },
    { ...PAID.receipt, label: '' },
    { ...PAID.receipt, extra: true },
  ])
    assert.ok(
      isRefused(draft({ invoice: { ...PAID, receipt } })),
      JSON.stringify(receipt) + ' was accepted',
    );
});

test('the stock choices stay offered whichever box is ticked first', () => {
  const plain = { stock: undefined, invoice: undefined };
  for (const boxes of [plain, { ...plain, timeEntries: true as const }]) {
    const change = parsed(draft(boxes));
    const applied = applyCustomizationPatches(base, [change], undefined, true);
    assert.equal(applied.status, 'applied');
    assert.ok(
      linkedDocumentStock(
        (applied as unknown as { authored: Row }).authored,
        change,
      ),
      'no stock action is offered for ' + JSON.stringify(boxes),
    );
  }
});

test('a box that does not fit is refused, never dropped', () => {
  // Nothing opens, so nothing can wait for an approval to open.
  assert.equal(
    draft({ openApproval: true, stock: true, invoice: undefined }),
    null,
  );
  assert.equal(
    draft({ recordCost: true, stock: 'demandAndTake' }),
    null,
    'a take without cost has no cost to record',
  );
  for (const box of ['openApproval', 'recordCost', 'timeEntries'])
    assert.equal(draft({ [box]: false }), null, box + ': false');
  // A plan without a take can still need an approval, and any record time.
  assert.ok(
    kindsOf(draft({ openApproval: true, stock: 'demand', invoice: undefined })),
  );
  assert.ok(
    kindsOf(
      draft({ timeEntries: true, stock: undefined, invoice: undefined }),
    )?.includes('addTimeEntries'),
  );
});

test('a second record type clocks time under the same rules and collects its own costs', () => {
  const first = applyCustomizationPatches(
    base,
    [parsed(draft(ALL))],
    undefined,
    true,
  );
  assert.equal(first.status, 'applied');
  const next = (first as unknown as { authored: Row }).authored;
  assert.ok(recordCostJournal(base));
  assert.equal(recordCostJournal(next), undefined);
  const invoice = { label: 'Visit bill', amountLabel: 'Charge', prefix: 'VB' };
  const costed = draft({ recordCost: true, invoice }, next, 'Visits')!;
  assert.deepEqual(
    costed.patches.find((m) => m.kind === 'declareJournalCostObject'),
    {
      kind: 'declareJournalCostObject',
      entityId: ns + 'entity.custom_visits',
    },
    'the second type took the journal of the first',
  );
  assert.equal(
    costed.patches.find((m) => m.kind === 'declareLineStock')!.costObjectLink,
    'record',
  );
  assert.equal(compiled([draft(ALL), costed]).status, 'compiled');
  const second = draft(
    { openApproval: true, timeEntries: true, invoice },
    next,
    'Visits',
  );
  assert.deepEqual(
    kindsOf(second)?.filter((kind) => /Time/u.test(String(kind))),
    ['addTimeEntries'],
    'the second type set the company’s time rules again',
  );
  assert.equal(compiled([draft(ALL), second]).status, 'compiled');
});

test('the role screen names the record of a permission two records share', () => {
  const applied = compiled([draft(ALL)]);
  assert.equal(applied.status, 'compiled');
  const definition = parseNormalizedApplicationPackageJson(
    (applied as unknown as { normalizedDefinitionBytes: Uint8Array })
      .normalizedDefinitionBytes,
  );
  const held = new Set<string>(
    definition.permissions.map((permission) => permission.permissionId),
  );
  const choices = staffRoleChoices(definition, held);
  const words = new Map<string, string>(
    choices.map((c) => [c.permissionId, c.label]),
  );
  const own = [...words].filter(([id]) => id.includes('.custom_'));
  assert.equal(
    new Set(own.map(([, label]) => label)).size,
    own.length,
    'two permissions of owner-built records read the same: ' +
      JSON.stringify(own.map(([, label]) => label)),
  );
  assert.equal(
    words.get(ns + 'permission.custom_jobs_clock'),
    'Clock in on Jobs',
  );
  // The terms a reviewer reads use the same words as the boxes.
  const id = own[0]![0];
  const role = composeStaffRole(definition, held, {
    label: 'Bench hand',
    permissionIds: [id],
  });
  assert.equal(role.status, 'proposed');
  assert.deepEqual(
    (role as { terms: { permissions: unknown } }).terms.permissions,
    [{ permissionId: id, label: words.get(id) }],
  );
});
