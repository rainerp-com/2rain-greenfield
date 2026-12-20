import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bindOpenItems,
  normalizeApplicationPackage,
  postingOperationReaderFloors,
  RECOGNITION_OPERATION_READER,
  recognitionEnd,
  recognitionMonths,
  recognitionSchedule,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { describeDrafterKind } from '../../packages/customization/src/ai-draft-kinds.js';
import { postingRuleId } from '../../packages/customization/src/open-item-posting.js';
import { patchFromForm } from '../../apps/web/src/customize-screen.js';
import { linkedStepDoorForms } from '../../apps/web/src/surface-composition.js';
import {
  CREDIT,
  CREDIT_ACCOUNT,
  CREDIT_CREDITS_INVOICE,
  ISSUE_NOTE,
  NOTE,
  NOTE_RECOGNITION_PERIODS,
  NOTE_RECOGNIZE_FROM,
  RECEIPT,
  compileOpenItems,
  openItemAuthored,
  type Authored,
} from '../helpers/open-item-fixture.js';

// DEFERRED-REVENUE-1: the by-days arithmetic, the posting-rule member,
// and the one Customize choice the builder and the drafter share.

const role = (name: string) => 'northstar.ledger:role.' + name;

test('a schedule earns by days (ADR-0093 §4) and ends exactly at the line', () => {
  const shares = (amount: bigint, start: string, until: string) =>
    recognitionSchedule(
      amount,
      start,
      recognitionEnd(start, { until }),
      start,
    ).map((p) => p.amount);
  // 90 days: earned through 31 January floor(10000 x 31 / 90) = 3444,
  // through 28 February floor(10000 x 59 / 90) = 6555, then all of it.
  assert.deepEqual(shares(10000n, '2026-01-01', '2026-03-31'), [
    3444n,
    3111n,
    3445n,
  ]);
  // 55 days from 10 January: floor(220/55)=4, floor(500/55)=9, then 10.
  assert.deepEqual(shares(10n, '2026-01-10', '2026-03-05'), [4n, 5n, 1n]);
  // A share is never negative, even for one minor unit over many months.
  assert.deepEqual(shares(1n, '2026-01-01', '2026-08-31'), [
    0n,
    0n,
    0n,
    0n,
    0n,
    0n,
    0n,
    1n,
  ]);
  for (const [amount, start, end] of [
    [0n, '2026-01-01', '2026-05-01'],
    [1n, '2026-01-15', '2035-12-31'],
    [999_999_999_999n, '2025-11-30', '2026-06-02'],
    [12345n, '2024-02-29', '2025-01-17'],
  ] as const) {
    const rows = recognitionSchedule(amount, start, end, start);
    assert.equal(
      rows.reduce((sum, row) => sum + row.amount, 0n),
      amount,
    );
    assert.ok(rows.every((row) => row.amount >= 0n));
    // Every running total is the ADR's floor at that month's end.
    const first = Date.UTC(
      +start.slice(0, 4),
      +start.slice(5, 7) - 1,
      +start.slice(8),
    );
    const last = Date.UTC(
      +end.slice(0, 4),
      +end.slice(5, 7) - 1,
      +end.slice(8),
    );
    const total = BigInt((last - first) / 86_400_000);
    let running = 0n;
    for (const row of rows.slice(0, -1)) {
      running += row.amount;
      const next = Date.UTC(+row.month.slice(0, 4), +row.month.slice(5, 7), 1);
      assert.equal(
        running,
        (amount * BigInt((next - first) / 86_400_000)) / total,
      );
    }
  }
});

test('periods are calendar months, booked at month end or on a later issue day', () => {
  assert.equal(recognitionMonths('2026-01-31', '2026-03-02'), 3);
  assert.equal(recognitionMonths('2025-11-15', '2026-02-15'), 4);
  assert.equal(recognitionMonths('2026-01-01', '2026-02-01'), 1);
  assert.throws(() => recognitionMonths('2026-03-01', '2026-03-01'));
  assert.equal(recognitionEnd('2026-01-31', { periods: 1 }), '2026-02-28');
  assert.equal(recognitionEnd('2024-01-31', { periods: 1 }), '2024-02-29');
  assert.equal(recognitionEnd('2026-01-15', { periods: 12 }), '2027-01-15');
  assert.equal(
    recognitionEnd('2026-12-31', { until: '2026-12-31' }),
    '2027-01-01',
  );
  const rows = recognitionSchedule(
    300n,
    '2024-01-20',
    recognitionEnd('2024-01-20', { periods: 2 }),
    '2024-02-10',
  );
  assert.deepEqual(
    rows.map((p) => [p.month, p.date]),
    [
      ['2024-01-01', '2024-02-10'],
      ['2024-02-01', '2024-02-29'],
      ['2024-03-01', '2024-03-31'],
    ],
  );
  assert.throws(() => recognitionEnd('2026-01-01', { periods: 0 }));
  assert.throws(() => recognitionEnd('2026-01-01', { periods: 121 }));
  assert.throws(() => recognitionEnd('2026-02-01', { until: '2026-01-31' }));
  assert.throws(() =>
    recognitionSchedule(1n, '2026-01-15', '2036-01-16', '2026-01-01'),
  );
  assert.throws(() =>
    recognitionSchedule(1n, '2026-02-30', '2026-03-01', '2026-01-01'),
  );
});

const base = openItemAuthored({ posting: [] });
const parse = customization.CustomizationPatchSchema.parse;
const choice = (
  entity: string,
  recognizeOverTime?: 'endDate' | 'periods',
  def = 'revenue',
) => ({
  kind: 'declareOpenItemPosting',
  entity,
  defaultRoleId: role(def),
  allowedRoleIds: [role(def)],
  lineChoosesAccount: false,
  ...(recognizeOverTime ? { recognizeOverTime } : {}),
});
const apply = (authored: Authored, input: unknown) =>
  customization.applyCustomizationPatches(authored, [parse(input)]);

test('Customize adds the line dates and declares recognition on a lined invoice', () => {
  for (const [mode, closing, kind] of [
    ['endDate', 'Recognize until', 'dateFieldType'],
    ['periods', 'Recognition periods', 'integerFieldType'],
  ] as const) {
    const result = apply(base.authored, choice(NOTE, mode));
    assert.equal(result.status, 'applied', JSON.stringify(result));
    const authored = (result as { authored: Authored }).authored;
    const fields = authored.fields.filter(
      (f: Authored) =>
        f.entity.targetId === 'northstar.app:entity.custom_fee_note_lines',
    );
    const labelled = (label: string) =>
      fields.find((f: Authored) => f.label === label);
    assert.equal(labelled('Recognize from')?.fieldType.kind, 'dateFieldType');
    assert.equal(labelled(closing)?.fieldType.kind, kind);
    const rule = authored.openItemPostings.find(
      (r: Authored) => r.openItemEntityId === NOTE,
    );
    assert.deepEqual(rule.counterRole.recognition, {
      startFieldId: labelled('Recognize from').fieldId,
      [mode === 'endDate' ? 'endFieldId' : 'periodsFieldId']:
        labelled(closing).fieldId,
    });
    const compiled = compileOpenItems(authored, base.bindings);
    assert.equal(
      compiled.status,
      'compiled',
      JSON.stringify(
        compiled.status === 'compiled' ? null : compiled.diagnostics,
      ),
    );
    const bound = bindOpenItems(normalizeApplicationPackage(authored));
    assert.ok(bound.status === 'bound');
    const issue = bound.binding.operations.get(ISSUE_NOTE);
    assert.ok(issue?.bindingVersion === 'openItem.issue/v2');
    assert.deepEqual(
      issue.item.posting?.counterRole.recognition,
      rule.counterRole.recognition,
    );
    assert.equal(
      Math.max(...postingOperationReaderFloors(authored, 0)),
      RECOGNITION_OPERATION_READER,
      'a runtime that cannot read recognition would serve this release',
    );
    const rendered = customization.renderReleaseDiff({
      from: base.authored as never,
      to: authored as never,
      diff: { changes: [] } as never,
      storage: [],
    });
    assert.match(rendered.text, /posts to Deferred revenue/u);
  }
});

test('recognition is refused on anything but a lined invoice', () => {
  const receipt = apply(base.authored, choice(RECEIPT, 'endDate', 'cash'));
  assert.equal(receipt.status, 'refused');
  const bills = openItemAuthored({ payable: true, posting: [] }).authored;
  assert.equal(
    apply(bills, choice(NOTE, 'periods', 'expense')).status,
    'refused',
    'a supplier bill accepted revenue recognition',
  );
  assert.throws(() => parse({ ...choice(NOTE), recognizeOverTime: 'days' }));
});

test('the compiler holds the declaration to the invoice’s own stored lines', () => {
  const declared = openItemAuthored({ posting: true, recognition: 'periods' });
  assert.equal(
    bindOpenItems(normalizeApplicationPackage(declared.authored)).status,
    'bound',
  );
  const mutate = (change: (counterRole: Authored) => void) => {
    const authored = structuredClone(declared.authored);
    change(
      authored.openItemPostings.find(
        (r: Authored) => r.openItemEntityId === NOTE,
      ).counterRole,
    );
    return bindOpenItems(normalizeApplicationPackage(authored)).status;
  };
  assert.equal(
    mutate((r) => {
      r.recognition.periodsFieldId = NOTE_RECOGNIZE_FROM;
    }),
    'refused',
    'a date field was accepted as a count',
  );
  assert.equal(
    mutate((r) => {
      r.recognition.startFieldId = NOTE_RECOGNITION_PERIODS;
    }),
    'refused',
  );
  assert.equal(
    mutate((r) => {
      r.allowedRoleIds = [...r.allowedRoleIds, role('deferred_revenue')].sort();
    }),
    'refused',
    'a line could credit deferred revenue without a schedule',
  );
});

test('the builder and the drafter share one choice, and old rule IDs are unchanged', () => {
  assert.match(
    describeDrafterKind('declareOpenItemPosting'),
    /recognizeOverTime/u,
  );
  assert.deepEqual(
    patchFromForm({
      kind: 'declareOpenItemPosting',
      entity: NOTE,
      defaultRoleId: role('revenue'),
      recognizeOverTime: 'periods',
    }),
    choice(NOTE, 'periods'),
  );
  assert.equal(
    'recognizeOverTime' in
      (patchFromForm({
        kind: 'declareOpenItemPosting',
        entity: NOTE,
        defaultRoleId: role('revenue'),
        recognizeOverTime: '',
      }) as object),
    false,
  );
  const plain = choice(NOTE);
  assert.notEqual(
    postingRuleId({ ...plain, recognizeOverTime: 'endDate' }),
    postingRuleId(plain),
  );
  assert.equal(
    postingRuleId(plain),
    postingRuleId({ ...plain, recognizeOverTime: undefined }),
  );
  const targets = customization.customizationTargets(
    base.authored as never,
  ).postingTargets!;
  assert.equal(targets.find((t) => t.entityId === NOTE)?.recognizable, true);
  assert.equal(
    targets.find((t) => t.entityId === RECEIPT)?.recognizable,
    undefined,
  );
});

test('a credit note names its deferred invoice through Customize, the drafter and the compiler', () => {
  const declared = openItemAuthored({ posting: true, recognition: 'endDate' });
  // The fixture's credit note rule declares the link; the compiler binds it.
  const bound = bindOpenItems(normalizeApplicationPackage(declared.authored));
  assert.equal(bound.status, 'bound', JSON.stringify(bound));
  const mutate = (change: (counterRole: Authored) => void) => {
    const authored = structuredClone(declared.authored);
    change(
      authored.openItemPostings.find(
        (r: Authored) => r.openItemEntityId === CREDIT,
      ).counterRole,
    );
    return bindOpenItems(normalizeApplicationPackage(authored)).status;
  };
  assert.equal(
    mutate((r) => {
      r.recognition.creditsRelationId = CREDIT_ACCOUNT;
    }),
    'refused',
    'a credit note named a customer as its deferred invoice',
  );
  // Customize: a credit type without a rule yet offers the link only once
  // the invoice type recognizes lines over time.
  const draft = structuredClone(declared.authored);
  draft.openItemPostings = draft.openItemPostings.filter(
    (r: Authored) => r.openItemEntityId !== CREDIT,
  );
  const targets = customization.customizationTargets(draft as never);
  const target = targets.postingTargets?.find((t) => t.entityId === CREDIT);
  assert.deepEqual(
    target?.creditLinks?.map((l) => l.relationId),
    [CREDIT_CREDITS_INVOICE],
  );
  assert.match(
    customization.draftingSystemPrompt(targets),
    /credit links: .*credit_note_credits_invoice/u,
  );
  const credit = {
    kind: 'declareOpenItemPosting',
    entity: CREDIT,
    defaultRoleId: role('revenue'),
    allowedRoleIds: [role('revenue')],
    lineChoosesAccount: false,
    creditsInvoiceRelationId: CREDIT_CREDITS_INVOICE,
  };
  const applied = apply(draft, credit);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const rule = (
    applied as { authored: Authored }
  ).authored.openItemPostings.find(
    (r: Authored) => r.openItemEntityId === CREDIT,
  );
  assert.deepEqual(rule.counterRole.recognition, {
    creditsRelationId: CREDIT_CREDITS_INVOICE,
  });
  assert.notEqual(
    rule.id,
    postingRuleId({ ...credit, creditsInvoiceRelationId: undefined }),
  );
  assert.equal(
    apply(draft, { ...credit, creditsInvoiceRelationId: CREDIT_ACCOUNT })
      .status,
    'refused',
    'Customize accepted a link that names no deferred invoice',
  );
  assert.equal(
    apply(draft, {
      ...credit,
      entity: NOTE,
      creditsInvoiceRelationId: CREDIT_CREDITS_INVOICE,
    }).status,
    'refused',
  );
  assert.deepEqual(
    patchFromForm({
      kind: 'declareOpenItemPosting',
      entity: CREDIT,
      defaultRoleId: role('revenue'),
      creditsInvoiceRelationId: CREDIT_CREDITS_INVOICE,
    }),
    credit,
  );
  assert.match(
    describeDrafterKind('declareOpenItemPosting'),
    /creditsInvoiceRelationId/u,
  );
});

test('the company page offers a reviewed Task as a review door posting its record', () => {
  const action = {
    actionId: 'northstar.app:action.bookkeeping_recognition_run',
    label: 'Recognize revenue',
    description: 'Moves earned revenue.',
    conditions: [],
    inputs: [],
    steps: [],
  };
  const html = linkedStepDoorForms(
    {
      record: { recordId: 'c1', revision: 4, values: {} },
      url: '/company/c1',
      offeredActionIds: new Set(),
      linkedStepDoors: [
        {
          actionId: action.actionId,
          label: action.label,
          operationId: 'northstar.app:operation.bookkeeping_recognition_run',
          door: true,
          sentence: action.description,
          reviewed: true,
        },
      ],
      children: [],
    } as never,
    [action] as never,
  );
  assert.match(
    html,
    /data-review-door="northstar\.app:action\.bookkeeping_recognition_run"/u,
  );
  assert.match(
    html,
    /name="operationId" value="northstar\.app:operation\.bookkeeping_recognition_run"/u,
  );
  assert.match(html, /name="recordId" value="c1"/u);
  assert.match(html, />Review Recognize revenue</u);
  assert.doesNotMatch(html, /also does a step on the record it links to/u);
});
