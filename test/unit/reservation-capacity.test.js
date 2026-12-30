"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUILDER-RESERVE-CAPACITY-1: what of a released line could be reserved,
 * from supplied figures only, with the fulfillment engine's exact decimals
 * and its reserve comparisons.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const reservation_capacity_js_1 = require("../../packages/postgres-provider/src/reservation-capacity.js");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const LINE = Object.freeze({
    releaseId: 'release-1',
    legalEntityId: id(1),
    orderId: id(10),
    orderRevision: 2,
    lineId: id(11),
    lineRevision: 1,
    itemId: id(20),
    locationId: id(30),
    unit: 'EA',
    quantity: '10',
    availability: 'notEvaluated',
});
const PLACE = Object.freeze({
    releaseId: 'release-1',
    legalEntityId: id(1),
    itemId: id(20),
    locationId: id(30),
    unit: 'EA',
    usable: true,
    onHand: '12',
    held: '0',
});
const FIGURES = Object.freeze({
    releaseId: 'release-1',
    legalEntityId: id(1),
    orderId: id(10),
    orderRevision: 2,
    lineId: id(11),
    lineRevision: 1,
    itemId: id(20),
    unit: 'EA',
    shipped: '0',
    held: '0',
});
const input = (change = {}) => ({
    line: { ...LINE, ...change.line },
    place: change.place === null ? undefined : { ...PLACE, ...change.place },
    lineFigures: change.lineFigures === null
        ? undefined
        : { ...FIGURES, ...change.lineFigures },
    ...(change.requested === undefined ? {} : { requested: change.requested }),
});
const figures = (change = {}) => {
    const c = (0, reservation_capacity_js_1.reservationCapacity)(input(change));
    return { free: c.free, open: c.open, reservable: c.reservable };
};
/** free, open, reservable, as calculated. */
function expect(label, change, [free, open, reservable]) {
    strict_1.default.deepEqual(figures(change), { free, open, reservable }, `${label}: wrong figures`);
}
function refused(name, change, reason) {
    try {
        (0, reservation_capacity_js_1.reservationCapacity)(input(change));
    }
    catch (error) {
        strict_1.default.ok(error instanceof reservation_capacity_js_1.ReservationCapacityError, `${name}: ${String(error)}`);
        strict_1.default.equal(error.reason, reason, `${name}: refused for ${error.reason}: ${error.message}`);
        return error;
    }
    return strict_1.default.fail(`${name}: calculated what it should have refused`);
}
(0, node_test_1.default)('an untouched line is bounded by the smaller of free stock and its open quantity', () => {
    strict_1.default.deepEqual((0, reservation_capacity_js_1.reservationCapacity)(input()), {
        releaseId: 'release-1',
        orderId: id(10),
        lineId: id(11),
        itemId: id(20),
        locationId: id(30),
        unit: 'EA',
        onHand: '12',
        heldAtPlace: '0',
        free: '12',
        ordered: '10',
        shipped: '0',
        heldOnLine: '0',
        open: '10',
        reservable: '10',
        requested: null,
        basis: 'suppliedFigures',
    }, 'untouched line: wrong figures');
    // Less stock than ordered: the place bounds it.
    expect('stock short', { place: { onHand: '4' } }, ['4', '10', '4']);
});
(0, node_test_1.default)('partial fulfillment, the line’s own holds and released holds', () => {
    // Shipped 3 of 10; the line still holds 2 at this place (counted there too).
    expect('partly shipped and held', {
        place: { onHand: '9', held: '2' },
        lineFigures: { shipped: '3', held: '2' },
    }, ['7', '5', '5']);
    // The line's hold is released: it holds nothing at the place or the line.
    expect('hold released', {
        place: { onHand: '9', held: '0' },
        lineFigures: { shipped: '3', held: '0' },
    }, ['9', '7', '7']);
    expect('fully shipped', { lineFigures: { shipped: '10' } }, ['12', '0', '0']);
    // Fully covered by its own holds elsewhere: nothing more to reserve here.
    expect('covered elsewhere', { place: { held: '0' }, lineFigures: { held: '10' } }, ['12', '0', '0']);
});
(0, node_test_1.default)('reservations of another line compete for the place, not the line', () => {
    // Another order line holds 11 of the 12 here; this line holds nothing.
    expect('another line holds', { place: { held: '11' } }, ['1', '10', '1']);
    // Held beyond on hand: free is negative, as the read model states it, and
    // nothing is reservable.
    expect('held beyond on hand', { place: { held: '13' } }, ['-1', '10', '0']);
    // An unusable place has nothing free, whatever is on hand.
    expect('unusable place', { place: { usable: false } }, ['0', '10', '0']);
});
(0, node_test_1.default)('a requested quantity is refused as the reserve transition refuses it', () => {
    const at = (requested, change = {}) => (0, reservation_capacity_js_1.reservationCapacity)(input({ ...change, requested })).requested;
    strict_1.default.equal(at('10'), '10');
    // The exact boundary holds; one unit of the 18th digit beyond refuses.
    const short = { place: { onHand: '4.000000000000000001' } };
    strict_1.default.equal(at('4.000000000000000001', short), '4.000000000000000001');
    const error = refused('one past free', { ...short, requested: '4.000000000000000002' }, 'shortage');
    strict_1.default.deepEqual(error.figures, {
        available: '4.000000000000000001',
        requested: '4.000000000000000002',
    });
    refused('one past open', { requested: '10.000000000000000001' }, 'open');
    // Shortage is judged before the line's open quantity, as reserve does.
    refused('past both', { place: { onHand: '1' }, requested: '11' }, 'shortage');
    refused('zero requested', { requested: '0' }, 'quantity');
    refused('negative requested', { requested: '-1' }, 'quantity');
    refused('19 fractional digits', { requested: '1.0000000000000000001' }, 'quantity');
});
(0, node_test_1.default)('exact decimals at the edge of the engine’s precision', () => {
    expect('smallest units', {
        line: { quantity: '0.000000000000000003' },
        place: { onHand: '0.000000000000000002' },
    }, ['0.000000000000000002', '0.000000000000000003', '0.000000000000000002']);
    const big = '99999999999999999999.999999999999999999';
    expect('largest exact', { line: { quantity: big }, place: { onHand: big } }, [
        big,
        big,
        big,
    ]);
    refused('beyond precision', { place: { onHand: '100000000000000000000' } }, 'quantity');
    refused('a float', { place: { onHand: 12 } }, 'quantity');
    refused('exponent', { place: { onHand: '1e3' } }, 'quantity');
    refused('padded', { place: { onHand: ' 12' } }, 'quantity');
});
(0, node_test_1.default)('absent figures are never zero', () => {
    refused('no place figures', { place: null }, 'missing');
    refused('no line figures', { lineFigures: null }, 'missing');
    refused('no on hand', { place: { onHand: undefined } }, 'missing');
    refused('null held at place', { place: { held: null } }, 'missing');
    refused('no shipped', { lineFigures: { shipped: undefined } }, 'missing');
    refused('no line held', { lineFigures: { held: null } }, 'missing');
    refused('usability unknown', { place: { usable: undefined } }, 'missing');
});
(0, node_test_1.default)('inconsistent figures need reconciliation', () => {
    refused('shipped beyond ordered', { lineFigures: { shipped: '10.000000000000000001' } }, 'inconsistent');
    refused('negative shipped', { lineFigures: { shipped: '-1' } }, 'inconsistent');
    refused('negative line hold', { lineFigures: { held: '-1' } }, 'inconsistent');
    refused('negative place hold', { place: { held: '-1' } }, 'inconsistent');
});
(0, node_test_1.default)('figures must be for this release, company, revision, line, item, place and unit', () => {
    for (const [name, change, reason] of [
        [
            'place of another release',
            { place: { releaseId: 'release-0' } },
            'stale',
        ],
        [
            'line figures of another release',
            { lineFigures: { releaseId: 'release-0' } },
            'stale',
        ],
        ['stale order revision', { lineFigures: { orderRevision: 1 } }, 'stale'],
        ['stale line revision', { lineFigures: { lineRevision: 2 } }, 'stale'],
        [
            'place in another company',
            { place: { legalEntityId: id(2) } },
            'identity',
        ],
        [
            'line figures in another company',
            { lineFigures: { legalEntityId: id(2) } },
            'identity',
        ],
        ['another order', { lineFigures: { orderId: id(12) } }, 'identity'],
        ['another line', { lineFigures: { lineId: id(13) } }, 'identity'],
        ['another item at the place', { place: { itemId: id(21) } }, 'identity'],
        [
            'another item on the line',
            { lineFigures: { itemId: id(21) } },
            'identity',
        ],
        ['another place', { place: { locationId: id(31) } }, 'identity'],
        ['place unit with trailing space', { place: { unit: 'EA ' } }, 'unit'],
        ['line unit in other case', { lineFigures: { unit: 'ea' } }, 'unit'],
    ])
        refused(name, change, reason);
});
