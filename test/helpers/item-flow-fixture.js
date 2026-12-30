"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.usedField = exports.state = void 0;
exports.itemFlowMember = itemFlowMember;
/**
 * BOM-5 ITEM-FLOW: "Lines count toward stock planning" (`declareItemFlow`)
 * on the repair order the PARTS-FROM-STOCK fixture builds through
 * Customize, and a second record type for supply. A repair order and an
 * inbound transfer are test cases only (rule 17).
 */
const line_stock_fixture_js_1 = require("./line-stock-fixture.js");
const state = (record, local) => `${line_stock_fixture_js_1.NS}:state.custom_${record}_${local}`;
exports.state = state;
/** A "Used" number on the repair order's lines, for `settled`. */
exports.usedField = {
    kind: 'addField',
    entity: (0, line_stock_fixture_js_1.ent)('repair_order_lines'),
    field: { label: 'Used', type: 'decimal', scale: 2 },
};
/** Demand: a repair order's parts while it is Parts used or Done. */
function itemFlowMember(overrides = {}) {
    return {
        kind: 'declareItemFlow',
        schemaVersion: 'v6',
        label: 'Repair orders',
        direction: 'demand',
        recordType: (0, line_stock_fixture_js_1.ent)('repair_order'),
        lines: (0, line_stock_fixture_js_1.rel)('repair_order_lines_parent'),
        item: (0, line_stock_fixture_js_1.rel)('repair_order_lines_item'),
        quantity: (0, line_stock_fixture_js_1.fld)('repair_order_lines_qty'),
        settled: { kind: 'none' },
        states: [
            (0, exports.state)('repair_order', 'parts_used'),
            (0, exports.state)('repair_order', 'done'),
        ],
        ...overrides,
    };
}
