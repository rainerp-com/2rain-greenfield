"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LOT-EXPIRY-1, without a database: rows pasted from a spreadsheet, the days
 * typed beside arriving lots, what a part of an item is worth, and the page
 * with the company's choice.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const daily_stock_js_1 = require("../../apps/web/src/daily-stock.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const item_worth_js_1 = require("../../packages/postgres-provider/src/item-worth.js");
const problem = (text) => {
    const read = (0, daily_stock_js_1.readLotDays)(text);
    return 'problem' in read ? read.problem : null;
};
(0, node_test_1.default)('LOT-EXPIRY-1 file: tabs, semicolons or commas, and nothing guessed', () => {
    const row = { row: 1, item: 'Paint, red', lot: 'L 1', expires: '2027-01-31' };
    strict_1.default.deepEqual((0, daily_stock_js_1.readLotDays)('Paint, red\tL 1\t2027-01-31\r\n\r\n'), {
        rows: [row],
    });
    strict_1.default.deepEqual((0, daily_stock_js_1.readLotDays)(' Paint, red ; L 1 ; 2027-01-31'), {
        rows: [row],
    });
    strict_1.default.deepEqual((0, daily_stock_js_1.readLotDays)('Oil,L1,2027-01-31\nOil,L2,2027-02-28'), {
        rows: [
            { row: 1, item: 'Oil', lot: 'L1', expires: '2027-01-31' },
            { row: 2, item: 'Oil', lot: 'L2', expires: '2027-02-28' },
        ],
    });
    strict_1.default.match(problem(' \n'), /at least one row/u);
    strict_1.default.match(problem('Item\tLot\tUse by'), /Row 1: “Use by” is not a day/u);
    // Readable two ways, or no day at all: never turned into one.
    for (const day of ['03/04/2027', '2027-02-30', '31.1.2027', '46053'])
        strict_1.default.match(problem(`Oil\tL1\t${day}`), /is not a day such as/u, day);
    // The row keeps its own place, blank lines counted.
    strict_1.default.match(problem('Oil\tL1\t2027-01-31\n\nOil\tL2'), /Row 3 is not three/u);
    strict_1.default.match(problem('Paint, red,L1,2027-01-31'), /Row 1 is not three/u);
    strict_1.default.match(problem('Oil\tL\t2027-01-31\n'.repeat(501)), /at most 500/u);
});
(0, node_test_1.default)('LOT-EXPIRY-1 arrival: a typed day is read or refused, never dropped', () => {
    const lots = [
        { itemId: 'i1', item: 'Oil', lot: 'A~"1', expires: null },
        { itemId: 'i1', item: 'Oil', lot: 'B', expires: '2027-05-31' },
    ];
    const [a, b] = lots.map(daily_stock_js_1.arrivalDayName);
    strict_1.default.deepEqual((0, daily_stock_js_1.typedLotDays)(lots, { [a]: ' ' }), { days: [] });
    // B got its day while the page was open: sent along, the database compares.
    strict_1.default.deepEqual((0, daily_stock_js_1.typedLotDays)(lots, { [a]: '2027-01-31', [b]: '2027-06-30' }), {
        days: [
            { itemId: 'i1', lot: 'A~"1', expires: '2027-01-31' },
            { itemId: 'i1', lot: 'B', expires: '2027-06-30' },
        ],
    });
    strict_1.default.ok('problem' in (0, daily_stock_js_1.typedLotDays)(lots, { [a]: '2027-02-30' }));
    const html = (0, surface_composition_js_1.renderArrivingLots)(lots, { [a]: '2027-01-31' });
    strict_1.default.match(html, /name="lotDay~i1~A~&quot;1" value="2027-01-31"/u);
    strict_1.default.equal(html.match(/type="date"/gu)?.length, 1);
    strict_1.default.equal((0, surface_composition_js_1.renderArrivingLots)([], {}), '');
});
(0, node_test_1.default)('LOT-EXPIRY-1 value: all of an item is its value to the cent, a part is its share', () => {
    const worth = {
        average: 'CAD 3.333333',
        onHand: '3',
        whole: 'CAD 10.00',
        unvalued: '0',
    };
    strict_1.default.equal((0, item_worth_js_1.lotValue)(worth, '3'), 'CAD 10.00');
    strict_1.default.equal((0, item_worth_js_1.lotValue)(worth, '1'), 'CAD 3.33');
    strict_1.default.equal((0, item_worth_js_1.lotValue)(worth, '2.5'), 'CAD 8.33');
    // Nothing is stated for an unknown cost or for two currencies.
    strict_1.default.equal((0, item_worth_js_1.lotValue)({ ...worth, average: null }, '1'), null);
    strict_1.default.equal((0, item_worth_js_1.lotValue)({ ...worth, average: 'CAD 1 · USD 2' }, '1'), null);
    strict_1.default.equal((0, item_worth_js_1.lotValue)(undefined, '1'), null);
    // 10 received at 3.25 and 90 found without a cost: the average is that of
    // the 10, and which lot the 90 are in is not known, so no lot has a value.
    const found = {
        average: 'CAD 3.25',
        onHand: '100',
        whole: 'CAD 32.50',
        unvalued: '90',
    };
    for (const quantity of ['10', '90', '100'])
        strict_1.default.equal((0, item_worth_js_1.lotValue)(found, quantity), null, quantity);
});
(0, node_test_1.default)('LOT-EXPIRY-1 page: the choice of the owner; which lots end soon is a report', () => {
    const page = (owner, mayDate = false) => (0, surface_composition_js_1.renderDailyStockPage)({
        kind: 'expiry',
        title: 'Expiry dates of lots',
        zone: 'America/Edmonton',
        status: 200,
        companies: [{ id: 'c1', name: 'One' }],
        company: 'c1',
        owner,
        problem: null,
        pasted: '',
        read: { mayDate, rule: { refuse: true }, lots: [], item: null },
    });
    strict_1.default.match(page(true), /value="refuse" checked/u);
    strict_1.default.match(page(true), /a report: Customize, Reports, “Lots that run out/u);
    strict_1.default.doesNotMatch(page(true), /soonDays|name="days"/u);
    strict_1.default.doesNotMatch(page(false), /data-lot-rule|data-lot-days-file/u);
    strict_1.default.match(page(false, true), /data-lot-days-file/u);
});
