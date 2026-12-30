"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withOrderEntryFixture = withOrderEntryFixture;
const require_order_approval_js_1 = require("./require-order-approval.js");
const close_fixture_app_js_1 = require("./close-fixture-app.js");
const inventory_valuation_fixture_js_1 = require("./inventory-valuation-fixture.js");
const node_crypto_1 = require("node:crypto");
const node_child_process_1 = require("node:child_process");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_readline_1 = require("node:readline");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const postgres_js_1 = require("./postgres.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const governed_storage_target_js_1 = require("./governed-storage-target.js");
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
/**
 * Masters, authorized development identity and opening stock only. Orders are
 * browser-created. `distributor` adds master volume only -- enough parties and
 * products that a picker's first page cannot show them all.
 */
async function withOrderEntryFixture(run, seedProfile = 'demo', 
/**
 * Extra parties named "Paging match NNN", created through the governed
 * create, so a picker's bounded lookup can be judged against more matches
 * than it displays. Masters only; zero by default.
 */
lookupVolume = 0, 
/**
 * Prerequisite Sales orders for judging a List (views, counts, paging, sort,
 * search by customer name, export), created through the governed create,
 * release and cancel operations after the no-orders assertion. The order a
 * browser proof is about is still created in the browser; zero by default.
 */
orderVolume = 0, 
/** A compiled release to serve instead of the checked-in one. */
compiledApplication, purchaseOrdersRequireApproval = false, postgresOptions, 
/** Scripted models of the assistant, for a chat on the served pages. */
models = {}) {
    await (0, postgres_js_1.withEphemeralPostgres)('order-entry', async ({ connection, containerName, pool }) => {
        const app = await (0, composition_root_js_1.startComposedApplication)({
            ...models,
            ...(compiledApplication === undefined ? {} : { compiledApplication }),
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            port: 0,
            seedProfile,
            tenantSlug: 'order-entry',
        });
        (0, close_fixture_app_js_1.trackFixtureRequests)(app.server);
        try {
            if (purchaseOrdersRequireApproval)
                await (0, require_order_approval_js_1.requireOrderApproval)({
                    ...(compiledApplication === undefined
                        ? {}
                        : { compiledApplication }),
                    databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
                    tenantSlug: 'order-entry',
                });
            await run({
                ...(await seed(app, pool, lookupVolume, orderVolume)),
                containerName,
            });
        }
        finally {
            await (0, close_fixture_app_js_1.closeFixtureApp)(app, 'order-entry');
        }
    }, 
    // Every caller installs the whole release lineage, so every caller gets the
    // lineage volume (batch 247: the default 256 MB filled, sqlstate 53100).
    { ...postgres_js_1.LINEAGE_INSTALL_VOLUME, ...postgresOptions });
}
async function seed(app, pool, lookupVolume = 0, orderVolume = 0) {
    const ns = 'northstar.app';
    const scope = composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
    const customer = '71000000-0000-4000-8000-000000000001';
    const item = '71000000-0000-4000-8000-000000000011';
    const location = '71000000-0000-4000-8000-000000000021';
    const invoke = (local, input, key = (0, node_crypto_1.randomUUID)(), actor = 'buyer') => app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, (view) => {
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
        }, app.runtime.operationMediation.issueInvocation(view, 'UI'));
    });
    const create = async (local, values, relations = {}, scoped = true, recordId = (0, node_crypto_1.randomUUID)(), companyId = scope) => {
        const result = await invoke(`${local}_create`, {
            recordId,
            ...(scoped ? { legalEntityId: companyId } : {}),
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
            throw new Error('Fixture create withheld');
        return result.readBack;
    };
    for (const kind of ['customer', 'supplier'])
        await create('party_role', { kind: `${ns}:option.${kind}`, status: `${ns}:option.active` }, { party: customer }, false);
    for (let index = 1; index <= lookupVolume; index++)
        await create('party', {
            number: `PM-${String(index).padStart(3, '0')}`,
            name: `Paging match ${String(index).padStart(3, '0')}`,
        }, {}, false);
    // Ruling E: the demo customer carries order defaults -- a salesperson, Net
    // 30, CAD and a default ship-to from its address book -- so choosing it in
    // the editor fills them, and Confirm finds a complete ship-to.
    const salesperson = await create('party', {
        number: 'SP-TEST',
        name: 'Morgan Lee',
        contact_summary: 'Salesperson · morgan@rain-distribution.example',
    }, {}, false);
    await create('party_role', { kind: `${ns}:option.salesperson`, status: `${ns}:option.active` }, { party: salesperson.recordId }, false);
    const shipToAddress = await create('party_address', {
        label: 'Main delivery',
        recipient: 'Alpine receiving',
        street: '100 Industrial Way',
        city: 'Calgary',
        region: 'AB',
        postal_code: 'T2P 0A1',
        country: 'Canada',
    }, { party: customer }, false);
    // Ruling B: a fixed-rate tax code the customer's orders are taxed by, and
    // the product's selling price in each order currency.
    const taxCode = await create('tax_code', { code: 'GST-AB', name: 'GST 5% (Alberta)', rate_percent: '5' }, {}, false);
    const priced = await invoke('item_update', {
        recordId: item,
        expectedRevision: 1,
        patch: {
            // Exact decimals are canonical: no trailing zeros.
            [`${ns}:field.item_price_cad`]: '12.5',
            [`${ns}:field.item_price_usd`]: '9.25',
            [`${ns}:field.item_price_eur`]: '8.5',
        },
    });
    strict_1.default.equal(priced.outcome, 'succeeded');
    const defaulted = await invoke('party_update', {
        recordId: customer,
        expectedRevision: 1,
        patch: {
            [`${ns}:field.party_default_tax_code_id`]: taxCode.recordId,
            [`${ns}:field.party_default_currency`]: `${ns}:option.party_default_currency_cad`,
            [`${ns}:field.party_payment_terms`]: `${ns}:option.party_payment_terms_net_30`,
            [`${ns}:field.party_default_salesperson_party_id`]: salesperson.recordId,
            [`${ns}:field.party_default_ship_to_address_id`]: shipToAddress.recordId,
        },
    });
    strict_1.default.equal(defaulted.outcome, 'succeeded');
    /** A complete ship-to, which Confirm requires (ruling E). */
    const shipTo = {
        ship_to_name: 'Receiving dock',
        ship_to_street: '100 Industrial Way',
        ship_to_city: 'Calgary',
        ship_to_region: 'AB',
        ship_to_postal_code: 'T2P 0A1',
        ship_to_country: 'Canada',
    };
    const now = new Date().toISOString();
    /**
     * A stock document as the editor saves one (INVENTORY-PARITY): the server
     * numbers it, and it is a draft naming itself as its posting source, with
     * when and by whom it was recorded.
     */
    const stockDocument = (values, recordId = (0, node_crypto_1.randomUUID)()) => create('inventory_transaction', {
        ...values,
        actor_id: 'order-entry-fixture',
        recorded_at: new Date().toISOString(),
        source_id: recordId,
        source_type: 'inventoryTransaction',
        state: `${ns}:option.inventory_transaction_state_draft`,
    }, {}, true, recordId);
    const stock = await stockDocument({
        effective_at: now,
        reason_code: 'SETUP',
        reason_narrative: 'Isolated opening stock',
        type: `${ns}:option.inventory_transaction_type_adjustment`,
    });
    await create('inventory_transaction_line', {
        from_location_id: null,
        to_location_id: location,
        item_id: item,
        line_number: '1',
        quantity: '10',
        unit_id: 'EA',
    }, { transaction: stock.recordId });
    await invoke('inventory_transaction_post', {
        recordId: stock.recordId,
        expectedRevision: stock.revision,
    });
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const entity = (local) => target.entities.find((value) => value.entityId === `${ns}:entity.${local}`);
    const stored = async (local) => {
        const definition = entity(local);
        const { rows } = await pool.query(`SELECT * FROM ${(0, fulfillment_js_1.fulfillmentTable)(definition)} WHERE tenant_id=$1 AND environment_id=$2${definition.legalEntity ? ` AND ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)(definition.legalEntity.column)}=$3` : ''}`, [
            app.runtime.identity.tenantId,
            app.runtime.identity.environmentId,
            ...(definition.legalEntity ? [scope] : []),
        ]);
        return rows;
    };
    const stockSnapshot = async () => ({
        movement: await stored('inventory_movement'),
        balance: await stored('posted_stock_balance'),
    });
    const initialStock = await stockSnapshot();
    // The shipped application has neither; only the frozen design does.
    for (const order of ['sales_order', 'purchase_order'])
        if (target.entities.some((one) => one.entityId === `${ns}:entity.${order}`))
            strict_1.default.equal((await stored(order)).length, 0);
    const listOrders = await createListOrders(orderVolume);
    async function createListOrders(count) {
        if (count === 0)
            return [];
        const kind = entity('party_role').columns.find((column) => column.canonicalFieldId.endsWith('party_role_kind')).physicalName;
        const partyColumn = target.relations.find((relation) => relation.relationId === `${ns}:relation.party_role_party`).relationColumn.physicalName;
        const customers = [
            ...new Set((await stored('party_role'))
                .filter((row) => row[kind] === `${ns}:option.customer`)
                .map((row) => String(row[partyColumn]))),
        ].sort();
        const created = [];
        for (let index = 1; index <= count; index++) {
            const day = new Date(Date.UTC(2026, 8, 1 + (index % 27), 12));
            const order = await create('sales_order', {
                customer_party_id: customers[index % customers.length],
                order_date: day.toISOString(),
                requested_date: new Date(day.getTime() + 21 * 86_400_000).toISOString(),
                currency: index % 5 === 0 ? 'EUR' : index % 4 === 0 ? 'USD' : 'CAD',
                notes: null,
                ...shipTo,
            });
            if (index % 3 === 0)
                await invoke('sales_order_release', {
                    recordId: order.recordId,
                    expectedRevision: order.revision,
                });
            else if (index % 7 === 0)
                await invoke('sales_order_draft_cancel', {
                    recordId: order.recordId,
                    expectedRevision: order.revision,
                });
            created.push(order.recordId);
        }
        return created;
    }
    let catalogConflict = null;
    const measure = async (phase, orderId, purchaseId, subject) => {
        if (phase === 'deny' || phase === 'allow') {
            // One named permission, revoked or restored for the development role, so
            // a browser proof can observe a refusal and then the same flow succeeding.
            strict_1.default.match(subject ?? '', /^[a-z_]+$/);
            const changed = await pool.query(`UPDATE platform.current_policy_permission_grants
            SET revoked_at=${phase === 'deny' ? 'transaction_timestamp()' : 'NULL'}
          WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3
            AND revoked_at IS ${phase === 'deny' ? 'NULL' : 'NOT NULL'}
          RETURNING permission_id`, [
                app.runtime.identity.tenantId,
                app.runtime.identity.environmentId,
                `${ns}:permission.${subject}`,
            ]);
            strict_1.default.ok(changed.rows.length > 0);
            return { phase, subject, changed: changed.rows.length, observed: true };
        }
        if (phase === 'masters') {
            // Stored masters named exactly `subject`, with the roles attached to them.
            const named = async (local, field) => (await stored(local)).filter((row) => row[(0, fulfillment_js_1.fulfillmentColumn)(entity(local), field)] === subject);
            const parties = await named('party', 'party_name');
            const relation = target.relations.find((value) => value.relationId === `${ns}:relation.party_role_party`).relationColumn.physicalName;
            const ids = new Set(parties.map((row) => row.record_id));
            const roles = (await stored('party_role')).filter((row) => ids.has(row[relation]));
            return {
                phase,
                subject,
                parties: parties.length,
                roles: roles.map((row) => String(row[(0, fulfillment_js_1.fulfillmentColumn)(entity('party_role'), 'party_role_kind')])),
                items: (await named('item', 'item_name')).length,
                observed: true,
            };
        }
        if (phase === 'catalog_setup') {
            const now = new Date().toISOString();
            // Order numbers are assigned by the server on create.
            const order = () => create('sales_order', {
                customer_party_id: customer,
                order_date: now,
                requested_date: now,
                currency: 'CAD',
                notes: 'Catalog real-path fixture',
                ...shipTo,
            });
            catalogConflict = await order();
            const locked = await order();
            const released = await invoke('sales_order_release', {
                recordId: locked.recordId,
                expectedRevision: locked.revision,
            });
            strict_1.default.equal(released.outcome, 'succeeded');
            return {
                phase,
                conflictId: catalogConflict.recordId,
                lockedId: locked.recordId,
                scope,
                observed: true,
            };
        }
        if (phase === 'catalog_advance') {
            strict_1.default.ok(catalogConflict);
            strict_1.default.equal(orderId, catalogConflict.recordId);
            const changed = await invoke('sales_order_update', {
                recordId: catalogConflict.recordId,
                expectedRevision: catalogConflict.revision,
                patch: {
                    [`${ns}:field.sales_order_notes`]: 'Changed after the browser opened its draft',
                },
            });
            strict_1.default.equal(changed.outcome, 'succeeded');
            return { phase, orderId, observed: true };
        }
        if (phase === 'revoke_sales_read') {
            const revoked = await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=transaction_timestamp()
         WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND resource_id=$4 AND revoked_at IS NULL
         RETURNING permission_id, revoked_at`, [
                app.runtime.identity.tenantId,
                app.runtime.identity.environmentId,
                `${ns}:permission.sales_order_read`,
                `${ns}:entity.sales_order`,
            ]);
            strict_1.default.ok(revoked.rows.length > 0);
            strict_1.default.ok(revoked.rows.every((row) => row.revoked_at !== null));
            return { phase, revokedCount: revoked.rows.length, observed: true };
        }
        if (phase === 'expected_receipts') {
            // PURCHASING-PARITY: released purchase orders with something still to
            // arrive -- one late -- beside a fully received order and a draft, for
            // the Expected receipts List. Dates are relative to today (UTC).
            const today = new Date();
            const midnight = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
            const at = (days) => new Date(midnight + days * 86_400_000 + 12 * 3_600_000).toISOString();
            const purchase = async (expected, lines, release = true) => {
                const created = await create('purchase_order', {
                    supplier_party_id: customer,
                    order_date: at(-30),
                    expected_date: expected,
                    currency: 'CAD',
                    notes: null,
                });
                const made = [];
                for (const [index, [ordered]] of lines.entries())
                    made.push(await create('purchase_order_line', {
                        line_number: String(index + 1),
                        item_id: item,
                        ordered_quantity: ordered,
                        unit_price: null,
                    }, { order: created.recordId }));
                if (release) {
                    const released = await invoke('purchase_order_release', {
                        recordId: created.recordId,
                        expectedRevision: created.revision,
                    });
                    strict_1.default.equal(released.outcome, 'succeeded');
                    for (const [index, [, quantity]] of lines.entries()) {
                        if (quantity === '0')
                            continue;
                        const receipt = await create('goods_receipt', {
                            state: `${ns}:option.goods_receipt_state_draft`,
                            kind: `${ns}:option.goods_receipt_kind_initial`,
                            effective_at: new Date().toISOString(),
                            location_id: location,
                            reason_code: 'RECEIVE',
                            reason_narrative: 'Expected receipts delivery',
                        }, { order: created.recordId });
                        await create('goods_receipt_line', {
                            line_number: '1',
                            item_id: item,
                            quantity,
                            unit_id: 'EA',
                            cost_status: `${ns}:option.goods_receipt_line_cost_status_absent`,
                            unit_cost: null,
                            currency: null,
                            reversal_of_movement_id: null,
                        }, { receipt: receipt.recordId, order_line: made[index].recordId });
                        const posted = await invoke('goods_receipt_post', {
                            recordId: receipt.recordId,
                            expectedRevision: receipt.revision,
                        });
                        strict_1.default.equal(posted.outcome, 'succeeded');
                    }
                }
                return {
                    expected,
                    number: String(created.values[`${ns}:field.purchase_order_number`]),
                    recordId: created.recordId,
                };
            };
            return {
                phase,
                late: await purchase(at(-4), [
                    ['10', '4'],
                    ['5', '0'],
                ]),
                future: await purchase(at(10), [['6', '0']]),
                complete: await purchase(at(-2), [['3', '3']]),
                draft: await purchase(at(-3), [['7', '0']], false),
                observed: true,
            };
        }
        if (phase === 'valuation')
            return {
                phase,
                ...(await (0, inventory_valuation_fixture_js_1.seedInventoryValuation)({
                    invoke,
                    create,
                    scope,
                    item,
                    location,
                    customer,
                })),
                observed: true,
            };
        if (phase === 'valuation-shipped')
            return {
                phase,
                ...(await (0, inventory_valuation_fixture_js_1.seedInventoryShipmentValuation)({
                    invoke,
                    create,
                    scope,
                    item,
                    location,
                    customer,
                })),
                observed: true,
            };
        if (phase === 'valuation-landed')
            return {
                phase,
                ...(await (0, inventory_valuation_fixture_js_1.seedInventoryLandedValuation)({
                    invoke,
                    create,
                    scope,
                    item,
                    location,
                    customer,
                })),
                observed: true,
            };
        if (phase === 'approval_order') {
            const header = await create('purchase_order', {
                supplier_party_id: customer,
                order_date: new Date().toISOString(),
                expected_date: null,
                currency: 'CAD',
                notes: null,
            });
            const secondItem = '71000000-0000-4000-8000-000000000012';
            const nameColumn = (0, fulfillment_js_1.fulfillmentColumn)(entity('item'), 'item_name');
            const secondItemName = (await stored('item')).find((row) => row.record_id === secondItem)[nameColumn];
            const lineIds = [];
            for (const [index, itemId] of [item, secondItem].entries()) {
                const line = await create('purchase_order_line', {
                    line_number: String(index + 1),
                    item_id: itemId,
                    ordered_quantity: '5',
                    unit_price: '12.5',
                }, { order: header.recordId });
                lineIds.push(line.recordId);
            }
            return {
                phase,
                recordId: header.recordId,
                number: String(header.values[`${ns}:field.purchase_order_number`]),
                lineIds,
                companyName: (await stored('legal_entity')).find((row) => row.record_id === scope)[(0, fulfillment_js_1.fulfillmentColumn)(entity('legal_entity'), 'legal_entity_name')],
                secondItemName,
            };
        }
        if (phase === 'approval_receive') {
            const [order, orderLine] = subject.split(',');
            const line = (await stored('purchase_order_line')).find((row) => row.record_id === orderLine);
            const itemId = String(line[(0, fulfillment_js_1.fulfillmentColumn)(entity('purchase_order_line'), 'purchase_order_line_item_id')]);
            const receivedItem = (await stored('item')).find((row) => row.record_id === itemId);
            const unit = String(receivedItem[(0, fulfillment_js_1.fulfillmentColumn)(entity('item'), 'item_base_unit')]);
            const receipt = await create('goods_receipt', {
                state: `${ns}:option.goods_receipt_state_draft`,
                kind: `${ns}:option.goods_receipt_kind_initial`,
                effective_at: new Date().toISOString(),
                location_id: location,
                reason_code: 'RECEIVE',
                reason_narrative: 'Receive two units before a proposed reduction',
            }, { order: order });
            await create('goods_receipt_line', {
                line_number: '1',
                item_id: itemId,
                quantity: '2',
                unit_id: unit,
                cost_status: `${ns}:option.goods_receipt_line_cost_status_absent`,
                unit_cost: null,
                currency: null,
                reversal_of_movement_id: null,
            }, { receipt: receipt.recordId, order_line: orderLine });
            const result = await invoke('goods_receipt_post', {
                recordId: receipt.recordId,
                expectedRevision: receipt.revision,
            });
            strict_1.default.equal(result.outcome, 'succeeded');
            return { phase };
        }
        if (phase === 'price_lists') {
            // SALES-EXTRAS: a CAD price list, WHOLESALE (priority 10), pricing the
            // demo item from 1 at 11.00 and from 10 at 9.50, assigned to the demo
            // customer; a lower-priority RETAIL list beside it is not reached.
            const list = async (code, priority, breaks) => {
                const created = await create('price_list', {
                    code,
                    name: `${code.charAt(0)}${code.slice(1).toLowerCase()} prices`,
                    currency: 'CAD',
                    priority,
                    status: `${ns}:option.price_list_status_active`,
                }, {}, false);
                for (const [minimum, price] of breaks)
                    await create('price_list_entry', { item_id: item, minimum_quantity: minimum, unit_price: price }, { price_list: created.recordId }, false);
                await create('price_list_assignment', { party_id: customer }, { price_list: created.recordId }, false);
                return created.recordId;
            };
            const wholesale = await list('WHOLESALE', '10', [
                ['1', '11'],
                ['10', '9.5'],
            ]);
            await list('RETAIL', '1', [['1', '12']]);
            return { phase, code: 'WHOLESALE', recordId: wholesale, observed: true };
        }
        if (phase === 'credit_order') {
            // SALES-EXTRAS: a draft sales order for the demo customer of 4 EA at
            // 12.50, taxed 5% -- 52.50 -- with a complete ship-to, for a browser
            // proof to confirm against the customer's credit hold and limit.
            const order = await create('sales_order', {
                customer_party_id: customer,
                order_date: new Date().toISOString(),
                requested_date: null,
                currency: 'CAD',
                notes: null,
                ...shipTo,
            });
            await create('sales_order_line', {
                item_id: item,
                unit_id: 'EA',
                line_number: '1',
                ordered_quantity: '4',
                unit_price: '12.5',
                list_price: '12.5',
                discount_percent: null,
                tax_code_id: taxCode.recordId,
                tax_rate_percent: '5',
            }, { order: order.recordId });
            return {
                phase,
                number: String(order.values[`${ns}:field.sales_order_number`]),
                recordId: order.recordId,
                customer,
                scope,
                observed: true,
            };
        }
        if (phase === 'counter_order') {
            // SALES-EXTRAS: a draft sales order for the demo customer of two lines
            // of the demo item, 3 and 2 EA at 12.50 untaxed -- 62.50 -- with a
            // complete ship-to, for a browser proof to sell at the counter.
            const order = await create('sales_order', {
                customer_party_id: customer,
                order_date: new Date().toISOString(),
                requested_date: null,
                currency: 'CAD',
                notes: null,
                ...shipTo,
            });
            for (const [index, quantity] of ['3', '2'].entries())
                await create('sales_order_line', {
                    item_id: item,
                    unit_id: 'EA',
                    line_number: String(index + 1),
                    ordered_quantity: quantity,
                    unit_price: '12.5',
                    list_price: '12.5',
                    discount_percent: null,
                    tax_code_id: null,
                    tax_rate_percent: null,
                }, { order: order.recordId });
            return {
                phase,
                number: String(order.values[`${ns}:field.sales_order_number`]),
                recordId: order.recordId,
                location,
                scope,
                observed: true,
            };
        }
        if (phase === 'payables') {
            // PAYABLES: a released, priced purchase order at Net 30 with freight
            // and a fee, two of its three units received, for a browser proof to
            // bill, pay and credit.
            const created = await create('purchase_order', {
                supplier_party_id: customer,
                order_date: new Date().toISOString(),
                expected_date: null,
                currency: 'CAD',
                notes: null,
                payment_terms: `${ns}:option.purchase_order_payment_terms_net_30`,
                freight_amount: '25',
                freight_tax_code_id: taxCode.recordId,
                freight_tax_rate_percent: '5',
                other_fee_amount: '10',
                other_fee_tax_code_id: null,
                other_fee_tax_rate_percent: null,
            });
            const line = await create('purchase_order_line', {
                line_number: '1',
                item_id: item,
                ordered_quantity: '3',
                unit_price: '12.5',
                discount_percent: '10',
                tax_code_id: taxCode.recordId,
                tax_rate_percent: '5',
            }, { order: created.recordId });
            const released = await invoke('purchase_order_release', {
                recordId: created.recordId,
                expectedRevision: created.revision,
            });
            strict_1.default.equal(released.outcome, 'succeeded');
            const receipt = await create('goods_receipt', {
                state: `${ns}:option.goods_receipt_state_draft`,
                kind: `${ns}:option.goods_receipt_kind_initial`,
                effective_at: new Date().toISOString(),
                location_id: location,
                reason_code: 'RECEIVE',
                reason_narrative: 'Payables delivery',
            }, { order: created.recordId });
            await create('goods_receipt_line', {
                line_number: '1',
                item_id: item,
                quantity: '2',
                unit_id: 'EA',
                cost_status: `${ns}:option.goods_receipt_line_cost_status_absent`,
                unit_cost: null,
                currency: null,
                reversal_of_movement_id: null,
            }, { receipt: receipt.recordId, order_line: line.recordId });
            const posted = await invoke('goods_receipt_post', {
                recordId: receipt.recordId,
                expectedRevision: receipt.revision,
            });
            strict_1.default.equal(posted.outcome, 'succeeded');
            return {
                phase,
                number: String(created.values[`${ns}:field.purchase_order_number`]),
                recordId: created.recordId,
                observed: true,
            };
        }
        if (phase === 'order_lists') {
            // ORDER-PARITY: a confirmed sales order with part of one line shipped
            // and a draft beside it; a released purchase order with priced lines and
            // part of one received, and one received in full -- for the order Lists'
            // Ordered/Shipped/Received/Open columns, their work tabs, row actions and
            // the purchase order total. Everything goes through the governed
            // operations, as the order pages' own Tasks do.
            const now = new Date().toISOString();
            const number = (record, local) => String(record.values[`${ns}:field.${local}_number`]);
            const salesOrder = async (quantities) => {
                const order = await create('sales_order', {
                    customer_party_id: customer,
                    order_date: now,
                    requested_date: now,
                    currency: 'CAD',
                    notes: null,
                    ...shipTo,
                });
                const lines = [];
                for (const [index, quantity] of quantities.entries())
                    lines.push(await create('sales_order_line', {
                        item_id: item,
                        line_number: String(index + 1),
                        ordered_quantity: quantity,
                        unit_id: 'EA',
                        unit_price: '12.5',
                    }, { order: order.recordId }));
                return { order, lines };
            };
            const shipping = await salesOrder(['5', '3']);
            const confirmed = await invoke('sales_order_release', {
                recordId: shipping.order.recordId,
                expectedRevision: shipping.order.revision,
            });
            strict_1.default.equal(confirmed.outcome, 'succeeded');
            const reservation = await create('reservation', {
                item_id: item,
                location_id: location,
                number: `RSV-${(0, node_crypto_1.randomUUID)()}`,
                quantity: '4',
                reason: 'Order Lists fixture',
                state: `${ns}:option.reservation_state_draft`,
                unit_id: 'EA',
            }, { order_line: shipping.lines[0].recordId });
            const reserved = await invoke('reservation_reserve', {
                recordId: reservation.recordId,
                expectedRevision: reservation.revision,
            });
            strict_1.default.equal(reserved.outcome, 'succeeded');
            const shipment = await create('shipment', {
                carrier: 'Northline Freight',
                shipping_reference_kind: `${ns}:option.shipment_shipping_reference_kind_tracking`,
                shipping_reference: 'TRK-ORDER-LISTS',
                state: `${ns}:option.shipment_state_draft`,
                kind: `${ns}:option.shipment_kind_initial`,
                effective_at: now,
                location_id: location,
                external_reference: null,
                reason_code: 'SHIP',
                reason_narrative: 'Order Lists fixture',
                ...shipTo,
            }, { order: shipping.order.recordId });
            await create('shipment_line', {
                line_number: '1',
                item_id: item,
                quantity: '3',
                unit_id: 'EA',
                reversal_of_movement_id: null,
            }, {
                shipment: shipment.recordId,
                order_line: shipping.lines[0].recordId,
                reservation: reservation.recordId,
            });
            const shipped = await invoke('shipment_post', {
                recordId: shipment.recordId,
                expectedRevision: shipment.revision,
            });
            strict_1.default.equal(shipped.outcome, 'succeeded');
            const drafted = await salesOrder(['2']);
            const purchase = async (lines) => {
                const order = await create('purchase_order', {
                    supplier_party_id: customer,
                    order_date: now,
                    expected_date: null,
                    currency: 'CAD',
                    notes: null,
                });
                const made = [];
                for (const [index, [ordered, price]] of lines.entries())
                    made.push(await create('purchase_order_line', {
                        line_number: String(index + 1),
                        item_id: item,
                        ordered_quantity: ordered,
                        unit_price: price,
                    }, { order: order.recordId }));
                const released = await invoke('purchase_order_release', {
                    recordId: order.recordId,
                    expectedRevision: order.revision,
                });
                strict_1.default.equal(released.outcome, 'succeeded');
                for (const [index, [, , quantity]] of lines.entries()) {
                    if (quantity === '0')
                        continue;
                    const receipt = await create('goods_receipt', {
                        state: `${ns}:option.goods_receipt_state_draft`,
                        kind: `${ns}:option.goods_receipt_kind_initial`,
                        effective_at: new Date().toISOString(),
                        location_id: location,
                        reason_code: 'RECEIVE',
                        reason_narrative: 'Order Lists fixture',
                    }, { order: order.recordId });
                    await create('goods_receipt_line', {
                        line_number: '1',
                        item_id: item,
                        quantity,
                        unit_id: 'EA',
                        cost_status: `${ns}:option.goods_receipt_line_cost_status_absent`,
                        unit_cost: null,
                        currency: null,
                        reversal_of_movement_id: null,
                    }, { receipt: receipt.recordId, order_line: made[index].recordId });
                    const posted = await invoke('goods_receipt_post', {
                        recordId: receipt.recordId,
                        expectedRevision: receipt.revision,
                    });
                    strict_1.default.equal(posted.outcome, 'succeeded');
                }
                return order;
            };
            // 10 × 2.50 + 5 × 1.20, untaxed and with no charges: 31.00.
            const receiving = await purchase([
                ['10', '2.5', '4'],
                ['5', '1.2', '0'],
            ]);
            // 3 × 4.00 = 12.00, all of it received.
            const complete = await purchase([['3', '4', '3']]);
            return {
                phase,
                sales: {
                    shipping: {
                        number: number(shipping.order, 'sales_order'),
                        recordId: shipping.order.recordId,
                    },
                    draft: {
                        number: number(drafted.order, 'sales_order'),
                        recordId: drafted.order.recordId,
                    },
                },
                purchases: {
                    receiving: {
                        number: number(receiving, 'purchase_order'),
                        recordId: receiving.recordId,
                        total: '31.00',
                    },
                    complete: {
                        number: number(complete, 'purchase_order'),
                        recordId: complete.recordId,
                        total: '12.00',
                    },
                },
                observed: true,
            };
        }
        if (phase === 'order_pages') {
            // ORDER-PARITY increment B: a purchase order a truck delivers (three
            // lines, nothing received yet, received into the fixture's location);
            // one whose two lines arrived on one posted receipt, to reverse; a
            // confirmed sales order asking for more than free stock, one line with a
            // reservation of its own, beside an order reserving stock elsewhere; and
            // the invoice of a shipped order. Everything goes through the governed
            // operations, as the order pages' own Tasks do.
            const now = new Date().toISOString();
            const number = (record, local) => String(record.values[`${ns}:field.${local}_number`]);
            const purchase = async (quantities) => {
                const order = await create('purchase_order', {
                    supplier_party_id: customer,
                    order_date: now,
                    expected_date: null,
                    currency: 'CAD',
                    notes: null,
                    receiving_location_id: location,
                });
                const lines = [];
                for (const [index, ordered] of quantities.entries())
                    lines.push(await create('purchase_order_line', {
                        line_number: String(index + 1),
                        item_id: item,
                        ordered_quantity: ordered,
                        unit_price: '2.5',
                    }, { order: order.recordId }));
                const released = await invoke('purchase_order_release', {
                    recordId: order.recordId,
                    expectedRevision: order.revision,
                });
                strict_1.default.equal(released.outcome, 'succeeded');
                return { order, lines };
            };
            const truck = await purchase(['5', '2', '4']);
            const delivered = await purchase(['6', '3']);
            const receipt = await create('goods_receipt', {
                state: `${ns}:option.goods_receipt_state_draft`,
                kind: `${ns}:option.goods_receipt_kind_initial`,
                effective_at: new Date().toISOString(),
                location_id: location,
                reason_code: 'RECEIVE',
                reason_narrative: 'Order pages fixture',
            }, { order: delivered.order.recordId });
            const receiptLines = [];
            for (const [index, [quantity, known]] of [
                ['4', true],
                ['3', false],
            ].entries())
                receiptLines.push(await create('goods_receipt_line', {
                    line_number: String(index + 1),
                    item_id: item,
                    quantity,
                    unit_id: 'EA',
                    cost_status: `${ns}:option.goods_receipt_line_cost_status_${known ? 'known' : 'absent'}`,
                    unit_cost: known ? '2.5' : null,
                    currency: known ? 'CAD' : null,
                    reversal_of_movement_id: null,
                }, {
                    receipt: receipt.recordId,
                    order_line: delivered.lines[index].recordId,
                }));
            const posted = await invoke('goods_receipt_post', {
                recordId: receipt.recordId,
                expectedRevision: receipt.revision,
            });
            strict_1.default.equal(posted.outcome, 'succeeded');
            const salesOrder = async (quantities) => {
                const order = await create('sales_order', {
                    customer_party_id: customer,
                    order_date: now,
                    requested_date: now,
                    currency: 'CAD',
                    notes: null,
                    ...shipTo,
                });
                const lines = [];
                for (const [index, quantity] of quantities.entries())
                    lines.push(await create('sales_order_line', {
                        item_id: item,
                        line_number: String(index + 1),
                        ordered_quantity: quantity,
                        unit_id: 'EA',
                        unit_price: '12.5',
                    }, { order: order.recordId }));
                const confirmed = await invoke('sales_order_release', {
                    recordId: order.recordId,
                    expectedRevision: order.revision,
                });
                strict_1.default.equal(confirmed.outcome, 'succeeded');
                return { order, lines };
            };
            const reserve = async (line, quantity) => {
                const reservation = await create('reservation', {
                    item_id: item,
                    location_id: location,
                    number: `RSV-${(0, node_crypto_1.randomUUID)()}`,
                    quantity,
                    reason: 'Order pages fixture',
                    state: `${ns}:option.reservation_state_draft`,
                    unit_id: 'EA',
                }, { order_line: line.recordId });
                const reserved = await invoke('reservation_reserve', {
                    recordId: reservation.recordId,
                    expectedRevision: reservation.revision,
                });
                strict_1.default.equal(reserved.outcome, 'succeeded');
                return reservation;
            };
            // Stock reserved for another order is not free for this one.
            const elsewhere = await salesOrder(['4']);
            await reserve(elsewhere.lines[0], '4');
            // The invoice of a shipped order: 2 reserved, shipped and invoiced.
            const billed = await salesOrder(['2']);
            const billing = await reserve(billed.lines[0], '2');
            const shipment = await create('shipment', {
                carrier: 'Northline Freight',
                shipping_reference_kind: `${ns}:option.shipment_shipping_reference_kind_tracking`,
                shipping_reference: 'TRK-ORDER-PAGES',
                state: `${ns}:option.shipment_state_draft`,
                kind: `${ns}:option.shipment_kind_initial`,
                effective_at: now,
                location_id: location,
                external_reference: null,
                reason_code: 'SHIP',
                reason_narrative: 'Order pages fixture',
                ...shipTo,
            }, { order: billed.order.recordId });
            await create('shipment_line', {
                line_number: '1',
                item_id: item,
                quantity: '2',
                unit_id: 'EA',
                reversal_of_movement_id: null,
            }, {
                shipment: shipment.recordId,
                order_line: billed.lines[0].recordId,
                reservation: billing.recordId,
            });
            const shipped = await invoke('shipment_post', {
                recordId: shipment.recordId,
                expectedRevision: shipment.revision,
            });
            strict_1.default.equal(shipped.outcome, 'succeeded');
            const invoice = await create('customer_invoice', {
                state: `${ns}:option.customer_invoice_state_draft`,
                invoice_date: now,
            }, { order: billed.order.recordId });
            const invoiced = await invoke('customer_invoice_post', {
                recordId: invoice.recordId,
                expectedRevision: invoice.revision,
            });
            strict_1.default.equal(invoiced.outcome, 'succeeded');
            // Asking for more than is free: 12 (3 of them reserved) and 9. On hand
            // is the opening 10 and the 7 received, less the 2 shipped; 4 are held
            // elsewhere and 3 by this order, so 8 are free: line 1 is 1 short and
            // line 2 all 9, until the receipt is reversed.
            const short = await salesOrder(['12', '9']);
            await reserve(short.lines[0], '3');
            const lineIds = (lines) => lines.map((line) => line.recordId);
            return {
                phase,
                truck: {
                    number: number(truck.order, 'purchase_order'),
                    recordId: truck.order.recordId,
                    lines: lineIds(truck.lines),
                },
                delivered: {
                    number: number(delivered.order, 'purchase_order'),
                    recordId: delivered.order.recordId,
                    lines: lineIds(delivered.lines),
                    receipt: {
                        number: number(receipt, 'goods_receipt'),
                        recordId: receipt.recordId,
                        lines: lineIds(receiptLines),
                    },
                },
                short: {
                    number: number(short.order, 'sales_order'),
                    recordId: short.order.recordId,
                    lines: lineIds(short.lines),
                },
                invoice: {
                    number: number(invoice, 'customer_invoice'),
                    recordId: invoice.recordId,
                    order: {
                        number: number(billed.order, 'sales_order'),
                        recordId: billed.order.recordId,
                    },
                },
                location,
                scope,
                observed: true,
            };
        }
        if (phase === 'item_stock') {
            // INVENTORY-PARITY: Field notebook's stock moves at two locations. The
            // opening 10 at CAL-WH, 6 more at VAN-WH, a receipt of 5 and a shipment
            // of 2 against a reservation of 3 at CAL-WH, each through its governed
            // operation. Its page then shows CAL-WH 13 / 1 / 12 and VAN-WH 6 / 0 / 6.
            const overflow = '71000000-0000-4000-8000-000000000023';
            const at = () => new Date().toISOString();
            const done = async (local, recordId, revision) => strict_1.default.equal((await invoke(local, { recordId, expectedRevision: revision }))
                .outcome, 'succeeded');
            const adjustment = await stockDocument({
                effective_at: at(),
                reason_code: 'SETUP',
                reason_narrative: 'Item page overflow stock',
                type: `${ns}:option.inventory_transaction_type_adjustment`,
            });
            await create('inventory_transaction_line', {
                from_location_id: null,
                to_location_id: overflow,
                item_id: item,
                line_number: '1',
                quantity: '6',
                unit_id: 'EA',
            }, { transaction: adjustment.recordId });
            await done('inventory_transaction_post', adjustment.recordId, adjustment.revision);
            // Receive 5 at CAL-WH on a confirmed purchase order.
            const purchase = await create('purchase_order', {
                supplier_party_id: customer,
                order_date: at(),
                expected_date: at(),
                currency: 'CAD',
                notes: null,
            });
            const purchaseLine = await create('purchase_order_line', {
                line_number: '1',
                item_id: item,
                ordered_quantity: '5',
                unit_price: null,
            }, { order: purchase.recordId });
            await done('purchase_order_release', purchase.recordId, purchase.revision);
            const receipt = await create('goods_receipt', {
                state: `${ns}:option.goods_receipt_state_draft`,
                kind: `${ns}:option.goods_receipt_kind_initial`,
                effective_at: at(),
                location_id: location,
                reason_code: 'RECEIVE',
                reason_narrative: 'Item page receipt',
            }, { order: purchase.recordId });
            await create('goods_receipt_line', {
                line_number: '1',
                item_id: item,
                quantity: '5',
                unit_id: 'EA',
                cost_status: `${ns}:option.goods_receipt_line_cost_status_absent`,
                unit_cost: null,
                currency: null,
                reversal_of_movement_id: null,
            }, { receipt: receipt.recordId, order_line: purchaseLine.recordId });
            await done('goods_receipt_post', receipt.recordId, receipt.revision);
            // Reserve 3 at CAL-WH on a confirmed sales order, then ship 2 of them.
            const order = await create('sales_order', {
                customer_party_id: customer,
                order_date: at(),
                requested_date: at(),
                currency: 'CAD',
                notes: 'Item page order',
                ...shipTo,
            });
            const orderLine = await create('sales_order_line', {
                item_id: item,
                line_number: '1',
                ordered_quantity: '5',
                unit_id: 'EA',
                unit_price: '12.5',
            }, { order: order.recordId });
            await done('sales_order_release', order.recordId, order.revision);
            const reservation = await create('reservation', {
                item_id: item,
                location_id: location,
                number: `RSV-${(0, node_crypto_1.randomUUID)()}`,
                quantity: '3',
                reason: 'Item page reservation',
                state: `${ns}:option.reservation_state_draft`,
                unit_id: 'EA',
            }, { order_line: orderLine.recordId });
            await done('reservation_reserve', reservation.recordId, reservation.revision);
            const shipment = await create('shipment', {
                effective_at: at(),
                external_reference: (0, node_crypto_1.randomUUID)(),
                kind: `${ns}:option.shipment_kind_initial`,
                location_id: location,
                reason_code: 'SHIP',
                reason_narrative: 'Item page shipment',
                state: `${ns}:option.shipment_state_draft`,
                ...shipTo,
            }, { order: order.recordId });
            await create('shipment_line', {
                item_id: item,
                line_number: '1',
                quantity: '2',
                reversal_of_movement_id: null,
                unit_id: 'EA',
            }, {
                order_line: orderLine.recordId,
                reservation: reservation.recordId,
                shipment: shipment.recordId,
            });
            await done('shipment_post', shipment.recordId, shipment.revision);
            // The server-assigned numbers, for a scan to open each document by
            // (WAREHOUSE-MODE).
            const number = (record, local) => String(record.values[`${ns}:field.${local}_number`]);
            return {
                phase,
                itemId: item,
                main: location,
                overflow,
                shipmentId: shipment.recordId,
                numbers: {
                    adjustment: number(adjustment, 'inventory_transaction'),
                    purchase: number(purchase, 'purchase_order'),
                    receipt: number(receipt, 'goods_receipt'),
                    order: number(order, 'sales_order'),
                    shipment: number(shipment, 'shipment'),
                },
                observed: true,
            };
        }
        if (phase === 'replenishment') {
            // REPLENISHMENT: what Stock by item and the Buying worklist add up,
            // each through its governed operation. Field notebook (its opening 10
            // at CAL-WH): a released order from Alpine Office Supply for 8 with 3
            // received, a later released order from Summit Industrial for 4, and a
            // draft for 20 that adds nothing; a confirmed sale of 6 with 4 reserved
            // and 1 shipped, and a draft sale of 50 that adds nothing. Task lamp: a
            // confirmed sale of 3 and no stock. Task lamp and Shipping labels get
            // their levels here; the notebook's are the caller's to set.
            const at = (days = 0) => new Date(Date.now() + days * 86_400_000).toISOString();
            const done = async (local, recordId, revision) => strict_1.default.equal((await invoke(local, { recordId, expectedRevision: revision }))
                .outcome, 'succeeded');
            const pens = '71000000-0000-4000-8000-000000000012';
            const lamp = '71000000-0000-4000-8000-000000000013';
            const labels = '71000000-0000-4000-8000-000000000014';
            const summit = '71000000-0000-4000-8000-000000000004';
            const revision = async (local, recordId) => Number((await stored(local)).find((row) => row.record_id === recordId)
                .revision);
            for (const [recordId, reorderPoint, reorderUpTo] of [
                [lamp, '5', null],
                [labels, '0', '10'],
            ]) {
                const updated = await invoke('item_update', {
                    recordId,
                    expectedRevision: await revision('item', recordId),
                    patch: {
                        [`${ns}:field.item_reorder_point`]: reorderPoint,
                        [`${ns}:field.item_reorder_up_to`]: reorderUpTo,
                        ...(recordId === lamp && {
                            [`${ns}:field.item_price_cad`]: '12.5',
                        }),
                    },
                });
                strict_1.default.equal(updated.outcome, 'succeeded');
            }
            await create('party_role', { kind: `${ns}:option.supplier`, status: `${ns}:option.active` }, { party: summit }, false);
            const purchase = async (supplier, ordered, quantity, received, release = true) => {
                const order = await create('purchase_order', {
                    supplier_party_id: supplier,
                    order_date: ordered,
                    expected_date: at(7),
                    currency: 'CAD',
                    notes: null,
                });
                const line = await create('purchase_order_line', {
                    line_number: '1',
                    item_id: item,
                    ordered_quantity: quantity,
                    unit_price: null,
                }, { order: order.recordId });
                if (!release)
                    return order.recordId;
                await done('purchase_order_release', order.recordId, order.revision);
                if (received === '0')
                    return order.recordId;
                const receipt = await create('goods_receipt', {
                    state: `${ns}:option.goods_receipt_state_draft`,
                    kind: `${ns}:option.goods_receipt_kind_initial`,
                    effective_at: at(),
                    location_id: location,
                    reason_code: 'RECEIVE',
                    reason_narrative: 'Replenishment receipt',
                }, { order: order.recordId });
                await create('goods_receipt_line', {
                    line_number: '1',
                    item_id: item,
                    quantity: received,
                    unit_id: 'EA',
                    cost_status: `${ns}:option.goods_receipt_line_cost_status_absent`,
                    unit_cost: null,
                    currency: null,
                    reversal_of_movement_id: null,
                }, { receipt: receipt.recordId, order_line: line.recordId });
                await done('goods_receipt_post', receipt.recordId, receipt.revision);
                return order.recordId;
            };
            const first = await purchase(customer, at(-10), '8', '3');
            const latest = await purchase(summit, at(-2), '4', '0');
            const draftPurchase = await purchase('71000000-0000-4000-8000-000000000002', at(), '20', '0', false);
            const sale = async (itemId, quantity, release = true) => {
                const order = await create('sales_order', {
                    customer_party_id: customer,
                    order_date: at(),
                    requested_date: at(21),
                    currency: 'CAD',
                    notes: 'Replenishment order',
                    ...shipTo,
                });
                const line = await create('sales_order_line', {
                    item_id: itemId,
                    line_number: '1',
                    ordered_quantity: quantity,
                    unit_id: 'EA',
                    unit_price: '12.5',
                }, { order: order.recordId });
                if (release)
                    await done('sales_order_release', order.recordId, order.revision);
                return { order, line };
            };
            const confirmed = await sale(item, '6');
            const reservation = await create('reservation', {
                item_id: item,
                location_id: location,
                number: `RSV-${(0, node_crypto_1.randomUUID)()}`,
                quantity: '4',
                reason: 'Replenishment reservation',
                state: `${ns}:option.reservation_state_draft`,
                unit_id: 'EA',
            }, { order_line: confirmed.line.recordId });
            await done('reservation_reserve', reservation.recordId, reservation.revision);
            const shipment = await create('shipment', {
                effective_at: at(),
                external_reference: (0, node_crypto_1.randomUUID)(),
                kind: `${ns}:option.shipment_kind_initial`,
                location_id: location,
                reason_code: 'SHIP',
                reason_narrative: 'Replenishment shipment',
                state: `${ns}:option.shipment_state_draft`,
                ...shipTo,
            }, { order: confirmed.order.recordId });
            await create('shipment_line', {
                item_id: item,
                line_number: '1',
                quantity: '1',
                reversal_of_movement_id: null,
                unit_id: 'EA',
            }, {
                order_line: confirmed.line.recordId,
                reservation: reservation.recordId,
                shipment: shipment.recordId,
            });
            await done('shipment_post', shipment.recordId, shipment.revision);
            await sale(item, '50', false);
            await sale(lamp, '3');
            return {
                phase,
                notebook: item,
                pens,
                lamp,
                labels,
                location,
                purchases: { first, latest, draft: draftPurchase },
                observed: true,
            };
        }
        if (phase === 'locations') {
            // LOCATIONS: Field notebook's opening 10 at CAL-WH. A Quality hold
            // location of the quarantine type is created -- usable, its declared
            // default -- and put in quarantine by the update "Change status" makes:
            // the status, its reason and the instant at once. A transfer then moves
            // 4 notebooks into it, and a confirmed sale of 8 notebooks reserves
            // nothing yet; each step through its governed operation. Usable is the
            // 6 left at CAL-WH: the order is short 2.
            const at = () => new Date().toISOString();
            const done = async (local, recordId, revision) => strict_1.default.equal((await invoke(local, { recordId, expectedRevision: revision }))
                .outcome, 'succeeded');
            const hold = await create('location', {
                code: 'QA-HOLD',
                name: 'Quality hold',
                type: `${ns}:option.location_type_quarantine`,
            }, {}, false);
            const quarantined = await invoke('location_update', {
                recordId: hold.recordId,
                expectedRevision: hold.revision,
                patch: {
                    [`${ns}:field.location_status`]: `${ns}:option.location_status_quarantine`,
                    [`${ns}:field.location_status_reason`]: 'Water damage on an inbound pallet',
                    [`${ns}:field.location_status_changed_at`]: at(),
                },
            });
            strict_1.default.equal(quarantined.outcome, 'succeeded');
            const transfer = await stockDocument({
                effective_at: at(),
                reason_code: 'HOLD',
                reason_narrative: 'Held for inspection',
                type: `${ns}:option.inventory_transaction_type_transfer`,
            });
            await create('inventory_transaction_line', {
                from_location_id: location,
                to_location_id: hold.recordId,
                item_id: item,
                line_number: '1',
                quantity: '4',
                unit_id: 'EA',
            }, { transaction: transfer.recordId });
            await done('inventory_transaction_post', transfer.recordId, transfer.revision);
            const order = await create('sales_order', {
                customer_party_id: customer,
                order_date: at(),
                requested_date: at(),
                currency: 'CAD',
                notes: 'Locations order',
                ...shipTo,
            });
            const line = await create('sales_order_line', {
                item_id: item,
                line_number: '1',
                ordered_quantity: '8',
                unit_id: 'EA',
                unit_price: '12.5',
            }, { order: order.recordId });
            await done('sales_order_release', order.recordId, order.revision);
            return {
                phase,
                notebook: item,
                warehouse: location,
                hold: hold.recordId,
                order: order.recordId,
                line: line.recordId,
                observed: true,
            };
        }
        if (phase === 'supply') {
            // SUPPLY-WARNINGS: Field notebook's opening 10 at the warehouse, 20
            // more by adjustment and 4 moved into a quarantined QA-HOLD, then
            // confirmed orders and a draft, each step through its governed
            // operation as the order pages' own Tasks take it:
            // - ELSEWHERE reserves 2 at the warehouse (stock reserved elsewhere);
            // - HELD reserves its 3 in quarantine, covering itself but holding
            //   nothing usable;
            // - PART reserves 3 at the warehouse and ships 2 of them;
            // - SHORT asks for 20 and 10 with 4 of its own reserved;
            // - FINE asks for 5; DRAFT, unconfirmed, for 30.
            // Usable on hand is 24 (30 - 4 - 2 shipped); reservations hold 2 + 1
            // + 4 of it, so 17 are free: SHORT's two lines share them and are 9
            // short, DRAFT 13; nothing else is.
            const at = () => new Date().toISOString();
            const done = async (local, recordId, revision) => strict_1.default.equal((await invoke(local, { recordId, expectedRevision: revision }))
                .outcome, 'succeeded');
            const number = (record) => String(record.values[`${ns}:field.sales_order_number`]);
            const adjustment = await stockDocument({
                effective_at: at(),
                reason_code: 'SETUP',
                reason_narrative: 'Supply warnings stock',
                type: `${ns}:option.inventory_transaction_type_adjustment`,
            });
            await create('inventory_transaction_line', {
                from_location_id: null,
                to_location_id: location,
                item_id: item,
                line_number: '1',
                quantity: '20',
                unit_id: 'EA',
            }, { transaction: adjustment.recordId });
            await done('inventory_transaction_post', adjustment.recordId, adjustment.revision);
            const hold = await create('location', {
                code: 'QA-HOLD',
                name: 'Quality hold',
                type: `${ns}:option.location_type_quarantine`,
            }, {}, false);
            const quarantined = await invoke('location_update', {
                recordId: hold.recordId,
                expectedRevision: hold.revision,
                patch: {
                    [`${ns}:field.location_status`]: `${ns}:option.location_status_quarantine`,
                    [`${ns}:field.location_status_reason`]: 'Held for inspection',
                    [`${ns}:field.location_status_changed_at`]: at(),
                },
            });
            strict_1.default.equal(quarantined.outcome, 'succeeded');
            const transfer = await stockDocument({
                effective_at: at(),
                reason_code: 'HOLD',
                reason_narrative: 'Held for inspection',
                type: `${ns}:option.inventory_transaction_type_transfer`,
            });
            await create('inventory_transaction_line', {
                from_location_id: location,
                to_location_id: hold.recordId,
                item_id: item,
                line_number: '1',
                quantity: '4',
                unit_id: 'EA',
            }, { transaction: transfer.recordId });
            await done('inventory_transaction_post', transfer.recordId, transfer.revision);
            const order = async (quantities, confirm = true) => {
                const created = await create('sales_order', {
                    customer_party_id: customer,
                    order_date: at(),
                    requested_date: at(),
                    currency: 'CAD',
                    notes: null,
                    ...shipTo,
                });
                const lines = [];
                for (const [index, quantity] of quantities.entries())
                    lines.push(await create('sales_order_line', {
                        item_id: item,
                        line_number: String(index + 1),
                        ordered_quantity: quantity,
                        unit_id: 'EA',
                        unit_price: '12.5',
                    }, { order: created.recordId }));
                if (confirm)
                    await done('sales_order_release', created.recordId, created.revision);
                return { order: created, lines };
            };
            const reserve = async (line, quantity, at_location = location) => {
                const reservation = await create('reservation', {
                    item_id: item,
                    location_id: at_location,
                    number: `RSV-${(0, node_crypto_1.randomUUID)()}`,
                    quantity,
                    reason: 'Supply warnings fixture',
                    state: `${ns}:option.reservation_state_draft`,
                    unit_id: 'EA',
                }, { order_line: line.recordId });
                await done('reservation_reserve', reservation.recordId, reservation.revision);
                return reservation;
            };
            const elsewhere = await order(['2']);
            await reserve(elsewhere.lines[0], '2');
            const held = await order(['3']);
            await reserve(held.lines[0], '3', hold.recordId);
            const part = await order(['3']);
            const partReservation = await reserve(part.lines[0], '3');
            const shipment = await create('shipment', {
                carrier: 'Northline Freight',
                shipping_reference_kind: `${ns}:option.shipment_shipping_reference_kind_tracking`,
                shipping_reference: 'TRK-SUPPLY',
                state: `${ns}:option.shipment_state_draft`,
                kind: `${ns}:option.shipment_kind_initial`,
                effective_at: at(),
                location_id: location,
                external_reference: null,
                reason_code: 'SHIP',
                reason_narrative: 'Supply warnings fixture',
                ...shipTo,
            }, { order: part.order.recordId });
            await create('shipment_line', {
                line_number: '1',
                item_id: item,
                quantity: '2',
                unit_id: 'EA',
                reversal_of_movement_id: null,
            }, {
                shipment: shipment.recordId,
                order_line: part.lines[0].recordId,
                reservation: partReservation.recordId,
            });
            await done('shipment_post', shipment.recordId, shipment.revision);
            const short = await order(['20', '10']);
            await reserve(short.lines[0], '4');
            const fine = await order(['5']);
            const draft = await order(['30'], false);
            const seeded = (value) => ({
                number: number(value.order),
                recordId: value.order.recordId,
                lines: value.lines.map((line) => line.recordId),
            });
            return {
                phase,
                item,
                warehouse: location,
                hold: hold.recordId,
                orders: {
                    elsewhere: seeded(elsewhere),
                    held: seeded(held),
                    part: seeded(part),
                    short: seeded(short),
                    fine: seeded(fine),
                    draft: seeded(draft),
                },
                scope,
                observed: true,
            };
        }
        if (phase === 'catalog_extras') {
            // CATALOG-EXTRAS, over the replenishment scenario: the Field notebook
            // known by a barcode and by Alpine's own code, Shipping labels made
            // non-stocked, the Fine-point pen set on the company rule with a level
            // of 50, the company reordering at 40% of an item's level, and a
            // duplicate of the notebook to merge. Each through its governed
            // operation.
            const option = (name) => `${ns}:option.${name}`;
            const pens = '71000000-0000-4000-8000-000000000012';
            const labels = '71000000-0000-4000-8000-000000000014';
            const revision = async (local, recordId) => Number((await stored(local)).find((row) => row.record_id === recordId)
                .revision);
            const alias = (value, kind) => create('item_alias', { value, kind: option(`item_alias_kind_${kind}`) }, { item }, false);
            const barcode = await alias('0012345678905', 'barcode');
            const supplierCode = await alias('ALP-NB-80', 'supplier_code');
            for (const [recordId, patch] of [
                [
                    labels,
                    { inventory_policy: option('item_inventory_policy_non_stocked') },
                ],
                [
                    pens,
                    {
                        reorder_rule: option('item_reorder_rule_company'),
                        reorder_up_to: '50',
                    },
                ],
            ]) {
                const updated = await invoke('item_update', {
                    recordId,
                    expectedRevision: await revision('item', recordId),
                    patch: Object.fromEntries(Object.entries(patch).map(([name, value]) => [
                        `${ns}:field.item_${name}`,
                        value,
                    ])),
                });
                strict_1.default.equal(updated.outcome, 'succeeded');
            }
            const company = await invoke('legal_entity_update', {
                recordId: scope,
                expectedRevision: await revision('legal_entity', scope),
                patch: {
                    [`${ns}:field.legal_entity_reorder_point_percent`]: '40',
                    // The fixture's company has a business's name (LOOK-1 round 2).
                    [`${ns}:field.legal_entity_name`]: 'Foothills Industrial Supply',
                },
            });
            strict_1.default.equal(company.outcome, 'succeeded');
            const duplicate = await create('item', {
                sku: 'OFF-100-DUP',
                name: 'Field notebook (duplicate)',
                description: 'Entered twice by mistake',
                base_unit: 'EA',
            }, {}, false);
            return {
                phase,
                notebook: item,
                pens,
                labels,
                duplicate: duplicate.recordId,
                barcode: barcode.recordId,
                supplierCode: supplierCode.recordId,
                observed: true,
            };
        }
        if (phase === 'second_company') {
            const company = await create('legal_entity', {
                code: 'ENTRY-SECOND',
                name: 'Second company',
                status: `${ns}:option.legal_entity_status_active`,
                is_default: false,
            }, {}, false);
            return { phase, companyId: company.recordId, observed: true };
        }
        if (phase === 'drafts') {
            for (const [local, id] of [
                ['sales_order', orderId],
                ['purchase_order', purchaseId],
            ]) {
                const headers = await stored(local);
                strict_1.default.equal(headers.length, 1);
                strict_1.default.equal(headers[0].record_id, id);
                strict_1.default.equal(headers[0][entity(local).legalEntity.column], scope);
                const lines = await stored(`${local}_line`);
                strict_1.default.equal(lines.length, 2);
                const relation = target.relations.find((value) => value.relationId === `${ns}:relation.${local}_line_order`).relationColumn.physicalName;
                strict_1.default.ok(lines.every((row) => row[relation] === id &&
                    row[entity(`${local}_line`).legalEntity.column] === scope &&
                    row.archived_at === null));
                const values = lines.sort((a, b) => Number(a[(0, fulfillment_js_1.fulfillmentColumn)(entity(`${local}_line`), `${local}_line_line_number`)]) -
                    Number(b[(0, fulfillment_js_1.fulfillmentColumn)(entity(`${local}_line`), `${local}_line_line_number`)]));
                strict_1.default.deepEqual(values.map((row) => [
                    row[(0, fulfillment_js_1.fulfillmentColumn)(entity(`${local}_line`), `${local}_line_item_id`)],
                    String(row[(0, fulfillment_js_1.fulfillmentColumn)(entity(`${local}_line`), `${local}_line_ordered_quantity`)]),
                ]), [
                    [item, '10.000000000000000000'],
                    ['71000000-0000-4000-8000-000000000012', '3.000000000000000000'],
                ]);
            }
            strict_1.default.deepEqual(await stockSnapshot(), initialStock);
        }
        else {
            const expected = phase === 'reserved'
                ? ['10', '8', '2']
                : phase === 'shipped'
                    ? ['5', '3', '2']
                    : phase === 'released'
                        ? ['5', '0', '5']
                        : phase === 'received'
                            ? ['7', '0', '7']
                            : null;
            strict_1.default.ok(expected, 'Unknown measurement phase');
            const balance = await stored('posted_stock_balance');
            const qty = (0, fulfillment_js_1.fulfillmentColumn)(entity('posted_stock_balance'), 'posted_stock_balance_posted_quantity');
            strict_1.default.equal(Number(balance[0][qty]), Number(expected[0]));
            // Read through the accepted projection; no reconciliation/healing is invoked.
            const reservations = await stored('reservation_balance');
            strict_1.default.equal(reservations.length, 1);
            strict_1.default.equal(reservations[0][(0, fulfillment_js_1.fulfillmentColumn)(entity('reservation_balance'), 'reservation_balance_unit_id')], 'EA');
            const reserved = Number(reservations[0][(0, fulfillment_js_1.fulfillmentColumn)(entity('reservation_balance'), 'reservation_balance_remaining_quantity')]);
            strict_1.default.equal(reserved, Number(expected[1]));
            strict_1.default.equal(Number(balance[0][qty]) - reserved, Number(expected[2]));
            if (phase === 'released' || phase === 'received') {
                const packed = await stored('shipment_line');
                strict_1.default.equal(packed.length, 1);
                strict_1.default.equal(Number(packed[0][(0, fulfillment_js_1.fulfillmentColumn)(entity('shipment_line'), 'shipment_line_quantity')]), 5);
            }
            if (phase === 'received') {
                const received = await stored('goods_receipt_line');
                strict_1.default.equal(received.length, 1);
                strict_1.default.equal(Number(received[0][(0, fulfillment_js_1.fulfillmentColumn)(entity('goods_receipt_line'), 'goods_receipt_line_quantity')]), 2);
                strict_1.default.equal(String(received[0][(0, fulfillment_js_1.fulfillmentColumn)(entity('goods_receipt_line'), 'goods_receipt_line_unit_cost')]), '2.450000000000000000');
                strict_1.default.equal(received[0][(0, fulfillment_js_1.fulfillmentColumn)(entity('goods_receipt_line'), 'goods_receipt_line_currency')], 'CAD');
            }
        }
        return { phase, orderId, purchaseId, observed: true };
    };
    return {
        app,
        pool,
        invoke,
        create,
        scope,
        item,
        location,
        customer,
        listOrders,
        measure,
        taxCode: taxCode.recordId,
    };
}
if (process.argv.includes('--serve')) {
    const sourceRevision = (0, node_child_process_1.execFileSync)('git', ['rev-parse', 'HEAD'], {
        encoding: 'utf8',
    }).trim();
    const sourceHasTrackedChanges = (0, node_child_process_1.execFileSync)('git', ['status', '--porcelain', '--untracked-files=no'], {
        encoding: 'utf8',
    }).trim().length > 0;
    void withOrderEntryFixture(async (fixture) => {
        const served = await fixture.app.runtime.entry.run({ headers: {} }, (view) => ({
            releaseId: view.release.releaseId,
            releaseRoot: view.release.contentHash,
            fence: view.pointer.fence,
        }));
        console.log(`ORDER_ENTRY_SERVING=${JSON.stringify({ sourceRevision, sourceHasTrackedChanges, pid: process.pid, worktree: process.cwd(), ...served })}`);
        console.log(`ORDER_ENTRY_URL=${fixture.app.baseUrl}/?surface=northstar.app%3Asurface.sales_order_list`);
        const input = process.argv.includes('--verify')
            ? (0, node_readline_1.createInterface)({ input: process.stdin })
            : null;
        if (input) {
            input.on('line', (line) => void (async () => {
                const request = JSON.parse(line);
                const observed = await fixture.measure(request.phase, request.orderId, request.purchaseId, request.subject);
                console.log(`ORDER_ENTRY_MEASURED=${JSON.stringify(observed)}`);
            })().catch((error) => {
                console.error(error);
                process.exitCode = 1;
                process.kill(process.pid, 'SIGTERM');
            }));
        }
        await new Promise((resolve) => {
            const stop = () => {
                input?.close();
                process.stdin.destroy();
                resolve();
            };
            process.once('SIGTERM', stop);
            process.once('SIGINT', stop);
        });
    }, process.argv.includes('--distributor') ? 'distributor' : 'demo', Number(process.argv
        .find((value) => value.startsWith('--lookup-volume='))
        ?.slice('--lookup-volume='.length) ?? 0), Number(process.argv
        .find((value) => value.startsWith('--order-volume='))
        ?.slice('--order-volume='.length) ?? 0), undefined, process.argv.includes('--approvals'), process.argv.includes('--lineage-install')
        ? postgres_js_1.LINEAGE_INSTALL_VOLUME
        : undefined);
}
