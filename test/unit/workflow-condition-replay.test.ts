/**
 * X4-CONDITION-TRIGGERS: the pure replay every condition claim runs (rulings
 * A1, A2, A3, A4, A7) and the one evaluator it uses. No database, no compiler:
 * the PostgreSQL proofs are in test/postgres/workflow-condition.test.ts.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  conditionAuditFieldId,
  conditionFieldIds,
  conditionOperandKind,
  evaluateCondition,
  replayCondition,
  type ConditionDocument,
  type ConditionReplayInput,
} from '../../packages/canonical-model/src/workflow-condition.js';
import type { ValidationPredicate } from '../../packages/canonical-model/src/formula-validation.js';
import { auditFieldId } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';

const id = (s: string) => 'northstar.app:' + s;
const reading = id('field.custom_machine_meter_reading');
const nextService = id('field.custom_machine_next_service_reading');
const v6 = 'v6' as const;
const field = (fieldId: string) =>
  ({ kind: 'field', schemaVersion: v6, fieldId, select: 'value' }) as const;
const meterDue = {
  condition: {
    kind: 'comparison',
    schemaVersion: v6,
    operator: 'greaterThanOrEqual',
    left: field(reading),
    right: field(nextService),
  } as ValidationPredicate,
};

// ------------------------------------------------------------ the replay

const kinds = {
  [reading]: { kind: 'integer' },
  [nextService]: { kind: 'integer' },
} as const;
const values = (meter: number, due = 500) => ({
  [reading]: String(meter),
  [nextService]: String(due),
});
let documentNumber = 0;
const doc = (
  revision: number,
  change: Record<string, [old: number | null, now: number | null]>,
  options: { xid?: string | null; at?: string; creation?: boolean } = {},
): ConditionDocument => ({
  revision,
  changeDocumentId: `doc-${String((documentNumber += 1))}`,
  recordedAt: new Date(options.at ?? '2026-11-29T12:00:00Z'),
  writerXid: options.xid === undefined ? `x${String(revision)}` : options.xid,
  creation: options.creation ?? false,
  changes: Object.fromEntries(
    Object.entries(change).map(([fieldId, [old, now]]) => [
      fieldId,
      {
        old:
          old === null
            ? { kind: 'cleared' }
            : { kind: 'value', value: String(old) },
        new:
          now === null
            ? { kind: 'cleared' }
            : { kind: 'value', value: String(now) },
      },
    ]),
  ),
});
const replay = (input: Partial<ConditionReplayInput>) =>
  replayCondition({
    predicate: meterDue.condition as never,
    kinds,
    rearm: 'eachTimeTurnsTrue',
    cursor: { revision: 10, values: values(400) },
    current: { revision: 10, values: values(400), archived: false },
    documents: [],
    documentsTruncated: false,
    activatedAt: new Date('2026-11-29T00:00:00Z'),
    nextGeneration: 0,
    ...input,
  });

test('A2: every documented edge is owed in ascending order; once owes only the first', () => {
  const documents = [
    doc(11, { [reading]: [400, 501] }),
    doc(12, { [nextService]: [500, 1000] }),
    doc(13, { [reading]: [501, 1000] }),
  ];
  const current = { revision: 13, values: values(1000, 1000), archived: false };
  assert.deepEqual(
    replay({ documents, current }).edges,
    [
      { revision: 11, generation: 0 },
      { revision: 13, generation: 1 },
    ],
    'a documented edge was not replayed',
  );
  const once = replay({ documents, current, rearm: 'once' });
  assert.deepEqual(once.edges, [{ revision: 11, generation: 0 }]);
  assert.equal(once.fired, true);
  // A cursor already past generation 0 numbers on from it.
  assert.deepEqual(
    replay({ documents, current, nextGeneration: 4 }).edges.map(
      (e) => e.generation,
    ),
    [4, 5],
  );
  // Staying true across later saves owes nothing.
  assert.deepEqual(
    replay({
      cursor: { revision: 10, values: values(600) },
      documents: [doc(11, { [reading]: [600, 700] })],
      current: { revision: 11, values: values(700), archived: false },
    }).edges,
    [],
  );
});

test('A1: a value its own transaction superseded was never committed and owes nothing', () => {
  const current = { revision: 12, values: values(499), archived: false };
  const sameTransaction = [
    doc(11, { [reading]: [400, 501] }, { xid: 'tx-1' }),
    doc(12, { [reading]: [501, 499] }, { xid: 'tx-1' }),
  ];
  assert.deepEqual(
    replay({ documents: sameTransaction, current }).edges,
    [],
    'a value its own transaction superseded fired',
  );
  assert.deepEqual(
    replay({ documents: sameTransaction, current }).gaps,
    [],
    'a documented revision was treated as hidden',
  );
  // Two transactions: the same values are two committed states, one edge.
  const twoTransactions = [
    doc(11, { [reading]: [400, 501] }, { xid: 'tx-1' }),
    doc(12, { [reading]: [501, 499] }, { xid: 'tx-2' }),
  ];
  assert.deepEqual(replay({ documents: twoTransactions, current }).edges, [
    { revision: 11, generation: 0 },
  ]);
});

test('A4: hidden revisions are a visible gap; known endpoints still decide one step', () => {
  // Two undocumented writes take the meter over and back: no edge, a gap.
  const quiet = replay({
    current: { revision: 12, values: values(400), archived: false },
  });
  assert.deepEqual(quiet.edges, []);
  assert.deepEqual(quiet.gaps, [
    { reason: 'gap.unobservable', fromRevision: 11, toRevision: 11 },
  ]);
  // False -> true across the hidden range proves one rise, at its top.
  const rise = replay({
    current: { revision: 12, values: values(600), archived: false },
  });
  assert.deepEqual(rise.edges, [{ revision: 12, generation: 0 }]);
  assert.equal(rise.gaps.length, 1);
  // One undocumented revision between known neighbours hides nothing.
  const step = replay({
    current: { revision: 11, values: values(600), archived: false },
  });
  assert.deepEqual(step.edges, [{ revision: 11, generation: 0 }]);
  assert.deepEqual(step.gaps, []);
  // A clerk's edge, then an engine bump that kept it true: the clerk's edge.
  const kept = replay({
    documents: [doc(11, { [reading]: [400, 600] })],
    current: { revision: 12, values: values(600), archived: false },
  });
  assert.deepEqual(
    kept.edges,
    [{ revision: 11, generation: 0 }],
    'a documented revision was treated as hidden',
  );
  assert.deepEqual(
    kept.gaps,
    [],
    'a documented revision was treated as hidden',
  );
  // Documents that do not explain the stored row: endpoints only, a gap.
  const inconsistent = replay({
    documents: [
      doc(11, { [reading]: [400, 450] }),
      doc(12, { [reading]: [450, 460] }),
    ],
    current: { revision: 12, values: values(900), archived: false },
  });
  assert.deepEqual(inconsistent.edges, [{ revision: 12, generation: 0 }]);
  assert.deepEqual(inconsistent.gaps, [
    { reason: 'gap.unobservable', fromRevision: 11, toRevision: 11 },
  ]);
});

test('A3: an operand that changed with no revision is baselined and recorded, never fired', () => {
  const moved = replay({
    current: { revision: 10, values: values(900), archived: false },
  });
  assert.deepEqual(moved.edges, []);
  assert.deepEqual(moved.gaps, [
    { reason: 'gap.unrevisioned', fromRevision: 10, toRevision: 10 },
  ]);
  assert.equal(moved.truth, true);
});

test('A7: the baseline is anchored at activation; activation never bursts', () => {
  const activatedAt = new Date('2026-11-29T00:00:00Z');
  const before = '2026-11-28T12:00:00Z';
  const after = '2026-11-29T06:00:00Z';
  // Already at 501 before activation: quiet.
  const quiet = replay({
    cursor: null,
    activatedAt,
    documents: [doc(5, { [reading]: [400, 501] }, { at: before })],
    current: { revision: 5, values: values(501), archived: false },
  });
  assert.deepEqual(
    [quiet.edges, quiet.gaps],
    [[], []],
    'activation fired a burst for a record already true',
  );
  // 499 before activation, a clerk's 501 after it, before the first poll: once.
  const crossed = replay({
    cursor: null,
    activatedAt,
    documents: [
      doc(6, { [reading]: [499, 501] }, { at: after }),
      doc(5, { [reading]: [400, 499] }, { at: before }),
    ],
    current: { revision: 6, values: values(501), archived: false },
  });
  assert.deepEqual(crossed.edges, [{ revision: 6, generation: 0 }]);
  // Created after activation already true: its creation is the edge.
  const created = replay({
    cursor: null,
    activatedAt,
    documents: [
      doc(1, { [reading]: [null, 700] }, { at: after, creation: true }),
    ],
    current: { revision: 1, values: values(700), archived: false },
  });
  assert.deepEqual(created.edges, [{ revision: 1, generation: 0 }]);
  // An undocumented write leaves it unproven: no fire, a visible gap if true.
  const unproven = replay({
    cursor: null,
    activatedAt,
    current: { revision: 3, values: values(700), archived: false },
  });
  assert.deepEqual(unproven.edges, []);
  assert.deepEqual(unproven.gaps, [
    { reason: 'gap.activation-unproven', fromRevision: 1, toRevision: 3 },
  ]);
  assert.deepEqual(
    replay({
      cursor: null,
      activatedAt,
      current: { revision: 3, values: values(100), archived: false },
    }).gaps,
    [],
  );
});

test('the evaluator is the validation language’s; an archived or unreadable record is not true', () => {
  assert.equal(
    evaluateCondition(meterDue.condition as never, kinds, values(500)),
    'true',
  );
  assert.equal(
    evaluateCondition(meterDue.condition as never, kinds, {
      [reading]: '500',
      [nextService]: null,
    }),
    'unknown',
  );
  assert.equal(
    evaluateCondition(meterDue.condition as never, kinds, {
      [reading]: 'five',
      [nextService]: '1',
    }),
    'refused',
  );
  const archived = replay({
    documents: [doc(11, { [reading]: [400, 900] })],
    current: { revision: 11, values: values(900), archived: true },
  });
  assert.deepEqual([archived.edges, archived.truth], [[], false]);
  const refused = replay({
    documents: [],
    current: {
      revision: 11,
      values: { [reading]: 'x', [nextService]: '1' },
      archived: false,
    },
  });
  assert.equal(refused.refused, true);
  assert.deepEqual(refused.edges, []);
  // A money literal compares exactly against a stored decimal.
  const money = {
    kind: 'comparison',
    schemaVersion: v6,
    operator: 'lessThan',
    left: field(reading),
    right: {
      kind: 'literal',
      schemaVersion: v6,
      scalar: {
        kind: 'decimal',
        value: '10.50',
        precision: 12,
        scale: 2,
        currency: 'EUR',
        unit: null,
      },
    },
  } as const;
  assert.equal(
    evaluateCondition(
      money as never,
      { [reading]: { kind: 'decimal', precision: 12, scale: 2 } },
      { [reading]: '10.49' },
    ),
    'true',
  );
});

test('stored column kinds and the audit field id agree with the writer', () => {
  assert.deepEqual(conditionOperandKind('numeric(12,2)'), {
    kind: 'decimal',
    precision: 12,
    scale: 2,
  });
  assert.deepEqual(conditionOperandKind('numeric'), { kind: 'integer' });
  assert.deepEqual(conditionOperandKind('varchar(200)'), { kind: 'text' });
  assert.equal(conditionOperandKind('timestamp(3) with time zone'), null);
  for (const fieldId of [reading, `x:${'y'.repeat(200)}`])
    assert.equal(conditionAuditFieldId(fieldId), auditFieldId(fieldId));
  assert.deepEqual(
    conditionFieldIds(meterDue.condition as never),
    [reading, nextService].sort(),
  );
});
