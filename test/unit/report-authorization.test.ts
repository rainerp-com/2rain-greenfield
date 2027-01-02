// RB-3a: a person never sees a row or field their role cannot open, in any
// report, export, listing, card or AI read path. The gateway's one report
// authorization (`authorizeReportBody`) is driven here through issued views
// with a scripted live policy and a recording executor: a withheld report
// never reaches the executor, so no row, field or file can leave.
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AuthenticatedRequestEntryAdapter,
  type AuthenticatedIdentity,
} from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  CURRENT_POLICY_DECISION_VERSION,
  REQUEST_RUNTIME_PROJECTION_FAMILIES,
  type CurrentPolicyDecisionRequest,
  type CurrentPolicyGateway,
  type ImmutableJsonValue,
  type LoadedRequestRuntimeDefinition,
  type RequestRuntimeDefinitionLoader,
  type RequestRuntimeProjectionFamily,
  type RuntimeProjection,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  NoSuchRegisteredQueryError,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryGateway,
  type GroupedExecution,
  type SemanticQueryExecutionRequest,
  type SemanticQueryExecutor,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import type {
  ReportRecordsResult,
  ReportRequest,
  ReportResult,
} from '../../packages/runtime/src/declared-report.js';
import {
  REPORT_EXPORT_PERMISSION,
  reportColumnPermission,
} from '../../packages/canonical-model/src/declared-report.js';
import { ITEM_COST_RESULT } from '../../packages/canonical-model/src/item-costs.js';
import { ROLE_READS_POLICY_INPUT_KIND } from '../../packages/canonical-model/src/role-reads.js';
import { roleReadsOfView } from '../../packages/runtime/src/role-reads.js';
import { ReportBodyV4Schema } from '../../packages/canonical-model/src/schemas.js';
import {
  ReportGrantMissingError,
  reportBodyFields,
  restrictedLinksSupported,
} from '../../packages/runtime/src/report-authorization.js';

const tenantId = 'c1000000-0000-4000-8000-000000000001';
const environmentId = 'c2000000-0000-4000-8000-000000000002';
const principalId = 'c3000000-0000-4000-8000-000000000003';
const company = 'c6000000-0000-4000-8000-000000000006';
const ns = 'northstar.app:';
const F = (local: string) => ns + 'field.t_' + local;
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

const listQuery = (
  queryId: string,
  permissionId: string,
  entity: string,
  fields: string[],
) => ({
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

const operand = (fieldId: string, type: string, via?: string[]) => ({
  fieldId,
  type,
  presence: 'optional',
  classification: 'internal',
  ...(via && { via }),
});

type Body = Record<string, unknown> & { operands: Record<string, unknown>[] };

/** A grouped report over Bills: Status rows, sum of Margin, filtered by
 * Salary, optionally grouped by a linked Site. */
function report(
  options: {
    version?: string;
    siteGroup?: boolean;
    siteFilter?: boolean;
    siteAxis?: boolean;
    /** A second measure that sums a Site field through the link. */
    siteMeasure?: boolean;
    operands?: (all: Record<string, unknown>[]) => Record<string, unknown>[];
  } = {},
) {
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
  const body: Body = {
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
    links:
      options.siteGroup ||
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
    links: (body.links as { via: string[] }[]).map((l) => ({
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

class ScriptedPolicy implements CurrentPolicyGateway {
  readonly denied = new Set<string>();
  /** ROLE-CHOICES-1: denied, but a tick shows records of the type whole. */
  readonly ticked = new Set<string>();
  /** The live epoch a view is issued at, and the epoch decisions report. */
  entryVersion = 'epoch-1';
  decisionVersion = 'epoch-1';
  /** A permission whose decision is answered at another epoch than the rest. */
  readonly epochOf = new Map<string, string>();
  readonly asked: string[] = [];
  async readCurrentVersion() {
    return Object.freeze({ policyVersion: this.entryVersion });
  }
  async authorize(request: CurrentPolicyDecisionRequest) {
    this.asked.push(request.permissionId);
    return Object.freeze({
      decision: this.denied.has(request.permissionId)
        ? ('DENY' as const)
        : ('ALLOW' as const),
      decisionVersion: CURRENT_POLICY_DECISION_VERSION,
      policyVersion:
        this.epochOf.get(request.permissionId) ?? this.decisionVersion,
      ...(this.denied.has(request.permissionId) &&
        this.ticked.has(request.permissionId) && {
          sharedRecord: true as const,
        }),
    });
  }
}

const projection = <T extends RequestRuntimeProjectionFamily>(
  familyId: T,
  payloadSchemaVersion: string,
  payload: ImmutableJsonValue,
): RuntimeProjection<T> => ({
  artifactRoot: 'b'.repeat(64),
  familyId,
  instanceId: `northstar.bootstrap:projection.${familyId.split('.').at(-1)}`,
  payload,
  payloadSchemaVersion,
  semanticDigest: 'c'.repeat(64),
});

function world(
  registered: ReturnType<typeof report>,
  /** The query catalog this release has instead. */
  catalog: (payload: ImmutableJsonValue) => ImmutableJsonValue = (payload) =>
    payload,
  surfaces: ImmutableJsonValue = [],
  history?: {
    readonly prior: Pick<
      LoadedRequestRuntimeDefinition,
      'formerCopies' | 'formerStarts' | 'formerUnread'
    >;
    readonly operations: ImmutableJsonValue;
  },
) {
  const policy = new ScriptedPolicy();
  const listed: SemanticQueryExecutionRequest[] = [];
  const executed: GroupedExecution[] = [];
  const opened: GroupedExecution[] = [];
  const executor: SemanticQueryExecutor = {
    async execute(request) {
      listed.push(request);
      throw new Error('a list read is not part of this fixture');
    },
    async executeGrouped(request) {
      executed.push(request);
      return {
        kind: request.input.export ? 'csv' : 'page',
        served: true,
      } as unknown as ReportResult;
    },
    async executeReportRecords(request) {
      opened.push(request);
      return {
        kind: 'records',
        served: true,
      } as unknown as ReportRecordsResult;
    },
  };
  const loader: RequestRuntimeDefinitionLoader = {
    async load(context): Promise<LoadedRequestRuntimeDefinition> {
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
      } as unknown as ImmutableJsonValue;
      return {
        ...history?.prior,
        environmentId: context.environmentId,
        pointer: {
          fence: 7,
          pointerId: 'c4000000-0000-4000-8000-000000000004',
        },
        projections: {
          agent: projection(
            REQUEST_RUNTIME_PROJECTION_FAMILIES.agent,
            'northstar.agent-discovery-payload/v0-provisional',
            {
              kind: 'agentDiscoveryPayload',
              operations: [],
              queries: [],
              schemaVersion: 'northstar.agent-discovery-payload/v0-provisional',
              surfaces: [],
              toolIds: ['erp_query'],
            },
          ),
          catalog: projection(
            REQUEST_RUNTIME_PROJECTION_FAMILIES.catalog,
            'northstar.semantic-model-payload/v0-provisional',
            {
              constructs: [],
              kind: 'semanticModelPayload',
              schemaVersion: 'northstar.semantic-model-payload/v0-provisional',
            },
          ),
          operation: projection(
            REQUEST_RUNTIME_PROJECTION_FAMILIES.operation,
            'northstar.operation-catalog-payload/v0-provisional',
            {
              kind: 'operationCatalogPayload',
              operations: history?.operations ?? [],
              schemaVersion:
                'northstar.operation-catalog-payload/v0-provisional',
            },
          ),
          query: projection(
            REQUEST_RUNTIME_PROJECTION_FAMILIES.query,
            'northstar.query-catalog-payload/v0-provisional',
            catalog(queryPayload),
          ),
          surface: projection(
            REQUEST_RUNTIME_PROJECTION_FAMILIES.surface,
            'northstar.surface-manifest-payload/v0-provisional',
            {
              kind: 'surfaceManifestPayload',
              schemaVersion:
                'northstar.surface-manifest-payload/v0-provisional',
              surfaces,
            },
          ),
        },
        release: {
          contentHash: 'a'.repeat(64),
          releaseId: 'c5000000-0000-4000-8000-000000000005',
        },
        tenantId: context.tenantId,
      };
    },
  };
  const identity: AuthenticatedIdentity = Object.freeze({
    environmentId,
    principalId,
    tenantId,
  });
  const entry = new AuthenticatedRequestRuntimeEntryAdapter(
    new AuthenticatedRequestEntryAdapter(async () => identity),
    loader,
    policy,
  );
  const gateway = new SemanticQueryGateway(policy, executor);
  const as = <T>(work: (view: RequestRuntimeView) => Promise<T>) =>
    entry.run({}, work);
  const request = (extra: Partial<ReportRequest> = {}): ReportRequest => ({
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
    open: (extra: Partial<ReportRequest> = {}) =>
      as((view) =>
        gateway.invokeReportRecords(view, {
          ...request(extra),
          figure: { partition: { kind: 'unitless' }, keys: [] },
          offset: 0,
        }),
      ),
    /** What reached the executor of a list, which this fixture never answers. */
    lists: listed,
    gateway,
    /** One page (or file) for the viewer, through the gateway's report path. */
    run: (extra: Partial<ReportRequest> = {}) =>
      as((view) => gateway.invokeGrouped(view, request(extra))),
    /** What the report list and the export button read. */
    listed: (exporting = false) =>
      as((view) => gateway.previewReport(view, REPORT, company, exporting)),
    as,
  };
}

const served = (result: ReportResult) => result.kind !== 'unavailable';
const EVERY_GRANT = 'a viewer with every grant was refused the report';

test('RB-3a L1: a viewer without the report permission of a measured field never gets the report, its listing or its file', async () => {
  const w = world(report());
  assert.equal((await w.run()).kind, 'page', EVERY_GRANT);
  assert.equal(await w.listed(), true);
  w.policy.denied.add(reportColumnPermission(MARGIN));
  assert.equal(
    served(await w.run()),
    false,
    'a viewer without Margin was served the report',
  );
  assert.equal(
    await w.listed(),
    false,
    'a viewer without Margin sees the report listed',
  );
  assert.equal(
    served(await w.run({ export: { resultDigest: 'x'.repeat(64) } })),
    false,
    'a viewer without Margin downloaded the file',
  );
  assert.equal(w.executed.length, 1, 'a withheld run reached the executor');
});

test('RB-3a L2: a filter-only field is a dependency, even when a stored body omits it from its operand list', async () => {
  const w = world(report());
  w.policy.denied.add(reportColumnPermission(SALARY));
  assert.equal(
    served(await w.run()),
    false,
    'a viewer without Salary was served a report filtered by Salary',
  );
  // A stored body is data. Its choices, not its operand list, say what it reads.
  const short = world(
    report({ operands: (all) => all.filter((o) => o.fieldId !== SALARY) }),
  );
  short.policy.denied.add(reportColumnPermission(SALARY));
  assert.equal(
    served(await short.run()),
    false,
    'a body that omits its filter field from operands leaked the filter',
  );
  assert.equal(short.executed.length, 0);
  assert.deepEqual(
    reportBodyFields(
      report({ operands: () => [] }) as never as Parameters<
        typeof reportBodyFields
      >[0],
    ).map((f) => f.fieldId),
    [MARGIN, SALARY, STATUS],
  );
});

test('RB-3a L10: grants are live per page; a revocation or a moved epoch withholds the next page', async () => {
  const w = world(report());
  const first = await w.run();
  assert.equal(first.kind, 'page', EVERY_GRANT);
  w.policy.denied.add(reportColumnPermission(MARGIN));
  assert.equal(
    served(await w.run({ cursor: 'page-2' })),
    false,
    'page 2 was served after the field was revoked',
  );
  w.policy.denied.clear();
  // The view was issued at epoch-1; a decision answered at epoch-2 is stale.
  const moved = world(report());
  moved.policy.decisionVersion = 'epoch-2';
  assert.equal(
    served(await moved.run({ cursor: 'page-2' })),
    false,
    'a page was served on a decision from another policy epoch',
  );
  assert.equal(w.executed.length, 1);
  assert.equal(moved.executed.length, 0);
});

test('RB-3a export: the file needs the export grant on top of every field', async () => {
  const w = world(report());
  w.policy.denied.add(REPORT_EXPORT_PERMISSION);
  assert.equal((await w.run()).kind, 'page', EVERY_GRANT);
  assert.equal(
    await w.listed(true),
    false,
    'a viewer without the export grant is offered the file',
  );
  assert.equal(
    served(await w.run({ export: { resultDigest: 'x'.repeat(64) } })),
    false,
    'a viewer without the export grant downloaded the file',
  );
  assert.equal(w.executed.length, 1);
});

test('RB-3a v3 or later: a group-only hidden link is one Restricted group, never open', async () => {
  for (const version of ['grouped-report/v3', 'grouped-report/v4']) {
    const w = world(report({ version, siteGroup: true }));
    w.policy.denied.add(SITE_READ);
    const result = await w.run();
    assert.equal(
      result.kind,
      'page',
      version + ': a group-only hidden link must be Restricted, not withheld',
    );
    const plans = w.executed[0]!.linkFilterPlans;
    assert.deepEqual(
      plans,
      [null],
      version + ': the hidden link was joined open',
    );
  }
  assert.equal(restrictedLinksSupported('grouped-report/v2'), false);
  assert.equal(restrictedLinksSupported('grouped-report/v12'), true);
  assert.equal(restrictedLinksSupported('grouped-report/v04'), false);
});

test('RB-3a: a hidden link that also supplies a filter withholds the whole report in v3 and later', async () => {
  for (const version of ['grouped-report/v3', 'grouped-report/v4']) {
    const w = world(report({ version, siteGroup: true, siteFilter: true }));
    w.policy.denied.add(SITE_READ);
    assert.equal(
      served(await w.run()),
      false,
      version + ': a hidden link filtered the rows as a Restricted group',
    );
    assert.equal(w.executed.length, 0);
  }
});

test('RB-3a card and AI paths: the list and aggregate readers never answer a report query ID', async () => {
  // A Today card reads a list count or sum and the AI's erp_query reads
  // registered queries; neither may reach report data around the report gate.
  const w = world(report());
  const request = {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: REPORT,
    arguments: {},
  } as const;
  const reads = {
    invoke: (view: RequestRuntimeView) => w.gateway.invoke(view, request),
    invokeAggregate: (view: RequestRuntimeView) =>
      w.gateway.invokeAggregate(view, request),
  };
  for (const [name, read] of Object.entries(reads))
    await assert.rejects(
      w.as(read as (view: RequestRuntimeView) => Promise<unknown>),
      (error: unknown) => error instanceof NoSuchRegisteredQueryError,
      name + ' answered a report query',
    );
  assert.equal(w.executed.length, 0);
});

// Fix round (review findings 1 and 4): each check inside the one authorization
// has its own case, so removing any one of them reds a named test.

test("RB-3a own grant: a viewer without the report's own grant gets no page, listing or file", async () => {
  const w = world(report());
  assert.equal((await w.run()).kind, 'page', EVERY_GRANT);
  w.policy.denied.add(REPORT);
  assert.equal(
    served(await w.run()),
    false,
    "a viewer without the report's own grant was served the report",
  );
  assert.equal(
    await w.listed(true),
    false,
    "a viewer without the report's own grant sees the report listed",
  );
  assert.equal(
    served(await w.run({ export: { resultDigest: 'x'.repeat(64) } })),
    false,
    "a viewer without the report's own grant downloaded the file",
  );
  assert.equal(w.executed.length, 1);
});

test('RB-3a own grant required: a caller that passes no grant or null is refused by name', async () => {
  const w = world(report());
  const body = report() as never;
  const authorize = (grant: unknown) =>
    w.as((view) =>
      w.gateway.authorizeReportBody(
        view,
        body,
        company,
        false,
        grant as string,
      ),
    );
  assert.ok(await authorize(REPORT), 'the released grant must authorize');
  for (const grant of [null, undefined, ''])
    await assert.rejects(
      authorize(grant),
      (error: unknown) => error instanceof ReportGrantMissingError,
      "a caller without the report's own grant was not refused by name: " +
        String(grant),
    );
  // The argument is required by type: omitting it or passing null does not compile.
  const typeOnly = (view: RequestRuntimeView) => [
    // @ts-expect-error the report's own grant is a required argument
    w.gateway.authorizeReportBody(view, body, company, false),
    // @ts-expect-error null is not a grant
    w.gateway.authorizeReportBody(view, body, company, false, null),
  ];
  void typeOnly;
});

test("RB-3a list grant: a viewer without the source list's read never gets the report", async () => {
  const w = world(report());
  w.policy.denied.add(LIST_READ);
  assert.equal(
    served(await w.run()),
    false,
    "a viewer without the list's read was served the report",
  );
  assert.equal(await w.listed(), false);
  assert.equal(w.executed.length, 0);
});

test('RB-3a hidden link epoch: a link decision answered at another epoch withholds the report', async () => {
  const w = world(report({ siteGroup: true }));
  w.policy.epochOf.set(SITE_READ, 'epoch-2');
  assert.equal(
    served(await w.run()),
    false,
    'a link target allowed at a stale epoch was joined',
  );
  assert.equal(w.executed.length, 0);
});

test('RB-3a link field: a viewer who may read the link but not its grouped field gets one Restricted group', async () => {
  const w = world(report({ siteGroup: true }));
  w.policy.denied.add(reportColumnPermission(SITE_NAME));
  assert.equal((await w.run()).kind, 'page', EVERY_GRANT);
  assert.deepEqual(
    w.executed[0]!.linkFilterPlans,
    [null],
    'a viewer without Site name got Site names as groups',
  );
});

test('RB-3a measure via: a hidden link that a measure reads through withholds the whole report', async () => {
  const w = world(report({ siteGroup: true, siteMeasure: true }));
  assert.equal((await w.run()).kind, 'page', EVERY_GRANT);
  w.policy.denied.add(SITE_READ);
  assert.equal(
    served(await w.run()),
    false,
    'a hidden link summed by a measure was treated as a Restricted group',
  );
  assert.equal(w.executed.length, 1);
});

test('ROLE-CHOICES-1: a tick on a linked list shows its names in a report, and withholds a report that reads a field it does not show', async () => {
  // The linked type as a location, with its name as a location's own.
  const located = <T>(value: T): T =>
    JSON.parse(
      JSON.stringify(value)
        .replaceAll(`${ns}entity.t_site`, `${ns}entity.location`)
        .replaceAll(SITE_NAME, `${ns}field.location_name`),
    ) as T;
  const names = world(located(report({ siteGroup: true })), located);
  names.policy.denied.add(SITE_READ);
  assert.equal((await names.run()).kind, 'page', EVERY_GRANT);
  assert.deepEqual(names.executed[0]!.linkFilterPlans, [null]);
  names.policy.ticked.add(SITE_READ);
  assert.equal((await names.run()).kind, 'page');
  assert.notDeepEqual(
    names.executed[1]!.linkFilterPlans,
    [null],
    'a ticked list is still one Restricted group',
  );
  // The area is no field of a location that a tick shows.
  const area = world(
    located(report({ siteGroup: true, siteMeasure: true })),
    located,
  );
  area.policy.denied.add(SITE_READ);
  area.policy.ticked.add(SITE_READ);
  assert.equal(
    served(await area.run()),
    false,
    'a report added up a field that the tick does not show',
  );
  // Nor does a tick on a linked list open the list a report is about.
  const own = world(report());
  own.policy.denied.add(LIST_READ);
  own.policy.ticked.add(LIST_READ);
  assert.equal(served(await own.run()), false);
});

test('TRAIN-9 pivot field: an omitted operand still needs its column permission', async () => {
  const registered = report({
    version: 'grouped-report/v4',
    siteAxis: true,
    operands: (all) => all.filter((o) => o.fieldId !== SITE_ACTIVE),
  });
  ReportBodyV4Schema.parse(registered.revision.body);
  assert.ok(!registered.columns.some((c) => c.columnName === 't_site_active'));
  const w = world(registered);
  assert.equal((await w.run()).kind, 'page', EVERY_GRANT);
  w.policy.denied.add(reportColumnPermission(SITE_ACTIVE));
  assert.equal(
    served(await w.run()),
    false,
    'a pivot omitted its column grant when its operands were incomplete',
  );
  assert.equal(await w.listed(), false);
  assert.equal(
    served(await w.run({ export: { resultDigest: 'x'.repeat(64) } })),
    false,
  );
  assert.equal(w.executed.length, 1);
});

test('TRAIN-9 pivot link: a row link used by a column must be readable', async () => {
  // Site name alone allows a Restricted row. The Active column needs
  // the same site's actual values and cannot use that fallback.
  const registered = report({
    version: 'grouped-report/v4',
    siteGroup: true,
    siteAxis: true,
  });
  ReportBodyV4Schema.parse(registered.revision.body);
  const w = world(registered);
  assert.equal((await w.run()).kind, 'page', EVERY_GRANT);
  w.policy.denied.add(SITE_READ);
  assert.equal(
    served(await w.run()),
    false,
    'a pivot used a hidden link as a Restricted row for a column',
  );
  assert.equal(await w.listed(true), false);
  assert.equal(w.executed.length, 1);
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
    resultFields: { [ITEM_COST_RESULT]: ns + 'metric.average_cost' },
  },
};
const supplierBills = listQuery(
  ns + 'query.t_supplier_bill_list',
  ns + 'permission.t_supplier_bill_read',
  ns + 'entity.t_supplier_bill',
  [F('supplier')],
);
// COST-HIDDEN-1: the report's own grants do not show what an item costs.
test('a report that sums an item’s standard cost needs every read of what items cost', async () => {
  const cost = ns + 'field.item_standard_cost_cad';
  const asItems = (value: unknown, more: readonly unknown[] = []) => {
    const renamed = JSON.parse(
      JSON.stringify(value)
        .replaceAll(MARGIN, cost)
        .replaceAll(ns + 'entity.t_bill', ns + 'entity.item'),
    ) as Record<string, unknown>;
    return {
      ...renamed,
      queries: [...(renamed.queries as unknown[]), ...more],
    } as unknown as ImmutableJsonValue;
  };
  const w = world(report(), (payload) =>
    asItems(payload, [valuedItems, supplierBills]),
  );
  assert.equal((await w.run()).kind, 'page', EVERY_GRANT);
  w.policy.denied.add(ns + 'permission.t_supplier_bill_read');
  assert.equal(served(await w.run()), false, 'the cost was summed');
  assert.deepEqual(await w.open(), { kind: 'unavailable' });
  assert.equal(await w.listed(), false);
  assert.equal(
    served(await w.run({ export: { resultDigest: 'x'.repeat(64) } })),
    false,
  );
  // A release that does not say who may read costs shows them to nobody.
  const unsaid = world(report(), (payload) => asItems(payload));
  assert.equal(served(await unsaid.run()), false);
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
] as const)
  test(`a report over ${what} is withheld whole from that role, and from nobody else`, async () => {
    const w = world(report(), (payload) => {
      const catalog = payload as { readonly queries: readonly unknown[] };
      return {
        ...catalog,
        queries: [
          ...catalog.queries,
          {
            ...listQuery(
              ns + 'query.t_bill_get',
              LIST_READ,
              ns + 'entity.t_bill',
              [MARGIN],
            ),
            queryType: 'get',
          },
        ],
        roleReads: [
          { roleKey: 'technician', entityId: ns + 'entity.t_bill', ...kept },
        ],
      } as unknown as ImmutableJsonValue;
    });
    let roleKey = 'foreman';
    const decide = w.policy.authorize.bind(w.policy);
    w.policy.authorize = async (request) => ({
      ...(await decide(request)),
      ...((request.decisionInput as { kind?: string }).kind ===
        ROLE_READS_POLICY_INPUT_KIND && {
        heldRoleGroups: [[{ roleKey, legalEntityId: company }]],
      }),
    });
    assert.equal((await w.run()).kind, 'page');
    assert.equal((await w.open()).kind, 'records');
    roleKey = 'technician';
    assert.equal(served(await w.run()), false, 'the report was shown');
    assert.deepEqual(await w.open(), { kind: 'unavailable' });
    assert.equal(await w.listed(), false);
    assert.equal(
      served(await w.run({ export: { resultDigest: 'x'.repeat(64) } })),
      false,
    );
  });

test('a second reader of the linked site cannot reveal a bill made from a hidden value', async () => {
  const bill = ns + 'entity.t_bill';
  const site = ns + 'entity.t_site';
  const secret = F('site_secret');
  const w = world(
    report(),
    (payload) => {
      const catalog = payload as { readonly queries: readonly unknown[] };
      return {
        ...catalog,
        queries: [
          ...catalog.queries,
          {
            ...listQuery(BILL_GET, LIST_READ, bill, [MARGIN, STATUS]),
            queryType: 'get',
          },
          {
            ...listQuery(ns + 'query.t_site_get', SITE_READ, site, [
              SITE_AREA,
              secret,
            ]),
            queryType: 'get',
          },
        ],
        roleReads: [
          {
            roleKey: 'technician',
            entityId: site,
            hiddenFieldIds: [secret],
            own: null,
          },
        ],
      } as unknown as ImmutableJsonValue;
    },
    [],
    {
      prior: {
        formerCopies: [
          {
            entityId: site,
            fieldId: SITE_AREA,
            from: { expression: { kind: 'field', fieldId: secret } },
            by: 'a calculation',
            prices: [],
          },
        ],
      },
      operations: [
        {
          effect: { kind: 'updateRecordEffect', entity: { targetId: bill } },
          inputContract: {
            derivedFields: [
              {
                fieldId: MARGIN,
                expression: {
                  kind: 'path',
                  relationIds: [SITE],
                  fieldId: SITE_AREA,
                },
              },
            ],
          },
        },
      ],
    },
  );
  let extra = SITE_READ;
  const decide = w.policy.authorize.bind(w.policy);
  w.policy.authorize = async (request) => ({
    ...(await decide(request)),
    ...((request.decisionInput as { kind?: string }).kind ===
      ROLE_READS_POLICY_INPUT_KIND && {
      heldRoleGroups: [
        [
          { roleKey: 'technician', legalEntityId: company },
          ...(request.permissionId === extra
            ? [{ roleKey: 'foreman', legalEntityId: company }]
            : []),
        ],
      ],
    }),
  });
  assert.equal(
    served(await w.run()),
    false,
    'reading the site alone revealed the bill',
  );
  assert.equal(await w.listed(true), false);
  assert.deepEqual(await w.open(), { kind: 'unavailable' });
  assert.equal(
    served(await w.run({ export: { resultDigest: 'x'.repeat(64) } })),
    false,
  );
  assert.equal(w.opened.length + w.executed.length, 0);
  const masks = await w.as(async (view) => roleReadsOfView(view));
  assert.deepEqual(masks.find((one) => one.entityId === bill)?.hiddenFieldIds, [
    MARGIN,
  ]);
  assert.deepEqual(
    masks.find((one) => one.entityId === site)?.hiddenFieldIds,
    [secret, SITE_AREA],
    'a bill was also hidden under its source',
  );
  extra = LIST_READ;
  assert.equal(
    (await w.run()).kind,
    'page',
    'a reader of the bill itself was refused',
  );
  assert.equal((await w.open()).kind, 'records');
  assert.equal(await w.listed(true), true);
  assert.equal(
    (await w.run({ export: { resultDigest: 'x'.repeat(64) } })).kind,
    'csv',
  );
});

test('earlier lookups protect their own evidence and totals on a different record type', () => {
  const site = ns + 'entity.t_site';
  const bill = ns + 'entity.t_bill';
  const basis = F('basis');
  const kept = F('kept');
  const total = F('total');
  const hidden = [
    {
      roleKey: 'technician',
      entityId: site,
      hiddenFieldIds: [SITE_NAME],
      own: null,
    },
  ];
  const view = {
    projections: {
      operation: { payload: { operations: [] } },
      query: {
        payload: {
          roleReads: hidden,
          queries: [
            {
              sourceEntityId: bill,
              rollups: [{ fieldId: total, aggregandFieldId: SITE_AREA }],
              derivedTotals: [
                { fieldId: MARGIN, expression: { fieldId: total } },
              ],
            },
          ],
        },
      },
      surface: { payload: {} },
    },
    formerStarts: [
      {
        entityId: site,
        fieldId: SITE_AREA,
        referenceValueFieldId: kept,
        basisFieldId: basis,
        from: [SITE_NAME],
        copies: [SITE_NAME],
        prices: [],
        markUp: [],
        sources: [site],
      },
    ],
    formerCopies: [
      {
        entityId: ns + 'entity.other',
        fieldId: F('unrelated'),
        from: F('open'),
        by: 'a copy',
        prices: [],
      },
    ],
  };
  const masks = roleReadsOfView(view as never);
  assert.ok(
    !masks.some((one) => one.entityId === ns + 'entity.other'),
    'a release with another copy hid an unrelated record type',
  );
  assert.deepEqual(
    masks.find((one) => one.entityId === bill)?.hiddenFieldIds,
    [total, MARGIN],
    'a total was protected as a field of the type it adds up',
  );
  assert.deepEqual(
    masks.find((one) => one.entityId === site)?.hiddenFieldIds,
    [SITE_NAME, SITE_AREA, basis, kept],
    'the earlier value and its evidence lost their record type',
  );
});

test('a different release must verify the owner of a protected value again', () => {
  const site = ns + 'entity.t_site';
  const bill = ns + 'entity.t_bill';
  const held = [
    {
      entityId: site,
      fieldId: SITE_AREA,
      from: SITE_NAME,
      by: 'a former lookup',
      prices: [],
    },
  ];
  const read = (type: string, fieldId: string) =>
    roleReadsOfView({
      formerCopies: held,
      projections: {
        query: {
          payload: {
            queries: [{ sourceEntityId: type, selections: [{ fieldId }] }],
            roleReads: [
              {
                roleKey: 'technician',
                entityId: site,
                hiddenFieldIds: [SITE_NAME],
                own: null,
              },
            ],
          },
        },
        operation: { payload: { operations: [] } },
        surface: { payload: {} },
      },
    } as never);
  assert.ok(read(site, SITE_AREA)[0]!.hiddenFieldIds.includes(SITE_AREA));
  assert.throws(
    () => read(bill, SITE_AREA),
    /record type of a protected field could not be verified/u,
    'a conflicting release borrowed an earlier record type',
  );
  assert.ok(read(bill, MARGIN)[0]!.hiddenFieldIds.includes(SITE_AREA));
});

// A map's groups are titled by the linked record, read beside the list.
test('a map group titled by an item’s standard cost is not titled for who may not read it', async () => {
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
  const w = world(
    report(),
    (payload) => {
      const catalog = payload as { readonly queries: readonly unknown[] };
      return {
        ...catalog,
        queries: [
          ...catalog.queries,
          listQuery(
            ns + 'query.item_list',
            ns + 'permission.item_read',
            ns + 'entity.item',
            [cost],
          ),
          valuedItems,
          supplierBills,
        ],
      } as unknown as ImmutableJsonValue;
    },
    [{ archetype: 'map', lifecycle: 'active', map, surfaceId }],
  );
  const groups = async () => {
    await assert.rejects(
      w.as((view) =>
        w.gateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: LIST,
          arguments: {
            mapPage: {
              companyId: company,
              revisionId: map.revisionId,
              surfaceId,
            },
          },
        }),
      ),
      /not part of this fixture/u,
    );
    return w.lists.at(-1)?.mapGroupRead?.queryId;
  };
  assert.equal(await groups(), ns + 'query.item_list', EVERY_GRANT);
  w.policy.denied.add(ns + 'permission.t_supplier_bill_read');
  assert.equal(await groups(), undefined, 'the cost titled the groups');
});

/** A release whose Bills open one by one. */
const withBills = (payload: ImmutableJsonValue) => {
  const catalog = payload as { readonly queries: readonly unknown[] };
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
  } as unknown as ImmutableJsonValue;
};
test('REPORT-OPENS-1: who may read the figure and not the records is told so, and nothing is read', async () => {
  const w = world(report(), withBills);
  assert.equal((await w.open()).kind, 'records');
  assert.equal(w.opened.length, 1);
  w.policy.denied.add(BILL_GET_READ);
  assert.equal(served(await w.run()), true, 'the figure itself is refused');
  assert.deepEqual(await w.open(), { kind: 'recordsHidden' });
  assert.equal(w.opened.length, 1, 'the records were read all the same');
});

test('REPORT-OPENS-1: who may not read the figure learns nothing by opening it', async () => {
  for (const denied of [
    LIST_READ,
    REPORT,
    reportColumnPermission(MARGIN),
    reportColumnPermission(SALARY),
  ]) {
    const w = world(report(), withBills);
    w.policy.denied.add(denied);
    // Also without the records' own right: never the sentence about a figure.
    w.policy.denied.add(BILL_GET_READ);
    assert.deepEqual(await w.open(), { kind: 'unavailable' }, denied);
    assert.equal(w.opened.length, 0, denied);
  }
});

test('REPORT-OPENS-1: a role that may not see State gets no figure without void papers, and none of its records', async () => {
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
  const asRole = (
    hiddenFieldIds: readonly string[],
    registered = leavesOut(),
  ) => {
    const w = world(registered, (payload) => ({
      ...(withBills(payload) as Record<string, ImmutableJsonValue>),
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
      ...((request.decisionInput as { kind?: string }).kind ===
        ROLE_READS_POLICY_INPUT_KIND && {
        heldRoleGroups: [[{ roleKey: 'technician', legalEntityId: company }]],
      }),
    });
    return w;
  };
  const counted = { voidPapers: 'counted' } as const;
  // Nothing is hidden that the report reads: figure and records are there.
  const sees = asRole([ns + 'field.t_other']);
  assert.equal((await sees.run()).kind, 'page');
  assert.equal((await sees.open()).kind, 'records');
  // State is hidden: nothing, also when void papers are asked for, so the two
  // figures cannot be compared.
  const hidden = asRole([state]);
  assert.equal(await hidden.listed(), false);
  for (const asked of [{}, counted]) {
    assert.equal(served(await hidden.run(asked)), false);
    assert.deepEqual(await hidden.open(asked), { kind: 'unavailable' });
  }
  assert.equal(hidden.executed.length + hidden.opened.length, 0);
  // It is this report's use of State that withholds it.
  assert.equal((await asRole([state], report() as never).run()).kind, 'page');
});
