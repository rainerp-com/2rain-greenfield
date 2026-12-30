"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withMetaSalesFixture = withMetaSalesFixture;
require("./use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const close_fixture_app_js_1 = require("./close-fixture-app.js");
const price_demo_notebook_js_1 = require("./price-demo-notebook.js");
const postgres_js_1 = require("./postgres.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
async function withMetaSalesFixture(run) {
    await (0, postgres_js_1.withEphemeralPostgres)('meta-sales', async ({ connection, pool }) => {
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            port: 0,
            tenantSlug: 'meta-sales',
        });
        (0, close_fixture_app_js_1.trackFixtureRequests)(app.server);
        try {
            await (0, price_demo_notebook_js_1.priceDemoNotebook)(app.runtime);
            await run(await seed(app, pool));
        }
        finally {
            await (0, close_fixture_app_js_1.closeFixtureApp)(app, 'meta-sales');
        }
    });
}
async function seed(app, pool) {
    const ns = 'northstar.app';
    const scope = composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
    const item = '71000000-0000-4000-8000-000000000011';
    const location = '71000000-0000-4000-8000-000000000021';
    const customer = '71000000-0000-4000-8000-000000000001';
    const invoke = (local, input, key = (0, node_crypto_1.randomUUID)(), channel = 'UI') => app.runtime.entry.run({ headers: {} }, (view) => {
        const operationId = `${ns}:operation.${local}`;
        const operation = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((value) => value.operationId === operationId);
        return app.runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: key,
            confirmationGrant: operation.confirmation === 'humanRequired'
                ? app.runtime.operationMediation.issueConfirmationGrant(view, operationId, input)
                : null,
        }, app.runtime.operationMediation.issueInvocation(view, channel));
    });
    const create = async (local, values, relations = {}, scoped = true, recordId = (0, node_crypto_1.randomUUID)()) => {
        const result = await invoke(`${local}_create`, {
            recordId,
            ...(scoped ? { legalEntityId: scope } : {}),
            values: Object.fromEntries(Object.entries(values).map(([name, value]) => [
                `${ns}:field.${local}_${name}`,
                value,
            ])),
            relations: Object.fromEntries(Object.entries(relations).map(([name, value]) => [
                `${ns}:relation.${local}_${name}`,
                value,
            ])),
        });
        if (!result.readBack)
            throw new Error('Fixture create has no read-back');
        return result.readBack;
    };
    const now = new Date().toISOString();
    // A stock document as the editor saves one (INVENTORY-PARITY): numbered by
    // the server, a draft naming itself as its posting source.
    const stockId = (0, node_crypto_1.randomUUID)();
    const stock = await create('inventory_transaction', {
        actor_id: 'meta-sales-fixture',
        effective_at: now,
        reason_code: 'SETUP',
        reason_narrative: 'Isolated metadata workspace fixture',
        recorded_at: now,
        source_id: stockId,
        source_type: 'inventoryTransaction',
        state: `${ns}:option.inventory_transaction_state_draft`,
        type: `${ns}:option.inventory_transaction_type_adjustment`,
    }, {}, true, stockId);
    await create('inventory_transaction_line', {
        from_location_id: null,
        item_id: item,
        line_number: '1',
        quantity: '10',
        to_location_id: location,
        unit_id: 'EA',
    }, { transaction: stock.recordId });
    await invoke('inventory_transaction_post', {
        recordId: stock.recordId,
        expectedRevision: stock.revision,
    });
    await create('party_role', {
        kind: `${ns}:option.customer`,
        status: `${ns}:option.active`,
    }, { party: customer }, false);
    const order = await create('sales_order', {
        customer_party_id: customer,
        order_date: now,
        requested_date: now,
        currency: 'CAD',
        notes: 'Metadata-rendered fulfillment',
        // Confirm needs a complete ship-to (ruling E); the shipment copies it.
        ship_to_name: 'Receiving dock',
        ship_to_street: '100 Industrial Way',
        ship_to_city: 'Calgary',
        ship_to_region: 'AB',
        ship_to_postal_code: 'T2P 0A1',
        ship_to_country: 'Canada',
    });
    const line = await create('sales_order_line', {
        line_number: '1',
        item_id: item,
        unit_id: 'EA',
        ordered_quantity: '10',
        unit_price: '12.5',
    }, { order: order.recordId });
    await invoke('sales_order_release', {
        recordId: order.recordId,
        expectedRevision: order.revision,
    });
    const url = new URL(app.baseUrl);
    url.searchParams.set('surface', `${ns}:surface.sales_order_detail`);
    url.searchParams.set('record', order.recordId);
    // The order workspace reads through the commercial order query (its
    // totals), so the scope operand is that query's parameter.
    url.searchParams.set(`${ns}:parameter.commercial_order_get_legal_entity_scope`, scope);
    return {
        app,
        pool,
        invoke,
        create,
        order,
        line,
        url: url.href,
        scope,
        item,
        location,
        customer,
    };
}
if (process.argv.includes('--serve')) {
    void withMetaSalesFixture(async (fixture) => {
        console.log(`META_SALES_URL=${fixture.url}`);
        await new Promise((resolve) => {
            process.once('SIGTERM', () => resolve());
            process.once('SIGINT', () => resolve());
        });
        if (process.argv.includes('--verify')) {
            // Lifecycle receipts use operation IDs; shipment posting is receipted by
            // the accepted kernel under its capability ID, linked to its trust document.
            const expected = [
                'northstar.app:operation.reservation_release',
                'northstar.app:operation.reservation_reserve',
                'northstar.sales:capability.fulfillment',
            ].sort();
            const { rows } = await fixture.pool.query(`SELECT receipt.action_id FROM platform.semantic_operation_receipts receipt
         JOIN platform.trust_business_change_documents document
           ON document.tenant_id=receipt.tenant_id AND document.environment_id=receipt.environment_id
          AND document.change_document_id=receipt.change_document_id
         WHERE receipt.action_id=ANY($1::text[])`, [expected]);
            strict_1.default.deepEqual(rows.map((row) => row.action_id).sort(), expected);
            await fixture.app.runtime.entry.run({ headers: {} }, async (view) => {
                const discovery = view.projections.agent.payload;
                strict_1.default.ok(discovery.queries
                    .find((query) => query.queryId === 'northstar.app:query.sales_order_line_list')
                    ?.fieldIds.includes('northstar.app:metric.shipped'));
                strict_1.default.equal(discovery.operations.find((operation) => operation.operationId ===
                    'northstar.app:operation.reservation_reserve')?.readBackQueryId, 'northstar.app:query.reservation_get');
            });
            const extra = await fixture.create('reservation', {
                number: 'AGENT-PARITY',
                state: 'northstar.app:option.reservation_state_draft',
                item_id: fixture.item,
                location_id: fixture.location,
                quantity: '1',
                unit_id: 'EA',
                reason: 'Agent gateway parity',
            }, { order_line: fixture.line.recordId });
            const key = (0, node_crypto_1.randomUUID)();
            const input = {
                recordId: extra.recordId,
                expectedRevision: extra.revision,
            };
            const reserved = await fixture.invoke('reservation_reserve', input, key, 'AGENT');
            strict_1.default.ok(reserved.readBack);
            const replay = await fixture.invoke('reservation_reserve', input, key, 'AGENT');
            strict_1.default.deepEqual(replay.trust, reserved.trust);
            await fixture.invoke('reservation_release', {
                recordId: extra.recordId,
                expectedRevision: reserved.readBack.revision,
            }, (0, node_crypto_1.randomUUID)(), 'AGENT');
            console.log('META_SALES_VERIFIED');
        }
    });
}
