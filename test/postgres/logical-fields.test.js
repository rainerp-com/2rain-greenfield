"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-297 (estimate 365 s)
const document_posting_js_1 = require("../../packages/canonical-model/src/document-posting.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const declared_report_js_1 = require("../../packages/canonical-model/src/declared-report.js");
const report_revision_js_1 = require("../../packages/customization/src/report-revision.js");
const validation_draft_js_1 = require("../../packages/customization/src/validation-draft.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const archived_runtime_process_js_1 = require("../helpers/archived-runtime-process.js");
const postgres_js_1 = require("../helpers/postgres.js");
// CUSTOMIZE-6 slice 1 on a running server: a tenant record type with money
// (fixed and stored currency), a quantity in kg and long notes lists each
// value with its currency or unit, shows only the viewer's company's rows in
// one tenant, sums stored-currency money per currency for a company-scoped
// principal, and the preceding serving binary answers before the change and
// refuses it by name, fed the change as recorded.
const ns = 'northstar.app';
/** origin/main 5902f0f4 (TRAIN-N): the preceding serving binary, reader 48. */
const preceding = '5902f0f4cc826d2e1cf1bd023409cb5eb5953f7b';
const field = (local) => `${ns}:field.custom_shipment_${local}`;
const list = `${ns}:surface.custom_shipment_list`;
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
const shipmentType = {
    kind: 'addRecordType',
    label: 'Shipment',
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Weight', type: 'quantity', scale: 3, unit: 'kg' },
        { label: 'Currency', type: 'currency' },
        {
            label: 'Freight',
            type: 'money',
            currency: { kind: 'stored', fieldLabel: 'Currency' },
        },
        {
            label: 'Deposit',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
        },
        { label: 'Notes', type: 'longText' },
    ],
};
(0, node_test_1.default)('tenant money, quantity and long text serve with currency and unit per company, sum per currency, and the preceding reader refuses them by name', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('logical-fields', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'logical-fields',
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
                await activate(shipmentType);
                // N3: a validation rule on the currency field drafts, approves
                // and activates: its verification witnesses are declared codes.
                const validation = (await opened.service.targets()).validationTargets.find((t) => t.entityId === `${ns}:entity.custom_shipment`);
                await activate((0, validation_draft_js_1.literalValidationDraft)(validation, {
                    fieldId: field('currency'),
                    check: 'required',
                    limit: '',
                    message: 'Choose the currency.',
                }));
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
            const create = async (company, name, currency, freight) => {
                const created = await world.invoke('custom_shipment_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: company,
                    values: {
                        [field('name')]: name,
                        [field('weight')]: '12.5',
                        [field('currency')]: currency,
                        [field('freight')]: freight,
                        [field('deposit')]: '1250',
                        [field('notes')]: 'Fragile.\nKeep upright.',
                    },
                });
                strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
                return created.readBack;
            };
            const cad = await create(agent_world_js_1.COMPANY, 'Bolts', 'CAD', '100.1');
            await create(agent_world_js_1.COMPANY, 'Nuts', 'CAD', '0.9');
            await create(agent_world_js_1.COMPANY, 'Washers', 'USD', '40');
            const southern = await create(south, 'Southern pallets', 'CAD', '900');
            // An unlisted or lower-case code is refused on write by the
            // currency field's own rule, never summed as "No currency".
            for (const code of ['GBP', 'cad']) {
                const refusedWrite = await world
                    .invoke('custom_shipment_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [field('name')]: `Refused ${code}`,
                        [field('currency')]: code,
                        [field('freight')]: '5',
                    },
                })
                    .then((result) => JSON.stringify(result), (error) => `${String(error.code)} ${error.message}`);
                strict_1.default.doesNotMatch(refusedWrite, /"outcome":"succeeded"/u, `${code} was written`);
                strict_1.default.match(refusedWrite, /MODULE_FIELD_VALUE_NOT_ALLOWED Choose CAD, USD or EUR\./u, code);
            }
            // The record form posts money and quantities as people type them
            // and keeps a note's leading blank line, with CRLF as one break.
            const formUrl = new URL(app.baseUrl);
            formUrl.searchParams.set('surface', `${ns}:surface.custom_shipment_form`);
            formUrl.searchParams.set(`${ns}:parameter.custom_shipment_get_legal_entity_scope`, agent_world_js_1.COMPANY);
            const headers = {
                cookie: 'northstar-demo-actor=manager',
                origin: formUrl.origin,
            };
            const formPage = await (await fetch(formUrl, { headers })).text();
            const formMatch = /<form id="surface-record-form" method="post" action="([^"]*)">([\s\S]*?)<\/form>/u.exec(formPage);
            strict_1.default.ok(formMatch, formPage.slice(0, 1500));
            const body = new URLSearchParams();
            for (const [input] of formMatch[2].matchAll(/<input\b[^>]*>/gu)) {
                const name = /\bname="([^"]+)"/u.exec(input)?.[1];
                if (name)
                    body.set(name, /\bvalue="([^"]*)"/u.exec(input)?.[1] ?? '');
            }
            for (const [, name, options] of formMatch[2].matchAll(/<select\b[^>]*\bname="([^"]+)"[^>]*>([\s\S]*?)<\/select>/gu)) {
                const chosen = /<option value="([^"]*)" selected>/u.exec(options) ??
                    /<option value="([^"]*)"/u.exec(options);
                if (chosen)
                    body.set(name, chosen[1]);
            }
            strict_1.default.match(formMatch[2], /<textarea[^>]*maxlength="4000"[^>]*>\n<\/textarea>/u);
            body.set(`value:${field('name')}`, 'Typed');
            body.set(`value:${field('weight')}`, '12.500');
            body.set(`value:${field('freight')}`, '19.90');
            body.set(`value:${field('deposit')}`, '1250.00');
            body.set(`value:${field('notes')}`, '\r\nFirst\r\nSecond');
            // P2: a code outside the list comes back as the form, with the
            // field's message and the typed values kept.
            body.set(`value:${field('currency')}`, 'GBP');
            const refusedPost = await fetch(new URL(formMatch[1].replaceAll('&amp;', '&'), formUrl), { method: 'POST', headers, body });
            const refusedHtml = await refusedPost.text();
            strict_1.default.equal(refusedPost.status, 422, refusedHtml.slice(-800));
            strict_1.default.match(refusedHtml, /Choose CAD, USD or EUR\./u, 'the form lost the allowed-values message');
            strict_1.default.match(refusedHtml, /value="Typed"/u);
            strict_1.default.doesNotMatch(refusedHtml, /Operation refused/u);
            body.set(`value:${field('currency')}`, 'USD');
            body.set('idempotencyKey', (0, node_crypto_1.randomUUID)());
            const posted = await fetch(new URL(formMatch[1].replaceAll('&amp;', '&'), formUrl), { method: 'POST', headers, body });
            const postedHtml = await posted.text();
            strict_1.default.equal(posted.status, 200, postedHtml.slice(-1500));
            const typedId = body.get('recordId');
            const typed = await app.runtime.entry.run({ headers }, async (view) => (await app.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${ns}:query.custom_shipment_get`,
                arguments: {
                    recordId: typedId,
                    [`${ns}:parameter.custom_shipment_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                },
            })).records[0]);
            // Read back at the field scale; the post itself was refused before.
            strict_1.default.match(String(typed.values[field('weight')]), /^12\.50*$/u);
            strict_1.default.match(String(typed.values[field('freight')]), /^19\.90*$/u);
            strict_1.default.match(String(typed.values[field('deposit')]), /^1250(?:\.0+)?$/u);
            strict_1.default.equal(typed.values[field('notes')], '\nFirst\nSecond');
            const url = new URL(app.baseUrl);
            url.searchParams.set('surface', list);
            url.searchParams.set(`${ns}:parameter.custom_shipment_list_legal_entity_scope`, agent_world_js_1.COMPANY);
            const response = await fetch(url, { redirect: 'manual' });
            const html = await response.text();
            strict_1.default.equal(response.status, 200, html.slice(0, 400));
            const row = new RegExp(`data-record-id="${cad.recordId}">([\\s\\S]*?)</tr>`, 'u').exec(html);
            strict_1.default.ok(row, 'the CAD shipment is listed');
            strict_1.default.match(row[1], />1,250\.00 CAD</u);
            strict_1.default.match(row[1], />100\.10 CAD</u);
            strict_1.default.match(row[1], />12\.5 kg</u);
            strict_1.default.doesNotMatch(html, /Southern pallets/u);
            strict_1.default.doesNotMatch(html, new RegExp(southern.recordId, 'u'));
            // A company-scoped principal sums stored-currency money per
            // currency, and only its own company's records.
            const target = (await opened.service.targets()).reports.find((t) => t.source.entityId.endsWith(':entity.custom_shipment'));
            strict_1.default.ok(target, 'the shipment type is a report source');
            const revision = (0, report_revision_js_1.draftReport)(target, 'Freight by name', schemas_js_1.ReportChoicesSchema.parse({
                dimensions: [{ kind: 'direct', fieldId: field('name') }],
                filters: [],
                measures: [
                    {
                        kind: 'inline',
                        operator: { kind: 'sum', fieldId: field('freight') },
                        measureId: 'northstar.app:measure.custom_freight',
                        label: 'Freight',
                    },
                ],
                outputs: [{ kind: 'table' }],
            }));
            await activate(revision);
            const { tenantId, environmentId, principalId } = app.runtime.identity;
            const membership = await pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND legal_entity_id IS NULL', [tenantId, environmentId, principalId, agent_world_js_1.COMPANY]);
            strict_1.default.ok(membership.rowCount);
            const sum = (company) => app.runtime.entry.run({}, (view) => app.runtime.queryGateway.invokeGrouped(view, {
                queryId: (0, declared_report_js_1.reportQueryId)(revision.reportId),
                company,
                parameters: {},
                pageSize: 10,
            }));
            const page = await sum(agent_world_js_1.COMPANY);
            strict_1.default.ok(page.kind === 'page', JSON.stringify(page));
            strict_1.default.deepEqual(page.totals.map((t) => [t.partition, t.cells[0].value]), [
                [{ kind: 'currency', code: 'CAD' }, '101.00'],
                [{ kind: 'currency', code: 'USD' }, '59.90'],
            ]);
            // The company check alone refuses South for the North principal.
            strict_1.default.deepEqual(await sum(south), { kind: 'unavailable' });
            // And the North principal's list for South shows none of South's rows.
            const southUrl = new URL(app.baseUrl);
            southUrl.searchParams.set('surface', list);
            southUrl.searchParams.set(`${ns}:parameter.custom_shipment_list_legal_entity_scope`, south);
            const southHtml = await (await fetch(southUrl)).text();
            strict_1.default.doesNotMatch(southHtml, /Southern pallets/u);
            strict_1.default.doesNotMatch(southHtml, new RegExp(southern.recordId, 'u'));
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
