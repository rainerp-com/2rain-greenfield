/**
 * X4-CONDITION-TRIGGERS: the pure forward replay every condition claim runs
 * (rulings A1-A7 and the X4C-review fixes F1-F6) and the one evaluator it
 * uses. No database, no compiler:
 * the PostgreSQL proofs are in test/postgres/workflow-condition.test.ts.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CONDITION_ARCHIVE_KEY,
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
const values = (meter: number | null, due = 500) => ({
  [reading]: meter === null ? null : String(meter),
  [nextService]: String(due),
});
const ARCHIVED = CONDITION_ARCHIVE_KEY;
type Raw = string | number | boolean | null;
let documentNumber = 0;
const doc = (
  revision: number,
  change: Record<string, [old: Raw, now: Raw]>,
  options: { xid?: string | null; at?: string; creation?: boolean } = {},
): ConditionDocument => ({
  revision,
  changeDocumentId: `doc-${String((documentNumber += 1))}`,
  recordedAt: new Date(options.at ?? '2026-11-29T12:00:00Z'),
  writerXid: options.xid === undefined ? `x${String(revision)}` : options.xid,
  creation: options.creation ?? false,
  changes: Object.fromEntries(
    Object.entries(change).map(([fieldId, [old, now]]) => {
      const state = (value: Raw) =>
        value === null
          ? ({ kind: 'cleared' } as const)
          : ({
              kind: 'value',
              value: typeof value === 'number' ? String(value) : value,
            } as const);
      return [fieldId, { old: state(old), new: state(now) }];
    }),
  ),
});
const at = (
  revision: number,
  meter: number | null,
  due = 500,
  archived = false,
) => ({
  revision,
  values: values(meter, due),
  archived,
});
const replay = (input: Partial<ConditionReplayInput>) =>
  replayCondition({
    predicate: meterDue.condition as never,
    kinds,
    rearm: 'eachTimeTurnsTrue',
    cursor: at(10, 400),
    current: at(10, 400),
    documents: [],
    activatedAt: new Date('2026-11-29T00:00:00Z'),
    nextGeneration: 0,
    ...input,
  });
const edgesOf = (result: ReturnType<typeof replayCondition>) =>
  result.edges.map(({ revision, generation }) => ({ revision, generation }));
const gap = (
  reason: 'gap.unobservable' | 'gap.unrevisioned' | 'gap.activation-unproven',
  fromRevision: number,
  toRevision = fromRevision,
) => ({ reason, fromRevision, toRevision });

test('A2: every documented edge is owed in ascending order; once owes only the first', () => {
  const documents = [
    doc(11, { [reading]: [400, 501] }),
    doc(12, { [nextService]: [500, 1000] }),
    doc(13, { [reading]: [501, 1000] }),
  ];
  const current = at(13, 1000, 1000);
  const every = replay({ documents, current });
  assert.deepEqual(
    edgesOf(every),
    [
      { revision: 11, generation: 0 },
      { revision: 13, generation: 1 },
    ],
    'a documented edge was not replayed',
  );
  // A5: each edge names the very document whose write it is.
  assert.deepEqual(
    every.edges.map((edge) => edge.changeDocumentId),
    [documents[0]!.changeDocumentId, documents[2]!.changeDocumentId],
  );
  assert.deepEqual(every.gaps, []);
  const once = replay({ documents, current, rearm: 'once' });
  assert.deepEqual(edgesOf(once), [{ revision: 11, generation: 0 }]);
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
      cursor: at(10, 600),
      documents: [doc(11, { [reading]: [600, 700] })],
      current: at(11, 700),
    }).edges,
    [],
  );
});

test('A1: a value its own transaction superseded was never committed and owes nothing', () => {
  const current = at(12, 499);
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
  assert.deepEqual(edgesOf(replay({ documents: twoTransactions, current })), [
    { revision: 11, generation: 0 },
  ]);
});

test('F1: an undocumented bump inside one writer transaction is part of it; only its final value counts', () => {
  // False at the cursor; one transaction writes true, an undocumented bump,
  // then false: it committed false.
  const result = replay({
    documents: [
      doc(11, { [reading]: [400, 501] }, { xid: 'tx-1' }),
      doc(13, { [reading]: [501, 499] }, { xid: 'tx-1' }),
    ],
    current: at(13, 499),
  });
  assert.deepEqual(
    [result.edges, result.gaps],
    [[], [gap('gap.unrevisioned', 13)]],
    'a value the transaction never committed fired',
  );
});

test('A4: what no document explains is a visible gap, and a gap never fires', () => {
  // Two undocumented writes take the meter over and back: no edge, a gap.
  const quiet = replay({ current: at(12, 400) });
  assert.deepEqual(quiet.edges, []);
  assert.deepEqual(quiet.gaps, [gap('gap.unobservable', 11, 12)]);
  // False -> true across undocumented writes: a gap, never a fire.
  const rise = replay({ current: at(12, 600) });
  assert.deepEqual(rise.edges, [], 'an undocumented rise fired');
  assert.deepEqual(rise.gaps, [gap('gap.unobservable', 11, 12)]);
  const step = replay({ current: at(11, 600) });
  assert.deepEqual(step.edges, [], 'an undocumented rise fired');
  assert.deepEqual(step.gaps, [gap('gap.unobservable', 11)]);
  // A clerk's edge, then an engine bump that kept it true: the clerk's edge
  // (true from the clerk's write to the stored row, whichever committed).
  const kept = replay({
    documents: [doc(11, { [reading]: [400, 600] })],
    current: at(12, 600),
  });
  assert.deepEqual(
    edgesOf(kept),
    [{ revision: 11, generation: 0 }],
    'a documented revision was treated as hidden',
  );
  assert.deepEqual(kept.gaps, [gap('gap.unobservable', 12)]);
  // The stored row disagrees with its last document: no fire, a gap.
  const inconsistent = replay({
    documents: [
      doc(11, { [reading]: [400, 450] }),
      doc(12, { [reading]: [450, 460] }),
    ],
    current: at(12, 900),
  });
  assert.deepEqual(inconsistent.edges, []);
  assert.deepEqual(inconsistent.gaps, [gap('gap.unrevisioned', 12)]);
});

test('F4: a documented crossing between two undocumented writes still fires', () => {
  const documents = [
    doc(12, {
      [reading]: [400, 600],
      [nextService]: [500, 550],
      [ARCHIVED]: [false, false],
    }),
    doc(13, { [reading]: [600, 100] }),
  ];
  const result = replay({ documents, current: at(14, 100, 550) });
  assert.deepEqual(
    edgesOf(result),
    [{ revision: 12, generation: 0 }],
    'a provable rise inside a gap was dropped',
  );
  assert.equal(
    result.edges[0]!.changeDocumentId,
    documents[0]!.changeDocumentId,
  );
  assert.deepEqual(result.gaps, [
    gap('gap.unobservable', 11),
    gap('gap.unobservable', 14),
  ]);
});

test('R1: a later backfill cannot prove both required fields were present at Alice’s write', () => {
  const required = (fieldId: string) =>
    ({ kind: 'required', schemaVersion: v6, operand: field(fieldId) }) as const;
  const a = reading;
  const b = nextService;
  const input: Partial<ConditionReplayInput> = {
    predicate: {
      kind: 'all',
      schemaVersion: v6,
      terms: [required(a), required(b)],
    },
    kinds: { [a]: { kind: 'text' }, [b]: { kind: 'text' } },
    cursor: { revision: 1, archived: false, values: { [a]: 'x', [b]: null } },
    documents: [
      // r2 cleared A without a document. Alice then filled and cleared B.
      doc(3, { [b]: [null, 'y'] }),
      doc(4, { [b]: ['y', null] }),
      // An unrevisioned backfill restored x before the r5 edit.
      doc(5, { [a]: ['x', 'z'] }),
    ],
    current: { revision: 6, archived: false, values: { [a]: 'z', [b]: null } },
  };
  const result = replay(input);
  assert.deepEqual(result.edges, [], 'replay attributed a backfill to Alice');
  assert.ok(
    result.gaps.some((gap) => gap.fromRevision <= 3 && gap.toRevision >= 3),
  );
  assert.equal(result.truth, false);
  // Isolate A: even if Alice's document also proves the row was live, it
  // still cannot establish the value of the other required field.
  const documents = [...input.documents!];
  documents[0] = doc(3, { [b]: [null, 'y'], [ARCHIVED]: [false, false] });
  assert.deepEqual(
    replay({ ...input, documents }).edges,
    [],
    'replay attributed a backfill to Alice on a proven live row',
  );
});

test('R2: an engine creation without archive history exposes the unprovable rise after activation', () => {
  const result = replay({
    predicate: { kind: 'required', schemaVersion: v6, operand: field(reading) },
    kinds: { [reading]: { kind: 'text' } },
    cursor: null,
    documents: [
      // The engine created a live row at r1. A label edit committed before activation.
      doc(2, {}, { at: '2026-11-28T12:00:00Z' }),
      doc(3, { [reading]: [null, 'x'] }),
      doc(4, { [reading]: ['x', null] }),
    ],
    current: { revision: 4, archived: false, values: { [reading]: null } },
  });
  assert.deepEqual(result.edges, []);
  assert.deepEqual(
    result.gaps,
    [gap('gap.activation-unproven', 1, 2), gap('gap.unrevisioned', 3, 4)],
    'an unknown historical archive status silently consumed the rise',
  );
  assert.equal(result.truth, false);
});

test('a missing cursor operand cannot stand in for a documented NULL', () => {
  const result = replay({
    predicate: { kind: 'required', schemaVersion: v6, operand: field(reading) },
    kinds: { [reading]: { kind: 'text' } },
    cursor: { revision: 1, archived: false, values: {} },
    documents: [doc(2, { [reading]: [null, 'x'] })],
    current: { revision: 2, archived: false, values: { [reading]: 'x' } },
  });
  assert.deepEqual(result.edges, []);
  assert.deepEqual(result.gaps, [gap('gap.unrevisioned', 2)]);
});

test('K1: a documented first reading above the threshold fires after a known NULL', () => {
  const blank = at(1, null, 500);
  const create = doc(1, { [nextService]: [null, 500] }, { creation: true });
  const initial = replay({ cursor: null, current: blank, documents: [create] });
  const fill = doc(2, { [reading]: [null, 600] });
  const current = at(2, 600, 500);
  const filled = replay({ cursor: blank, current, documents: [fill] });
  const firstPollAfterFill = replay({
    cursor: null,
    current,
    documents: [create, fill],
  });
  for (const result of [filled, firstPollAfterFill]) {
    assert.deepEqual(
      result.edges,
      [{ revision: 2, generation: 0, changeDocumentId: fill.changeDocumentId }],
      'the documented first reading did not fire at revision 2',
    );
    assert.deepEqual(result.gaps, []);
    assert.equal(result.truth, true);
  }
  assert.deepEqual(initial.edges, []);
  assert.deepEqual(initial.gaps, [], 'an untouched creation produced a gap');
  assert.equal(initial.truth, false);
});

test('A3/F3: a value that changed with no document recording it is a gap, never an edge at an unrelated write', () => {
  // A backfill with no revision at all.
  const moved = replay({ current: at(10, 900) });
  assert.deepEqual(moved.edges, []);
  assert.deepEqual(moved.gaps, [gap('gap.unrevisioned', 10)]);
  assert.equal(moved.truth, true);
  // F3: polled with the reading NULL, backfilled to 900 with no revision, then
  // Alice edits only the label (her document records no operand).
  const alice = replay({
    cursor: at(10, null),
    documents: [doc(11, {})],
    current: at(11, 900),
  });
  assert.deepEqual(
    alice.edges,
    [],
    'a backfilled value fired as an unrelated write',
  );
  assert.deepEqual(alice.gaps, [gap('gap.unrevisioned', 11)]);
  assert.equal(alice.truth, true);
});

test('F2: an executor change its document does not record is a visible gap, never a silent carry', () => {
  const currency = 'northstar.app:field.vendor_bill_currency';
  const required = {
    kind: 'required',
    schemaVersion: v6,
    operand: field(currency),
  } as const;
  const billKinds = { [currency]: { kind: 'text' } } as const;
  const activatedAt = new Date('2026-11-29T00:00:00Z');
  const bill = (cursor: ConditionReplayInput['cursor']) =>
    replayCondition({
      predicate: required as never,
      kinds: billKinds,
      rearm: 'eachTimeTurnsTrue',
      cursor,
      // Posting set the currency; its document records only state and total.
      current: { revision: 2, values: { [currency]: 'EUR' }, archived: false },
      documents: [
        ...(cursor
          ? []
          : [doc(1, {}, { creation: true, at: '2026-11-28T12:00:00Z' })]),
        doc(2, {}),
      ],
      activatedAt,
      nextGeneration: 0,
    });
  // Posted before the first poll (a baseline) and after one (a cursor).
  for (const cursor of [
    null,
    { revision: 1, values: { [currency]: null }, archived: false },
  ]) {
    const result = bill(cursor);
    assert.deepEqual(result.edges, [], 'an unrecorded change fired');
    assert.deepEqual(
      result.gaps,
      cursor
        ? [gap('gap.unrevisioned', 2)]
        : [gap('gap.activation-unproven', 1), gap('gap.unrevisioned', 2)],
      'an unrecorded executor change was carried silently',
    );
    assert.equal(result.truth, true);
  }
});

test('F6: the archive state is replayed; a restore is an edge', () => {
  const restored = replay({
    cursor: at(10, 600, 500, true),
    documents: [doc(11, { [ARCHIVED]: [true, false] })],
    current: at(11, 600),
  });
  assert.deepEqual(
    edgesOf(restored),
    [{ revision: 11, generation: 0 }],
    'a restore of a true record was not an edge',
  );
  assert.deepEqual(restored.gaps, []);
  // A rise, then an archive before the poll: the rise is owed (the run's
  // live-record check is the worker's), and the stored state is not true.
  const archivedLater = replay({
    documents: [
      doc(11, { [reading]: [400, 600] }),
      doc(12, { [ARCHIVED]: [false, true] }),
    ],
    current: at(12, 600, 500, true),
  });
  assert.deepEqual(edgesOf(archivedLater), [{ revision: 11, generation: 0 }]);
  assert.equal(archivedLater.truth, false);
});

test('F5: every document of a busy record is replayed', () => {
  const labels = Array.from({ length: 600 }, (_, index) => doc(13 + index, {}));
  const result = replay({
    documents: [
      doc(11, { [reading]: [400, 600] }),
      doc(12, { [reading]: [600, 100] }),
      ...labels,
    ],
    current: at(612, 100),
  });
  assert.deepEqual(edgesOf(result), [{ revision: 11, generation: 0 }]);
  assert.deepEqual(result.gaps, []);
});

test('A7: the baseline replays forward from creation and owes only writes after activation', () => {
  const activatedAt = new Date('2026-11-29T00:00:00Z');
  const before = '2026-11-28T12:00:00Z';
  const after = '2026-11-29T06:00:00Z';
  const created = (when: string, meter: number) =>
    doc(
      1,
      { [reading]: [null, meter], [nextService]: [null, 500] },
      {
        at: when,
        creation: true,
      },
    );
  // Already at 501 before activation: quiet.
  const quiet = replay({
    cursor: null,
    activatedAt,
    documents: [
      created(before, 400),
      doc(2, { [reading]: [400, 501] }, { at: before }),
    ],
    current: at(2, 501),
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
      doc(3, { [reading]: [499, 501] }, { at: after }),
      doc(2, { [reading]: [400, 499] }, { at: before }),
      created(before, 400),
    ],
    current: at(3, 501),
  });
  assert.deepEqual(edgesOf(crossed), [{ revision: 3, generation: 0 }]);
  // Created after activation already true: its creation is the edge.
  const fresh = replay({
    cursor: null,
    activatedAt,
    documents: [created(after, 700)],
    current: at(1, 700),
  });
  assert.deepEqual(edgesOf(fresh), [{ revision: 1, generation: 0 }]);
  // No document proves the state at activation: no fire, a visible gap.
  for (const meter of [700, 100]) {
    const unproven = replay({
      cursor: null,
      activatedAt,
      current: at(3, meter),
    });
    assert.deepEqual(unproven.edges, []);
    assert.deepEqual(unproven.gaps, [gap('gap.activation-unproven', 1, 3)]);
  }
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
    current: at(11, 900, 500, true),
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
