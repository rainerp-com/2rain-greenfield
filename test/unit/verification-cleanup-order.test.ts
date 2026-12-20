/**
 * PUBLISH-SPEED-3-CLEANUP: release verification archives its probe records in
 * dependency order on at most three workers. A child (the source of a
 * relation) is always archived before its parent (the target); strongly
 * connected entities form one group archived newest first, one at a time;
 * nothing is retried; the first error surfaces only after the archives in
 * flight have settled.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  archiveGuardCouplings,
  archiveInDependencyOrder,
  cleanupPlan,
  serialCleanupPlan,
} from '../../packages/postgres-provider/src/verification-cleanup-order.js';

const rel = (sourceEntityId: string, targetEntityId: string) => ({
  sourceEntityId,
  targetEntityId,
});

// chain: c3 -> c2 -> c1; diamond: d4 -> d2 -> d1, d4 -> d3 -> d1;
// self-reference: s -> s; cycle: y1 -> y2 -> y3 -> y1, and y1 -> c1.
const relations = [
  rel('c3', 'c2'),
  rel('c2', 'c1'),
  rel('d4', 'd2'),
  rel('d4', 'd3'),
  rel('d2', 'd1'),
  rel('d3', 'd1'),
  rel('s', 's'),
  rel('y1', 'y2'),
  rel('y2', 'y3'),
  rel('y3', 'y1'),
  rel('y1', 'c1'),
];

interface Rec {
  readonly entityId: string;
  readonly id: string;
}

// Creation order: every parent before its children (a child needs its id).
const records: Rec[] = [
  'c1',
  'd1',
  's',
  'c2',
  'd2',
  'd3',
  's',
  'y1',
  'y2',
  'y3',
  'c3',
  'd4',
  'y1',
  's',
].map((entityId, i) => ({ entityId, id: `${entityId}#${String(i)}` }));

function assertChildrenFirst(order: readonly Rec[]) {
  const first = new Map<string, number>();
  const last = new Map<string, number>();
  order.forEach((record, i) => {
    if (!first.has(record.entityId)) first.set(record.entityId, i);
    last.set(record.entityId, i);
  });
  const plan = cleanupPlan([], relations);
  for (const { sourceEntityId, targetEntityId } of relations) {
    if (plan.groupOf.get(sourceEntityId) === plan.groupOf.get(targetEntityId))
      continue;
    assert.ok(
      last.get(sourceEntityId)! < first.get(targetEntityId)!,
      `${targetEntityId} archived before its child ${sourceEntityId}`,
    );
  }
}

test('groups: a self-reference and a cycle are one group each; a chain and a diamond are not', () => {
  const plan = cleanupPlan(['x'], relations);
  assert.deepEqual(plan.groups, [
    ['c1'],
    ['c2'],
    ['c3'],
    ['d1'],
    ['d2'],
    ['d3'],
    ['d4'],
    ['s'],
    ['x'],
    ['y1', 'y2', 'y3'],
  ]);
  const g = (id: string) => plan.groupOf.get(id)!;
  assert.deepEqual(plan.successors[g('d4')], [g('d2'), g('d3')]);
  assert.equal(plan.predecessors[g('d1')], 2);
  assert.equal(plan.predecessors[g('c1')], 2, 'c2 and the cycle');
  assert.deepEqual(plan.successors[g('s')], [], 'a self-reference is no edge');
});

test('one worker: a deterministic order, children before parents, newest first inside a group', async () => {
  const runs: string[][] = [];
  for (let run = 0; run < 3; run++) {
    const order: Rec[] = [];
    await archiveInDependencyOrder(
      records,
      cleanupPlan([], relations),
      1,
      async (record) => {
        order.push(record);
      },
    );
    assertChildrenFirst(order);
    runs.push(order.map((record) => record.id));
  }
  assert.deepEqual(runs[1], runs[0]);
  assert.deepEqual(runs[2], runs[0]);
  assert.deepEqual(runs[0], [
    's#13',
    's#6',
    's#2',
    'y1#12',
    'y3#9',
    'y2#8',
    'y1#7',
    'd4#11',
    'c3#10',
    'd3#5',
    'd2#4',
    'c2#3',
    'd1#1',
    'c1#0',
  ]);
});

test('three workers: every record once, children before parents, one group never runs twice at a time', async () => {
  for (let seed = 1; seed <= 25; seed++) {
    const order: Rec[] = [];
    const inFlight = new Set<string>();
    let most = 0;
    let rng = seed;
    await archiveInDependencyOrder(
      records,
      cleanupPlan([], relations),
      3,
      async (record) => {
        const group = cleanupPlan([], relations).groupOf.get(record.entityId)!;
        const key = String(group);
        assert.ok(!inFlight.has(key), 'two records of one group at once');
        inFlight.add(key);
        most = Math.max(most, inFlight.size);
        rng = (rng * 1103515245 + 12345) % 2147483648;
        await new Promise((resolve) => setTimeout(resolve, rng % 5));
        inFlight.delete(key);
        order.push(record);
      },
    );
    assert.deepEqual(
      order.map((r) => r.id).sort(),
      records.map((r) => r.id).sort(),
    );
    assertChildrenFirst(order);
    assert.ok(most <= 3);
  }
});

test('serial plan: exactly the serial cleanup, every record newest first', async () => {
  const order: string[] = [];
  await archiveInDependencyOrder(
    records,
    serialCleanupPlan(records.map((r) => r.entityId)),
    1,
    async (record) => {
      order.push(record.id);
    },
  );
  assert.deepEqual(
    order,
    [...records].reverse().map((r) => r.id),
  );
});

test('a failure stops the hand-out, settles the archives in flight, then surfaces; nothing is retried', async () => {
  const started = new Set<string>();
  const settled = new Set<string>();
  const calls = new Map<string, number>();
  let atSurface: { started: number; settled: number } | undefined;
  const failure = new Error('MODULE_ARCHIVE_RESTRICTED');
  await assert.rejects(
    archiveInDependencyOrder(
      records,
      cleanupPlan([], relations),
      3,
      async (record) => {
        calls.set(record.id, (calls.get(record.id) ?? 0) + 1);
        started.add(record.id);
        if (record.id === 'y1#12') throw failure;
        // The archives in flight beside the failure finish later.
        await new Promise((resolve) => setTimeout(resolve, 20));
        settled.add(record.id);
      },
    ).catch((error: unknown) => {
      atSurface = { started: started.size, settled: settled.size };
      throw error;
    }),
    (error) => error === failure,
  );
  assert.ok(atSurface);
  assert.ok(
    atSurface.started > 1,
    'no archive was in flight beside the failure',
  );
  assert.equal(
    atSurface.settled,
    atSurface.started - 1,
    'the error surfaced before the archives in flight settled',
  );
  assert.ok(
    [...calls.values()].every((n) => n === 1),
    'a record was retried',
  );
  assert.ok(calls.size < records.length, 'records were handed out after it');
});

test('worker bound: 1-3 only', () => {
  assert.throws(
    () => archiveInDependencyOrder([], cleanupPlan([], []), 4, async () => {}),
    RangeError,
  );
  assert.throws(
    () => archiveInDependencyOrder([], cleanupPlan([], []), 0, async () => {}),
    RangeError,
  );
});

test('the open-invoice lock couples the billed line, the invoice and its lines; unreadable generations couple everything', () => {
  const declared = [
    {
      relationId: 'r.billed',
      sourceEntityId: 'job_line',
      targetEntityId: 'job',
    },
    {
      relationId: 'r.inv',
      sourceEntityId: 'inv_line',
      targetEntityId: 'invoice',
    },
  ];
  const surface = {
    documentGenerations: [
      {
        target: {
          kind: 'bill',
          documentEntityId: 'invoice',
          lines: { relationId: 'r.billed', lock: 'notOnInvoice' },
        },
      },
      { target: { kind: 'raise' } },
    ],
  };
  const coupled = archiveGuardCouplings(declared, surface, ['job_line']);
  assert.deepEqual(coupled, [['job_line', 'invoice', 'inv_line']]);
  const plan = cleanupPlan([], declared, coupled);
  assert.equal(plan.groupOf.get('job_line'), plan.groupOf.get('inv_line'));
  assert.deepEqual(archiveGuardCouplings(declared, {}, ['a']), []);
  assert.deepEqual(
    archiveGuardCouplings(declared, { documentGenerations: 'x' }, ['a', 'b']),
    [['a', 'b']],
  );
});
