"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.serviceField = void 0;
exports.pricedVisitPatch = pricedVisitPatch;
exports.servicePricingFixture = servicePricingFixture;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const price_source_js_1 = require("../../packages/domain/src/catalog/price-source.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
function pricedVisitPatch(label = 'Site visit') {
    return index_js_1.CustomizationPatchSchema.parse((0, customize_screen_js_1.patchFromForm)({
        action: 'draft',
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        field_1_label: 'Name',
        lines_label: 'Jobs',
        priced_quantity: 'Hours',
        line_1_label: 'Notes',
    }));
}
const local = 'custom_service_visit';
const id = (kind, suffix = '') => `${line_totals_fixture_js_1.NS}:${kind}.${local}${suffix}`;
const header = (name) => id('field', '_' + name);
const serviceField = (name) => id('field', '_lines_' + name);
exports.serviceField = serviceField;
function servicePrices() {
    return (0, price_source_js_1.bindCatalogPricing)(line_totals_fixture_js_1.NS, {
        header: {
            party: header('client'),
            currency: header('denomination'),
            date: header('visit_day'),
            frozenDate: header('rate_day'),
        },
        line: {
            entityId: id('entity', '_lines'),
            parentRelationId: id('relation', '_lines_parent'),
            item: (0, exports.serviceField)('service'),
            quantity: (0, exports.serviceField)('hours'),
            unitPrice: (0, exports.serviceField)('rate'),
            listPrice: (0, exports.serviceField)('quoted'),
            priceBasis: (0, exports.serviceField)('origin'),
            priceSourceRowId: (0, exports.serviceField)('entry'),
            priceSourceRevision: (0, exports.serviceField)('version'),
            priceOverrideActor: (0, exports.serviceField)('approved_by'),
            priceListId: (0, exports.serviceField)('schedule'),
        },
        overridePermissionId: id('permission', '_override'),
    });
}
// Execution fixture only. The scalar client/service IDs are internal catalog
// references, not tenant link fields. There is no Customize price binding.
function servicePricingFixture() {
    const patches = [
        {
            kind: 'addRecordType',
            label: 'Service visit',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Client', type: 'text', required: true },
                { label: 'Denomination', type: 'currency', required: true },
                { label: 'Visit day', type: 'date', required: true },
                { label: 'Rate day', type: 'date' },
            ],
        },
        {
            kind: 'addLineTable',
            entity: id('entity'),
            label: 'Jobs',
            fields: [
                { label: 'Service', type: 'text', required: true },
                { label: 'Hours', type: 'decimal', scale: 2, required: true },
                { label: 'Rate', type: 'decimal', scale: 2 },
                { label: 'Quoted', type: 'decimal', scale: 2 },
                { label: 'Origin', type: 'text' },
                { label: 'Entry', type: 'text' },
                { label: 'Version', type: 'number' },
                { label: 'Approved by', type: 'text' },
                { label: 'Schedule', type: 'text' },
            ],
        },
    ];
    const result = (0, index_js_1.applyCustomizationPatches)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), patches.map((p) => index_js_1.CustomizationPatchSchema.parse(p)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result.status === 'refused' && result));
    const authored = result.authored;
    // The two price slots need the full catalog precision. Supply platform
    // fields here, beyond the scale available to custom decimal fields.
    const amounts = new Set([(0, exports.serviceField)('rate'), (0, exports.serviceField)('quoted')]);
    for (const field of authored.fields)
        if (amounts.has(field.fieldId))
            Object.assign(field.fieldType, { precision: 38, scale: 18 });
    authored.logicalFields = authored.logicalFields.filter((field) => !amounts.has(field.fieldId));
    const { resolvedValue, overridePermission, priceDefault, listPrice, pickedList, } = servicePrices();
    // Compose a draft editor as trusted package code. Select scalar IDs via
    // lookups, keep evidence off the form, and display the two derived values.
    const editor = authored.surfaces.find((s) => s.surfaceId === id('surface', '_form')).documentEditor;
    const lookup = (source) => ({
        queryId: line_totals_fixture_js_1.NS + ':query.' + source + '_list',
        getQueryId: line_totals_fixture_js_1.NS + ':query.' + source + '_get',
        labelFieldIds: [line_totals_fixture_js_1.NS + ':field.' + source + '_name'],
    });
    editor.headerFields = [
        { fieldId: header('name'), label: 'Name' },
        { fieldId: header('client'), label: 'Client', reference: lookup('party') },
        { fieldId: header('denomination'), label: 'Denomination' },
        { fieldId: header('visit_day'), label: 'Visit day' },
    ];
    editor.lineFields = [
        {
            fieldId: (0, exports.serviceField)('service'),
            label: 'Service',
            reference: lookup('item'),
        },
        { fieldId: (0, exports.serviceField)('hours'), label: 'Hours' },
        { fieldId: (0, exports.serviceField)('rate'), label: 'Rate', defaultFrom: priceDefault },
        {
            fieldId: (0, exports.serviceField)('quoted'),
            label: 'Quoted',
            presentation: listPrice,
        },
        {
            fieldId: (0, exports.serviceField)('schedule'),
            label: 'Schedule',
            presentation: pickedList,
        },
    ];
    const rule = resolvedValue({
        entityId: line_totals_fixture_js_1.NS + ':entity.legal_entity',
        restrictFallbackFieldId: line_totals_fixture_js_1.NS + ':field.legal_entity_lists_only',
    });
    authored.resolvedValues.push(rule);
    authored.permissions.push(overridePermission);
    const permissionBindings = (0, index_js_1.customPermissionBindings)(authored);
    return { authored, permissionBindings, rule };
}
