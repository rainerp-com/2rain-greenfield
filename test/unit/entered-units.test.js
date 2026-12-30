"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * INVENTORY-FOR-CUSTOM-APPS-1: buy in one unit, keep stock in another, on
 * any owner-built receipt; and charge line stock to its record at cost from
 * the same draft path the AI drafter and the Customize form share.
 */
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const exact_unit_quantity_js_1 = require("../../packages/postgres-provider/src/exact-unit-quantity.js");
const quantity_mutation_js_1 = require("../../packages/postgres-provider/src/quantity-mutation.js");
const quantity_entry_js_1 = require("../../packages/canonical-model/src/quantity-entry.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const document_generation_draft_js_1 = require("../../packages/customization/src/document-generation-draft.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const line_stock_draft_js_1 = require("../../packages/customization/src/line-stock-draft.js");
const line_stock_js_1 = require("../../packages/customization/src/line-stock.js");
const entered_units_fixture_js_1 = require("../helpers/entered-units-fixture.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const bounds = { enteredScale: 2, precision: 38, scale: 18 };
(0, node_test_1.default)('a price per entered unit converts to the cost of one stock unit exactly', () => {
    // A case of 24 at 24.00 is 1.00 each and keeps the 48.00 line value.
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitCost)('24.00', '2', '48', '24', '1', bounds), {
        baseCost: '1',
    });
    // A three-pack at 10.00: nine places keep 10.00; two places would lose a cent.
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitCost)('10.00', '1', '3', '3', '1', { ...bounds, scale: 9 }), { baseCost: '3.333333333' });
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitCost)('10.00', '1', '3', '3', '1', {
        ...bounds,
        precision: 22,
        scale: 2,
    }), { refusal: 'UNIT_COST_NOT_EXACT' });
    // Half-even on the stored scale: 0.125 -> 0.12 and 0.375 -> 0.38.
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitCost)('1.00', '8', '8', '1', '1', { ...bounds, scale: 18 }), { baseCost: '1' });
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitCost)('0.25', '1', '2', '2', '1', {
        enteredScale: 3,
        precision: 22,
        scale: 2,
    }), { refusal: 'UNIT_COST_NOT_EXACT' }, '0.125 rounds to 0.12 and 2 x 0.12 is not 0.250');
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitCost)('0.75', '1', '2', '2', '1', {
        enteredScale: 1,
        precision: 22,
        scale: 2,
    }), { refusal: 'UNIT_COST_NOT_EXACT' }, 'an entered price finer than its own field is refused');
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitCost)('0.7', '1', '2', '2', '1', {
        enteredScale: 1,
        precision: 22,
        scale: 2,
    }), { baseCost: '0.35' });
    // A reverse rule (12 each make 1 dozen entered as 1/12): 1 each at 0.50
    // when the entered unit is smaller than the stock unit.
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitCost)('0.50', '12', '1', '1', '12', bounds), {
        baseCost: '6',
    });
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitCost)('1.00', '1', '24', '24', '1', { ...bounds, precision: 1 }), { refusal: 'UNIT_QUANTITY_OUT_OF_RANGE' });
    // A whole-number entered price beside a two-place stock cost: 3 x 3.33 is
    // 9.99, not 10, even though both round to 10 at the entered price's places.
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitCost)('10', '1', '3', '3', '1', {
        enteredScale: 0,
        precision: 22,
        scale: 2,
    }), { refusal: 'UNIT_COST_NOT_EXACT' }, 'a coarse entered price field hid a lost cent of the stock cost');
    // A three-place currency with a two-place entered price: 3 x 0.333 is
    // 0.999, not 1.000.
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitCost)('1.00', '1', '3', '3', '1', {
        enteredScale: 2,
        precision: 23,
        scale: 3,
    }), { refusal: 'UNIT_COST_NOT_EXACT' }, 'a two-place entered price hid a lost mill of a three-place cost');
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitCost)('24', '2', '48', '24', '1', {
        enteredScale: 0,
        precision: 22,
        scale: 2,
    }), { baseCost: '1' });
});
(0, node_test_1.default)('an ordinary case price keeps its value through an 18-place cost per stock unit', () => {
    const form = { enteredScale: 4, precision: 38, scale: 18 };
    // One case of 12 at 10.00: rounded once to 0.833333333333333333; 12 x that
    // is 9.999999999999999996, which the receipt's one rounding books as 10.00.
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitCost)('10.00', '1', '12', '12', '1', form), {
        baseCost: '0.833333333333333333',
    });
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitCost)('10.00', '1', '3', '3', '1', form), {
        baseCost: '3.333333333333333333',
    });
    // A three-pack at 10.15: the nearest cost (...333) gives 10.149999...,
    // which half-up rounds to 10.1 at one place while 10.15 rounds to 10.2.
    // The other neighbour (...334) rounds like 10.15 at every place.
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitCost)('10.15', '1', '3', '3', '1', form), {
        baseCost: '3.383333333333333334',
    });
    // A stock cost of two places still refuses a price that does not divide.
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitCost)('10.00', '1', '12', '12', '1', {
        ...form,
        precision: 22,
        scale: 2,
    }), { refusal: 'UNIT_COST_NOT_EXACT' });
});
(0, node_test_1.default)("the Builder form drafts the entered price at a currency's places beside an 18-place stock cost", () => {
    const { receipt } = (0, entered_units_fixture_js_1.pricedReceiptFixture)(undefined, { enteredUnits: true });
    strict_1.default.ok(receipt.kind === 'changeSet');
    const table = receipt.patches.find((p) => p.kind === 'addLineTable');
    strict_1.default.ok(table?.kind === 'addLineTable');
    const scale = (label) => {
        const found = table.fields.find((f) => f.label === label);
        strict_1.default.ok(found?.scale !== undefined && found.precision !== undefined);
        return { precision: found.precision, scale: found.scale };
    };
    const entered = scale('Entered unit cost');
    const stock = scale('Unit cost');
    strict_1.default.deepEqual(entered, { precision: 24, scale: 4 });
    strict_1.default.deepEqual(stock, { precision: 38, scale: 18 });
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitCost)('10.00', '1', '12', '12', '1', {
        enteredScale: entered.scale,
        ...stock,
    }), { baseCost: '0.833333333333333333' }, 'the form-drafted receipt refused one case of 12 at 10.00');
});
(0, node_test_1.default)('a new item without a new price is refused before anything is read', async () => {
    const { setup, receipt } = (0, entered_units_fixture_js_1.pricedReceiptFixture)(undefined, {
        enteredUnits: true,
    });
    const applied = (0, index_js_1.applyCustomizationPatches)(setup, [receipt], undefined, true);
    strict_1.default.ok(applied.status === 'applied');
    const [b] = applied.authored
        .quantityEntries;
    strict_1.default.ok(b?.owner && b.price);
    // A store whose item link is a stored field, so an update can carry it.
    const itemField = 'northstar.app:field.line_item';
    const storage = {
        entities: [],
        relations: [
            {
                sourceEntityId: b.entityId,
                relationId: b.owner.relationId,
                relationColumn: { origin: 'field', physicalName: 'line_item' },
            },
        ],
    };
    const entity = {
        entityId: b.entityId,
        columns: [{ canonicalFieldId: itemField, physicalName: 'line_item' }],
    };
    const prior = {
        [itemField]: 'item-a',
        [b.fieldId]: '5',
        [b.baseCodeId]: 'EA',
        [b.price.enteredFieldId]: '4',
        [b.price.fieldId]: '4',
    };
    const attempt = (patch) => (0, quantity_mutation_js_1.prepareQuantities)({
        client: null,
        storage: storage,
        entity: entity,
        recordId: 'line',
        relations: {},
        company: 'company',
        patch,
        prior,
        restore: false,
        // Past the item check, the first catalogue read is refused.
        grant: Object.assign(async () => false, {
            mayTouchLine: async () => false,
            isTheirs: async () => false,
        }),
        refuse: (code) => Object.assign(new Error(code), { code }),
    }, [b], () => ({ precision: 29, scale: 9 })).then(() => 'stored', (e) => e.message);
    strict_1.default.equal(await attempt({ [itemField]: 'item-b', [b.fieldId]: '5' }), 'UNIT_ENTRY_GROUP_INVALID', "the old item's price was reread for the new item");
    for (const allowed of [
        { [itemField]: 'item-b', [b.fieldId]: '5', [b.price.enteredFieldId]: '6' },
        { [itemField]: 'item-a', [b.fieldId]: '5' },
    ])
        strict_1.default.equal(await attempt(allowed), 'UNIT_CONVERSION_UNAVAILABLE', 'a priced or unchanged item was refused at the item check');
});
function receiptWithEntry(options = {}) {
    const { setup, receipt } = (0, entered_units_fixture_js_1.pricedReceiptFixture)();
    const applied = (0, index_js_1.applyCustomizationPatches)(setup, [(0, entered_units_fixture_js_1.enteredUnitsReceipt)(receipt, options)], undefined, true);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    return { setup, receipt, authored: applied.authored };
}
(0, node_test_1.default)('Customize declares an entered unit on a priced receipt that the existing checks accept', () => {
    const { authored } = receiptWithEntry();
    const entry = authored.quantityEntries[0];
    strict_1.default.equal(entry.entityId, entered_units_fixture_js_1.ENTERED.line);
    strict_1.default.equal(entry.fieldId, entered_units_fixture_js_1.ENTERED.stockQuantity);
    strict_1.default.equal(entry.baseCodeId, entered_units_fixture_js_1.ENTERED.stockUnit);
    strict_1.default.deepEqual(entry.price, {
        enteredFieldId: entered_units_fixture_js_1.ENTERED.unitCost,
        fieldId: entered_units_fixture_js_1.ENTERED.stockCost,
    });
    strict_1.default.equal(entry.owner?.baseCodeId, 'northstar.app:field.item_base_unit');
    const revision = (0, document_generation_draft_js_1.catalogDefinition)(authored);
    strict_1.default.equal((0, quantity_entry_js_1.invalidQuantityEntry)(revision), undefined);
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)((0, without_line_numbers_js_1.withoutLineNumbers)(revision)).includes(quantity_entry_js_1.QUANTITY_PRICE_OPERATION_READER), 'an older runtime would post the entered price as the stock cost');
    strict_1.default.ok(Object.values(reader_rungs_js_1.OPERATION_READER_RUNGS).includes(quantity_entry_js_1.QUANTITY_PRICE_OPERATION_READER));
    const op = authored.operations.find((o) => o.documentPosting?.effect === 'receive');
    const roles = op.documentPosting.roles;
    strict_1.default.equal(roles.quantity, entered_units_fixture_js_1.ENTERED.stockQuantity);
    strict_1.default.equal(roles.unitCost, entered_units_fixture_js_1.ENTERED.stockCost);
    strict_1.default.ok(!('enteredUnits' in roles), 'the clerk inputs reached the engine');
});
/** Refused by the declaration check, or earlier by normalization. */
function refused(authored) {
    try {
        return (0, quantity_entry_js_1.invalidQuantityEntry)((0, document_generation_draft_js_1.catalogDefinition)(authored)) !== undefined;
    }
    catch (error) {
        if (error.name === 'CanonicalModelError')
            return true;
        throw error;
    }
}
(0, node_test_1.default)('the stock engine may read only the converted figures of a measured line', () => {
    const { authored } = receiptWithEntry();
    const swap = (key, value) => {
        const changed = structuredClone(authored);
        const op = changed.operations.find((o) => o.documentPosting?.effect === 'receive');
        op.documentPosting.roles[key] = value;
        return refused(changed);
    };
    // Posting the entered quantity, its code or the price per entered unit.
    strict_1.default.ok(swap('quantity', entered_units_fixture_js_1.ENTERED.quantity));
    strict_1.default.ok(swap('unit', entered_units_fixture_js_1.ENTERED.unit));
    strict_1.default.ok(swap('unitCost', entered_units_fixture_js_1.ENTERED.unitCost));
    // A priced receipt whose entry has no price basis.
    const unpriced = structuredClone(authored);
    delete unpriced.quantityEntries[0].price;
    strict_1.default.ok(refused(unpriced));
    // A conversion owned by something other than the item.
    const owner = structuredClone(authored);
    owner.quantityEntries[0].owner.baseCodeId =
        'northstar.app:field.item_name';
    strict_1.default.ok(refused(owner));
});
(0, node_test_1.default)('a posting that names any clerk-entered figure is refused even outside the roles it binds', () => {
    const { authored } = receiptWithEntry();
    const accepted = (0, document_generation_draft_js_1.catalogDefinition)(authored);
    strict_1.default.equal((0, quantity_entry_js_1.invalidQuantityEntry)(accepted), undefined);
    for (const id of [entered_units_fixture_js_1.ENTERED.quantity, entered_units_fixture_js_1.ENTERED.unit, entered_units_fixture_js_1.ENTERED.unitCost]) {
        const revision = structuredClone(accepted);
        const block = revision.operations.find((o) => o.documentPosting?.effect === 'receive').documentPosting;
        block.options = { ...block.options, extra: id };
        strict_1.default.notEqual((0, quantity_entry_js_1.invalidQuantityEntry)(revision), undefined, 'the stock posting could read a clerk-entered figure: ' + id);
    }
    // Only a receipt reads a measured line; lines that take stock go by slip.
    const issued = structuredClone(accepted);
    issued.operations.find((o) => o.documentPosting?.effect === 'receive').documentPosting.effect = 'issue';
    strict_1.default.notEqual((0, quantity_entry_js_1.invalidQuantityEntry)(issued), undefined);
});
(0, node_test_1.default)('Customize reuses the shared Unit lists only in the shape it created', () => {
    const { authored } = receiptWithEntry();
    const shipment = () => (0, linked_document_draft_js_1.draftLinkedDocument)(authored, 'northstar.app:entity.location', 'Shipment', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Shipped',
        reference: { target: 'northstar.app:entity.item', label: 'Product' },
        stock: true,
        enteredUnits: true,
    });
    const reused = (0, index_js_1.applyCustomizationPatches)(authored, [(0, entered_units_fixture_js_1.patch)(shipment())], undefined, true);
    strict_1.default.equal(reused.status, 'applied', JSON.stringify(reused));
    const lists = reused.authored.entities;
    strict_1.default.equal(lists.filter((e) => e.label === 'Unit conversion').length, 1, 'a second conversion list was created');
    const reshaped = structuredClone(authored);
    const code = reshaped.fields.find((f) => f.fieldId === 'northstar.app:field.custom_unit_code');
    delete code.businessKey;
    const refused = (0, index_js_1.applyCustomizationPatches)(reshaped, [(0, entered_units_fixture_js_1.patch)(shipment())], undefined, true);
    strict_1.default.equal(refused.status, 'refused');
    strict_1.default.match(JSON.stringify(refused), /Keep the Unit and Unit conversion/u);
});
(0, node_test_1.default)('Customize refuses an entered unit whose stock figures a clerk could type', () => {
    const { setup, receipt } = (0, entered_units_fixture_js_1.pricedReceiptFixture)();
    const changed = structuredClone((0, entered_units_fixture_js_1.enteredUnitsReceipt)(receipt));
    const table = changed.patches.find((p) => p.kind === 'addLineTable');
    for (const f of table.fields)
        if (f.label === 'Unit cost')
            f.required = true;
    const refused = (0, index_js_1.applyCustomizationPatches)(setup, [(0, entered_units_fixture_js_1.patch)(changed)], undefined, true);
    strict_1.default.equal(refused.status, 'refused');
    // A priced receipt without an entered price basis does not parse.
    const lifecycle = structuredClone((0, entered_units_fixture_js_1.enteredUnitsReceipt)(receipt));
    const step = lifecycle.patches.find((p) => p.kind === 'declareLifecycle' && p.receiveStock);
    delete step.receiveStock.enteredUnits.unitCost;
    strict_1.default.throws(() => (0, entered_units_fixture_js_1.patch)(lifecycle));
});
(0, node_test_1.default)('the compiled approval names what the clerk enters and what the conversion writes', async () => {
    const { source, receipt } = (0, entered_units_fixture_js_1.pricedReceiptFixture)();
    const compiled = await (0, index_js_1.compileInSandbox)({
        acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
        base: (0, line_stock_fixture_js_1.base)(),
        chain: [source, (0, entered_units_fixture_js_1.enteredUnitsReceipt)(receipt)],
        tip: (0, line_stock_fixture_js_1.serializeRelease)((0, line_stock_fixture_js_1.tip)()),
    });
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled));
    const text = compiled.steps.at(-1).rendered.text;
    strict_1.default.match(text, /Each Entries line is entered as “Entered quantity” in “Entered unit” at “Entered unit cost” per that unit\. On save the matching Unit conversion writes “Arrived” in “Unit”, the item's own stock unit, and “Unit cost” per stock unit\./u);
    strict_1.default.match(text, /or a cost that would change the line value is refused; kept at fewer places \(two, say\), “Unit cost” refuses any price that does not divide evenly by the conversion\./u);
    strict_1.default.match(text, /New record type "Unit conversion"/u);
    strict_1.default.match(text, /Units are kept in the Unit list and conversions in the Unit conversion list; changing the unit needs a new price per that unit, and changing the item needs a new price\./u);
});
(0, node_test_1.default)('both drafters offer job costing on line stock only where cost reads exist', () => {
    const host = (0, line_stock_fixture_js_1.hostChange)({});
    const applied = (0, line_stock_fixture_js_1.applyChainWithArrivals)([host]);
    strict_1.default.equal(applied.status, 'applied');
    const authored = applied.authored;
    // The company's own purchases and deliveries stand beside it.
    const offered = (0, line_stock_draft_js_1.lineStockTargets)(authored).filter(({ recordType }) => !/purchases|deliveries/u.test(recordType));
    strict_1.default.equal(offered.length, 1);
    const target = offered[0];
    const choice = {
        kind: 'declareLineStock',
        lineTable: target.lines,
        item: target.items[0].id,
        quantity: target.quantities[0].id,
        location: { on: target.locations[0].on, link: target.locations[0].id },
    };
    strict_1.default.equal((0, line_stock_draft_js_1.draftLineStock)(offered, choice).costing, 'quantityOnly');
    if ((0, line_stock_js_1.hasStockCostInputs)(authored)) {
        strict_1.default.deepEqual(target.costings, ['quantityOnly', 'withCost']);
        const member = (0, line_stock_draft_js_1.draftLineStock)(offered, { ...choice, costing: 'withCost' });
        strict_1.default.equal(member.costing, 'withCost');
        const declared = (0, line_stock_fixture_js_1.applyChainWithArrivals)([host, member]);
        strict_1.default.equal(declared.status, 'applied', JSON.stringify(declared));
        const issue = declared.authored.operations.find((o) => o.documentPosting?.effect === 'issue');
        strict_1.default.equal(issue.documentPosting.costing, 'movingAverage');
        strict_1.default.match((0, line_stock_draft_js_1.lineStockSentence)(target, 'withCost'), /charged to its .* at moving average cost/u);
    }
    else {
        strict_1.default.deepEqual(target.costings, ['quantityOnly']);
    }
    const bare = offered.map((t) => ({
        ...t,
        costings: ['quantityOnly'],
    }));
    strict_1.default.throws(() => (0, line_stock_draft_js_1.draftLineStock)(bare, { ...choice, costing: 'withCost' }), /quantity only/u);
});
(0, node_test_1.default)('the Builder form drafts entered units on a receipt and on lines that take stock', async () => {
    const authored = (0, line_stock_fixture_js_1.base)();
    const location = 'northstar.app:entity.location';
    const reference = { target: 'northstar.app:entity.item', label: 'Product' };
    const take = (0, linked_document_draft_js_1.draftLinkedDocument)(authored, location, 'Shipment', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Shipped',
        reference,
        stock: true,
        enteredUnits: true,
    });
    strict_1.default.ok(take, 'entered units on taking lines were not drafted');
    const recorded = (0, index_js_1.preparePatchForRecording)((0, entered_units_fixture_js_1.patch)(take));
    strict_1.default.ok(recorded.kind === 'changeSet');
    const member = recorded.patches.at(-1);
    strict_1.default.equal(member.kind, 'declareLineStock');
    strict_1.default.deepEqual(member.enteredUnits, {
        quantity: 'northstar.app:field.custom_shipment_lines_entered_quantity',
        unit: 'northstar.app:field.custom_shipment_lines_entered_unit',
    });
    strict_1.default.equal(member.unit, 'northstar.app:field.custom_shipment_lines_unit');
    strict_1.default.ok((0, linked_document_draft_js_1.matchesLinkedDocument)(authored, recorded), 'did not replay');
    const compiled = await (0, index_js_1.compileInSandbox)({
        acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
        base: authored,
        chain: [recorded],
        tip: (0, line_stock_fixture_js_1.serializeRelease)((0, line_stock_fixture_js_1.tip)()),
    });
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 2000));
});
(0, node_test_1.default)('the Builder form drafts the same priced receipt in any unit and it replays', async () => {
    const { setup, source, receipt } = (0, entered_units_fixture_js_1.pricedReceiptFixture)(undefined, {
        enteredUnits: true,
    });
    strict_1.default.ok(receipt.kind === 'changeSet');
    const step = receipt.patches.find((p) => p.kind === 'declareLifecycle' && p.receiveStock);
    strict_1.default.deepEqual(step.receiveStock.enteredUnits, {
        quantity: entered_units_fixture_js_1.ENTERED.quantity,
        unit: entered_units_fixture_js_1.ENTERED.unit,
        unitCost: entered_units_fixture_js_1.ENTERED.unitCost,
    });
    strict_1.default.ok((0, linked_document_draft_js_1.matchesLinkedDocument)(setup, receipt), 'did not replay');
    const applied = (0, index_js_1.applyCustomizationPatches)(setup, [receipt], undefined, true);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const compiled = await (0, index_js_1.compileInSandbox)({
        acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
        base: (0, line_stock_fixture_js_1.base)(),
        chain: [source, receipt],
        tip: (0, line_stock_fixture_js_1.serializeRelease)((0, line_stock_fixture_js_1.tip)()),
    });
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 2000));
});
(0, node_test_1.default)('the drafter is told of both entered units and cancelling moves on declareLifecycle', () => {
    const { guidance } = index_js_1.DRAFTER_KINDS.declareLifecycle;
    strict_1.default.match(guidance, /enteredUnits lets each line be entered in any unit/u);
    strict_1.default.match(guidance, /receiveStock\.unit and unitCost must then be optional fields/u);
    strict_1.default.match(guidance, /cancels:true/u);
});
