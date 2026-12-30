"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const line_position_js_1 = require("../../apps/web/src/line-position.js");
const ordered_for_js_1 = require("../../apps/web/src/ordered-for.js");
/** 10 asked for, 3 taken, 1 of them back: 2 out, 2 of them on no bill. */
const line = {
    lineId: 'l',
    lineNumber: 1,
    item: 'Bar',
    unit: 'EA',
    ordered: '10',
    taken: '3',
    putBack: '1',
    owed: '8',
    next: '8',
    limit: null,
    billed: '0',
    toBill: '2',
};
const position = (cancelled, own = line) => ({
    takeOperationId: 't',
    noun: 'parts',
    status: 'ready',
    lines: [own],
    waiting: null,
    strays: false,
    ...(cancelled && { cancelled }),
});
(0, node_test_1.default)('CANCELLED-ASKS-1: what a record still takes and bills, cancelled and not', () => {
    const open = (0, line_position_js_1.linePositionWords)(position());
    strict_1.default.deepEqual(open.rows[0].cells, ['EA', '10', '3', '1', '8', '0', '2']);
    const over = (0, line_position_js_1.linePositionWords)(position({ billing: false }));
    // What was taken and came back stays; no button bills here, so none is said.
    strict_1.default.deepEqual(over.rows[0].cells, [
        'EA',
        '10',
        '3',
        '1',
        '0 (2 to put back)',
        '0',
    ]);
    strict_1.default.ok(!over.columns.includes('Still to bill by button'));
    strict_1.default.equal(over.notes[0], 'This record is cancelled: nothing more is to be taken for it. What is still out is to be put back, or billed by hand if the customer keeps it.');
    // The owner's own button bills in that stage: its figure stays.
    strict_1.default.ok((0, line_position_js_1.linePositionWords)(position({ billing: true })).columns.includes('Still to bill by button'));
    // Nothing is out: nothing to put back is said.
    const none = (0, line_position_js_1.linePositionWords)(position({ billing: false }, { ...line, taken: '0', putBack: '0', toBill: '0' }));
    strict_1.default.equal(none.rows[0].cells[4], '0');
    strict_1.default.equal(none.notes[0], 'This record is cancelled: nothing more is to be taken for it.');
});
(0, node_test_1.default)('CANCELLED-ASKS-1: what still comes for a cancelled record', () => {
    const of = (more) => ({
        lineId: 'l',
        lineNumber: 1,
        item: 'Bar',
        unit: 'EA',
        fromStock: true,
        owed: '0',
        held: '0',
        toOrder: '0',
        followed: false,
        letGo: [],
        orders: [
            {
                orderId: 'o',
                order: 'PO-1',
                status: 'open',
                misfit: null,
                ordered: '5',
                received: '1',
                expected: null,
            },
        ],
        ...more,
    });
    const notes = (more) => (0, ordered_for_js_1.supplyWords)({
        orderEntityId: 'e',
        offered: false,
        status: 'ready',
        shelfRead: true,
        cancelled: true,
        lines: [of(more)],
        drafts: [],
    }).notes;
    strict_1.default.deepEqual(notes({}), [
        'Line 1 · Bar: 4 EA still to come, and this record is cancelled. What comes is free stock.',
    ]);
    // Not kept in stock, or taken straight to the customer: it is no free stock.
    for (const more of [{ fromStock: false }, { direct: true }])
        strict_1.default.deepEqual(notes(more), [
            'Line 1 · Bar: 4 EA still to come, and this record is cancelled. Take it off the order if it is not wanted.',
        ]);
    strict_1.default.deepEqual((0, ordered_for_js_1.extraSentences)([
        {
            record: 'WO-1',
            cancelled: true,
            lineNumber: 1,
            item: 'Bar',
            fromStock: true,
            needs: '4',
            held: '0',
            others: '2',
            orders: ['PO-1'],
            onThisOrder: false,
            quantity: '6',
            extra: '4',
        },
    ]), [
        'WO-1, line 1 · Bar: the record is cancelled and needs nothing, with 2 already coming on PO-1. All 6 on this order would be free stock.',
    ]);
});
