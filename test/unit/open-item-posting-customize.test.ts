import { withoutCapabilityMoves } from '../helpers/without-capability-moves.js';
import { withoutCommerceReaders } from '../helpers/without-stated-total.js';
import {
  manualRepairDefinition,
  UNIT,
} from '../helpers/ledger-cost-object-fixture.js';
import {
  COST_OBJECT_QUERY_READER,
  COST_OBJECT_OPERATION_READER,
} from '../../packages/canonical-model/src/ledger-cost-object.js';
import { RECORD_INQUIRY_QUERY_READER } from '../../packages/canonical-model/src/read-model-dependencies.js';

import { hostedCaptureAmount } from '../../packages/runtime/src/hosted-card.js';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { FakeHostedCardProvider } from '../../packages/postgres-provider/src/hosted-card-provider.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import * as customization from '../../packages/customization/src/index.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import { postingRoleLabel } from '../../packages/customization/src/open-item-posting.js';
import {
  normalizeApplicationPackage,
  bindOpenItems,
} from '../../packages/canonical-model/src/index.js';
import { describeDrafterKind } from '../../packages/customization/src/ai-draft-kinds.js';
import { patchFromForm } from '../../apps/web/src/customize-screen.js';
import { choosesKinds, kindChoice } from '../helpers/drafting-kind-choice.js';
import {
  NOTE,
  RECEIPT,
  ISSUE_RECEIPT,
  CREDIT,
  ISSUE_NOTE,
  APPLY,
  openItemAuthored,
  compileOpenItems,
  type Authored,
} from '../helpers/open-item-fixture.js';
import { OPEN_ITEM_POSTING_CASES } from '../agent/build-eval-cases.js';
const role = (name: string) => 'northstar.ledger:role.' + name;
const base = openItemAuthored({ posting: [] });
const choice = (
  entity = NOTE,
  def = 'revenue',
  allowed = [def],
  lines = false,
) => ({
  kind: 'declareOpenItemPosting',
  entity,
  defaultRoleId: role(def),
  allowedRoleIds: allowed.map(role),
  lineChoosesAccount: lines,
});
const parse = customization.CustomizationPatchSchema.parse;
function apply(authored: Authored, ...input: unknown[]) {
  return customization.applyCustomizationPatches(
    authored,
    input.map((i) => parse(i)),
  );
}
function accepted(authored: Authored, ...input: unknown[]): Authored {
  const result = apply(authored, ...input);
  assert.equal(
    result.status,
    'applied',
    JSON.stringify(result.status === 'applied' ? null : result),
  );
  return result.authored as Authored;
}
function rules(authored: Authored) {
  return authored.openItemPostings as {
    id: string;
    openItemEntityId: string;
    counterRole: {
      defaultRoleId: string;
      allowedRoleIds: string[];
      lineRoleFieldId?: string;
    };
  }[];
}
test('posting role offers follow direction, side and lines', () => {
  const targets = customization.customizationTargets(
    base.authored as never,
  ).postingTargets!;
  assert.deepEqual(
    targets.find((t) => t.entityId === RECEIPT)?.roleIds,
    [role('cash'), role('undeposited_funds')],
    'receipt offered an income role',
  );
  for (const entity of [NOTE, CREDIT])
    assert.deepEqual(
      targets.find((t) => t.entityId === entity)?.roleIds,
      ['revenue', 'other_income', 'discounts_given'].map(role),
    );
  assert.equal(
    apply(base.authored, choice(RECEIPT)).status,
    'refused',
    'receipt accepted an income role',
  );
  const bills = openItemAuthored({ tax: 'payable', posting: [] }).authored;
  const billTargets = customization.customizationTargets(
    bills as never,
  ).postingTargets!;
  assert.deepEqual(
    billTargets.find((t) => t.entityId === NOTE)?.roleIds,
    [
      'expense',
      'other_expense',
      'prepaid_expense',
      'fixed_asset',
      'bank_fees',
    ].map(role),
  );
  assert.deepEqual(billTargets.find((t) => t.entityId === RECEIPT)?.roleIds, [
    role('cash'),
  ]);
  for (const role of [
    'receivable',
    'payable',
    'tax_payable',
    'tax_recoverable',
    'inventory_asset',
    'cost_of_sales',
    'deferred_revenue',
    'owner_equity',
    'retained_earnings',
    'rounding_difference',
    'currency_clearing',
    'opening_balance',
    'loan',
  ])
    assert.throws(() => parse(choice(NOTE, role)));
  assert.throws(() => parse({ ...choice(), amount: 'subtotal plus lines' }));
  assert.match(
    describeDrafterKind('declareOpenItemPosting'),
    /undeposited_funds/u,
  );
});
test('a line choice needs at least two roles and a fixed posting admits only its default', () => {
  for (const change of [
    choice(NOTE, 'revenue', ['revenue', 'other_income']),
    choice(NOTE, 'revenue', ['revenue'], true),
    choice(NOTE, 'revenue', ['other_income']),
    choice(NOTE, 'revenue', ['revenue', 'revenue'], true),
    choice(RECEIPT, 'cash', ['cash', 'undeposited_funds'], true),
  ]) {
    assert.equal(
      apply(base.authored, change).status,
      'refused',
      'unused or ambiguous roles were accepted',
    );
  }
  const changed = accepted(
    base.authored,
    choice(NOTE, 'revenue', ['other_income', 'revenue'], true),
  );
  const editorChoices = changed.surfaces
    .flatMap((s: Authored) => s.documentEditor?.lineFields ?? [])
    .find(
      (f: Authored) =>
        f.fieldId === rules(changed)[0]!.counterRole.lineRoleFieldId,
    );
  assert.deepEqual(editorChoices?.presentation, {
    kind: 'choice',
    options: [
      { value: role('other_income'), label: 'Other income' },
      { value: role('revenue'), label: 'Revenue' },
    ],
  });
  assert.equal(
    rules(changed)[0]!.counterRole.lineRoleFieldId,
    'northstar.app:field.custom_fee_note_lines_posting_role',
  );
  const duplicate = apply(changed, choice());
  assert.equal(duplicate.status, 'refused');
  const bound = bindOpenItems(normalizeApplicationPackage(changed));
  assert.equal(bound.status, 'bound', JSON.stringify(bound));
  const rendered = customization.renderReleaseDiff({
    from: base.authored as never,
    to: changed as never,
    diff: { changes: [] } as never,
    storage: [],
  });
  assert.match(rendered.text, /Fee note posts to Revenue.*Other income/i);
  assert.equal(
    postingRoleLabel(role('undeposited_funds')),
    'Undeposited funds',
  );
  assert.deepEqual(
    patchFromForm({
      kind: 'declareOpenItemPosting',
      entity: NOTE,
      defaultRoleId: role('revenue'),
      lineChoosesAccount: 'on',
      ['role:' + role('other_income')]: 'on',
    }),
    choice(NOTE, 'revenue', ['revenue', 'other_income'], true),
  );
});
test('retiring and redeclaring different counter roles preserves ledger rule identity', () => {
  const first = rules(accepted(base.authored, choice()))[0]!;
  const second = rules(
    accepted(base.authored, choice(NOTE, 'other_income')),
  )[0]!;
  assert.notEqual(
    first.id,
    second.id,
    'different choices reused a posting rule ID',
  );
  const lined = choice(NOTE, 'revenue', ['other_income', 'revenue'], true);
  const pinned = customization.preparePatchForRecording(
    parse(lined),
    base.authored,
  );
  assert.equal(pinned.kind, 'declareOpenItemPosting');
  if (pinned.kind !== 'declareOpenItemPosting') assert.fail();
  const row = rules(accepted(base.authored, pinned))[0]!;
  assert.equal(pinned.shape?.ruleId, row.id);
  assert.equal(pinned.shape?.lineRoleFieldId, row.counterRole.lineRoleFieldId);
  assert.equal(
    row.id,
    rules(
      accepted(base.authored, {
        ...lined,
        allowedRoleIds: [...lined.allowedRoleIds].reverse(),
      }),
    )[0]!.id,
  );
});
test('posting replay pins the side of the stable target', () => {
  const pinned = customization.preparePatchForRecording(
    parse(choice()),
    base.authored,
  );
  const flipped = structuredClone(base.authored);
  flipped.openItems.find((i: Authored) => i.entityId === NOTE).side = 'credit';
  const result = apply(flipped, pinned);
  assert.equal(result.status, 'refused', 'replay accepted a change of side');
  assert.match(result.message, new RegExp(NOTE));
});
test('fields and a relabelled list compile with the posting active and after rollback', () => {
  const field = {
    kind: 'addField',
    entity: NOTE,
    field: { label: 'Reference detail', type: 'text' },
    screens: 'record',
  };
  const list = base.authored.surfaces.find(
    (s: Authored) =>
      s.surfaceId === 'northstar.app:surface.custom_fee_note_list',
  );
  const first = list.list.columns[0].field;
  const arrange = {
    kind: 'arrangeLayout',
    surface: list.surfaceId,
    order: [],
    hide: [],
    relabel: [{ field: first, label: 'Document' }],
  };
  const moved = structuredClone(base.authored);
  moved.entities.find((e: Authored) => e.entityId === NOTE).label =
    'Rental invoice';
  const pin = customization.preparePatchForRecording(
    parse(choice(NOTE, 'revenue', ['revenue', 'other_income'], true)),
    base.authored,
  );
  for (const chain of [[pin], []]) {
    // Rolling back retires a patch by restoring the earlier active chain.
    const change = parse({
      kind: 'changeSet',
      patches: [...chain, field, arrange],
    });
    const replayed = replayCustomizationPatches(
      moved,
      [change],
      [
        {
          parent: base.authored,
          patchId: 'field-and-layout',
          differentBase: true,
        },
      ],
    );
    assert.ok(
      replayed.status === 'applied',
      JSON.stringify(replayed.status === 'applied' ? null : replayed),
    );
    const patched = replayed.authored as Authored;
    assert.ok(
      patched.fields.some(
        (f: Authored) =>
          f.entity.targetId === NOTE && f.label === 'Reference detail',
      ),
    );
    assert.equal(
      patched.surfaces
        .find((s: Authored) => s.surfaceId === list.surfaceId)
        .list.columns.find((c: Authored) => c.field === first).label,
      'Document',
    );
    const compiled = compileOpenItems(patched, base.bindings);
    assert.equal(
      compiled.status,
      'compiled',
      JSON.stringify(
        compiled.status === 'compiled' ? null : compiled.diagnostics,
      ),
    );
    const bound = bindOpenItems(normalizeApplicationPackage(patched));
    assert.ok(bound.status === 'bound');
    const op = bound.binding.operations.get(ISSUE_NOTE);
    assert.equal(
      op?.bindingVersion,
      chain.length ? 'openItem.issue/v2' : 'openItem.issue/v1',
    );
  }
});

test('the posting drafter handles the seven AI-BUILD-1 requests on their issuing types', async () => {
  const answers: Record<string, unknown> = {
    IP01: choice(NOTE, 'revenue'),
    IP02: choice(RECEIPT, 'undeposited_funds'),
    IP03: choice(NOTE, 'expense'),
  };
  assert.deepEqual(
    OPEN_ITEM_POSTING_CASES.map((c) => c.id),
    ['IP01', 'IP02', 'IP03', 'IP04', 'IP05', 'IP06', 'IP07'],
  );
  for (const c of OPEN_ITEM_POSTING_CASES) {
    const { authored } = openItemAuthored({
      posting: c.issueFixture === 'posted' ? ['fee_note'] : [],
      ...(c.issueFixture === 'payable' && { tax: 'payable' }),
    });
    const definition = normalizeApplicationPackage(authored);
    const targets = customization.customizationTargets(definition);
    const input = answers[c.id] ?? {
      kind: 'unsupported',
      missingCapability:
        'This posting is outside the permitted counter roles or amount rule.',
    };
    const drafted = await customization.draftPatchFromRequest(
      {
        modelId: 'scripted',
        next: async (request) => {
          if (choosesKinds(request))
            return kindChoice([{ kind: 'declareOpenItemPosting' }]);
          return {
            text: '',
            toolCalls: [
              { id: c.id, name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
            ],
          };
        },
      },
      c.request,
      targets,
      { definition: definition as unknown as Authored },
    );
    if (c.expect.outcome === 'unsupported') {
      assert.equal(drafted.status, 'unsupported', c.id);
      continue;
    }
    assert.ok(
      c.expect.outcome === 'openItemPosting' && drafted.status === 'parsed',
      `${c.id}: ${JSON.stringify(drafted)}`,
    );
    const bound = bindOpenItems(
      normalizeApplicationPackage(accepted(authored, drafted.patch)),
    );
    assert.ok(bound.status === 'bound');
    const entity = 'northstar.app:entity.' + c.expect.entity;
    const issue = [...bound.binding.operations.values()].find(
      (op) =>
        op.bindingVersion === 'openItem.issue/v2' &&
        op.item.entityId === entity,
    );
    assert.ok(issue?.bindingVersion === 'openItem.issue/v2', c.id);
    assert.deepEqual(issue.item.posting?.counterRole, {
      defaultRoleId: role(c.expect.role),
      allowedRoleIds: [role(c.expect.role)],
    });
    if (c.expect.taxDirection)
      assert.equal(issue.tax?.direction, c.expect.taxDirection);
  }
});

test('manual journal cost-object declaration compiles the scoped read and raises both readers', () => {
  for (const scope of ['header', 'line'] as const) {
    const fixture = manualRepairDefinition(scope);
    const authored = withoutCapabilityMoves(
      withoutCommerceReaders(fixture.authored),
    );
    const { bindings } = fixture;
    const withoutInquiries = {
      ...authored,
      queries: (authored.queries as Authored[]).filter(
        (query) => !query.readModel?.queries?.inquiryOwner,
      ),
    };
    for (const [definition, queryFloor] of [
      [withoutInquiries, COST_OBJECT_QUERY_READER],
      [authored, RECORD_INQUIRY_QUERY_READER],
    ] as const) {
      const compiled = compileOpenItems(definition, bindings);
      assert.equal(
        compiled.status,
        'compiled',
        JSON.stringify(compiled.status === 'failed' && compiled.diagnostics),
      );
      const readers = compiled.bundle.releaseManifest.projections;
      for (const [family, floor] of [
        ['query-catalog', queryFloor],
        ['operation-catalog', COST_OBJECT_OPERATION_READER],
      ] as const)
        assert.equal(
          readers.find((r) => r.familyId.endsWith('.' + family))
            ?.requiredRuntimeCapability.minimumVersion,
          floor,
        );
    }
    const shared = structuredClone(authored) as Authored;
    shared.entities.find(
      (e: Authored) => e.entityId === UNIT,
    ).companyOwnership = 'tenantShared';
    assert.equal(compileOpenItems(shared, bindings).status, 'failed');
  }
});

test('hosted collection pins the released credit, debit, application and exact reads', () => {
  const { authored } = openItemAuthored({
    posting: true,
    hostedCollection: true,
  });
  const bound = bindOpenItems(normalizeApplicationPackage(authored));
  assert.equal(bound.status, 'bound', JSON.stringify(bound));
  const apply = bound.binding.operations.get(APPLY);
  assert.ok(
    apply?.bindingVersion === 'openItem.apply/v1' && apply.cardCollection,
  );
  assert.equal(apply.source.entityId, RECEIPT);
  assert.equal(apply.target.entityId, NOTE);
  const wrong = structuredClone(authored);
  wrong.cardCollections[0].receiptEntityId = CREDIT;
  assert.equal(
    bindOpenItems(normalizeApplicationPackage(wrong)).status,
    'refused',
    'wrong credit endpoint accepted',
  );
  authored.openItemPostings.find(
    (r: Authored) => r.openItemEntityId === RECEIPT,
  ).counterRole = {
    defaultRoleId: role('cash'),
    allowedRoleIds: [role('cash')],
  };
  assert.equal(
    bindOpenItems(normalizeApplicationPackage(authored)).status,
    'refused',
    'non-clearing receipt accepted',
  );
});

test('one hosted collection binder resolves five businesses by their declared record and operation IDs', () => {
  const { authored } = openItemAuthored({
    posting: true,
    hostedCollection: true,
  });
  for (const prefix of [
    'repair',
    'distribution',
    'fabrication',
    'freight',
    'field_service',
  ]) {
    const rename = (value: string) =>
      value
        .replaceAll('custom_fee_note', prefix + '_charge')
        .replaceAll('custom_receipt', prefix + '_tender');
    const definition = normalizeApplicationPackage(
      JSON.parse(rename(JSON.stringify(authored))),
    );
    const result = bindOpenItems(definition);
    assert.equal(
      result.status,
      'bound',
      prefix + ': ' + JSON.stringify(result),
    );
    const operation = result.binding.operations.get(rename(APPLY));
    assert.ok(
      operation?.bindingVersion === 'openItem.apply/v1' &&
        operation.cardCollection,
    );
    assert.deepEqual(
      [operation.source.entityId, operation.target.entityId],
      [rename(RECEIPT), rename(NOTE)],
    );
    assert.equal(operation.cardCollection.receiptIssue, rename(ISSUE_RECEIPT));
  }
});

test('delayed dispatch preserves the reviewed absolute checkout expiry', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'hosted-expiry-'));
  let now = Date.now();
  const provider = new FakeHostedCardProvider(directory, () => now);
  const request = {
    merchant: randomUUID(),
    occurrence: randomUUID(),
    providerKey: randomUUID(),
    minor: 16800,
    currency: 'CAD' as const,
    expires: now + 23 * 3600_000,
  };
  try {
    now += 10 * 3600_000;
    const accepted = await provider.create(request);
    const path = await provider.reveal(request.merchant, accepted.session);
    now = request.expires;
    await assert.rejects(
      provider.pay(path.split('/').at(-1)!, request.merchant),
      /card.checkoutExpired/u,
      'late dispatch extended the payable window',
    );
    await assert.rejects(
      provider.create({
        ...request,
        occurrence: randomUUID(),
        providerKey: randomUUID(),
      }),
      /card.checkoutExpired/u,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

for (const [currency, scale, expected] of [
  ['JPY', 0, 'JPY 16800'],
  ['CAD', 2, 'CAD 168.00'],
  ['ALL', 2, 'ALL 168.00'],
  ['KWD', 3, 'KWD 16.800'],
] as const) {
  test(`hosted amount uses the money exponent for ${currency} independently of locale data`, (t) => {
    // Retail display precision can differ from the accounting exponent (ALL).
    t.mock.method(Intl, 'NumberFormat', function () {
      return {
        resolvedOptions: () => ({ maximumFractionDigits: scale === 0 ? 2 : 0 }),
      };
    });
    assert.equal(hostedCaptureAmount(currency, '16800', scale), expected);
  });
}

test('captured amounts below one major unit and unknown units stay explicit', () => {
  assert.equal(hostedCaptureAmount('KWD', '12', 3), 'KWD 0.012');
  assert.equal(
    hostedCaptureAmount('ZZZ', '16800', null),
    'ZZZ 16800 minor units',
  );
});
