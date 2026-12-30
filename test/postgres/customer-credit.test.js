"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-225 (estimate 410 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const inventory_posting_error_js_1 = require("../../packages/postgres-provider/src/inventory-posting-error.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const ns = 'northstar.app';
const shipTo = {
    ship_to_name: 'Receiving dock',
    ship_to_street: '100 Industrial Way',
    ship_to_city: 'Calgary',
    ship_to_region: 'AB',
    ship_to_postal_code: 'T2P 0A1',
    ship_to_country: 'Canada',
};
function refusedWith(code, message) {
    return (error) => {
        strict_1.default.ok(error instanceof inventory_posting_error_js_1.InventoryPostingError, `expected ${code}, got ${String(error)}`);
        strict_1.default.equal(error.code, code, String(error));
        if (message)
            strict_1.default.match(error.message, message);
        return true;
    };
}
/** Orders, their flow and the credit figures their pages read, over one fixture. */
function creditKit(fixture, headers = {}) {
    const operate = async (operation, record) => {
        const result = await fixture.invoke(operation, {
            recordId: record.recordId,
            expectedRevision: record.revision,
        });
        strict_1.default.equal(result.outcome, 'succeeded', operation);
        return result.readBack;
    };
    const readParty = () => read('party', fixture.customer, false);
    /** Sets the customer's limit and hold through its governed update. */
    const setCredit = async (patch) => {
        const current = await readParty();
        const result = await fixture.invoke('party_update', {
            recordId: fixture.customer,
            expectedRevision: current.revision,
            patch: Object.fromEntries(Object.entries(patch).map(([name, value]) => [
                `${ns}:field.party_${name}`,
                value,
            ])),
        });
        strict_1.default.equal(result.outcome, 'succeeded');
    };
    /** A draft order of `quantity` EA at 10.00, taxed 5%: 10.50 each. */
    const draft = async (quantity, currency = 'CAD', price = '10') => {
        const header = await fixture.create('sales_order', {
            customer_party_id: fixture.customer,
            order_date: new Date().toISOString(),
            requested_date: null,
            currency,
            notes: null,
            ...shipTo,
        });
        const line = await fixture.create('sales_order_line', {
            item_id: fixture.item,
            unit_id: 'EA',
            line_number: '1',
            ordered_quantity: quantity,
            // A price is required (LOOP-1); '' states the total as unknowable by
            // leaving the line's frozen tax rate unstated instead.
            unit_price: price === '' ? '10' : price,
            list_price: price === '' ? '10' : price,
            discount_percent: null,
            tax_code_id: fixture.taxCode,
            tax_rate_percent: price === '' ? null : '5',
        }, { order: header.recordId });
        return { header, line };
    };
    const confirm = (order) => operate('sales_order_release', order.header);
    async function read(local, recordId, scoped = true) {
        const result = await fixture.app.runtime.entry.run({ headers }, (view) => {
            const definition = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, `${ns}:query.${local}_get`);
            return fixture.app.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: definition.queryId,
                arguments: {
                    recordId,
                    includeArchived: false,
                    ...(scoped
                        ? {
                            [definition.legalEntityScope.operand.parameterId]: fixture.scope,
                        }
                        : {}),
                },
            });
        });
        strict_1.default.equal(result.outcome, 'exact', `${local} ${recordId}`);
        return result.records[0];
    }
    /** What a page states of the customer's credit. */
    const credit = (record) => Object.fromEntries([
        'customer_credit_limit',
        'customer_open_balance',
        'customer_on_order',
        'customer_available_credit',
        'customer_credit_status',
    ].map((name) => [
        name.replace('customer_', ''),
        record.values[`${ns}:metric.${name}`] ?? null,
    ]));
    const orderCredit = async (orderId) => credit(await read('commercial_order', orderId));
    const customerCredit = async () => credit(await read('party_credit', fixture.customer, false));
    const ship = async (order, quantity) => {
        const reservation = await operate('reservation_reserve', await fixture.create('reservation', {
            number: (0, node_crypto_1.randomUUID)(),
            state: `${ns}:option.reservation_state_draft`,
            item_id: fixture.item,
            location_id: fixture.location,
            quantity,
            unit_id: 'EA',
            reason: 'Credit proof',
        }, { order_line: order.line.recordId }));
        const shipment = await fixture.create('shipment', {
            state: `${ns}:option.shipment_state_draft`,
            kind: `${ns}:option.shipment_kind_initial`,
            effective_at: new Date().toISOString(),
            location_id: fixture.location,
            external_reference: null,
            reason_code: 'SHIP',
            reason_narrative: 'Credit proof',
            carrier: 'Purolator',
            shipping_reference_kind: `${ns}:option.shipment_shipping_reference_kind_tracking`,
            shipping_reference: (0, node_crypto_1.randomUUID)(),
            ...shipTo,
        }, { order: order.header.recordId });
        await fixture.create('shipment_line', {
            line_number: '1',
            item_id: fixture.item,
            quantity,
            unit_id: 'EA',
            reversal_of_movement_id: null,
        }, {
            shipment: shipment.recordId,
            order_line: order.line.recordId,
            reservation: reservation.recordId,
        });
        return operate('shipment_post', shipment);
    };
    const invoice = async (orderId) => operate('customer_invoice_post', await fixture.create('customer_invoice', {
        state: `${ns}:option.customer_invoice_state_draft`,
        invoice_date: new Date().toISOString(),
    }, { order: orderId }));
    const pay = async (invoiceId, amount) => operate('customer_payment_post', await fixture.create('customer_payment', {
        state: `${ns}:option.customer_payment_state_draft`,
        payment_date: new Date().toISOString(),
        amount,
        method: `${ns}:option.customer_payment_method_cash`,
        reference: null,
    }, { invoice: invoiceId }));
    const state = async (orderId) => String((await read('sales_order', orderId)).values[`${ns}:derived_state_field.machine.sales_order_lifecycle`]).split(':state.')[1];
    return {
        read,
        setCredit,
        draft,
        confirm,
        orderCredit,
        customerCredit,
        ship,
        invoice,
        pay,
        state,
    };
}
(0, node_test_1.default)('credit control: a customer on hold or over its limit has no order confirmed; payments free headroom; both pages state the figures', { timeout: 480_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const kit = creditKit(fixture);
        // The CAD item price supplies the ten-dollar basis for the credit cases.
        const item = await kit.read('item', fixture.item, false);
        const priced = await fixture.invoke('item_update', {
            recordId: fixture.item,
            expectedRevision: item.revision,
            patch: { [`${ns}:field.item_price_cad`]: '10' },
        });
        strict_1.default.equal(priced.outcome, 'succeeded');
        // No limit: the customer's orders confirm as before, and both pages
        // say so.
        strict_1.default.deepEqual(await kit.customerCredit(), {
            credit_limit: null,
            open_balance: '0.00',
            on_order: '0.00',
            available_credit: null,
            credit_status: 'No limit',
        });
        // A limit of 100.00 in the customer's currency (CAD).
        await kit.setCredit({ credit_limit: '100' });
        const a = await kit.draft('4'); // 42.00
        strict_1.default.deepEqual(await kit.orderCredit(a.header.recordId), {
            credit_limit: '100.00',
            open_balance: '0.00',
            on_order: '0.00',
            available_credit: '100.00',
            credit_status: 'Within limit',
        });
        await kit.confirm(a);
        strict_1.default.equal(await kit.state(a.header.recordId), 'sales_order_released');
        // 42.00 confirmed and not invoiced, plus 63.00, is over by 5.00.
        const b = await kit.draft('6'); // 63.00
        await strict_1.default.rejects(kit.confirm(b), refusedWith('CREDIT_LIMIT_EXCEEDED', /by 5\.00 CAD/u));
        strict_1.default.equal(await kit.state(b.header.recordId), 'sales_order_draft');
        strict_1.default.deepEqual(await kit.orderCredit(b.header.recordId), {
            credit_limit: '100.00',
            open_balance: '0.00',
            on_order: '42.00',
            available_credit: '58.00',
            credit_status: 'Within limit',
        });
        // Shipping and invoicing half of A moves 21.00 from on order to the
        // open balance; paying it frees the headroom B needs.
        await kit.ship(a, '2');
        const invoiceA = await kit.invoice(a.header.recordId);
        strict_1.default.deepEqual(await kit.customerCredit(), {
            credit_limit: '100.00',
            open_balance: '21.00',
            on_order: '21.00',
            available_credit: '58.00',
            credit_status: 'Within limit',
        });
        await strict_1.default.rejects(kit.confirm(b), refusedWith('CREDIT_LIMIT_EXCEEDED', /by 5\.00 CAD/u));
        await kit.pay(invoiceA.recordId, '21');
        await kit.confirm(b);
        strict_1.default.deepEqual(await kit.orderCredit(b.header.recordId), {
            credit_limit: '100.00',
            open_balance: '0.00',
            on_order: '84.00',
            available_credit: '16.00',
            credit_status: 'Within limit',
        });
        // A hold refuses any confirmation, whatever the headroom; releasing
        // it lets the order through.
        await kit.setCredit({ credit_hold: true });
        const c = await kit.draft('1'); // 10.50
        await strict_1.default.rejects(kit.confirm(c), refusedWith('CREDIT_HOLD'));
        strict_1.default.equal((await kit.orderCredit(c.header.recordId)).credit_status, 'On hold');
        await kit.setCredit({ credit_hold: false });
        await kit.confirm(c);
        // The limit is in CAD; nothing is converted, so a USD order is refused
        // by name rather than compared.
        const usd = await kit.draft('1', 'USD');
        await strict_1.default.rejects(kit.confirm(usd), refusedWith('CREDIT_CURRENCY_MISMATCH', /in CAD/u));
        strict_1.default.equal((await kit.orderCredit(usd.header.recordId)).credit_status, 'Limit in another currency');
        // An order whose total cannot be stated is not checked as zero.
        const unpriced = await kit.draft('1', 'CAD', '');
        await strict_1.default.rejects(kit.confirm(unpriced), refusedWith('CREDIT_EXPOSURE_UNSTATED'));
        // Two orders that fit alone but not together: confirmed at once,
        // exactly one is (the customer's lock serializes them). Headroom is
        // 100 - (21 + 63 + 10.50) = 5.50.
        const one = await kit.draft('0.5'); // 5.25
        const two = await kit.draft('0.5'); // 5.25
        const outcomes = await Promise.allSettled([
            kit.confirm(one),
            kit.confirm(two),
        ]);
        strict_1.default.deepEqual(outcomes.map((outcome) => outcome.status).sort(), [
            'fulfilled',
            'rejected',
        ]);
        const rejected = outcomes.find((outcome) => outcome.status === 'rejected');
        strict_1.default.ok(refusedWith('CREDIT_LIMIT_EXCEEDED')(rejected.reason));
        // A limit of zero sets none.
        await kit.setCredit({ credit_limit: '0' });
        await kit.confirm(await kit.draft('50'));
        strict_1.default.equal((await kit.customerCredit()).credit_status, 'No limit');
    });
});
(0, node_test_1.default)('a denied invoice dependency preserves the visible credit limit and hold', async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const { app, pool } = fixture;
        const { tenantId, environmentId } = app.runtime.identity;
        const headers = { cookie: 'northstar-demo-actor=buyer' };
        const kit = creditKit(fixture, headers);
        await kit.setCredit({ credit_limit: '50000', credit_hold: true });
        const visible = {
            credit_limit: '50000.00',
            open_balance: '0.00',
            on_order: '0.00',
            available_credit: '50000.00',
            credit_status: 'On hold',
        };
        strict_1.default.deepEqual(await kit.customerCredit(), visible);
        const { permissionId } = await app.runtime.entry.run({ headers }, (view) => (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, `${ns}:query.customer_invoice_list`));
        const removed = await pool.query(`DELETE FROM platform.current_policy_permission_grants
        WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3`, [tenantId, environmentId, permissionId]);
        strict_1.default.ok(removed.rowCount);
        strict_1.default.deepEqual(await kit.customerCredit(), {
            ...visible,
            open_balance: null,
            on_order: null,
            available_credit: null,
        });
    });
});
(0, node_test_1.default)('tenant-wide customer read with a restricted company list withholds credit figures', async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const { app, pool, scope, customer } = fixture;
        const headers = { cookie: 'northstar-demo-actor=buyer' };
        const kit = creditKit(fixture, headers);
        const { tenantId, environmentId } = app.runtime.identity;
        const other = await fixture.create('legal_entity', {
            code: 'OTHER',
            name: 'Other company',
            status: `${ns}:option.legal_entity_status_active`,
            is_default: false,
        }, {}, false);
        const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
        const invoice = target.entities.find((entity) => entity.entityId === `${ns}:entity.customer_invoice`);
        const column = (name) => (0, fulfillment_js_1.fulfillmentColumn)(invoice, `customer_invoice_${name}`);
        const now = new Date().toISOString();
        const create = async (entity, company, values, relations = {}) => {
            const result = await fixture.invoke(`${entity}_create`, {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: company,
                values: Object.fromEntries(Object.entries(values).map(([key, value]) => [
                    `${ns}:field.${entity}_${key}`,
                    value,
                ])),
                relations,
            });
            strict_1.default.equal(result.outcome, 'succeeded', entity);
            strict_1.default.ok(result.readBack);
            return result.readBack.recordId;
        };
        const draftOrder = (company) => create('sales_order', company, {
            customer_party_id: customer,
            order_date: now,
            currency: 'CAD',
            ...shipTo,
        });
        const seedOpenInvoice = async (company, balance) => {
            const order = await draftOrder(company);
            const id = await create('customer_invoice', company, {
                state: `${ns}:option.customer_invoice_state_draft`,
                invoice_date: now,
            }, { [`${ns}:relation.customer_invoice_order`]: order });
            // Seed the stored posted figures. This proof exercises the credit read,
            // so it needs no shipment, stock reservation, or invoice posting.
            const seeded = await pool.query(`UPDATE ${(0, fulfillment_js_1.fulfillmentTable)(invoice)}
            SET ${column('state')} = $5, ${column('customer_party_id')} = $6,
                ${column('currency')} = 'CAD', ${column('total')} = $7,
                ${column('balance')} = $7
          WHERE tenant_id = $1 AND environment_id = $2
            AND ${invoice.legalEntity.column} = $3
            AND ${invoice.recordIdentity.column} = $4`, [
                tenantId,
                environmentId,
                company,
                id,
                `${ns}:option.customer_invoice_state_open`,
                customer,
                balance,
            ]);
            strict_1.default.equal(seeded.rowCount, 1);
        };
        await seedOpenInvoice(scope, '5000');
        await seedOpenInvoice(other.recordId, '80000');
        const ownOrder = await draftOrder(scope);
        await kit.setCredit({ credit_limit: '50000' });
        const full = {
            credit_limit: '50000.00',
            open_balance: '85000.00',
            on_order: '0.00',
            available_credit: '-35000.00',
            credit_status: 'Over limit',
        };
        strict_1.default.deepEqual(await kit.customerCredit(), full);
        strict_1.default.deepEqual(await kit.orderCredit(ownOrder), full);
        const principalId = await app.runtime.entry.run({ headers }, (view) => view.principalId);
        const scoped = await pool.query(`UPDATE platform.current_policy_memberships SET legal_entity_id = $4
        WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3
          AND revoked_at IS NULL`, [tenantId, environmentId, principalId, scope]);
        strict_1.default.ok(scoped.rowCount);
        const role = (0, node_crypto_1.randomUUID)();
        await pool.query(`INSERT INTO platform.current_policy_roles
         (tenant_id, environment_id, role_id, role_key)
       VALUES ($1, $2, $3, 'credit-customer-reader')`, [tenantId, environmentId, role]);
        await pool.query(`INSERT INTO platform.current_policy_permission_grants
         (tenant_id, environment_id, role_id, permission_id, resource_id)
       VALUES ($1, $2, $3, $4, $5)`, [
            tenantId,
            environmentId,
            role,
            `${ns}:permission.party_read`,
            `${ns}:entity.party`,
        ]);
        await pool.query(`INSERT INTO platform.current_policy_memberships
         (tenant_id, environment_id, membership_id, principal_id, role_id)
       VALUES ($1, $2, $3, $4, $5)`, [tenantId, environmentId, (0, node_crypto_1.randomUUID)(), principalId, role]);
        const withheld = {
            credit_limit: null,
            open_balance: null,
            on_order: null,
            available_credit: null,
            credit_status: null,
        };
        strict_1.default.deepEqual(await kit.customerCredit(), withheld, 'customer credit figures');
        strict_1.default.deepEqual(await kit.orderCredit(ownOrder), withheld, 'order credit figures');
    });
});
