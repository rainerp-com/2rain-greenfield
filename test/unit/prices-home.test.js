"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PRICES-HOME-1 without a database: the price finder and the customer's page
 * are declared by the catalog and the customer, so the application, which
 * has no orders of its own, has both.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const design_in_use_js_1 = require("../helpers/design-in-use.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const NS = 'northstar.app:';
const without = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
/** A wholesaler's order sheet and a workshop's parts sheet. */
const sheet = (label, lines, quantityLabel) => index_js_2.CustomizationPatchSchema.parse({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
    pricedLines: { label: lines, quantityLabel },
});
const SHEETS = [
    sheet('Trade orders', 'Goods', 'Cases'),
    sheet('Parts sheets', 'Parts', 'Count'),
];
const applied = (app) => {
    const result = (0, index_js_2.applyCustomizationPatches)(app, SHEETS, undefined, true);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    return result.authored;
};
const query = (app, name) => app.queries.find((q) => q.queryId === `${NS}query.${name}`);
(0, node_test_1.default)('PRICES-HOME-1: a priced line needs no order of the application’s own', () => {
    const app = applied(without);
    strict_1.default.equal(app.resolvedValues.length, 2);
    // The customer of either is picked by the role of a customer: a party that
    // is only a supplier is refused, and no customer's price is found for it.
    // Read from the source of the application, where a fault would be made.
    const made = applied((0, design_in_use_js_1.shippedApplication)());
    for (const local of ['trade_orders', 'parts_sheets']) {
        const form = made.surfaces.find((one) => one.surfaceId === `${NS}surface.custom_${local}_form`).documentEditor;
        const customer = form.headerFields.find(({ fieldId }) => fieldId === `${NS}field.custom_${local}_customer`);
        strict_1.default.deepEqual(customer?.reference?.eligibility, {
            queryId: `${NS}query.party_role_list`,
            relationId: `${NS}relation.party_role_party`,
            filters: [
                {
                    fieldId: `${NS}field.party_role_kind`,
                    value: `${NS}option.customer`,
                },
                {
                    fieldId: `${NS}field.party_role_status`,
                    value: `${NS}option.active`,
                },
            ],
        }, `the customer of ${local} is not picked by the role of a customer`);
    }
    const compiled = (0, line_totals_fixture_js_1.compileRental)(app, (0, index_js_2.customPermissionBindings)(app));
    strict_1.default.equal(compiled.status, 'compiled', compiled.status === 'compiled' ? '' : JSON.stringify(compiled.diagnostics));
});
(0, node_test_1.default)('PRICES-HOME-1: a catalog that lacks a part of the finder prices no line', () => {
    for (const [name, key, id] of [
        ['fields', 'fieldId', 'field.price_list_entry_valid_from'],
        ['queries', 'queryId', 'query.price_list_assignment_list'],
        ['relations', 'relationId', 'relation.price_list_entry_price_list'],
        ['fields', 'fieldId', 'field.legal_entity_lists_only'],
    ]) {
        const app = {
            ...without,
            [name]: without[name].filter((row) => row[key] !== NS + id),
        };
        const result = (0, index_js_2.applyCustomizationPatches)(app, SHEETS, undefined, true);
        strict_1.default.equal(result.status, 'unsupported', id);
        strict_1.default.match(JSON.stringify(result), /one supplied catalog with dated prices/u);
    }
    const { catalogPricing, ...unsaid } = without;
    strict_1.default.ok(catalogPricing);
    strict_1.default.equal((0, index_js_2.applyCustomizationPatches)(unsaid, SHEETS, undefined, true).status, 'unsupported', 'prices were guessed from the lists that are there');
    // A declaration that names what is not there never becomes a release.
    const wrong = JSON.parse(JSON.stringify(without).replace('"fromFieldId":"northstar.app:field.price_list_entry_valid_from"', '"fromFieldId":"northstar.app:field.price_list_entry_not_there"'));
    const compiled = (0, line_totals_fixture_js_1.compileRental)(wrong, (0, index_js_2.customPermissionBindings)(wrong));
    strict_1.default.equal(compiled.status, 'failed');
    strict_1.default.match(JSON.stringify(compiled), /catalogPricing/u);
});
(0, node_test_1.default)('PRICES-HOME-1: a stored release says how its catalog prices, to the next change', () => {
    const read = (0, index_js_1.canonicalAuthoredProjection)((0, index_js_1.normalizeApplicationPackage)(applied(without)));
    strict_1.default.deepEqual(read.catalogPricing, without.catalogPricing);
    const next = (0, index_js_2.applyCustomizationPatches)(read, [sheet('Repair sheets', 'Parts', 'Count')], undefined, true);
    strict_1.default.equal(next.status, 'applied', JSON.stringify(next));
});
(0, node_test_1.default)('PRICES-HOME-1: an owner’s own priced type is never the source of another', () => {
    // Its own declaration stands there; the second still takes the catalog's.
    const [first, second] = SHEETS;
    const one = (0, index_js_2.applyCustomizationPatches)(without, [first], undefined, true);
    strict_1.default.equal(one.status, 'applied');
    const app = structuredClone(one.authored);
    app.resolvedValues[0].selectionPolicy.maximumReductionPercent = 20;
    const two = (0, index_js_2.applyCustomizationPatches)(app, [second], undefined, true);
    strict_1.default.equal(two.status, 'applied', JSON.stringify(two));
    const rules = two.authored
        .resolvedValues;
    strict_1.default.deepEqual(rules.map((r) => r.selectionPolicy.maximumReductionPercent), [20, 0]);
});
(0, node_test_1.default)('PRICES-HOME-1: the customer’s page is there without the sales module and names nothing of it', () => {
    const read = (app) => Object.keys(query(app, 'party_credit_get')?.readModel?.queries ?? {});
    strict_1.default.deepEqual(read(without), ['companies']);
    const page = (app) => app.surfaces.find((s) => s.surfaceId === `${NS}surface.party_detail`);
    strict_1.default.equal(page(without).dataSource.targetId, `${NS}query.party_credit_get`);
});
