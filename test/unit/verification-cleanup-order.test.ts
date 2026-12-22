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

import { EventEmitter } from 'node:events';

import type { Pool } from 'pg';

import {
  deadlockRetryNotice,
  withIdempotentTransaction,
} from '../../packages/postgres-provider/src/request-context.js';
import {
  archiveGuardCouplings,
  archiveInDependencyOrder,
  cleanupPlan,
  cleanupWorkers,
  serialCleanupPlan,
  verificationCleanupOrder,
  watchConnectionWaits,
  type CleanupFacts,
} from '../../packages/postgres-provider/src/verification-cleanup-order.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';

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

test('entity types without probe records never start a later group early or twice', async () => {
  // Batch 247 (supplier bills): a0 has no record and sorts before b, its
  // parent. Finishing a0 made b ready, and the start-up pass then started b
  // again, so b's parent c was released while a record of b was still live.
  const run = async (
    edges: readonly (readonly [string, string])[],
    created: readonly Rec[],
    workers: number,
    label: string,
  ) => {
    const live = new Set(created);
    const started: Rec[] = [];
    await archiveInDependencyOrder(
      created,
      cleanupPlan(
        created.map((record) => record.entityId),
        edges.map(([from, to]) => rel(from, to)),
      ),
      workers,
      async (record) => {
        assert.ok(
          !started.includes(record),
          `${label}: ${record.id} was archived twice`,
        );
        started.push(record);
        for (const [from, to] of edges)
          if (to === record.entityId)
            assert.ok(
              ![...live].some((other) => other.entityId === from),
              `${label}: ${record.id} was archived before its live child of ${from}`,
            );
        await new Promise((resolve) => setImmediate(resolve));
        live.delete(record);
      },
    );
    assert.equal(live.size, 0, `${label}: a record was left live`);
  };
  const rec = (entityId: string, i: number): Rec => ({
    entityId,
    id: `${entityId}#${String(i)}`,
  });
  await run(
    [
      ['a0', 'b'],
      ['b', 'c'],
    ],
    [rec('c', 0), rec('b', 1), rec('b', 2)],
    3,
    'the supplier-bill shape',
  );
  // Seeded layouts: ten types in shuffled names, about half without records.
  let seed = 247;
  const random = (bound: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % bound;
  };
  for (let layout = 0; layout < 500; layout++) {
    const names = [...'abcdefghij'];
    for (let i = names.length - 1; i > 0; i--) {
      const j = random(i + 1);
      [names[i], names[j]] = [names[j]!, names[i]!];
    }
    // names[i] may only point at an earlier name, so there is no cycle and
    // creating in this order creates every parent before its children.
    const edges: [string, string][] = [];
    for (let i = 1; i < names.length; i++)
      for (let j = 0; j < i; j++)
        if (random(4) === 0) edges.push([names[i]!, names[j]!]);
    const created = names.flatMap((name, i) =>
      random(2) === 0
        ? []
        : Array.from({ length: 1 + random(3) }, (_, n) =>
            rec(name, i * 10 + n),
          ),
    );
    for (const workers of [1, 3])
      await run(edges, created, workers, `layout ${String(layout)}`);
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

// Review of 6661a99e4 (H2, M2, M3, M5, M1): the declared facts the order is
// built from, the pool the workers are sized from, and the deadlock retry log.
const relId = (
  relationId: string,
  sourceEntityId: string,
  targetEntityId: string,
) => ({
  relationId,
  sourceEntityId,
  targetEntityId,
});
const facts = (over: Partial<CleanupFacts>): CleanupFacts => ({
  entityIds: [],
  relations: [],
  surfacePayload: {},
  masterEntityId: null,
  companyEntityIds: [],
  quantityEntries: [],
  fixtureEntityIds: [],
  stockHolds: [],
  totalled: [],
  ...over,
});
const sameGroup = (plan: ReturnType<typeof cleanupPlan>, ids: string[]) =>
  new Set(ids.map((id) => plan.groupOf.get(id))).size === 1;

test("H2: every quantity entry's subject, unit, conversion and owner are one group, so the unit outlives the fixture clear", () => {
  // subject -> owner, conversion -> unit (from and to), conversion -> owner;
  // no relation from the subject to the unit.
  const order = verificationCleanupOrder(
    facts({
      entityIds: ['subject', 'unit', 'conversion', 'owner', 'other'],
      relations: [
        relId('r1', 'subject', 'owner'),
        relId('r2', 'conversion', 'unit'),
        relId('r3', 'conversion', 'owner'),
      ],
      quantityEntries: [['subject', 'unit', 'conversion', 'owner']],
      fixtureEntityIds: ['subject'],
    }),
  );
  assert.equal(order.serialReason, null);
  assert.equal(order.nested, true);
  assert.ok(
    sameGroup(order.plan, ['subject', 'unit', 'conversion', 'owner']),
    "a quantity entry's unit can be archived while its subject still waits for its fixture clear",
  );
  assert.ok(!sameGroup(order.plan, ['subject', 'other']));
  // Two entries are one set: one worker at a time holds a second connection.
  const two = verificationCleanupOrder(
    facts({
      entityIds: ['s1', 'u1', 'c1', 's2', 'u2', 'c2'],
      quantityEntries: [
        ['s1', 'u1', 'c1'],
        ['s2', 'u2', 'c2'],
      ],
    }),
  );
  assert.ok(sameGroup(two.plan, ['s1', 'u1', 'c1', 's2', 'u2', 'c2']));
});

test('H2: a dependency the declared facts cannot prove uses the serial order', () => {
  const fixture = verificationCleanupOrder(
    facts({
      entityIds: ['a', 'b', 'c'],
      fixtureEntityIds: ['a'],
    }),
  );
  assert.match(
    fixture.serialReason ?? 'scheduled',
    /a fixture on a, which no quantity entry names/u,
    'a fixture no quantity entry names was scheduled, not serial',
  );
  assert.equal(fixture.plan.groups.length, 1);
  const hold = verificationCleanupOrder(
    facts({
      entityIds: ['host', 'line', 'x'],
      stockHolds: [{ host: 'host', line: 'line', reservation: null }],
    }),
  );
  assert.match(
    hold.serialReason ?? 'scheduled',
    /no resolvable reservation/u,
    'a stock hold with no reservation entity was scheduled, not serial',
  );
  assert.equal(hold.plan.groups.length, 1);
  const totals = verificationCleanupOrder(
    facts({
      entityIds: ['line', 'header'],
      totalled: [{ lineEntityId: 'line', headerEntityIds: null }],
    }),
  );
  assert.match(
    totals.serialReason ?? 'scheduled',
    /cannot be read/u,
    'unreadable totalled relations were scheduled, not serial',
  );
  assert.equal(
    verificationCleanupOrder(facts({ entityIds: ['a', 'b'] }), true)
      .serialReason,
    'serial order requested',
  );
});

test('H2: a stock-hold host, its line and the reservation entity are one group', () => {
  const order = verificationCleanupOrder(
    facts({
      entityIds: ['host', 'line', 'reservation', 'item'],
      relations: [relId('r1', 'line', 'host'), relId('r2', 'line', 'item')],
      stockHolds: [{ host: 'host', line: 'line', reservation: 'reservation' }],
    }),
  );
  assert.equal(order.serialReason, null);
  assert.ok(
    sameGroup(order.plan, ['host', 'line', 'reservation']),
    'a hold host and its reservations can be archived at once',
  );
  assert.ok(!sameGroup(order.plan, ['host', 'item']));
});

test('M3: line entities that lock shared headers in their own order are one group', () => {
  const order = verificationCleanupOrder(
    facts({
      entityIds: ['l1', 'l2', 'l3', 'h1', 'h2', 'h3'],
      relations: [
        relId('a', 'l1', 'h1'),
        relId('b', 'l1', 'h2'),
        relId('c', 'l2', 'h2'),
        relId('d', 'l2', 'h1'),
        relId('e', 'l3', 'h3'),
      ],
      totalled: [
        { lineEntityId: 'l1', headerEntityIds: ['h1', 'h2'] },
        { lineEntityId: 'l2', headerEntityIds: ['h1', 'h2'] },
        { lineEntityId: 'l3', headerEntityIds: ['h3'] },
      ],
    }),
  );
  assert.ok(
    sameGroup(order.plan, ['l1', 'l2']),
    'two line entities locking the same headers can run at once',
  );
  assert.ok(!sameGroup(order.plan, ['l1', 'l3']));
});

test('M5: every company-owned entity is archived before the probe company', async () => {
  const order = verificationCleanupOrder(
    facts({
      entityIds: ['company', 'order', 'note'],
      masterEntityId: 'company',
      companyEntityIds: ['order', 'note', 'company'],
    }),
  );
  const archived: string[] = [];
  await archiveInDependencyOrder(
    // The company is created first; its archive is the quickest.
    [
      { entityId: 'company', id: 'c' },
      { entityId: 'order', id: 'o' },
      { entityId: 'note', id: 'n' },
    ],
    order.plan,
    3,
    async (record) => {
      if (record.entityId !== 'company')
        for (let i = 0; i < 3; i++)
          await new Promise((resolve) => setImmediate(resolve));
      archived.push(record.entityId);
    },
  );
  assert.equal(
    archived.at(-1),
    'company',
    'the probe company was archived before a record of it',
  );
});

class FakePool extends EventEmitter {
  options: { max?: number };
  totalCount = 0;
  idleCount = 0;
  waitingCount = 0;
  constructor(max: number) {
    super();
    this.options = { max };
  }
}

test('M2: the workers are sized from the free connections, keeping one free and one for the fixture clear', () => {
  const more = 'the cleanup could need more connections than are free';
  const pool = new FakePool(4);
  assert.equal(cleanupWorkers(pool, false), 3, more);
  assert.equal(cleanupWorkers(pool, true), 2, more);
  pool.totalCount = 2; // both checked out
  assert.equal(cleanupWorkers(pool, false), 1, more);
  assert.equal(cleanupWorkers(pool, true), 1, more);
  pool.idleCount = 2; // both idle again
  assert.equal(cleanupWorkers(pool, true), 2, more);
  assert.equal(cleanupWorkers(new FakePool(6), true), 3, more);
  assert.equal(cleanupWorkers(new FakePool(1), false), 1, more);
});

test('M2: a connection wait ends with a named error instead of hanging', async () => {
  const pool = new FakePool(4);
  pool.waitingCount = 1;
  const watch = watchConnectionWaits(pool, 60, 5);
  // The watch's timer is unref'd (it never holds a process open); the
  // archives in flight do in production, this timer does here.
  const alive = setTimeout(() => undefined, 1000);
  const started = Date.now();
  const hung = new Promise<never>((_, reject) =>
    setTimeout(
      () =>
        reject(new Error('a connection wait hung instead of failing by name')),
      900,
    ),
  );
  hung.catch(() => undefined);
  await assert.rejects(
    Promise.race([watch.wait, hung]),
    (error: Error & { code?: string }) => {
      assert.equal(
        error.message.includes('hung instead'),
        false,
        error.message,
      );
      assert.equal(error.code, 'VERIFICATION_CLEANUP_CONNECTION_WAIT');
      return true;
    },
  );
  assert.ok(Date.now() - started >= 55);
  clearTimeout(alive);
  watch.stop();
  // A pool that keeps handing out connections is not a hang.
  const busy = new FakePool(4);
  busy.waitingCount = 1;
  const live = watchConnectionWaits(busy, 60, 5);
  const ticker = setInterval(() => busy.emit('acquire'), 10);
  let rejected = false;
  live.wait.catch(() => (rejected = true));
  await new Promise((resolve) => setTimeout(resolve, 200));
  clearInterval(ticker);
  live.stop();
  assert.equal(
    rejected,
    false,
    'a pool that hands out connections was called a hang',
  );
  assert.equal(busy.listenerCount('acquire'), 0);
});

test('M1: a deadlock retry is told to the cleanup (it logs and counts it); a second deadlock surfaces', async () => {
  const context = await new AuthenticatedRequestEntryAdapter(async () => ({
    environmentId: 'a1000000-0000-4000-8000-000000000001',
    principalId: 'aa000000-0000-4000-8000-000000000001',
    tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  })).enter({});
  const deadlock = () =>
    Object.assign(new Error('deadlock detected'), { code: '40P01' });
  let connects = 0;
  const pool = {
    connect: async () => {
      connects++;
      throw deadlock();
    },
  } as unknown as Pool;
  const told: string[] = [];
  await assert.rejects(
    deadlockRetryNotice.run(
      (error) => told.push(error.message),
      () => withIdempotentTransaction(pool, context, async () => 1),
    ),
    /deadlock detected/u,
  );
  assert.equal(connects, 2, 'one retry, no more');
  assert.deepEqual(told, ['deadlock detected'], 'a deadlock retry was silent');
});
