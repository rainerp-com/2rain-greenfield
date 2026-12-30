"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const builder_js_1 = require("../../packages/domain/src/app/builder.js");
const definition_js_1 = require("../../packages/domain/src/catalog/definition.js");
/**
 * BOM-6a: an item's lead time and preferred supplier are stored on the item
 * and read through one planning read only. Every current screen, picker and
 * List reads the item through its get, list, search and resolve, so none of
 * them gains the two fields until the Planning block reads them.
 */
const ns = 'northstar.app';
const LEAD_TIME = `${ns}:field.item_lead_time_days`;
const SUPPLIER = `${ns}:field.item_preferred_supplier_id`;
const PLANNING_READ = `${ns}:query.item_planning_list`;
const app = (0, builder_js_1.composedApplicationDefinition)();
const targetOf = (value) => value.targetId;
const selected = (query) => (query.selections ?? []).map((selection) => targetOf(selection.field));
(0, node_test_1.default)('only the planning read selects the lead time and the preferred supplier; no other part of the app names them', () => {
    const readers = app.queries
        .filter((query) => selected(query).some((id) => id === LEAD_TIME || id === SUPPLIER))
        .map((query) => query.queryId);
    strict_1.default.deepEqual(readers, [PLANNING_READ], 'a query other than the planning read selects a planning field: a current screen, picker or List would show it');
    // Nothing else in the authored app (surfaces, Lists, workspaces, Tasks,
    // defaults) names either field: two field definitions and two selections.
    const text = JSON.stringify(app);
    for (const id of [LEAD_TIME, SUPPLIER])
        strict_1.default.equal(text.split(`"${id}"`).length - 1, 2, `${id} is named outside its definition and the planning read`);
});
(0, node_test_1.default)('the planning read lists items under the item read permission, with every planning field', () => {
    const read = app.queries.find((query) => query.queryId === PLANNING_READ);
    const get = app.queries.find((query) => query.queryId === `${ns}:query.item_get`);
    // A list, not a second get: Customize offers an item's one get as its
    // detail read and refuses two.
    strict_1.default.equal(read.queryType, 'list');
    // The item's detail reads stay exactly one: item_get (a read model such
    // as inventory_value_get is never offered).
    strict_1.default.deepEqual(app.queries
        .filter((query) => query.queryType === 'get' &&
        !query.readModel &&
        targetOf(query.sourceEntity) === `${ns}:entity.item`)
        .map((query) => query.queryId), [`${ns}:query.item_get`]);
    strict_1.default.equal(read.tier, 'q0');
    strict_1.default.equal(read.maximumResultCount, 100);
    strict_1.default.equal(targetOf(read.sourceEntity), `${ns}:entity.item`);
    strict_1.default.equal(targetOf(read.permission), targetOf(get.permission), 'the planning read is guarded by another permission than the item read');
    strict_1.default.deepEqual(selected(read).map((id) => id.replace(`${ns}:field.`, '')), [
        'item_sku',
        'item_name',
        'item_base_unit',
        'item_inventory_policy',
        'item_reorder_point',
        'item_reorder_up_to',
        'item_reorder_rule',
        'item_lead_time_days',
        'item_preferred_supplier_id',
    ]);
});
(0, node_test_1.default)('lead time is whole days and supplier a record id, both optional and unset when unset, never zero', () => {
    const field = (id) => app.fields.find((f) => f.fieldId === id);
    const lead = field(LEAD_TIME);
    strict_1.default.equal(lead.label, 'Lead time (days)');
    strict_1.default.equal(lead.fieldType.kind, 'integerFieldType');
    strict_1.default.equal(lead.presence, 'optional');
    strict_1.default.equal(lead.defaultSemantics, 'nullable');
    strict_1.default.equal(Object.hasOwn(lead, 'defaultValue'), false);
    const supplier = field(SUPPLIER);
    strict_1.default.equal(supplier.label, 'Preferred supplier');
    strict_1.default.equal(supplier.fieldType.kind, 'textFieldType');
    strict_1.default.equal(supplier.fieldType.maximumLength, 80);
    strict_1.default.equal(supplier.presence, 'optional');
    strict_1.default.equal(supplier.defaultSemantics, 'nullable');
    strict_1.default.equal(Object.hasOwn(supplier, 'defaultValue'), false);
    strict_1.default.equal(targetOf(lead.entity), `${ns}:entity.item`);
    strict_1.default.equal(targetOf(supplier.entity), `${ns}:entity.item`);
});
(0, node_test_1.default)('the standalone Catalog mounts neither field, and planning without the reorder levels is refused', () => {
    const plain = JSON.stringify((0, definition_js_1.catalogModuleDefinition)());
    strict_1.default.ok(!plain.includes('item_planning_list'), 'the standalone Catalog mounts item_planning_list');
    strict_1.default.ok(!plain.includes('item_lead_time_days'));
    strict_1.default.ok(!plain.includes('item_preferred_supplier_id'));
    strict_1.default.throws(() => (0, definition_js_1.catalogModuleDefinition)(undefined, { planning: true }), /catalog planning fields need the replenishment and extras options/u);
});
(0, node_test_1.default)('the preferred supplier is a declared Party reference, as Preferred location is a Location one', async () => {
    const { referenceTargets } = await import('../../packages/domain/src/app/record-references.js');
    strict_1.default.equal(referenceTargets.get(SUPPLIER), `${ns}:entity.party`);
    strict_1.default.equal(referenceTargets.get(`${ns}:field.item_preferred_location_id`), `${ns}:entity.location`);
});
