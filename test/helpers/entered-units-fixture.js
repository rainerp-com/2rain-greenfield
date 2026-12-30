"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ENTERED = void 0;
exports.patch = patch;
exports.pricedReceiptFixture = pricedReceiptFixture;
exports.enteredUnitsReceipt = enteredUnitsReceipt;
exports.enteredUnitsApplication = enteredUnitsApplication;
exports.enteredUnitsShipmentApplication = enteredUnitsShipmentApplication;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
function patch(input) {
    const parsed = (0, index_js_1.parseCustomizationPatch)(input);
    if (parsed.status !== 'parsed')
        throw new Error(JSON.stringify(parsed));
    return parsed.patch;
}
/** A supply plan and an actual-cost receipt against it, as the drafter
 * proposes them, before any entered-unit choice. */
function pricedReceiptFixture(base, options = {}) {
    const authored = base ??
        JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const location = 'northstar.app:entity.location';
    const reference = { target: 'northstar.app:entity.item', label: 'Product' };
    const source = patch((0, linked_document_draft_js_1.draftLinkedDocument)(authored, location, 'Source requests', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        reference,
        columns: [{ label: 'Unit', format: 'shortCode' }],
        stock: 'supply',
    }));
    strict_1.default.ok(source.kind === 'changeSet');
    const plan = source.patches.at(-1);
    strict_1.default.ok(plan?.kind === 'declareItemFlow');
    const setup = (0, index_js_1.applyCustomizationPatches)(authored, [source], undefined, true);
    strict_1.default.ok(setup.status === 'applied');
    const proposal = (0, linked_document_draft_js_1.draftLinkedDocument)(setup.authored, location, 'Arrivals', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Arrived',
        reference,
        columns: [],
        headerReference: { target: plan.recordType, label: 'Source' },
        stock: 'receiveAgainstSupplyWithCost',
        ...options,
    });
    strict_1.default.ok(proposal);
    const receipt = (0, index_js_1.preparePatchForRecording)(patch(proposal));
    strict_1.default.ok(receipt.kind === 'changeSet');
    return { authored, setup: setup.authored, source, receipt };
}
const LINE = 'northstar.app:entity.custom_arrivals_lines';
const lineField = (label) => 'northstar.app:field.custom_arrivals_lines_' +
    label.toLowerCase().replaceAll(' ', '_');
exports.ENTERED = {
    line: LINE,
    quantity: lineField('Entered quantity'),
    unit: lineField('Entered unit'),
    unitCost: lineField('Entered unit cost'),
    stockQuantity: lineField('Arrived'),
    stockUnit: lineField('Unit'),
    stockCost: lineField('Unit cost'),
};
/** The same receipt, entered in any unit: the drafted stock unit and unit
 * cost become optional figures the conversion writes. */
function enteredUnitsReceipt(receipt, options = {}) {
    const changed = structuredClone(receipt);
    const table = changed.patches.find((p) => p.kind === 'addLineTable');
    const fields = table.fields;
    for (const f of fields) {
        if (f.label === 'Unit')
            f.required = false;
        if (f.label === 'Unit cost') {
            f.required = false;
            if (options.stockCostScale !== undefined) {
                f.scale = options.stockCostScale;
                f.precision = 20 + options.stockCostScale;
            }
        }
    }
    fields.push({
        type: 'exactDecimal',
        label: 'Entered quantity',
        required: false,
        precision: 29,
        scale: 9,
    }, { label: 'Entered unit', type: 'text', required: false }, {
        type: 'exactDecimal',
        label: 'Entered unit cost',
        required: false,
        precision: 20 + (options.enteredScale ?? 4),
        scale: options.enteredScale ?? 4,
    });
    const lifecycle = changed.patches.find((p) => p.kind === 'declareLifecycle' && p.receiveStock);
    lifecycle.receiveStock.enteredUnits = {
        quantity: exports.ENTERED.quantity,
        unit: exports.ENTERED.unit,
        unitCost: exports.ENTERED.unitCost,
    };
    return patch(changed);
}
/** The plan and the entered-unit receipt applied in one chain, with the
 * permission bindings a compiled release needs. */
function enteredUnitsApplication() {
    const { authored, source, receipt } = pricedReceiptFixture();
    const applied = (0, index_js_1.applyCustomizationPatches)(authored, [source, enteredUnitsReceipt(receipt)], undefined, true);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    return {
        authored: applied.authored,
        bindings: applied.permissionBindings,
    };
}
/** A shipment whose lines take stock, entered in any unit, as the Builder
 * form drafts it. */
function enteredUnitsShipmentApplication() {
    const authored = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const shipment = (0, linked_document_draft_js_1.draftLinkedDocument)(authored, 'northstar.app:entity.location', 'Shipment', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Shipped',
        reference: { target: 'northstar.app:entity.item', label: 'Product' },
        stock: true,
        enteredUnits: true,
    });
    const applied = (0, index_js_1.applyCustomizationPatches)(authored, [(0, index_js_1.preparePatchForRecording)(patch(shipment))], undefined, true);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    return {
        authored: applied.authored,
        bindings: applied.permissionBindings,
    };
}
