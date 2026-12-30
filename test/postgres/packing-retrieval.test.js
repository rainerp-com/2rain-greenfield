"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-sales
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ns = 'northstar.app';
const legalEntityId = '74000000-0000-4000-8000-000000000001';
// A real item: the packing lines dataset reads each line's item label.
const itemId = '20000000-0000-4000-8000-000000000001';
const locationId = 'LOC-PACK-001';
const unitId = 'EA';
/**
 * F3, second correction. The packing document used a display-number substring
 * search, paged the broader matching set, then filtered by exact parent id.
 * `LIMIT/OFFSET` positions are only meaningful within one snapshot, and every
 * page is its own transaction, so when an UNRELATED matching row left the set
 * between pages the offset slid over a committed target line and the document
 * rendered without it, and without a diagnostic.
 *
 * The correction restricts the list to the exact shipment parent through the
 * registered shared-list `parentScope`, applied before the count and the page
 * window. This vertical demonstrates the original loss, the corrected
 * retrieval, complete multi-page retrieval, cursor identity, and the parent
 * guard that makes the posted target's own membership stable in the first
 * place -- the last one because exact parent filtering would not be enough if
 * the target's lines could be archived underneath the paging.
 */
(0, node_test_1.default)('packing retrieval is exactly parent scoped and its posted target is immutable', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('packing-retrieval', async ({ connection, pool }) => {
        const application = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            port: 0,
            tenantSlug: 'packing-retrieval',
        });
        try {
            await scenario(application, pool);
        }
        finally {
            await application.close();
        }
    });
});
async function scenario(application, pool) {
    const runtime = application.runtime;
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const binding = (0, fulfillment_js_1.fulfillmentBinding)(target);
    const identity = runtime.identity;
    const seed = new Seeder(pool, binding, identity);
    // One order line and one reservation carry every shipment line below; the
    // retrieval semantics under test do not depend on how many of them there are.
    const orderId = await seed.order('SO-PACK-1');
    const orderLineId = await seed.orderLine(orderId);
    const reservationId = await seed.reservation(orderLineId);
    // The reviewer's ordering: the default list order is record_id ASC, so A
    // sorts first, the unrelated draft lines sit between, and B sorts last. That
    // is what puts B beyond the first page of the OLD broader query.
    const lineA = '10000000-0000-4000-8000-000000000001';
    const lineB = '99000000-0000-4000-8000-000000000001';
    const packed = await seed.shipment('PACK-1', 'posted', orderId);
    await seed.line(packed, orderLineId, reservationId, 1, lineA);
    await seed.line(packed, orderLineId, reservationId, 2, lineB);
    // An unrelated shipment whose number CONTAINS the target's, which is exactly
    // what made a substring search page a broader set.
    // 100 seeded, one of which the parent-guard arm below archives, leaving the
    // reviewer's 99 ACTIVE unrelated draft lines at the moment of retrieval:
    // A + 99 drafts exactly fills the first page and pushes B onto the second.
    const draft = await seed.shipment('PACK-1-DRAFT', 'draft', orderId);
    const draftLines = [];
    for (let index = 0; index < 100; index += 1) {
        const recordId = `50000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;
        draftLines.push(recordId);
        await seed.line(draft, orderLineId, reservationId, index + 1, recordId);
    }
    const invoke = (operationId, input, confirmed = false) => runtime.entry.run({ headers: { authorization: 'local' } }, (view) => runtime.operationGateway.invoke(view, {
        confirmationGrant: confirmed
            ? runtime.operationMediation.issueConfirmationGrant(view, operationId, input)
            : null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input,
        operationId,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, runtime.operationMediation.issueInvocation(view, 'UI')));
    await invoke(`${ns}:operation.item_create`, {
        recordId: itemId,
        relations: {},
        values: {
            [`${ns}:field.item_name`]: 'Packing item',
            [`${ns}:field.item_sku`]: 'PACK-001',
            [`${ns}:field.item_base_unit`]: unitId,
        },
    });
    await assertParentGuardHoldsForPostedShipments(invoke, pool, binding, identity, draftLines[0], lineB);
    await assertInterleavedArchiveKeepsEveryCommittedLine(application, invoke, packed, draftLines[1]);
    await assertMultiPageTargetRetrievesCompletely(application, seed, orderId, orderLineId, reservationId);
    await assertCursorIsBoundToItsParent(application, packed, draft);
    await assertParentScopeMustNameARelationOfTheQueriedEntity(application, packed);
}
/**
 * TARGET-SET STABILITY, OBSERVED RATHER THAN ASSUMED.
 *
 * `shipment_line` declares no local precondition, which by itself proves
 * nothing. The guard is derived: `parentGuardsFromCatalog` lifts a guard from
 * every active parent `updateRecordEffect`, `shipment_update` carries
 * `shipment_state == draft`, `shipment_line_shipment` is `parentScopedChild`,
 * and `requireExistingParentGuards` -> `requireRelationTarget` evaluates that
 * precondition against the parent's persisted values under `FOR SHARE`.
 *
 * The admission twin matters: archiving a line under a DRAFT parent must
 * succeed, otherwise the refusal below would be satisfiable by a line that
 * could never be archived at all. Both arms carry the confirmation grant that
 * `archive` declares, so neither refusal can be a missing grant.
 */
async function assertParentGuardHoldsForPostedShipments(invoke, pool, binding, identity, draftLineId, postedLineId) {
    await invoke(`${ns}:operation.shipment_line_archive`, { expectedRevision: 1, recordId: draftLineId }, true);
    const archivedDraft = await readLine(pool, binding, identity, draftLineId);
    strict_1.default.notEqual(archivedDraft.archived_at, null, 'a line under a draft shipment archives, so the posted refusal is about state');
    const before = await readLine(pool, binding, identity, postedLineId);
    await strict_1.default.rejects(invoke(`${ns}:operation.shipment_line_archive`, { expectedRevision: 1, recordId: postedLineId }, true), (error) => {
        strict_1.default.match(String(error.code ?? String(error)), /MODULE_OPERATION_PRECONDITION_REFUSED|PRECONDITION/u, 'the posted parent refuses its line archive by precondition');
        return true;
    });
    strict_1.default.deepEqual(await readLine(pool, binding, identity, postedLineId), before, 'the refused archive left the posted line untouched');
}
/** The original defect, and the corrected retrieval, in one deterministic run. */
async function assertInterleavedArchiveKeepsEveryCommittedLine(application, invoke, shipmentId, unrelatedDraftLineId) {
    const runtime = application.runtime;
    let firstPage = true;
    const lineNumbers = await runtime.entry.run({ headers: { authorization: 'local' } }, async (view) => {
        // Deterministic interleaving: the unrelated draft line is archived after
        // the first page has been read and before the next query runs. No sleep,
        // no retry -- the seam is the gateway call itself.
        const gateway = {
            invoke: async (...args) => {
                const result = await runtime.queryGateway.invoke(...args);
                if (firstPage &&
                    args[1].queryId ===
                        `${ns}:query.shipment_line_list`) {
                    firstPage = false;
                    await invoke(`${ns}:operation.shipment_line_archive`, { expectedRevision: 1, recordId: unrelatedDraftLineId }, true);
                }
                return result;
            },
        };
        return packedLineNumbers(application, view, shipmentId, gateway);
    });
    strict_1.default.deepEqual(lineNumbers.toSorted(), ['1', '2'], 'both committed lines survive an unrelated archive between pages');
}
/** Exact retrieval must still span pages when the target itself is large. */
async function assertMultiPageTargetRetrievesCompletely(application, seed, orderId, orderLineId, reservationId) {
    const wide = await seed.shipment('PACK-WIDE', 'posted', orderId);
    const total = 150;
    for (let index = 0; index < total; index += 1) {
        await seed.line(wide, orderLineId, reservationId, index + 1, `60000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`);
    }
    const runtime = application.runtime;
    const lineNumbers = await runtime.entry.run({ headers: { authorization: 'local' } }, async (view) => packedLineNumbers(application, view, wide, runtime.queryGateway));
    strict_1.default.equal(lineNumbers.length, total, 'a target spanning more than one page is retrieved completely');
    strict_1.default.equal(new Set(lineNumbers).size, total, 'every line appears exactly once across the pages');
}
/** A page window for one parent must not decode against another. */
async function assertCursorIsBoundToItsParent(application, parentA, parentB) {
    const runtime = application.runtime;
    await runtime.entry.run({ headers: { authorization: 'local' } }, async (view) => {
        const page = await listLines(runtime, view, parentA, null, 1);
        const cursor = page.listCoverage?.nextCursor;
        strict_1.default.ok(cursor, 'the first page of a two-line parent has a successor');
        await strict_1.default.rejects(listLines(runtime, view, parentB, cursor, 1), 'a cursor minted for one parent is refused for another');
    });
}
/** The operand is resolved against the compiled relation, never trusted. */
async function assertParentScopeMustNameARelationOfTheQueriedEntity(application, shipmentId) {
    const runtime = application.runtime;
    await runtime.entry.run({ headers: { authorization: 'local' } }, async (view) => {
        await strict_1.default.rejects(listLines(runtime, view, shipmentId, null, 10, `${ns}:relation.shipment_order`), 'a relation of another entity cannot scope this list');
    });
}
function listLines(runtime, view, parentRecordId, cursor, pageSize, relationId = `${ns}:relation.shipment_line_shipment`) {
    return runtime.queryGateway.invoke(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: `${ns}:query.shipment_line_list`,
        arguments: {
            includeArchived: false,
            [`${ns}:parameter.shipment_line_list_legal_entity_scope`]: legalEntityId,
            list: {
                schemaVersion: 'northstar.shared-list-query/v1',
                cursor,
                matchMode: 'substring',
                pageSize,
                parentScope: { recordId: parentRecordId, relationId },
                search: '',
                sort: [],
                relationLabels: [],
            },
        },
    });
}
/**
 * The packed lines the shipment page reads: the general dataset loader's
 * exact parent-scoped, echo-checked, paged read of the packing lines dataset.
 * A dataset that did not load completely (a refused scope echo, an incomplete
 * page chain) is a failed dataset, never a shorter list.
 */
async function packedLineNumbers(application, view, shipmentId, queryGateway) {
    const runtime = application.runtime;
    const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((candidate) => candidate.surfaceId === `${ns}:surface.shipment_detail`);
    strict_1.default.ok(surface?.composition, 'the shipment page is composed');
    const data = await (0, surface_composition_js_1.loadSurfaceComposition)(view, surface, await readShipmentDto(application, view, shipmentId), `/?${new URLSearchParams({
        surface: surface.surfaceId,
        record: shipmentId,
        [`${ns}:parameter.shipment_get_legal_entity_scope`]: legalEntityId,
    })}`, legalEntityId, {
        queryGateway,
        operationGateway: runtime.operationGateway,
        operationMediation: runtime.operationMediation,
    });
    const lines = data.children.find((child) => child.definition.query.targetId === `${ns}:query.shipment_line_list`);
    strict_1.default.ok(lines, 'the packing lines dataset is declared');
    strict_1.default.equal(lines.status, 'ready', 'the packing lines dataset loaded');
    return lines.rows.map((row) => String(row.record.values[`${ns}:field.shipment_line_line_number`]));
}
async function readShipmentDto(application, view, shipmentId) {
    const result = (await application.runtime.queryGateway.invoke(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: `${ns}:query.shipment_get`,
        arguments: {
            recordId: shipmentId,
            [`${ns}:parameter.shipment_get_legal_entity_scope`]: legalEntityId,
        },
    }));
    const record = result.records[0];
    strict_1.default.ok(record, 'the seeded shipment reads back');
    return record;
}
async function readLine(pool, binding, identity, recordId) {
    const line = binding.shipmentLine;
    const result = await pool.query(`SELECT revision, archived_at,
            ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(line, 'shipment_line_quantity'))} AS quantity
       FROM ${(0, fulfillment_js_1.fulfillmentTable)(line)}
      WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`, [identity.tenantId, identity.environmentId, recordId]);
    strict_1.default.equal(result.rows.length, 1);
    return result.rows[0];
}
/** Direct seeding: this vertical is about retrieval, not about how rows arrive. */
class Seeder {
    pool;
    binding;
    identity;
    constructor(pool, binding, identity) {
        this.pool = pool;
        this.binding = binding;
        this.identity = identity;
    }
    get scope() {
        return [this.identity.tenantId, this.identity.environmentId, legalEntityId];
    }
    async order(number) {
        const order = this.binding.order;
        const recordId = (0, node_crypto_1.randomUUID)();
        await this.pool.query(`INSERT INTO ${(0, fulfillment_js_1.fulfillmentTable)(order)}
         (tenant_id,environment_id,${(0, fulfillment_js_1.quoteFulfillmentIdentifier)(order.legalEntity.column)},record_id,revision,archived_at,
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(order, 'sales_order_number'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(order, 'sales_order_customer_party_id'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(order, 'sales_order_order_date'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(order, 'sales_order_currency'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(order, 'derived_state_field.machine.sales_order_lifecycle'))})
       VALUES ($1,$2,$3,$4,1,NULL,$5,'CUST-PACK-001',$6,'CAD',$7)`, [
            ...this.scope,
            recordId,
            number,
            new Date().toISOString(),
            `${ns}:state.sales_order_released`,
        ]);
        return recordId;
    }
    async orderLine(orderId) {
        const line = this.binding.orderLine;
        const recordId = (0, node_crypto_1.randomUUID)();
        await this.pool.query(`INSERT INTO ${(0, fulfillment_js_1.fulfillmentTable)(line)}
         (tenant_id,environment_id,${(0, fulfillment_js_1.quoteFulfillmentIdentifier)(line.legalEntity.column)},record_id,revision,archived_at,
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(line, 'sales_order_line_line_number'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(line, 'sales_order_line_item_id'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(line, 'sales_order_line_unit_id'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(line, 'sales_order_line_ordered_quantity'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(line, 'sales_order_line_unit_price'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentRelation)(this.binding, line, 'sales_order_line_order'))})
       VALUES ($1,$2,$3,$4,1,NULL,1,$5,$6,'1000','12.5',$7)`, [...this.scope, recordId, itemId, unitId, orderId]);
        return recordId;
    }
    async reservation(orderLineId) {
        const reservation = this.binding.reservation;
        const recordId = (0, node_crypto_1.randomUUID)();
        await this.pool.query(`INSERT INTO ${(0, fulfillment_js_1.fulfillmentTable)(reservation)}
         (tenant_id,environment_id,${(0, fulfillment_js_1.quoteFulfillmentIdentifier)(reservation.legalEntity.column)},record_id,revision,archived_at,
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(reservation, 'reservation_number'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(reservation, 'reservation_state'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(reservation, 'reservation_item_id'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(reservation, 'reservation_location_id'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(reservation, 'reservation_quantity'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(reservation, 'reservation_unit_id'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentRelation)(this.binding, reservation, 'reservation_order_line'))})
       VALUES ($1,$2,$3,$4,1,NULL,$5,$6,$7,$8,'1000',$9,$10)`, [
            ...this.scope,
            recordId,
            `RES-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
            (0, fulfillment_js_1.fulfillmentOption)(reservation, 'reservation_state', 'active'),
            itemId,
            locationId,
            unitId,
            orderLineId,
        ]);
        return recordId;
    }
    async shipment(number, state, orderId) {
        const shipment = this.binding.shipment;
        const recordId = (0, node_crypto_1.randomUUID)();
        // An initial shipment carries a complete ship-to (SALES-PARITY ruling E);
        // its line's archive guard, lifted from `shipment_update`, requires it.
        await this.pool.query(`INSERT INTO ${(0, fulfillment_js_1.fulfillmentTable)(shipment)}
         (tenant_id,environment_id,${(0, fulfillment_js_1.quoteFulfillmentIdentifier)(shipment.legalEntity.column)},record_id,revision,archived_at,
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(shipment, 'shipment_number'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(shipment, 'shipment_state'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(shipment, 'shipment_kind'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(shipment, 'shipment_effective_at'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(shipment, 'shipment_location_id'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(shipment, 'shipment_reason_code'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(shipment, 'shipment_ship_to_street'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(shipment, 'shipment_ship_to_city'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(shipment, 'shipment_ship_to_postal_code'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(shipment, 'shipment_ship_to_country'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentRelation)(this.binding, shipment, 'shipment_order'))})
       VALUES ($1,$2,$3,$4,1,NULL,$5,$6,$7,$8,$9,'packing-retrieval',
               '100 Packing Way','Calgary','T2P 1J9','Canada',$10)`, [
            ...this.scope,
            recordId,
            number,
            (0, fulfillment_js_1.fulfillmentOption)(shipment, 'shipment_state', state),
            (0, fulfillment_js_1.fulfillmentOption)(shipment, 'shipment_kind', 'initial'),
            new Date().toISOString(),
            locationId,
            orderId,
        ]);
        return recordId;
    }
    async line(shipmentId, orderLineId, reservationId, lineNumber, recordId) {
        const line = this.binding.shipmentLine;
        await this.pool.query(`INSERT INTO ${(0, fulfillment_js_1.fulfillmentTable)(line)}
         (tenant_id,environment_id,${(0, fulfillment_js_1.quoteFulfillmentIdentifier)(line.legalEntity.column)},record_id,revision,archived_at,
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(line, 'shipment_line_line_number'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(line, 'shipment_line_item_id'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(line, 'shipment_line_quantity'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(line, 'shipment_line_unit_id'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentRelation)(this.binding, line, 'shipment_line_shipment'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentRelation)(this.binding, line, 'shipment_line_order_line'))},
          ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentRelation)(this.binding, line, 'shipment_line_reservation'))})
       VALUES ($1,$2,$3,$4,1,NULL,$5,$6,'1',$7,$8,$9,$10)`, [
            ...this.scope,
            recordId,
            lineNumber,
            itemId,
            unitId,
            shipmentId,
            orderLineId,
            reservationId,
        ]);
    }
}
