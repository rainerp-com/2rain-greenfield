"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * DELIVER-UNIT-1: what a person reads before the yes to an action that also
 * hands over, or takes back, a unit that is stock: which unit, what moves and
 * from where, from when it counts, what stays, and why it cannot be done.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const linked_step_review_js_1 = require("../../apps/web/src/linked-step-review.js");
const presses_js_1 = require("../../apps/web/src/engine-answers/presses.js");
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const id = (n) => `76000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const record = (n) => ({
    entityId: 'northstar.app:entity.x',
    queryId: 'northstar.app:query.x_get',
    recordId: id(n),
});
const names = {
    step: 'hand over rental unit',
    target: 'Visit',
    targetName: 'Order A',
    unitName: 'U-7',
    unitRole: 'vehicle',
    source: 'delivery',
    move: 'delivered',
    stock: { item: 'Loader', from: 'Yard', to: 'Out' },
};
const line = (over = {}) => ({
    stepId: 'northstar.app:linkedstep.x',
    operationId: 'northstar.app:operation.x',
    targetEntityId: 'northstar.app:entity.visit',
    targetRecordId: id(1),
    outcome: 'handOver',
    operation: 'start',
    viewerName: 'Sam',
    stock: {
        operationId: 'northstar.app:operation.move',
        quantity: '1',
        unit: 'EA',
        item: record(2),
        from: record(3),
        to: record(4),
        number: 'SN-9',
    },
    moment: {
        now: '2031-03-04T16:12:00.000Z',
        zone: 'America/Edmonton',
        stated: null,
        lateDays: 3,
    },
    ...over,
});
(0, node_test_1.test)('the unit, its number, both places and the moment with day, time and zone', () => {
    strict_1.default.equal((0, linked_step_review_js_1.linkedStepLine)(line(), names), 'This will also hand over rental unit U-7 on Visit Order A, recorded as Sam when you confirm. Stock: 1 EA of Loader, number SN-9, moves from Yard to Out. Handed over at the moment this is confirmed. It is now Tuesday 4 March 2031 at 10:12 (America/Edmonton). Its use starts then, and what is charged by its use counts from then. If it left earlier, state the time below before you confirm.');
    strict_1.default.equal((0, linked_step_review_js_1.linkedStepLine)(line({
        outcome: 'return',
        operation: 'return',
        moment: {
            now: '2031-03-10T16:12:00.000Z',
            zone: 'America/Edmonton',
            stated: '2031-03-07T21:30:00.000Z',
            lateDays: 3,
        },
    }), { ...names, step: 'return rental unit' }), 'This will also return rental unit U-7 on Visit Order A (all of it that is out), recorded as Sam when you confirm. Stock: 1 EA of Loader, number SN-9, moves from Yard to Out. Came back on Friday 7 March 2031 at 15:30 (America/Edmonton). Its use ends then, and what is charged by its use stops then.');
});
(0, node_test_1.test)('a unit that this does not hand over is named, and one that moves no stock says so', () => {
    strict_1.default.match((0, linked_step_review_js_1.linkedStepLine)(line(), { ...names, leaves: ['Trailer 2', null] }), /It does not hand over Trailer 2 and a unit you cannot see, also booked on Visit Order A: do that there\.$/u);
    strict_1.default.match((0, linked_step_review_js_1.linkedStepLine)(line({ outcome: 'return', operation: 'return', stock: null }), names), /This moves no stock: the unit went out before its role moved stock, or as own equipment\./u);
});
(0, node_test_1.test)('a place or an item the person may not see is told, and there is no yes', () => {
    const hidden = { ...names, stock: { item: 'Loader', from: null, to: 'Out' } };
    const review = {
        recordId: id(9),
        expectedRevision: 1,
        lines: [line()],
        linkedSteps: [],
    };
    strict_1.default.ok((0, linked_step_review_js_1.linkedStepLine)(line(), hidden).includes(linked_step_review_js_1.STOCK_UNSEEN));
    strict_1.default.equal((0, linked_step_review_js_1.linkedStepSummary)(review, () => hidden).confirmable, false);
    strict_1.default.equal((0, linked_step_review_js_1.linkedStepSummary)(review, () => names).confirmable, true);
});
(0, node_test_1.test)('why it cannot leave: its state and who has it there, or the right that is missing', () => {
    strict_1.default.equal((0, linked_step_review_js_1.linkedStepLine)(line({ outcome: 'wrongState' }), {
        ...names,
        kept: { state: 'In repair', heldBy: ['Repair R-3', null] },
    }), "U-7 is In repair, so it can't be handed over: Repair R-3 and another record still hold it. Finish that first, or book another one on Visit Order A.");
    strict_1.default.equal((0, linked_step_review_js_1.linkedStepLine)(line({
        outcome: 'permission',
        operation: 'return',
        opening: {
            entityId: 'northstar.app:entity.check',
            operationIds: [],
            moves: [],
            denied: true,
        },
    }), { ...names, opens: 'Check' }), 'The same confirmation would also open one Check record, and you may not add one. Nothing can be confirmed here. Ask whoever manages roles.');
});
(0, node_test_1.test)('how to undo it names the record, what Return does there, and that this one stays', () => {
    const html = (0, record_part_pages_js_1.drawnByDefault)([
        (0, presses_js_1.undoAnswer)([
            {
                action: 'Delivered',
                posted: [{ kind: 'handedOver', type: 'Visit', name: 'Order A' }],
            },
        ]),
    ]);
    strict_1.default.match(html, /Press Return on the Visit Order A: the unit comes back into stock where it left from, and its use ends there, which may be charged and may open a record\. This record stays as it is\./u);
});
(0, node_test_1.test)('once the booked hours are over the page asks for the real time, in the zone it is typed in; a role that takes none is told what it was', () => {
    const over = (moment) => (0, linked_step_review_js_1.linkedStepLine)(line({
        outcome: 'ended',
        agreed: {
            start: '2031-03-04T15:00:00.000Z',
            end: '2031-03-05T00:00:00.000Z',
        },
        moment: { ...line().moment, ...moment },
    }), names);
    strict_1.default.equal(over({}), "The booked hours on Visit Order A ended at 2031-03-04 18:00 (America/Edmonton), and it is now later than that. If U-7 left within those hours, enter the time it really left below. If it did not, change the booking's hours on the visit first.");
    strict_1.default.match(over({ stated: '2031-03-05T01:00:00.000Z' }), /and the time you entered is later than that\./u);
    strict_1.default.match(over({ lateDays: null }), /change the booking's hours on the visit before handing over\./u);
});
