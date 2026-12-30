"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUILDER-RESERVE-LINE-FIGURES-1: the line's own figures for a proposed
 * reservation of an owner-built line. Shipped is read through the release's
 * own slip line, slip and return queries; held is stated unavailable, since
 * the release's reservations cannot refer to an owner-built line.
 *
 * The release is a real compiled one (a dispatch order with take, a test
 * case only). The gateway double serves its queries as the policy gateway
 * and interpreter do: the read grant per query, one company per read,
 * archiving, values only for the query's selections, links only when
 * requested (`relationLabels`), a list's reference scope applied and echoed,
 * paging by cursor.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const item_flow_js_1 = require("../../packages/canonical-model/src/item-flow.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const release_envelope_js_1 = require("../../packages/customization/src/release-envelope.js");
const reservation_line_figures_js_1 = require("../../packages/postgres-provider/src/reservation-line-figures.js");
const index_js_4 = require("../../packages/runtime/src/list-behavior/index.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const helpers_js_1 = require("../compiler/helpers.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const part_return_design_js_1 = require("../helpers/part-return-design.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const LINES = (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_parent');
const ORDER = (0, line_stock_fixture_js_1.ent)('dispatch_order');
const LINE = (0, line_stock_fixture_js_1.ent)('dispatch_order_lines');
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const COMPANY = id(1);
const ORDER_ID = id(10);
const LINE_ID = id(11);
const OTHER_ORDER_ID = id(12);
const OTHER_LINE_ID = id(13);
const ITEM_ID = id(20);
const OTHER_ITEM_ID = id(21);
const chain = [
    {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Dispatch order',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addLineTable',
                entity: ORDER,
                label: 'Entries',
                fields: [
                    { label: 'Requested', type: 'decimal', scale: 3 },
                    { label: 'Measure', type: 'text' },
                ],
            },
            {
                kind: 'addLink',
                entity: LINE,
                label: 'Product',
                target: `${line_stock_fixture_js_1.NS}:entity.item`,
            },
            {
                kind: 'addLink',
                entity: LINE,
                label: 'Ship from',
                target: `${line_stock_fixture_js_1.NS}:entity.location`,
            },
            {
                kind: 'declareLifecycle',
                entity: ORDER,
                initial: 'Open',
                states: [
                    { label: 'Open' },
                    { label: 'Released', role: 'inProgress' },
                    { label: 'Done', role: 'success' },
                ],
                transitions: [
                    { label: 'Release', from: 'Open', to: 'Released' },
                    { label: 'Finish', from: 'Released', to: 'Done' },
                    { label: 'Reopen', from: 'Released', to: 'Open' },
                ],
            },
        ],
    },
    {
        kind: 'declareLineStock',
        schemaVersion: 'v6',
        recordType: ORDER,
        lines: LINES,
        item: (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_product'),
        quantity: (0, line_stock_fixture_js_1.fld)('dispatch_order_lines_requested'),
        unit: (0, line_stock_fixture_js_1.fld)('dispatch_order_lines_measure'),
        location: { on: 'line', link: (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_ship_from') },
        take: { when: 'button' },
        costing: 'quantityOnly',
    },
    {
        kind: 'declareItemFlow',
        schemaVersion: 'v6',
        label: 'Dispatch orders',
        direction: 'demand',
        recordType: ORDER,
        lines: LINES,
        item: (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_product'),
        quantity: (0, line_stock_fixture_js_1.fld)('dispatch_order_lines_requested'),
        settled: { kind: 'lineStock' },
        states: [`${line_stock_fixture_js_1.NS}:state.custom_dispatch_order_released`],
    },
];
const compiled = new Map();
/** RETURN-PART-1: `part` gives the return its own lines (documentStock/v7). */
async function partReturnRelease() {
    const applied = (0, index_js_3.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, chain.map(line_stock_fixture_js_1.parse).map((p) => (0, index_js_3.preparePatchForRecording)(p)), undefined, true);
    strict_1.default.ok(applied.status === 'applied');
    const authored = (0, part_return_design_js_1.withPartReturns)(applied.authored, LINE, 3);
    return (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_3.customPermissionBindings)(authored)).application;
}
function release(part = false) {
    const known = compiled.get(part);
    if (known)
        return known;
    const made = (async () => {
        const steps = async () => {
            const result = await (0, index_js_3.compileInSandbox)({
                acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
                base: (0, line_stock_fixture_js_1.base)(),
                chain: chain.map(line_stock_fixture_js_1.parse).map((p) => (0, index_js_3.preparePatchForRecording)(p)),
                tip: (0, line_stock_fixture_js_1.serializeRelease)((0, line_stock_fixture_js_1.tip)()),
            });
            strict_1.default.ok(result.status === 'compiled', JSON.stringify(result).slice(0, 900));
            return result.steps.at(-1).release;
        };
        const last = (0, release_envelope_js_1.parseSerializedRelease)(part ? await partReturnRelease() : await steps());
        const payload = (family) => (0, helpers_js_1.projectionPayload)(last.compiled, family);
        const projection = (familyId, family) => {
            const p = payload(family);
            return {
                artifactRoot: 'root',
                familyId,
                instanceId: 'instance',
                payload: p,
                payloadSchemaVersion: String(p.schemaVersion),
            };
        };
        return {
            definition: last.normalizedDefinitionBytes,
            storage: payload(index_js_2.PROJECTION_FAMILY_IDS.storageTarget),
            projections: {
                operation: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.operation, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog),
                surface: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.surface, index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest),
                query: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.query, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog),
            },
        };
    })();
    compiled.set(part, made);
    return made;
}
const READ_LINE = Object.freeze({
    releaseId: 'release-1',
    legalEntityId: COMPANY,
    orderId: ORDER_ID,
    orderRevision: 2,
    lineId: LINE_ID,
    lineRevision: 1,
    itemId: ITEM_ID,
    locationId: id(30),
    unit: 'EA',
    quantity: '10',
    availability: 'notEvaluated',
});
// The release's own names, from its stock settlement.
const S = async (part = false) => {
    const { projections } = await release(part);
    const payload = projections.operation.payload;
    const take = payload.operations.find((op) => op.lineStock);
    const s = (0, item_flow_js_1.stockSettlementRead)(payload, String(take.operationId));
    strict_1.default.ok(s && s.direction === 'demand');
    return s;
};
const UNIT = (0, line_stock_fixture_js_1.fld)('dispatch_order_lines_stock_slip_lines_unit');
async function world() {
    const s = await S();
    const rec = (entityId, recordId, fields, links, revision = 1) => ({
        entityId,
        recordId,
        company: COMPANY,
        archived: false,
        revision,
        fields,
        links,
    });
    const slip = (n, state, order = ORDER_ID) => rec(s.slipEntityId, id(100 + n), { [s.slipStateFieldId]: state }, { [s.slipHostRelationId]: order });
    const slipLine = (n, slipN, quantity, origin = LINE_ID) => rec(s.lineEntityId, id(200 + n), { [s.lineQuantityFieldId]: quantity, [UNIT]: 'EA' }, {
        [s.lineParentRelationId]: id(100 + slipN),
        [s.lineOriginRelationId]: origin,
        [s.lineItemRelationId]: ITEM_ID,
    });
    const back = (n, slipN, state) => rec(s.returnEntityId, id(300 + n), { [s.returnStateFieldId]: state }, {
        [s.returnSlipRelationId]: id(100 + slipN),
        [s.returnHostRelationId]: ORDER_ID,
    });
    const notReturned = s.returnedState.replace(/_returned$/u, '_draft');
    return [
        rec(ORDER, ORDER_ID, { [(0, line_stock_fixture_js_1.fld)('dispatch_order_name')]: 'D-1' }, {}, 2),
        rec(LINE, LINE_ID, {}, { [LINES]: ORDER_ID }),
        // Slip 1, taken: two lines of this line, one of another line.
        slip(1, s.takenState),
        slipLine(1, 1, '2'),
        slipLine(2, 1, '1.5'),
        slipLine(3, 1, '7', OTHER_LINE_ID),
        // Slip 2, taken and then returned in full: cancelled.
        slip(2, s.takenState),
        slipLine(4, 2, '4'),
        back(1, 2, s.returnedState),
        // Slip 3, taken; its return is not yet returned: still counted.
        slip(3, s.takenState),
        slipLine(5, 3, '0.5'),
        back(2, 3, notReturned),
        // Slip 4, prepared but not taken.
        slip(4, s.takenState.replace(/_taken$/u, '_ready')),
        slipLine(6, 4, '9'),
    ];
}
async function setup(change = () => { }, part = false) {
    const { storage, projections } = await release(part);
    const view = {
        tenantId: 'tenant',
        environmentId: 'environment',
        principalId: 'principal',
        requestId: 'request',
        entryPolicyVersion: 'policy',
        pointer: { fence: 1, pointerId: 'pointer' },
        schemaVersion: 'northstar.request-runtime-view/v1',
        release: { releaseId: 'release-1', contentHash: 'hash-1' },
        projections: structuredClone(projections),
    };
    const f = { records: await world(), denied: new Set(), calls: [] };
    change(f);
    const gateway = {
        async invoke(v, request) {
            const args = request.arguments;
            f.calls.push({ queryId: request.queryId, arguments: args });
            const query = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(v, request.queryId);
            strict_1.default.ok(query && query.queryType !== 'aggregate');
            if (f.denied.has(query.permissionId))
                throw new semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError(request.queryId, v);
            const row = v.projections.query.payload.queries.find((q) => q.queryId === request.queryId);
            const selected = new Set(row.selections.map((x) => x.fieldId));
            const scope = query.legalEntityScope?.operand.parameterId;
            strict_1.default.ok(scope && typeof args[scope] === 'string', 'unscoped read');
            const targets = args.relationTargets;
            if (targets !== undefined)
                strict_1.default.ok(query.queryType === 'get' &&
                    targets.length >= 1 &&
                    targets.length <= 4 &&
                    new Set(targets).size === targets.length &&
                    targets.every((t) => storage.relations.some((r) => r.relationId === t &&
                        r.sourceEntityId === query.sourceEntityId)), 'malformed relation targets');
            const list = args.list;
            const reference = list?.referenceScope;
            if (reference)
                strict_1.default.ok(storage.relations.some((r) => r.relationId === reference.relationId &&
                    r.sourceEntityId === query.sourceEntityId &&
                    r.ownership === 'reference'), 'reference scope is not a reference of the queried entity');
            const parent = list?.parentScope;
            if (parent)
                strict_1.default.ok(storage.relations.some((r) => r.relationId === parent.relationId &&
                    r.sourceEntityId === query.sourceEntityId &&
                    r.ownership === 'parentScopedChild'), 'parent scope is not the parent of the queried entity');
            const within = reference ?? parent;
            const found = f.records
                .filter((r) => r.entityId === query.sourceEntityId &&
                r.company === args[scope] &&
                (args.includeArchived === true || !r.archived) &&
                (query.queryType === 'get'
                    ? r.recordId === args.recordId
                    : !within || r.links[within.relationId] === within.recordId))
                .sort((a, b) => (a.recordId < b.recordId ? -1 : 1));
            const dto = (r) => ({
                entityId: r.entityId,
                recordId: r.recordId,
                archived: r.archived,
                revision: r.revision,
                values: Object.fromEntries(Object.entries(structuredClone(r.fields)).filter(([k]) => selected.has(k))),
                ...(targets
                    ? {
                        relationLabels: Object.fromEntries(targets
                            .filter((t) => !f.unstated?.has(t))
                            .map((t) => [
                            t,
                            { label: null, recordId: r.links[t] ?? null },
                        ])),
                    }
                    : {}),
            });
            let result;
            if (query.queryType === 'get')
                result = {
                    kind: 'semanticQueryResult',
                    outcome: found.length ? 'exact' : 'not-found',
                    queryId: request.queryId,
                    records: found.map(dto),
                    schemaVersion: 'northstar.semantic-query-result/v1',
                };
            else {
                const pageSize = Number(list.pageSize);
                const offset = list.cursor === null ? 0 : Number(list.cursor);
                const page = found.slice(offset, offset + pageSize);
                const hasMore = offset + page.length < found.length;
                result = {
                    kind: 'semanticQueryResult',
                    outcome: 'exact',
                    queryId: request.queryId,
                    records: page.map(dto),
                    schemaVersion: 'northstar.semantic-query-result/v1',
                    listCoverage: {
                        schemaVersion: index_js_4.SHARED_LIST_RESULT_VERSION,
                        effectivePageSize: pageSize,
                        requestedPageSize: pageSize,
                        hasMore,
                        nextCursor: hasMore ? String(offset + page.length) : null,
                        includeArchived: false,
                        matchMode: 'substring',
                        pageOffset: offset,
                        parentScope: parent ?? null,
                        ...(reference ? { referenceScope: reference } : {}),
                        projectedSearchValueCount: 0,
                        returnedCount: page.length,
                        totalCount: found.length,
                        truncatedByMaximum: false,
                        search: '',
                        sort: [],
                    },
                };
            }
            f.tamper?.(request.queryId, result, f.calls.length, f);
            return result;
        },
    };
    const input = {
        gateway,
        view,
        release: { releaseId: 'release-1', contentHash: 'hash-1', storage },
        lines: LINES,
        line: READ_LINE,
        queryPolicyNarrowing: 'none',
    };
    return { f, input };
}
const stored = (f, recordId) => f.records.find((r) => r.recordId === recordId);
const HELD_GAP = {
    status: 'unavailable',
    reason: 'reservationsCannotReferenceLine',
    message: 'Reservations in this release cannot refer to this line, so what they hold for it is not known.',
};
async function unavailable(name, change, reason, input = (i) => i) {
    const { input: base_ } = await setup(change);
    const result = await (0, reservation_line_figures_js_1.readReservationLineFigures)(input(base_));
    strict_1.default.equal(result.shipped.status, 'unavailable', `${name}: stated shipped it should have withheld`);
    strict_1.default.equal(result.shipped.status === 'unavailable' && result.shipped.reason, reason, `${name}: unavailable for ${JSON.stringify(result.shipped)}`);
    strict_1.default.equal(result.figures, null, `${name}: stated figures`);
}
(0, node_test_1.default)('net shipped counts taken slips of this line, less full returns', async () => {
    const { f, input } = await setup();
    const result = await (0, reservation_line_figures_js_1.readReservationLineFigures)(input);
    // 2 + 1.5 (slip 1) + 0.5 (slip 3); slip 2 was returned, slip 4 not taken,
    // and the 7 on slip 1 was taken for another line.
    strict_1.default.deepEqual(result.shipped, { status: 'available', quantity: '4' }, 'net shipped of the line');
    // Held is never guessed: the release cannot link a reservation here.
    strict_1.default.deepEqual(result.held, HELD_GAP, 'held of the line');
    strict_1.default.equal(result.figures, null);
    // Only the release's own get and list queries, each in the line's company.
    const s = await S();
    const used = new Set(f.calls.map((c) => c.queryId));
    for (const queryId of used)
        strict_1.default.match(queryId, /custom_dispatch_order(?:_lines)?(?:_stock_\w+)?_(?:get|list)$/u);
    strict_1.default.ok(used.has(s.lineQueryId) && used.has(s.returnQueryId));
    strict_1.default.ok(f.calls.every((c) => c.arguments.includeArchived === false), 'an archived record was read');
});
(0, node_test_1.default)('held stays unavailable even when a release could link reservations', async () => {
    const { input } = await setup();
    const { storage } = input.release;
    const relation = storage.relations.find((r) => r.relationId === `${line_stock_fixture_js_1.NS}:relation.reservation_order_line`);
    const result = await (0, reservation_line_figures_js_1.readReservationLineFigures)({
        ...input,
        release: {
            ...input.release,
            storage: {
                ...storage,
                relations: [
                    ...storage.relations,
                    { ...relation, targetEntityId: LINE },
                ],
            },
        },
    });
    strict_1.default.equal(result.held.status, 'unavailable');
    strict_1.default.equal(result.held.status === 'unavailable' && result.held.reason, 'binding', 'a linkable release read held as known');
    strict_1.default.equal(result.figures, null);
});
(0, node_test_1.default)('every page of slip lines is counted, and an incomplete list withholds shipped', async () => {
    const s = await S();
    const many = (f) => {
        for (let n = 0; n < 150; n += 1)
            f.records.push({
                ...stored(f, id(201)),
                recordId: id(5000 + n),
                fields: { [s.lineQuantityFieldId]: '0.01', [UNIT]: 'EA' },
            });
    };
    const { input } = await setup(many);
    const result = await (0, reservation_line_figures_js_1.readReservationLineFigures)(input);
    strict_1.default.deepEqual(result.shipped, { status: 'available', quantity: '5.5' }, 'paged slip lines: wrong shipped');
    await unavailable('overlapping pages with the same total', (f) => {
        many(f);
        let previous;
        f.tamper = (queryId, r) => {
            if (queryId !== s.lineQueryId)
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
    await unavailable('a page that drops a row', (f) => {
        many(f);
        f.tamper = (queryId, r) => {
            const c = r.listCoverage;
            if (queryId === s.lineQueryId && c?.pageOffset === 100) {
                r.records.pop();
                c.returnedCount = Number(c.returnedCount) - 1;
                c.totalCount = Number(c.totalCount) - 1;
            }
        };
    }, 'incomplete');
    await unavailable('a reference scope the source ignored', (f) => (f.tamper = (queryId, r) => {
        if (queryId === s.lineQueryId)
            delete r.listCoverage.referenceScope;
    }), 'incomplete');
    await unavailable('a truncated list', (f) => (f.tamper = (queryId, r) => {
        if (queryId === s.returnQueryId)
            r.listCoverage.truncatedByMaximum = true;
    }), 'incomplete');
    await unavailable('a requested link not stated', (f) => (f.unstated = new Set([s.lineParentRelationId])), 'incomplete');
});
(0, node_test_1.default)('a denied or narrowed read states no shipped quantity', async () => {
    const s = await S();
    const permission = (entityId) => entityId.replace(':entity.', ':permission.') + '_read';
    for (const [name, entityId] of [
        ['no order grant', ORDER],
        ['no lines grant', LINE],
        ['no slip line grant', s.lineEntityId],
        ['no slip grant', s.slipEntityId],
        ['no return grant', s.returnEntityId],
    ])
        await unavailable(name, (f) => f.denied.add(permission(entityId)), 'access');
    for (const narrowing of ['configured', undefined])
        await unavailable(`narrowing ${String(narrowing)}`, () => { }, 'narrowed', (i) => ({
            ...i,
            queryPolicyNarrowing: narrowing,
        }));
});
(0, node_test_1.default)('released filters cannot hide shipments or returns from a line total', async () => {
    const { definition, storage } = await release();
    const model = (0, index_js_1.parseNormalizedApplicationPackageJson)(definition);
    const settlement = await S();
    for (const id of [settlement.lineQueryId, settlement.returnQueryId]) {
        const { input } = await setup();
        const queries = input.view.projections.query.payload
            .queries;
        const list = queries.find((q) => q.queryId === id);
        strict_1.default.equal(list.tier, 'q0');
        const filter = {
            kind: 'booleanPredicate',
            schemaVersion: 'v6',
            value: false,
        };
        list.tier = 'q1';
        list.filter = filter;
        list.filterPlan = (0, index_js_2.lowerQueryPredicate)(filter, String(list.sourceEntityId), model, storage);
        strict_1.default.equal((0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(input.view, id)?.tier, 'q1');
        const result = await (0, reservation_line_figures_js_1.readReservationLineFigures)(input);
        strict_1.default.equal(result.shipped.status, 'unavailable', 'filtered sources gave a shipment total');
        strict_1.default.equal(result.shipped.reason, 'narrowed');
        strict_1.default.equal(result.figures, null);
    }
});
(0, node_test_1.default)('stale, changed or other-release facts withhold shipped', async () => {
    await unavailable('stale release', () => { }, 'release', (i) => ({
        ...i,
        line: { ...i.line, releaseId: 'release-0' },
    }));
    await unavailable('stale line revision', () => { }, 'changed', (i) => ({
        ...i,
        line: { ...i.line, lineRevision: 0 },
    }));
    await unavailable('line changed while reading', (f) => (f.tamper = (queryId, _r, _call, g) => {
        if (queryId === `${line_stock_fixture_js_1.NS}:query.custom_dispatch_order_lines_get`)
            stored(g, LINE_ID).revision += 1;
    }), 'changed');
    await unavailable('unknown lines', () => { }, 'binding', (i) => ({
        ...i,
        lines: `${line_stock_fixture_js_1.NS}:relation.sales_order_line_order`,
    }));
});
(0, node_test_1.default)('a return confirmed while counting, under a stable order and line, withholds shipped', async () => {
    const s = await S();
    const A = id(107);
    const B = id(108);
    const slip = (recordId) => ({
        entityId: s.slipEntityId,
        recordId,
        company: COMPANY,
        archived: false,
        revision: 1,
        fields: { [s.slipStateFieldId]: s.takenState },
        links: { [s.slipHostRelationId]: ORDER_ID },
    });
    const slipLine = (recordId, slipId, quantity) => ({
        entityId: s.lineEntityId,
        recordId,
        company: COMPANY,
        archived: false,
        revision: 1,
        fields: { [s.lineQuantityFieldId]: quantity, [UNIT]: 'EA' },
        links: {
            [s.lineParentRelationId]: slipId,
            [s.lineOriginRelationId]: LINE_ID,
            [s.lineItemRelationId]: ITEM_ID,
        },
    });
    const back = (recordId, slipId, state) => ({
        entityId: s.returnEntityId,
        recordId,
        company: COMPANY,
        archived: false,
        revision: 1,
        fields: { [s.returnStateFieldId]: state },
        links: {
            [s.returnSlipRelationId]: slipId,
            [s.returnHostRelationId]: ORDER_ID,
        },
    });
    const draft = s.returnedState.replace(/_returned$/u, '_draft');
    // Slips A (4) and B (2) issued; A's slip line is read first.
    const issued = (f, extra = []) => {
        f.records = [
            stored(f, ORDER_ID),
            stored(f, LINE_ID),
            slip(A),
            slip(B),
            slipLine(id(207), A, '4'),
            slipLine(id(208), B, '2'),
            ...extra,
        ];
    };
    const listOf = (r, slipId) => r.listCoverage?.referenceScope !== undefined &&
        r.listCoverage.referenceScope.recordId === slipId;
    const shippedOnce = async (change) => {
        const { f, input } = await setup(change);
        return { f, result: await (0, reservation_line_figures_js_1.readReservationLineFigures)(input) };
    };
    // Stable, the two slips count 6 on both passes.
    const stable = await shippedOnce((f) => issued(f));
    strict_1.default.deepEqual(stable.result.shipped, { status: 'available', quantity: '6' }, 'two issued slips: wrong shipped');
    // Astra's case: A is read before its return; returns of A and then B are
    // confirmed; B is then read. Only 6 -> 2 -> 0 ever existed; 4 never did.
    // The order and line are never touched.
    let confirmed = false;
    const astra = await shippedOnce((f) => {
        issued(f);
        f.tamper = (queryId, r, _call, g) => {
            if (confirmed || queryId !== s.returnQueryId || !listOf(r, A))
                return;
            confirmed = true;
            g.records.push(back(id(307), A, s.returnedState));
            g.records.push(back(id(308), B, s.returnedState));
        };
    });
    strict_1.default.ok(confirmed, 'the returns were never confirmed mid-count');
    strict_1.default.notDeepEqual(astra.result.shipped, { status: 'available', quantity: '4' }, 'returns confirmed mid-count: stated a total that never existed');
    strict_1.default.equal(stored(astra.f, ORDER_ID).revision, 2);
    strict_1.default.equal(stored(astra.f, LINE_ID).revision, 1);
    strict_1.default.deepEqual(astra.result.shipped, {
        status: 'unavailable',
        reason: 'changed',
        message: 'What this line has taken changed while it was read.',
    }, 'returns confirmed mid-count: unavailable for');
    strict_1.default.equal(astra.result.figures, null);
    // A draft return of A already listed and read, then confirmed: only that
    // return's state and revision move.
    let flipped = false;
    await unavailable('a listed draft return confirmed after it was read', (f) => {
        issued(f, [back(id(307), A, draft)]);
        f.tamper = (_queryId, r, _call, g) => {
            const [record] = r.records ?? [];
            if (flipped ||
                r.listCoverage !== undefined ||
                record?.recordId !== id(307))
                return;
            flipped = true;
            const read = stored(g, id(307));
            read.fields = { [s.returnStateFieldId]: s.returnedState };
            read.revision += 1;
        };
    }, 'changed');
    strict_1.default.ok(flipped, 'the draft return was never confirmed mid-count');
    // A return added after A's returns were listed, still a draft: shipped
    // itself would not move, but the facts did.
    let added = false;
    await unavailable('a draft return added after the returns were listed', (f) => {
        issued(f);
        f.tamper = (queryId, r, _call, g) => {
            if (added || queryId !== s.returnQueryId || !listOf(r, A))
                return;
            added = true;
            g.records.push(back(id(307), A, draft));
        };
    }, 'changed');
    strict_1.default.ok(added, 'the draft return was never added mid-count');
});
(0, node_test_1.default)('mixed identity, missing and malformed facts are never counted', async () => {
    const s = await S();
    for (const [name, change, reason] of [
        [
            'line of another order',
            (f) => (stored(f, LINE_ID).links[LINES] = OTHER_ORDER_ID),
            'identity',
        ],
        [
            'slip line of another item',
            (f) => (stored(f, id(201)).links[s.lineItemRelationId] = OTHER_ITEM_ID),
            'identity',
        ],
        [
            'slip line in another unit',
            (f) => (stored(f, id(201)).fields[UNIT] = 'EA '),
            'identity',
        ],
        [
            'slip on another order',
            (f) => (stored(f, id(101)).links[s.slipHostRelationId] = OTHER_ORDER_ID),
            'identity',
        ],
        [
            'return to another order',
            (f) => (stored(f, id(301)).links[s.returnHostRelationId] = OTHER_ORDER_ID),
            'identity',
        ],
        [
            'archived slip',
            (f) => (stored(f, id(101)).archived = true),
            'missing',
        ],
        [
            'slip line without quantity',
            (f) => (stored(f, id(201)).fields[s.lineQuantityFieldId] = null),
            'quantity',
        ],
        [
            'negative slip line',
            (f) => (stored(f, id(201)).fields[s.lineQuantityFieldId] = '-1'),
            'quantity',
        ],
        [
            'slip line beyond precision',
            (f) => (stored(f, id(201)).fields[s.lineQuantityFieldId] =
                '1.0000000000000000001'),
            'quantity',
        ],
    ])
        await unavailable(name, change, reason);
});
(0, node_test_1.default)('a part return leaves the rest shipped; a return without lines takes all of it back', async () => {
    const s = await S(true);
    const own = s.returnLine;
    strict_1.default.ok(own, 'the settlement names no return lines');
    strict_1.default.equal((await S()).returnLine, undefined, 'a whole return gained lines');
    const back = (n, state) => ({
        entityId: s.returnEntityId,
        recordId: id(400 + n),
        company: COMPANY,
        archived: false,
        revision: 1,
        fields: { [s.returnStateFieldId]: state },
        links: {
            [s.returnSlipRelationId]: id(101),
            [s.returnHostRelationId]: ORDER_ID,
        },
    });
    const backLine = (n, of, line, quantity) => ({
        entityId: own.entityId,
        recordId: id(500 + n),
        company: COMPANY,
        archived: false,
        revision: 1,
        fields: { [own.quantityFieldId]: quantity },
        links: {
            [own.parentRelationId]: id(400 + of),
            [own.originalLineRelationId]: id(200 + line),
        },
    });
    const shipped = async (more) => {
        const { input } = await setup((f) => f.records.push(...more), true);
        const result = await (0, reservation_line_figures_js_1.readReservationLineFigures)(input);
        return result.shipped.status === 'available'
            ? result.shipped.quantity
            : result.shipped.reason;
    };
    // Slip 1 holds 2 and 1.5 of this line, slip 3 holds 0.5.
    strict_1.default.equal(await shipped([]), '4');
    const some = [
        back(1, s.returnedState),
        backLine(1, 1, 1, '0.5'),
        backLine(2, 1, 3, '6'),
        back(2, s.returnedState),
        backLine(3, 2, 1, '1'),
    ];
    strict_1.default.equal(await shipped(some), '2.5', 'the rest of the slip is still out');
    strict_1.default.equal(await shipped([
        ...some,
        back(3, s.returnedState.replace(/_returned$/u, '_ready')),
        backLine(4, 3, 2, '1.5'),
    ]), '2.5', 'a return still waiting put nothing back');
    strict_1.default.equal(await shipped([...some, back(3, s.returnedState)]), '0.5');
    strict_1.default.equal(await shipped([...some, backLine(5, 2, 1, '1')]), 'quantity', 'more back than was taken is not a figure');
});
