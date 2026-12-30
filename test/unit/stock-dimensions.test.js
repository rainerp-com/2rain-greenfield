"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * STOCK-DIMENSIONS-1: sell by the case, stock by the each, on the lines of
 * any record type an owner builds. The lines take stock through the shared
 * "Lines take stock" member; the person enters a quantity in any unit and the
 * existing exact conversion writes the item's own stock quantity and unit,
 * which is all the slip ever copies. A work order is a test case only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const quantity_entry_js_1 = require("../../packages/canonical-model/src/quantity-entry.js");
const document_generation_draft_js_1 = require("../../packages/customization/src/document-generation-draft.js");
const line_stock_draft_js_1 = require("../../packages/customization/src/line-stock-draft.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const entered = __importStar(require("../helpers/entered-units-fixture.js"));
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const stock_dimensions_fixture_js_1 = require("../helpers/stock-dimensions-fixture.js");
(0, node_test_1.default)('lines that take stock accept a quantity in any unit and the existing checks admit it', () => {
    const applied = (0, line_stock_fixture_js_1.applyChain)([(0, stock_dimensions_fixture_js_1.sellingUnitHost)(), (0, stock_dimensions_fixture_js_1.sellingUnitMember)()]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const authored = applied.authored;
    const entry = authored.quantityEntries.find((e) => e.entityId === (0, line_stock_fixture_js_1.ent)('work_order_lines'));
    strict_1.default.ok(entry);
    strict_1.default.equal(entry.fieldId, (0, line_stock_fixture_js_1.fld)('work_order_lines_qty'));
    strict_1.default.equal(entry.baseCodeId, (0, line_stock_fixture_js_1.fld)('work_order_lines_stock_unit'));
    strict_1.default.equal(entry.enteredFieldId, (0, line_stock_fixture_js_1.fld)('work_order_lines_entered_qty'));
    strict_1.default.equal(entry.price, undefined, 'an issue is never priced per entered unit');
    strict_1.default.equal((0, quantity_entry_js_1.invalidQuantityEntry)((0, document_generation_draft_js_1.catalogDefinition)(authored)), undefined);
});
(0, node_test_1.default)('the record whose lines take stock in any unit compiles, and the approval says so', async () => {
    const compiled = await (0, index_js_1.compileInSandbox)({
        acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
        base: (0, line_stock_fixture_js_1.base)(),
        chain: [(0, stock_dimensions_fixture_js_1.sellingUnitHost)(), (0, stock_dimensions_fixture_js_1.sellingUnitMember)()]
            .map(line_stock_fixture_js_1.parse)
            .map((p) => (0, index_js_1.preparePatchForRecording)(p)),
        tip: (0, line_stock_fixture_js_1.serializeRelease)((0, line_stock_fixture_js_1.tip)()),
    });
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 3000));
    const text = compiled.steps.at(-1).rendered.text;
    strict_1.default.match(text, /Each Lines line is entered as “Entered qty” in “Entered unit”\. On save the matching Unit conversion writes “Qty” in “Stock unit”, the item's own stock unit\./u);
});
(0, node_test_1.default)('a take-stock binding that reads the entered quantity or unit instead of the converted ones is refused', () => {
    const applied = (0, line_stock_fixture_js_1.applyChain)([(0, stock_dimensions_fixture_js_1.sellingUnitHost)(), (0, stock_dimensions_fixture_js_1.sellingUnitMember)()]);
    strict_1.default.equal(applied.status, 'applied');
    const authored = applied.authored;
    const entry = authored.quantityEntries[0];
    const draft = authored.operations.find((o) => o.lineStock);
    const host = draft.lineStock.host;
    for (const [role, swapped] of [
        ['quantity', entry.enteredFieldId],
        ['unit', entry.enteredCodeId],
    ]) {
        const copy = structuredClone(authored);
        const h = copy.operations.find((o) => o.lineStock).lineStock.host;
        h[role] = swapped;
        strict_1.default.notEqual((0, quantity_entry_js_1.invalidQuantityEntry)((0, document_generation_draft_js_1.catalogDefinition)(copy)), undefined, `two cases would leave stock as two each (${role})`);
    }
    strict_1.default.equal(host.quantity, entry.fieldId);
});
(0, node_test_1.default)('the Customize form and the AI drafter offer the entered unit from one catalog and draft the same member', () => {
    const applied = (0, line_stock_fixture_js_1.applyChain)([(0, stock_dimensions_fixture_js_1.sellingUnitHost)()]);
    strict_1.default.equal(applied.status, 'applied');
    const authored = applied.authored;
    const target = (0, line_stock_draft_js_1.lineStockTargets)(authored).find((t) => t.recordType === (0, line_stock_fixture_js_1.ent)('work_order'));
    strict_1.default.ok(target, 'the work order lines are not offered');
    strict_1.default.deepEqual(target.enteredQuantities.map((c) => c.label), ['Entered qty']);
    strict_1.default.ok(target.enteredUnits.some((c) => c.label === 'Entered unit'));
    const choice = {
        kind: 'declareLineStock',
        lineTable: target.lines,
        item: target.items[0].id,
        quantity: (0, line_stock_fixture_js_1.fld)('work_order_lines_qty'),
        unit: (0, line_stock_fixture_js_1.fld)('work_order_lines_stock_unit'),
        location: { on: 'header', link: target.locations[0].id },
        enteredUnits: {
            quantity: (0, line_stock_fixture_js_1.fld)('work_order_lines_entered_qty'),
            unit: (0, line_stock_fixture_js_1.fld)('work_order_lines_entered_unit'),
        },
    };
    const drafted = (0, line_stock_draft_js_1.draftLineStock)([target], choice);
    const { kind: _kind, ...expected } = (0, stock_dimensions_fixture_js_1.sellingUnitMember)();
    void _kind;
    strict_1.default.deepEqual({ ...drafted, kind: 'declareLineStock' }, { kind: 'declareLineStock', ...expected });
    // The AI drafter dispatches declareLineStock to the same function.
    strict_1.default.match((0, line_stock_draft_js_1.lineStockSentence)(target, 'quantityOnly', false, true), /another unit/u);
    strict_1.default.throws(() => (0, line_stock_draft_js_1.draftLineStock)([target], { ...choice, unit: undefined }), /To enter another unit/u);
    strict_1.default.throws(() => (0, line_stock_draft_js_1.draftLineStock)([target], {
        ...choice,
        enteredUnits: {
            ...choice.enteredUnits,
            quantity: (0, line_stock_fixture_js_1.fld)('work_order_lines_qty'),
        },
    }), /To enter another unit/u);
});
(0, node_test_1.default)('apply refuses an entered unit whose stock quantity a person could leave out or type', () => {
    for (const overrides of [
        { unit: undefined },
        {
            enteredUnits: {
                quantity: (0, line_stock_fixture_js_1.fld)('work_order_lines_qty'),
                unit: (0, line_stock_fixture_js_1.fld)('work_order_lines_entered_unit'),
            },
        },
    ]) {
        const result = (() => {
            try {
                return (0, line_stock_fixture_js_1.applyChain)([
                    (0, stock_dimensions_fixture_js_1.sellingUnitHost)(),
                    (0, stock_dimensions_fixture_js_1.sellingUnitMember)('Work order', overrides),
                ]);
            }
            catch (error) {
                return { status: 'unparsed', message: String(error) };
            }
        })();
        strict_1.default.notEqual(result.status, 'applied', JSON.stringify(overrides));
    }
});
(0, node_test_1.default)('merge lane (LOT-SERIAL-1 base): the Builder checkbox and the Customize form draft the identical entered-units member', () => {
    const authored = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const builder = (0, linked_document_draft_js_1.draftLinkedDocument)(authored, 'northstar.app:entity.location', 'Shipment', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Shipped',
        reference: { target: 'northstar.app:entity.item', label: 'Product' },
        stock: true,
        enteredUnits: true,
    });
    const member = builder.patches.find((c) => c.kind === 'declareLineStock');
    strict_1.default.ok(member, 'the Builder drafts line stock');
    // The record and its lines without the stock member, then the form's draft.
    const host = (0, index_js_1.applyCustomizationPatches)(authored, [
        (0, index_js_1.preparePatchForRecording)(entered.patch({
            ...builder,
            patches: builder.patches.filter((c) => c.kind !== 'declareLineStock'),
        })),
    ], undefined, true);
    strict_1.default.equal(host.status, 'applied', JSON.stringify(host));
    const target = (0, line_stock_draft_js_1.lineStockTargets)(host.authored).find((t) => t.recordType === member.recordType);
    strict_1.default.ok(target, 'the form offers the Builder-made lines');
    const drafted = (0, line_stock_draft_js_1.draftLineStock)([target], {
        kind: 'declareLineStock',
        lineTable: target.lines,
        item: member.item,
        quantity: member.quantity,
        unit: member.unit,
        location: member.location,
        enteredUnits: member.enteredUnits,
    });
    for (const key of [
        'recordType',
        'lines',
        'item',
        'quantity',
        'unit',
        'enteredUnits',
        'location',
    ])
        strict_1.default.deepEqual(drafted[key], member[key], key);
});
