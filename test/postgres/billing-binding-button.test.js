"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-553 (estimate 244 s)
/**
 * BILLING-BINDINGS 1a fix round 1, on PostgreSQL, through the Customize
 * service a person uses (`apps/api/scripts/examples/service-billing.json`,
 * the owner's example: a service order billed per day onto an invoice, with
 * no timing, so arrears read the agreed dates):
 *
 * - R16 at save: a change carrying binding IDs is refused by
 *   `CustomizationService.draft` itself (DEFECT 5).
 * - The member-built quote, in the shape the member writes (arrearsSource
 *   agreedInterval, no timing), prices a closed service order (DEFECT 3).
 * - THE BUTTON: Customize offers Generate charges as a pop-up action on the
 *   service order's record page; the owner adds it with
 *   addPopupActionRevision; it compiles and activates; pressing it opens the
 *   record Task, a person confirms, and the invoice is drafted.
 *
 * Service orders and invoices are a test case only (rule 17).
 */
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app:';
const SURFACE = `${NS}surface.custom_service_order_detail`;
const GENERATE = `${NS}operation.custom_service_order_billing_generate`;
const field = (local) => `${NS}field.custom_${local}`;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const ZONE = 'America/Edmonton';
const example = JSON.parse((0, node_fs_1.readFileSync)('apps/api/scripts/examples/service-billing.json', 'utf8'));
/** A logical date-time `days` from now at 09:00 in the plan's zone. */
const at = (days) => {
    const day = new Intl.DateTimeFormat('en-CA', {
        timeZone: ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date(Date.now() + days * 86_400_000));
    return {
        schemaVersion: 'northstar.date-time-value/v1',
        civil: `${day}T09:00`,
        zone: ZONE,
    };
};
(0, node_test_1.default)('BILLING-BINDINGS 1a: the example bills by its agreed dates, and an owner-added Generate charges button drafts the invoice with a person’s confirmation', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('billing-binding-button', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'billing-binding-button',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const ship = async (change) => {
                const drafted = await opened.service.draft(change, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await opened.service.approve(drafted.patchId);
                const activated = await opened.service.activate(drafted.patchId);
                strict_1.default.equal(activated.status, 'activated');
                return drafted;
            };
            await t.test('R16: the service refuses a change that carries binding IDs', async () => {
                const member = customization.BindRatePlanSchema.parse(example.patches.at(-1));
                const withIds = {
                    ...example,
                    patches: [
                        ...example.patches.slice(0, -1),
                        customization.recordBindingIds(member),
                    ],
                };
                const refused = await opened.service.draft(withIds, 'visualBuilder');
                strict_1.default.deepEqual(refused.status === 'refused'
                    ? { code: refused.code, message: refused.message }
                    : refused, {
                    code: 'CUSTOMIZE_BILLING_BINDING_INVALID',
                    message: 'Billing IDs are assigned when the change is saved.',
                }, 'binding IDs are the server’s: an authored change carrying them is refused at save');
            });
            await ship(example);
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const succeeded = (result) => {
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            const client = succeeded(await world.invoke('custom_client_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {},
                values: { [field('client_name')]: 'Harbour Clinic' },
            })).recordId;
            const order = async (values) => succeeded(await world.invoke('custom_service_order_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [field('service_order_name')]: 'Call-out',
                    [field('service_order_currency')]: 'CAD',
                    ...values,
                },
                relations: {
                    [`${NS}relation.custom_service_order_client`]: client,
                },
            }));
            // Prices: CAD 45 a day, published through the person-confirmed
            // Publish prices action on a service order holding the proposal.
            const authored = customization.applyCustomizationPatches(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), [
                customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse(example)),
            ]);
            strict_1.default.ok(authored.status === 'applied', JSON.stringify(authored));
            const plan = billing_js_1.BillingPlanSchema.parse(authored.authored.billingPlans.find((p) => p.id === 'service-day'));
            const publisher = await order({
                [field('service_order_starts_at')]: at(-30),
                [field('service_order_billing_proposal')]: JSON.stringify({
                    schemaVersion: 'northstar.billing-rate-table/v1',
                    version: 'a',
                    currency: 'CAD',
                    selector: { kind: 'base' },
                    planDigest: (0, terms_js_1.compileRatePlan)(plan).digest,
                    effectiveFrom: '2020-01-01T00:00:00.000Z',
                    values: { daily: '45' },
                }),
            });
            succeeded(await world.invoke('custom_service_order_billing_publish', {
                recordId: publisher.recordId,
                expectedRevision: publisher.revision,
            }));
            // A closed service order: two days, 09:00 to 09:00.
            const closed = await order({
                [field('service_order_starts_at')]: at(-3),
                [field('service_order_ends_at')]: at(-1),
            });
            // A service order still open: started, no end yet.
            const open = await order({
                [field('service_order_starts_at')]: at(-3),
            });
            /** The member-built quote of one service order. */
            const quoteOf = async (recordId) => {
                const read = await app.runtime.entry.run(MANAGER, (view) => app.runtime.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: `${NS}query.custom_service_order_billing_quote`,
                    arguments: {
                        recordId,
                        [`${NS}parameter.custom_service_order_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                    },
                }));
                strict_1.default.equal(read.outcome, 'exact', JSON.stringify(read));
                const text = String(read.records[0].values[`${NS}metric.custom_service_order_billing_explanation`]);
                const parsed = JSON.parse(text);
                return { ...parsed, text: text.slice(0, 1500) };
            };
            const cents = (q) => (q.quote?.lines ?? []).reduce((sum, l) => sum + BigInt(l.differenceCents), 0n);
            // The drafted invoice lines of the client, read from storage.
            const storage = (await pool.query(`SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
                 FROM platform.active_release_pointers p
                 JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
                 JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                 JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                  AND blob.artifact_kind = 'projectionChunk'
                WHERE p.tenant_id = $1
                  AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`, [app.runtime.identity.tenantId])).rows[0].plan;
            const table = (entityId) => storage.entities.find((e) => e.entityId === entityId);
            const column = (entityId, fieldId) => (0, pg_1.escapeIdentifier)(table(entityId).columns.find((c) => c.canonicalFieldId === fieldId).physicalName);
            const relation = (relationId) => (0, pg_1.escapeIdentifier)(storage.relations.find((r) => r.relationId === relationId)
                .relationColumn.physicalName);
            const INVOICE = `${NS}entity.custom_invoice`;
            const LINES = `${NS}entity.custom_invoice_lines`;
            const draftedLines = async () => (await pool.query(`SELECT l.${column(LINES, field('invoice_lines_amount'))}::text AS amount
                   FROM north_star_module.${(0, pg_1.escapeIdentifier)(table(LINES).physicalTableName)} l
                   JOIN north_star_module.${(0, pg_1.escapeIdentifier)(table(INVOICE).physicalTableName)} n
                     ON (n.tenant_id, n.environment_id, n.record_id)
                      = (l.tenant_id, l.environment_id, l.${relation(`${NS}relation.custom_invoice_lines_parent`)})
                  WHERE l.tenant_id = $1 AND l.archived_at IS NULL
                    AND n.${relation(`${NS}relation.custom_invoice_client`)} = $2`, [app.runtime.identity.tenantId, client])).rows.map((r) => r.amount);
            await t.test('the member-built quote, no timing and arrears on the agreed dates, prices the closed order and not the open one', async () => {
                const closedQuote = await quoteOf(closed.recordId);
                strict_1.default.equal(closedQuote.status, 'due', closedQuote.text);
                strict_1.default.equal(cents(closedQuote), 9000n, `two agreed days at CAD 45 quote 90.00 under the member-built binding: ${closedQuote.text}`);
                // The interval source admits an empty end: an order still open
                // is never billed before it ends (onServiceEnd).
                const openQuote = await quoteOf(open.recordId);
                strict_1.default.notEqual(openQuote.status, 'due', `an open service order bills nothing before its end: ${openQuote.text}`);
                strict_1.default.equal(cents(openQuote), 0n, openQuote.text);
            });
            await t.test('Customize offers Generate charges on the record page; the owner adds the button and it compiles', async () => {
                const offered = (await opened.service.targets()).popupActions ?? [];
                const option = offered.find((o) => o.surface === SURFACE &&
                    o.target.kind === 'operation' &&
                    (0, popup_actions_js_1.popupOperationId)(o) === GENERATE);
                strict_1.default.ok(option, `Customize offers Generate charges on the service order page: ${JSON.stringify(offered.map((o) => [o.surface, (0, popup_actions_js_1.popupOperationId)(o)]))}`);
                strict_1.default.equal(option.label, 'Generate charges');
                const { popupCommand, popupOptionId } = await import('../../packages/customization/src/popup-revision.js');
                const button = popupCommand([option], {
                    option: popupOptionId(option),
                    label: 'Generate charges',
                    inputs: [],
                });
                await ship(button);
                const live = (await opened.service.targets()).popupActions.find((o) => o.surface === SURFACE && (0, popup_actions_js_1.popupOperationId)(o) === GENERATE);
                strict_1.default.equal(live.existing.length, 1, 'the button is live');
            });
            await t.test('pressing the button opens the record Task; a person confirms; the invoice is drafted at 90.00', async () => {
                const live = (await opened.service.targets()).popupActions.find((o) => o.surface === SURFACE && (0, popup_actions_js_1.popupOperationId)(o) === GENERATE);
                const actionId = live.existing[0].actionId;
                const url = new URL('/', app.baseUrl);
                url.searchParams.set('surface', SURFACE);
                url.searchParams.set('record', closed.recordId);
                url.searchParams.set(`${NS}parameter.custom_service_order_get_legal_entity_scope`, agent_world_js_1.COMPANY);
                const page = new URL((await fetch(url, MANAGER)).url);
                const post = async (values) => (await fetch(page, {
                    method: 'POST',
                    headers: {
                        origin: page.origin,
                        cookie: 'northstar-demo-actor=manager',
                    },
                    body: new URLSearchParams(values),
                })).text();
                const html = await (await fetch(page, MANAGER)).text();
                strict_1.default.ok(html.includes(`value="${actionId}"`), 'the service order page shows the Generate charges button');
                const launch = { compositionAction: actionId };
                const openedTask = await post(launch);
                const taskToken = /name="taskToken" value="([^"]+)"/u.exec(openedTask)?.[1];
                strict_1.default.ok(taskToken, openedTask.slice(-1500));
                const task = { ...launch, taskToken };
                const review = await post({ ...task, taskStage: 'prepare' });
                const preparedId = /name="preparedId" value="([^"]+)"/u.exec(review)?.[1];
                strict_1.default.ok(preparedId, review.slice(-1500));
                strict_1.default.deepEqual(await draftedLines(), [], 'nothing is drafted before the person confirms');
                const done = await post({
                    ...task,
                    taskStage: 'confirm',
                    preparedId,
                });
                strict_1.default.match(done, /Generate charges: done/u, done.slice(-1500));
                strict_1.default.deepEqual(await draftedLines(), ['90.00'], 'the confirmed button drafts one invoice line: two agreed days at CAD 45');
            });
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
