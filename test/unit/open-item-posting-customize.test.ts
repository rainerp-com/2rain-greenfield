import assert from 'node:assert/strict';
import test from 'node:test';
import * as customization from '../../packages/customization/src/index.js';
import { postingRoleLabel } from '../../packages/customization/src/open-item-posting.js';
import {
  normalizeApplicationPackage,
  bindOpenItems,
} from '../../packages/canonical-model/src/index.js';
import { describeDrafterKind } from '../../packages/customization/src/ai-draft-kinds.js';
import { patchFromForm } from '../../apps/web/src/customize-screen.js';
import {
  NOTE,
  RECEIPT,
  CREDIT,
  ISSUE_NOTE,
  openItemAuthored,
  compileOpenItems,
  type Authored,
} from '../helpers/open-item-fixture.js';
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
    const patched = accepted(moved, ...chain, field, arrange);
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
