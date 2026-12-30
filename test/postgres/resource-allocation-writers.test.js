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
// postgres-suite: postgres-545 (estimate 248 s)
/**
 * RESOURCE-ALLOCATION-1 (review ruling): a released booking role is enforced
 * by EACH real writer of a lifecycle state column, driven end to end through
 * the runtime (north_star_module_runtime grant, the writer's own transaction
 * and row lock), not by a synthetic call of the check.
 *
 * One release, built only from Customize members over the first-party base:
 * - a repair order whose lines take parts from stock (`declareLineStock`):
 *   its parts slip is confirmed by the document stock writer
 *   (document-stock.ts, Ready -> Taken) and an earlier day's waiting slip is
 *   discarded by the next Take (line-stock-draft.ts, Ready -> Discarded);
 * - a receipt with an open-item role and a posting rule (`declareOpenItem`,
 *   `declareOpenItemPosting`): Issue posts it (open-item-capability-executor
 *   .ts, Draft -> Open);
 * - a Bay, bookable (`declareBookableResource`), booked by the slip and by
 *   the receipt (`declareBookingSlot`), each role limited to the state before
 *   the writer's move with `release` (`limitBookingStates`).
 * Each writer is refused while the Bay is live and nothing moves; once the
 * booking is cancelled it goes through. Archive is refused while live.
 *
 * Purchasing (purchasing-order-lifecycle.ts), fulfilment
 * (fulfillment-lifecycle.ts) and settlement (settlement-capability-executor
 * .ts) move only the platform sales order and purchase order. Neither is a
 * record type an owner can give a booking role, so no booking can ever be
 * live on a record those writers move: the last test pins that refusal at
 * the Customize door. The generic move (module-runtime-interpreter.ts) is
 * driven end to end in resource-allocation.test.ts. Controls:
 * test/evidence/RESOURCE-ALLOCATION-1.expected-red.json.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = require("node:test");
const pg_1 = __importStar(require("pg"));
const index_js_1 = require("../../packages/customization/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const seed_js_1 = require("../../packages/domain/src/app/seed.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const id = (local) => `${agent_world_js_1.NS}:${local}`;
const entity = (local) => id(`entity.custom_${local}`);
const field = (local) => id(`field.custom_${local}`);
const relation = (local) => id(`relation.custom_${local}`);
const SLIP = 'repair_order_lines_stock_slip';
const RECEIPT = 'receipt';
/** Each owner's role, held only in the state before its writer's move. */
const OWNERS = [
    [SLIP, 'Ready'],
    [RECEIPT, 'Draft'],
];
const money = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const day = '2031-05-06';
const prep = (patch) => (0, index_js_1.preparePatchForRecording)(index_js_1.CustomizationPatchSchema.parse(patch));
function applied(base, chain) {
    const result = (0, index_js_1.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status === 'applied' ? null : result).slice(0, 800));
    return result.authored;
}
/** The application: three owner-built record types and one bookable Bay. */
function writersChain(base) {
    const chain = [
        // PARTS-FROM-STOCK: the repair order and "Lines take stock" (its slip).
        prep((0, line_stock_fixture_js_1.hostChange)()),
        prep((0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' })),
        // OPEN-ITEM-1: a receipt with an open-item role and a posting rule.
        prep({
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addRecordType',
                    label: 'Account',
                    companyOwnership: 'tenantShared',
                    fields: [{ label: 'Name', type: 'text', required: true }],
                },
                {
                    kind: 'addRecordType',
                    label: 'Receipt',
                    companyOwnership: 'entityOwned',
                    fields: [
                        { label: 'Name', type: 'text', required: true },
                        { label: 'Currency', type: 'currency', required: true },
                        { label: 'Number', type: 'text' },
                        { label: 'Document date', type: 'date' },
                        { label: 'Amount', ...money },
                        ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({
                            label,
                            ...money,
                        })),
                    ],
                },
                {
                    kind: 'declareLifecycle',
                    entity: entity(RECEIPT),
                    initial: 'Draft',
                    states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map((label) => ({ label })),
                    transitions: [
                        { label: 'Issue', from: 'Draft', to: 'Open' },
                        { label: 'Void', from: 'Open', to: 'Void' },
                    ],
                },
                {
                    kind: 'addLink',
                    entity: entity(RECEIPT),
                    label: 'Account',
                    target: entity('account'),
                    required: true,
                },
                {
                    ...(0, open_item_fixture_js_1.declareItem)(RECEIPT, 'credit', {
                        amountField: field('receipt_amount'),
                    }),
                    documentDateField: field('receipt_document_date'),
                },
                {
                    kind: 'declareOpenItemPosting',
                    entity: entity(RECEIPT),
                    defaultRoleId: 'northstar.ledger:role.undeposited_funds',
                    allowedRoleIds: ['northstar.ledger:role.undeposited_funds'],
                },
            ],
        }),
        prep({
            kind: 'addRecordType',
            label: 'Bay',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text' }],
        }),
    ];
    const resource = (0, index_js_1.draftBookableResource)((0, index_js_1.bookableResourceTargets)(applied(base, chain)), {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: entity('bay') },
    });
    const withResource = applied(base, [...chain, resource]);
    chain.push(resource, ...OWNERS.map(([owner]) => (0, index_js_1.draftBookingSlot)((0, index_js_1.bookableResourceTargets)(withResource), (0, index_js_1.bookingOwnerTargets)(withResource), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: entity(owner),
            resourceEntityId: entity('bay'),
            role: 'bay',
            roleLabel: 'Bay',
        },
    }, [resource])));
    for (const [owner, state] of OWNERS)
        chain.push(...(0, index_js_1.draftBookingStates)((0, index_js_1.bookingStatesTargets)(applied(base, chain)), {
            kind: 'limitBookingStates',
            bookingStates: {
                action: 'limit',
                slotId: id(`slot.custom_${owner}_bay`),
                states: [state],
                release: true,
            },
        }));
    return chain;
}
let fixture;
function writersRelease() {
    if (!fixture) {
        const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
        const authored = applied(base, writersChain(base));
        authored.package = base.package;
        fixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
    }
    return fixture;
}
let worlds;
let release;
let running;
(0, node_test_1.before)(async () => {
    await new Promise((ready, failed) => {
        running = (0, agent_world_js_1.withAgentWorlds)('allocation-writers', async (w) => {
            worlds = w;
            ready();
            await new Promise((done) => (release = done));
        }).catch(failed);
    });
});
(0, node_test_1.after)(async () => {
    release?.();
    await running;
});
const fresh = (name) => worlds.fresh(name, writersRelease());
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const ok = (result) => {
    strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return result;
};
/** The refusal, as text: a thrown error with its own fields, or the envelope. */
const attempt = (pending) => pending.then((value) => JSON.stringify(value), (error) => JSON.stringify(error, Object.getOwnPropertyNames(error)));
const RELEASE_REQUIRED = /bookingReleaseRequired|Cancel or return the booking/u;
/**
 * HIRE-RIGHT-1 (claim 6): `require_record_archivable` (0088) still refuses, and
 * the refusal says why and the way out. That way out is on the record's page.
 * `frozen`: the type's own rule refuses it in this state too, booked or not, so
 * the page has no such button (SMALL-CURES-1).
 */
async function archiveRefusedForItsBooking(w, owner, recordId, archive, frozen = false) {
    const refused = await archive.then((value) => ({ code: null, message: JSON.stringify(value) }), (error) => error);
    strict_1.default.deepEqual([refused.code, refused.message], [
        'MODULE_ARCHIVE_BOOKED',
        'This record still has a booking. Cancel the booking first, then archive the record. Nothing was changed.',
    ], `a ${owner} was archived while its Bay was live`);
    // On a page with stages the booking's buttons are in its actions menu.
    const type = `custom_${owner}`;
    const { queryGateway, operationGateway, operationMediation } = w.runtime;
    const gateways = { queryGateway, operationGateway, operationMediation };
    const url = `/?surface=${encodeURIComponent(id(`surface.${type}_detail`))}&record=${recordId}&${encodeURIComponent(id(`parameter.${type}_get_legal_entity_scope`))}=${agent_world_js_1.COMPANY}`;
    const page = await w.runtime.entry.run(MANAGER, (view) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, url, gateways));
    const cancel = /<(?:button|a)[^>]*>Cancel Bay<\/(?:button|a)>/u;
    strict_1.default.match(page.html, cancel, 'the page offers no way to cancel the booking');
    // SMALL-FIXES-269: Archive pressed and confirmed on that page is answered on
    // it, in words, beside the button that cancels the booking.
    const operation = id(`operation.${type}_archive`);
    if (frozen) {
        strict_1.default.ok(!page.html.includes(operation), `the page of the ${owner} offers an Archive that is always refused`);
        return;
    }
    const press = async (html, holding) => {
        const form = html
            .split('<form')
            .find((one) => one.split('</form>')[0].includes(holding));
        strict_1.default.ok(form, `the page of the ${owner} offers no Archive`);
        const fields = Object.fromEntries([
            ...form
                .split('</form>')[0]
                .matchAll(/<input[^>]*name="([^"]+)"[^>]*value="([^"]*)"/gu),
        ].map(([, name, value]) => [name, value]));
        return w.runtime.entry.run(MANAGER, (view) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, url, fields, gateways));
    };
    const review = await press(page.html, `value="${operation}"`);
    const answer = await press(review.html, 'confirmationGrant');
    strict_1.default.equal(answer.statusCode, 422, answer.html.slice(0, 2000));
    strict_1.default.ok(answer.html.includes(refused.message), 'the page does not say why the record stays');
    strict_1.default.match(answer.html, cancel, 'the refusal of an archive stands on a page without the way out');
}
/** A Bay held and confirmed on the record, 09:00 plus `hour`. */
async function bookBay(w, owner, recordId, hour) {
    const bay = await w.create('custom_bay', { name: `Bay ${hour}` });
    const at = (h) => `${day}T${String(h).padStart(2, '0')}:00`;
    const held = ok(await w.invoke(`custom_${owner}_bay_hold`, {
        recordId,
        expectedRevision: (await w.read(`custom_${owner}`, recordId)).revision,
        arguments: {
            resourceId: bay.recordId,
            quantity: '1',
            interval: { kind: 'time', start: at(9 + hour), end: at(10 + hour) },
        },
    })).capabilityResult;
    strict_1.default.equal(held.state, 'hold');
    const command = async (verb, revision) => ok(await w.invoke(`custom_${owner}_bay_${verb}`, {
        recordId,
        expectedRevision: (await w.read(`custom_${owner}`, recordId)).revision,
        arguments: {
            bookingId: held.bookingId,
            bookingRevision: revision,
            ...(verb === 'cancel' ? { reason: null } : {}),
        },
    }));
    await command('confirm', held.revision);
    return { cancel: () => command('cancel', held.revision + 1) };
}
const live = (admin, recordId) => admin
    .query(`SELECT count(*)::int AS n FROM platform.booking_commitments c
         JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE o.record_id=$1 AND c.state IN ('hold','confirmed','inUse')`, [recordId])
    .then((r) => r.rows[0].n);
const stateOf = async (w, owner, recordId) => (await w.read(`custom_${owner}`, recordId)).values[id(`derived_state_field.machine.custom_${owner}`)];
const stateId = (owner, label) => id(`state.custom_${owner}_${label}`);
/** The physical table and columns of a record type, from the active plan. */
async function storagePlan(admin) {
    const { rows } = await admin.query(`SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
       FROM platform.active_release_pointers p
       JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
       JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
       JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
        AND blob.artifact_kind = 'projectionChunk'
      WHERE projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`);
    const plan = rows[0].plan;
    const of = (entityId) => plan.entities.find((e) => e.entityId === entityId);
    return {
        table: (entityId) => `north_star_module.${(0, pg_1.escapeIdentifier)(of(entityId).physicalTableName)}`,
        column: (entityId, fieldId) => (0, pg_1.escapeIdentifier)(of(entityId).columns.find((c) => c.canonicalFieldId === fieldId)
            .physicalName),
        relation: (relationId) => (0, pg_1.escapeIdentifier)(plan.relations.find((r) => r.relationId === relationId).relationColumn
            .physicalName),
    };
}
(0, node_test_1.test)('document stock and line stock: a parts slip holding a Bay is neither confirmed nor discarded; once the Bay is given back both go through', async () => {
    const w = await fresh('allocation-writers-stock');
    const admin = new pg_1.default.Pool({ connectionString: w.databaseUrl });
    try {
        const ns = `${agent_world_js_1.NS}:`;
        // The item and location from the demo seed, and opening stock there.
        const seed = (0, seed_js_1.composedApplicationSeed)('distributor');
        const seeded = (kind) => seed.find((r) => r.operationId === `${ns}operation.${kind}_create`)
            .recordId;
        const item = seeded('item');
        const van = seeded('location');
        const baseUnit = String((await w.read('item', item)).values[`${ns}field.item_base_unit`]);
        const review = (record, operationId) => w.runtime.entry.run(MANAGER, (view) => w.runtime.operationGateway.prepareIssueConfirmation(view, operationId, record, agent_world_js_1.COMPANY));
        const post = (reviewed, operationId) => w.runtime.entry.run(MANAGER, (view) => w.runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: reviewed.review.input,
            confirmationGrant: reviewed.grant,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
        }, w.runtime.operationMediation.issueInvocation(view, 'UI')));
        {
            const opening = (0, node_crypto_1.randomUUID)();
            const effective = new Date().toISOString();
            await w.create('inventory_transaction', {
                actor_id: 'fixture',
                effective_at: effective,
                recorded_at: effective,
                reason_code: 'SETUP',
                reason_narrative: 'Opening balance',
                source_id: opening,
                source_type: 'inventoryTransaction',
                state: `${ns}option.inventory_transaction_state_draft`,
                type: `${ns}option.inventory_transaction_type_adjustment`,
            }, {}, opening);
            await w.create('inventory_transaction_line', {
                item_id: item,
                to_location_id: van,
                line_number: '1',
                quantity: '10',
                unit_id: baseUnit,
            }, { transaction: opening });
            const op = `${ns}operation.inventory_transaction_post`;
            const needsReview = await w.runtime.entry.run(MANAGER, async (view) => (0, semantic_operation_gateway_js_1.requiresIssueReview)(view, op));
            ok(needsReview
                ? await post(await review(opening, op), op)
                : await w.invoke('inventory_transaction_post', {
                    recordId: opening,
                    expectedRevision: 1,
                }));
        }
        const order = async (name) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            ok(await w.invoke('custom_repair_order_create', {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: { [field('repair_order_name')]: name },
                relations: { [relation('repair_order_take_from')]: van },
            }));
            ok(await w.invoke('custom_repair_order_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [field('repair_order_lines_line_number')]: '1',
                    [field('repair_order_lines_description')]: 'Hose',
                    [field('repair_order_lines_qty')]: '1',
                },
                relations: {
                    [relation('repair_order_lines_parent')]: recordId,
                    [relation('repair_order_lines_item')]: item,
                },
            }));
            return recordId;
        };
        const take = (recordId) => w.invoke('custom_repair_order_lines_stock_draft_take', { recordId });
        const s = await storagePlan(admin);
        const SLIP_ENTITY = entity(SLIP);
        const slips = async (recordId) => (await admin.query(`SELECT record_id::text AS id,
                  ${s.column(SLIP_ENTITY, field(`${SLIP}_name`))} AS name,
                  ${s.column(SLIP_ENTITY, id(`derived_state_field.machine.custom_${SLIP}`))} AS state
             FROM ${s.table(SLIP_ENTITY)}
            WHERE ${s.relation(relation(`${SLIP}_repair_order`))} = $1
            ORDER BY 2`, [recordId])).rows;
        const movements = (slipId) => admin
            .query('SELECT count(*)::int AS n FROM platform.inventory_movement_facts WHERE source_record_id=$1', [slipId])
            .then((r) => r.rows[0].n);
        const READY = stateId(SLIP, 'ready');
        const ISSUE = id(`operation.custom_${SLIP}_take`);
        // Document stock (document-stock.ts): confirming the slip, Ready -> Taken.
        const first = await order('RP-1');
        ok(await take(first));
        const [slip] = await slips(first);
        strict_1.default.equal(slip?.state, READY);
        const bay = await bookBay(w, SLIP, slip.id, 0);
        const refused = await attempt((async () => post(await review(slip.id, ISSUE), ISSUE))());
        strict_1.default.match(refused, RELEASE_REQUIRED, 'document stock confirmed a parts slip out of Ready while its Bay was live');
        strict_1.default.equal(await stateOf(w, SLIP, slip.id), READY);
        strict_1.default.equal(await live(admin, slip.id), 1);
        strict_1.default.equal(await movements(slip.id), 0, 'stock moved on a refusal');
        // Archive, through the runtime: refused while the Bay is live.
        await archiveRefusedForItsBooking(w, SLIP, slip.id, w.invoke(`custom_${SLIP}_archive`, {
            recordId: slip.id,
            expectedRevision: (await w.read(`custom_${SLIP}`, slip.id)).revision,
        }), true);
        strict_1.default.equal(await stateOf(w, SLIP, slip.id), READY);
        strict_1.default.equal(await live(admin, slip.id), 1);
        await bay.cancel();
        // Without a booking its own rule still refuses it: a Ready slip is frozen.
        const stillRefused = await attempt((async () => w.invoke(`custom_${SLIP}_archive`, {
            recordId: slip.id,
            expectedRevision: (await w.read(`custom_${SLIP}`, slip.id)).revision,
        }))());
        strict_1.default.match(stillRefused, /PRECONDITION/u);
        strict_1.default.equal(await stateOf(w, SLIP, slip.id), READY);
        ok(await post(await review(slip.id, ISSUE), ISSUE));
        strict_1.default.equal(await stateOf(w, SLIP, slip.id), stateId(SLIP, 'taken'));
        strict_1.default.equal(await movements(slip.id), 1);
        // Line stock (line-stock-draft.ts): the next Take discards an earlier
        // day's waiting slip, Ready -> Discarded.
        const second = await order('RP-2');
        ok(await take(second));
        const [waiting] = await slips(second);
        const kept = await bookBay(w, SLIP, waiting.id, 2);
        // Prepared on an earlier day (no clock is moved; line-stock.test.ts C17).
        const at = s.column(SLIP_ENTITY, field(`${SLIP}_taken_at`));
        await admin.query(`UPDATE ${s.table(SLIP_ENTITY)} SET ${at} = ${at} - interval '1 day' WHERE record_id = $1`, [waiting.id]);
        strict_1.default.match(await attempt(take(second)), RELEASE_REQUIRED, "line stock discarded an earlier day's parts slip while its Bay was live");
        strict_1.default.deepEqual((await slips(second)).map((x) => [x.name, x.state]), [['RP-2/1', READY]], 'nothing moved and no slip was prepared');
        strict_1.default.equal(await live(admin, waiting.id), 1);
        await kept.cancel();
        ok(await take(second));
        strict_1.default.deepEqual((await slips(second)).map((x) => [x.name, x.state]), [
            ['RP-2/1', stateId(SLIP, 'discarded')],
            ['RP-2/2', READY],
        ]);
    }
    finally {
        await admin.end();
        await w.close();
    }
});
(0, node_test_1.test)('posting: a receipt holding a Bay is not issued (no journal); once the Bay is given back it posts', async () => {
    const w = await fresh('allocation-writers-posting');
    const admin = new pg_1.default.Pool({ connectionString: w.databaseUrl });
    try {
        const { rows } = await admin.query('SELECT tenant_id::text AS t, environment_id::text AS e FROM platform.active_release_pointers LIMIT 1');
        const scope = [rows[0].t, rows[0].e];
        // The company's books, as the open-item posting tests open them.
        if (!(await admin.query('SELECT 1 FROM platform.ledger_companies WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3', [...scope, agent_world_js_1.COMPANY])).rowCount) {
            await admin.query('INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)', [...scope, agent_world_js_1.COMPANY, '2000-01-01']);
            await admin.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', [...scope, agent_world_js_1.COMPANY]);
        }
        for (const [code, kind] of [
            ['1100', 'receivable'],
            ['1050', 'undeposited_funds'],
        ])
            if (!(await admin.query('SELECT 1 FROM platform.ledger_accounts WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3 AND kind_role_id=$4 AND active', [...scope, agent_world_js_1.COMPANY, `northstar.ledger:role.${kind}`])).rowCount)
                await admin.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...scope, agent_world_js_1.COMPANY, `9${code}`, `northstar.ledger:role.${kind}`]);
        const account = (0, node_crypto_1.randomUUID)();
        ok(await w.invoke('custom_account_create', {
            recordId: account,
            values: { [field('account_name')]: 'Account' },
            relations: {},
        }));
        const draft = async () => {
            const recordId = (0, node_crypto_1.randomUUID)();
            ok(await w.invoke('custom_receipt_create', {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [field('receipt_name')]: 'Receipt',
                    [field('receipt_currency')]: 'CAD',
                    [field('receipt_document_date')]: '2020-05-03',
                    [field('receipt_amount')]: '5',
                },
                relations: { [relation('receipt_account')]: account },
            }));
            return recordId;
        };
        const issue = async (recordId) => w.invoke('custom_receipt_action_issue', {
            recordId,
            expectedRevision: (await w.read('custom_receipt', recordId)).revision,
            arguments: {
                total: '5',
                postingDigest: (await (0, billing_drafts_world_js_1.previewPosting)(admin, w, 'custom_receipt_action_issue', recordId)).postingDigest,
            },
        });
        const journal = (recordId) => admin
            .query('SELECT count(*)::int AS n FROM platform.ledger_entries WHERE record_id=$1', [recordId])
            .then((r) => r.rows[0].n);
        const DRAFT = stateId(RECEIPT, 'draft');
        const receipt = await draft();
        const bay = await bookBay(w, RECEIPT, receipt, 0);
        strict_1.default.match(await attempt(issue(receipt)), RELEASE_REQUIRED, 'posting issued a receipt out of Draft while its Bay was live');
        strict_1.default.equal(await stateOf(w, RECEIPT, receipt), DRAFT);
        strict_1.default.equal(await live(admin, receipt), 1);
        strict_1.default.equal(await journal(receipt), 0, 'a refused issue was journalled');
        await bay.cancel();
        ok(await issue(receipt));
        strict_1.default.equal(await stateOf(w, RECEIPT, receipt), stateId(RECEIPT, 'open'));
        strict_1.default.ok((await journal(receipt)) > 0, 'the issue was not journalled');
        // Archive end to end: refused while the Bay is live, archived after.
        const other = await draft();
        const held = await bookBay(w, RECEIPT, other, 2);
        const archive = async () => w.invoke('custom_receipt_archive', {
            recordId: other,
            expectedRevision: (await w.read('custom_receipt', other)).revision,
        });
        await archiveRefusedForItsBooking(w, RECEIPT, other, archive());
        strict_1.default.equal(await live(admin, other), 1);
        await held.cancel();
        ok(await archive());
    }
    finally {
        await admin.end();
        await w.close();
    }
});
(0, node_test_1.test)('purchasing, fulfilment and settlement move only the platform orders, which no owner can give a booking role', () => {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const authored = applied(base, writersChain(base));
    const owners = (0, index_js_1.bookingOwnerTargets)(authored).map((o) => o.entityId);
    for (const order of ['sales_order', 'purchase_order']) {
        const entityId = id(`entity.${order}`);
        strict_1.default.ok(!owners.includes(entityId), `${order} is offered as a booking owner; drive its writer here`);
        strict_1.default.throws(() => (0, index_js_1.draftBookingSlot)((0, index_js_1.bookableResourceTargets)(authored), (0, index_js_1.bookingOwnerTargets)(authored), {
            kind: 'declareBookingSlot',
            bookingSlot: {
                action: 'declare',
                ownerEntityId: entityId,
                resourceEntityId: entity('bay'),
                role: 'bay',
                roleLabel: 'Bay',
            },
        }), `a booking role was drafted on ${order}`);
    }
    // And the owners this file drives are offered.
    for (const [owner] of OWNERS)
        strict_1.default.ok(owners.includes(entity(owner)));
});
