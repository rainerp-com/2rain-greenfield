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
exports.EQUIPMENT_SLOT = exports.bind = exports.addWeeklyFee = exports.addFee = exports.addTime = exports.recordTypes = exports.orderField = void 0;
exports.equipmentRole = equipmentRole;
exports.withRollbackWorld = withRollbackWorld;
/**
 * BILLING-FOLLOWUPS-1: service orders billed onto invoices, built, rolled
 * back and changed again through the Customize service a person uses
 * (`apps/api/scripts/examples/service-billing.json`), with the reads and
 * writes the rollback cases share. A test case only (rule 17).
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
const postgres_js_1 = require("./postgres.js");
const NS = 'northstar.app:';
const orderField = (local) => `${NS}field.custom_service_order_${local}`;
exports.orderField = orderField;
const INVOICE = `${NS}entity.custom_invoice`;
const LINES = `${NS}entity.custom_invoice_lines`;
const ORDER = `${NS}entity.custom_service_order`;
const example = JSON.parse((0, node_fs_1.readFileSync)('apps/api/scripts/examples/service-billing.json', 'utf8'));
const bindTime = example.patches.at(-1);
const timePlan = example.patches.at(-2).ratePlan;
const quantity = (0, exports.orderField)('seats');
/** The record types alone, with a required quantity on the service order. */
exports.recordTypes = example.patches.slice(0, -2).map((patch) => patch.label === 'Service order'
    ? {
        ...patch,
        fields: [
            ...patch.fields,
            { label: 'Seats', type: 'number', required: true },
        ],
    }
    : patch);
/** A time plan (a daily price per seat) as its own version. */
const addTime = (id, more = {}) => ({
    kind: 'addRatePlanVersion',
    schemaVersion: 'v6',
    ratePlan: { ...timePlan, id, ...more },
});
exports.addTime = addTime;
/** A plan with one one-off fee at the start, under component `feeId`. */
const addFee = (id, feeId = 'cleaning', more = {}) => (0, exports.addTime)(id, {
    slots: [{ kind: 'money', id: 'fee', currency: 'CAD', scale: 2 }],
    components: [
        {
            id: feeId,
            kind: 'fixed',
            base: 'enrollment',
            stage: 'afterCapBeforeTax',
            taxClassification: 'standard',
            amount: 'fee',
            occurrence: { kind: 'oneOff', at: 'serviceStart' },
        },
    ],
    ...more,
});
exports.addFee = addFee;
/** One flat price for every week of the service, charged when it is over. */
const addWeeklyFee = (id, feeId = 'weekly-price', more = {}, occurrence = {}) => (0, exports.addFee)(id, feeId, {
    schedule: { kind: 'fixedDays', days: 7 },
    components: [
        {
            id: feeId,
            kind: 'fixed',
            base: 'enrollment',
            stage: 'afterCapBeforeTax',
            taxClassification: 'standard',
            amount: 'fee',
            timing: { when: 'arrears' },
            occurrence: {
                kind: 'recurring',
                cadence: { kind: 'fixedDays', days: 7 },
                ...occurrence,
            },
        },
    ],
    ...more,
});
exports.addWeeklyFee = addWeeklyFee;
/** Bind a plan to the service order; drafts onto the invoice unless told. */
const bind = (id, { name, version = '1', drafts = true, slotId, timing, } = {}) => ({
    ...Object.fromEntries(Object.entries(bindTime).filter(([key]) => drafts || key !== 'drafts')),
    roles: {
        ...bindTime.roles,
        ...(slotId === undefined && { quantity }),
    },
    ...(slotId !== undefined && {
        source: { kind: 'bookingPossession', slotId },
    }),
    ...(timing !== undefined && { timing }),
    plan: { id, version },
    ...(name !== undefined && { binding: name }),
});
exports.bind = bind;
/** The members that let a service order hand over and take back a unit of
 * equipment, drafted as Customize drafts them. */
exports.EQUIPMENT_SLOT = `${NS}slot.custom_service_order_equipment`;
function equipmentRole(maxBackdateDays) {
    const type = {
        kind: 'addRecordType',
        label: 'Equipment',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
    };
    const applied = customization.applyCustomizationPatches(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), [
        customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse({
            kind: 'changeSet',
            patches: [...exports.recordTypes, type],
        })),
    ]);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const resources = customization.bookableResourceTargets(applied.authored);
    const resource = customization.draftBookableResource(resources, {
        kind: 'declareBookableResource',
        bookableResource: {
            action: 'declare',
            entityId: `${NS}entity.custom_equipment`,
        },
    });
    const slot = customization.draftBookingSlot(resources, customization.bookingOwnerTargets(applied.authored), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: ORDER,
            resourceEntityId: `${NS}entity.custom_equipment`,
            role: 'equipment',
            roleLabel: 'Equipment',
            fulfilment: 'tracked',
            maxBackdateDays,
        },
    }, [resource]);
    return [type, resource, slot];
}
async function withRollbackWorld(slug, body) {
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection, pool }) => {
        const w = await open(slug, connection, pool);
        try {
            await body(w);
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
async function open(slug, connection, pool) {
    const options = {
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: slug,
    };
    const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
    const opened = await (0, composition_root_js_1.openCustomizeService)(options);
    const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
    const tenant = app.runtime.identity.tenantId;
    /** Every change that is live, in order: what a price is published for. */
    const live = [];
    const ship = async (patches) => {
        const drafted = await opened.service.draft({ kind: 'changeSet', patches }, 'visualBuilder');
        strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        await opened.service.approve(drafted.patchId);
        const activated = await opened.service.activate(drafted.patchId);
        strict_1.default.equal(activated.status, 'activated', JSON.stringify(activated));
        live.push(patches);
    };
    const rollback = async () => {
        strict_1.default.equal((await opened.service.rollback()).status, 'rolledBack');
        live.pop();
    };
    const succeeded = (result) => {
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return result.readBack;
    };
    const storage = async () => (await pool.query(`SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
           FROM platform.active_release_pointers p
           JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
           JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
           JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
            AND blob.artifact_kind = 'projectionChunk'
          WHERE p.tenant_id = $1
            AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`, [tenant])).rows[0].plan;
    const table = async (entityId) => `north_star_module.${(0, pg_1.escapeIdentifier)((await storage()).entities.find((e) => e.entityId === entityId).physicalTableName)}`;
    const revisionOf = async (entityId, recordId) => Number((await pool.query(`SELECT revision::text FROM ${await table(entityId)} WHERE (tenant_id, record_id) = ($1,$2)`, [tenant, recordId])).rows[0].revision);
    /** Every live invoice line addressed to a client. */
    const linesOf = async (client) => {
        const plan = await storage();
        const relation = (id) => (0, pg_1.escapeIdentifier)(plan.relations.find((r) => r.relationId === id).relationColumn
            .physicalName);
        const amount = (0, pg_1.escapeIdentifier)(plan.entities
            .find((e) => e.entityId === LINES)
            .columns.find((c) => c.canonicalFieldId === `${NS}field.custom_invoice_lines_amount`).physicalName);
        return (await pool.query(`SELECT l.record_id::text AS "recordId", l.revision::int AS revision,
                n.record_id::text AS invoice, l.${amount}::text AS amount
           FROM ${await table(LINES)} l JOIN ${await table(INVOICE)} n
             ON (n.tenant_id, n.environment_id, n.record_id)
              = (l.tenant_id, l.environment_id, l.${relation(`${NS}relation.custom_invoice_lines_parent`)})
          WHERE l.tenant_id = $1 AND l.archived_at IS NULL
            AND n.${relation(`${NS}relation.custom_invoice_client`)} = $2
          ORDER BY l.${amount}, l.record_id`, [tenant, client])).rows;
    };
    /** A client's service order; 30 a day from day `starts` to day `ends`. */
    const order = async (name, { starts = -10, ends = -3, seats = '1', more = {}, } = {}) => {
        const client = succeeded(await world.invoke('custom_client_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            relations: {},
            values: { [`${NS}field.custom_client_name`]: name },
        })).recordId;
        const { recordId } = succeeded(await world.invoke('custom_service_order_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [(0, exports.orderField)('name')]: 'Call-out',
                [(0, exports.orderField)('currency')]: 'CAD',
                [quantity]: seats,
                [(0, exports.orderField)('starts_at')]: (0, billing_drafts_world_js_1.civil)(starts, true),
                ...(ends !== null && { [(0, exports.orderField)('ends_at')]: (0, billing_drafts_world_js_1.civil)(ends, true) }),
                ...more,
            },
            relations: { [`${NS}relation.custom_service_order_client`]: client },
        }));
        return {
            client,
            recordId,
            amounts: async () => (await linesOf(client)).map((l) => l.amount),
        };
    };
    const edit = async (recordId, patch) => {
        succeeded(await world.invoke('custom_service_order_update', {
            recordId,
            expectedRevision: await revisionOf(ORDER, recordId),
            patch: patch,
        }));
    };
    const generate = async (recordId) => (0, billing_drafts_world_js_1.outcome)(world.invoke('custom_service_order_billing_generate', {
        recordId,
        expectedRevision: await revisionOf(ORDER, recordId),
    }));
    /** The days each standing charge line of a record is kept with, counted
     * from the record's first charged day. */
    const daysCharged = async (recordId) => {
        const { rows } = await pool.query(`SELECT l.cents::text, l.covers
         FROM platform.billing_charge_lines l
         JOIN platform.billing_charge_sets s USING (tenant_id, environment_id, charge_set_id)
         JOIN platform.open_item_supplied_lines i USING (tenant_id, environment_id, line_id)
        WHERE s.tenant_id = $1 AND s.service_record = $2 AND i.released_at IS NULL`, [tenant, recordId]);
        const at = (instant) => Date.parse(instant);
        const first = Math.min(...rows.flatMap((r) => r.covers.map((c) => at(c[0]))));
        return rows
            .map((r) => ({
            cents: r.cents,
            days: r.covers.map((c) => c.map((instant) => Math.round((at(instant) - first) / 86_400_000))),
        }))
            .sort((a, b) => a.days[0][0] - b.days[0][0]);
    };
    const asManager = { headers: { cookie: 'northstar-demo-actor=manager' } };
    /** What Generate charges would do now, as the review page asks it. */
    const preview = async (recordId) => {
        const expectedRevision = await revisionOf(ORDER, recordId);
        return app.runtime.entry.run(asManager, (view) => app.runtime.operationGateway.previewTaskStep(view, `${NS}operation.custom_service_order_billing_generate`, { recordId, expectedRevision, company: agent_world_js_1.COMPANY }));
    };
    /** The record's "charge so far", as its page asks it. */
    const chargeSoFar = async (recordId) => {
        const revision = await revisionOf(ORDER, recordId);
        const read = await app.runtime.entry.run(asManager, (view) => app.runtime.chargesSoFar.read(view, {
            quoteQueryId: app.runtime.chargesSoFar.quoteFor(view, ORDER),
            records: [{ recordId, revision }],
            company: agent_world_js_1.COMPANY,
        }));
        strict_1.default.ok(read.status === 'read', JSON.stringify(read));
        return read.cells[recordId];
    };
    /** Publish a plan's prices through its own (named) binding's action. */
    const publish = async (planId, values, name, version = 'a') => {
        const applied = customization.applyCustomizationPatches(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), live.map((patches) => customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse({
            kind: 'changeSet',
            patches,
        }))));
        strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
        const plan = billing_js_1.BillingPlanSchema.parse(applied.authored.billingPlans
            .filter((p) => p.id === planId && p.bindings)
            .at(-1));
        const stem = name === undefined ? '' : `${name}_`;
        const holder = await order('Price holder', {
            more: {
                [(0, exports.orderField)(`${stem}billing_proposal`)]: JSON.stringify({
                    schemaVersion: 'northstar.billing-rate-table/v1',
                    version,
                    currency: 'CAD',
                    selector: { kind: 'base' },
                    planDigest: (0, terms_js_1.compileRatePlan)(plan).digest,
                    effectiveFrom: '2020-01-01T00:00:00.000Z',
                    values,
                }),
            },
        });
        succeeded(await world.invoke(`custom_service_order_${stem}billing_publish`, {
            recordId: holder.recordId,
            expectedRevision: await revisionOf(ORDER, holder.recordId),
        }));
    };
    /** Issue one of the client's drafts at `total`; its outcome in words. */
    const issue = async (client, invoice, total) => {
        succeeded(await world.invoke('custom_invoice_update', {
            recordId: invoice,
            expectedRevision: await revisionOf(INVOICE, invoice),
            patch: {
                [`${NS}field.custom_invoice_document_date`]: new Date(Date.now() - 86_400_000)
                    .toISOString()
                    .slice(0, 10),
            },
        }));
        return (0, billing_drafts_world_js_1.outcome)(world.invoke('custom_invoice_action_issue', {
            recordId: invoice,
            expectedRevision: await revisionOf(INVOICE, invoice),
            arguments: {
                total,
                lineSetDigest: (0, open_item_js_1.openItemLineSetDigest)((await linesOf(client))
                    .filter((l) => l.invoice === invoice)
                    .map(({ recordId, revision }) => ({ recordId, revision }))),
            },
        }));
    };
    const voidInvoice = async (invoice) => (0, billing_drafts_world_js_1.outcome)(world.invoke('custom_invoice_action_void', {
        recordId: invoice,
        expectedRevision: await revisionOf(INVOICE, invoice),
        arguments: {},
    }));
    return {
        pool,
        world,
        revisionOf: (recordId) => revisionOf(ORDER, recordId),
        service: opened.service,
        ship,
        rollback,
        order,
        edit,
        generate,
        preview,
        chargeSoFar,
        daysCharged,
        publish,
        issue,
        voidInvoice,
        linesOf,
        close: async () => {
            await opened.close();
            await app.close();
        },
    };
}
