"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PUBLISH-SPEED-3-CLEANUP: release verification archives its probe records in
 * dependency order on at most three workers. A child (the source of a
 * relation) is always archived before its parent (the target); strongly
 * connected entities form one group archived newest first, one at a time;
 * nothing is retried; the first error surfaces only after the archives in
 * flight have settled.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const node_events_1 = require("node:events");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const verification_cleanup_order_js_1 = require("../../packages/postgres-provider/src/verification-cleanup-order.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const rel = (sourceEntityId, targetEntityId) => ({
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
// Creation order: every parent before its children (a child needs its id).
const records = [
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
function assertChildrenFirst(order) {
    const first = new Map();
    const last = new Map();
    order.forEach((record, i) => {
        if (!first.has(record.entityId))
            first.set(record.entityId, i);
        last.set(record.entityId, i);
    });
    const plan = (0, verification_cleanup_order_js_1.cleanupPlan)([], relations);
    for (const { sourceEntityId, targetEntityId } of relations) {
        if (plan.groupOf.get(sourceEntityId) === plan.groupOf.get(targetEntityId))
            continue;
        strict_1.default.ok(last.get(sourceEntityId) < first.get(targetEntityId), `${targetEntityId} archived before its child ${sourceEntityId}`);
    }
}
(0, node_test_1.default)('groups: a self-reference and a cycle are one group each; a chain and a diamond are not', () => {
    const plan = (0, verification_cleanup_order_js_1.cleanupPlan)(['x'], relations);
    strict_1.default.deepEqual(plan.groups, [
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
    const g = (id) => plan.groupOf.get(id);
    strict_1.default.deepEqual(plan.successors[g('d4')], [g('d2'), g('d3')]);
    strict_1.default.equal(plan.predecessors[g('d1')], 2);
    strict_1.default.equal(plan.predecessors[g('c1')], 2, 'c2 and the cycle');
    strict_1.default.deepEqual(plan.successors[g('s')], [], 'a self-reference is no edge');
});
(0, node_test_1.default)('one worker: a deterministic order, children before parents, newest first inside a group', async () => {
    const runs = [];
    for (let run = 0; run < 3; run++) {
        const order = [];
        await (0, verification_cleanup_order_js_1.archiveInDependencyOrder)(records, (0, verification_cleanup_order_js_1.cleanupPlan)([], relations), 1, async (record) => {
            order.push(record);
        });
        assertChildrenFirst(order);
        runs.push(order.map((record) => record.id));
    }
    strict_1.default.deepEqual(runs[1], runs[0]);
    strict_1.default.deepEqual(runs[2], runs[0]);
    strict_1.default.deepEqual(runs[0], [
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
(0, node_test_1.default)('three workers: every record once, children before parents, one group never runs twice at a time', async () => {
    for (let seed = 1; seed <= 25; seed++) {
        const order = [];
        const inFlight = new Set();
        let most = 0;
        let rng = seed;
        await (0, verification_cleanup_order_js_1.archiveInDependencyOrder)(records, (0, verification_cleanup_order_js_1.cleanupPlan)([], relations), 3, async (record) => {
            const group = (0, verification_cleanup_order_js_1.cleanupPlan)([], relations).groupOf.get(record.entityId);
            const key = String(group);
            strict_1.default.ok(!inFlight.has(key), 'two records of one group at once');
            inFlight.add(key);
            most = Math.max(most, inFlight.size);
            rng = (rng * 1103515245 + 12345) % 2147483648;
            await new Promise((resolve) => setTimeout(resolve, rng % 5));
            inFlight.delete(key);
            order.push(record);
        });
        strict_1.default.deepEqual(order.map((r) => r.id).sort(), records.map((r) => r.id).sort());
        assertChildrenFirst(order);
        strict_1.default.ok(most <= 3);
    }
});
(0, node_test_1.default)('entity types without probe records never start a later group early or twice', async () => {
    // Batch 247 (supplier bills): a0 has no record and sorts before b, its
    // parent. Finishing a0 made b ready, and the start-up pass then started b
    // again, so b's parent c was released while a record of b was still live.
    const run = async (edges, created, workers, label) => {
        const live = new Set(created);
        const started = [];
        await (0, verification_cleanup_order_js_1.archiveInDependencyOrder)(created, (0, verification_cleanup_order_js_1.cleanupPlan)(created.map((record) => record.entityId), edges.map(([from, to]) => rel(from, to))), workers, async (record) => {
            strict_1.default.ok(!started.includes(record), `${label}: ${record.id} was archived twice`);
            started.push(record);
            for (const [from, to] of edges)
                if (to === record.entityId)
                    strict_1.default.ok(![...live].some((other) => other.entityId === from), `${label}: ${record.id} was archived before its live child of ${from}`);
            await new Promise((resolve) => setImmediate(resolve));
            live.delete(record);
        });
        strict_1.default.equal(live.size, 0, `${label}: a record was left live`);
    };
    const rec = (entityId, i) => ({
        entityId,
        id: `${entityId}#${String(i)}`,
    });
    await run([
        ['a0', 'b'],
        ['b', 'c'],
    ], [rec('c', 0), rec('b', 1), rec('b', 2)], 3, 'the supplier-bill shape');
    // Seeded layouts: ten types in shuffled names, about half without records.
    let seed = 247;
    const random = (bound) => {
        seed = (seed * 48271) % 2147483647;
        return seed % bound;
    };
    for (let layout = 0; layout < 500; layout++) {
        const names = [...'abcdefghij'];
        for (let i = names.length - 1; i > 0; i--) {
            const j = random(i + 1);
            [names[i], names[j]] = [names[j], names[i]];
        }
        // names[i] may only point at an earlier name, so there is no cycle and
        // creating in this order creates every parent before its children.
        const edges = [];
        for (let i = 1; i < names.length; i++)
            for (let j = 0; j < i; j++)
                if (random(4) === 0)
                    edges.push([names[i], names[j]]);
        const created = names.flatMap((name, i) => random(2) === 0
            ? []
            : Array.from({ length: 1 + random(3) }, (_, n) => rec(name, i * 10 + n)));
        for (const workers of [1, 3])
            await run(edges, created, workers, `layout ${String(layout)}`);
    }
});
(0, node_test_1.default)('serial plan: exactly the serial cleanup, every record newest first', async () => {
    const order = [];
    await (0, verification_cleanup_order_js_1.archiveInDependencyOrder)(records, (0, verification_cleanup_order_js_1.serialCleanupPlan)(records.map((r) => r.entityId)), 1, async (record) => {
        order.push(record.id);
    });
    strict_1.default.deepEqual(order, [...records].reverse().map((r) => r.id));
});
(0, node_test_1.default)('a failure stops the hand-out, settles the archives in flight, then surfaces; nothing is retried', async () => {
    const started = new Set();
    const settled = new Set();
    const calls = new Map();
    let atSurface;
    const failure = new Error('MODULE_ARCHIVE_RESTRICTED');
    await strict_1.default.rejects((0, verification_cleanup_order_js_1.archiveInDependencyOrder)(records, (0, verification_cleanup_order_js_1.cleanupPlan)([], relations), 3, async (record) => {
        calls.set(record.id, (calls.get(record.id) ?? 0) + 1);
        started.add(record.id);
        if (record.id === 'y1#12')
            throw failure;
        // The archives in flight beside the failure finish later.
        await new Promise((resolve) => setTimeout(resolve, 20));
        settled.add(record.id);
    }).catch((error) => {
        atSurface = { started: started.size, settled: settled.size };
        throw error;
    }), (error) => error === failure);
    strict_1.default.ok(atSurface);
    strict_1.default.ok(atSurface.started > 1, 'no archive was in flight beside the failure');
    strict_1.default.equal(atSurface.settled, atSurface.started - 1, 'the error surfaced before the archives in flight settled');
    strict_1.default.ok([...calls.values()].every((n) => n === 1), 'a record was retried');
    strict_1.default.ok(calls.size < records.length, 'records were handed out after it');
});
(0, node_test_1.default)('worker bound: 1-3 only', () => {
    strict_1.default.throws(() => (0, verification_cleanup_order_js_1.archiveInDependencyOrder)([], (0, verification_cleanup_order_js_1.cleanupPlan)([], []), 4, async () => { }), RangeError);
    strict_1.default.throws(() => (0, verification_cleanup_order_js_1.archiveInDependencyOrder)([], (0, verification_cleanup_order_js_1.cleanupPlan)([], []), 0, async () => { }), RangeError);
});
(0, node_test_1.default)('the open-invoice lock couples the billed line, the invoice and its lines; unreadable generations couple everything', () => {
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
    const coupled = (0, verification_cleanup_order_js_1.archiveGuardCouplings)(declared, surface, ['job_line']);
    strict_1.default.deepEqual(coupled, [['job_line', 'invoice', 'inv_line']]);
    const plan = (0, verification_cleanup_order_js_1.cleanupPlan)([], declared, coupled);
    strict_1.default.equal(plan.groupOf.get('job_line'), plan.groupOf.get('inv_line'));
    strict_1.default.deepEqual((0, verification_cleanup_order_js_1.archiveGuardCouplings)(declared, {}, ['a']), []);
    strict_1.default.deepEqual((0, verification_cleanup_order_js_1.archiveGuardCouplings)(declared, { documentGenerations: 'x' }, ['a', 'b']), [['a', 'b']]);
});
// Review of 6661a99e4 (H2, M2, M3, M5, M1): the declared facts the order is
// built from, the pool the workers are sized from, and the deadlock retry log.
const relId = (relationId, sourceEntityId, targetEntityId) => ({
    relationId,
    sourceEntityId,
    targetEntityId,
});
const facts = (over) => ({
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
const sameGroup = (plan, ids) => new Set(ids.map((id) => plan.groupOf.get(id))).size === 1;
(0, node_test_1.default)("H2: every quantity entry's subject, unit, conversion and owner are one group, so the unit outlives the fixture clear", () => {
    // subject -> owner, conversion -> unit (from and to), conversion -> owner;
    // no relation from the subject to the unit.
    const order = (0, verification_cleanup_order_js_1.verificationCleanupOrder)(facts({
        entityIds: ['subject', 'unit', 'conversion', 'owner', 'other'],
        relations: [
            relId('r1', 'subject', 'owner'),
            relId('r2', 'conversion', 'unit'),
            relId('r3', 'conversion', 'owner'),
        ],
        quantityEntries: [['subject', 'unit', 'conversion', 'owner']],
        fixtureEntityIds: ['subject'],
    }));
    strict_1.default.equal(order.serialReason, null);
    strict_1.default.equal(order.nested, true);
    strict_1.default.ok(sameGroup(order.plan, ['subject', 'unit', 'conversion', 'owner']), "a quantity entry's unit can be archived while its subject still waits for its fixture clear");
    strict_1.default.ok(!sameGroup(order.plan, ['subject', 'other']));
    // Two entries are one set: one worker at a time holds a second connection.
    const two = (0, verification_cleanup_order_js_1.verificationCleanupOrder)(facts({
        entityIds: ['s1', 'u1', 'c1', 's2', 'u2', 'c2'],
        quantityEntries: [
            ['s1', 'u1', 'c1'],
            ['s2', 'u2', 'c2'],
        ],
    }));
    strict_1.default.ok(sameGroup(two.plan, ['s1', 'u1', 'c1', 's2', 'u2', 'c2']));
});
(0, node_test_1.default)('H2: a dependency the declared facts cannot prove uses the serial order', () => {
    const fixture = (0, verification_cleanup_order_js_1.verificationCleanupOrder)(facts({
        entityIds: ['a', 'b', 'c'],
        fixtureEntityIds: ['a'],
    }));
    strict_1.default.match(fixture.serialReason ?? 'scheduled', /a fixture on a, which no quantity entry names/u, 'a fixture no quantity entry names was scheduled, not serial');
    strict_1.default.equal(fixture.plan.groups.length, 1);
    const hold = (0, verification_cleanup_order_js_1.verificationCleanupOrder)(facts({
        entityIds: ['host', 'line', 'x'],
        stockHolds: [{ host: 'host', line: 'line', reservation: null }],
    }));
    strict_1.default.match(hold.serialReason ?? 'scheduled', /no resolvable reservation/u, 'a stock hold with no reservation entity was scheduled, not serial');
    strict_1.default.equal(hold.plan.groups.length, 1);
    const totals = (0, verification_cleanup_order_js_1.verificationCleanupOrder)(facts({
        entityIds: ['line', 'header'],
        totalled: [{ lineEntityId: 'line', headerEntityIds: null }],
    }));
    strict_1.default.match(totals.serialReason ?? 'scheduled', /cannot be read/u, 'unreadable totalled relations were scheduled, not serial');
    strict_1.default.equal((0, verification_cleanup_order_js_1.verificationCleanupOrder)(facts({ entityIds: ['a', 'b'] }), true)
        .serialReason, 'serial order requested');
});
(0, node_test_1.default)('H2: a stock-hold host, its line and the reservation entity are one group', () => {
    const order = (0, verification_cleanup_order_js_1.verificationCleanupOrder)(facts({
        entityIds: ['host', 'line', 'reservation', 'item'],
        relations: [relId('r1', 'line', 'host'), relId('r2', 'line', 'item')],
        stockHolds: [{ host: 'host', line: 'line', reservation: 'reservation' }],
    }));
    strict_1.default.equal(order.serialReason, null);
    strict_1.default.ok(sameGroup(order.plan, ['host', 'line', 'reservation']), 'a hold host and its reservations can be archived at once');
    strict_1.default.ok(!sameGroup(order.plan, ['host', 'item']));
});
(0, node_test_1.default)('M3: line entities that lock shared headers in their own order are one group', () => {
    const order = (0, verification_cleanup_order_js_1.verificationCleanupOrder)(facts({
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
    }));
    strict_1.default.ok(sameGroup(order.plan, ['l1', 'l2']), 'two line entities locking the same headers can run at once');
    strict_1.default.ok(!sameGroup(order.plan, ['l1', 'l3']));
});
(0, node_test_1.default)('M5: every company-owned entity is archived before the probe company', async () => {
    const order = (0, verification_cleanup_order_js_1.verificationCleanupOrder)(facts({
        entityIds: ['company', 'order', 'note'],
        masterEntityId: 'company',
        companyEntityIds: ['order', 'note', 'company'],
    }));
    const archived = [];
    await (0, verification_cleanup_order_js_1.archiveInDependencyOrder)(
    // The company is created first; its archive is the quickest.
    [
        { entityId: 'company', id: 'c' },
        { entityId: 'order', id: 'o' },
        { entityId: 'note', id: 'n' },
    ], order.plan, 3, async (record) => {
        if (record.entityId !== 'company')
            for (let i = 0; i < 3; i++)
                await new Promise((resolve) => setImmediate(resolve));
        archived.push(record.entityId);
    });
    strict_1.default.equal(archived.at(-1), 'company', 'the probe company was archived before a record of it');
});
class FakePool extends node_events_1.EventEmitter {
    options;
    totalCount = 0;
    idleCount = 0;
    waitingCount = 0;
    constructor(max) {
        super();
        this.options = { max };
    }
}
(0, node_test_1.default)('M2: the workers are sized from the free connections, keeping one free and one for the fixture clear', () => {
    const more = 'the cleanup could need more connections than are free';
    const pool = new FakePool(4);
    strict_1.default.equal((0, verification_cleanup_order_js_1.cleanupWorkers)(pool, false), 3, more);
    strict_1.default.equal((0, verification_cleanup_order_js_1.cleanupWorkers)(pool, true), 2, more);
    pool.totalCount = 2; // both checked out
    strict_1.default.equal((0, verification_cleanup_order_js_1.cleanupWorkers)(pool, false), 1, more);
    strict_1.default.equal((0, verification_cleanup_order_js_1.cleanupWorkers)(pool, true), 1, more);
    pool.idleCount = 2; // both idle again
    strict_1.default.equal((0, verification_cleanup_order_js_1.cleanupWorkers)(pool, true), 2, more);
    strict_1.default.equal((0, verification_cleanup_order_js_1.cleanupWorkers)(new FakePool(6), true), 3, more);
    strict_1.default.equal((0, verification_cleanup_order_js_1.cleanupWorkers)(new FakePool(1), false), 1, more);
});
(0, node_test_1.default)('M2: a connection wait ends with a named error instead of hanging', async () => {
    const pool = new FakePool(4);
    pool.waitingCount = 1;
    const watch = (0, verification_cleanup_order_js_1.watchConnectionWaits)(pool, 60, 5);
    // The watch's timer is unref'd (it never holds a process open); the
    // archives in flight do in production, this timer does here.
    const alive = setTimeout(() => undefined, 1000);
    const started = Date.now();
    const hung = new Promise((_, reject) => setTimeout(() => reject(new Error('a connection wait hung instead of failing by name')), 900));
    hung.catch(() => undefined);
    await strict_1.default.rejects(Promise.race([watch.wait, hung]), (error) => {
        strict_1.default.equal(error.message.includes('hung instead'), false, error.message);
        strict_1.default.equal(error.code, 'VERIFICATION_CLEANUP_CONNECTION_WAIT');
        return true;
    });
    strict_1.default.ok(Date.now() - started >= 55);
    clearTimeout(alive);
    watch.stop();
    // A pool that keeps handing out connections is not a hang.
    const busy = new FakePool(4);
    busy.waitingCount = 1;
    const live = (0, verification_cleanup_order_js_1.watchConnectionWaits)(busy, 60, 5);
    const ticker = setInterval(() => busy.emit('acquire'), 10);
    let rejected = false;
    live.wait.catch(() => (rejected = true));
    await new Promise((resolve) => setTimeout(resolve, 200));
    clearInterval(ticker);
    live.stop();
    strict_1.default.equal(rejected, false, 'a pool that hands out connections was called a hang');
    strict_1.default.equal(busy.listenerCount('acquire'), 0);
});
(0, node_test_1.default)('M1: a deadlock retry is told to the cleanup (it logs and counts it); a second deadlock surfaces', async () => {
    const context = await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
        environmentId: 'a1000000-0000-4000-8000-000000000001',
        principalId: 'aa000000-0000-4000-8000-000000000001',
        tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    })).enter({});
    const deadlock = () => Object.assign(new Error('deadlock detected'), { code: '40P01' });
    let connects = 0;
    const pool = {
        connect: async () => {
            connects++;
            throw deadlock();
        },
    };
    const told = [];
    await strict_1.default.rejects(request_context_js_1.deadlockRetryNotice.run((error) => told.push(error.message), () => (0, request_context_js_1.withIdempotentTransaction)(pool, context, async () => 1)), /deadlock detected/u);
    strict_1.default.equal(connects, 2, 'one retry, no more');
    strict_1.default.deepEqual(told, ['deadlock detected'], 'a deadlock retry was silent');
});
