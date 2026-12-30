"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-235 (estimate 405 s)
/**
 * INVENTORY-FOR-CUSTOM-APPS-2: entered units end to end. A priced receipt
 * drafted by the Builder form (its own "Entered unit cost" field, not a
 * hand-built one) takes one case of 12 at 10.00, stores 12 each at
 * 0.833333333333333333 and posts 12 each valued 10.00; a shipment line in
 * cases is taken by its slip in each.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const line_stock_position_read_js_1 = require("../../packages/postgres-provider/src/line-stock-position-read.js");
const line_stock_draft_js_1 = require("../../packages/postgres-provider/src/line-stock-draft.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const entered_units_fixture_js_1 = require("../helpers/entered-units-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ns = 'northstar.app:';
const field = (local) => `${ns}field.custom_${local}`;
const relation = (local) => `${ns}relation.custom_${local}`;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** The priced receipt exactly as the Builder form drafts it in any unit,
 * and with `shipment` a record whose lines take stock, drafted by the same
 * form in any unit. */
function formApplication(shipment = false) {
    const { authored, source, receipt } = (0, entered_units_fixture_js_1.pricedReceiptFixture)(undefined, {
        enteredUnits: true,
    });
    const chain = [source, receipt];
    if (shipment) {
        const before = (0, index_js_1.applyCustomizationPatches)(authored, chain, undefined, true);
        strict_1.default.ok(before.status === 'applied', JSON.stringify(before));
        const drafted = (0, linked_document_draft_js_1.draftLinkedDocument)(before.authored, ns + 'entity.location', 'Shipment', 'exactDecimal', {
            linesLabel: 'Entries',
            valueLabel: 'Shipped',
            reference: { target: ns + 'entity.item', label: 'Product' },
            stock: true,
            enteredUnits: true,
        });
        chain.push((0, index_js_1.preparePatchForRecording)((0, entered_units_fixture_js_1.patch)(drafted)));
    }
    const applied = (0, index_js_1.applyCustomizationPatches)(authored, chain, undefined, true);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    return {
        authored: applied.authored,
        bindings: applied.permissionBindings,
    };
}
async function withWorld(tenantSlug, application, body) {
    const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)(application.authored, application.bindings);
    await (0, postgres_js_1.withEphemeralPostgres)(tenantSlug, async ({ pool, connection }) => {
        const client = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)('db/migrations'));
        }
        finally {
            client.release();
        }
        const scope = await (0, composed_application_runtime_js_1.ensureScope)(pool, tenantSlug, 'production');
        const parsed = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication);
        await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, scope.runtime, (0, serving_gateways_js_1.releasePolicyBindings)(parsed.application.normalizedDefinitionBytes, true));
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, tenantSlug, {
            compiledApplication,
            capabilityOperationExecutorFactories: [
                inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
                line_stock_draft_js_1.LINE_STOCK_DRAFT_FACTORY,
            ],
        });
        try {
            await body(await setup(runtime, pool, String(connection.database)));
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
async function setup(runtime, pool, database) {
    const world = (0, agent_world_js_1.worldOver)(runtime, database);
    const create = async (operation, values, relations = {}, company = true) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const result = await world.invoke(operation, {
            recordId,
            ...(company ? { legalEntityId: agent_world_js_1.COMPANY } : {}),
            values,
            relations,
        });
        strict_1.default.equal(result.outcome, 'succeeded', operation + ' ' + JSON.stringify(result));
        return recordId;
    };
    const invoke = async (operation, input) => {
        const result = await world.invoke(operation, input);
        strict_1.default.equal(result.outcome, 'succeeded', operation + ' ' + JSON.stringify(result));
        return result;
    };
    /** Prepare the kernel's review of a stock document and confirm it. */
    const confirm = async (local, recordId) => {
        const operationId = ns + 'operation.' + local;
        const reviewed = await runtime.entry.run(MANAGER, (view) => runtime.operationGateway.prepareIssueConfirmation(view, operationId, recordId, agent_world_js_1.COMPANY));
        const posted = await runtime.entry.run(MANAGER, (view) => runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: reviewed.review.input,
            confirmationGrant: reviewed.grant,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
        }, runtime.operationMediation.issueInvocation(view, 'UI')));
        strict_1.default.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
        return reviewed;
    };
    const location = await create('location_create', {
        [ns + 'field.location_code']: 'EU-MAIN',
        [ns + 'field.location_name']: 'Main',
        [ns + 'field.location_type']: ns + 'option.warehouse',
    }, {}, false);
    const item = await create('item_create', {
        [ns + 'field.item_sku']: 'EU-GLOVE',
        [ns + 'field.item_name']: 'Gloves',
        [ns + 'field.item_base_unit']: 'EA',
        [ns + 'field.item_inventory_policy']: ns + 'option.item_inventory_policy_stocked',
    }, {}, false);
    const unit = (code) => create('custom_unit_create', {
        [field('unit_code')]: code,
        [field('unit_name')]: code,
        [field('unit_places')]: '0',
    }, {}, false);
    const each = await unit('EA');
    const caseUnit = await unit('CS');
    const packUnit = await unit('PK');
    const conversion = (perCase, from = caseUnit) => create('custom_unit_conversion_create', {
        [field('unit_conversion_name')]: 'Pack of ' + perCase,
        [field('unit_conversion_stock_units')]: perCase,
        [field('unit_conversion_entered_units')]: '1',
    }, {
        [relation('unit_conversion_from_unit')]: from,
        [relation('unit_conversion_to_unit')]: each,
        [relation('unit_conversion_item')]: item,
    });
    /** The stock movements a document posted, from the kernel's facts. */
    const movements = async (recordId) => (await pool.query(`SELECT m.effect, m.base_unit_id AS unit, trim_scale(m.quantity_delta)::text AS quantity,
                c.minor_delta::text AS minor, c.unit_cost, c.value_delta
           FROM platform.inventory_movement_facts m
           LEFT JOIN platform.inventory_cost_components c USING (tenant_id,environment_id,company_id,movement_id)
          WHERE m.source_record_id=$1 AND m.item_id=$2`, [recordId, item])).rows;
    /** What the record page shows of its stock lines. */
    const figures = (entityId, recordId) => runtime.entry.run(MANAGER, (view) => (0, line_stock_position_read_js_1.lineStockPositionRead)(runtime.queryGateway)(view, agent_world_js_1.COMPANY, {
        entityId,
        recordId,
    }));
    return {
        world,
        figures,
        pool,
        create,
        invoke,
        confirm,
        location,
        item,
        conversion,
        packUnit,
        movements,
    };
}
/** Receive one case of 12 at 10.00 through the form-drafted receipt and
 * post it: 12 each, valued 10.00. */
async function receiveCase(w) {
    await w.conversion('12');
    const request = await w.create('custom_source_requests_create', { [field('source_requests_name')]: 'Request 1' }, { [relation('source_requests_location')]: w.location });
    const requestLine = await w.create('custom_source_requests_lines_create', {
        [field('source_requests_lines_line_number')]: '1',
        [field('source_requests_lines_description')]: 'Gloves',
        [field('source_requests_lines_requested')]: '24',
        [field('source_requests_lines_unit')]: 'EA',
    }, {
        [relation('source_requests_lines_parent')]: request,
        [relation('source_requests_lines_product')]: w.item,
    });
    await w.invoke('custom_source_requests_action_open', {
        recordId: request,
        expectedRevision: 1,
    });
    const day = new Date();
    day.setUTCDate(day.getUTCDate() - 1);
    const arrival = () => w.create('custom_arrivals_create', {
        [field('arrivals_name')]: 'Arrival',
        [field('arrivals_currency')]: 'CAD',
        [field('arrivals_received_at')]: {
            schemaVersion: 'northstar.date-time-value/v1',
            civil: day.toISOString().slice(0, 10) + 'T12:00',
            zone: 'America/Edmonton',
        },
    }, {
        [relation('arrivals_location')]: w.location,
        [relation('arrivals_source')]: request,
    });
    const line = (receipt, values) => w.create('custom_arrivals_lines_create', {
        [field('arrivals_lines_line_number')]: '1',
        [field('arrivals_lines_description')]: 'Gloves',
        ...values,
    }, {
        [relation('arrivals_lines_parent')]: receipt,
        [relation('arrivals_lines_product')]: w.item,
        [relation('arrivals_lines_stock_location')]: w.location,
        [relation('arrivals_lines_origin')]: requestLine,
    });
    const column = (id) => '"' + (0, storage_js_1.physicalNameFor)('column', id) + '"';
    const stored = async (recordId) => (await w.pool.query(`SELECT trim_scale(${column(entered_units_fixture_js_1.ENTERED.stockQuantity)})::text AS quantity,
          ${column(entered_units_fixture_js_1.ENTERED.stockUnit)} AS unit,
          trim_scale(${column(entered_units_fixture_js_1.ENTERED.stockCost)})::text AS cost,
          trim_scale(${column(entered_units_fixture_js_1.ENTERED.quantity)})::text AS entered,
          trim_scale(${column(entered_units_fixture_js_1.ENTERED.unitCost)})::text AS price
        FROM north_star_module."${(0, storage_js_1.physicalNameFor)('table', entered_units_fixture_js_1.ENTERED.line)}" WHERE record_id=$1`, [recordId])).rows[0];
    // A line typed directly in each, then saved with a new stock
    // quantity and the entered pair cleared, keeps its price per each.
    const draft = await arrival();
    const direct = await line(draft, {
        [entered_units_fixture_js_1.ENTERED.stockQuantity]: '5',
        [entered_units_fixture_js_1.ENTERED.unitCost]: '1.25',
    });
    strict_1.default.deepEqual(await stored(direct), {
        quantity: '5',
        unit: 'EA',
        cost: '1.25',
        entered: null,
        price: '1.25',
    });
    await w.invoke('custom_arrivals_lines_update', {
        recordId: direct,
        expectedRevision: 1,
        patch: {
            [entered_units_fixture_js_1.ENTERED.quantity]: null,
            [entered_units_fixture_js_1.ENTERED.unit]: null,
            [entered_units_fixture_js_1.ENTERED.stockQuantity]: '6',
        },
    });
    strict_1.default.deepEqual(await stored(direct), {
        quantity: '6',
        unit: 'EA',
        cost: '1.25',
        entered: null,
        price: '1.25',
    }, 'a direct line lost its typed price when saved again');
    // One case of 12 at 10.00, through the form's own price field.
    const receipt = await arrival();
    const cased = await line(receipt, {
        [entered_units_fixture_js_1.ENTERED.quantity]: '1',
        [entered_units_fixture_js_1.ENTERED.unit]: 'CS',
        [entered_units_fixture_js_1.ENTERED.unitCost]: '10',
    });
    strict_1.default.deepEqual(await stored(cased), {
        quantity: '12',
        unit: 'EA',
        cost: '0.833333333333333333',
        entered: '1',
        price: '10',
    }, 'the form-drafted receipt did not convert one case of 12 at 10.00');
    await w.invoke('custom_arrivals_action_mark_ready', {
        recordId: receipt,
        expectedRevision: 1,
    });
    const reviewed = await w.confirm('custom_arrivals_action_receive_stock', receipt);
    strict_1.default.equal(reviewed.review.rows[0]?.[2], '12');
    strict_1.default.equal(reviewed.review.rows[0]?.[3], 'EA');
    // 12 x 0.833333333333333333 = 9.999999999999999996 stays in the
    // exact value fact; the receipt's one rounding books 10.00.
    strict_1.default.deepEqual(await w.movements(receipt), [
        {
            effect: 'receive',
            unit: 'EA',
            quantity: '12',
            minor: '1000',
            unit_cost: {
                n: '833333333333333333',
                d: '1000000000000000000',
            },
            value_delta: {
                n: '2499999999999999999',
                d: '250000000000000000',
            },
        },
    ], 'the receipt did not post 12 each valued 10.00');
}
(0, node_test_1.default)('a form-drafted receipt of one case of 12 at 10.00 stores 12 each and posts them valued 10.00', { timeout: 900_000 }, async () => {
    await withWorld('entered-units-post', formApplication(), receiveCase);
});
(0, node_test_1.default)('stock received in cases leaves by a slip of a shipment entered in packs, in each', { timeout: 900_000 }, async () => {
    await withWorld('entered-units-slip', formApplication(true), async (w) => {
        await receiveCase(w);
        await w.conversion('4', w.packUnit);
        const shipment = await w.create('custom_shipment_create', { [field('shipment_name')]: 'Shipment 1' }, { [relation('shipment_location')]: w.location });
        await w.create('custom_shipment_lines_create', {
            [field('shipment_lines_line_number')]: '1',
            [field('shipment_lines_description')]: 'Gloves',
            [field('shipment_lines_entered_quantity')]: '2',
            [field('shipment_lines_entered_unit')]: 'PK',
        }, {
            [relation('shipment_lines_parent')]: shipment,
            [relation('shipment_lines_product')]: w.item,
        });
        // Two packs of 4 read 8 EA, never a bare 8 (TAKE-QUANTITY-1).
        const [table] = await w.figures(ns + 'entity.custom_shipment', shipment);
        strict_1.default.deepEqual(table?.status === 'ready' &&
            table.lines.map((line) => [line.unit, line.ordered, line.owed]), [['EA', '8', '8']], 'the figures do not name the stock unit');
        await w.invoke('custom_shipment_lines_stock_draft_take', {
            recordId: shipment,
        });
        const slips = await w.world.list(ns + 'query.custom_shipment_lines_stock_slip_list');
        strict_1.default.equal(slips.length, 1, 'Take did not prepare one slip: ' +
            JSON.stringify(slips).slice(0, 2000));
        const slipLines = await w.world.list(ns + 'query.custom_shipment_lines_stock_slip_lines_list');
        strict_1.default.deepEqual(slipLines.map((row) => ({
            quantity: row.values[field('shipment_lines_stock_slip_lines_quantity')],
            unit: row.values[field('shipment_lines_stock_slip_lines_unit')],
        })), [{ quantity: '8.000000000', unit: 'EA' }], 'the slip did not copy the converted quantity');
        await w.confirm('custom_shipment_lines_stock_slip_take', slips[0].recordId);
        strict_1.default.deepEqual((await w.movements(slips[0].recordId)).map((m) => ({
            effect: m.effect,
            unit: m.unit,
            quantity: m.quantity,
        })), [{ effect: 'issue', unit: 'EA', quantity: '-8' }], 'the slip did not take 8 each for two packs of 4');
    });
});
