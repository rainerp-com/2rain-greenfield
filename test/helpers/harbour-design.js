"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HARBOUR = void 0;
exports.harbourDesign = harbourDesign;
/**
 * IMPORT-BOOKS-1: a harbour, whose record types carry names no code knows. The
 * same forms made them that make an order with its invoice and its payment;
 * only the words are others.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const index_js_3 = require("../../packages/domain/src/starters/index.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const APP = 'northstar.app';
exports.HARBOUR = {
    due: 'custom_harbour_dues',
    receipt: 'custom_dock_receipts',
    receiptTable: (0, storage_js_1.physicalNameFor)('table', `${APP}:entity.custom_dock_receipts`),
    receiptName: (0, storage_js_1.physicalNameFor)('column', `${APP}:field.custom_dock_receipts_name`),
    feeTable: (0, storage_js_1.physicalNameFor)('table', `${APP}:entity.custom_berth_fee`),
    berthColumn: (0, storage_js_1.physicalNameFor)('column', `${APP}:field.custom_berth_fee_berth`),
    feeColumn: (0, storage_js_1.physicalNameFor)('column', `${APP}:field.custom_berth_fee_fee`),
};
const WORDS = {
    // What is taken from stock at a cost must have come in at one.
    'purchase-orders': {
        name: 'Chandlery orders',
        second: 'Chandlery lines',
        prefix: 'CO',
    },
    'goods-receipts': {
        name: 'Chandlery arrivals',
        second: 'Arrived lines',
        prefix: 'CA',
    },
    'sales-orders': {
        name: 'Berth stays',
        second: 'Harbour dues',
        prefix: 'DUE',
    },
    'customer-payments': {
        name: 'Dock receipts',
        second: 'Dock receipt uses',
        prefix: 'DR',
    },
};
function harbourDesign() {
    const live = new Map();
    return (0, three_in_one_setup_js_1.composeSteps)((0, index_js_1.builderStarter)(index_js_3.DISTRIBUTION_STARTER)
        .steps.filter(({ id }) => id in WORDS)
        .map((step) => ({
        name: WORDS[step.id].name,
        draft(authored) {
            const choice = (0, index_js_1.starterChoices)(APP, step, { ...(0, index_js_1.starterNames)(step), ...WORDS[step.id] }, live);
            strict_1.default.ok(choice, step.id);
            const change = choice.receipt
                ? (0, index_js_1.draftSettlement)(authored, choice.label, choice.receipt)
                : (0, index_js_1.draftLinkedDocument)(authored, (0, three_in_one_setup_js_1.entity)('location'), choice.label, choice.fieldType, choice.document);
            live.set(step.id, (0, index_js_2.createdRecordTypes)(APP, change).map((one) => one.entityId));
            return change;
        },
    })));
}
