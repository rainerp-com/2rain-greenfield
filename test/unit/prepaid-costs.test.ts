/**
 * PREPAID-SPREAD-1: a bill type that spreads costs over months, as Customize
 * declares it. The amounts, the months and the refusals in the books are proven
 * in test/postgres/prepaid-costs.test.ts.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { patchFromForm } from '../../apps/web/src/customize-screen.js';
import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import { renderSpreadEndChoice } from '../../apps/web/src/surface-runtime.js';
import {
  bindOpenItems,
  COST_SPREAD_OPERATION_READER,
  normalizeApplicationPackage,
  postingOperationReaderFloors,
  RECOGNITION_OPERATION_READER,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { describeDrafterKind } from '../../packages/customization/src/ai-draft-kinds.js';
import { postingRuleId } from '../../packages/customization/src/open-item-posting.js';
import {
  openedKinds,
  partWaits,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import {
  compileOpenItems,
  NOTE,
  openItemAuthored,
  RECEIPT,
  type Authored,
} from '../helpers/open-item-fixture.js';

const role = (name: string) => `northstar.ledger:role.${name}`;
const PREPAID = role('prepaid_expense');
const parse = customization.CustomizationPatchSchema.parse;
const choice = (spreadCosts?: string, entity = NOTE) => ({
  kind: 'declareOpenItemPosting' as const,
  entity,
  defaultRoleId: role('expense'),
  allowedRoleIds: [role('expense')],
  lineChoosesAccount: false,
  ...(spreadCosts ? { spreadCosts } : {}),
});
const bills = openItemAuthored({ payable: true, posting: [] });
const apply = (authored: Authored, input: unknown) =>
  customization.applyCustomizationPatches(authored, [parse(input)]);
const applied = (input: unknown): Authored => {
  const result = apply(bills.authored, input);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return (result as { authored: Authored }).authored;
};
const runLabels = (authored: Authored) =>
  [
    ...authored.operations.filter((o: Authored) =>
      o.operationId.endsWith('.bookkeeping_recognition_run'),
    ),
    ...authored.surfaces.flatMap((s: Authored) =>
      (s.composition?.actions ?? []).filter((a: Authored) =>
        a.actionId.endsWith('.bookkeeping_recognition_run'),
      ),
    ),
  ].map((one: Authored) => one.label);

test('a bill whose lines may be paid for several months: its fields, its rule and its words', () => {
  for (const holding of [PREPAID, role('other_current_asset')]) {
    const authored = applied(choice(holding));
    const line = (label: string) =>
      authored.fields.find(
        (f: Authored) =>
          f.entity.targetId === 'northstar.app:entity.custom_fee_note_lines' &&
          f.label === label,
      );
    assert.equal(line('Cost from')?.fieldType.kind, 'dateFieldType');
    assert.equal(line('Number of months')?.fieldType.kind, 'integerFieldType');
    const rule = authored.openItemPostings.find(
      (r: Authored) => r.openItemEntityId === NOTE,
    );
    assert.deepEqual(rule.counterRole.recognition, {
      startFieldId: line('Cost from').fieldId,
      periodsFieldId: line('Number of months').fieldId,
      holdingRoleId: holding,
    });
    assert.equal(
      bindOpenItems(normalizeApplicationPackage(authored)).status,
      'bound',
    );
    assert.equal(
      Math.max(...postingOperationReaderFloors(authored, 0)),
      COST_SPREAD_OPERATION_READER,
      'a runtime that cannot read the holding account would serve this release',
    );
    assert.deepEqual(runLabels(authored), [
      'Book the months that are due',
      'Book the months that are due',
    ]);
  }
  const authored = applied(choice(PREPAID));
  const compiled = compileOpenItems(authored, bills.bindings);
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(
      compiled.status === 'compiled' ? null : compiled.diagnostics,
    ),
  );
  const { text } = customization.renderReleaseDiff({
    from: bills.authored as never,
    to: authored as never,
    diff: { changes: [] } as never,
    storage: [],
  });
  assert.match(
    text,
    /Issuing the bill puts it on the company's Prepaid expense account/u,
  );
  assert.match(text, /Nobody books a share by itself/u);
  // 100.00 over 12 months is 8.33, 8.33 and 8.34, four times over.
  assert.match(
    text,
    /Where the amount does not divide evenly, some shares are one cent more than others; together they are the exact amount\./u,
  );
  assert.doesNotMatch(text, /last share|odd cent/u);
});

test('without the part a bill type, its rule and the company page keep their bytes', () => {
  const plain = applied(choice());
  assert.deepEqual(runLabels(plain), [
    'Recognize revenue',
    'Recognize revenue',
  ]);
  assert.ok(
    Math.max(...postingOperationReaderFloors(plain, 0)) <
      RECOGNITION_OPERATION_READER,
  );
  assert.equal(
    postingRuleId(choice()),
    postingRuleId({ ...choice(), spreadCosts: undefined }),
  );
  assert.notEqual(postingRuleId(choice(PREPAID)), postingRuleId(choice()));
});

test('it is refused where it has no meaning or could book a cost beside its schedule', () => {
  const invoices = openItemAuthored({ posting: [] }).authored;
  assert.equal(
    apply(invoices, {
      ...choice(PREPAID),
      defaultRoleId: role('revenue'),
      allowedRoleIds: [role('revenue')],
    }).status,
    'refused',
    'a customer invoice accepted costs over months',
  );
  assert.equal(
    apply(bills.authored, {
      ...choice(PREPAID),
      allowedRoleIds: [role('expense'), PREPAID],
      lineChoosesAccount: true,
    }).status,
    'refused',
    'a line could choose the account its months wait in',
  );
  for (const wrong of ['inventory_asset', 'cash', 'fixed_asset', 'expense'])
    assert.throws(() => parse(choice(role(wrong))), wrong);
  // The compiler holds the same, whoever wrote the release.
  const authored = applied(choice(PREPAID));
  const mutate = (change: (rule: Authored) => void) => {
    const next = structuredClone(authored);
    change(
      next.openItemPostings.find((r: Authored) => r.openItemEntityId === NOTE)
        .counterRole,
    );
    return bindOpenItems(normalizeApplicationPackage(next)).status;
  };
  assert.equal(
    mutate((r) => {
      r.allowedRoleIds = [...r.allowedRoleIds, PREPAID].sort();
    }),
    'refused',
  );
  assert.equal(
    mutate((r) => {
      delete r.recognition.holdingRoleId;
    }),
    'refused',
    'a bill deferred its cost as revenue',
  );
});

test('the form, the assistant and the offer share one choice', () => {
  assert.match(describeDrafterKind('declareOpenItemPosting'), /spreadCosts/u);
  const form = {
    kind: 'declareOpenItemPosting',
    entity: NOTE,
    defaultRoleId: role('expense'),
  };
  assert.deepEqual(
    patchFromForm({ ...form, spreadCosts: PREPAID }),
    choice(PREPAID),
  );
  assert.deepEqual(patchFromForm({ ...form, spreadCosts: '' }), choice());
  const offered = customization.customizationTargets(
    bills.authored as never,
  ).postingTargets!;
  assert.equal(offered.find((t) => t.entityId === NOTE)?.spreadable, true);
  assert.equal(
    offered.find((t) => t.entityId === RECEIPT)?.spreadable,
    undefined,
  );
});

test('it stays closed in the real sign-in, whatever was opened', () => {
  const set = (spreadCosts?: string) => ({
    kind: 'changeSet',
    patches: [choice(spreadCosts)],
  });
  const opened = openedKinds([
    'declareOpenItemPosting',
    'spreadCosts',
    'pricedBy',
  ]);
  assert.equal(partWaits(set(PREPAID), opened), true);
  assert.equal(partWaits(set(), opened), false);
});

test('what a person reads: a refused void, and the bills that can end early', () => {
  const booked = Array.from(
    { length: 30 },
    (_, i) => `2025-01-${String(i + 1).padStart(2, '0')} 1.00`,
  );
  const long = plainRefusalSentence(
    new Error('recognition.costsBooked: ' + booked.join(', ')),
  )!;
  assert.match(
    long,
    /2025-01-12 1\.00 and 18 more, the last 2025-01-30 1\.00/u,
  );
  assert.equal(plainRefusalSentence(new Error('recognition.other')), null);
  // For costs and for income alike, never the refusal of a right.
  for (const [name, words] of [
    ['recognition.nothingDue', /^No month is due to be booked now\./u],
    ['recognition.nothingScheduled', /no cost and no revenue that is booked/u],
    ['recognition.costLineNegative', /^A line with an amount below zero/u],
    [
      'recognition.lineNegative: 4b0f9a52-5f0c-4c0f-9d59-3f7a5a3d6a11',
      /^A line with an amount below zero/u,
    ],
    ['recognition.totalMismatch', /^The monthly shares do not add up/u],
    ['recognition.costLineTaxed', /^A line with tax that cannot be claimed/u],
  ] as const) {
    const sentence = plainRefusalSentence(new Error(name));
    assert.match(sentence ?? 'Access denied', words, name);
    assert.doesNotMatch(sentence!, /recognition\.|4b0f9a52/u);
  }
  const { html } = renderSpreadEndChoice(
    { label: 'Company' } as never,
    { label: 'Book the months that are due', operationId: 'op' },
    'record',
    '/company?x=1&y=2',
    [{ recordId: 'one', words: 'B-1 <b>: CAD 900.00 left' }],
  );
  assert.match(html, /name="endsRecord" value="one" required/u);
  assert.match(html, /B-1 &lt;b&gt;: CAD 900\.00 left/u);
  assert.match(html, /action="\/company\?x=1&amp;y=2"/u);
});
