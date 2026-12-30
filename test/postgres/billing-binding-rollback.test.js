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
// postgres-suite: postgres-13 (estimate 851 s)
/**
 * BILLING-MANY-1 fix round 2 (B1), on PostgreSQL, through the Customize
 * service a person uses: one release adds a rate plan, the next binds it, a
 * service order's agreed week is billed at 210.00, and the owner presses
 * "Roll back the latest change". The plan stays declared but bills nothing.
 * Another time plan, bound instead, must never bill the same week again:
 * coverage is kept per plan, so only this refusal stops it.
 *
 * BATCH-251L (review B1), the second test: the plan ID itself is used again,
 * WITH the invoice, for a fee that is not due yet. Its old days must not be
 * hidden by a review that finds nothing due.
 *
 * Service orders and invoices are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app:';
const field = (local) => `${NS}field.custom_${local}`;
const INVOICE = `${NS}entity.custom_invoice`;
const LINES = `${NS}entity.custom_invoice_lines`;
const ORDER = `${NS}entity.custom_service_order`;
const example = JSON.parse((0, node_fs_1.readFileSync)('apps/api/scripts/examples/service-billing.json', 'utf8'));
const bindFirst = example.patches.at(-1);
const addFirst = example.patches.at(-2);
/** The first binding's terms without its invoice: quotes only. */
const bindOnly = Object.fromEntries(Object.entries(bindFirst).filter(([key]) => key !== 'drafts'));
const FIRST = 'service-day';
const SECOND = 'service-day-2';
const THIRD = 'service-day-3';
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
const WEEK = 'service-week';
const OTHER_WEEK = 'service-week-2';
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
    { ...bindFirst, plan: { id, version } },
];
const FLAT_WEEK = 'service-week-flat';
/** One flat price per week, charged when the week is over. */
const flatWeek = (id) => [
    {
        ...addFirst,
        ratePlan: {
            ...addFirst.ratePlan,
            id,
            schedule: { kind: 'fixedDays', days: 7 },
            slots: [{ kind: 'money', id: 'flat', currency: 'CAD', scale: 2 }],
            components: [
                {
                    id: 'weekly-price',
                    kind: 'fixed',
                    base: 'enrollment',
                    stage: 'afterCapBeforeTax',
                    taxClassification: 'standard',
                    amount: 'flat',
                    timing: { when: 'arrears' },
                    occurrence: {
                        kind: 'recurring',
                        cadence: { kind: 'fixedDays', days: 7 },
                    },
                },
            ],
        },
    },
    { ...bindFirst, plan: { id, version: '1' } },
];
/** The owner's other terms: a second time plan, bound like the first. */
const second = [
    { ...addFirst, ratePlan: { ...addFirst.ratePlan, id: SECOND } },
    { ...bindFirst, plan: { id: SECOND, version: '1' } },
    ...cleaning('service-cleaning', '1'),
];
/** A third time plan, drafting onto the invoice as the first two did. */
const third = [
    { ...addFirst, ratePlan: { ...addFirst.ratePlan, id: THIRD } },
    { ...bindFirst, plan: { id: THIRD, version: '1' } },
];
const changeSet = (patches) => ({
    kind: 'changeSet',
    patches,
});
/** The application, the Customize service and what the cases below press. */
async function openRollbackWorld({ connection, pool }) {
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
        await ship(changeSet(example.patches.slice(0, -1)));
        await ship(changeSet([bindFirst, ...cleaning('service-cleaning', '1')]));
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
        const amount = (0, pg_1.escapeIdentifier)(entity(LINES).columns.find((c) => c.canonicalFieldId === field('invoice_lines_amount')).physicalName);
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
                values: { [field('client_name')]: name },
            })).recordId;
            const { recordId } = succeeded(await world.invoke('custom_service_order_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [field('service_order_name')]: 'Call-out',
                    [field('service_order_currency')]: 'CAD',
                    [field('service_order_starts_at')]: (0, billing_drafts_world_js_1.civil)(-10, true),
                    [field('service_order_ends_at')]: (0, billing_drafts_world_js_1.civil)(-3, true),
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
        const publish = async (patches, planId, binding = '', values = { daily: '30' }) => {
            const applied = customization.applyCustomizationPatches(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), [
                customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse(changeSet(patches))),
            ]);
            strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
            const plan = billing_js_1.BillingPlanSchema.parse(applied.authored.billingPlans.find((p) => p.id === planId));
            const publisher = await order('Price holder', {
                [field(`service_order${binding}_billing_proposal`)]: JSON.stringify({
                    schemaVersion: 'northstar.billing-rate-table/v1',
                    version: 'a',
                    currency: 'CAD',
                    selector: { kind: 'base' },
                    planDigest: (0, terms_js_1.compileRatePlan)(plan).digest,
                    effectiveFrom: '2020-01-01T00:00:00.000Z',
                    values,
                }),
            });
            succeeded(await world.invoke(`custom_service_order${binding}_billing_publish`, {
                recordId: publisher.recordId,
                expectedRevision: await revisionOf(ORDER, publisher.recordId),
            }));
        };
        /** Issue the client's one invoice at 210.00, dated yesterday. */
        const issue = async (client) => {
            const lines = await linesOf(client);
            const invoice = lines[0].invoice;
            succeeded(await world.invoke('custom_invoice_update', {
                recordId: invoice,
                expectedRevision: await revisionOf(INVOICE, invoice),
                patch: {
                    [field('invoice_document_date')]: new Date(Date.now() - 86_400_000)
                        .toISOString()
                        .slice(0, 10),
                },
            }));
            strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(world.invoke('custom_invoice_action_issue', {
                recordId: invoice,
                expectedRevision: await revisionOf(INVOICE, invoice),
                arguments: {
                    total: '210.00',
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
            issue,
            voidAndBillAgain,
        };
    }
    catch (error) {
        await close();
        throw error;
    }
}
(0, node_test_1.default)('BILLING-MANY-1 B1: a binding rolled back, another time plan bound: the days already billed are never drafted again', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('billing-binding-rollback', async (postgres) => {
        const { opened, close, ship, order, linesOf, generate, publish, issue, voidAndBillAgain, } = await openRollbackWorld(postgres);
        try {
            await publish(example.patches, FIRST);
            // Billed and issued under the first plan, and one only drafted.
            const issued = await order('Harbour Clinic');
            strict_1.default.equal(await generate(issued.recordId), 'succeeded');
            const billed = await linesOf(issued.client);
            strict_1.default.deepEqual(billed.map((l) => l.amount), ['210.00']);
            const invoice = await issue(issued.client);
            const drafted = await order('Quay Clinic');
            strict_1.default.equal(await generate(drafted.recordId), 'succeeded');
            // Never billed before the rollback.
            const fresh = await order('Mole Clinic');
            await t.test('the product rolls the binding back: the first plan stays listed and bills nothing', async () => {
                const status = await opened.service.status();
                strict_1.default.equal(status.rollbackAvailable, true);
                strict_1.default.equal((await opened.service.rollback()).status, 'rolledBack');
                const listed = (await opened.service.targets()).ratePlanBindings;
                strict_1.default.deepEqual(listed.plans.map((p) => p.id), [FIRST], 'the plan must still be declared, unbound');
            });
            // The owner binds other terms instead; no other bound plan drafts.
            await ship(changeSet(second));
            await publish([...example.patches.slice(0, -1), ...second], SECOND);
            await t.test('an issued week under the plan rolled back: Generate refuses in words, names that plan and drafts nothing', async () => {
                const pressed = await generate(issued.recordId);
                strict_1.default.deepEqual((await linesOf(issued.client)).map((l) => l.amount), ['210.00'], 'the same seven days must never be drafted again under another plan (a second invoice of 210.00)');
                strict_1.default.match(pressed, /billing\.coverageUnknown: Nothing was drafted\. This record was already billed under rate plan “service-day”/u);
            });
            await t.test('a week only drafted under the plan rolled back refuses too', async () => {
                const pressed = await generate(drafted.recordId);
                strict_1.default.deepEqual((await linesOf(drafted.client)).map((l) => l.amount), ['210.00'], 'a week already on a draft must never be drafted again under another plan');
                strict_1.default.match(pressed, /rate plan “service-day”/u);
            });
            await t.test('a record the old plan never billed bills under the new one', async () => {
                strict_1.default.equal(await generate(fresh.recordId), 'succeeded');
                strict_1.default.deepEqual((await linesOf(fresh.client)).map((l) => l.amount), ['210.00']);
            });
            await t.test('the way out the refusal names, for the issued week and the drafted one: voided, each bills once under the new plan', async () => {
                strict_1.default.deepEqual(await voidAndBillAgain(issued, invoice), [
                    '210.00',
                ]);
                strict_1.default.deepEqual(await voidAndBillAgain(drafted, await issue(drafted.client)), ['210.00']);
            });
            // BATCH-251 (review r3, N4): the ID of a plan that billed days and
            // was rolled back is used again for work without time, bound for
            // quotes only. It is bound, yet no Generate compares its old days.
            const reused = await order('Pier Clinic');
            strict_1.default.equal(await generate(reused.recordId), 'succeeded');
            await issue(reused.client);
            strict_1.default.equal((await opened.service.rollback()).status, 'rolledBack');
            await ship(changeSet([...third, ...cleaning(SECOND, '2')]));
            await publish([...example.patches.slice(0, -1), ...third], THIRD);
            await t.test('a plan ID billed for time, rolled back and bound again without time and without an invoice: another time plan never drafts those days again', async () => {
                const pressed = await generate(reused.recordId);
                strict_1.default.deepEqual((await linesOf(reused.client)).map((l) => l.amount), ['210.00'], 'days billed under a plan ID now bound without time must never be drafted again under another plan');
                strict_1.default.match(pressed, /billing\.coverageUnknown: Nothing was drafted\. This record was already billed under rate plan “service-day-2”/u);
                // The third plan does bill: a record nobody billed.
                const unbilled = await order('Lock Clinic');
                strict_1.default.equal(await generate(unbilled.recordId), 'succeeded');
                strict_1.default.deepEqual((await linesOf(unbilled.client)).map((l) => l.amount), ['210.00']);
            });
        }
        finally {
            await close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('BATCH-251L B1: a plan ID billed for time is used again for another charge: the days already billed are never drafted again', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('billing-plan-id-reused', async (postgres) => {
        const { opened, close, ship, order, linesOf, generate, publish, issue, voidAndBillAgain, } = await openRollbackWorld(postgres);
        try {
            // BATCH-251L (review B1): the re-used plan ID DOES draft, for a
            // one-off fee that is not due while the order runs. Its review ends
            // at "not due" before it compares the old days with anything.
            const running = { [field('service_order_ends_at')]: null };
            strict_1.default.equal((await opened.service.rollback()).status, 'rolledBack');
            const week = [
                ...weekly(WEEK, '1'),
                ...cleaning('service-cleaning', '1'),
            ];
            await ship(changeSet(week));
            await publish([...example.patches.slice(0, -1), ...week], WEEK);
            const open = await order('Tide Clinic', running);
            const kept = await order('Reef Clinic', running);
            const beside = await order('Spit Clinic', running);
            for (const { client, recordId } of [open, kept, beside]) {
                strict_1.default.equal(await generate(recordId), 'succeeded');
                strict_1.default.deepEqual((await linesOf(client)).map((l) => l.amount), ['210.00'], 'one finished week of a running order');
            }
            const openInvoice = await issue(open.client);
            await issue(kept.client);
            await issue(beside.client);
            strict_1.default.equal((await opened.service.rollback()).status, 'rolledBack');
            const fee = [
                ...weekly(OTHER_WEEK, '1'),
                ...cleaning(WEEK, '2', bindFirst),
            ];
            await ship(changeSet(fee));
            const withFee = [...example.patches.slice(0, -1), ...fee];
            await publish(withFee, OTHER_WEEK);
            await publish(withFee, WEEK, '_cleaning', { cleaning: '25' });
            await t.test('a plan ID billed for time, rolled back and bound again WITH the invoice for a fee not due yet: another time plan never drafts those days again', async () => {
                const pressed = await generate(open.recordId);
                strict_1.default.deepEqual((await linesOf(open.client)).map((l) => l.amount), ['210.00'], 'days billed under a component the plan no longer has must never be drafted again under another plan');
                strict_1.default.match(pressed, /billing\.coverageUnknown: Nothing was drafted\. This record was already billed under rate plan “service-week”.*“service-week-2”/u);
                // The way out the refusal names, and a record nobody billed.
                strict_1.default.deepEqual(await voidAndBillAgain(open, openInvoice), [
                    '210.00',
                ]);
                const unbilled = await order('Weir Clinic', running);
                strict_1.default.equal(await generate(unbilled.recordId), 'succeeded');
                strict_1.default.deepEqual((await linesOf(unbilled.client)).map((l) => l.amount), ['210.00']);
            });
            // The case only the missing component shows: beside the re-used ID a
            // FLAT weekly price, which shares no work with time by component.
            strict_1.default.equal((await opened.service.rollback()).status, 'rolledBack');
            const flat = [
                ...flatWeek(FLAT_WEEK),
                ...cleaning(WEEK, '2', bindFirst),
            ];
            await ship(changeSet(flat));
            const withFlat = [...example.patches.slice(0, -1), ...flat];
            await publish(withFlat, FLAT_WEEK, '', { flat: '180' });
            // The fee's own price was published above, for these same terms.
            await t.test('the same plan ID beside a flat weekly price: the days its earlier version billed are never drafted again at that price', async () => {
                const pressed = await generate(beside.recordId);
                strict_1.default.deepEqual((await linesOf(beside.client)).map((l) => l.amount), ['210.00'], 'days billed under a component the plan no longer has must never be drafted again at a flat price');
                strict_1.default.match(pressed, /billing\.coverageUnknown: Nothing was drafted\. This record was already billed under an earlier version of rate plan “service-week”.*put the earlier billing rules back/u);
            });
            strict_1.default.equal((await opened.service.rollback()).status, 'rolledBack');
            const newer = [
                ...weekly(WEEK, '3', { kind: 'onServiceEnd' }),
                ...cleaning('service-cleaning', '1'),
            ];
            await ship(changeSet(newer));
            await publish([...example.patches.slice(0, -1), ...newer], WEEK);
            await t.test('an ordinary newer version of a plan that keeps its components accounts for the days its earlier version billed', async () => {
                strict_1.default.equal(await generate(kept.recordId), 'succeeded');
                strict_1.default.deepEqual((await linesOf(kept.client)).map((l) => l.amount), ['210.00'], 'the newer version bills no day twice and refuses nothing');
                const unbilled = await order('Ford Clinic');
                strict_1.default.equal(await generate(unbilled.recordId), 'succeeded');
                strict_1.default.deepEqual((await linesOf(unbilled.client)).map((l) => l.amount), ['210.00']);
            });
        }
        finally {
            await close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
