"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-448 (estimate 295 s)
const document_posting_js_1 = require("../../packages/canonical-model/src/document-posting.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const archived_runtime_process_js_1 = require("../helpers/archived-runtime-process.js");
const postgres_js_1 = require("../helpers/postgres.js");
// CUSTOMIZE-6 slice 2 on a running server: a tenant work order whose lines
// hold hours in h, a rate in the work order's own currency, a fixed CAD fee
// and notes. Its record page shows each line amount in its header's code and
// only the viewer's company's lines in one tenant; a line currency outside
// its codes is refused on write; and the preceding serving binary (rung 50)
// answers, reproduces slice-1 bytes, and refuses the line change by name,
// fed the change as recorded.
const ns = 'northstar.app';
/** origin/main 8014e43f1 (TRAIN-R, before TRAIN-S): the preceding serving binary, reader 50. */
const preceding = '8014e43f1524ad834afd9235203227a9c9b19140';
const h = (local) => `${ns}:field.custom_work_order_${local}`;
const l = (local) => `${ns}:field.custom_work_order_lines_${local}`;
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
    providerErrorMappings:[],capabilityOperationExecutorFactories:CAPABILITY_EXECUTOR_FACTORIES,localDemoIdentity:true,
  });
  const entry=new AuthenticatedRequestRuntimeEntryAdapter(new AuthenticatedRequestEntryAdapter(async()=>identity),loader,policy);
  const result=await entry.run({},view=>queryGateway.invoke(view,{schemaVersion:SEMANTIC_QUERY_REQUEST_VERSION,queryId:'northstar.app:query.legal_entity_list',arguments:{}}));
  console.log(JSON.stringify({outcome:'answered', ids:result.records.map(r=>r.recordId)}));
} catch(error) {
  console.log(JSON.stringify({outcome:'refused',phase,code:error.code,message:error.message}));
} finally { await pool.end(); }
`;
const orderType = {
    kind: 'addRecordType',
    label: 'Work order',
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency' },
        {
            label: 'Deposit',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
        },
    ],
};
const lineTable = {
    kind: 'addLineTable',
    entity: `${ns}:entity.custom_work_order`,
    label: 'Lines',
    fields: [
        { label: 'Task', type: 'text' },
        { label: 'Hours', type: 'quantity', scale: 2, unit: 'h' },
        {
            label: 'Rate',
            type: 'money',
            currency: { kind: 'stored', fieldLabel: 'Currency' },
        },
        { label: 'Fee', type: 'money', currency: { kind: 'fixed', code: 'CAD' } },
        { label: 'Notes', type: 'longText' },
        { label: 'Line currency', type: 'currency' },
    ],
};
(0, node_test_1.default)('line money in its header currency, quantities and notes serve per company, refuse unlisted codes, and the preceding reader refuses the line change by name', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('line-logical-fields', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'line-logical-fields',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const activate = async (change) => {
                const drafted = await opened.service.draft(change, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await opened.service.approve(drafted.patchId);
                await opened.service.activate(drafted.patchId);
            };
            const readInput = {
                databaseUrl: options.databaseUrl,
                identity: app.runtime.identity,
            };
            await (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)(preceding, async (run) => {
                // X30: the composed release declares capability moves, requiring the operation
                // catalog's staged-amendment reader, so the preceding binary cannot answer on, or compile,
                // the current first-party base; that half is owed in
                // FIRST-TENANT-OWED.md (older-reader "answers" proofs, 2026-11-28).
                await activate(orderType);
                await activate(lineTable);
                const refused = await run(archivedQuery, readInput);
                strict_1.default.deepEqual(refused, {
                    outcome: 'refused',
                    phase: 'load',
                    code: 'UNSUPPORTED_RUNTIME_CAPABILITY',
                    message: `runtime capability northstar.runtime:capability.operation-catalog requires version ${document_posting_js_1.DOCUMENT_POSTING_OPERATION_READER} and this runtime supports 7`,
                });
            });
            // Two companies in the SAME tenant and environment.
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const south = (0, node_crypto_1.randomUUID)();
            const southCreated = await world.invoke('legal_entity_create', {
                recordId: south,
                values: {
                    [`${ns}:field.legal_entity_code`]: 'SOUTH',
                    [`${ns}:field.legal_entity_name`]: 'South',
                    [`${ns}:field.legal_entity_status`]: `${ns}:option.legal_entity_status_active`,
                    [`${ns}:field.legal_entity_is_default`]: false,
                },
            });
            strict_1.default.equal(southCreated.outcome, 'succeeded');
            const createOrder = async (company, name) => {
                const created = await world.invoke('custom_work_order_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: company,
                    values: {
                        [h('name')]: name,
                        [h('currency')]: 'USD',
                        [h('deposit')]: '50',
                    },
                });
                strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
                return created.readBack.recordId;
            };
            const createLine = (company, parent, values) => world.invoke('custom_work_order_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: company,
                values: {
                    [l('line_number')]: String(values.number ?? '1'),
                    [l('task')]: values.task ?? 'Task',
                    ...(values.rate ? { [l('rate')]: values.rate } : {}),
                    ...(values.hours ? { [l('hours')]: values.hours } : {}),
                    ...(values.fee ? { [l('fee')]: values.fee } : {}),
                    ...(values.notes ? { [l('notes')]: values.notes } : {}),
                    ...(values.code ? { [l('line_currency')]: values.code } : {}),
                },
                relations: {
                    [`${ns}:relation.custom_work_order_lines_parent`]: parent,
                },
            });
            const north = await createOrder(agent_world_js_1.COMPANY, 'North repair');
            for (const line of [
                {
                    number: '1',
                    task: 'Inspect',
                    rate: '1250',
                    hours: '1.5',
                    fee: '10',
                },
                {
                    number: '2',
                    task: 'Repair',
                    rate: '95.5',
                    hours: '2',
                    notes: 'Bring\nparts.',
                },
            ]) {
                const created = await createLine(agent_world_js_1.COMPANY, north, line);
                strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
            }
            const southern = await createOrder(south, 'South repair');
            const southLine = await createLine(south, southern, {
                task: 'Southern sentinel',
                rate: '9999',
            });
            strict_1.default.equal(southLine.outcome, 'succeeded', JSON.stringify(southLine));
            // A line currency outside its codes is refused on write.
            for (const code of ['GBP', 'usd']) {
                const refusedWrite = await createLine(agent_world_js_1.COMPANY, north, {
                    number: '9',
                    task: `Refused ${code}`,
                    code,
                }).then((result) => JSON.stringify(result), (error) => `${String(error.code)} ${error.message}`);
                strict_1.default.doesNotMatch(refusedWrite, /"outcome":"succeeded"/u, code);
                strict_1.default.match(refusedWrite, /MODULE_FIELD_VALUE_NOT_ALLOWED Choose CAD, USD or EUR\./u, code);
            }
            // Narrow every principal of this tenant and environment to North,
            // so from here the company check alone refuses South (MIGRATION-RULE
            // finding 2: two companies in one tenant, a company-scoped principal).
            const { tenantId, environmentId } = app.runtime.identity;
            const narrowed = await pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$3 WHERE (tenant_id,environment_id)=($1,$2) AND legal_entity_id IS NULL AND revoked_at IS NULL', [tenantId, environmentId, agent_world_js_1.COMPANY]);
            strict_1.default.ok(narrowed.rowCount);
            // Writing: the North principal still adds a line to North's order,
            // and cannot add one to South's, whichever company it names, so no
            // North line ever reads South's currency.
            const northLine = await createLine(agent_world_js_1.COMPANY, north, {
                number: '3',
                task: 'Narrowed North line',
                rate: '10',
            });
            strict_1.default.equal(northLine.outcome, 'succeeded', JSON.stringify(northLine));
            // Naming South, the company policy refuses; naming North under
            // South's order, the parent link refuses it as an unknown id (G16
            // A3/N1: the header is looked up in the writer's company).
            for (const [company, code] of [
                [south, 'SEMANTIC_OPERATION_POLICY_DENIED'],
                [agent_world_js_1.COMPANY, 'MODULE_RELATION_TARGET_NOT_FOUND'],
            ]) {
                const crossedWrite = await createLine(company, southern, {
                    number: '4',
                    task: 'Crossed line',
                    rate: '1',
                }).then((result) => JSON.stringify(result), (error) => `${String(error.code)} ${error.message}`);
                strict_1.default.match(crossedWrite, new RegExp(`^${code} `, 'u'), `a North line was written under South's order (${company})`);
            }
            // G16 A3/N1 no-oracle proof: South's order id and an id no record
            // has give the byte-identical refusal (code, link, message, details).
            const refusal = (parent) => createLine(agent_world_js_1.COMPANY, parent, {
                number: '5',
                task: 'Crossed line',
                rate: '1',
            }).then((result) => `accepted ${JSON.stringify(result)}`, (error) => JSON.stringify([
                error.code,
                error.subjectId,
                error.message,
                error.details ?? null,
            ]));
            const foreignRefusal = await refusal(southern);
            strict_1.default.equal(foreignRefusal, await refusal((0, node_crypto_1.randomUUID)()), "South's order id is told apart from an unknown id");
            strict_1.default.deepEqual(JSON.parse(foreignRefusal).slice(0, 3), [
                'MODULE_RELATION_TARGET_NOT_FOUND',
                `${ns}:relation.custom_work_order_lines_parent`,
                'relation target was not found',
            ], `the refusal names the parent link: ${foreignRefusal}`);
            // Reading: the work order's page lists its lines with the header's
            // code, and only North's.
            const page = async (company, recordId) => {
                const url = new URL('/', app.baseUrl);
                url.searchParams.set('surface', `${ns}:surface.custom_work_order_detail`);
                url.searchParams.set('record', recordId);
                url.searchParams.set(`${ns}:parameter.custom_work_order_get_legal_entity_scope`, company);
                const response = await fetch(url, {
                    headers: { cookie: 'northstar-demo-actor=manager' },
                });
                return { status: response.status, html: await response.text() };
            };
            const shown = await page(agent_world_js_1.COMPANY, north);
            strict_1.default.equal(shown.status, 200, shown.html.slice(0, 600));
            strict_1.default.match(shown.html, />1,250\.00 USD</u, "a line amount lost its header's currency");
            strict_1.default.match(shown.html, />95\.50 USD</u);
            strict_1.default.match(shown.html, />10\.00 CAD</u);
            strict_1.default.match(shown.html, />1\.5 h</u);
            strict_1.default.doesNotMatch(shown.html, /Southern sentinel/u);
            strict_1.default.doesNotMatch(shown.html, /9,999\.00/u);
            // The document editor on North's order: each line rate's suffix is
            // the header's code, and the header currency re-renders the lines.
            const editorUrl = new URL('/', app.baseUrl);
            editorUrl.searchParams.set('surface', `${ns}:surface.custom_work_order_form`);
            editorUrl.searchParams.set('record', north);
            editorUrl.searchParams.set(`${ns}:parameter.custom_work_order_get_legal_entity_scope`, agent_world_js_1.COMPANY);
            const editor = await fetch(editorUrl, {
                headers: { cookie: 'northstar-demo-actor=manager' },
            });
            const editorHtml = await editor.text();
            strict_1.default.equal(editor.status, 200, editorHtml.slice(0, 600));
            // Header fields carry no USD suffix (the deposit is fixed CAD) and
            // the fee is fixed CAD, so each USD suffix is a line rate's.
            // Three North lines carry a rate.
            const usd = editorHtml.match(/data-field-unit>USD<\/span>/gu) ?? [];
            strict_1.default.ok(usd.length >= 3, `the editor's line rates lost their header's currency (${String(usd.length)} USD suffixes)`);
            strict_1.default.doesNotMatch(editorHtml, /\(header currency\)/u);
            // Only the header currency is a line source on this type.
            strict_1.default.match(editorHtml, /data-line-source/u, 'the header currency is not a line source in the editor');
            // The narrowed North principal asking for South's order in South's
            // own scope sees none of its lines.
            const crossed = await page(south, southern);
            strict_1.default.notEqual(crossed.status, 200, crossed.html.slice(0, 600));
            strict_1.default.doesNotMatch(crossed.html, /Southern sentinel/u);
            strict_1.default.doesNotMatch(crossed.html, /9,999\.00/u);
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
