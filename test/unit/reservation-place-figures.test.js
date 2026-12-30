"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUILDER-RESERVE-PLACE-1: the stock figures of a read line's item at its
 * place, through the release's own stock read model and reservation queries.
 *
 * The view carries the real compiled application's catalogs. The gateway
 * double serves those queries as the policy gateway and interpreter do:
 * the read grant per query, one company per scoped read, archiving, exact
 * field filters echoed in list coverage, paging by cursor, values only for
 * the query's selections. The stock read model is answered by the real
 * `fulfillmentReadModel`, re-entering the double for its dependency reads.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const fulfillment_read_model_js_1 = require("../../packages/postgres-provider/src/fulfillment-read-model.js");
const reservation_capacity_js_1 = require("../../packages/postgres-provider/src/reservation-capacity.js");
const reservation_place_figures_js_1 = require("../../packages/postgres-provider/src/reservation-place-figures.js");
const index_js_3 = require("../../packages/runtime/src/list-behavior/index.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const helpers_js_1 = require("../compiler/helpers.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const NS = 'northstar.app';
const f_ = (local) => `${NS}:field.${local}`;
const STATE = (s) => `${NS}:option.reservation_state_${s}`;
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const COMPANY = id(1);
const OTHER_COMPANY = id(2);
const ITEM = id(20);
const OTHER_ITEM = id(21);
const PLACE = id(30);
const OTHER_PLACE = id(31);
const BALANCE = id(40);
const LINE = Object.freeze({
    releaseId: 'release-1',
    legalEntityId: COMPANY,
    orderId: id(10),
    orderRevision: 2,
    lineId: id(11),
    lineRevision: 1,
    itemId: ITEM,
    locationId: PLACE,
    unit: 'EA',
    quantity: '10',
    availability: 'notEvaluated',
});
const catalogs = (() => {
    const app = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application;
    const projection = (familyId, family) => {
        const payload = (0, helpers_js_1.projectionPayload)(app.compiled, family);
        return {
            artifactRoot: 'root',
            familyId,
            instanceId: 'instance',
            payload,
            payloadSchemaVersion: String(payload.schemaVersion),
        };
    };
    return {
        operation: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.operation, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog),
        surface: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.surface, index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest),
        query: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.query, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog),
    };
})();
const VIEW_BASE = {
    tenantId: id(90),
    environmentId: id(91),
    principalId: 'principal',
    requestId: 'request',
    entryPolicyVersion: 'policy',
    pointer: { fence: 1, pointerId: 'pointer' },
    schemaVersion: 'northstar.request-runtime-view/v1',
    release: { releaseId: 'release-1', contentHash: 'hash-1' },
};
const reservation = (n, state, remaining, change = {}) => {
    const recordId = id(100 + n);
    const company = change.company ?? COMPANY;
    return [
        {
            entity: 'reservation',
            recordId,
            company,
            archived: false,
            revision: 1,
            values: {
                [f_('reservation_number')]: `R-${n}`,
                [f_('reservation_state')]: STATE(state),
                [f_('reservation_item_id')]: change.item ?? ITEM,
                [f_('reservation_location_id')]: change.place ?? PLACE,
                [f_('reservation_quantity')]: '5',
                [f_('reservation_unit_id')]: change.unit ?? 'EA',
                // Which order line it covers is not part of the place's figures.
                [f_('reservation_reason')]: `line ${n}`,
            },
        },
        ...(remaining === null
            ? []
            : [
                {
                    entity: 'reservation_balance',
                    recordId: (0, fulfillment_js_1.fulfillmentProjectionIdentity)(VIEW_BASE, company, 'reservation', recordId),
                    company,
                    archived: false,
                    revision: 1,
                    values: {
                        [f_('reservation_balance_remaining_quantity')]: remaining,
                        [f_('reservation_balance_unit_id')]: change.unit ?? 'EA',
                    },
                },
            ]),
    ];
};
/** One place's stock, and reservations of every kind around it. */
function world() {
    return [
        {
            entity: 'posted_stock_balance',
            recordId: BALANCE,
            company: COMPANY,
            archived: false,
            revision: 7,
            values: {
                [f_('posted_stock_balance_item_id')]: ITEM,
                [f_('posted_stock_balance_location_id')]: PLACE,
                [f_('posted_stock_balance_posted_quantity')]: '12',
                [f_('posted_stock_balance_unit_id')]: 'EA',
            },
        },
        {
            entity: 'location',
            recordId: PLACE,
            company: null,
            archived: false,
            revision: 1,
            values: {
                [f_('location_status')]: `${NS}:option.location_status_usable`,
            },
        },
        ...reservation(1, 'active', '3'), // a competing line
        ...reservation(2, 'draft', null), // not yet held
        ...reservation(3, 'released', '0'),
        ...reservation(4, 'consumed', '0'),
        ...reservation(5, 'active', '1.5'), // partly consumed
        // Not at this place, or not this company's: never counted.
        ...reservation(6, 'active', '100', { company: OTHER_COMPANY }),
        ...reservation(7, 'active', '100', { item: OTHER_ITEM }),
        ...reservation(8, 'active', '100', { place: OTHER_PLACE }),
    ];
}
function gatewayFor(f) {
    const gateway = {
        async invoke(view, request) {
            const args = request.arguments;
            f.calls.push({ queryId: request.queryId, arguments: args });
            const query = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, request.queryId);
            strict_1.default.ok(query && query.queryType !== 'aggregate', request.queryId);
            if (f.denied.has(query.permissionId))
                throw new semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError(request.queryId, view);
            const row = view.projections.query.payload.queries.find((q) => q.queryId === request.queryId);
            const selected = new Set(row.selections.map((s) => s.fieldId));
            const entity = query.sourceEntityId.split(':entity.')[1];
            const scope = query.legalEntityScope?.operand.parameterId;
            if (scope)
                strict_1.default.equal(typeof args[scope], 'string', 'unscoped read');
            const list = args.list;
            const filters = (list?.fieldFilters ?? []);
            const found = f.records.filter((r) => r.entity === entity &&
                (scope ? r.company === args[scope] : true) &&
                (args.includeArchived === true || !r.archived) &&
                (query.queryType === 'get'
                    ? r.recordId === args.recordId
                    : filters.every((x) => r.values[x.fieldId] === x.value)));
            const dto = (r) => ({
                entityId: query.sourceEntityId,
                recordId: r.recordId,
                archived: r.archived,
                revision: r.revision,
                values: Object.fromEntries(Object.entries(structuredClone(r.values)).filter(([k]) => selected.has(k))),
            });
            let result;
            if (query.queryType === 'get') {
                result = {
                    kind: 'semanticQueryResult',
                    outcome: found.length ? 'exact' : 'not-found',
                    queryId: request.queryId,
                    records: found.map(dto),
                    schemaVersion: 'northstar.semantic-query-result/v1',
                };
            }
            else {
                const pageSize = Number(list.pageSize);
                const offset = list.cursor === null ? 0 : Number(list.cursor);
                const page = found
                    .sort((a, b) => (a.recordId < b.recordId ? -1 : 1))
                    .slice(offset, offset + pageSize);
                const hasMore = offset + page.length < found.length;
                result = {
                    kind: 'semanticQueryResult',
                    outcome: 'exact',
                    queryId: request.queryId,
                    records: page.map(dto),
                    schemaVersion: 'northstar.semantic-query-result/v1',
                    listCoverage: {
                        schemaVersion: index_js_3.SHARED_LIST_RESULT_VERSION,
                        effectivePageSize: pageSize,
                        requestedPageSize: pageSize,
                        hasMore,
                        nextCursor: hasMore ? String(offset + page.length) : null,
                        includeArchived: false,
                        matchMode: 'substring',
                        pageOffset: offset,
                        parentScope: null,
                        ...(filters.length ? { fieldFilters: filters } : {}),
                        projectedSearchValueCount: 0,
                        returnedCount: page.length,
                        totalCount: found.length,
                        truncatedByMaximum: false,
                        search: '',
                        sort: [],
                    },
                };
            }
            if ('readModel' in query && query.readModel)
                result = (await (0, fulfillment_read_model_js_1.fulfillmentReadModel)({
                    view,
                    definition: query,
                    arguments: args,
                    result: result,
                    gateway: gateway,
                }));
            f.tamper?.(request.queryId, result, f.calls.length);
            return result;
        },
    };
    return gateway;
}
function setup(change = () => { }) {
    const f = { records: world(), denied: new Set(), calls: [] };
    change(f);
    const input = {
        gateway: gatewayFor(f),
        view: { ...VIEW_BASE, projections: catalogs },
        line: LINE,
        queryPolicyNarrowing: 'none',
    };
    return { f, input };
}
const stored = (f, entity, recordId) => f.records.find((r) => r.entity === entity && r.recordId === recordId);
const balanceOf = (f, n) => stored(f, 'reservation_balance', (0, fulfillment_js_1.fulfillmentProjectionIdentity)(VIEW_BASE, COMPANY, 'reservation', id(100 + n)));
async function unavailable(name, change, reason, input = (i) => i) {
    const { input: base } = setup(change);
    const result = await (0, reservation_place_figures_js_1.readReservationPlaceFigures)(input(base));
    strict_1.default.equal(result.status, 'unavailable', `${name}: stated figures it should have withheld`);
    strict_1.default.equal(result.status === 'unavailable' && result.reason, reason, `${name}: unavailable for ${JSON.stringify(result)}`);
}
(0, node_test_1.default)('the place’s figures count every reservation of the item there', async () => {
    const { f, input } = setup();
    const result = await (0, reservation_place_figures_js_1.readReservationPlaceFigures)(input);
    // 12 on hand; held: 3 (another line) + 1.5 (partly consumed); a draft,
    // a released and a consumed reservation hold nothing.
    strict_1.default.deepEqual(result, {
        status: 'available',
        figures: {
            releaseId: 'release-1',
            legalEntityId: COMPANY,
            itemId: ITEM,
            locationId: PLACE,
            unit: 'EA',
            usable: true,
            onHand: '12',
            held: '4.5',
        },
    }, 'figures of the place');
    // Only the release's own queries, each scoped to the line's company.
    strict_1.default.deepEqual([...new Set(f.calls.map((c) => c.queryId))].sort(), [
        `${NS}:query.item_stock_positions`,
        `${NS}:query.location_get`,
        `${NS}:query.reservation_balance_get`,
        `${NS}:query.workspace_stock_reservations`,
    ]);
    // The figures feed the capacity calculation unchanged.
    strict_1.default.equal((0, reservation_capacity_js_1.reservationCapacity)({
        line: LINE,
        place: result.status === 'available' ? result.figures : undefined,
        lineFigures: {
            releaseId: 'release-1',
            legalEntityId: COMPANY,
            orderId: LINE.orderId,
            orderRevision: 2,
            lineId: LINE.lineId,
            lineRevision: 1,
            itemId: ITEM,
            unit: 'EA',
            shipped: '0',
            held: '0',
        },
    }).reservable, '7.5');
});
(0, node_test_1.default)('every page of reservations is counted, and an incomplete list withholds the figures', async () => {
    const many = () => (f) => {
        for (let n = 0; n < 150; n += 1)
            f.records.push(...reservation(1000 + n, 'active', '0.01'));
    };
    const { f, input } = setup(many());
    const result = await (0, reservation_place_figures_js_1.readReservationPlaceFigures)(input);
    strict_1.default.equal(result.status === 'available' && result.figures.held, '6', 'paged reservations: wrong held');
    const pages = f.calls.filter((c) => c.queryId === `${NS}:query.workspace_stock_reservations` &&
        c.arguments.list.cursor !== null);
    strict_1.default.ok(pages.length >= 1, 'only the first page was read');
    await unavailable('overlapping pages with the same total', (f) => {
        many()(f);
        let previous;
        f.tamper = (queryId, r) => {
            if (queryId !== `${NS}:query.workspace_stock_reservations`)
                return;
            const offset = r.listCoverage.pageOffset;
            const rows = r.records;
            // Repeat the overlap on every pass without changing any page counts.
            if (offset === 0)
                previous = rows.at(-1);
            if (offset === 100)
                rows[0] = previous;
        };
    }, 'incomplete');
    await unavailable('a page that drops a row', (g) => {
        many()(g);
        g.tamper = (queryId, r, call) => {
            const coverage = r.listCoverage;
            if (queryId === `${NS}:query.workspace_stock_reservations` &&
                coverage?.pageOffset === 100 &&
                call < 10) {
                r.records.pop();
                coverage.returnedCount = Number(coverage.returnedCount) - 1;
                coverage.totalCount = Number(coverage.totalCount) - 1;
            }
        };
    }, 'incomplete');
    await unavailable('a filter the source ignored', (g) => 
    // Only the adapter's own first read: the read model's reads are sound.
    (g.tamper = (queryId, r, call) => {
        if (queryId === `${NS}:query.workspace_stock_reservations` &&
            call === 1)
            delete r.listCoverage.fieldFilters;
    }), 'incomplete');
    await unavailable('a truncated list', (g) => (g.tamper = (queryId, r) => {
        if (queryId === `${NS}:query.workspace_stock_reservations`)
            r.listCoverage.truncatedByMaximum = true;
    }), 'incomplete');
});
(0, node_test_1.default)('a denied or narrowed read states no figures', async () => {
    for (const [name, permission] of [
        ['no stock grant', 'posted_stock_balance_read'],
        ['no reservation grant', 'reservation_read'],
        ['no reservation balance grant', 'reservation_balance_read'],
        ['no place grant', 'location_read'],
    ])
        await unavailable(name, (f) => f.denied.add(`${NS}:permission.${permission}`), 'access');
    for (const narrowing of ['configured', undefined])
        await unavailable(`narrowing ${String(narrowing)}`, () => { }, 'narrowed', (i) => ({ ...i, queryPolicyNarrowing: narrowing }));
});
(0, node_test_1.default)('a filtered reservation source cannot establish how much stock is free', async () => {
    const { input, f } = setup();
    const projections = structuredClone(catalogs);
    const queries = projections.query.payload.queries;
    const list = queries.find((q) => q.queryId === NS + ':query.workspace_stock_reservations');
    strict_1.default.equal(list.tier, 'q0');
    list.tier = 'q1';
    const app = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application;
    const filter = {
        kind: 'booleanPredicate',
        schemaVersion: 'v6',
        value: false,
    };
    list.filter = filter;
    list.filterPlan = (0, index_js_2.lowerQueryPredicate)(filter, String(list.sourceEntityId), (0, index_js_1.parseNormalizedApplicationPackageJson)(app.normalizedDefinitionBytes), (0, helpers_js_1.projectionPayload)(app.compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget));
    const view = { ...VIEW_BASE, projections };
    const filtered = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, String(list.queryId));
    strict_1.default.equal(filtered?.tier, 'q1');
    const result = await (0, reservation_place_figures_js_1.readReservationPlaceFigures)({ ...input, view });
    strict_1.default.equal(result.status, 'unavailable', 'filtered reservations gave a stock total');
    strict_1.default.equal(result.reason, 'narrowed');
    strict_1.default.equal(f.calls.length, 0);
});
(0, node_test_1.default)('absent, duplicated or foreign facts are never counted as zero', async () => {
    await unavailable('no balance at the place', (f) => (f.records = f.records.filter((r) => r.recordId !== BALANCE)), 'balance');
    await unavailable('two balances at the place', (f) => f.records.push({
        ...stored(f, 'posted_stock_balance', BALANCE),
        recordId: id(41),
    }), 'balance');
    await unavailable('an active reservation without its balance', (f) => (f.records = f.records.filter((r) => r !== balanceOf(f, 1))), 'reservation');
    await unavailable('balance in another unit', (f) => (stored(f, 'posted_stock_balance', BALANCE).values[f_('posted_stock_balance_unit_id')] = 'EA '), 'unit');
    await unavailable('a reservation in another unit', (f) => (stored(f, 'reservation', id(101)).values[f_('reservation_unit_id')] =
        'ea'), 'unit');
    await unavailable('a reservation balance in another unit', (f) => (balanceOf(f, 5).values[f_('reservation_balance_unit_id')] = 'BOX'), 'unit');
    await unavailable('a negative remaining quantity', (f) => (balanceOf(f, 5).values[f_('reservation_balance_remaining_quantity')] =
        '-1'), 'inconsistent');
    await unavailable('a source whose reserved figure disagrees', (f) => (f.tamper = (queryId, r) => {
        if (queryId === `${NS}:query.item_stock_positions`)
            for (const record of r.records)
                record.values[`${NS}:metric.reserved`] = '4';
    }), 'inconsistent');
});
(0, node_test_1.default)('a stale release or a balance changed while reading withholds the figures', async () => {
    await unavailable('stale release', () => { }, 'release', (i) => ({
        ...i,
        line: { ...i.line, releaseId: 'release-0' },
    }));
    await unavailable('balance changed', (f) => (f.tamper = (queryId, r) => {
        if (queryId !== `${NS}:query.item_stock_positions`)
            return;
        const reads = f.calls.filter((c) => c.queryId === queryId).length;
        if (reads === 2)
            for (const record of r.records)
                record.revision += 1;
    }), 'changed');
    // The place is quarantined just after the adapter's own status read (the
    // read model made the first): only the stock read model's available moves.
    await unavailable('place quarantined after its status was read', (f) => (f.tamper = (queryId) => {
        if (queryId !== `${NS}:query.location_get`)
            return;
        const reads = f.calls.filter((c) => c.queryId === queryId).length;
        if (reads === 2)
            stored(f, 'location', PLACE).values[f_('location_status')] =
                `${NS}:option.location_status_quarantine`;
    }), 'changed');
});
(0, node_test_1.default)('an unusable place states its stock with nothing free', async () => {
    const { input } = setup((f) => (stored(f, 'location', PLACE).values[f_('location_status')] =
        `${NS}:option.location_status_quarantine`));
    const result = await (0, reservation_place_figures_js_1.readReservationPlaceFigures)(input);
    strict_1.default.equal(result.status, 'available', JSON.stringify(result));
    strict_1.default.equal(result.status === 'available' && result.figures.usable, false, 'unusable place read as usable');
});
