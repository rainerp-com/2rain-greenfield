"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const list_declaration_js_1 = require("../../apps/web/src/list-declaration.js");
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const render = (createLink, query = '') => {
    const base = new URLSearchParams({ surface: 'orders', company: 'chosen' });
    const list = {
        columns: [],
        defaultSort: [],
        filters: [
            {
                filterId: 'state',
                field: 'state',
                label: 'State',
                orderKey: 1,
                options: [{ value: 'new', label: 'New' }],
            },
        ],
        views: [
            {
                viewId: 'late',
                label: 'Late',
                orderKey: 1,
                filters: [],
                before: { field: 'date', anchor: 'startOfTodayUtc' },
            },
            { viewId: 'all-orders', label: 'All', orderKey: 2, filters: [] },
        ],
    };
    return (0, component_registry_js_1.renderDeclaredList)({
        base,
        coverage: {
            schemaVersion: 'v1',
            totalCount: 0,
            returnedCount: 0,
            effectivePageSize: 25,
            pageOffset: 0,
        },
        createLink,
        detailHref: () => null,
        exportLimit: null,
        list,
        now: new Date('2026-11-22T12:00:00Z'),
        present: () => '',
        progressWithheld: null,
        supplyWithheld: null,
        recordLabel: 'Work order',
        records: [],
        rowActionHref: () => null,
        selectionCell: null,
        state: (0, list_declaration_js_1.readDeclaredListState)(list, new URL('https://example.test/?' + query)),
    });
};
(0, node_test_1.default)('UX-EMPTY-WORDING: an empty list carries its own New link only when creation is offered', () => {
    const offered = render({ href: '/?surface=form', label: 'Work order' }, 'view=all-orders');
    strict_1.default.match(offered, /<a class="primary-action" data-empty-create href="\/\?surface=form">New work order<\/a>/u);
    strict_1.default.doesNotMatch(offered, /Records appear here as soon as/u);
    // Not offered to this person: the text alone, no way forward invented.
    const withheld = render(null, 'view=all-orders');
    strict_1.default.match(withheld, /data-list-empty="view"/u);
    strict_1.default.doesNotMatch(withheld, /data-empty-create/u);
});
(0, node_test_1.default)('a saved view, filter or search links back to all orders in the same company', () => {
    for (const query of [
        '',
        'view=late',
        'view=all-orders&q=zzz',
        'view=all-orders&state=new',
    ]) {
        const narrowed = render({ href: '/?surface=form', label: 'Work order' }, query);
        strict_1.default.match(narrowed, /data-list-empty="narrowed"/u);
        strict_1.default.match(narrowed, /No records match this view\./u);
        strict_1.default.match(narrowed, /href="\/\?surface=orders&amp;company=chosen&amp;view=all-orders">Show all records<\/a>/u);
        strict_1.default.doesNotMatch(narrowed, /data-empty-create|first one|has been saved/u);
    }
});
(0, node_test_1.default)('only declared money fields format a currency suffix in generated field labels', () => {
    const entityId = 'example:entity.item';
    const cost = 'example:field.item_cost_per_cup';
    const price = 'example:field.item_price_cad';
    const perCup = 'example:field.item_charge_per_cup';
    const fee = 'example:field.item_fee_all';
    const html = (0, component_registry_js_1.renderSurfaceDataComponent)({
        data: {
            status: 'READY',
            records: [
                {
                    entityId,
                    recordId: 'example',
                    revision: 1,
                    archived: false,
                    values: { [cost]: '2', [price]: '12', [perCup]: '1', [fee]: '3' },
                },
            ],
        },
        surface: {
            archetype: 'list',
            dataSourceQueryId: 'example:query.items',
            fieldIds: [cost, price, perCup, fee],
            fields: [
                { fieldId: cost, kind: 'exactDecimalFieldType', required: false },
                { fieldId: price, kind: 'moneyFieldType', required: false },
                // Money fields whose last word is an Intl code the platform cannot
                // store (CUP, ALL) keep it as an ordinary word.
                { fieldId: perCup, kind: 'moneyFieldType', required: false },
                { fieldId: fee, kind: 'moneyFieldType', required: false },
            ],
            label: 'Items',
            lifecycle: 'active',
            slots: [],
            statusRoles: [],
            surfaceId: 'example:surface.items',
            surfaceRole: 'list',
        },
        feedback: null,
        operations: [],
    });
    strict_1.default.match(html, /<th scope="col">Cost per cup<\/th>/u);
    strict_1.default.match(html, /<th scope="col">Price \(CAD\)<\/th>/u);
    strict_1.default.match(html, /<th scope="col">Charge per cup<\/th>/u);
    strict_1.default.match(html, /<th scope="col">Fee all<\/th>/u);
});
