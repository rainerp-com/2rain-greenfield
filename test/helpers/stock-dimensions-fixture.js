"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LINES = void 0;
exports.sellingUnitHost = sellingUnitHost;
exports.sellingUnitMember = sellingUnitMember;
/**
 * STOCK-DIMENSIONS-1: an owner-built record whose lines take stock in a
 * unit the person chooses. A work order is a test case only.
 */
const line_stock_fixture_js_1 = require("./line-stock-fixture.js");
exports.LINES = 'work_order_lines';
/** The record, its lines and a lifecycle, as an owner builds them. */
function sellingUnitHost(label = 'Work order') {
    const local = label.toLowerCase().replaceAll(' ', '_');
    const lines = `${local}_lines`;
    return {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label,
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addLink',
                entity: (0, line_stock_fixture_js_1.ent)(local),
                label: 'Take from',
                target: `${line_stock_fixture_js_1.NS}:entity.location`,
            },
            {
                kind: 'addLineTable',
                entity: (0, line_stock_fixture_js_1.ent)(local),
                label: 'Lines',
                fields: [
                    { label: 'Description', type: 'text' },
                    { label: 'Qty', type: 'decimal', scale: 2, required: true },
                    { label: 'Stock unit', type: 'text' },
                    { label: 'Entered qty', type: 'decimal', scale: 2 },
                    { label: 'Entered unit', type: 'text' },
                ],
            },
            {
                kind: 'addLink',
                entity: (0, line_stock_fixture_js_1.ent)(lines),
                label: 'Item',
                target: `${line_stock_fixture_js_1.NS}:entity.item`,
                required: true,
            },
        ],
    };
}
function sellingUnitMember(label = 'Work order', overrides = {}) {
    const local = label.toLowerCase().replaceAll(' ', '_');
    const lines = `${local}_lines`;
    return {
        kind: 'declareLineStock',
        schemaVersion: 'v6',
        recordType: (0, line_stock_fixture_js_1.ent)(local),
        lines: (0, line_stock_fixture_js_1.rel)(`${lines}_parent`),
        item: (0, line_stock_fixture_js_1.rel)(`${lines}_item`),
        quantity: (0, line_stock_fixture_js_1.fld)(`${lines}_qty`),
        unit: (0, line_stock_fixture_js_1.fld)(`${lines}_stock_unit`),
        enteredUnits: {
            quantity: (0, line_stock_fixture_js_1.fld)(`${lines}_entered_qty`),
            unit: (0, line_stock_fixture_js_1.fld)(`${lines}_entered_unit`),
        },
        location: { on: 'header', link: (0, line_stock_fixture_js_1.rel)(`${local}_take_from`) },
        take: { when: 'button' },
        costing: 'quantityOnly',
        ...overrides,
    };
}
