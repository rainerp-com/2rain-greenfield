"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// RB-3a: a person never sees a row or field their role cannot open, in any
// report, export, listing, card or AI read path. The gateway's one report
// authorization (`authorizeReportBody`) is driven here through issued views
// with a scripted live policy and a recording executor: a withheld report
// never reaches the executor, so no row, field or file can leave.
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const declared_report_js_1 = require("../../packages/canonical-model/src/declared-report.js");
const item_costs_js_1 = require("../../packages/canonical-model/src/item-costs.js");
const role_reads_js_1 = require("../../packages/canonical-model/src/role-reads.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const report_authorization_js_1 = require("../../packages/runtime/src/report-authorization.js");
const tenantId = 'c1000000-0000-4000-8000-000000000001';
const environmentId = 'c2000000-0000-4000-8000-000000000002';
const principalId = 'c3000000-0000-4000-8000-000000000003';
const company = 'c6000000-0000-4000-8000-000000000006';
const ns = 'northstar.app:';
const F = (local) => ns + 'field.t_' + local;
const SITE = ns + 'relation.t_bill_site';
const LIST = ns + 'query.t_bill_list';
const LIST_READ = ns + 'permission.t_bill_read';
const SITE_LIST = ns + 'query.t_site_list';
const SITE_READ = ns + 'permission.t_site_read';
const REPORT = ns + 'query.custom_report_t_bills';
const MARGIN = F('margin');
const SALARY = F('salary');
const STATUS = F('status');
const SITE_NAME = F('site_name');
const SITE_AREA = F('site_area');
const SITE_ACTIVE = F('site_active');
/** One Bill, under a right of its own. */
const BILL_GET = ns + 'query.t_bill_get';
const BILL_GET_READ = ns + 'permission.t_bill_open';
const listQuery = (queryId, permissionId, entity, fields) => ({
    filter: {
        kind: 'booleanPredicate',
        schemaVersion: 'v0-experimental',
        value: true,
    },
    lifecycle: 'active',
    maximumResultCount: 10_000,
    permissionId,
    queryId,
    queryType: 'list',
    selections: fields.map((fieldId, i) => ({
        fieldId,
        orderKey: i,
        selectionId: queryId + '.' + i,
    })),
    sourceEntityId: entity,
    tier: 'q0',
});
const operand = (fieldId, type, via) => ({
    fieldId,
    type,
    presence: 'optional',
    classification: 'internal',
    ...(via && { via }),
});
/** A grouped report over Bills: Status rows, sum of Margin, filtered by
 * Salary, optionally grouped by a linked Site. */
function report(options = {}) {
    const siteDimension = {
        kind: 'link',
        via: [SITE],
        fieldId: SITE_NAME,
    };
    const all = [
        operand(MARGIN, 'decimal'),
        operand(SALARY, 'decimal'),
        operand(STATUS, 'choice'),
        ...(options.siteGroup || options.siteFilter
            ? [operand(SITE_NAME, 'text', [SITE])]
            : []),
        ...(options.siteAxis ? [operand(SITE_ACTIVE, 'boolean', [SITE])] : []),
        ...(options.siteMeasure ? [operand(SITE_AREA, 'decimal', [SITE])] : []),
    ];
    const siteMeasure = {
        measureId: ns + 'measure.custom_site_area',
        label: 'Site area',
        operator: { kind: 'sum', fieldId: SITE_AREA, via: [SITE] },
    };
    const operands = options.operands ? options.operands(all) : all;
    const body = {
        version: options.version ?? 'grouped-report/v3',
        source: {
            kind: 'generatedCollection',
            grain: 'record',
            listSurfaceId: ns + 'surface.t_bill_list',
            queryId: LIST,
            entityId: ns + 'entity.t_bill',
            readPermissionId: LIST_READ,
            scope: 'company',
        },
        dimensions: [
            { kind: 'direct', fieldId: STATUS },
            ...(options.siteGroup ? [siteDimension] : []),
        ],
        ...(options.siteAxis && {
            columns: { kind: 'direct', fieldId: SITE_ACTIVE, via: [SITE] },
        }),
        filters: [
            { kind: 'equals', fieldId: SALARY },
            ...(options.siteFilter
                ? [{ kind: 'equals', fieldId: SITE_NAME, via: [SITE] }]
                : []),
        ],
        measures: [
            {
                kind: 'inline',
                measureId: ns + 'measure.custom_margin',
                label: 'Margin',
                operator: { kind: 'sum', fieldId: MARGIN },
            },
            ...(options.siteMeasure ? [{ kind: 'inline', ...siteMeasure }] : []),
        ],
        outputs: [{ kind: 'table' }, { kind: 'csv' }],
        links: options.siteGroup ||
            options.siteFilter ||
            options.siteMeasure ||
            options.siteAxis
            ? [
                {
                    via: [SITE],
                    entityId: ns + 'entity.t_site',
                    listSurfaceId: ns + 'surface.t_site_list',
                    queryId: SITE_LIST,
                    readPermissionId: SITE_READ,
                    scope: 'company',
                    required: false,
                },
            ]
            : [],
        operands,
    };
    return {
        queryId: REPORT,
        tier: 'q1',
        profile: 'northstar.grouped-aggregate/v1',
        resultContract: 'northstar.grouped-result/v1',
        surfaceId: ns + 'surface.custom_report_t_bills',
        label: 'Bills',
        revision: {
            reportId: ns + 'report.custom_t_bills',
            revisionId: 'd7000000-0000-4000-8000-000000000007',
            body,
        },
        columns: operands.map((o) => ({
            ...o,
            columnName: String(o.fieldId).split('.').at(-1),
            label: String(o.fieldId),
        })),
        accessPath: {
            table: 't_bill',
            index: 't_bill_report',
            keys: ['tenant_id', 'environment_id', 'legal_entity_id', 'record_id'],
        },
        links: body.links.map((l) => ({
            via: l.via,
            entityId: ns + 'entity.t_site',
            queryId: SITE_LIST,
            readPermissionId: SITE_READ,
            required: false,
            table: 't_site',
            relationColumn: 'site_ref',
            legalEntity: true,
        })),
        measures: [
            {
                measureId: ns + 'measure.custom_margin',
                label: 'Margin',
                operator: { kind: 'sum', fieldId: MARGIN },
            },
            ...(options.siteMeasure ? [siteMeasure] : []),
        ],
    };
}
class ScriptedPolicy {
    denied = new Set();
    /** ROLE-CHOICES-1: denied, but a tick shows records of the type whole. */
    ticked = new Set();
    /** The live epoch a view is issued at, and the epoch decisions report. */
    entryVersion = 'epoch-1';
    decisionVersion = 'epoch-1';
    /** A permission whose decision is answered at another epoch than the rest. */
    epochOf = new Map();
    asked = [];
    async readCurrentVersion() {
        return Object.freeze({ policyVersion: this.entryVersion });
    }
    async authorize(request) {
        this.asked.push(request.permissionId);
        return Object.freeze({
            decision: this.denied.has(request.permissionId)
                ? 'DENY'
                : 'ALLOW',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: this.epochOf.get(request.permissionId) ?? this.decisionVersion,
            ...(this.denied.has(request.permissionId) &&
                this.ticked.has(request.permissionId) && {
                sharedRecord: true,
            }),
        });
    }
}
const projection = (familyId, payloadSchemaVersion, payload) => ({
    artifactRoot: 'b'.repeat(64),
    familyId,
    instanceId: `northstar.bootstrap:projection.${familyId.split('.').at(-1)}`,
    payload,
    payloadSchemaVersion,
    semanticDigest: 'c'.repeat(64),
});
function world(registered, 
/** The query catalog this release has instead. */
catalog = (payload) => payload, surfaces = []) {
    const policy = new ScriptedPolicy();
    const listed = [];
    const executed = [];
    const opened = [];
    const executor = {
        async execute(request) {
            listed.push(request);
            throw new Error('a list read is not part of this fixture');
        },
        async executeGrouped(request) {
            executed.push(request);
            return {
                kind: request.input.export ? 'csv' : 'page',
                served: true,
            };
        },
        async executeReportRecords(request) {
            opened.push(request);
            return {
                kind: 'records',
                served: true,
            };
        },
    };
    const loader = {
        async load(context) {
            const queryPayload = {
                kind: 'queryCatalogPayload',
                schemaVersion: 'northstar.query-catalog-payload/v0-provisional',
                queries: [
                    listQuery(LIST, LIST_READ, ns + 'entity.t_bill', [
                        MARGIN,
                        SALARY,
                        STATUS,
                    ]),
                    listQuery(SITE_LIST, SITE_READ, ns + 'entity.t_site', [
                        SITE_NAME,
                        SITE_AREA,
                        SITE_ACTIVE,
                    ]),
                ],
                groupedReports: [registered],
            };
            return {
                environmentId: context.environmentId,
                pointer: {
                    fence: 7,
                    pointerId: 'c4000000-0000-4000-8000-000000000004',
                },
                projections: {
                    agent: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.agent, 'northstar.agent-discovery-payload/v0-provisional', {
                        kind: 'agentDiscoveryPayload',
                        operations: [],
                        queries: [],
                        schemaVersion: 'northstar.agent-discovery-payload/v0-provisional',
                        surfaces: [],
                        toolIds: ['erp_query'],
                    }),
                    catalog: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.catalog, 'northstar.semantic-model-payload/v0-provisional', {
                        constructs: [],
                        kind: 'semanticModelPayload',
                        schemaVersion: 'northstar.semantic-model-payload/v0-provisional',
                    }),
                    operation: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.operation, 'northstar.operation-catalog-payload/v0-provisional', {
                        kind: 'operationCatalogPayload',
                        operations: [],
                        schemaVersion: 'northstar.operation-catalog-payload/v0-provisional',
                    }),
                    query: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.query, 'northstar.query-catalog-payload/v0-provisional', catalog(queryPayload)),
                    surface: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.surface, 'northstar.surface-manifest-payload/v0-provisional', {
                        kind: 'surfaceManifestPayload',
                        schemaVersion: 'northstar.surface-manifest-payload/v0-provisional',
                        surfaces,
                    }),
                },
                release: {
                    contentHash: 'a'.repeat(64),
                    releaseId: 'c5000000-0000-4000-8000-000000000005',
                },
                tenantId: context.tenantId,
            };
        },
    };
    const identity = Object.freeze({
        environmentId,
        principalId,
        tenantId,
    });
    const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity), loader, policy);
    const gateway = new semantic_query_gateway_js_1.SemanticQueryGateway(policy, executor);
    const as = (work) => entry.run({}, work);
    const request = (extra = {}) => ({
        queryId: REPORT,
        company,
        parameters: {},
        pageSize: 50,
        ...extra,
    });
    return {
        policy,
        executed,
        /** REPORT-OPENS-1: the figures whose records were read. */
        opened,
        open: (extra = {}) => as((view) => gateway.invokeReportRecords(view, {
            ...request(extra),
            figure: { partition: { kind: 'unitless' }, keys: [] },
            offset: 0,
        })),
        /** What reached the executor of a list, which this fixture never answers. */
        lists: listed,
        gateway,
        /** One page (or file) for the viewer, through the gateway's report path. */
        run: (extra = {}) => as((view) => gateway.invokeGrouped(view, request(extra))),
        /** What the report list and the export button read. */
        listed: (exporting = false) => as((view) => gateway.previewReport(view, REPORT, company, exporting)),
        as,
    };
}
const served = (result) => result.kind !== 'unavailable';
const EVERY_GRANT = 'a viewer with every grant was refused the report';
(0, node_test_1.default)('RB-3a L1: a viewer without the report permission of a measured field never gets the report, its listing or its file', async () => {
    const w = world(report());
    strict_1.default.equal((await w.run()).kind, 'page', EVERY_GRANT);
    strict_1.default.equal(await w.listed(), true);
    w.policy.denied.add((0, declared_report_js_1.reportColumnPermission)(MARGIN));
    strict_1.default.equal(served(await w.run()), false, 'a viewer without Margin was served the report');
    strict_1.default.equal(await w.listed(), false, 'a viewer without Margin sees the report listed');
    strict_1.default.equal(served(await w.run({ export: { resultDigest: 'x'.repeat(64) } })), false, 'a viewer without Margin downloaded the file');
    strict_1.default.equal(w.executed.length, 1, 'a withheld run reached the executor');
});
(0, node_test_1.default)('RB-3a L2: a filter-only field is a dependency, even when a stored body omits it from its operand list', async () => {
    const w = world(report());
    w.policy.denied.add((0, declared_report_js_1.reportColumnPermission)(SALARY));
    strict_1.default.equal(served(await w.run()), false, 'a viewer without Salary was served a report filtered by Salary');
    // A stored body is data. Its choices, not its operand list, say what it reads.
    const short = world(report({ operands: (all) => all.filter((o) => o.fieldId !== SALARY) }));
    short.policy.denied.add((0, declared_report_js_1.reportColumnPermission)(SALARY));
    strict_1.default.equal(served(await short.run()), false, 'a body that omits its filter field from operands leaked the filter');
    strict_1.default.equal(short.executed.length, 0);
    strict_1.default.deepEqual((0, report_authorization_js_1.reportBodyFields)(report({ operands: () => [] })).map((f) => f.fieldId), [MARGIN, SALARY, STATUS]);
});
(0, node_test_1.default)('RB-3a L10: grants are live per page; a revocation or a moved epoch withholds the next page', async () => {
    const w = world(report());
    const first = await w.run();
    strict_1.default.equal(first.kind, 'page', EVERY_GRANT);
    w.policy.denied.add((0, declared_report_js_1.reportColumnPermission)(MARGIN));
    strict_1.default.equal(served(await w.run({ cursor: 'page-2' })), false, 'page 2 was served after the field was revoked');
    w.policy.denied.clear();
    // The view was issued at epoch-1; a decision answered at epoch-2 is stale.
    const moved = world(report());
    moved.policy.decisionVersion = 'epoch-2';
    strict_1.default.equal(served(await moved.run({ cursor: 'page-2' })), false, 'a page was served on a decision from another policy epoch');
    strict_1.default.equal(w.executed.length, 1);
    strict_1.default.equal(moved.executed.length, 0);
});
(0, node_test_1.default)('RB-3a export: the file needs the export grant on top of every field', async () => {
    const w = world(report());
    w.policy.denied.add(declared_report_js_1.REPORT_EXPORT_PERMISSION);
    strict_1.default.equal((await w.run()).kind, 'page', EVERY_GRANT);
    strict_1.default.equal(await w.listed(true), false, 'a viewer without the export grant is offered the file');
    strict_1.default.equal(served(await w.run({ export: { resultDigest: 'x'.repeat(64) } })), false, 'a viewer without the export grant downloaded the file');
    strict_1.default.equal(w.executed.length, 1);
});
(0, node_test_1.default)('RB-3a v3 or later: a group-only hidden link is one Restricted group, never open', async () => {
    for (const version of ['grouped-report/v3', 'grouped-report/v4']) {
        const w = world(report({ version, siteGroup: true }));
        w.policy.denied.add(SITE_READ);
        const result = await w.run();
        strict_1.default.equal(result.kind, 'page', version + ': a group-only hidden link must be Restricted, not withheld');
        const plans = w.executed[0].linkFilterPlans;
        strict_1.default.deepEqual(plans, [null], version + ': the hidden link was joined open');
    }
    strict_1.default.equal((0, report_authorization_js_1.restrictedLinksSupported)('grouped-report/v2'), false);
    strict_1.default.equal((0, report_authorization_js_1.restrictedLinksSupported)('grouped-report/v12'), true);
    strict_1.default.equal((0, report_authorization_js_1.restrictedLinksSupported)('grouped-report/v04'), false);
});
(0, node_test_1.default)('RB-3a: a hidden link that also supplies a filter withholds the whole report in v3 and later', async () => {
    for (const version of ['grouped-report/v3', 'grouped-report/v4']) {
        const w = world(report({ version, siteGroup: true, siteFilter: true }));
        w.policy.denied.add(SITE_READ);
        strict_1.default.equal(served(await w.run()), false, version + ': a hidden link filtered the rows as a Restricted group');
        strict_1.default.equal(w.executed.length, 0);
    }
});
(0, node_test_1.default)('RB-3a card and AI paths: the list and aggregate readers never answer a report query ID', async () => {
    // A Today card reads a list count or sum and the AI's erp_query reads
    // registered queries; neither may reach report data around the report gate.
    const w = world(report());
    const request = {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: REPORT,
        arguments: {},
    };
    const reads = {
        invoke: (view) => w.gateway.invoke(view, request),
        invokeAggregate: (view) => w.gateway.invokeAggregate(view, request),
    };
    for (const [name, read] of Object.entries(reads))
        await strict_1.default.rejects(w.as(read), (error) => error instanceof semantic_query_gateway_js_1.NoSuchRegisteredQueryError, name + ' answered a report query');
    strict_1.default.equal(w.executed.length, 0);
});
// Fix round (review findings 1 and 4): each check inside the one authorization
// has its own case, so removing any one of them reds a named test.
(0, node_test_1.default)("RB-3a own grant: a viewer without the report's own grant gets no page, listing or file", async () => {
    const w = world(report());
    strict_1.default.equal((await w.run()).kind, 'page', EVERY_GRANT);
    w.policy.denied.add(REPORT);
    strict_1.default.equal(served(await w.run()), false, "a viewer without the report's own grant was served the report");
    strict_1.default.equal(await w.listed(true), false, "a viewer without the report's own grant sees the report listed");
    strict_1.default.equal(served(await w.run({ export: { resultDigest: 'x'.repeat(64) } })), false, "a viewer without the report's own grant downloaded the file");
    strict_1.default.equal(w.executed.length, 1);
});
(0, node_test_1.default)('RB-3a own grant required: a caller that passes no grant or null is refused by name', async () => {
    const w = world(report());
    const body = report();
    const authorize = (grant) => w.as((view) => w.gateway.authorizeReportBody(view, body, company, false, grant));
    strict_1.default.ok(await authorize(REPORT), 'the released grant must authorize');
    for (const grant of [null, undefined, ''])
        await strict_1.default.rejects(authorize(grant), (error) => error instanceof report_authorization_js_1.ReportGrantMissingError, "a caller without the report's own grant was not refused by name: " +
            String(grant));
    // The argument is required by type: omitting it or passing null does not compile.
    const typeOnly = (view) => [
        // @ts-expect-error the report's own grant is a required argument
        w.gateway.authorizeReportBody(view, body, company, false),
        // @ts-expect-error null is not a grant
        w.gateway.authorizeReportBody(view, body, company, false, null),
    ];
    void typeOnly;
});
(0, node_test_1.default)("RB-3a list grant: a viewer without the source list's read never gets the report", async () => {
    const w = world(report());
    w.policy.denied.add(LIST_READ);
    strict_1.default.equal(served(await w.run()), false, "a viewer without the list's read was served the report");
    strict_1.default.equal(await w.listed(), false);
    strict_1.default.equal(w.executed.length, 0);
});
(0, node_test_1.default)('RB-3a hidden link epoch: a link decision answered at another epoch withholds the report', async () => {
    const w = world(report({ siteGroup: true }));
    w.policy.epochOf.set(SITE_READ, 'epoch-2');
    strict_1.default.equal(served(await w.run()), false, 'a link target allowed at a stale epoch was joined');
    strict_1.default.equal(w.executed.length, 0);
});
(0, node_test_1.default)('RB-3a link field: a viewer who may read the link but not its grouped field gets one Restricted group', async () => {
    const w = world(report({ siteGroup: true }));
    w.policy.denied.add((0, declared_report_js_1.reportColumnPermission)(SITE_NAME));
    strict_1.default.equal((await w.run()).kind, 'page', EVERY_GRANT);
    strict_1.default.deepEqual(w.executed[0].linkFilterPlans, [null], 'a viewer without Site name got Site names as groups');
});
(0, node_test_1.default)('RB-3a measure via: a hidden link that a measure reads through withholds the whole report', async () => {
    const w = world(report({ siteGroup: true, siteMeasure: true }));
    strict_1.default.equal((await w.run()).kind, 'page', EVERY_GRANT);
    w.policy.denied.add(SITE_READ);
    strict_1.default.equal(served(await w.run()), false, 'a hidden link summed by a measure was treated as a Restricted group');
    strict_1.default.equal(w.executed.length, 1);
});
(0, node_test_1.default)('ROLE-CHOICES-1: a tick on a linked list shows its names in a report, and withholds a report that reads a field it does not show', async () => {
    // The linked type as a location, with its name as a location's own.
    const located = (value) => JSON.parse(JSON.stringify(value)
        .replaceAll(`${ns}entity.t_site`, `${ns}entity.location`)
        .replaceAll(SITE_NAME, `${ns}field.location_name`));
    const names = world(located(report({ siteGroup: true })), located);
    names.policy.denied.add(SITE_READ);
    strict_1.default.equal((await names.run()).kind, 'page', EVERY_GRANT);
    strict_1.default.deepEqual(names.executed[0].linkFilterPlans, [null]);
    names.policy.ticked.add(SITE_READ);
    strict_1.default.equal((await names.run()).kind, 'page');
    strict_1.default.notDeepEqual(names.executed[1].linkFilterPlans, [null], 'a ticked list is still one Restricted group');
    // The area is no field of a location that a tick shows.
    const area = world(located(report({ siteGroup: true, siteMeasure: true })), located);
    area.policy.denied.add(SITE_READ);
    area.policy.ticked.add(SITE_READ);
    strict_1.default.equal(served(await area.run()), false, 'a report added up a field that the tick does not show');
    // Nor does a tick on a linked list open the list a report is about.
    const own = world(report());
    own.policy.denied.add(LIST_READ);
    own.policy.ticked.add(LIST_READ);
    strict_1.default.equal(served(await own.run()), false);
});
(0, node_test_1.default)('TRAIN-9 pivot field: an omitted operand still needs its column permission', async () => {
    const registered = report({
        version: 'grouped-report/v4',
        siteAxis: true,
        operands: (all) => all.filter((o) => o.fieldId !== SITE_ACTIVE),
    });
    schemas_js_1.ReportBodyV4Schema.parse(registered.revision.body);
    strict_1.default.ok(!registered.columns.some((c) => c.columnName === 't_site_active'));
    const w = world(registered);
    strict_1.default.equal((await w.run()).kind, 'page', EVERY_GRANT);
    w.policy.denied.add((0, declared_report_js_1.reportColumnPermission)(SITE_ACTIVE));
    strict_1.default.equal(served(await w.run()), false, 'a pivot omitted its column grant when its operands were incomplete');
    strict_1.default.equal(await w.listed(), false);
    strict_1.default.equal(served(await w.run({ export: { resultDigest: 'x'.repeat(64) } })), false);
    strict_1.default.equal(w.executed.length, 1);
});
(0, node_test_1.default)('TRAIN-9 pivot link: a row link used by a column must be readable', async () => {
    // Site name alone allows a Restricted row. The Active column needs
    // the same site's actual values and cannot use that fallback.
    const registered = report({
        version: 'grouped-report/v4',
        siteGroup: true,
        siteAxis: true,
    });
    schemas_js_1.ReportBodyV4Schema.parse(registered.revision.body);
    const w = world(registered);
    strict_1.default.equal((await w.run()).kind, 'page', EVERY_GRANT);
    w.policy.denied.add(SITE_READ);
    strict_1.default.equal(served(await w.run()), false, 'a pivot used a hidden link as a Restricted row for a column');
    strict_1.default.equal(await w.listed(true), false);
    strict_1.default.equal(w.executed.length, 1);
});
// COST-HIDDEN-1: the reads a release works out what an item costs from.
const valuedItems = {
    ...listQuery(ns + 'query.t_value_get', LIST_READ, ns + 'entity.item', [
        STATUS,
    ]),
    queryType: 'get',
    maximumResultCount: 1,
    readModel: {
        capability: {
            kind: 'capabilityReference',
            schemaVersion: 'v6',
            targetId: 'northstar.inventory:capability.valuation',
        },
        binding: 'northstar.inventory:read_model.item_cost',
        queries: {
            vendor_bill: {
                kind: 'queryReference',
                schemaVersion: 'v6',
                targetId: ns + 'query.t_supplier_bill_list',
            },
        },
        resultFields: { [item_costs_js_1.ITEM_COST_RESULT]: ns + 'metric.average_cost' },
    },
};
const supplierBills = listQuery(ns + 'query.t_supplier_bill_list', ns + 'permission.t_supplier_bill_read', ns + 'entity.t_supplier_bill', [F('supplier')]);
// COST-HIDDEN-1: the report's own grants do not show what an item costs.
(0, node_test_1.default)('a report that sums an item’s standard cost needs every read of what items cost', async () => {
    const cost = ns + 'field.item_standard_cost_cad';
    const asItems = (value, more = []) => {
        const renamed = JSON.parse(JSON.stringify(value)
            .replaceAll(MARGIN, cost)
            .replaceAll(ns + 'entity.t_bill', ns + 'entity.item'));
        return {
            ...renamed,
            queries: [...renamed.queries, ...more],
        };
    };
    const w = world(report(), (payload) => asItems(payload, [valuedItems, supplierBills]));
    strict_1.default.equal((await w.run()).kind, 'page', EVERY_GRANT);
    w.policy.denied.add(ns + 'permission.t_supplier_bill_read');
    strict_1.default.equal(served(await w.run()), false, 'the cost was summed');
    strict_1.default.deepEqual(await w.open(), { kind: 'unavailable' });
    strict_1.default.equal(await w.listed(), false);
    strict_1.default.equal(served(await w.run({ export: { resultDigest: 'x'.repeat(64) } })), false);
    // A release that does not say who may read costs shows them to nobody.
    const unsaid = world(report(), (payload) => asItems(payload));
    strict_1.default.equal(served(await unsaid.run()), false);
});
// READ-SCOPE-1: hidden from a role, or of a type it sees only its own of.
for (const [what, kept] of [
    ['a hidden field', { hiddenFieldIds: [MARGIN], own: null }],
    [
        'records of which the role sees only its own',
        {
            hiddenFieldIds: [],
            own: {
                kind: 'ownRecordsPlan',
                entityId: ns + 'entity.t_bill',
                relationId: ns + 'relation.t_bill_worker',
            },
        },
    ],
])
    (0, node_test_1.default)(`a report over ${what} is withheld whole from that role, and from nobody else`, async () => {
        const w = world(report(), (payload) => {
            const catalog = payload;
            return {
                ...catalog,
                queries: [
                    ...catalog.queries,
                    {
                        ...listQuery(ns + 'query.t_bill_get', LIST_READ, ns + 'entity.t_bill', [MARGIN]),
                        queryType: 'get',
                    },
                ],
                roleReads: [
                    { roleKey: 'technician', entityId: ns + 'entity.t_bill', ...kept },
                ],
            };
        });
        let roleKey = 'foreman';
        const decide = w.policy.authorize.bind(w.policy);
        w.policy.authorize = async (request) => ({
            ...(await decide(request)),
            ...(request.decisionInput.kind ===
                role_reads_js_1.ROLE_READS_POLICY_INPUT_KIND && {
                heldRoleGroups: [[{ roleKey, legalEntityId: company }]],
            }),
        });
        strict_1.default.equal((await w.run()).kind, 'page');
        strict_1.default.equal((await w.open()).kind, 'records');
        roleKey = 'technician';
        strict_1.default.equal(served(await w.run()), false, 'the report was shown');
        strict_1.default.deepEqual(await w.open(), { kind: 'unavailable' });
        strict_1.default.equal(await w.listed(), false);
        strict_1.default.equal(served(await w.run({ export: { resultDigest: 'x'.repeat(64) } })), false);
    });
// A map's groups are titled by the linked record, read beside the list.
(0, node_test_1.default)('a map group titled by an item’s standard cost is not titled for who may not read it', async () => {
    const cost = ns + 'field.item_standard_cost_cad';
    const map = {
        revisionId: 'd8000000-0000-4000-8000-000000000008',
        predecessor: null,
        resultDigest: 'd'.repeat(64),
        body: {
            version: 1,
            viewport: 'map.viewport/v1',
            entityId: ns + 'entity.t_bill',
            listSurfaceId: ns + 'surface.t_bill_list',
            listQueryId: LIST,
            recordSurfaceId: ns + 'surface.t_bill_record',
            getQueryId: ns + 'query.t_bill_get',
            companyScope: 'none',
            label: { fieldId: STATUS, fieldType: 'textFieldType' },
            addressFieldId: F('address'),
            group: {
                fieldType: 'relation',
                fieldId: SITE,
                queryId: ns + 'query.item_list',
                titleFieldId: cost,
            },
            order: {
                kind: 'byField',
                field: { fieldId: STATUS, fieldType: 'textFieldType' },
                direction: 'asc',
            },
            defaultScope: { kind: 'collection' },
        },
    };
    const surfaceId = ns + 'surface.t_bill_map';
    const w = world(report(), (payload) => {
        const catalog = payload;
        return {
            ...catalog,
            queries: [
                ...catalog.queries,
                listQuery(ns + 'query.item_list', ns + 'permission.item_read', ns + 'entity.item', [cost]),
                valuedItems,
                supplierBills,
            ],
        };
    }, [{ archetype: 'map', lifecycle: 'active', map, surfaceId }]);
    const groups = async () => {
        await strict_1.default.rejects(w.as((view) => w.gateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: LIST,
            arguments: {
                mapPage: {
                    companyId: company,
                    revisionId: map.revisionId,
                    surfaceId,
                },
            },
        })), /not part of this fixture/u);
        return w.lists.at(-1)?.mapGroupRead?.queryId;
    };
    strict_1.default.equal(await groups(), ns + 'query.item_list', EVERY_GRANT);
    w.policy.denied.add(ns + 'permission.t_supplier_bill_read');
    strict_1.default.equal(await groups(), undefined, 'the cost titled the groups');
});
/** A release whose Bills open one by one. */
const withBills = (payload) => {
    const catalog = payload;
    return {
        ...catalog,
        queries: [
            ...catalog.queries,
            {
                ...listQuery(BILL_GET, BILL_GET_READ, ns + 'entity.t_bill', [STATUS]),
                queryType: 'get',
                maximumResultCount: 1,
            },
        ],
    };
};
(0, node_test_1.default)('REPORT-OPENS-1: who may read the figure and not the records is told so, and nothing is read', async () => {
    const w = world(report(), withBills);
    strict_1.default.equal((await w.open()).kind, 'records');
    strict_1.default.equal(w.opened.length, 1);
    w.policy.denied.add(BILL_GET_READ);
    strict_1.default.equal(served(await w.run()), true, 'the figure itself is refused');
    strict_1.default.deepEqual(await w.open(), { kind: 'recordsHidden' });
    strict_1.default.equal(w.opened.length, 1, 'the records were read all the same');
});
(0, node_test_1.default)('REPORT-OPENS-1: who may not read the figure learns nothing by opening it', async () => {
    for (const denied of [
        LIST_READ,
        REPORT,
        (0, declared_report_js_1.reportColumnPermission)(MARGIN),
        (0, declared_report_js_1.reportColumnPermission)(SALARY),
    ]) {
        const w = world(report(), withBills);
        w.policy.denied.add(denied);
        // Also without the records' own right: never the sentence about a figure.
        w.policy.denied.add(BILL_GET_READ);
        strict_1.default.deepEqual(await w.open(), { kind: 'unavailable' }, denied);
        strict_1.default.equal(w.opened.length, 0, denied);
    }
});
(0, node_test_1.default)('REPORT-OPENS-1: a role that may not see State gets no figure without void papers, and none of its records', async () => {
    const state = ns + 'derived_state_field.machine.t_bill';
    const leavesOut = () => {
        const registered = report();
        Object.assign(registered.revision.body, {
            voidPapers: { fieldId: state, stateId: ns + 'state.t_bill_void' },
        });
        return Object.assign(registered, {
            voidPapers: { columnName: 'state', stateId: ns + 'state.t_bill_void' },
        });
    };
    const asRole = (hiddenFieldIds, registered = leavesOut()) => {
        const w = world(registered, (payload) => ({
            ...withBills(payload),
            roleReads: [
                {
                    roleKey: 'technician',
                    entityId: ns + 'entity.t_bill',
                    hiddenFieldIds: [...hiddenFieldIds],
                    own: null,
                },
            ],
        }));
        const decide = w.policy.authorize.bind(w.policy);
        w.policy.authorize = async (request) => ({
            ...(await decide(request)),
            ...(request.decisionInput.kind ===
                role_reads_js_1.ROLE_READS_POLICY_INPUT_KIND && {
                heldRoleGroups: [[{ roleKey: 'technician', legalEntityId: company }]],
            }),
        });
        return w;
    };
    const counted = { voidPapers: 'counted' };
    // Nothing is hidden that the report reads: figure and records are there.
    const sees = asRole([ns + 'field.t_other']);
    strict_1.default.equal((await sees.run()).kind, 'page');
    strict_1.default.equal((await sees.open()).kind, 'records');
    // State is hidden: nothing, also when void papers are asked for, so the two
    // figures cannot be compared.
    const hidden = asRole([state]);
    strict_1.default.equal(await hidden.listed(), false);
    for (const asked of [{}, counted]) {
        strict_1.default.equal(served(await hidden.run(asked)), false);
        strict_1.default.deepEqual(await hidden.open(asked), { kind: 'unavailable' });
    }
    strict_1.default.equal(hidden.executed.length + hidden.opened.length, 0);
    // It is this report's use of State that withholds it.
    strict_1.default.equal((await asRole([state], report()).run()).kind, 'page');
});
