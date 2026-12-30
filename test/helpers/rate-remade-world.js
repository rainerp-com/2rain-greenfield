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
exports.changeSet = exports.third = exports.second = exports.weekly = exports.OTHER_WEEK = exports.WEEK = exports.cleaning = exports.THIRD = exports.SECOND = exports.FIRST = exports.bindFirst = exports.example = exports.field = void 0;
exports.openRollbackWorld = openRollbackWorld;
/**
 * A company whose billing rules are bound, rolled back and bound again through
 * the Customize service a person uses, with service orders and invoices to
 * bill. Moved here from billing-binding-rollback.test.ts (RATE-START-1).
 *
 * Service orders and invoices are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("./billing-drafts-world.js");
const supplier_credit_world_js_1 = require("./supplier-credit-world.js");
const NS = 'northstar.app:';
const field = (local) => `${NS}field.custom_${local}`;
exports.field = field;
const INVOICE = `${NS}entity.custom_invoice`;
const LINES = `${NS}entity.custom_invoice_lines`;
const ORDER = `${NS}entity.custom_service_order`;
exports.example = JSON.parse((0, node_fs_1.readFileSync)('apps/api/scripts/examples/service-billing.json', 'utf8'));
exports.bindFirst = exports.example.patches.at(-1);
const addFirst = exports.example.patches.at(-2);
/** The first binding's terms without its invoice: quotes only. */
const bindOnly = Object.fromEntries(Object.entries(exports.bindFirst).filter(([key]) => key !== 'drafts'));
exports.FIRST = 'service-day';
exports.SECOND = 'service-day-2';
exports.THIRD = 'service-day-3';
/**
 * A plan without time, bound for quotes only under the name "cleaning". Every
 * change below that binds a time plan carries one, so each has the same
 * stored fields: a new one is refused after a rollback (filed in BATCH-251).
 */
const cleaning = (id, version, bind = bindOnly) => [
    {
        ...addFirst,
        ratePlan: {
            ...addFirst.ratePlan,
            id,
            version,
            slots: [{ kind: 'money', id: 'cleaning', currency: 'CAD', scale: 2 }],
            components: [
                {
                    id: 'cleaning',
                    kind: 'fixed',
                    base: 'enrollment',
                    stage: 'afterCapBeforeTax',
                    taxClassification: 'standard',
                    amount: 'cleaning',
                    occurrence: { kind: 'oneOff', at: 'serviceStart' },
                },
            ],
        },
    },
    { ...bind, binding: 'cleaning', plan: { id, version } },
];
exports.cleaning = cleaning;
exports.WEEK = 'service-week';
exports.OTHER_WEEK = 'service-week-2';
/** A time plan billed every seven days, drafting onto the invoice. */
const weekly = (id, version, schedule = { kind: 'fixedDays', days: 7 }) => [
    {
        ...addFirst,
        ratePlan: {
            ...addFirst.ratePlan,
            id,
            version,
            schedule,
        },
    },
    { ...exports.bindFirst, plan: { id, version } },
];
exports.weekly = weekly;
/** The owner's other terms: a second time plan, bound like the first. */
exports.second = [
    { ...addFirst, ratePlan: { ...addFirst.ratePlan, id: exports.SECOND } },
    { ...exports.bindFirst, plan: { id: exports.SECOND, version: '1' } },
    ...(0, exports.cleaning)('service-cleaning', '1'),
];
/** A third time plan, drafting onto the invoice as the first two did. */
exports.third = [
    { ...addFirst, ratePlan: { ...addFirst.ratePlan, id: exports.THIRD } },
    { ...exports.bindFirst, plan: { id: exports.THIRD, version: '1' } },
];
const changeSet = (patches) => ({
    kind: 'changeSet',
    patches,
});
exports.changeSet = changeSet;
/** The application, the Customize service and what the cases below press. */
async function openRollbackWorld({ connection, pool, }) {
    const options = {
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: 'billing-binding-rollback',
    };
    const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
    const opened = await (0, composition_root_js_1.openCustomizeService)(options);
    const close = async () => {
        await opened.close();
        await app.close();
    };
    try {
        const ship = async (change) => {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const activated = await opened.service.activate(drafted.patchId);
            strict_1.default.equal(activated.status, 'activated');
        };
        // Release 1 lists the plan; release 2 binds it.
        await ship((0, exports.changeSet)(exports.example.patches.slice(0, -1)));
        await ship((0, exports.changeSet)([exports.bindFirst, ...(0, exports.cleaning)('service-cleaning', '1')]));
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
        const succeeded = (result) => {
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack;
        };
        const storage = (await pool.query(`SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
                 FROM platform.active_release_pointers p
                 JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
                 JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                 JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                  AND blob.artifact_kind = 'projectionChunk'
                WHERE p.tenant_id = $1
                  AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`, [app.runtime.identity.tenantId])).rows[0].plan;
        const entity = (entityId) => storage.entities.find((e) => e.entityId === entityId);
        const table = (entityId) => `north_star_module.${(0, pg_1.escapeIdentifier)(entity(entityId).physicalTableName)}`;
        const relation = (relationId) => (0, pg_1.escapeIdentifier)(storage.relations.find((r) => r.relationId === relationId)
            .relationColumn.physicalName);
        const amount = (0, pg_1.escapeIdentifier)(entity(LINES).columns.find((c) => c.canonicalFieldId === (0, exports.field)('invoice_lines_amount')).physicalName);
        const revisionOf = async (entityId, recordId) => Number((await pool.query(`SELECT revision::text FROM ${table(entityId)} WHERE (tenant_id, record_id) = ($1,$2)`, [app.runtime.identity.tenantId, recordId])).rows[0].revision);
        /** Every live invoice line addressed to a client. */
        const linesOf = async (client) => (await pool.query(`SELECT l.record_id::text AS "recordId", l.revision::int AS revision,
                        n.record_id::text AS invoice, l.${amount}::text AS amount
                   FROM ${table(LINES)} l JOIN ${table(INVOICE)} n
                     ON (n.tenant_id, n.environment_id, n.record_id)
                      = (l.tenant_id, l.environment_id, l.${relation(`${NS}relation.custom_invoice_lines_parent`)})
                  WHERE l.tenant_id = $1 AND l.archived_at IS NULL
                    AND n.${relation(`${NS}relation.custom_invoice_client`)} = $2
                  ORDER BY l.record_id`, [app.runtime.identity.tenantId, client])).rows;
        /** A client's service order over an agreed week, 210.00 at 30 a day. */
        const order = async (name, more = {}) => {
            const client = succeeded(await world.invoke('custom_client_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {},
                values: { [(0, exports.field)('client_name')]: name },
            })).recordId;
            const { recordId } = succeeded(await world.invoke('custom_service_order_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, exports.field)('service_order_name')]: 'Call-out',
                    [(0, exports.field)('service_order_currency')]: 'CAD',
                    [(0, exports.field)('service_order_starts_at')]: (0, billing_drafts_world_js_1.civil)(-10, true),
                    [(0, exports.field)('service_order_ends_at')]: (0, billing_drafts_world_js_1.civil)(-3, true),
                    ...more,
                },
                relations: {
                    [`${NS}relation.custom_service_order_client`]: client,
                },
            }));
            return { client, recordId };
        };
        const generate = async (recordId) => (0, billing_drafts_world_js_1.outcome)(world.invoke('custom_service_order_billing_generate', {
            recordId,
            expectedRevision: await revisionOf(ORDER, recordId),
        }));
        /** Publish CAD 30 a day for the plan the live release binds. */
        const publish = async (patches, planId, binding = '', values = { daily: '30' }, version = 'a') => {
            const applied = customization.applyCustomizationPatches(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), [
                customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse((0, exports.changeSet)(patches))),
            ]);
            strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
            const plan = billing_js_1.BillingPlanSchema.parse(applied.authored.billingPlans.find((p) => p.id === planId));
            const publisher = await order('Price holder', {
                [(0, exports.field)(`service_order${binding}_billing_proposal`)]: JSON.stringify({
                    schemaVersion: 'northstar.billing-rate-table/v1',
                    version,
                    currency: 'CAD',
                    selector: { kind: 'base' },
                    planDigest: (0, terms_js_1.compileRatePlan)(plan).digest,
                    effectiveFrom: `${version === 'a' ? '2020' : '2021'}-01-01T00:00:00.000Z`,
                    values,
                }),
            });
            succeeded(await world.invoke(`custom_service_order${binding}_billing_publish`, {
                recordId: publisher.recordId,
                expectedRevision: await revisionOf(ORDER, publisher.recordId),
            }));
        };
        /** The agreed start of a service order, an hour later. */
        const startLater = async (recordId) => {
            const start = (0, billing_drafts_world_js_1.civil)(-10, true);
            succeeded(await world.invoke('custom_service_order_update', {
                recordId,
                expectedRevision: await revisionOf(ORDER, recordId),
                patch: {
                    [(0, exports.field)('service_order_starts_at')]: {
                        ...start,
                        civil: new Date(Date.parse(`${start.civil}:00.000Z`) + 3_600_000)
                            .toISOString()
                            .slice(0, 16),
                    },
                },
            }));
        };
        /** Issue the client's one invoice, dated yesterday. */
        const issue = async (client, total = '210.00') => {
            const lines = await linesOf(client);
            const invoice = lines[0].invoice;
            succeeded(await world.invoke('custom_invoice_update', {
                recordId: invoice,
                expectedRevision: await revisionOf(INVOICE, invoice),
                patch: {
                    [(0, exports.field)('invoice_document_date')]: (0, supplier_credit_world_js_1.dayOf)(new Date(Date.now() - 86_400_000)),
                },
            }));
            strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(world.invoke('custom_invoice_action_issue', {
                recordId: invoice,
                expectedRevision: await revisionOf(INVOICE, invoice),
                arguments: {
                    total,
                    lineSetDigest: (0, open_item_js_1.openItemLineSetDigest)(lines.map(({ recordId, revision }) => ({
                        recordId,
                        revision,
                    }))),
                },
            })), 'succeeded');
            return invoice;
        };
        /** Void it, press Generate twice: what the client is billed anew. */
        const voidAndBillAgain = async ({ client, recordId }, invoice) => {
            strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(world.invoke('custom_invoice_action_void', {
                recordId: invoice,
                expectedRevision: await revisionOf(INVOICE, invoice),
                arguments: {},
            })), 'succeeded');
            strict_1.default.equal(await generate(recordId), 'succeeded');
            strict_1.default.equal(await generate(recordId), 'succeeded');
            return (await linesOf(client))
                .filter((l) => l.invoice !== invoice)
                .map((l) => l.amount);
        };
        return {
            opened,
            close,
            ship,
            order,
            linesOf,
            generate,
            publish,
            startLater,
            issue,
            voidAndBillAgain,
        };
    }
    catch (error) {
        await close();
        throw error;
    }
}
