"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SHARED-LISTS-2: a List opens without the linked names a person may not read.
 */
const use_orders_design_js_1 = require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const list_declaration_js_1 = require("../../apps/web/src/list-declaration.js");
const surface_launcher_js_1 = require("../../apps/web/src/surface-launcher.js");
const withheld_names_js_1 = require("../../apps/web/src/withheld-names.js");
const ns = 'northstar.app';
const surface = (0, use_orders_design_js_1.ordersDesign)().surfaces.find((value) => value.surfaceId === `${ns}:surface.sales_order_list`);
const list = schemas_js_1.SurfaceListSchema.parse(surface.list);
const named = (0, list_declaration_js_1.orderedColumns)(list).filter((column) => column.reference);
const labels = new Set(named.map((column) => column.reference.query.targetId));
const column = named[0];
const customer = '71000000-0000-4000-8000-000000000001';
const now = new Date('2026-12-22T08:00:00.000Z');
const state = (query = '') => (0, list_declaration_js_1.readDeclaredListState)(list, new URL(`http://list.local/?view=all&${query}`));
const record = {
    archived: false,
    entityId: `${ns}:entity.sales_order`,
    recordId: '00000000-0000-4000-8000-000000000001',
    revision: 1,
    values: { [column.field]: customer },
};
const sent = (query, withoutLabels, mode = 'page') => (0, list_declaration_js_1.declaredListArguments)(list, state(query), {
    mode,
    now,
    queryId: `${ns}:query.sales_order_list`,
    scopeArguments: {},
    withoutLabels,
}).list;
(0, node_test_1.default)('a withheld name is not asked for, and its cell says so instead of an ID or a dash', () => {
    strict_1.default.equal(sent('', new Set()).referenceLabels?.length, named.length);
    strict_1.default.equal(sent('', labels).referenceLabels, undefined);
    strict_1.default.equal((0, list_declaration_js_1.declaredCellText)(column, record, undefined, labels), withheld_names_js_1.NAME_NOT_SHOWN);
    strict_1.default.equal((0, list_declaration_js_1.declaredCellText)(column, record), null);
});
(0, node_test_1.default)('a request that sorts, searches or narrows by a withheld name is refused', () => {
    const sort = `sort=${encodeURIComponent(column.columnId)}`;
    const needs = (query, sorted = true) => (0, list_declaration_js_1.needsWithheldName)(list, state(query), 'all', labels, sorted);
    strict_1.default.equal(needs(''), false);
    strict_1.default.equal(needs(sort), true);
    // A count has no order.
    strict_1.default.equal(needs(sort, false), false);
    strict_1.default.equal(needs('q=Alpine'), true);
    strict_1.default.equal(needs('q=Alpine', false), true);
    strict_1.default.equal((0, list_declaration_js_1.needsWithheldName)(list, state(`${sort}&q=Alpine`), 'all', new Set()), false);
    // The request itself cannot be built either, whoever asks for it.
    strict_1.default.throws(() => sent(sort, labels), /withheld name/u);
    strict_1.default.throws(() => sent('q=Alpine', labels, 'count'), /withheld name/u);
    // Narrowed to one linked record, or by a view pinned to one.
    const linked = schemas_js_1.SurfaceListSchema.parse({
        ...list,
        columns: list.columns.map((entry) => entry.columnId === column.columnId
            ? {
                ...entry,
                relation: true,
                field: `${ns}:relation.sales_order_party`,
            }
            : entry),
    });
    const narrowed = (0, list_declaration_js_1.readDeclaredListState)(linked, new URL(`http://list.local/?view=all&link=${encodeURIComponent(`${ns}:relation.sales_order_party`)}&linkedRecord=${customer}`));
    strict_1.default.ok(narrowed.referenceScope);
    strict_1.default.equal((0, list_declaration_js_1.needsWithheldName)(linked, narrowed, 'all', labels), true);
});
(0, node_test_1.default)('the export leaves a withheld column out and its heading row says so', () => {
    const csv = (0, list_declaration_js_1.declaredListCsv)(list, [record], (_record, _field, value) => String(value), 'all', new Set(), labels);
    const [heading, row] = csv.trim().split('\r\n');
    strict_1.default.ok(heading.includes(withheld_names_js_1.NAME_NOT_SHOWN));
    strict_1.default.ok(!csv.includes(customer), 'the file holds the ID');
    strict_1.default.equal(row.split(',').length, (0, list_declaration_js_1.orderedColumns)(list, 'all').length - named.length + 1);
});
(0, node_test_1.default)('the page shows no ID, offers no order or search by a withheld name, and says which it is', () => {
    const html = (labelsWithheld) => (0, component_registry_js_1.renderDeclaredList)({
        base: new URLSearchParams(),
        coverage: {
            schemaVersion: 'v1',
            totalCount: 1,
            returnedCount: 1,
            effectivePageSize: 25,
            pageOffset: 0,
        },
        createLink: null,
        detailHref: () => null,
        exportLimit: null,
        labelsWithheld,
        list,
        now,
        present: (_record, _field, value) => String(value),
        progressWithheld: null,
        supplyWithheld: null,
        recordLabel: 'Sales order',
        records: [record],
        rowActionHref: () => null,
        selectionCell: null,
        state: state(),
    });
    const sortable = `data-sort-column="${column.columnId}"`;
    strict_1.default.ok(html(new Set()).includes(sortable));
    strict_1.default.match(html(new Set()), /type="search"/u);
    const shown = html(labels);
    strict_1.default.ok(!shown.includes(sortable));
    strict_1.default.doesNotMatch(shown, /type="search"/u);
    strict_1.default.ok(!shown.includes(customer), 'the page shows the ID');
    strict_1.default.equal(shown.match(/data-name-withheld/gu)?.length, named.length, 'every withheld cell says it is not shown');
    strict_1.default.match(shown, /data-list-names-withheld>Customer/u);
});
(0, node_test_1.default)('a home page with nothing for the role says so', () => {
    const empty = (0, surface_launcher_js_1.renderLauncherTiles)({
        label: 'Today',
        surfaceId: `${ns}:surface.inventory_today`,
        launcher: { tiles: [] },
    }, { tiles: [], scope: null, scan: null });
    strict_1.default.match(empty, /Nothing here for your role yet\. Use the menu\./u);
});
