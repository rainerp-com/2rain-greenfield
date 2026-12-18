import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bindOpenItems,
  normalizeApplicationPackage,
  postingOperationReaderFloors,
  RECOGNITION_OPERATION_READER,
  roundHalfEven,
  recognitionMonths,
  straightLineSchedule,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { describeDrafterKind } from '../../packages/customization/src/ai-draft-kinds.js';
import { postingRuleId } from '../../packages/customization/src/open-item-posting.js';
import { patchFromForm } from '../../apps/web/src/customize-screen.js';
import {
  ISSUE_NOTE,
  NOTE,
  NOTE_RECOGNITION_PERIODS,
  NOTE_RECOGNIZE_FROM,
  RECEIPT,
  compileOpenItems,
  openItemAuthored,
  type Authored,
} from '../helpers/open-item-fixture.js';

// DEFERRED-REVENUE-1: the straight-line arithmetic, the posting-rule member,
// and the one Customize choice the builder and the drafter share.

const role = (name: string) => 'northstar.ledger:role.' + name;

test('a straight-line schedule rounds half to even and ends exactly at the line', () => {
  assert.equal(roundHalfEven(5n, 2n), 2n);
  assert.equal(roundHalfEven(7n, 2n), 4n);
  assert.equal(roundHalfEven(10n, 3n), 3n);
  assert.equal(roundHalfEven(20n, 3n), 7n);
  const shares = (amount: bigint, periods: number) =>
    straightLineSchedule(amount, '2026-01-01', periods, '2026-01-01').map(
      (p) => p.amount,
    );
  assert.deepEqual(shares(10000n, 3), [3333n, 3334n, 3333n]);
  assert.deepEqual(shares(5n, 2), [2n, 3n]);
  assert.deepEqual(shares(7n, 2), [4n, 3n]);
  // A fixed share with the remainder last would end at -2 here.
  assert.deepEqual(shares(5n, 8), [1n, 0n, 1n, 0n, 1n, 1n, 0n, 1n]);
  for (const [amount, periods] of [
    [0n, 4],
    [1n, 120],
    [999_999_999_999n, 7],
    [12345n, 11],
  ] as const) {
    const rows = shares(amount, periods);
    assert.equal(
      rows.reduce((a, b) => a + b, 0n),
      amount,
    );
    assert.ok(rows.every((share) => share >= 0n));
    assert.ok(
      rows.every((share) => share - rows[0]! <= 1n && rows[0]! - share <= 1n),
    );
  }
});

test('periods are calendar months, booked at month end or on a later issue day', () => {
  assert.equal(recognitionMonths('2026-01-31', '2026-03-01'), 3);
  assert.equal(recognitionMonths('2025-11-15', '2026-02-14'), 4);
  assert.throws(() => recognitionMonths('2026-03-01', '2026-02-01'));
  const rows = straightLineSchedule(300n, '2024-01-20', 3, '2024-02-10');
  assert.deepEqual(
    rows.map((p) => [p.month, p.date]),
    [
      ['2024-01-01', '2024-02-10'],
      ['2024-02-01', '2024-02-29'],
      ['2024-03-01', '2024-03-31'],
    ],
  );
  assert.throws(() => straightLineSchedule(1n, '2026-01-01', 0, '2026-01-01'));
  assert.throws(() =>
    straightLineSchedule(1n, '2026-01-01', 121, '2026-01-01'),
  );
  assert.throws(() => straightLineSchedule(1n, '2026-02-30', 1, '2026-01-01'));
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
      patchFromForm({
        kind: 'declareOpenItemPosting',
        entity: NOTE,
        defaultRoleId: role('revenue'),
        recognizeOverTime: '',
      }),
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
