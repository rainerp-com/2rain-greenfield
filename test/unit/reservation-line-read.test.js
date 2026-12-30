"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUILDER-RESERVE-READ-1: read one live line of an owner-built order for a
 * proposed reservation, through the pinned view's gateway only. The release
 * is a real compiled one (a dispatch order with renamed fields, a test case
 * only). The gateway double applies what the policy gateway applies: the
 * actor's read grant per query, the selected company, archiving, revisions.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/compiler/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const release_envelope_js_1 = require("../../packages/customization/src/release-envelope.js");
const reservation_line_read_js_1 = require("../../packages/postgres-provider/src/reservation-line-read.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const helpers_js_1 = require("../compiler/helpers.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const LINES = (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_parent');
const ORDER = (0, line_stock_fixture_js_1.ent)('dispatch_order');
const LINE = (0, line_stock_fixture_js_1.ent)('dispatch_order_lines');
const ITEM = `${line_stock_fixture_js_1.NS}:entity.item`;
const LOCATION = `${line_stock_fixture_js_1.NS}:entity.location`;
const STATE = `${line_stock_fixture_js_1.NS}:derived_state_field.machine.custom_dispatch_order`;
const RELEASED = `${line_stock_fixture_js_1.NS}:state.custom_dispatch_order_released`;
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const COMPANY = id(1);
const OTHER_COMPANY = id(2);
const ORDER_ID = id(10);
const LINE_ID = id(11);
const OTHER_ORDER_ID = id(12);
const ITEM_ID = id(20);
const LOCATION_ID = id(30);
// Every role renamed: Product, Requested, Measure, Ship from, Entries.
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
// The same order with its place on the header instead of each line.
const HEADER_PLACE = (0, line_stock_fixture_js_1.rel)('dispatch_order_ship_from');
const headerChain = chain.map((step) => step.kind === 'changeSet'
    ? {
        ...step,
        patches: step.patches.map((patch) => patch.label === 'Ship from' ? { ...patch, entity: ORDER } : patch),
    }
    : step.kind === 'declareLineStock'
        ? { ...step, location: { on: 'header', link: HEADER_PLACE } }
        : step);
const compiled = new Map();
function release(header = false) {
    if (!compiled.has(header))
        compiled.set(header, (async () => {
            const result = await (0, index_js_2.compileInSandbox)({
                acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
                base: (0, line_stock_fixture_js_1.base)(),
                chain: (header ? headerChain : chain)
                    .map(line_stock_fixture_js_1.parse)
                    .map((p) => (0, index_js_2.preparePatchForRecording)(p)),
                tip: (0, line_stock_fixture_js_1.serializeRelease)((0, line_stock_fixture_js_1.tip)()),
            });
            strict_1.default.ok(result.status === 'compiled', JSON.stringify(result).slice(0, 1500));
            const last = (0, release_envelope_js_1.parseSerializedRelease)(result.steps.at(-1).release);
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
                storage: payload(index_js_1.PROJECTION_FAMILY_IDS.storageTarget),
                projections: {
                    operation: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.operation, index_js_1.PROJECTION_FAMILY_IDS.operationCatalog),
                    surface: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.surface, index_js_1.PROJECTION_FAMILY_IDS.surfaceManifest),
                    query: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.query, index_js_1.PROJECTION_FAMILY_IDS.queryCatalog),
                },
            };
        })());
    return compiled.get(header);
}
const PRODUCT = (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_product');
const PLACE = (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_ship_from');
const QTY = (0, line_stock_fixture_js_1.fld)('dispatch_order_lines_requested');
const MEASURE = (0, line_stock_fixture_js_1.fld)('dispatch_order_lines_measure');
const BASE_UNIT = `${line_stock_fixture_js_1.NS}:field.item_base_unit`;
/** One live order, line, item and location, as a person entered them. */
function world() {
    return [
        {
            entityId: ORDER,
            recordId: ORDER_ID,
            company: COMPANY,
            archived: false,
            revision: 3,
            fields: { [(0, line_stock_fixture_js_1.fld)('dispatch_order_name')]: 'D-1', [STATE]: RELEASED },
            links: {},
        },
        {
            entityId: LINE,
            recordId: LINE_ID,
            company: COMPANY,
            archived: false,
            revision: 2,
            fields: {
                [(0, line_stock_fixture_js_1.fld)('dispatch_order_lines_line_number')]: 1,
                [QTY]: '4.500',
                [MEASURE]: 'ea',
            },
            links: { [LINES]: ORDER_ID, [PRODUCT]: ITEM_ID, [PLACE]: LOCATION_ID },
        },
        {
            entityId: ITEM,
            recordId: ITEM_ID,
            company: null,
            archived: false,
            revision: 1,
            fields: {
                [`${line_stock_fixture_js_1.NS}:field.item_sku`]: 'SKU-1',
                [BASE_UNIT]: 'ea',
                [`${line_stock_fixture_js_1.NS}:field.item_inventory_policy`]: `${line_stock_fixture_js_1.NS}:option.item_inventory_policy_stocked`,
            },
            links: {},
        },
        {
            entityId: LOCATION,
            recordId: LOCATION_ID,
            company: null,
            archived: false,
            revision: 1,
            fields: {
                [`${line_stock_fixture_js_1.NS}:field.location_status`]: `${line_stock_fixture_js_1.NS}:option.location_status_usable`,
            },
            links: {},
        },
    ];
}
/** The same records with the place stored on the order. */
function headerWorld() {
    const records = world();
    delete records[1].links[PLACE];
    records[0].links[HEADER_PLACE] = LOCATION_ID;
    return records;
}
async function setup(change = () => { }, header = false) {
    const { storage, projections } = await release(header);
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
    const f = {
        records: header ? headerWorld() : world(),
        denied: new Set(),
        calls: [],
    };
    change(f);
    f.catalog?.(view.projections.query.payload.queries);
    const gateway = {
        async invoke(v, request) {
            const args = request.arguments;
            f.calls.push({ queryId: request.queryId, arguments: args });
            const query = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(v, request.queryId);
            if (f.denied.has(query.permissionId))
                throw new semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError(request.queryId, v);
            // As the gateway and interpreter rule relationTargets: one to four
            // distinct compiled relations whose source is the queried entity.
            const targets = args.relationTargets;
            if (targets !== undefined &&
                (!Array.isArray(targets) ||
                    targets.length === 0 ||
                    targets.length > 4 ||
                    new Set(targets).size !== targets.length ||
                    targets.some((t) => !storage.relations.some((r) => r.relationId === t &&
                        r.sourceEntityId === query.sourceEntityId))))
                throw new Error(`malformed relation targets ${JSON.stringify(targets)}`);
            // The pinned catalog row's selections are the only values a get states.
            const row = v.projections.query.payload.queries.find((q) => q.queryId === request.queryId);
            const selected = new Set(row.selections.map((sel) => sel.fieldId));
            const scope = query.legalEntityScope?.operand.parameterId;
            const found = f.records.filter((r) => r.entityId === query.sourceEntityId &&
                r.recordId === args.recordId &&
                (scope ? r.company === args[scope] : true) &&
                (args.includeArchived === true || !r.archived));
            f.afterRead?.(f.calls.length, f);
            return {
                kind: 'semanticQueryResult',
                outcome: found.length ? 'exact' : 'not-found',
                queryId: request.queryId,
                records: found.map((r) => ({
                    entityId: r.entityId,
                    recordId: r.recordId,
                    archived: r.archived,
                    revision: r.revision,
                    values: Object.fromEntries(Object.entries(structuredClone(r.fields)).filter(([k]) => selected.has(k))),
                    ...(Array.isArray(targets)
                        ? {
                            relationLabels: Object.fromEntries(targets
                                .filter((t) => !f.unstated?.has(t))
                                .map((t) => [
                                t,
                                { label: null, recordId: r.links[t] ?? null },
                            ])),
                        }
                        : {}),
                })),
                schemaVersion: 'northstar.semantic-query-result/v1',
                unsupportedReason: null,
            };
        },
    };
    const input = {
        gateway,
        view,
        release: { releaseId: 'release-1', contentHash: 'hash-1', storage },
        lines: LINES,
        orderId: ORDER_ID,
        lineId: LINE_ID,
        legalEntityId: COMPANY,
    };
    return { f, input };
}
const record = (f, entityId) => f.records.find((r) => r.entityId === entityId);
async function refused(name, change, reason, input = (i) => i) {
    const { input: base_ } = await setup(change);
    try {
        await (0, reservation_line_read_js_1.readReservationOrderLine)(input(base_));
    }
    catch (error) {
        strict_1.default.ok(error instanceof reservation_line_read_js_1.ReservationLineReadError, `${name}: ${String(error)}`);
        strict_1.default.equal(error.reason, reason, `${name}: refused for ${error.reason}: ${error.message}`);
        return;
    }
    strict_1.default.fail(`${name}: read a line it should have refused`);
}
(0, node_test_1.default)('a live released line reads as the subject of a proposed reservation', async () => {
    const { f, input } = await setup();
    const read = await (0, reservation_line_read_js_1.readReservationOrderLine)(input);
    strict_1.default.deepEqual(read, {
        releaseId: 'release-1',
        legalEntityId: COMPANY,
        orderId: ORDER_ID,
        orderRevision: 3,
        lineId: LINE_ID,
        lineRevision: 2,
        itemId: ITEM_ID,
        locationId: LOCATION_ID,
        unit: 'ea',
        quantity: '4.500',
        availability: 'notEvaluated',
    });
    // Only the release's own get queries; the company only on scoped reads.
    strict_1.default.deepEqual(f.calls.map((c) => c.queryId), [
        `${line_stock_fixture_js_1.NS}:query.custom_dispatch_order_get`,
        `${line_stock_fixture_js_1.NS}:query.custom_dispatch_order_lines_get`,
        `${line_stock_fixture_js_1.NS}:query.item_get`,
        `${line_stock_fixture_js_1.NS}:query.location_get`,
        `${line_stock_fixture_js_1.NS}:query.custom_dispatch_order_get`,
        `${line_stock_fixture_js_1.NS}:query.custom_dispatch_order_lines_get`,
    ]);
    for (const call of f.calls)
        for (const key of Object.keys(call.arguments))
            strict_1.default.match(key, /^(?:recordId|includeArchived|relationTargets|northstar\.app:parameter\..+_legal_entity_scope)$/u);
    // The line's get asks for its order, product and place links; the order
    // (whose place is on the line), product and place gets ask for none.
    strict_1.default.deepEqual(f.calls.map((c) => c.arguments.relationTargets), [
        undefined,
        [LINES, PRODUCT, PLACE],
        undefined,
        undefined,
        undefined,
        [LINES, PRODUCT, PLACE],
    ]);
    strict_1.default.ok(f.calls.every((c) => c.arguments.includeArchived === false));
    // Reading wrote nothing.
    strict_1.default.deepEqual(f.records, world());
});
(0, node_test_1.default)('access is required to the order, its lines, the product and the place', async () => {
    for (const [name, permission] of [
        ['no order grant', 'custom_dispatch_order_read'],
        ['no lines grant', 'custom_dispatch_order_lines_read'],
        ['no product grant', 'item_read'],
        ['no place grant', 'location_read'],
    ])
        await refused(name, (f) => f.denied.add(`${line_stock_fixture_js_1.NS}:permission.${permission}`), 'access');
    // A grant withdrawn between the first reads and the recheck.
    await refused('lines grant withdrawn mid-read', (f) => (f.afterRead = (n, g) => {
        if (n === 4)
            g.denied.add(`${line_stock_fixture_js_1.NS}:permission.custom_dispatch_order_lines_read`);
    }), 'access');
});
(0, node_test_1.default)('the release, company and order must be the selected ones', async () => {
    await refused('stale release', () => { }, 'release', (i) => ({
        ...i,
        release: { ...i.release, contentHash: 'hash-0' },
    }));
    await refused('order in another company', (f) => (record(f, ORDER).company = OTHER_COMPANY), 'missing');
    await refused('line in another company', (f) => (record(f, LINE).company = OTHER_COMPANY), 'missing');
    await refused('company not selected', () => { }, 'missing', (i) => ({
        ...i,
        legalEntityId: OTHER_COMPANY,
    }));
    await refused('line of another order', (f) => (record(f, LINE).links[LINES] = OTHER_ORDER_ID), 'order');
    await refused('archived line', (f) => (record(f, LINE).archived = true), 'missing');
    await refused('order not released', (f) => (record(f, ORDER).fields[STATE] =
        `${line_stock_fixture_js_1.NS}:state.custom_dispatch_order_open`), 'state');
    await refused('unknown lines', () => { }, 'binding', (i) => ({
        ...i,
        lines: `${line_stock_fixture_js_1.NS}:relation.sales_order_line_order`,
    }));
    await refused('physical column as lines', () => { }, 'input', (i) => ({
        ...i,
        lines: 'nsm_c_d5ki4huhynpadbvxepvbrjb3m2w3is7g7e3t6kvnydnv5zvoz7qa',
    }));
    await refused('order id not an id', () => { }, 'input', (i) => ({ ...i, orderId: 'ORDER-1' }));
    await refused('storage of another release', () => { }, 'binding', (i) => ({
        ...i,
        release: {
            ...i.release,
            storage: {
                ...i.release.storage,
                entities: i.release.storage.entities.filter((e) => e.entityId !== LINE),
            },
        },
    }));
});
(0, node_test_1.default)('product, place, quantity and unit must be complete and valid', async () => {
    const cases = [
        ['no product', (f) => delete record(f, LINE).links[PRODUCT], 'item'],
        ['product gone', (f) => (record(f, ITEM).archived = true), 'missing'],
        [
            'product not stocked',
            (f) => (record(f, ITEM).fields[`${line_stock_fixture_js_1.NS}:field.item_inventory_policy`] =
                `${line_stock_fixture_js_1.NS}:option.item_inventory_policy_not_stocked`),
            'item',
        ],
        [
            'product without unit',
            (f) => (record(f, ITEM).fields[BASE_UNIT] = ' '),
            'item',
        ],
        ['no place', (f) => (record(f, LINE).links[PLACE] = null), 'location'],
        [
            'place not usable',
            (f) => (record(f, LOCATION).fields[`${line_stock_fixture_js_1.NS}:field.location_status`] =
                `${line_stock_fixture_js_1.NS}:option.location_status_blocked`),
            'location',
        ],
        [
            'zero quantity',
            (f) => (record(f, LINE).fields[QTY] = '0.000'),
            'quantity',
        ],
        [
            'negative quantity',
            (f) => (record(f, LINE).fields[QTY] = '-1'),
            'quantity',
        ],
        [
            'missing quantity',
            (f) => (record(f, LINE).fields[QTY] = null),
            'quantity',
        ],
        [
            'inexact quantity',
            (f) => (record(f, LINE).fields[QTY] = 4.5),
            'quantity',
        ],
        ['other unit', (f) => (record(f, LINE).fields[MEASURE] = 'box'), 'unit'],
        ['missing unit', (f) => (record(f, LINE).fields[MEASURE] = null), 'unit'],
    ];
    for (const [name, change, reason] of cases)
        await refused(name, change, reason);
});
(0, node_test_1.default)('an order or line changed while it was read refuses', async () => {
    for (const [name, entity] of [
        ['order changed', ORDER],
        ['line changed', LINE],
    ])
        await refused(name, (f) => (f.afterRead = (n, g) => {
            if (n === 4)
                record(g, entity).revision += 1;
        }), 'changed');
});
(0, node_test_1.default)('links come only from requested labels, fields only from selections', async () => {
    // A value keyed by the link never stands in for the stated link.
    await refused('link only in values', (f) => {
        record(f, LINE).fields[LINES] = ORDER_ID;
        record(f, LINE).links[LINES] = OTHER_ORDER_ID;
    }, 'order');
    for (const link of [LINES, PRODUCT, PLACE])
        await refused(`requested link ${link} not stated`, (f) => (f.unstated = new Set([link])), 'binding');
    const unselect = (query, field) => (f) => (f.catalog = (queries) => {
        const row = queries.find((q) => q.queryId === `${line_stock_fixture_js_1.NS}:query.${query}`);
        row.selections = row.selections.filter((s) => s.fieldId !== field);
    });
    for (const [name, query, field] of [
        ['quantity not selected', 'custom_dispatch_order_lines_get', QTY],
        ['unit not selected', 'custom_dispatch_order_lines_get', MEASURE],
        ['state not selected', 'custom_dispatch_order_get', STATE],
        ['base unit not selected', 'item_get', BASE_UNIT],
        ['policy not selected', 'item_get', `${line_stock_fixture_js_1.NS}:field.item_inventory_policy`],
        ['status not selected', 'location_get', `${line_stock_fixture_js_1.NS}:field.location_status`],
    ])
        await refused(name, unselect(query, field), 'binding');
    // Decided from the release before the line is read at all.
    const { f, input } = await setup(unselect('custom_dispatch_order_lines_get', QTY));
    await strict_1.default.rejects((0, reservation_line_read_js_1.readReservationOrderLine)(input), {
        reason: 'binding',
    });
    strict_1.default.ok(!f.calls.some((c) => c.queryId === `${line_stock_fixture_js_1.NS}:query.custom_dispatch_order_lines_get`), 'an unselected quantity was only found after reading the line');
});
(0, node_test_1.default)('the unit is compared exactly and the stored unit returned', async () => {
    for (const [name, line, item] of [
        ['line unit with trailing space', 'ea ', 'ea'],
        ['product unit with trailing space', 'ea', 'ea '],
        ['line unit in other case', 'EA', 'ea'],
    ])
        await refused(name, (f) => {
            record(f, LINE).fields[MEASURE] = line;
            record(f, ITEM).fields[BASE_UNIT] = item;
        }, 'unit');
    const { input } = await setup((f) => {
        record(f, LINE).fields[MEASURE] = 'ea ';
        record(f, ITEM).fields[BASE_UNIT] = 'ea ';
    });
    strict_1.default.equal((await (0, reservation_line_read_js_1.readReservationOrderLine)(input)).unit, 'ea ', 'the stored unit was not returned exactly');
});
(0, node_test_1.default)('a place on the order is requested from the order, not the line', async () => {
    const { f, input } = await setup(() => { }, true);
    const read = await (0, reservation_line_read_js_1.readReservationOrderLine)(input);
    strict_1.default.equal(read.locationId, LOCATION_ID);
    strict_1.default.deepEqual(f.calls.map((c) => c.arguments.relationTargets), [
        [HEADER_PLACE],
        [LINES, PRODUCT],
        undefined,
        undefined,
        [HEADER_PLACE],
        [LINES, PRODUCT],
    ]);
    const { input: noPlace } = await setup((g) => (record(g, ORDER).links[HEADER_PLACE] = null), true);
    await strict_1.default.rejects((0, reservation_line_read_js_1.readReservationOrderLine)(noPlace), { reason: 'location' }, 'an order without a place was read');
});
