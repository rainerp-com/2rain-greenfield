"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MADE_IDS = exports.UNMADE = exports.MADE = exports.MAKER_BILL = void 0;
exports.madeUnits = madeUnits;
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const declare_stock_costs_js_1 = require("../../packages/customization/src/apply/declare-stock-costs.js");
const finished_goods_draft_js_1 = require("../../packages/customization/src/finished-goods-draft.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const entity = (local) => `${agent_world_js_1.NS}:entity.${local}`;
const ORDER = entity('custom_work_order');
exports.MAKER_BILL = 'custom_maker_bill';
exports.MADE = 'custom_finished_goods';
exports.UNMADE = 'custom_finish_undone';
exports.MADE_IDS = (0, finished_goods_draft_js_1.finishedGoodsIds)(agent_world_js_1.NS, {
    label: 'Finished goods',
    undoLabel: 'Finish undone',
    item: '',
    quantity: '',
    addCost: (0, declare_stock_costs_js_1.stockCostsIds)(entity(exports.MAKER_BILL), 'add').operationId,
});
/**
 * MAKE-STOCK-1 on the release of `mirror-undo-world.ts`: a work order that
 * makes a unit, and a supplier's bill whose cost can be put on it later.
 */
function madeUnits(before) {
    const changed = (base, change) => {
        const result = (0, index_js_1.applyCustomizationPatches)(base, [(0, index_js_1.preparePatchForRecording)(index_js_1.CustomizationPatchSchema.parse(change))], undefined, true);
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
        const { authored } = result;
        return { ...authored, package: base.package };
    };
    const bill = (0, linked_document_draft_js_1.openDocument)(entity(exports.MAKER_BILL), 'Maker bill', entity('party'), 'MB', 'debit', 'payable');
    const billed = changed(before, { kind: 'changeSet', patches: bill });
    const costed = changed(billed, {
        kind: 'declareStockCosts',
        entity: entity(exports.MAKER_BILL),
    });
    const change = (0, index_js_1.draftRecordAdditions)(costed, ORDER, {
        finishedGoods: { label: 'Finished goods', undoLabel: 'Finish undone' },
    });
    strict_1.default.ok(change, 'finished goods are not offered');
    return changed(costed, change);
}
