"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PICK-LIST-1, without a database: how what is there is shared over the lines
 * of one shelf, and which lot each line is sent to.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pick_sheet_js_1 = require("../../packages/canonical-model/src/pick-sheet.js");
const line_stock_js_1 = require("../../packages/canonical-model/src/line-stock.js");
const n = line_stock_js_1.decimalUnits;
const need = (lineId, take, more = {}) => ({
    lineId,
    take: n(take),
    held: 0n,
    chosen: [],
    ...more,
});
const said = (needs, free, lots = []) => {
    const shared = (0, pick_sheet_js_1.sharePicks)(needs, {
        free: n(free),
        lots: lots.map(([number, left]) => ({
            number,
            left: n(left),
            expires: null,
        })),
    });
    return {
        needed: (0, line_stock_js_1.unitsDecimal)(shared.needed),
        there: (0, line_stock_js_1.unitsDecimal)(shared.there),
        short: (0, line_stock_js_1.unitsDecimal)(shared.short),
        lines: shared.lines.map(({ gets, lots: named }) => [
            (0, line_stock_js_1.unitsDecimal)(gets),
            ...named.map(({ number, quantity, chosen }) => `${(0, line_stock_js_1.unitsDecimal)(quantity)} ${number}${chosen ? '!' : ''}`),
        ]),
    };
};
(0, node_test_1.default)('PICK-LIST-1: 7 filters needed, 5 there, 2 short: 101 takes 4, 102 takes 1 of 3', () => {
    strict_1.default.deepEqual(said([need('101', '4'), need('102', '3')], '5'), {
        needed: '7',
        there: '5',
        short: '2',
        lines: [['4'], ['1']],
    });
});
(0, node_test_1.default)('PICK-LIST-1: what is held for a line is its own, also for the younger one', () => {
    // 2 free and 3 held for the second: the first gets 2 of its 4.
    strict_1.default.deepEqual(said([need('101', '4'), need('102', '3', { held: n('3') })], '2'), { needed: '7', there: '5', short: '2', lines: [['2'], ['3']] });
    // Held for more than it takes now: the rest is not there for anybody.
    strict_1.default.equal(said([need('101', '1', { held: n('6') })], '0').there, '1');
});
(0, node_test_1.default)('PICK-LIST-1: more there than needed is said, less than nothing is none', () => {
    strict_1.default.deepEqual(said([need('1', '2')], '20'), {
        needed: '2',
        there: '20',
        short: '0',
        lines: [['2']],
    });
    strict_1.default.deepEqual(said([need('1', '2')], '-3'), {
        needed: '2',
        there: '0',
        short: '2',
        lines: [['0']],
    });
});
(0, node_test_1.default)('PICK-LIST-1: a lot chosen by hand is served before the older line', () => {
    // The rest of the first could only come from the lot the second one named.
    strict_1.default.deepEqual(said([
        need('1', '4'),
        need('2', '3', { chosen: [{ number: 'B', quantity: n('3') }] }),
    ], '5', [
        ['A', '2'],
        ['B', '3'],
    ]), {
        needed: '7',
        there: '5',
        short: '2',
        lines: [
            ['2', '2 A'],
            ['3', '3 B!'],
        ],
    });
});
for (const why of ['expired', 'gone'])
    (0, node_test_1.default)(`PICK-LIST-1: a chosen lot that is ${why} is served to nobody, and nobody first`, () => {
        // OLD 3 is named on the younger one's slip; NEW 4 is all that is there.
        const shared = (0, pick_sheet_js_1.sharePicks)([
            need('1', '4'),
            need('2', '3', { chosen: [{ number: 'OLD', quantity: n('3') }] }),
        ], {
            free: n('4'),
            lots: [{ number: 'NEW', left: n('4'), expires: null }],
            ...(why === 'expired' && {
                unusable: new Map([['OLD', 'expired']]),
            }),
        });
        strict_1.default.deepEqual(shared.lines.map(({ gets, lots }) => [
            (0, line_stock_js_1.unitsDecimal)(gets),
            ...lots.map((lot) => `${(0, line_stock_js_1.unitsDecimal)(lot.quantity)} ${lot.number} ${lot.not ?? 'here'}`),
        ]), [
            ['4', '4 NEW here'],
            ['0', `3 OLD ${why}`],
        ]);
        strict_1.default.equal((0, line_stock_js_1.unitsDecimal)(shared.short), '3');
    });
(0, node_test_1.default)('PICK-LIST-1: a lot chosen on a slip stands, and nobody else is sent to it', () => {
    strict_1.default.deepEqual(said([
        need('1', '4'),
        need('2', '3', { chosen: [{ number: 'X', quantity: n('3') }] }),
    ], '9', [
        ['X', '5'],
        ['Y', '4'],
    ]).lines, [
        ['4', '2 X', '2 Y'],
        ['3', '3 X!'],
    ]);
});
