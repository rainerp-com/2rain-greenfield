"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/runtime/src/list-behavior/index.js");
const list_declaration_js_1 = require("../../apps/web/src/list-declaration.js");
const field = 'northstar.app:field.party_default_salesperson_party_id';
const queryId = 'northstar.app:query.party_list';
const parse = (list) => (0, index_js_2.parseSharedListArguments)({
    includeArchived: false,
    list: {
        cursor: null,
        matchMode: 'substring',
        pageSize: 10,
        relationLabels: [],
        schemaVersion: index_js_2.SHARED_LIST_QUERY_VERSION,
        search: '',
        sort: [],
        ...list,
    },
}, { declaredParameterIds: [], maximumResultCount: 100, queryId });
const mine = [{ fieldId: field, operand: index_js_1.CONTEXT_OPERAND_IDS.currentRecord }];
(0, node_test_1.default)('X6 W5: a viewer filter names a reserved operand and never a person', () => {
    strict_1.default.deepEqual(parse({ viewerFilters: mine }).viewerFilters, mine);
    strict_1.default.equal(new Set(index_js_1.VIEWER_OPERAND_IDS).size, 2);
    for (const bad of [
        // A value from the caller.
        [{ ...mine[0], value: 'someone-else' }],
        // Not a reserved operand.
        [{ fieldId: field, operand: 'northstar.runtime:field.business_date' }],
        [{ fieldId: field }],
        [],
    ])
        strict_1.default.throws(() => parse({ viewerFilters: bad }), index_js_2.SharedListContractError, JSON.stringify(bad));
    // A literal on the same field, or an operand spelled as a literal.
    strict_1.default.throws(() => parse({
        viewerFilters: mine,
        fieldFilters: [{ fieldId: field, value: 'x' }],
    }), index_js_2.SharedListContractError);
    strict_1.default.throws(() => parse({
        fieldFilters: [
            { fieldId: field, value: index_js_1.CONTEXT_OPERAND_IDS.currentRecord },
        ],
    }), index_js_2.SharedListContractError);
    strict_1.default.throws(() => parse({
        viewCounts: [
            {
                viewId: 'northstar.app:view.mine',
                filters: [{ fieldId: field, value: 'x' }],
                viewerFilters: mine,
            },
        ],
    }), index_js_2.SharedListContractError);
    // The union: a literal in the main filters and a tab count bound on the same
    // field (and the reverse) are refused, though each alone is well formed.
    strict_1.default.throws(() => parse({
        fieldFilters: [{ fieldId: field, value: 'x' }],
        viewCounts: [
            {
                viewId: 'northstar.app:view.mine',
                filters: [],
                viewerFilters: mine,
            },
        ],
    }), index_js_2.SharedListContractError);
    strict_1.default.throws(() => parse({
        viewerFilters: mine,
        viewCounts: [
            {
                viewId: 'northstar.app:view.other',
                filters: [{ fieldId: field, value: 'x' }],
            },
        ],
    }), index_js_2.SharedListContractError);
});
(0, node_test_1.default)('X6 W5: the window is bound to the viewer filter and the executor must echo it', () => {
    const plain = parse({});
    const bound = parse({ viewerFilters: mine });
    const coverage = (extra) => ({
        effectivePageSize: 10,
        hasMore: false,
        includeArchived: false,
        matchMode: 'substring',
        nextCursor: null,
        pageOffset: 0,
        parentScope: null,
        projectedSearchValueCount: 0,
        requestedPageSize: 10,
        returnedCount: 0,
        schemaVersion: 'x',
        search: '',
        sort: [],
        totalCount: 0,
        truncatedByMaximum: false,
        ...extra,
    });
    (0, index_js_2.requireSharedListEcho)(bound, coverage({ viewerFilters: mine }));
    (0, index_js_2.requireSharedListEcho)(plain, coverage({}));
    strict_1.default.throws(() => (0, index_js_2.requireSharedListEcho)(bound, coverage({})), index_js_2.SharedListContractError, 'an executor that ignored the viewer filter was accepted');
    strict_1.default.throws(() => (0, index_js_2.requireSharedListEcho)(plain, coverage({ viewerFilters: mine })), index_js_2.SharedListContractError);
});
(0, node_test_1.default)('X6 W5: a declared view sends the operand as a viewer filter, and a reader of literal filters refuses it', () => {
    const list = {
        columns: [],
        filters: [],
        pageSize: 25,
        views: [
            {
                viewId: 'northstar.app:view.mine',
                label: 'Mine',
                filters: [{ field, value: index_js_1.CONTEXT_OPERAND_IDS.currentRecord }],
            },
        ],
    };
    const view = list.views[0];
    strict_1.default.ok((0, index_js_1.isViewerBoundView)(view));
    strict_1.default.deepEqual((0, list_declaration_js_1.declaredViewerFilters)(view), mine);
    strict_1.default.throws(() => (0, list_declaration_js_1.declaredViewFilters)(list, { filterValues: {} }, view), /Open this saved view on the List/u);
    strict_1.default.deepEqual((0, list_declaration_js_1.declaredViewFilters)(list, { filterValues: {} }, view, true), [], 'the operand reached the request as a literal value');
    strict_1.default.equal(typeof list_declaration_js_1.declaredListArguments, 'function');
});
(0, node_test_1.default)('X6 W5: a saved view binds a viewer operand only on a text field, and a linked-record operand only with a declared link target', () => {
    const authored = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const normalize = (fieldId, operand, withoutTarget = false) => {
        const copy = structuredClone(authored);
        copy.surfaces.find((surface) => surface.surfaceId.endsWith(':surface.sales_order_list')).list.views[1].filters = [{ field: fieldId, value: operand }];
        if (withoutTarget)
            for (const entity of copy.entities)
                delete entity.accountLinkTarget;
        return () => (0, index_js_1.normalizeApplicationPackage)((0, index_js_1.parseAuthoredApplicationPackageJson)(Buffer.from(JSON.stringify(copy))));
    };
    const text = 'northstar.app:field.sales_order_salesperson_party_id';
    const choice = 'northstar.app:field.sales_order_state';
    strict_1.default.doesNotThrow(normalize(text, index_js_1.CONTEXT_OPERAND_IDS.currentRecord));
    strict_1.default.doesNotThrow(normalize(text, index_js_1.CONTEXT_OPERAND_IDS.currentUser));
    strict_1.default.throws(normalize(choice, index_js_1.CONTEXT_OPERAND_IDS.currentRecord), index_js_1.CanonicalModelError, 'a viewer operand was bound to a field that holds no identifier');
    strict_1.default.throws(normalize(text, index_js_1.CONTEXT_OPERAND_IDS.currentRecord, true), index_js_1.CanonicalModelError, 'a linked-record operand was bound with no declared link target');
    strict_1.default.doesNotThrow(normalize(text, index_js_1.CONTEXT_OPERAND_IDS.currentUser, true), 'the signed-in principal needs no link target');
});
(0, node_test_1.default)('X6 W5: a view bound to the viewer says it is filtered to them, and tells an unlinked person why it is empty', () => {
    const list = {
        columns: [],
        defaultSort: [],
        filters: [],
        views: [
            {
                viewId: 'mine',
                label: 'Mine',
                orderKey: 1,
                filters: [{ field, value: index_js_1.CONTEXT_OPERAND_IDS.currentRecord }],
            },
            { viewId: 'all', label: 'All', orderKey: 2, filters: [] },
        ],
    };
    const render = (view, viewer) => (0, component_registry_js_1.renderDeclaredList)({
        base: new URLSearchParams({ surface: 'jobs' }),
        coverage: {
            schemaVersion: 'v1',
            totalCount: 0,
            returnedCount: 0,
            effectivePageSize: 25,
            pageOffset: 0,
            ...(viewer ? { viewer } : {}),
        },
        createLink: null,
        detailHref: () => null,
        exportLimit: null,
        list,
        now: new Date('2026-12-05T12:00:00Z'),
        present: () => '',
        progressWithheld: null,
        supplyWithheld: null,
        recordLabel: 'Job',
        records: [],
        rowActionHref: () => null,
        selectionCell: null,
        state: (0, list_declaration_js_1.readDeclaredListState)(list, new URL('https://example.test/?view=' + view)),
    });
    const unlinked = render('mine', { linked: false });
    strict_1.default.match(unlinked, /Filtered to you\. Others with access can see these records\./u);
    strict_1.default.match(unlinked, /You are not linked to a worker\./u);
    // UI-POLISH-1 fix round 1: a phone that never opens "Filter" still reads
    // both sentences -- they sit outside the disclosure, as Export does.
    const outside = unlinked.replace(/<details[\s\S]*?<\/details>/u, '');
    strict_1.default.match(outside, /Filtered to you\./u);
    strict_1.default.match(outside, /You are not linked to a worker\./u);
    const linked = render('mine', { linked: true });
    strict_1.default.match(linked, /Filtered to you\./u);
    strict_1.default.doesNotMatch(linked, /not linked to a worker/u);
    strict_1.default.doesNotMatch(render('all'), /Filtered to you|not linked/u);
});
(0, node_test_1.default)('LIST-FILTERS-1: the gateway lets "mine" name a link the query does not select, refuses it for the current user, and keeps four exact filters', () => {
    const link = 'northstar.app:relation.job_technician';
    const query = (viewerFilters) => parse({ viewerFilters });
    const none = { selectedFieldIds: new Set() };
    // P3: a link is no selected field, and the gateway must still admit it
    // (the executor then resolves it against the compiled relations).
    strict_1.default.doesNotThrow(() => (0, index_js_2.authorizeSharedListFields)(query([{ fieldId: link, operand: index_js_1.CONTEXT_OPERAND_IDS.currentRecord }]), none));
    // The current-user operand still reads a selected field only.
    strict_1.default.throws(() => (0, index_js_2.authorizeSharedListFields)(query([{ fieldId: link, operand: index_js_1.CONTEXT_OPERAND_IDS.currentUser }]), none), index_js_2.SharedListContractError);
    // P2: five exact filters in one request are refused, never partly dropped.
    strict_1.default.throws(() => parse({
        fieldFilters: ['a', 'b', 'c', 'd', 'e'].map((name) => ({
            fieldId: `northstar.app:field.${name}`,
            value: 'x',
        })),
    }), index_js_2.SharedListContractError);
});
(0, node_test_1.default)('LIST-FILTERS-1: a view pinned to a value the list declares no filter for says what it narrows to (P5)', () => {
    const status = 'northstar.app:derived_state_field.machine.custom_job';
    const list = {
        columns: [
            {
                columnId: 'c1',
                field: status,
                label: 'Status',
                orderKey: 1,
                priority: 0,
                role: 'title',
            },
        ],
        defaultSort: [],
        filters: [],
        views: [
            {
                viewId: 'rent',
                label: 'On rent',
                orderKey: 1,
                filters: [
                    { field: status, value: 'northstar.app:state.custom_job_out' },
                ],
                layout: { columns: ['c1'], sort: [] },
            },
        ],
    };
    const html = (0, component_registry_js_1.renderDeclaredList)({
        base: new URLSearchParams({ surface: 'jobs' }),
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
        list,
        now: new Date('2026-12-05T12:00:00Z'),
        present: (_record, _field, value) => value === 'northstar.app:state.custom_job_out' ? 'Out' : String(value),
        progressWithheld: null,
        supplyWithheld: null,
        recordLabel: 'Job',
        records: [
            {
                recordId: 'r1',
                values: { [status]: 'northstar.app:state.custom_job_out' },
            },
        ],
        rowActionHref: () => null,
        selectionCell: null,
        state: (0, list_declaration_js_1.readDeclaredListState)(list, new URL('https://example.test/?view=rent')),
    });
    strict_1.default.match(html, /data-view-pin[^>]*>Status is Out</u);
    strict_1.default.doesNotMatch(html, /Filtered to you/u);
});
