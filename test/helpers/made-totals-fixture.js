"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.madeTotalsDesign = exports.raisedChange = exports.billedChange = exports.offersOn = exports.beforeMadeTotals = exports.RAISED = exports.LEFT = exports.BILLED = exports.WHOLE_AMOUNT = void 0;
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const docgen_fixture_js_1 = require("./docgen-fixture.js");
const many_makers_fixture_js_1 = require("./many-makers-fixture.js");
/**
 * MADE-PLAN-1, part 3: a work order whose hours and costs are billed by two
 * buttons, with its amount, what was billed so far, what is left, and how many
 * requests it raised. Names are test cases only.
 */
const { order, invoice, field } = docgen_fixture_js_1.DOCGEN_BILL;
exports.WHOLE_AMOUNT = field('work_order_whole_amount');
exports.BILLED = field('work_order_billed_so_far');
exports.LEFT = field('work_order_left_to_bill');
exports.RAISED = field('work_order_requests_made');
const sumOf = (label, relationId, aggregandFieldId) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: order,
    value: {
        kind: 'total',
        label,
        relationId,
        aggregandFieldId,
        showOn: ['page'],
    },
});
/** Everything the totals stand on. */
const beforeMadeTotals = () => [
    ...(0, many_makers_fixture_js_1.manyMakersDesign)().slice(0, 3),
    (0, many_makers_fixture_js_1.bill)('Bill hours', 'hours', 'work'),
    (0, many_makers_fixture_js_1.bill)('Bill costs', 'costs', 'what'),
    (0, many_makers_fixture_js_1.raiseRequest)('Request help', 'hours', 'work'),
    sumOf('Whole amount', many_makers_fixture_js_1.HOURS.parent, field('work_order_hours_amount')),
];
exports.beforeMadeTotals = beforeMadeTotals;
const offersOn = (members = (0, exports.beforeMadeTotals)()) => (0, index_js_2.madeTotalOffers)((0, index_js_1.normalizeApplicationPackage)((0, many_makers_fixture_js_1.designed)(members)));
exports.offersOn = offersOn;
/** The form's own choices: billed so far, and what is left. */
const billedChange = () => (0, index_js_2.draftMadeTotal)((0, exports.offersOn)(), {
    entityId: order,
    madeEntityId: invoice,
    measure: 'amount',
    label: 'Billed so far',
    leftOf: 'Whole amount',
    leftLabel: 'Left to bill',
});
exports.billedChange = billedChange;
const raisedChange = () => (0, index_js_2.draftMadeTotal)((0, exports.offersOn)(), {
    entityId: order,
    madeEntityId: many_makers_fixture_js_1.REQUEST.entity,
    measure: 'count',
    label: 'Requests made',
});
exports.raisedChange = raisedChange;
const madeTotalsDesign = () => [
    ...(0, exports.beforeMadeTotals)(),
    (0, exports.billedChange)(),
    (0, exports.raisedChange)(),
];
exports.madeTotalsDesign = madeTotalsDesign;
