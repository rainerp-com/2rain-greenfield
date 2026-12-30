"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-564 (estimate 237 s)
/**
 * BUILDER-RESERVE-LIVE-1: the reservation read of an owner-built order line,
 * end to end on PostgreSQL. A signed-in staff owner publishes a dispatch
 * order with demand and take through the builder; a second person approves
 * it and it is activated. The owner creates a stocked item, an order and a
 * line, and opens the order. The read then runs on that owner's own issued
 * request view, the serving release's stored storage target and the real
 * semantic query gateway, so the current policy decides every get.
 *
 * Nothing here fabricates a record or a gateway answer. The test database's
 * grants are set the way the other signed-in staff cases set them
 * (`planGrant` on the owner's role); production grants are untouched.
 *
 * BUILDER-RESERVE-PLACE-LIVE-1: the same line's place figures, through the
 * same signed-in gateway. The owner receives ten of the item at the place
 * through the existing purchase and receipt operations; the release's stock
 * read model, reservation list and balance get then state what is on hand
 * and held there, compared with the stored balance. The owner starts without
 * the reservation read grant (the fixture's own exclusion), so the first
 * read is refused; a narrowed gateway is never stated a total.
 *
 * A dispatch order is a test case only.
 */
require("../helpers/use-orders-design.js");
const staff_books_start_js_1 = require("../helpers/staff-books-start.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const reservation_line_read_js_1 = require("../../packages/postgres-provider/src/reservation-line-read.js");
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const reservation_place_figures_js_1 = require("../../packages/postgres-provider/src/reservation-place-figures.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_document_stock_js_1 = require("../helpers/staff-document-stock.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_priced_receipt_js_1 = require("../helpers/staff-priced-receipt.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const ns = 'northstar.app:';
const local = 'custom_dispatch_orders';
const RESERVATION_READ = ns + 'permission.reservation_read';
(0, node_test_1.default)('a signed-in owner reads an open demand line as the subject of a proposed reservation', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.planningSession)(f);
        const { pool, review, handle, visit, builder, actor, active } = session;
        const { tenantId, environmentId } = session;
        const stock = (0, index_js_2.deriveLineStockIds)(ns + 'entity.' + local + '_lines');
        // ---- the owner publishes the plan; a second person approves it
        const before = await active();
        const form = new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'),
            previewLabel: 'Dispatch orders',
            previewHeaderLink: ns + 'entity.party',
            previewHeaderLinkLabel: 'Customer',
            previewLink: ns + 'entity.item',
            previewLinkLabel: 'Product',
            previewLines: 'Entries',
            previewValue: 'Requested',
            previewType: 'exactDecimal',
            previewStock: 'demandAndTakeWithCost',
            previewStockLimit: 'Batch size',
            previewColumn1: 'Discount',
            previewFormat1: 'money',
            previewColumn2: 'Charge',
            previewFormat2: 'money',
        });
        const proposal = await visit(builder, form);
        strict_1.default.equal(proposal.status, 200, 'expected a stock proposal');
        form.set('previewSave', (0, staff_preview_client_js_1.field)(proposal.html, 'previewSave'));
        const saved = await visit(builder, form);
        strict_1.default.equal(saved.status, 200, 'expected a saved plan');
        form.delete('previewSave');
        const token = (0, staff_preview_client_js_1.field)(saved.html, 'previewReview');
        form.set('previewReview', token);
        const sent = await visit(builder, form);
        strict_1.default.equal(sent.status, 200);
        strict_1.default.match(sent.html, /Sent for review/u);
        const patch = token.split('.')[0];
        const pending = await pool.query(`SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
         FROM platform.release_activation_preparations
         WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, patch]);
        strict_1.default.equal(pending.rowCount, 1);
        const terms = pending.rows[0].terms;
        const decision = await review.approve(terms.preparation, actor.principalId);
        strict_1.default.notEqual(decision.approver, actor.principalId);
        strict_1.default.equal((await review.activate(patch)).status, 'activated');
        const model = await active();
        strict_1.default.equal(model.release, terms.candidate);
        strict_1.default.notEqual(model.release, before.release);
        const [flow, ...others] = model.flows;
        strict_1.default.ok(flow && !others.length, 'expected one released demand flow');
        strict_1.default.equal(flow.direction, 'demand');
        strict_1.default.equal(flow.settledStockOperationId, stock.takeOperationId);
        // ---- the owner's grants on the new types; lines are read later
        const grant = (0, staff_planning_session_js_1.planGrant)(f, model.permissions);
        for (const suffix of ['read', 'create', 'lines_create', 'action_open'])
            await grant(ns + 'permission.' + local + '_' + suffix);
        // ---- what the owner enters: a stocked item, two open orders
        const item = await (0, staff_preview_client_js_1.createMaterial)(f, handle);
        const { create, invoke } = await (0, staff_priced_receipt_js_1.staffStockCommands)(f, handle);
        const customer = await create('party', {
            number: 'C-01',
            name: 'Customer A',
        });
        const open = async (name) => {
            const recordId = await create(local, { name, currency: 'CAD' }, { location: f.locationId, customer });
            const lineId = await create(local + '_lines', {
                description: 'Six pieces',
                line_number: '1',
                requested: '6',
                discount: '1.23',
                charge: '33.06',
                batch_size: '8',
            }, { parent: recordId, product: item });
            await invoke(local + '_action_open', { recordId, expectedRevision: 1 });
            return { recordId, lineId };
        };
        const first = await open('Order 1');
        const second = await open('Order 2');
        // OWNER-SEAT-1: the seat holds the line read from the verified design;
        // unseat it so the first read meets current policy's refusal. Only now:
        // creating a line needs its read too (LABOUR-COST-1, owner ruling 4).
        await (0, staff_books_start_js_1.unseatOwner)(pool, f.realm, ns + 'permission.' + local + '_lines_read');
        // ---- the release the request is served from, read independently
        const serving = await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, actor);
        strict_1.default.ok(serving);
        strict_1.default.equal(serving.releaseId, model.release);
        const loaded = await (0, serving_gateways_js_1.loadServingRelease)(review.runtime, actor, serving.releaseId);
        const release = {
            releaseId: loaded.releaseId,
            contentHash: loaded.releaseRoot,
            storage: loaded.projection(index_js_1.PROJECTION_FAMILY_IDS.storageTarget)
                .payload,
        };
        const { entry, queryGateway } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, handle);
        const read = (orderId, lineId) => entry.run({}, (view) => (0, reservation_line_read_js_1.readReservationOrderLine)({
            gateway: queryGateway,
            view,
            release,
            lines: flow.parentRelationId,
            orderId,
            lineId,
            legalEntityId: f.company,
        }));
        const refused = async (name, reading, reason) => {
            try {
                await reading;
            }
            catch (error) {
                strict_1.default.ok(error instanceof reservation_line_read_js_1.ReservationLineReadError, `${name}: ${String(error)}`);
                strict_1.default.equal(error.reason, reason, `${name}: refused for ${error.reason}: ${error.message}`);
                return;
            }
            strict_1.default.fail(`${name}: read a line it should have refused`);
        };
        // Compare the stored order and line and count movement and slip rows.
        const scope = [tenantId, environmentId];
        const countOf = async (table) => Number((await pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE tenant_id=$1 AND environment_id=$2`, scope)).rows[0].n);
        const tables = [
            'north_star_module.' +
                (0, storage_js_1.physicalNameFor)('table', ns + 'entity.inventory_movement'),
            'platform.inventory_movement_facts',
            'north_star_module.' + (0, storage_js_1.physicalNameFor)('table', stock.slipEntityId),
            'north_star_module.' + (0, storage_js_1.physicalNameFor)('table', stock.slipLineEntityId),
        ];
        const stored = async () => {
            const row = async (entityId, recordId) => (await pool.query(`SELECT row_to_json(r)::jsonb AS row FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', entityId)} r
               WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`, [...scope, recordId])).rows[0]?.row;
            return {
                counts: await Promise.all(tables.map(countOf)),
                order: await row(ns + 'entity.' + local, first.recordId),
                line: await row(ns + 'entity.' + local + '_lines', first.lineId),
            };
        };
        const untouched = await stored();
        strict_1.default.ok(untouched.order && untouched.line);
        // ---- a line hidden from the owner refuses through current policy
        await refused('lines not granted', read(first.recordId, first.lineId), 'access');
        await grant(ns + 'permission.' + local + '_lines_read');
        // ---- the open line, as stored
        const result = await read(first.recordId, first.lineId);
        const columnOf = (fieldId) => (0, storage_js_1.physicalNameFor)('column', fieldId);
        const quantity = await pool.query(`SELECT ${columnOf(flow.quantityFieldId)}::text AS q FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', ns + 'entity.' + local + '_lines')}
         WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`, [...scope, first.lineId]);
        strict_1.default.equal(Number(quantity.rows[0].q), 6);
        const revisions = (entityId, row) => Number(row[release.storage.entities.find((e) => e.entityId === entityId)
            .optimisticRevision.column]);
        strict_1.default.deepEqual(result, {
            releaseId: model.release,
            legalEntityId: f.company,
            orderId: first.recordId,
            orderRevision: revisions(ns + 'entity.' + local, untouched.order),
            lineId: first.lineId,
            lineRevision: revisions(ns + 'entity.' + local + '_lines', untouched.line),
            itemId: item,
            locationId: f.locationId,
            unit: 'EA',
            quantity: quantity.rows[0].q,
            availability: 'notEvaluated',
        });
        strict_1.default.equal(result.orderRevision, 2, 'opened order revision');
        strict_1.default.equal(result.lineRevision, 1, 'line revision');
        // ---- the line read under another open order refuses
        await refused('line of another order', read(second.recordId, first.lineId), 'order');
        // ---- and a line that does not exist
        await refused('no such line', read(first.recordId, '00000000-0000-4000-8000-000000000999'), 'missing');
        // The selected order and line, movement counts and slip counts stay unchanged.
        strict_1.default.deepEqual(await stored(), untouched);
        // ---- BUILDER-RESERVE-PLACE-LIVE-1: ten of the item at the place
        await (0, staff_priced_receipt_js_1.staffPricedReceipt)(f, handle, item);
        const fieldColumn = (local_) => (0, storage_js_1.physicalNameFor)('column', ns + 'field.' + local_);
        const atPlace = async () => {
            const balances = await pool.query(`SELECT record_id, ${fieldColumn('posted_stock_balance_posted_quantity')}::text AS quantity,
                  ${fieldColumn('posted_stock_balance_unit_id')} AS unit, legal_entity_id
             FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', ns + 'entity.posted_stock_balance')}
            WHERE tenant_id=$1 AND environment_id=$2
              AND ${fieldColumn('posted_stock_balance_item_id')}=$3
              AND ${fieldColumn('posted_stock_balance_location_id')}=$4`, [...scope, item, f.locationId]);
            const held = await pool.query(`SELECT count(*)::int AS n
             FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', ns + 'entity.reservation')}
            WHERE tenant_id=$1 AND environment_id=$2
              AND ${fieldColumn('reservation_item_id')}=$3
              AND ${fieldColumn('reservation_location_id')}=$4`, [...scope, item, f.locationId]);
            return {
                balances: balances.rows,
                reservations: held.rows[0].n,
                counts: await Promise.all(tables.map(countOf)),
            };
        };
        const placeBefore = await atPlace();
        strict_1.default.equal(placeBefore.balances.length, 1, 'one stored balance');
        const [storedBalance] = placeBefore.balances;
        strict_1.default.equal(storedBalance.legal_entity_id, f.company);
        strict_1.default.equal(storedBalance.unit, 'EA');
        strict_1.default.equal(placeBefore.reservations, 0, 'no stored reservation');
        const figures = (narrowing) => entry.run({}, (view) => (0, reservation_place_figures_js_1.readReservationPlaceFigures)({
            gateway: queryGateway,
            view,
            line: result,
            // staffDocumentGateway composes its gateway with no narrowing.
            queryPolicyNarrowing: narrowing,
        }));
        // Without the reservation read grant, nothing is stated.
        const denied = await figures('none');
        strict_1.default.equal(denied.status, 'unavailable', JSON.stringify(denied));
        strict_1.default.equal(denied.status === 'unavailable' && denied.reason, 'access', 'refused without the reservation grant');
        strict_1.default.ok(!('figures' in denied), 'a refusal stated stock');
        await (0, staff_planning_session_js_1.planGrant)(f, (await active()).permissions)(RESERVATION_READ);
        // A gateway that may narrow rows is never stated a total.
        const narrowed = await figures('configured');
        strict_1.default.deepEqual(narrowed.status === 'unavailable' && [narrowed.status, narrowed.reason], ['unavailable', 'narrowed'], 'a narrowed read stated stock');
        strict_1.default.ok(!('figures' in narrowed), 'a narrowed read stated stock');
        // The place's figures, as stored: ten on hand, nothing held.
        const placed = await figures('none');
        strict_1.default.deepEqual(placed, {
            status: 'available',
            figures: {
                releaseId: model.release,
                legalEntityId: f.company,
                itemId: item,
                locationId: f.locationId,
                unit: 'EA',
                usable: true,
                onHand: (0, fulfillment_js_1.fulfillmentDecimal)((0, fulfillment_js_1.fulfillmentQuantity)(String(storedBalance.quantity))),
                held: '0',
            },
        }, 'place figures differ from the stored stock');
        strict_1.default.equal(placed.status === 'available' && placed.figures.onHand, '10', 'the received quantity');
        // Reading the place changed nothing, and the line still reads the same.
        strict_1.default.deepEqual(await atPlace(), placeBefore);
        strict_1.default.deepEqual(await read(first.recordId, first.lineId), result);
    }, {
        drafts: true,
        // The owner's role is seeded with every released permission but this
        // one, so the first place read meets current policy's refusal.
        initial: {
            authored: JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')),
            compiled: (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'),
            excludePermissions: [RESERVATION_READ],
        },
    });
});
