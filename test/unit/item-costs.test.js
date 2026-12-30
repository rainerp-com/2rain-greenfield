"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * COST-HIDDEN-1: which fields tell what an item costs, what a query is
 * without them, and what a page leaves out. The definition is the released
 * application.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const valuation_js_1 = require("../../packages/domain/src/inventory/valuation.js");
const item_costs_js_1 = require("../../packages/runtime/src/item-costs.js");
const withheld_fields_js_1 = require("../../apps/web/src/withheld-fields.js");
const ns = 'northstar.app';
const ITEM = `${ns}:entity.item`;
const f = (name) => `${ns}:field.item_${name}`;
const costs = new Set((0, index_js_1.standardCostFieldIds)(ITEM));
const definition = (0, index_js_1.normalizeApplicationPackage)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')));
(0, node_test_1.default)('the released standard costs are the withheld ones, and the right is the one of “Inventory value”', () => {
    strict_1.default.deepEqual([...costs].sort(), definition.fields
        .filter((field) => /standard cost/iu.test(String(field.label)))
        .map((field) => String(field.fieldId))
        .sort());
    strict_1.default.equal(costs.size, 3);
    strict_1.default.deepEqual((0, index_js_1.standardCostFieldIds)(`${ns}:entity.custom_item`), []);
    // The right is found by what the query states: exactly the valuation's.
    strict_1.default.deepEqual(definition.queries.flatMap((query) => {
        const { readModel, queryType } = query;
        return queryType === 'get' &&
            readModel &&
            index_js_1.ITEM_COST_RESULT in readModel.resultFields
            ? [[String(query.queryId), readModel.binding]]
            : [];
    }), [[`${ns}:query.inventory_value_get`, valuation_js_1.VALUATION_ITEM_BINDING]]);
});
const query = (more) => ({
    filter: { kind: 'booleanPredicate', schemaVersion: 'v6', value: true },
    lifecycle: 'active',
    maximumResultCount: 10,
    permissionId: `${ns}:permission.item_read`,
    queryId: `${ns}:query.item_list`,
    queryType: 'list',
    selections: [f('sku'), f('standard_cost_cad')].map((fieldId, orderKey) => ({
        fieldId,
        orderKey,
        selectionId: `${ns}:selection.s${String(orderKey)}`,
    })),
    sourceEntityId: ITEM,
    tier: 'q0',
    ...more,
});
(0, node_test_1.default)('a query loses the costs it reads, and one that only a cost defines is not asked', () => {
    const shown = (0, item_costs_js_1.queryWithoutFields)(query({
        listSumFields: [f('standard_cost_cad'), f('price_cad')],
        resolveMatchKeys: [
            { fieldId: f('standard_cost_usd') },
            { fieldId: f('sku') },
        ],
    }), costs);
    strict_1.default.ok(shown && shown.queryType !== 'aggregate');
    strict_1.default.doesNotMatch(JSON.stringify(shown), /standard_cost/u);
    strict_1.default.deepEqual(shown.listSumFields, [f('price_cad')]);
    // Which records it holds would tell the figure.
    strict_1.default.equal((0, item_costs_js_1.queryWithoutFields)(query({ filter: { kind: 'x', fieldId: f('standard_cost_eur') } }), costs), null);
    // A total of it is the figure.
    strict_1.default.equal((0, item_costs_js_1.queryWithoutFields)(query({
        queryType: 'aggregate',
        aggregate: { fieldId: f('standard_cost_cad') },
    }), costs), null);
    // A query the change does not concern is the very same one.
    const other = query({ selections: [] });
    strict_1.default.equal((0, item_costs_js_1.queryWithoutFields)(other, costs), other);
});
(0, node_test_1.default)('a page loses the columns, orders, filters and saved lists that ask for a cost', () => {
    const column = (name) => ({
        columnId: `${ns}:list_column.${name}`,
        field: f(name),
        label: name,
    });
    const view = (name, more = {}) => ({
        viewId: name,
        label: name,
        filters: [],
        ...more,
    });
    const byCost = {
        columnId: column('standard_cost_cad').columnId,
        direction: 'ascending',
    };
    const surface = {
        surfaceId: 's',
        fieldIds: [f('sku'), f('standard_cost_cad')],
        list: {
            columns: [column('sku'), column('standard_cost_cad')],
            defaultSort: [byCost],
            filters: [{ filterId: 'c', field: f('standard_cost_cad') }],
            views: [
                view('all'),
                view('dear', {
                    filters: [{ field: f('standard_cost_cad'), value: '100' }],
                }),
                view('mixed', {
                    layout: {
                        columns: [column('sku').columnId, byCost.columnId],
                        sort: [byCost],
                    },
                }),
                view('only', { layout: { columns: [byCost.columnId], sort: [] } }),
            ],
        },
    };
    const shown = (0, withheld_fields_js_1.surfaceWithoutFields)(surface, costs);
    strict_1.default.deepEqual(shown.withheldFieldIds, [f('standard_cost_cad')]);
    const { withheldFieldIds: _named, ...rest } = shown;
    void _named;
    strict_1.default.doesNotMatch(JSON.stringify(rest), /standard_cost/u);
    // A list narrowed by the cost is gone, never shown without its filter.
    strict_1.default.deepEqual(shown.list.views.map(({ label }) => label), ['all', 'mixed']);
    const plain = { ...surface, fieldIds: [], list: undefined };
    strict_1.default.equal((0, withheld_fields_js_1.surfaceWithoutFields)(plain, costs), plain);
});
