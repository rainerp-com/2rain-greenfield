"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-351 (estimate 331 s)
require("../helpers/use-orders-design.js");
const move_approval_js_1 = require("../../packages/canonical-model/src/move-approval.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const promises_1 = require("node:timers/promises");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const composed_application_runtime_js_2 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const archived_runtime_process_js_1 = require("../helpers/archived-runtime-process.js");
const postgres_js_1 = require("../helpers/postgres.js");
const reports_preceding_release_js_1 = require("../helpers/reports-preceding-release.js");
const report_company_reader_suite_js_1 = require("../helpers/report-company-reader-suite.js");
(0, node_test_1.default)('Invoice report reads exact company partitions and coverage, filters civil dates, pages complete totals and issues audited bytes', { timeout: 900_000 }, async () => {
    const { randomUUID, createHash } = await import('node:crypto');
    const { ReportChoicesSchema } = await import('../../packages/canonical-model/src/schemas.js');
    const { draftReport } = await import('../../packages/customization/src/report-revision.js');
    const { REPORT_EXPORT_PERMISSION, reportColumnPermission, reportQueryId } = await import('../../packages/canonical-model/src/declared-report.js');
    const { firstPartyAuthored } = await import('../helpers/customization-fixture.js');
    const { nextPlatformRelease, singleTransitionApplication } = await import('../helpers/application-before-stock-count-workflow.js');
    const compiledApplication = singleTransitionApplication(firstPartyAuthored).release;
    const { projectionPayload } = await import('../compiler/helpers.js');
    const { PROJECTION_FAMILY_IDS } = await import('../../packages/compiler/src/index.js');
    const { COMPANY, worldOver } = await import('../agent/agent-world.js');
    await (0, postgres_js_1.withEphemeralPostgres)('report-invoice', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://postgres@127.0.0.1:${connection.port}/postgres`,
            tenantSlug: 'report-invoice',
            compiledApplication,
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const olderReader = (minimumVersion) => (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)(reports_preceding_release_js_1.reportsPredecessor, async (run) => {
                // The surface floor is no longer what refuses first.
                void minimumVersion;
                const result = await run(report_company_reader_suite_js_1.archivedQuery, {
                    databaseUrl: options.databaseUrl,
                    identity: app.runtime.identity,
                });
                strict_1.default.deepEqual(result, {
                    outcome: 'refused',
                    phase: 'load',
                    code: 'UNSUPPORTED_RUNTIME_CAPABILITY',
                    // X30: the staged-amendment reader is refused first,
                    // whatever surface floor the release also needs.
                    message: `runtime capability northstar.runtime:capability.operation-catalog requires version ${move_approval_js_1.STAGED_CHANGE_WRITER_OPERATION_READER} and this runtime supports 6`,
                });
            });
            await olderReader((await import('../../packages/canonical-model/src/constants.js'))
                .REPORT_SOURCE_READER);
            const target = (await opened.service.targets()).reports.find((t) => t.source.entityId.endsWith(':entity.customer_invoice'));
            const id = (suffix) => target.fields.find((f) => f.operand.fieldId.endsWith('_' + suffix))
                .operand.fieldId;
            const revision = draftReport(target, 'Balance by customer', ReportChoicesSchema.parse({
                dimensions: [
                    { kind: 'direct', fieldId: id('customer_party_id') },
                ],
                filters: [{ kind: 'dateRange', fieldId: id('invoice_date') }],
                measures: [
                    {
                        kind: 'inline',
                        operator: { kind: 'sum', fieldId: id('balance') },
                        measureId: 'northstar.app:measure.custom_balance',
                        label: 'Balance',
                    },
                ],
                outputs: [{ kind: 'table' }, { kind: 'csv' }],
            }));
            const draft = await opened.service.draft(revision, 'visualBuilder');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            await opened.service.approve(draft.patchId);
            await opened.service.activate(draft.patchId);
            await olderReader((await import('../../packages/canonical-model/src/declared-report.js')).DECLARED_REPORT_READER);
            const types = projectionPayload((0, composed_application_runtime_js_2.parseCompiledApplication)(compiledApplication).application.compiled, PROJECTION_FAMILY_IDS.storageTarget);
            const entity = types.entities.find((e) => e.entityId === target.source.entityId);
            const table = 'north_star_module.' + entity.physicalTableName;
            const col = (name) => entity.columns.find((c) => c.canonicalFieldId === id(name))
                .physicalName;
            const { tenantId, environmentId, principalId } = app.runtime.identity;
            const north = COMPANY;
            const world = worldOver(app.runtime, 'postgres');
            const south = randomUUID();
            await world.invoke('legal_entity_create', {
                recordId: south,
                values: {
                    'northstar.app:field.legal_entity_code': 'SOUTH',
                    'northstar.app:field.legal_entity_name': 'South',
                    'northstar.app:field.legal_entity_status': 'northstar.app:option.legal_entity_status_active',
                    'northstar.app:field.legal_entity_is_default': false,
                },
            });
            const customer = app.seededRecords.find((r) => r.operationId === 'northstar.app:operation.party_create').recordId;
            const orderColumn = types.relations.find((r) => r.relationId === 'northstar.app:relation.customer_invoice_order').relationColumn.physicalName;
            const orders = new Map();
            for (const company of [north, south]) {
                const orderId = randomUUID();
                const parent = await world.invoke('sales_order_create', {
                    recordId: orderId,
                    legalEntityId: company,
                    values: {
                        'northstar.app:field.sales_order_customer_party_id': customer,
                        'northstar.app:field.sales_order_order_date': '2026-11-01T00:00:00.000Z',
                        'northstar.app:field.sales_order_currency': 'CAD',
                    },
                });
                strict_1.default.ok(parent.outcome === 'succeeded', JSON.stringify(parent));
                orders.set(company, orderId);
            }
            const insert = async (company, group, amount, currency, day = '2026-11-01', writer = pool) => {
                const record = randomUUID();
                await writer.query(`INSERT INTO ${table} (tenant_id,environment_id,legal_entity_id,record_id,revision,${orderColumn},${['number', 'state', 'invoice_date', 'customer_party_id', 'balance', 'currency'].map(col).join(',')}) VALUES ($1,$2,$3,$4,1,$11,$5,$6,$7,$8,$9,$10)`, [
                    tenantId,
                    environmentId,
                    company,
                    record,
                    record,
                    'northstar.app:option.customer_invoice_state_open',
                    day + 'T00:00:00Z',
                    group,
                    amount,
                    currency,
                    orders.get(company),
                ]);
                return record;
            };
            const edit = await insert(north, customer, '10.25', 'CAD');
            await insert(north, customer, '1.75', 'CAD');
            await insert(north, customer, '4.00', 'USD');
            await insert(north, customer, '-0.005', 'EUR');
            await insert(north, customer, null, 'CAD');
            await insert(north, customer, '3.00', null);
            await insert(south, customer, '90.00', 'CAD');
            await insert(north, customer, '100', 'CAD', '2026-11-02');
            // The aggregate itself checks the stored company. The fixture role still
            // has a workspace-wide grant here, so policy alone would allow this UUID.
            const unknown = randomUUID();
            await app.runtime.entry.run({}, async (view) => {
                strict_1.default.deepEqual(await app.runtime.queryGateway.invokeGrouped(view, {
                    queryId: reportQueryId(revision.reportId),
                    company: unknown,
                    parameters: {},
                    pageSize: 1,
                }), { kind: 'unavailable' });
            });
            const membership = await pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND legal_entity_id IS NULL', [tenantId, environmentId, principalId, north]);
            strict_1.default.ok(membership.rowCount);
            const request = {
                queryId: reportQueryId(revision.reportId),
                company: north,
                parameters: {
                    [id('invoice_date')]: { from: '2026-11-01', until: '2026-11-02' },
                },
                pageSize: 2,
            };
            const run = (overrides = {}) => app.runtime.entry.run({}, (view) => app.runtime.queryGateway.invokeGrouped(view, {
                ...request,
                ...overrides,
            }));
            const page = await run();
            strict_1.default.ok(page.kind === 'page', JSON.stringify(page));
            strict_1.default.deepEqual(page.totals.map((t) => [
                t.partition,
                t.cells[0].value,
                t.cells[0].recordsWithoutMeasure,
            ]), [
                [{ kind: 'currency', code: 'CAD' }, '12.000000000000000000', 1],
                [{ kind: 'currency', code: 'EUR' }, '-0.005000000000000000', 0],
                [{ kind: 'currency', code: 'USD' }, '4.000000000000000000', 0],
                [{ kind: 'noCurrency' }, '3.000000000000000000', 0],
            ]);
            strict_1.default.ok(page.next);
            const next = await run({ cursor: page.next });
            strict_1.default.ok(next.kind === 'page');
            strict_1.default.deepEqual(next.totals, page.totals);
            strict_1.default.deepEqual([...page.groups, ...next.groups].map((r) => r.partition), page.totals.map((r) => r.partition));
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', revision.reportId.replace(':report.custom_', ':surface.custom_report_'));
            url.searchParams.set('northstar.app:parameter.customer_invoice_list_legal_entity_scope', north);
            url.searchParams.set(id('invoice_date') + '.from', '2026-11-01');
            url.searchParams.set(id('invoice_date') + '.until', '2026-11-02');
            const html = await (await fetch(url)).text();
            for (const text of [
                'Balance by customer',
                'No currency',
                '1 record without Balance',
                '-0.005000000000000000',
                'Export CSV',
            ])
                strict_1.default.ok(html.includes(text), 'missing in report table: ' + text);
            const link = html.match(/href="([^"]+)">Export CSV<\/a>/u)?.[1];
            strict_1.default.ok(link, 'the grouped table must link to an audited CSV');
            const download = new URL(link.replaceAll('&amp;', '&'), url);
            const httpFile = await fetch(download);
            strict_1.default.equal(httpFile.status, 200);
            strict_1.default.match(httpFile.headers.get('content-type') ?? '', /^text\/csv/u);
            const emitted = Buffer.from(await httpFile.arrayBuffer());
            const emittedDigest = createHash('sha256')
                .update(emitted)
                .digest('hex');
            const matched = await pool.query("SELECT invocation_id FROM platform.trust_action_invocations WHERE tenant_id=$1 AND environment_id=$2 AND execution_principal_id=$3 AND action_id='northstar.runtime:action.issue_report_csv' AND metadata->'outputDigest'->>'value'=$4 AND metadata->'companyId'->>'value'=$5", [tenantId, environmentId, principalId, emittedDigest, north]);
            strict_1.default.equal(matched.rowCount, 1, 'a receipt must match the actual HTTP payload');
            const file = await run({
                export: { resultDigest: page.resultDigest },
            });
            strict_1.default.ok(file.kind === 'csv', JSON.stringify(file));
            strict_1.default.ok(file.bytes.includes(customer));
            strict_1.default.match(file.bytes, /"-0.005000000000000000"/u);
            strict_1.default.match(file.bytes, /"No currency"/u);
            strict_1.default.match(file.bytes, /Records without Balance/u);
            const receipt = await pool.query('SELECT metadata,execution_principal_id FROM platform.trust_action_invocations WHERE invocation_id=$1', [file.receiptId]);
            strict_1.default.equal(receipt.rows[0]?.execution_principal_id, principalId);
            const evidence = receipt.rows[0].metadata;
            strict_1.default.equal(evidence.outputDigest.value, createHash('sha256').update(file.bytes).digest('hex'));
            strict_1.default.equal(evidence.byteCount.value, Buffer.byteLength(file.bytes));
            strict_1.default.equal(evidence.companyId.value, north);
            strict_1.default.equal(evidence.reportId.value, revision.reportId);
            strict_1.default.equal(evidence.revisionId.value, revision.revisionId);
            strict_1.default.deepEqual([
                evidence.facts.value,
                evidence.groups.value,
                evidence.totals.value,
            ], [6, 4, 4]);
            const reader = (0, composed_application_runtime_js_1.rolePool)(options.databaseUrl, 'north_star_runtime', 4);
            try {
                const context = await (0, composed_application_runtime_js_1.trustedContext)(app.runtime.identity);
                const serving = await (0, serving_gateways_js_1.loadServingRelease)(reader, context, draft.releaseId);
                const bounded = (0, serving_gateways_js_1.composeServingGateways)(reader, reader, context, serving, app.runtime.metrics, {
                    providerErrorMappings: [],
                    writeInvariants: [],
                    capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
                    reportLimits: { bytes: 256 },
                    localDemoIdentity: true,
                });
                strict_1.default.deepEqual(await app.runtime.entry.run({}, (view) => bounded.queryGateway.invokeGrouped(view, request)), { kind: 'narrow' }, 'the byte budget is reader policy on the same stored report revision');
            }
            finally {
                await reader.end();
            }
            const blocker = await pool.connect();
            try {
                await blocker.query('BEGIN');
                await blocker.query('LOCK TABLE ' + table + ' IN ACCESS EXCLUSIVE MODE');
                strict_1.default.deepEqual(await run(), { kind: 'narrow' }, 'a PostgreSQL statement timeout must ask for a narrower filter');
            }
            finally {
                await blocker.query('ROLLBACK');
                blocker.release();
            }
            // Refuse this scoped issuance at the real append. The transport must receive no file.
            await pool.query("ALTER TABLE platform.trust_action_invocations ADD CONSTRAINT report_audit_unavailable CHECK (action_id <> 'northstar.runtime:action.issue_report_csv') NOT VALID");
            strict_1.default.deepEqual(await run({ export: { resultDigest: page.resultDigest } }), { kind: 'unavailable' });
            const unissued = await fetch(download);
            strict_1.default.equal(unissued.status, 404);
            strict_1.default.equal(unissued.headers.get('content-disposition'), null);
            strict_1.default.doesNotMatch(await unissued.text(), /Records without Balance|12\.000000000000000000/u);
            await pool.query('ALTER TABLE platform.trust_action_invocations DROP CONSTRAINT report_audit_unavailable');
            strict_1.default.deepEqual(await run({ company: south }), {
                kind: 'unavailable',
            });
            strict_1.default.deepEqual(await run({ pageSize: 51 }), { kind: 'narrow' });
            await pool.query(`UPDATE ${table} SET ${col('balance')}=11 WHERE record_id=$1`, [edit]);
            strict_1.default.deepEqual(await run({ cursor: page.next }), {
                kind: 'refresh',
            });
            strict_1.default.deepEqual(await run({ export: { resultDigest: page.resultDigest } }), { kind: 'refresh' });
            // A second range needs its own existing-table index. The size check counts
            // both companies and runs again under the same lock as CREATE INDEX.
            const dueDate = id('due_date');
            const second = draftReport(target, 'Due balances by customer', ReportChoicesSchema.parse({
                dimensions: revision.body.dimensions,
                measures: revision.body.measures,
                outputs: revision.body.outputs,
                filters: [{ kind: 'dateRange', fieldId: dueDate }],
            }));
            const size = Number((await pool.query('SELECT count(*) AS n FROM ' + table)).rows[0].n);
            const previous = process.env.NORTH_STAR_REPORT_INDEX_ROW_CEILING;
            const writer = await pool.connect();
            try {
                process.env.NORTH_STAR_REPORT_INDEX_ROW_CEILING = String(size - 1);
                const tooLarge = await opened.service.draft(second, 'visualBuilder');
                strict_1.default.ok(tooLarge.status === 'refused', JSON.stringify(tooLarge));
                strict_1.default.match(tooLarge.message, /Due balances by customer/u);
                strict_1.default.ok(tooLarge.message.includes(col('due_date')));
                process.env.NORTH_STAR_REPORT_INDEX_ROW_CEILING = String(size);
                const atCeiling = await opened.service.draft(second, 'visualBuilder');
                strict_1.default.ok(atCeiling.status === 'drafted', JSON.stringify(atCeiling));
                await opened.service.approve(atCeiling.patchId);
                await writer.query('BEGIN');
                await insert(south, customer, '1', 'CAD', '2026-11-01', writer);
                const outcome = opened.service.activate(atCeiling.patchId).then(() => null, (error) => error);
                const bound = performance.now() + 60_000;
                let waiting = false;
                while (!waiting && performance.now() < bound) {
                    waiting =
                        (await pool.query("SELECT 1 FROM pg_locks WHERE relation=$1::regclass AND mode='ShareLock' AND NOT granted", [table])).rowCount === 1;
                    if (!waiting)
                        await (0, promises_1.setTimeout)(25);
                }
                strict_1.default.ok(waiting, 'the approved report build must wait on the pooled Invoice table');
                await writer.query('COMMIT');
                const failure = await outcome;
                strict_1.default.ok(failure instanceof Error &&
                    failure.message.includes(second.label) &&
                    failure.message.includes(col('due_date')) &&
                    /ceiling/u.test(failure.message), String(failure));
                strict_1.default.equal((await opened.service.status()).activeReleaseId, draft.releaseId);
            }
            finally {
                await writer.query('ROLLBACK');
                writer.release();
                if (previous === undefined)
                    delete process.env.NORTH_STAR_REPORT_INDEX_ROW_CEILING;
                else
                    process.env.NORTH_STAR_REPORT_INDEX_ROW_CEILING = previous;
            }
            const beforeUpgrade = await run();
            strict_1.default.ok(beforeUpgrade.kind === 'page');
            const unbound = structuredClone(firstPartyAuthored);
            const invoice = unbound.entities.find((entity) => entity.entityId === target.source.entityId);
            const balance = id('balance');
            strict_1.default.ok(invoice.reportSource);
            strict_1.default.ok(invoice.reportSource.amounts.some((amount) => amount.fieldId === balance));
            invoice.reportSource.amounts = invoice.reportSource.amounts.filter((amount) => amount.fieldId !== balance);
            const conflict = await (0, composition_root_js_1.openComposedApplicationRuntime)({
                ...options,
                compiledApplication: nextPlatformRelease(compiledApplication, unbound),
            });
            try {
                const refusal = conflict.customizationUpgrade;
                strict_1.default.ok(refusal?.status === 'rejected', JSON.stringify(refusal));
                strict_1.default.equal(refusal.code, 'INCOMPATIBLE_TYPE');
                strict_1.default.ok(refusal.report?.findings.some((finding) => finding.subject === balance), JSON.stringify(refusal));
                strict_1.default.equal(conflict.activeReleaseId, draft.releaseId);
                const stillServing = await conflict.entry.run({}, (view) => conflict.queryGateway.invokeGrouped(view, request));
                strict_1.default.ok(stillServing.kind === 'page');
                strict_1.default.deepEqual(stillServing.totals, beforeUpgrade.totals);
            }
            finally {
                await conflict.close();
            }
            const relabelled = structuredClone(firstPartyAuthored);
            const field = relabelled.fields.find((field) => field.fieldId === balance);
            field.label = 'Remaining balance';
            const compatible = {
                ...options,
                compiledApplication: nextPlatformRelease(compiledApplication, relabelled),
            };
            const nextRuntime = await (0, composition_root_js_1.openComposedApplicationRuntime)(compatible);
            try {
                const upgrade = nextRuntime.customizationUpgrade;
                strict_1.default.ok(upgrade?.status === 'drafted', JSON.stringify(upgrade));
                const publisher = await (0, composition_root_js_1.openCustomizeService)(compatible);
                try {
                    await publisher.service.approve(upgrade.upgradeId);
                    await publisher.service.activate(upgrade.upgradeId);
                }
                finally {
                    await publisher.close();
                }
                const replayed = await nextRuntime.entry.run({}, (view) => nextRuntime.queryGateway.invokeGrouped(view, request));
                strict_1.default.ok(replayed.kind === 'page');
                strict_1.default.deepEqual(replayed.totals, beforeUpgrade.totals);
            }
            finally {
                await nextRuntime.close();
            }
            const revoke = async (permission) => {
                const revoked = await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$4 AND role_id IN (SELECT role_id FROM platform.current_policy_memberships WHERE principal_id=$3)', [tenantId, environmentId, principalId, permission]);
                strict_1.default.ok(revoked.rowCount);
            };
            await revoke(REPORT_EXPORT_PERMISSION);
            const after = await run();
            strict_1.default.ok(after.kind === 'page');
            strict_1.default.deepEqual(await run({ export: { resultDigest: after.resultDigest } }), { kind: 'unavailable' });
            await revoke(reportColumnPermission(id('currency')));
            strict_1.default.deepEqual(await run(), { kind: 'unavailable' });
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
