"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const use_orders_design_js_1 = require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/domain/src/catalog/index.js");
const definition_js_1 = require("../../packages/domain/src/inventory/definition.js");
const index_js_3 = require("../../packages/runtime/src/list-behavior/index.js");
const figures_js_1 = require("../../packages/runtime/src/list-behavior/figures.js");
const ns = 'northstar.app';
const id = (kind, local) => `${ns}:${kind}.${local}`;
function application() {
    return structuredClone((0, use_orders_design_js_1.ordersDesign)());
}
function surfaceOf(app, local) {
    return app.surfaces.find((value) => value.surfaceId === id('surface', local));
}
function listOf(app, local) {
    return surfaceOf(app, local).list;
}
function refused(mutate) {
    const app = application();
    mutate(app);
    try {
        (0, index_js_1.normalizeApplicationPackage)(app);
    }
    catch (error) {
        strict_1.default.ok(error instanceof index_js_1.CanonicalModelError, String(error));
        return error.diagnostics.map((diagnostic) => diagnostic.rule).join(' ');
    }
    strict_1.default.fail('the declaration was accepted');
}
(0, node_test_1.default)('CATALOG-EXTRAS: the product mounts aliases, an inventory policy and a reorder rule; the standalone Catalog does not', () => {
    const app = application();
    strict_1.default.doesNotThrow(() => (0, index_js_1.normalizeApplicationPackage)(app));
    const field = (local) => app.fields.find((value) => value.fieldId === id('field', local));
    // Unset reads as stocked and manual: both are optional, stored as their
    // declared default, so every existing create path is unchanged.
    for (const [local, defaultOption] of [
        ['item_inventory_policy', 'item_inventory_policy_stocked'],
        ['item_reorder_rule', 'item_reorder_rule_manual'],
    ]) {
        strict_1.default.equal(field(local)?.presence, 'optional', local);
        strict_1.default.equal(field(local)?.defaultSemantics, 'declaredDefault', local);
        strict_1.default.equal(field(local)?.defaultValue?.value, id('option', defaultOption));
    }
    strict_1.default.deepEqual(field('item_inventory_policy')?.fieldType.options?.map((value) => value.optionId), [
        id('option', 'item_inventory_policy_stocked'),
        id('option', 'item_inventory_policy_non_stocked'),
    ]);
    // An alias is unique across the business, as a SKU is.
    strict_1.default.equal(field('item_alias_value')?.businessKey, 'tenantEnvironmentCaseInsensitiveUnique');
    strict_1.default.equal(field('item_alias_value')?.presence, 'required');
    // It belongs to its item, which is archived only once it names none.
    const relation = app.relations.find((value) => value.relationId === id('relation', 'item_alias_item'));
    strict_1.default.equal(relation.ownership, 'parentScopedChild');
    strict_1.default.equal(relation.archiveBehavior, 'restrict');
    strict_1.default.equal(relation.required, true);
    strict_1.default.equal(relation.sourceEntity.targetId, id('entity', 'item_alias'));
    // The company's percentage is the legal entity's own optional field, read
    // by every legal entity query.
    strict_1.default.equal(field('legal_entity_reorder_point_percent')?.presence, 'optional');
    for (const queryType of ['get', 'list', 'search', 'resolve'])
        strict_1.default.ok(app.queries.find((value) => value.queryId === id('query', `legal_entity_${queryType}`)).selections.some((selection) => selection.field.targetId ===
            id('field', 'legal_entity_reorder_point_percent')), queryType);
    // The standalone harnesses keep the modules they have always compiled.
    strict_1.default.deepEqual((0, index_js_2.catalogModuleDefinition)(ns, { catalogExtras: false }), (0, index_js_2.catalogModuleDefinition)(ns));
    strict_1.default.equal(JSON.stringify((0, index_js_2.catalogModuleDefinition)(ns, { sellingPrices: true })).match(/item_alias|inventory_policy|reorder_rule/u), null);
    strict_1.default.equal(JSON.stringify((0, definition_js_1.inventoryModuleDefinition)(ns, { documentEntry: true })).includes('reorder_point_percent'), false);
    // The aliases are an item's: contextual, owned by the Items List.
    const aliases = surfaceOf(app, 'item_alias_list');
    strict_1.default.equal(aliases.workspace.membership, 'contextual');
    strict_1.default.equal(aliases.workspace.ownerSurfaceId, id('surface', 'item_list'));
});
(0, node_test_1.default)('CATALOG-EXTRAS: an item is found by an alias in the Items List and in every product picker', () => {
    const app = application();
    const child = {
        relation: id('relation', 'item_alias_item'),
        field: id('field', 'item_alias_value'),
    };
    const items = listOf(app, 'item_list');
    strict_1.default.deepEqual(items.searchChildren?.map((value) => ({
        query: value.query.targetId,
        relation: value.relation,
        field: value.field,
    })), [{ query: id('query', 'item_alias_list'), ...child }]);
    // Its tabs keep each inventory policy.
    strict_1.default.deepEqual(items.views.map((view) => [
        view.label,
        view.filters.map((value) => value.value),
    ]), [
        ['All', []],
        ['Stocked', [id('option', 'item_inventory_policy_stocked')]],
        ['Non-stocked', [id('option', 'item_inventory_policy_non_stocked')]],
    ]);
    const picker = (surface, fieldId) => surfaceOf(app, surface).documentEditor.lineFields.find((value) => value.fieldId === id('field', fieldId)).reference.searchChildren;
    for (const [surface, fieldId] of [
        ['sales_order_detail', 'sales_order_line_item_id'],
        ['purchase_order_detail', 'purchase_order_line_item_id'],
        ['inventory_transaction_detail', 'inventory_transaction_line_item_id'],
    ])
        strict_1.default.deepEqual(picker(surface, fieldId), [
            {
                queryId: id('query', 'item_alias_list'),
                relationId: child.relation,
                fieldId: child.field,
            },
        ], surface);
});
(0, node_test_1.default)('CATALOG-EXTRAS: the stock Lists derive the reorder point from the item rule and never judge a non-stocked item', () => {
    const app = application();
    for (const local of ['item_stock_list', 'item_buying_list']) {
        const figures = listOf(app, local).figures;
        const reorderPoint = id('list_figure', `${local}_reorder_point`);
        strict_1.default.deepEqual(figures.choices, [
            {
                figureId: reorderPoint,
                by: id('field', 'item_reorder_rule'),
                cases: [
                    {
                        values: [id('option', 'item_reorder_rule_company')],
                        value: {
                            percent: {
                                of: { field: id('field', 'item_reorder_up_to') },
                                company: {
                                    query: {
                                        kind: 'queryReference',
                                        schemaVersion: 'v6',
                                        targetId: id('query', 'legal_entity_list'),
                                    },
                                    field: id('field', 'legal_entity_reorder_point_percent'),
                                },
                            },
                        },
                    },
                ],
                otherwise: { field: id('field', 'item_reorder_point') },
            },
        ]);
        const [band] = figures.bands;
        // The non-stocked case comes first, so no kept range holds such an item.
        strict_1.default.deepEqual(band.cases[0], {
            value: id('list_band', `${local}_not_stocked`),
            label: 'Not stocked',
            when: {
                field: id('field', 'item_inventory_policy'),
                values: [id('option', 'item_inventory_policy_non_stocked')],
            },
        });
        strict_1.default.deepEqual(band.cases.at(-1).atMost, { figure: reorderPoint });
        // The column shows the point the band judges.
        strict_1.default.equal(listOf(app, local).columns.find((column) => String(column.columnId).endsWith('_reorder_point')).field, reorderPoint);
    }
});
(0, node_test_1.default)('CATALOG-EXTRAS: the item page adds and removes aliases and merges a duplicate into another item', () => {
    const app = application();
    const composition = surfaceOf(app, 'item_detail').composition;
    const action = (local) => composition.actions.find((value) => value.actionId === id('action', local));
    strict_1.default.deepEqual(action('item_add_alias').steps.map((value) => value.operation.targetId), [id('operation', 'item_alias_create')]);
    // A merged SKU is not removed from here.
    strict_1.default.deepEqual(action('item_remove_alias').conditions, [
        {
            value: { source: 'selected', field: id('field', 'item_alias_kind') },
            operator: 'notEquals',
            compare: id('option', 'item_alias_kind_merged_sku'),
        },
    ]);
    const merge = action('item_merge');
    // The item is never offered as its own survivor.
    strict_1.default.equal(merge.inputs[0].excludeRecord, true);
    // Its SKU becomes the survivor's alias first, then it is archived; nothing
    // it posted is touched.
    strict_1.default.deepEqual(merge.steps.map((value) => value.operation.targetId), [id('operation', 'item_alias_create'), id('operation', 'item_archive')]);
    strict_1.default.deepEqual(Object.fromEntries(merge.steps[0].bindings.map((value) => [
        value.path.join('.'),
        value.value,
    ])), {
        recordId: { source: 'generated', value: 'uuid' },
        [`values.${id('field', 'item_alias_value')}`]: {
            source: 'record',
            field: id('field', 'item_sku'),
        },
        [`values.${id('field', 'item_alias_kind')}`]: {
            source: 'literal',
            value: id('option', 'item_alias_kind_merged_sku'),
        },
        [`relations.${id('relation', 'item_alias_item')}`]: {
            source: 'input',
            inputId: id('input', 'item_survivor'),
        },
    });
});
(0, node_test_1.default)('CATALOG-EXTRAS: each misuse of the new grammar is refused by name', () => {
    const choice = (app) => listOf(app, 'item_stock_list').figures.choices[0];
    const statusBand = (app) => listOf(app, 'item_stock_list').figures.bands[0];
    const searched = (app) => listOf(app, 'item_list').searchChildren[0];
    const queryRef = (local) => ({
        kind: 'queryReference',
        schemaVersion: 'v6',
        targetId: id('query', local),
    });
    const percent = (app) => choice(app).cases[0].value.percent;
    const cases = [
        [
            'a choice names options of an enumeration the List selects',
            (app) => {
                choice(app).by = id('field', 'item_reorder_up_to');
            },
        ],
        [
            'a choice names options of an enumeration the List selects',
            (app) => {
                choice(app).cases[0].values = [
                    id('option', 'item_inventory_policy_stocked'),
                ];
            },
        ],
        [
            'choice values must be unique',
            (app) => {
                choice(app).cases.push({
                    values: [id('option', 'item_reorder_rule_company')],
                });
            },
        ],
        [
            'a choice takes figures declared before it or exact decimals the List selects',
            (app) => {
                choice(app).otherwise = { field: id('field', 'item_name') };
            },
        ],
        [
            'a choice takes figures declared before it or exact decimals the List selects',
            (app) => {
                // Projected is a total, computed after the choices.
                choice(app).otherwise = {
                    figure: id('list_figure', 'item_stock_list_projected'),
                };
            },
        ],
        [
            "a company's percentage is an exact decimal of an active unscoped q0 list query",
            (app) => {
                percent(app).company.query = queryRef('posted_stock_balance_list');
            },
        ],
        [
            "a company's percentage is an exact decimal of an active unscoped q0 list query",
            (app) => {
                percent(app).company.field = id('field', 'legal_entity_name');
            },
        ],
        [
            'a band case names options of an enumeration the List selects',
            (app) => {
                statusBand(app).cases[0].when.field = id('field', 'item_reorder_point');
            },
        ],
        [
            'a band case names options of an enumeration the List selects',
            (app) => {
                statusBand(app).cases[0].when.values = [
                    id('option', 'item_reorder_rule_company'),
                ];
            },
        ],
        [
            'a band case compares with one fixed decimal or exact decimal the List selects',
            (app) => {
                // A case holds one test, never an enumeration and a comparison.
                statusBand(app).cases[0].atMost = { value: '0' };
            },
        ],
        [
            'a band case compares with a figure declared before it',
            (app) => {
                const buying = listOf(app, 'item_buying_list').figures;
                buying.bands[0].cases[1].atMost = {
                    figure: buying.latest[0].figureId,
                };
            },
        ],
        [
            'a search through children reads an active unscoped q0 list query of the child entity',
            (app) => {
                searched(app).query = queryRef('posted_stock_balance_list');
            },
        ],
        [
            'a search through children follows their parentScopedChild relation to the searched entity',
            (app) => {
                searched(app).relation = id('relation', 'party_address_party');
            },
        ],
        [
            'a search through children matches a text field their list query selects',
            (app) => {
                searched(app).field = id('field', 'item_alias_kind');
            },
        ],
        [
            'search children relations must be unique',
            (app) => {
                const list = listOf(app, 'item_list');
                list.searchChildren = [
                    searched(app),
                    structuredClone(list.searchChildren[0]),
                ];
            },
        ],
        [
            'a search through children follows their parentScopedChild relation to the searched entity',
            (app) => {
                surfaceOf(app, 'sales_order_detail').documentEditor.lineFields.find((value) => value.fieldId === id('field', 'sales_order_line_item_id')).reference.searchChildren[0].relationId = id('relation', 'party_role_party');
            },
        ],
        [
            "only a reference input over the record's own entity leaves the record out",
            (app) => {
                // The add-alias Task's kind is text, not a reference.
                const composition = surfaceOf(app, 'item_detail').composition;
                composition.actions.find((value) => value.actionId === id('action', 'item_add_alias')).inputs[1].excludeRecord = true;
            },
        ],
        [
            "only a reference input over the record's own entity leaves the record out",
            (app) => {
                // A survivor chosen from the locations is not this item's peer.
                const composition = surfaceOf(app, 'item_detail').composition;
                const input = composition.actions.find((value) => value.actionId === id('action', 'item_merge')).inputs[0];
                input.query = queryRef('location_list');
                input.labelField = {
                    kind: 'fieldReference',
                    schemaVersion: 'v6',
                    targetId: id('field', 'location_code'),
                };
            },
        ],
    ];
    for (const [reason, mutate] of cases) {
        const rule = refused(mutate);
        strict_1.default.match(rule, new RegExp(reason.replace(/[()']/gu, '.')), `${reason} -> ${rule}`);
    }
    // Closed keys: a choice member the runtime does not know is refused.
    strict_1.default.match(refused((app) => {
        choice(app).weights = [];
    }), /closed supported schema/u);
});
(0, node_test_1.default)('CATALOG-EXTRAS: the shared List contract parses, binds and requires the echo of searched children and choices', () => {
    const queryId = id('query', 'item_list');
    const child = {
        fieldId: id('field', 'item_alias_value'),
        queryId: id('query', 'item_alias_list'),
        relationId: id('relation', 'item_alias_item'),
    };
    const request = (list) => ({
        list: {
            cursor: null,
            matchMode: 'substring',
            pageSize: 50,
            relationLabels: [],
            schemaVersion: 'northstar.shared-list-query/v1',
            search: 'BC-0042',
            sort: [],
            ...list,
        },
    });
    const parse = (list) => (0, index_js_3.parseSharedListArguments)(request(list), {
        declaredParameterIds: [],
        maximumResultCount: 100,
        queryId,
    });
    const malformed = (list) => strict_1.default.throws(() => parse(list), (error) => error instanceof index_js_3.SharedListContractError &&
        error.code === 'LIST_INPUT_MALFORMED');
    strict_1.default.deepEqual(parse({ searchChildren: [child] }).searchChildren, [child]);
    malformed({ searchChildren: [] });
    malformed({ searchChildren: [child, child] });
    malformed({ searchChildren: [{ ...child, extra: true }] });
    // A cursor minted without the children never pages a search with them.
    const plain = parse({});
    strict_1.default.equal(plain.searchChildren, undefined);
    // An executor that searched without them is refused.
    const coverage = {
        projectedSearchValueCount: 3,
    };
    strict_1.default.throws(() => (0, index_js_3.requireSharedListEcho)(parse({ searchChildren: [child] }), coverage), (error) => error instanceof index_js_3.SharedListContractError &&
        error.code === 'LIST_RESULT_MALFORMED');
    strict_1.default.doesNotThrow(() => (0, index_js_3.requireSharedListEcho)(parse({ searchChildren: [child] }), {
        ...coverage,
        searchChildren: [child],
    }));
    // Choices: computed after the sums and before the totals.
    const sums = [
        {
            figureId: id('list_figure', 'on_hand'),
            rows: {
                matchFieldId: id('field', 'posted_stock_balance_item_id'),
                queryId: id('query', 'posted_stock_balance_list'),
                quantityFieldId: id('field', 'posted_stock_balance_posted_quantity'),
            },
            sum: 'rows',
        },
    ];
    const point = {
        byFieldId: id('field', 'item_reorder_rule'),
        cases: [
            {
                value: {
                    percent: {
                        company: {
                            fieldId: id('field', 'legal_entity_reorder_point_percent'),
                            queryId: id('query', 'legal_entity_list'),
                        },
                        of: { fieldId: id('field', 'item_reorder_up_to') },
                    },
                },
                values: [id('option', 'item_reorder_rule_company')],
            },
        ],
        figureId: id('list_figure', 'point'),
        otherwise: { fieldId: id('field', 'item_reorder_point') },
    };
    const band = {
        cases: [
            {
                value: id('list_band', 'not_stocked'),
                when: {
                    fieldId: id('field', 'item_inventory_policy'),
                    values: [id('option', 'item_inventory_policy_non_stocked')],
                },
            },
            {
                atMost: { figureId: id('list_figure', 'point') },
                value: id('list_band', 'due'),
            },
        ],
        figureId: id('list_figure', 'due'),
        of: id('list_figure', 'on_hand'),
        otherwise: id('list_band', 'covered'),
    };
    const parsed = (0, figures_js_1.parseSharedListFigures)({
        bands: [band],
        choices: [point],
        sums,
    });
    strict_1.default.deepEqual(parsed.choices, [point]);
    strict_1.default.deepEqual(parsed.bands, [band]);
    const refusedFigures = (figures) => strict_1.default.throws(() => (0, figures_js_1.parseSharedListFigures)(figures), (error) => error instanceof index_js_3.SharedListContractError &&
        error.code === 'LIST_INPUT_MALFORMED');
    // A choice takes only a figure declared before it.
    refusedFigures({
        sums,
        choices: [
            { ...point, otherwise: { figureId: id('list_figure', 'later') } },
        ],
    });
    // Its values are unique across its cases.
    refusedFigures({
        sums,
        choices: [{ ...point, cases: [...point.cases, point.cases[0]] }],
    });
    // A band case holds one test.
    refusedFigures({
        sums,
        choices: [point],
        bands: [
            {
                ...band,
                cases: [{ ...band.cases[0], atMost: { value: '0' } }],
            },
        ],
    });
    // A threshold names a figure computed before the band.
    refusedFigures({
        sums,
        bands: [band],
    });
});
