"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.readReadyRows = exports.readyToBillList = exports.READY_VIEW = exports.READY_LIST = void 0;
/**
 * SMART-LIST-1: “Ready to bill” as a company makes it, with one press on its
 * ready-made design in Customize, and as tests read it.
 */
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const source_lists_js_1 = require("./source-lists.js");
exports.READY_LIST = 'northstar.app:surface.custom_ready_to_bill_list';
exports.READY_VIEW = 'Still to bill';
exports.readyToBillList = {
    name: 'The list “Ready to bill”',
    draft: (0, source_lists_js_1.readyList)(index_js_1.READY_SOURCE),
};
/** Each row as the page writes it: record, customer, amount and note. */
const readReadyRows = async (gateway, view, company) => {
    const { rows, total, totals } = await (0, source_lists_js_1.readSourceView)(gateway, view, exports.READY_LIST, exports.READY_VIEW, company);
    return {
        total,
        totals,
        rows: rows.map(({ recordId, entityId, text }) => ({
            recordId,
            entityId,
            name: text[index_js_1.READY.title] ?? null,
            customer: text[index_js_1.READY.customer] ?? null,
            amount: text[index_js_1.READY.amount] ?? null,
            since: text[index_js_1.READY.since] ?? null,
            note: text[index_js_1.READY.note] ?? null,
        })),
    };
};
exports.readReadyRows = readReadyRows;
