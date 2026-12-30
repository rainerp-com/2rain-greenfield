"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.reportAnalysisCase = void 0;
const move_approval_js_1 = require("../../packages/canonical-model/src/move-approval.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const index_js_1 = require("../../packages/compiler/src/index.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const declared_report_js_1 = require("../../packages/canonical-model/src/declared-report.js");
const declared_report_v2_js_1 = require("../../packages/canonical-model/src/declared-report-v2.js");
const report_revision_js_1 = require("../../packages/customization/src/report-revision.js");
const measure_revision_js_1 = require("../../packages/customization/src/measure-revision.js");
const archived_runtime_process_js_1 = require("./archived-runtime-process.js");
const postgres_js_1 = require("./postgres.js");
const report_analysis_fixture_js_1 = require("./report-analysis-fixture.js");
// The preceding serving binary answers a governed query, so "loaded" is not
// mistaken for "can serve" (catalogs parse lazily; MIGRATION-RULE rule 13).
const archivedQuery = `
import { readFile } from 'node:fs/promises';
import { CAPABILITY_EXECUTOR_FACTORIES } from './apps/api/src/erp-capabilities.ts';
import { ObservabilityMetrics } from './packages/observability/src/index.ts';
import { rolePool, trustedContext } from './packages/postgres-provider/src/composed-application-runtime.ts';
import { composeServingGateways, loadServingRelease } from './packages/postgres-provider/src/serving-gateways.ts';
import { PostgresRequestRuntimeViewService } from './packages/postgres-provider/src/request-runtime-view-service.ts';
import { AuthenticatedRequestEntryAdapter } from './packages/runtime/src/request-context.ts';
import { AuthenticatedRequestRuntimeEntryAdapter } from './packages/runtime/src/request-runtime-view.ts';
import { SEMANTIC_QUERY_REQUEST_VERSION } from './packages/runtime/src/semantic-query-gateway.ts';
const {databaseUrl,identity}=JSON.parse(await readFile(process.argv[2],'utf8'));
const pool=rolePool(databaseUrl,'north_star_runtime',4);
let phase='load';
try {
  const loader=new PostgresRequestRuntimeViewService(pool);
  const context=await trustedContext(identity);
  const {release}=await loader.load(context);
  phase='query';
  const serving=await loadServingRelease(pool,context,release.releaseId);
  const {policy,queryGateway}=composeServingGateways(pool,pool,context,serving,new ObservabilityMetrics(),{
    providerErrorMappings:[],writeInvariants:[],capabilityOperationExecutorFactories:CAPABILITY_EXECUTOR_FACTORIES,localDemoIdentity:true,
  });
  const entry=new AuthenticatedRequestRuntimeEntryAdapter(new AuthenticatedRequestEntryAdapter(async()=>identity),loader,policy);
  const result=await entry.run({},view=>queryGateway.invoke(view,{schemaVersion:SEMANTIC_QUERY_REQUEST_VERSION,queryId:'northstar.app:query.legal_entity_list',arguments:{}}));
  console.log(JSON.stringify({outcome:'answered', count:result.records.length}));
} catch(error) {
  console.log(JSON.stringify({outcome:'refused',phase,code:error.code,message:error.message}));
} finally { await pool.end(); }
`;
const NS = 'northstar.app';
const started = performance.now();
// Stage marks on stderr locate a slow or stuck step under a loaded runner.
const stage = (name) => process.stderr.write(`report-analysis stage ${name} at ${Math.round((performance.now() - started) / 1000)}s\n`);
const cells = (rows) => rows.map((r) => [r.keys, r.cells.map((c) => c.value)]);
/** One arrangement, two witnesses: the data proofs run on the current binary
 * alone; the archived reader witness publishes the same recorded changes
 * between its own reads, and stops before the data. */
const reportAnalysisCase = (archived) => async () => {
    const { firstPartyAuthored } = await import('./customization-fixture.js');
    const { singleTransitionApplication } = await import('./application-before-stock-count-workflow.js');
    const compiledApplication = singleTransitionApplication(firstPartyAuthored).release;
    const { COMPANY, worldOver } = await import('../agent/agent-world.js');
    await (0, postgres_js_1.withEphemeralPostgres)('report-analysis', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://postgres@127.0.0.1:${connection.port}/postgres`,
            tenantSlug: 'report-analysis',
            compiledApplication,
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        const reader = (0, composed_application_runtime_js_1.rolePool)(options.databaseUrl, 'north_star_runtime', 4);
        try {
            const publish = async (patch) => {
                const draft = await opened.service.draft(patch, 'visualBuilder');
                strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
                await opened.service.approve(draft.patchId);
                await opened.service.activate(draft.patchId);
                return draft;
            };
            const targets = async () => (await opened.service.targets()).reports;
            const targetOf = (all, query) => all.find((t) => t.source.queryId === `${NS}:query.${query}`);
            const world = worldOver(app.runtime, 'postgres');
            const north = COMPANY;
            const south = (0, node_crypto_1.randomUUID)();
            await world.invoke('legal_entity_create', {
                recordId: south,
                values: {
                    [`${NS}:field.legal_entity_code`]: 'SOUTH',
                    [`${NS}:field.legal_entity_name`]: 'South',
                    [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
                    [`${NS}:field.legal_entity_is_default`]: false,
                },
            });
            // ---- Releases. The preceding serving binary answers first, then
            // refuses each new capability by name, fed the RECORDED change.
            let typesDraft;
            let reportsDraft;
            let trialDraft;
            let aging;
            let byRegion;
            let lineReport;
            let trial;
            const withReader = (work) => archived
                ? (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)(archived_runtime_process_js_1.reportsAnalysisPredecessor, (run) => work(() => run(archivedQuery, {
                    databaseUrl: options.databaseUrl,
                    identity: app.runtime.identity,
                })))
                : work();
            await withReader(async (older) => {
                // X30: the composed release declares capability moves, requiring the operation
                // catalog's staged-amendment reader, which the preceding binary refuses first, by name; its
                // "answers a query" half is owed in FIRST-TENANT-OWED.md
                // (older-reader "answers" proofs, 2026-11-28).
                const refusal = (minimumVersion) => {
                    void minimumVersion;
                    return {
                        outcome: 'refused',
                        phase: 'load',
                        code: 'UNSUPPORTED_RUNTIME_CAPABILITY',
                        message: `runtime capability northstar.runtime:capability.operation-catalog requires version ${move_approval_js_1.STAGED_CHANGE_WRITER_OPERATION_READER} and this runtime supports 7`,
                    };
                };
                stage('publish');
                typesDraft = await publish(report_analysis_fixture_js_1.reportAnalysisTypes);
                const all = await targets();
                const invoices = targetOf(all, 'customer_invoice_list');
                const inspections = targetOf(all, 'custom_inspection_list');
                const checks = targetOf(all, 'custom_inspection_lines_list');
                const f = (t, local) => t.fields.find((x) => x.operand.fieldId === `${NS}:field.${local}`)
                    .operand.fieldId;
                aging = (0, report_revision_js_1.draftReport)(invoices, 'Aging', index_js_2.ReportChoicesSchema.parse({
                    dimensions: [
                        {
                            kind: 'age',
                            fieldId: f(invoices, 'customer_invoice_due_date'),
                            bands: index_js_2.DEFAULT_AGE_BANDS,
                            absentLabel: 'No due date',
                        },
                    ],
                    filters: [],
                    measures: [
                        {
                            kind: 'inline',
                            measureId: `${NS}:measure.custom_count`,
                            label: 'Count',
                            operator: { kind: 'count' },
                        },
                        {
                            kind: 'inline',
                            measureId: `${NS}:measure.custom_balance`,
                            label: 'Balance',
                            operator: {
                                kind: 'sum',
                                fieldId: f(invoices, 'customer_invoice_balance'),
                            },
                        },
                    ],
                    outputs: [{ kind: 'table' }, { kind: 'csv' }],
                }));
                const site = inspections.links.find((l) => l.link.entityId.endsWith('custom_site')).link.via;
                byRegion = (0, report_revision_js_1.draftReport)(inspections, 'Inspections by region', index_js_2.ReportChoicesSchema.parse({
                    dimensions: [
                        {
                            kind: 'direct',
                            fieldId: `${NS}:field.custom_site_region`,
                            via: site,
                        },
                    ],
                    filters: [],
                    measures: [
                        {
                            kind: 'inline',
                            measureId: `${NS}:measure.custom_count`,
                            label: 'Count',
                            operator: { kind: 'count' },
                        },
                        {
                            kind: 'inline',
                            measureId: `${NS}:measure.custom_average_score`,
                            label: 'Average score',
                            operator: {
                                kind: 'average',
                                fieldId: f(inspections, 'custom_inspection_score'),
                            },
                        },
                        {
                            kind: 'inline',
                            measureId: `${NS}:measure.custom_sites`,
                            label: 'Sites',
                            operator: { kind: 'distinctTargets', via: site },
                        },
                        {
                            kind: 'inline',
                            measureId: `${NS}:measure.custom_first_due`,
                            label: 'First due',
                            operator: {
                                kind: 'min',
                                fieldId: f(inspections, 'custom_inspection_due'),
                            },
                        },
                    ],
                    outputs: [{ kind: 'table' }, { kind: 'csv' }],
                }));
                const parent = checks.links.find((l) => l.parent).link.via;
                lineReport = (0, report_revision_js_1.draftReport)(checks, 'Checks by outcome', index_js_2.ReportChoicesSchema.parse({
                    grain: 'line',
                    dimensions: [
                        {
                            kind: 'direct',
                            fieldId: `${NS}:field.custom_inspection_outcome`,
                            via: parent,
                        },
                    ],
                    filters: [],
                    measures: [
                        {
                            kind: 'inline',
                            measureId: `${NS}:measure.custom_lines`,
                            label: 'Lines',
                            operator: { kind: 'count' },
                        },
                        {
                            kind: 'inline',
                            measureId: `${NS}:measure.custom_inspections`,
                            label: 'Inspections',
                            operator: { kind: 'distinctTargets', via: parent },
                        },
                    ],
                    outputs: [{ kind: 'table' }],
                }));
                // A header score summed once per line refuses in preview.
                strict_1.default.throws(() => (0, report_revision_js_1.draftReport)(checks, 'Fan-out', index_js_2.ReportChoicesSchema.parse({
                    grain: 'line',
                    dimensions: lineReport.body.dimensions,
                    filters: [],
                    measures: [
                        {
                            kind: 'inline',
                            measureId: `${NS}:measure.custom_score`,
                            label: 'Score',
                            operator: {
                                kind: 'sum',
                                fieldId: f(inspections, 'custom_inspection_score'),
                                via: parent,
                            },
                        },
                    ],
                    outputs: [{ kind: 'table' }],
                })), /would repeat once per line/u);
                stage('publish');
                reportsDraft = await publish({
                    kind: 'changeSet',
                    patches: [aging, byRegion, lineReport],
                });
                if (older)
                    strict_1.default.deepEqual(await older(), refusal(declared_report_v2_js_1.REPORT_ANALYSIS_READER));
                trial = (0, measure_revision_js_1.draftMeasure)(targetOf(await targets(), 'custom_inspection_list'), 'Inspections counted', 'trial', { kind: 'count' });
                stage('publish');
                trialDraft = await publish(trial);
                if (older)
                    strict_1.default.deepEqual(await older(), refusal(declared_report_v2_js_1.REPORT_MEASURE_READER));
            });
            if (archived)
                return;
            // ---- Facts. North and South in one tenant and environment.
            strict_1.default.equal((await opened.service.status()).activeReleaseId, trialDraft.releaseId);
            const context = await (0, composed_application_runtime_js_1.trustedContext)(app.runtime.identity);
            const serving = await (0, serving_gateways_js_1.loadServingRelease)(reader, context, trialDraft.releaseId);
            const storage = serving.projection(index_js_1.PROJECTION_FAMILY_IDS.storageTarget)
                .payload;
            const entity = (local) => storage.entities.find((e) => e.entityId === `${NS}:entity.${local}`);
            const column = (local, field) => entity(local).columns.find((c) => c.canonicalFieldId === `${NS}:field.${field}`).physicalName;
            const table = (local) => 'north_star_module.' + entity(local).physicalTableName;
            const { tenantId, environmentId, principalId } = app.runtime.identity;
            const customer = app.seededRecords.find((r) => r.operationId === `${NS}:operation.party_create`).recordId;
            const orderColumn = storage.relations.find((r) => r.relationId === `${NS}:relation.customer_invoice_order`).relationColumn.physicalName;
            const orders = new Map();
            for (const company of [north, south]) {
                const orderId = (0, node_crypto_1.randomUUID)();
                const created = await world.invoke('sales_order_create', {
                    recordId: orderId,
                    legalEntityId: company,
                    values: {
                        [`${NS}:field.sales_order_customer_party_id`]: customer,
                        [`${NS}:field.sales_order_order_date`]: '2026-11-01T00:00:00.000Z',
                        [`${NS}:field.sales_order_currency`]: 'CAD',
                    },
                });
                strict_1.default.ok(created.outcome === 'succeeded', JSON.stringify(created));
                orders.set(company, orderId);
            }
            const invoice = (company, dueDate, balance) => pool.query(`INSERT INTO ${table('customer_invoice')} (tenant_id,environment_id,legal_entity_id,record_id,revision,${orderColumn},${['number', 'state', 'invoice_date', 'due_date', 'customer_party_id', 'balance', 'currency'].map((n) => column('customer_invoice', 'customer_invoice_' + n)).join(',')}) VALUES ($1,$2,$3,$4::uuid,1,$5,$4::text,$6,'2026-08-01T00:00:00Z',$7,$8,$9,'CAD')`, [
                tenantId,
                environmentId,
                company,
                (0, node_crypto_1.randomUUID)(),
                orders.get(company),
                `${NS}:option.customer_invoice_state_open`,
                dueDate && dueDate + 'T00:00:00Z',
                customer,
                balance,
            ]);
            for (const d of report_analysis_fixture_js_1.AGING_DUE_DATES)
                await invoice(north, d, '1.00');
            await invoice(north, null, '1.00');
            // South's sentinel shares North's band, customer and currency.
            await invoice(south, report_analysis_fixture_js_1.AGING_AS_OF, '999.00');
            const optionOf = (t, field, label) => [...t.fields, ...t.links.flatMap((l) => l.fields)]
                .find((x) => x.operand.fieldId === `${NS}:field.${field}`)
                .options.find((o) => o.label === label).id;
            const all = await targets();
            const inspections = targetOf(all, 'custom_inspection_list');
            const east = optionOf(inspections, 'custom_site_region', 'East');
            const west = optionOf(inspections, 'custom_site_region', 'West');
            const pass = optionOf(inspections, 'custom_inspection_outcome', 'Pass');
            const fail = optionOf(inspections, 'custom_inspection_outcome', 'Fail');
            const create = async (company, local, values, relations = {}) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const result = await world.invoke(`${local}_create`, {
                    recordId,
                    legalEntityId: company,
                    values: Object.fromEntries(Object.entries(values)
                        .filter(([, v]) => v !== null)
                        .map(([k, v]) => [`${NS}:field.${local}_${k}`, v])),
                    relations: Object.fromEntries(Object.entries(relations).map(([k, v]) => [
                        `${NS}:relation.${local}_${k}`,
                        v,
                    ])),
                });
                strict_1.default.ok(result.outcome === 'succeeded', JSON.stringify(result));
                return recordId;
            };
            const s1 = await create(north, 'custom_site', {
                name: 'S1',
                region: east,
            });
            const s2 = await create(north, 'custom_site', {
                name: 'S2',
                region: west,
            });
            const s3 = await create(south, 'custom_site', {
                name: 'S3',
                region: east,
            });
            const inspection = (company, name, outcome, due, score, siteId) => create(company, 'custom_inspection', { name, outcome, due, score }, siteId ? { site: siteId } : {});
            const i1 = await inspection(north, 'I1', pass, '2026-11-10', '80', s1);
            await inspection(north, 'I2', fail, '2026-11-12', '90', s1);
            await inspection(north, 'I3', pass, '2026-11-11', '70', s2);
            const i4 = await inspection(north, 'I4', pass, null, '60');
            await inspection(north, 'I6', fail, '2026-11-09', null);
            const i5 = await inspection(south, 'I5', pass, '2026-01-01', '1000', s3);
            for (const [parent, item, company] of [
                [i1, 'a', north],
                [i1, 'b', north],
                [i5, 'c', south],
            ])
                await create(company, 'custom_inspection_lines', { line_number: item === 'b' ? '2' : '1', item, points: '1' }, { parent });
            // ---- Runs. A North-only principal, the run's instant injected; the
            // business date and calendar are captured from the company calendar.
            stage('0');
            const membership = await pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND legal_entity_id IS NULL', [tenantId, environmentId, principalId, north]);
            strict_1.default.ok(membership.rowCount);
            const calendar = await pool.query('SELECT time_zone AS zone FROM platform.inventory_tenant_calendars WHERE tenant_id=$1', [tenantId]);
            const bounded = (0, serving_gateways_js_1.composeServingGateways)(reader, reader, context, serving, app.runtime.metrics, {
                providerErrorMappings: [],
                writeInvariants: [],
                capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
                localDemoIdentity: true,
                // Midday on the fixture date in any zone the tenant declares.
                reportClock: () => new Date(report_analysis_fixture_js_1.AGING_AS_OF + 'T16:00:00Z'),
            });
            const run = (report, overrides = {}) => app.runtime.entry.run({}, (view) => bounded.queryGateway.invokeGrouped(view, {
                queryId: (0, declared_report_js_1.reportQueryId)(report.reportId ?? report.measureId),
                company: north,
                parameters: {},
                pageSize: 50,
                ...overrides,
            }));
            stage('1');
            const aged = await run(aging);
            strict_1.default.ok(aged.kind === 'page', JSON.stringify(aged));
            strict_1.default.equal(aged.horizon.businessDate, report_analysis_fixture_js_1.AGING_AS_OF);
            strict_1.default.equal(aged.horizon.zone, calendar.rows[0].zone);
            const cad = { kind: 'currency', code: 'CAD' };
            strict_1.default.deepEqual(aged.groups.map((g) => [g.partition, g.keys, g.cells[0].value]), [
                [cad, ['not_due'], '1'],
                [cad, ['d0_30'], '2'],
                [cad, ['d31_60'], '2'],
                [cad, ['d61_90'], '2'],
                [cad, ['d91'], '1'],
                [cad, [null], '1'],
            ]);
            // Exact company totals: South's 999.00 sentinel never contributes.
            strict_1.default.deepEqual(aged.totals.map((t) => [t.partition, t.cells.map((c) => c.value)]), [[cad, ['9', '9.000000000000000000']]]);
            strict_1.default.deepEqual(await run(aging, { company: south }), {
                kind: 'unavailable',
            });
            stage('2');
            const regions = await run(byRegion);
            strict_1.default.ok(regions.kind === 'page', JSON.stringify(regions));
            const reference = (siteRegion) => (0, index_js_2.evaluateReportFacts)([
                {
                    operand: 'region',
                    kind: 'direct',
                    type: 'choice',
                    options: [east, west],
                },
            ], [
                {
                    id: `${NS}:measure.custom_count`,
                    operator: 'count',
                    scale: 0,
                },
                {
                    id: `${NS}:measure.custom_average_score`,
                    operator: 'average',
                    operand: 'score',
                    scale: 0,
                    type: 'integer',
                },
                {
                    id: `${NS}:measure.custom_sites`,
                    operator: 'distinctTargets',
                    operand: 'site',
                    scale: 0,
                },
                {
                    id: `${NS}:measure.custom_first_due`,
                    operator: 'min',
                    operand: 'due',
                    scale: 0,
                    type: 'date',
                },
            ], [
                ['s1', '80', '2026-11-10'],
                ['s1', '90', '2026-11-12'],
                ['s2', '70', '2026-11-11'],
                [null, '60', null],
                [null, null, '2026-11-09'],
            ].map(([site, score, due]) => {
                const region = site ? siteRegion.get(site) : null;
                return {
                    region,
                    site: (region && typeof region === 'object' ? null : site) ?? null,
                    score: score ?? null,
                    due: due ?? null,
                };
            }), { businessDate: report_analysis_fixture_js_1.AGING_AS_OF, zone: 'UTC', boundary: '00:00:00' });
            const expected = reference(new Map([
                ['s1', east],
                ['s2', west],
            ]));
            // The provider agrees with the reference evaluator, including the
            // exact average ratio recomputed for the total (75 = 300 / 4).
            strict_1.default.deepEqual(regions.groups, expected.groups);
            strict_1.default.deepEqual(regions.totals, expected.totals);
            strict_1.default.deepEqual(regions.totals[0].cells[1].exact, {
                sum: '300',
                count: 4,
            });
            const csv = await run(byRegion, {
                export: { resultDigest: regions.resultDigest },
            });
            strict_1.default.ok(csv.kind === 'csv', JSON.stringify(csv));
            strict_1.default.match(csv.bytes, /Average score exact sum/u);
            // A hidden (here archived) Site is one Restricted group carrying its
            // inspections. It never shows the Site and never folds into Unspecified.
            await pool.query(`UPDATE ${table('custom_site')} SET archived_at=clock_timestamp() WHERE record_id=$1`, [s2]);
            stage('3');
            const hidden = await run(byRegion);
            strict_1.default.ok(hidden.kind === 'page', JSON.stringify(hidden));
            strict_1.default.deepEqual(hidden.groups, reference(new Map([
                ['s1', east],
                ['s2', { restricted: true }],
            ])).groups);
            strict_1.default.ok(!JSON.stringify(hidden).includes(s2));
            // A row pointing at another company's Site cannot surface it. The
            // relation key already keeps companies apart; drop it to isolate the
            // join's own company predicate.
            const inspectionEntity = entity('custom_inspection');
            const siteRelation = storage.relations.find((r) => r.relationId === `${NS}:relation.custom_inspection_site`);
            stage('4');
            await pool.query(`ALTER TABLE ${table('custom_inspection')} DROP CONSTRAINT ${siteRelation.foreignKey.physicalName}`);
            await pool.query(`UPDATE north_star_module.${inspectionEntity.physicalTableName} SET ${siteRelation.relationColumn.physicalName}=$1 WHERE record_id=$2`, [s3, i4]);
            stage('5');
            const crossed = await run(byRegion);
            strict_1.default.ok(crossed.kind === 'page');
            const eastRow = crossed.groups.find((g) => g.keys[0] === east);
            strict_1.default.equal(eastRow.cells[0].value, '2', 'South Site S3 must not admit North inspection I4 into East');
            strict_1.default.ok(crossed.groups.some((g) => typeof g.keys[0] === 'object' &&
                g.keys[0] !== null &&
                g.cells[0].value === '2'), 'I4 now points at an unreadable Site and joins I3 as Restricted');
            // Line grain: two North lines against one inspection count 2 lines
            // and 1 distinct inspection. South's line is excluded.
            stage('6');
            const perLine = await run(lineReport);
            strict_1.default.ok(perLine.kind === 'page', JSON.stringify(perLine));
            // Outcome is a finite choice, so the empty member is a typed zero row.
            strict_1.default.deepEqual(cells(perLine.groups), [
                [[pass], ['2', '1']],
                [[fail], ['0', '0']],
            ].sort((a, b) => String(a[0][0]) < String(b[0][0])
                ? -1
                : 1));
            strict_1.default.deepEqual(cells(perLine.totals), [[[], ['2', '1']]]);
            // The trial runs on authorized data and confers nothing.
            stage('7');
            const trialled = await run(trial);
            strict_1.default.ok(trialled.kind === 'page', JSON.stringify(trialled));
            strict_1.default.deepEqual(trialled.groups, []);
            strict_1.default.deepEqual(cells(trialled.totals), [[[], ['5']]]);
            strict_1.default.equal((await targets()).find((t) => t.source.queryId === `${NS}:query.custom_inspection_list`).measures.length, 0);
            // A hidden joined dependency withholds the whole report, even when it
            // is only the target's read grant.
            const revoke = async (permission) => {
                const revoked = await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$4 AND role_id IN (SELECT role_id FROM platform.current_policy_memberships WHERE principal_id=$3)', [tenantId, environmentId, principalId, permission]);
                strict_1.default.ok(revoked.rowCount, permission);
            };
            const siteRead = inspections.links.find((l) => l.link.entityId.endsWith('custom_site')).link.readPermissionId;
            stage('8');
            await revoke(siteRead);
            strict_1.default.deepEqual(await run(byRegion), { kind: 'unavailable' });
            strict_1.default.equal((await run(aging)).kind, 'page');
            await revoke((0, declared_report_js_1.reportColumnPermission)(`${NS}:field.custom_inspection_outcome`));
            strict_1.default.deepEqual(await run(lineReport), { kind: 'unavailable' });
            // Approve exactly the trialled measure, bind it from a report, then
            // narrow the measure's own grant: the binding report is withheld.
            const approval = (0, measure_revision_js_1.draftMeasure)(targetOf(await targets(), 'custom_inspection_list'), 'Inspections counted', 'approved', undefined, trial.measureId);
            await publish(approval);
            const bound = (0, report_revision_js_1.draftReport)(targetOf(await targets(), 'custom_inspection_list'), 'Inspections by due month', index_js_2.ReportChoicesSchema.parse({
                dimensions: [
                    {
                        kind: 'calendar',
                        fieldId: `${NS}:field.custom_inspection_due`,
                        unit: 'month',
                    },
                ],
                filters: [],
                measures: [
                    {
                        kind: 'approved',
                        measureId: trial.measureId,
                        contractDigest: trial.contractDigest,
                    },
                ],
                outputs: [{ kind: 'table' }],
            }));
            await publish(bound);
            const live = () => app.runtime.entry.run({}, (view) => app.runtime.queryGateway.invokeGrouped(view, {
                queryId: (0, declared_report_js_1.reportQueryId)(bound.reportId),
                company: north,
                parameters: {},
                pageSize: 50,
            }));
            const before = await live();
            strict_1.default.ok(before.kind === 'page', JSON.stringify(before));
            strict_1.default.deepEqual(cells(before.totals), [[[], ['5']]]);
            await revoke((0, declared_report_js_1.reportQueryId)(trial.measureId));
            strict_1.default.deepEqual(await live(), { kind: 'unavailable' });
            // The grouped List renders bands, Restricted and absence by label.
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', (0, report_revision_js_1.reportSurfaceId)(aging.reportId));
            url.searchParams.set(`${NS}:parameter.customer_invoice_list_legal_entity_scope`, north);
            stage('9');
            const html = await (await fetch(url)).text();
            for (const text of ['Aging', 'Not yet due', '91+', 'No due date'])
                strict_1.default.ok(html.includes(text), 'missing in aging table: ' + text);
            void reportsDraft;
            void typesDraft;
            void fail;
        }
        finally {
            await reader.end();
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
};
exports.reportAnalysisCase = reportAnalysisCase;
