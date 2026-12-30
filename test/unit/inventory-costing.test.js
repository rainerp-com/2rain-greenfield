"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * INV-ENGINE-1 Oracle 3 (hand-computed goldens) and the engine's refusals.
 * Each silent-harm claim here has an expected-red entry in
 * test/evidence/INV-ENGINE-1.expected-red.json.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const index_js_1 = require("../../packages/domain/src/inventory/costing/index.js");
const COMPANY = 'company-a';
const TENANT = 'tenant-a';
const ENV = 'prod';
const SCOPE = { tenant: TENANT, environment: ENV };
const MINOR = { CAD: 2, JPY: 0 };
const ITEMS = ['steel', 'bolt', 'trailer', 'compressor', 'A', 'B', 'C'];
const lock = (item, company = COMPANY) => (0, index_js_1.poolLockKey)(TENANT, ENV, company, item);
const LOCKS = new Set(ITEMS.map((item) => lock(item)));
const CONTEXT = { ...SCOPE, locks: LOCKS, minorUnits: MINOR };
let clock = 0;
const order = (movement) => {
    clock += 1;
    return [
        `2026-12-11T00:00:${String(clock).padStart(6, '0')}Z`,
        '2026-12-11T00:00:00Z',
        'doc',
        'doc-1',
        movement,
        'line',
        movement,
    ];
};
let serial = 0;
const id = (prefix) => `${prefix}-${String((serial += 1))}`;
const receive = (item, quantity, unitCost, tracking = null) => {
    const movement = id('in');
    return {
        kind: 'inflow',
        movement,
        order: order(movement),
        item,
        tracking,
        quantity,
        cost: unitCost === null
            ? { kind: 'unknown' }
            : { kind: 'unitCost', currency: 'CAD', unitCost },
    };
};
const issue = (item, quantity, tracking = null) => {
    const movement = id('out');
    return {
        kind: 'outflow',
        movement,
        order: order(movement),
        item,
        tracking,
        quantity,
    };
};
const mirror = (original) => {
    const movement = id('mirror');
    return { kind: 'mirror', movement, order: order(movement), original };
};
function post(book, ...lines) {
    const result = (0, index_js_1.applyCostDocument)(book, { company: COMPANY, lines }, CONTEXT);
    if (!result.ok)
        strict_1.default.fail(`refused ${result.refusal.code}: ${result.refusal.message}`);
    return result;
}
const relief = (result, line = 0) => -(result.facts[line].components[0]?.minorDelta ?? 0n);
const cadValue = (book, item) => (0, index_js_1.poolView)(book, item).value.get('CAD')?.minor ?? 0n;
const fresh = (method) => (0, index_js_1.emptyCostBook)(COMPANY, method);
(0, node_test_1.test)('moving average 40.01 over four single issues relieves 1000, 1000, 1001, 1000 cents', () => {
    let book = post(fresh('movingAverage'), receive('A', '4', '10.0025')).book;
    strict_1.default.equal(cadValue(book, 'A'), 4001n);
    const reliefs = [];
    for (let index = 0; index < 4; index += 1) {
        const result = post(book, issue('A', '1'));
        reliefs.push(relief(result));
        book = result.book;
    }
    strict_1.default.deepEqual(reliefs, [1000n, 1000n, 1001n, 1000n], 'moving-average relief is not half up once per document');
    strict_1.default.equal(cadValue(book, 'A'), 0n);
});
(0, node_test_1.test)('a document that empties one pool hands over exactly its cents before rounding the rest', () => {
    // A: 5 units hold 1 cent; B: 5 units hold 2 cents. Five single-unit issues
    // of A (0.2 cent each) and one of B (0.4 cent) round to 1 cent in total;
    // the emptied pool A must give its cent, never B.
    let book = post(fresh('movingAverage'), receive('A', '5', '0.002'), receive('B', '5', '0.004')).book;
    strict_1.default.equal(cadValue(book, 'A'), 1n);
    strict_1.default.equal(cadValue(book, 'B'), 2n);
    const result = post(book, issue('A', '1'), issue('A', '1'), issue('A', '1'), issue('A', '1'), issue('A', '1'), issue('B', '1'));
    book = result.book;
    strict_1.default.equal((0, index_js_1.poolView)(book, 'A').value.get('CAD')?.minor ?? 0n, 0n, 'a pool at zero quantity kept a cent');
    strict_1.default.equal(cadValue(book, 'B'), 2n);
    strict_1.default.equal(result.totals.get('CAD'), -1n);
});
(0, node_test_1.test)('FIFO relieves the oldest layers: 10 @ 8 and 5 @ 11, ship 12 relieves 102.00 and leaves 3 @ 11.00', () => {
    const book = post(post(fresh('fifo'), receive('steel', '10', '8')).book, receive('steel', '5', '11')).book;
    const result = post(book, issue('steel', '12'));
    strict_1.default.equal(relief(result), 10200n, 'FIFO did not consume the oldest layer first');
    const view = (0, index_js_1.poolView)(result.book, 'steel');
    strict_1.default.equal(view.layers.length, 1);
    strict_1.default.equal(view.layers[0].remainingMinor, 3300n);
    strict_1.default.deepEqual(view.layers[0].remainingQuantity, { n: 3n, d: 1n });
});
(0, node_test_1.test)('FIFO layer capacity: tied remainders never take more cents than a layer holds', () => {
    // Layers of A, B and C each hold 1 cent over 5 units. Two issues of 2 units
    // from A and one of 2 units from each of B and C (0.4 cent each) round once
    // (1.6 cents -> 2); A's layer can give at most its one cent.
    let book = fresh('fifo');
    const l1 = receive('A', '5', '0.002');
    book = post(book, l1).book;
    book = post(book, receive('B', '5', '0.002'), receive('C', '5', '0.002')).book;
    const result = post(book, issue('A', '2'), issue('A', '2'), issue('B', '2'), issue('C', '2'));
    const consumedFromL1 = result.facts
        .filter((fact) => fact.item === 'A')
        .reduce((sum, fact) => sum - fact.components[0].minorDelta, 0n);
    strict_1.default.ok(consumedFromL1 <= 1n, 'a FIFO layer gave more cents than it held');
    strict_1.default.equal((0, index_js_1.poolView)(result.book, 'A').value.get('CAD')?.minor ?? 0n, 1n - consumedFromL1);
});
(0, node_test_1.test)('FIFO return after a price change restores the layers it consumed, not the oldest', () => {
    let book = post(fresh('fifo'), receive('steel', '10', '8')).book;
    book = post(book, issue('steel', '4')).book; // 32.00 from L1
    book = post(book, receive('steel', '10', '11')).book;
    const shipped = post(book, issue('steel', '8')); // L1 6 = 48.00, L2 2 = 22.00
    strict_1.default.equal(relief(shipped), 7000n);
    book = shipped.book;
    const returned = post(book, mirror(shipped.facts[0].movement));
    strict_1.default.equal(returned.totals.get('CAD'), 7000n);
    const layers = (0, index_js_1.poolView)(returned.book, 'steel').layers.map((layer) => [
        layer.remainingQuantity.n,
        layer.remainingMinor,
    ]);
    strict_1.default.deepEqual(layers, [
        [6n, 4800n],
        [10n, 11000n],
    ], 'the return restored cost to the wrong layers');
    // The next issue of 6 relieves the original 8.00 layer again.
    strict_1.default.equal(relief(post(returned.book, issue('steel', '6'))), 4800n);
});
(0, node_test_1.test)('moving-average return after a price change restores the stored cents exactly', () => {
    let book = post(fresh('movingAverage'), receive('A', '3', '10')).book;
    const shipped = post(book, issue('A', '1')); // 3000/3 = 1000
    book = post(shipped.book, receive('A', '1', '17.77')).book; // pool 2 @ 2000 + 1777
    const returned = post(book, mirror(shipped.facts[0].movement));
    strict_1.default.equal(returned.totals.get('CAD'), 1000n);
    strict_1.default.equal(cadValue(returned.book, 'A'), 4777n);
    strict_1.default.deepEqual(returned.facts[0].components[0].coveredQuantityDelta, {
        n: 1n,
        d: 1n,
    });
});
(0, node_test_1.test)('FIFO consumes the oldest layer of the serial physically issued', () => {
    let book = fresh('fifo');
    book = post(book, receive('compressor', '1', '500', 'S-1')).book;
    book = post(book, receive('compressor', '1', '650', 'S-2')).book;
    const result = post(book, issue('compressor', '1', 'S-2'));
    strict_1.default.equal(relief(result), 65000n, 'the serial issued was not the layer relieved');
    strict_1.default.deepEqual((0, index_js_1.poolView)(result.book, 'compressor').layers.map((layer) => layer.tracking), ['S-1']);
});
(0, node_test_1.test)('unknown cost is never zero: 8 known and 2 unknown issue partially covered and hold', () => {
    let book = fresh('movingAverage');
    book = post(book, receive('A', '8', '5'), receive('A', '2', null)).book;
    const result = post(book, issue('A', '5'));
    strict_1.default.equal(result.outcome, 'held', 'unknown cost was booked as known');
    strict_1.default.equal(result.facts[0].disposition, 'partial');
    strict_1.default.equal(relief(result), 2000n); // 4 covered units of 8 @ 5.00
    strict_1.default.deepEqual(result.facts[0].unvaluedQuantityDelta, { n: -1n, d: 1n });
});
(0, node_test_1.test)('once only: replaying a stored movement is refused and changes nothing', () => {
    const line = receive('A', '2', '3');
    const first = post(fresh('movingAverage'), line);
    // The same movement presented again later (a retried request) is refused.
    const later = {
        ...line,
        order: [...order(line.movement)],
    };
    const again = (0, index_js_1.applyCostDocument)(first.book, { company: COMPANY, lines: [later] }, CONTEXT);
    strict_1.default.equal(again.ok, false, 'a replayed movement was valued twice');
    strict_1.default.equal(again.ok ? '' : again.refusal.code, 'COST_MOVEMENT_REPLAYED');
});
(0, node_test_1.test)('a mirror restores its original once only', () => {
    const shipped = post(post(fresh('movingAverage'), receive('A', '3', '2')).book, issue('A', '1'));
    const back = post(shipped.book, mirror(shipped.facts[0].movement));
    const twice = (0, index_js_1.applyCostDocument)(back.book, { company: COMPANY, lines: [mirror(shipped.facts[0].movement)] }, CONTEXT);
    strict_1.default.equal(twice.ok ? '' : twice.refusal.code, 'COST_MIRROR_REPEATED', 'a return was restored twice');
});
(0, node_test_1.test)('the engine refuses a pool whose company-wide lock the caller does not hold', () => {
    const result = (0, index_js_1.applyCostDocument)(fresh('movingAverage'), { company: COMPANY, lines: [receive('A', '1', '1')] }, {
        ...SCOPE,
        locks: new Set([
            lock('B'),
            lock('A', 'company-b'),
            (0, index_js_1.poolLockKey)('tenant-b', ENV, COMPANY, 'A'),
            (0, index_js_1.poolLockKey)(TENANT, 'sandbox', COMPANY, 'A'),
        ]),
        minorUnits: MINOR,
    });
    strict_1.default.equal(result.ok ? '' : result.refusal.code, 'COST_POOL_NOT_LOCKED', 'valued without the pool lock');
});
(0, node_test_1.test)('a document of another company is refused by the cost book', () => {
    const result = (0, index_js_1.applyCostDocument)(fresh('movingAverage'), { company: 'company-b', lines: [receive('A', '1', '1')] }, {
        ...SCOPE,
        locks: new Set([...LOCKS, lock('A', 'company-b')]),
        minorUnits: MINOR,
    });
    strict_1.default.equal(result.ok ? '' : result.refusal.code, 'COST_COMPANY_MISMATCH', 'crossed the company wall');
});
(0, node_test_1.test)('a valued line behind the pool position is refused', () => {
    const early = receive('A', '1', '1');
    const late = receive('A', '1', '2');
    const book = post(fresh('movingAverage'), late).book;
    const result = (0, index_js_1.applyCostDocument)(book, { company: COMPANY, lines: [early] }, CONTEXT);
    strict_1.default.equal(result.ok ? '' : result.refusal.code, 'INVENTORY_DOCUMENT_COST_ORDER', 'a backdated line was inserted behind stored cost');
});
(0, node_test_1.test)('reversing a receipt whose FIFO layer was partly consumed is refused', () => {
    const layer = receive('A', '4', '2');
    const book = post(post(fresh('fifo'), layer).book, issue('A', '1')).book;
    const result = (0, index_js_1.applyCostDocument)(book, { company: COMPANY, lines: [mirror(layer.movement)] }, CONTEXT);
    strict_1.default.equal(result.ok ? '' : result.refusal.code, 'COST_LAYER_PART_CONSUMED', 'a part-consumed layer was reversed');
});
(0, node_test_1.test)('an issue beyond what the pool holds is refused, never valued', () => {
    const book = post(fresh('movingAverage'), receive('A', '1', '1')).book;
    const result = (0, index_js_1.applyCostDocument)(book, { company: COMPANY, lines: [issue('A', '2')] }, CONTEXT);
    strict_1.default.equal(result.ok ? '' : result.refusal.code, 'COST_POOL_INSUFFICIENT');
});
(0, node_test_1.test)('mixed currencies in one document hold it', () => {
    const book = fresh('movingAverage');
    const movement = id('in');
    const result = post(book, receive('A', '1', '1'), {
        kind: 'inflow',
        movement,
        order: order(movement),
        item: 'B',
        tracking: null,
        quantity: '1',
        cost: { kind: 'unitCost', currency: 'JPY', unitCost: '150' },
    });
    strict_1.default.equal(result.outcome, 'held');
    strict_1.default.deepEqual(result.holds, ['mixedCurrencies']);
});
(0, node_test_1.test)('the committed book equals the replay of its stored facts', () => {
    let book = fresh('fifo');
    book = post(book, receive('A', '3', '0.334')).book; // 100 cents over 3
    book = post(book, issue('A', '1'), issue('A', '1')).book; // 66.67 -> 67
    strict_1.default.equal((0, index_js_1.poolView)(book, 'A').value.get('CAD')?.minor, 33n);
    const replayed = (0, index_js_1.replayCostBook)(COMPANY, 'fifo', [...book.facts.values()]);
    strict_1.default.deepEqual((0, index_js_1.poolView)(replayed, 'A'), (0, index_js_1.poolView)(book, 'A'), 'the book state is not the replay of its facts');
});
// --- WIP (design §2.2) ------------------------------------------------------
const RECORD = 'wo-7';
const WIP_LOCKS = {
    ...SCOPE,
    locks: new Set([(0, index_js_1.wipLockKey)(TENANT, ENV, COMPANY, RECORD)]),
};
function wip(pool, step) {
    const result = (0, index_js_1.applyWipStep)(pool, step, WIP_LOCKS);
    if (!result.ok)
        strict_1.default.fail(`refused ${result.refusal.code}`);
    return result;
}
(0, node_test_1.test)('WIP 100.00 over a plan of 3 completes 33.33, 33.34, 33.33', () => {
    let pool = (0, index_js_1.openWipPool)(COMPANY, RECORD, '3');
    pool = wip(pool, {
        kind: 'inflow',
        id: 'i1',
        currency: 'CAD',
        minor: 10000n,
        complete: true,
    }).pool;
    const reliefs = [];
    for (const step of ['c1', 'c2', 'c3']) {
        const result = wip(pool, { kind: 'completion', id: step, quantity: '1' });
        strict_1.default.equal(result.finished.minor, -result.facts[0].minorDelta);
        reliefs.push(result.finished.minor);
        pool = result.pool;
    }
    strict_1.default.deepEqual(reliefs, [3333n, 3334n, 3333n], 'completion did not relieve W over the remaining plan');
    strict_1.default.equal((0, index_js_1.wipState)(pool).balances.get('CAD'), 0n);
});
(0, node_test_1.test)('WO-7: two trailers from steel and hours leave WIP 0.00 and the trailer pool 481.00', () => {
    let book = post(fresh('movingAverage'), receive('steel', '20', '8')).book;
    let pool = (0, index_js_1.openWipPool)(COMPANY, RECORD, '2');
    const steel = post(book, issue('steel', '12'));
    book = steel.book;
    pool = wip(pool, {
        kind: 'inflow',
        id: 'steel',
        currency: 'CAD',
        minor: -steel.totals.get('CAD'),
        complete: true,
    }).pool;
    pool = wip(pool, {
        kind: 'inflow',
        id: 'hours-10',
        currency: 'CAD',
        minor: 35000n,
        complete: true,
    }).pool;
    const first = wip(pool, { kind: 'completion', id: 'done-1', quantity: '1' });
    strict_1.default.equal(first.finished.minor, 22300n);
    pool = wip(first.pool, {
        kind: 'inflow',
        id: 'hours-1',
        currency: 'CAD',
        minor: 3500n,
        complete: true,
    }).pool;
    const second = wip(pool, { kind: 'completion', id: 'done-2', quantity: '1' });
    strict_1.default.equal(second.finished.minor, 25800n);
    for (const done of [first, second]) {
        const movement = id('fg');
        book = post(book, {
            kind: 'inflow',
            movement,
            order: order(movement),
            item: 'trailer',
            tracking: null,
            quantity: '1',
            cost: { kind: 'total', ...done.finished },
        }).book;
    }
    strict_1.default.equal((0, index_js_1.wipState)(second.pool).balances.get('CAD'), 0n);
    strict_1.default.equal(cadValue(book, 'trailer'), 48100n);
});
(0, node_test_1.test)('WIP never goes negative: returning an issue after completion is refused', () => {
    let pool = (0, index_js_1.openWipPool)(COMPANY, RECORD, '1');
    pool = wip(pool, {
        kind: 'inflow',
        id: 'i1',
        currency: 'CAD',
        minor: 500n,
        complete: true,
    }).pool;
    pool = wip(pool, { kind: 'completion', id: 'c1', quantity: '1' }).pool;
    const result = (0, index_js_1.applyWipStep)(pool, { kind: 'mirror', id: 'm1', original: 'i1' }, WIP_LOCKS);
    strict_1.default.equal(result.ok ? '' : result.refusal.code, 'WIP_NEGATIVE', 'WIP went below zero');
});
(0, node_test_1.test)('completion against zero WIP is refused, never a free finished good', () => {
    const pool = (0, index_js_1.openWipPool)(COMPANY, RECORD, '2');
    const result = (0, index_js_1.applyWipStep)(pool, { kind: 'completion', id: 'c1', quantity: '1' }, WIP_LOCKS);
    strict_1.default.equal(result.ok ? '' : result.refusal.code, 'WIP_COMPLETION_ZERO', 'completed at zero work in progress');
});
(0, node_test_1.test)('an incomplete WIP pool holds its completion', () => {
    let pool = (0, index_js_1.openWipPool)(COMPANY, RECORD, '2');
    pool = wip(pool, {
        kind: 'inflow',
        id: 'i1',
        currency: 'CAD',
        minor: 500n,
        complete: false,
    }).pool;
    const result = wip(pool, { kind: 'completion', id: 'c1', quantity: '1' });
    strict_1.default.equal(result.outcome, 'held', 'a completion valued an incomplete WIP pool');
    strict_1.default.equal(result.hold, 'coverage');
    strict_1.default.equal(result.finished, null);
});
(0, node_test_1.test)('close moves the residual to variance and then refuses every step', () => {
    let pool = (0, index_js_1.openWipPool)(COMPANY, RECORD, '2');
    pool = wip(pool, {
        kind: 'inflow',
        id: 'i1',
        currency: 'CAD',
        minor: 999n,
        complete: true,
    }).pool;
    const closed = wip(pool, { kind: 'close', id: 'x' });
    strict_1.default.deepEqual(closed.variance, { currency: 'CAD', minor: 999n });
    strict_1.default.equal((0, index_js_1.wipState)(closed.pool).balances.get('CAD'), 0n);
    const after = (0, index_js_1.applyWipStep)(closed.pool, { kind: 'inflow', id: 'i2', currency: 'CAD', minor: 1n, complete: true }, WIP_LOCKS);
    strict_1.default.equal(after.ok ? '' : after.refusal.code, 'WIP_RECORD_CLOSED', 'WIP landed on a closed record');
});
(0, node_test_1.test)('a WIP step is applied once and only under the WIP lock', () => {
    const pool = wip((0, index_js_1.openWipPool)(COMPANY, RECORD, '1'), {
        kind: 'inflow',
        id: 'i1',
        currency: 'CAD',
        minor: 1n,
        complete: true,
    }).pool;
    const again = (0, index_js_1.applyWipStep)(pool, { kind: 'inflow', id: 'i1', currency: 'CAD', minor: 1n, complete: true }, WIP_LOCKS);
    strict_1.default.equal(again.ok ? '' : again.refusal.code, 'WIP_STEP_REPLAYED', 'labour posted twice');
    const unlocked = (0, index_js_1.applyWipStep)(pool, { kind: 'inflow', id: 'i2', currency: 'CAD', minor: 1n, complete: true }, {
        ...SCOPE,
        locks: new Set([
            (0, index_js_1.wipLockKey)('tenant-b', ENV, COMPANY, RECORD),
            (0, index_js_1.wipLockKey)(TENANT, 'sandbox', COMPANY, RECORD),
        ]),
    });
    strict_1.default.equal(unlocked.ok ? '' : unlocked.refusal.code, 'WIP_POOL_NOT_LOCKED', 'WIP moved without its lock');
});
// --- Fix round (docs/execution/reviews/INV-ENGINE-1-review.md) -------------
const named = (movement, line) => ({ ...line, movement, order: order(movement) });
const refusalOf = (result) => result.ok ? null : result.refusal;
(0, node_test_1.test)('finding 1: a mirror and an issue of the same item in one document never value a negative scratch pool', () => {
    // Moving average: 4 at unknown cost, 2 @ 1.00, issue 3 (held): on hand 3,
    // unvalued 2, CAD 1 unit / 100 cents. One document then mirrors the 2 @ 1.00
    // receipt (CAD would be -1 unit / -100 cents), issues 1 and receives 2 @ 1.00.
    let book = post(fresh('movingAverage'), receive('A', '4', null)).book;
    const known = receive('A', '2', '1.00');
    book = post(book, known).book;
    book = post(book, issue('A', '3')).book;
    strict_1.default.deepEqual((0, index_js_1.poolView)(book, 'A').value.get('CAD'), {
        quantity: { n: 1n, d: 1n },
        minor: 100n,
    });
    const back = mirror(known.movement);
    const result = (0, index_js_1.applyCostDocument)(book, {
        company: COMPANY,
        lines: [back, issue('A', '1'), receive('A', '2', '1.00')],
    }, CONTEXT);
    strict_1.default.deepEqual(refusalOf(result) && [refusalOf(result).code, refusalOf(result).movement], ['COST_POOL_INVALID', back.movement], 'a later line was valued on a scratch pool a mirror had driven negative');
    // Posted one line per document the same mirror is refused as well.
    strict_1.default.equal(refusalOf((0, index_js_1.applyCostDocument)(book, { company: COMPANY, lines: [back] }, CONTEXT))?.code, 'COST_POOL_INVALID');
    // The committed book is untouched: unknown cost still holds the next issue.
    const next = post(book, issue('A', '1'));
    strict_1.default.equal(next.outcome, 'held');
    strict_1.default.equal(next.facts[0].disposition, 'partial');
});
(0, node_test_1.test)('finding 1: every committed unit on hand is covered or unvalued', () => {
    const book = post(fresh('movingAverage'), receive('A', '4', null), receive('A', '2', '1.00')).book;
    const forged = {
        ...book.facts.values().next().value,
        movement: 'forged',
        order: order('forged'),
        unvaluedQuantityDelta: { n: 0n, d: 1n },
    };
    strict_1.default.throws(() => (0, index_js_1.replayCostBook)(COMPANY, 'movingAverage', [forged]), (error) => error instanceof index_js_1.CostingRefused &&
        error.code === 'COST_POOL_INVALID' &&
        /covered plus unvalued/u.test(error.message), 'a unit neither covered nor unvalued was accepted');
});
(0, node_test_1.test)('finding 2: a mixed document that cannot be allocated is a typed refusal, never a thrown Error', () => {
    let book = post(fresh('movingAverage'), receive('A', '5', '0.40')).book;
    const second = receive('A', '5', '1.60');
    book = post(book, second).book;
    book = post(book, issue('A', '4')).book;
    let result;
    strict_1.default.doesNotThrow(() => {
        result = (0, index_js_1.applyCostDocument)(book, { company: COMPANY, lines: [mirror(second.movement), issue('A', '1')] }, CONTEXT);
    });
    strict_1.default.equal(refusalOf(result)?.code, 'COST_POOL_INVALID');
});
(0, node_test_1.test)('finding 2: an allocator failure is a CostingRefused with a refusal code', () => {
    strict_1.default.throws(() => (0, index_js_1.allocateRelief)([{ id: 'r', bucket: 'b', exact: { n: 3n, d: 2n } }], new Map([['b', { capacity: 1n, exhausted: false }]])), (error) => error instanceof index_js_1.CostingRefused &&
        error.code === 'COST_RELIEF_UNALLOCATABLE', 'an allocator failure escaped as a plain Error');
});
(0, node_test_1.test)('finding 2: a malformed minor-unit table is refused, never a RangeError', () => {
    for (const scale of [-1, 1.5, 19]) {
        let code;
        try {
            code = refusalOf((0, index_js_1.applyCostDocument)(fresh('movingAverage'), { company: COMPANY, lines: [receive('A', '1', '1')] }, { ...CONTEXT, minorUnits: { CAD: scale } }))?.code;
        }
        catch {
            code = 'thrown';
        }
        strict_1.default.equal(code, 'COST_CURRENCY_UNKNOWN', `minor units ${scale} were not refused`);
    }
});
(0, node_test_1.test)('finding 3: a mixed-currency WIP pool holds its completion', () => {
    let pool = (0, index_js_1.openWipPool)(COMPANY, RECORD, '2');
    for (const [step, currency] of [
        ['cad', 'CAD'],
        ['usd', 'USD'],
    ])
        pool = wip(pool, {
            kind: 'inflow',
            id: step,
            currency,
            minor: 500n,
            complete: true,
        }).pool;
    const result = wip(pool, { kind: 'completion', id: 'c1', quantity: '2' });
    strict_1.default.equal(result.hold, 'mixedCurrencies', 'a completion relieved one currency of a mixed WIP pool');
    strict_1.default.equal(result.finished, null);
    strict_1.default.equal(result.pool, pool);
});
(0, node_test_1.test)('finding 3: close holds an incomplete WIP pool and a mixed-currency WIP pool', () => {
    let incomplete = (0, index_js_1.openWipPool)(COMPANY, RECORD, '1');
    incomplete = wip(incomplete, {
        kind: 'inflow',
        id: 'i1',
        currency: 'CAD',
        minor: 500n,
        complete: false,
    }).pool;
    const first = wip(incomplete, { kind: 'close', id: 'x' });
    strict_1.default.equal(first.hold, 'coverage', 'a close valued an incomplete WIP pool');
    strict_1.default.equal((0, index_js_1.wipState)(first.pool).closed, false);
    let mixed = (0, index_js_1.openWipPool)(COMPANY, RECORD, '1');
    for (const [step, currency] of [
        ['cad', 'CAD'],
        ['usd', 'USD'],
    ])
        mixed = wip(mixed, {
            kind: 'inflow',
            id: step,
            currency,
            minor: 500n,
            complete: true,
        }).pool;
    const second = wip(mixed, { kind: 'close', id: 'x' });
    strict_1.default.equal(second.hold, 'mixedCurrencies', 'a close left a second currency in a closed WIP pool');
    strict_1.default.equal(second.variance, null);
    strict_1.default.equal((0, index_js_1.wipState)(second.pool).closed, false);
});
(0, node_test_1.test)('finding 4: a WIP inflow without an ISO currency is refused, and no stored currency is dropped', () => {
    const pool = (0, index_js_1.openWipPool)(COMPANY, RECORD, '1');
    for (const currency of ['', 'cad', 'CADX'])
        strict_1.default.equal(refusalOf2((0, index_js_1.applyWipStep)(pool, { kind: 'inflow', id: 'i', currency, minor: 500n, complete: true }, WIP_LOCKS)), 'WIP_CURRENCY_INVALID', `WIP money entered under currency ${JSON.stringify(currency)}`);
    const stored = {
        ...pool,
        facts: [
            {
                id: 'legacy',
                kind: 'inflow',
                mirrorOf: null,
                currency: '',
                minorDelta: 500n,
                completedQuantity: { n: 0n, d: 1n },
                complete: true,
            },
        ],
    };
    strict_1.default.equal((0, index_js_1.wipState)(stored).balances.get(''), 500n, 'a stored WIP fact vanished from the balances');
});
const refusalOf2 = (result) => result.ok ? null : result.refusal.code;
(0, node_test_1.test)('finding 5: replay applies facts in their stored append order, whatever order the caller passes', () => {
    const one = receive('B', '1', '1');
    const two = receive('B', '1', '2');
    const three = receive('B', '1', '3');
    let book = post(fresh('movingAverage'), one).book;
    book = post(book, three).book;
    const facts = [...book.facts.values()];
    const replayed = (0, index_js_1.replayCostBook)(COMPANY, 'movingAverage', [
        facts[1],
        facts[0],
    ]);
    strict_1.default.deepEqual((0, index_js_1.poolView)(replayed, 'B'), (0, index_js_1.poolView)(book, 'B'));
    // The backdated receipt is refused against the replayed book too.
    strict_1.default.equal(refusalOf((0, index_js_1.applyCostDocument)(replayed, {
        company: COMPANY,
        lines: [
            {
                ...two,
                order: one.order.map((k, i) => i === 0 ? `${one.order[0]}~` : i === 6 ? two.movement : k),
            },
        ],
    }, CONTEXT))?.code, 'INVENTORY_DOCUMENT_COST_ORDER', 'a replay in caller order disarmed the append-order guard');
});
(0, node_test_1.test)('finding 5: replay refuses facts of the other method, duplicates and a second mirror', () => {
    const shipped = post(post(fresh('movingAverage'), receive('A', '3', '2')).book, issue('A', '1'));
    const average = [...shipped.book.facts.values()];
    const fifo = [
        ...post(post(fresh('fifo'), receive('A', '3', '2')).book, issue('A', '1')).book.facts.values(),
    ];
    const code = (thunk) => {
        try {
            thunk();
            return null;
        }
        catch (error) {
            return error instanceof index_js_1.CostingRefused ? error.code : 'untyped';
        }
    };
    strict_1.default.equal(code(() => (0, index_js_1.replayCostBook)(COMPANY, 'fifo', average)), 'COST_REPLAY_INVALID', 'moving-average facts were replayed as FIFO');
    strict_1.default.equal(code(() => (0, index_js_1.replayCostBook)(COMPANY, 'movingAverage', fifo)), 'COST_REPLAY_INVALID', 'FIFO facts were replayed as a moving average');
    strict_1.default.equal(code(() => (0, index_js_1.replayCostBook)(COMPANY, 'movingAverage', [...average, average[0]])), 'COST_REPLAY_INVALID', 'a duplicate fact was replayed');
    const back = post(shipped.book, mirror(shipped.facts[0].movement));
    const first = back.facts[0];
    const again = { ...first, movement: 'again', order: order('again') };
    strict_1.default.equal(code(() => (0, index_js_1.replayCostBook)(COMPANY, 'movingAverage', [...average, first, again])), 'COST_REPLAY_INVALID', 'an original was mirrored twice on replay');
});
(0, node_test_1.test)('finding 6: one movement twice inside one document is refused as a replay', () => {
    const line = receive('A', '1', '1');
    strict_1.default.equal(refusalOf((0, index_js_1.applyCostDocument)(fresh('movingAverage'), { company: COMPANY, lines: [line, { ...line }] }, CONTEXT))?.code, 'COST_MOVEMENT_REPLAYED', 'one movement was valued twice inside a document');
});
(0, node_test_1.test)('finding 6: one original mirrored twice inside one document is refused', () => {
    const shipped = post(post(fresh('movingAverage'), receive('A', '3', '2')).book, issue('A', '1'));
    const original = shipped.facts[0].movement;
    strict_1.default.equal(refusalOf((0, index_js_1.applyCostDocument)(shipped.book, { company: COMPANY, lines: [mirror(original), mirror(original)] }, CONTEXT))?.code, 'COST_MIRROR_REPEATED', 'a return was restored twice inside one document');
});
(0, node_test_1.test)('finding 6: a mirror of a mirror, a negative cost and a foreign order key are refused', () => {
    const shipped = post(post(fresh('movingAverage'), receive('A', '3', '2')).book, issue('A', '1'));
    const back = post(shipped.book, mirror(shipped.facts[0].movement));
    const code = (book, line) => refusalOf((0, index_js_1.applyCostDocument)(book, { company: COMPANY, lines: [line] }, CONTEXT))?.code;
    strict_1.default.equal(code(back.book, mirror(back.facts[0].movement)), 'COST_MIRROR_UNKNOWN');
    strict_1.default.equal(code(fresh('movingAverage'), receive('A', '1', '-0.01')), 'COST_UNIT_COST_NEGATIVE');
    const movement = id('in');
    strict_1.default.equal(code(fresh('movingAverage'), {
        kind: 'inflow',
        movement,
        order: order(movement),
        item: 'A',
        tracking: null,
        quantity: '1',
        cost: { kind: 'total', currency: 'CAD', minor: -1n },
    }), 'COST_UNIT_COST_NEGATIVE');
    const line = receive('A', '1', '1');
    strict_1.default.equal(code(fresh('movingAverage'), {
        ...line,
        order: [...line.order.slice(0, 6), 'someone-else'],
    }), 'INVENTORY_DOCUMENT_COST_ORDER');
});
(0, node_test_1.test)('finding 6: a WIP inflow is mirrored once and never enters negative', () => {
    let pool = (0, index_js_1.openWipPool)(COMPANY, RECORD, '1');
    pool = wip(pool, {
        kind: 'inflow',
        id: 'labour',
        currency: 'CAD',
        minor: 500n,
        complete: true,
    }).pool;
    pool = wip(pool, {
        kind: 'inflow',
        id: 'steel',
        currency: 'CAD',
        minor: 900n,
        complete: true,
    }).pool;
    pool = wip(pool, { kind: 'mirror', id: 'm1', original: 'labour' }).pool;
    strict_1.default.equal(refusalOf2((0, index_js_1.applyWipStep)(pool, { kind: 'mirror', id: 'm2', original: 'labour' }, WIP_LOCKS)), 'WIP_MIRROR_REPEATED', 'labour was un-approved twice');
    strict_1.default.equal(refusalOf2((0, index_js_1.applyWipStep)(pool, {
        kind: 'inflow',
        id: 'neg',
        currency: 'CAD',
        minor: -1n,
        complete: true,
    }, WIP_LOCKS)), 'WIP_NEGATIVE');
});
(0, node_test_1.test)('finding 6: completing more than the remaining plan takes all of W', () => {
    let pool = (0, index_js_1.openWipPool)(COMPANY, RECORD, '3');
    pool = wip(pool, {
        kind: 'inflow',
        id: 'i1',
        currency: 'CAD',
        minor: 10000n,
        complete: true,
    }).pool;
    const first = wip(pool, { kind: 'completion', id: 'c1', quantity: '2' });
    strict_1.default.equal(first.finished.minor, 6667n);
    const over = wip(first.pool, { kind: 'completion', id: 'c2', quantity: '2' });
    strict_1.default.equal(over.finished.minor, 3333n, 'an over-completion left WIP behind');
    strict_1.default.equal((0, index_js_1.wipState)(over.pool).balances.get('CAD'), 0n);
});
(0, node_test_1.test)('finding 7: the residual cent goes by largest remainder, then by row ID', () => {
    // Four pools; one issue each, in one document. Exact reliefs:
    // A 100/3 = 33.33.., B 200/3 = 66.66.., C 2/4 = 0.5, D 2/4 = 0.5.
    // Sum 101 exactly; floors 99; two cents go to B (2/3) and then to the
    // lower row ID of the tied C and D (0.5): 'a-issue-D' before 'z-issue-C'.
    let book = fresh('movingAverage');
    for (const [item, quantity, minor] of [
        ['A', '3', 100n],
        ['B', '3', 200n],
        ['C', '4', 2n],
        ['steel', '4', 2n],
    ]) {
        const movement = id('in');
        book = post(book, {
            kind: 'inflow',
            movement,
            order: order(movement),
            item,
            tracking: null,
            quantity,
            cost: { kind: 'total', currency: 'CAD', minor },
        }).book;
    }
    const issue1 = (movement, item) => named(movement, { kind: 'outflow', item, tracking: null, quantity: '1' });
    const result = post(book, issue1('m-issue-A', 'A'), issue1('n-issue-B', 'B'), issue1('z-issue-C', 'C'), issue1('a-issue-D', 'steel'));
    strict_1.default.deepEqual(result.facts.map((fact) => [
        fact.movement,
        -fact.components[0].minorDelta,
    ]), [
        ['m-issue-A', 33n],
        ['n-issue-B', 67n],
        ['z-issue-C', 0n],
        ['a-issue-D', 1n],
    ], 'the residual cent went to the wrong row');
    strict_1.default.equal(result.totals.get('CAD'), -101n);
});
(0, node_test_1.test)('finding 9: pool and WIP locks are scoped by tenant and environment', () => {
    strict_1.default.notEqual((0, index_js_1.poolLockKey)('tenant-a', 'prod', COMPANY, 'A'), (0, index_js_1.poolLockKey)('tenant-b', 'prod', COMPANY, 'A'), 'two tenants share a cost pool lock');
    strict_1.default.notEqual((0, index_js_1.poolLockKey)('tenant-a', 'prod', COMPANY, 'A'), (0, index_js_1.poolLockKey)('tenant-a', 'sandbox', COMPANY, 'A'), 'two environments share a cost pool lock');
    strict_1.default.notEqual((0, index_js_1.wipLockKey)('tenant-a', 'prod', COMPANY, RECORD), (0, index_js_1.wipLockKey)('tenant-b', 'prod', COMPANY, RECORD), 'two tenants share a WIP lock');
    strict_1.default.notEqual((0, index_js_1.wipLockKey)('tenant-a', 'prod', COMPANY, RECORD), (0, index_js_1.wipLockKey)('tenant-a', 'sandbox', COMPANY, RECORD), 'two environments share a WIP lock');
    const other = (0, index_js_1.applyCostDocument)(fresh('movingAverage'), { company: COMPANY, lines: [receive('A', '1', '1')] }, { ...CONTEXT, tenant: 'tenant-b' });
    strict_1.default.equal(refusalOf(other)?.code, 'COST_POOL_NOT_LOCKED', "another tenant's lock valued this pool");
});
(0, node_test_1.test)('a consumed moving-average receipt cannot leave one unit carrying four dollars', () => {
    const cheap = receive('A', '5', '0.40');
    const stock = post(fresh('movingAverage'), cheap, receive('A', '5', '1.60'));
    const issued = post(stock.book, issue('A', '4'));
    const back = mirror(cheap.movement);
    const replay = (0, index_js_1.replayCostBook)(COMPANY, 'movingAverage', [...issued.book.facts.values()].reverse());
    for (const book of [issued.book, replay]) {
        const before = (0, index_js_1.poolView)(book, 'A');
        strict_1.default.deepEqual(before.value.get('CAD'), {
            quantity: { n: 6n, d: 1n },
            minor: 600n,
        });
        const result = (0, index_js_1.applyCostDocument)(book, { company: COMPANY, lines: [back] }, CONTEXT);
        strict_1.default.deepEqual(result.ok ? null : [result.refusal.code, result.refusal.movement], ['COST_LAYER_PART_CONSUMED', back.movement], 'a consumed receipt repriced the remaining unit');
        strict_1.default.deepEqual((0, index_js_1.poolView)(book, 'A'), before);
        strict_1.default.equal(book.mirrored.has(cheap.movement), false);
        strict_1.default.equal(book.facts.has(back.movement), false);
    }
});
(0, node_test_1.test)('receipt reversal sees earlier issues in the same document in posting order', () => {
    const cheap = receive('A', '5', '0.40');
    const { book } = post(fresh('movingAverage'), cheap, receive('A', '5', '1.60'));
    const out = issue('A', '4');
    const back = mirror(cheap.movement);
    const result = (0, index_js_1.applyCostDocument)(book, { company: COMPANY, lines: [back, out] }, CONTEXT);
    strict_1.default.equal(refusalOf(result)?.movement, back.movement, 'a same-document issue escaped the receipt guard');
    // In the opposite posting order only the expensive units remain to issue.
    const reversedFirst = post(book, mirror(cheap.movement), issue('A', '4'));
    strict_1.default.equal(cadValue(reversedFirst.book, 'A'), 160n);
});
(0, node_test_1.test)('a receipt can reverse only after every later issue against its pool has returned', () => {
    const cheap = receive('A', '5', '0.40');
    const one = issue('A', '1');
    const two = issue('A', '3');
    const { book } = post(fresh('movingAverage'), cheap, receive('A', '5', '1.60'), one, two);
    const partial = post(book, mirror(two.movement));
    const premature = mirror(cheap.movement);
    const restore = mirror(one.movement);
    const result = (0, index_js_1.applyCostDocument)(partial.book, { company: COMPANY, lines: [restore, premature] }, CONTEXT);
    strict_1.default.equal(refusalOf(result)?.movement, premature.movement, 'a future return excused an earlier receipt reversal');
    const together = post(partial.book, restore, mirror(cheap.movement));
    const separate = post(post(partial.book, restore).book, mirror(cheap.movement));
    for (const completed of [together, separate])
        strict_1.default.equal(cadValue(completed.book, 'A'), 800n, 'a restored pool still blocked its receipt');
});
(0, node_test_1.test)('moving-average mirrors ignore another item, another currency and earlier issues', () => {
    const item = receive('A', '3', '2');
    const emptied = issue('A', '3');
    const jpy = {
        kind: 'inflow',
        movement: 'yen',
        order: order('yen'),
        item: 'A',
        quantity: '2',
        tracking: null,
        cost: { kind: 'total', currency: 'JPY', minor: 300n },
    };
    const { book } = post(fresh('movingAverage'), receive('B', '2', '3'), item, emptied, jpy, issue('A', '1'), issue('B', '1'));
    const restored = post(book, mirror(emptied.movement));
    const reversed = post(restored.book, mirror(item.movement));
    strict_1.default.equal(cadValue(reversed.book, 'A'), 0n);
    strict_1.default.equal((0, index_js_1.poolView)(reversed.book, 'A').value.get('JPY')?.minor, 150n);
    strict_1.default.equal(cadValue(reversed.book, 'B'), 300n);
    const older = post(fresh('movingAverage'), receive('A', '5', '1'), issue('A', '2'));
    const freshReceipt = receive('A', '1', '0.40');
    const withReceipt = post(older.book, freshReceipt);
    strict_1.default.equal(cadValue(post(withReceipt.book, mirror(freshReceipt.movement)).book, 'A'), 300n);
});
(0, node_test_1.test)('an issue drawing a fractional quantity and zero cents still consumes the receipt', () => {
    const zero = receive('A', '1', '0');
    const pool = post(fresh('movingAverage'), zero, receive('A', '1', '0.01'));
    const issued = post(pool.book, issue('A', '0.5'));
    strict_1.default.equal(relief(issued), 0n);
    const result = (0, index_js_1.applyCostDocument)(issued.book, { company: COMPANY, lines: [mirror(zero.movement)] }, CONTEXT);
    strict_1.default.equal(refusalOf(result)?.code, 'COST_LAYER_PART_CONSUMED', 'zero cents hid a real issue');
});
