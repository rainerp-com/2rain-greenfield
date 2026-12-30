"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.finishDesign = exports.finishChange = exports.finishBase = exports.stockCostBase = exports.makingJobs = exports.IDS = exports.UNDONE = exports.FINISHED = exports.CHOICE = void 0;
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const finished_goods_draft_js_1 = require("../../packages/customization/src/finished-goods-draft.js");
const declare_stock_costs_js_1 = require("../../packages/customization/src/apply/declare-stock-costs.js");
const part_for_record_bills_js_1 = require("./part-for-record-bills.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
/**
 * MAKE-STOCK-1: jobs that make something: parts taken from stock at cost, a
 * bill for work done outside that names the job, and the two documents that
 * put what was made into stock and take it out again. Names are test cases.
 */
exports.CHOICE = {
    label: 'Finished goods',
    undoLabel: 'Finish undone',
    item: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_makes`),
    quantity: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_how_many`),
    addCost: (0, declare_stock_costs_js_1.stockCostsIds)((0, part_for_record_designs_js_1.entity)(part_for_record_bills_js_1.OUTSIDE), 'add').operationId,
};
exports.FINISHED = 'custom_finished_goods';
exports.UNDONE = 'custom_finish_undone';
exports.IDS = (0, finished_goods_draft_js_1.finishedGoodsIds)('northstar.app', exports.CHOICE);
/** A job that says what it makes and how many. */
const makingJobs = (base) => [
    {
        kind: 'addLink',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        label: 'Makes',
        target: (0, part_for_record_designs_js_1.entity)('item'),
    },
    {
        kind: 'addField',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        field: { label: 'How many', type: 'decimal', scale: 2 },
    },
].reduce((release, patch) => (0, part_for_record_designs_js_1.changed)(release, patch), base);
exports.makingJobs = makingJobs;
/** Jobs that take parts at cost and are billed outside work; no goods made. */
const stockCostBase = (application) => (0, part_for_record_designs_js_1.changed)((0, part_for_record_bills_js_1.withBills)((0, part_for_record_designs_js_1.withOrderingFor)(false, application)), {
    kind: 'declareStockCosts',
    entity: (0, part_for_record_designs_js_1.entity)(part_for_record_bills_js_1.OUTSIDE),
});
exports.stockCostBase = stockCostBase;
/** The same, where a job says what it makes. */
const finishBase = (application) => (0, exports.makingJobs)((0, exports.stockCostBase)(application));
exports.finishBase = finishBase;
/** The box in Customize, on such a design. */
const finishChange = (costed) => {
    const change = (0, index_js_1.draftRecordAdditions)(costed, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), {
        finishedGoods: {
            label: exports.CHOICE.label,
            undoLabel: exports.CHOICE.undoLabel,
            makes: { item: exports.CHOICE.item, quantity: exports.CHOICE.quantity },
        },
    });
    strict_1.default.ok(change, 'finished goods are not offered');
    return change;
};
exports.finishChange = finishChange;
const finishDesign = (application) => {
    const costed = (0, exports.finishBase)(application);
    return (0, part_for_record_designs_js_1.changed)(costed, (0, exports.finishChange)(costed));
};
exports.finishDesign = finishDesign;
