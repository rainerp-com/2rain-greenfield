"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-475 (estimate 203 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const goods_receipt_js_1 = require("../../packages/postgres-provider/src/goods-receipt.js");
const staff_charge_sources_js_1 = require("../../packages/postgres-provider/src/staff-charge-sources.js");
const inventory_posting_error_js_1 = require("../../packages/postgres-provider/src/inventory-posting-error.js");
const inventory_reconciliation_service_js_1 = require("../../packages/postgres-provider/src/inventory-reconciliation-service.js");
const module_storage_materializer_js_1 = require("../../packages/postgres-provider/src/module-storage-materializer.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const actual_receipt_books_js_1 = require("../helpers/actual-receipt-books.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const stock_books_fixture_js_1 = require("../helpers/stock-books-fixture.js");
const pool_of_one_js_1 = require("../helpers/pool-of-one.js");
const ns = 'northstar.app';
const refused = (code, words) => (error) => {
    strict_1.default.ok(error instanceof inventory_posting_error_js_1.InventoryPostingError && error.code === code, `expected ${code}, got ${String(error)}`);
    if (words)
        strict_1.default.match(error.message, words);
    return true;
};
/** One product, bought, received, billed and sent back over one fixture. */
async function world(f) {
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const binding = (0, goods_receipt_js_1.receiptBinding)(target);
    const scope = [
        f.app.runtime.identity.tenantId,
        f.app.runtime.identity.environmentId,
        f.scope,
    ];
    const item = async () => (await f.create('item', {
        sku: `RET-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
        name: 'Returned notebook',
        description: null,
        base_unit: 'EA',
        price_cad: '25',
    }, {}, false)).recordId;
    const operate = async (operation, record, actor) => {
        const result = await f.invoke(operation, { recordId: record.recordId, expectedRevision: record.revision }, (0, node_crypto_1.randomUUID)(), actor);
        strict_1.default.equal(result.outcome, 'succeeded', operation);
        return result;
    };
    const purchase = async (product, quantity) => {
        const header = await f.create('purchase_order', {
            supplier_party_id: f.customer,
            order_date: new Date().toISOString(),
            expected_date: null,
            currency: 'CAD',
            notes: null,
            payment_terms: `${ns}:option.purchase_order_payment_terms_net_30`,
        });
        const line = await f.create('purchase_order_line', {
            line_number: '1',
            item_id: product,
            ordered_quantity: quantity,
            unit_price: '4',
        }, { order: header.recordId });
        await operate('purchase_order_release', header);
        return { product, order: header.recordId, line: line.recordId };
    };
    const document = async (order, kind, quantity, unitCost, from) => {
        const header = await f.create('goods_receipt', {
            state: `${ns}:option.goods_receipt_state_draft`,
            kind: `${ns}:option.goods_receipt_kind_${kind}`,
            effective_at: new Date().toISOString(),
            location_id: f.location,
            reason_code: kind.toUpperCase(),
            reason_narrative: 'Supplier return proof',
        }, {
            order: order.order,
            ...(from ? { supersedes: from.receipt } : {}),
        });
        await f.create('goods_receipt_line', {
            line_number: '1',
            item_id: order.product,
            quantity,
            unit_id: 'EA',
            cost_status: `${ns}:option.goods_receipt_line_cost_status_known`,
            unit_cost: unitCost,
            currency: 'CAD',
            reversal_of_movement_id: from?.movement ?? null,
        }, { receipt: header.recordId, order_line: order.line });
        return header;
    };
    const m = (name) => (0, goods_receipt_js_1.quoteReceiptIdentifier)((0, goods_receipt_js_1.receiptColumn)(binding.movement, `inventory_movement_${name}`));
    const movements = async (source) => (await f.pool.query(`SELECT record_id::text AS id, trim_scale(${m('quantity_delta')})::text AS quantity, ${m('posting_role')} AS role
           FROM ${(0, goods_receipt_js_1.receiptTable)(binding.movement)}
          WHERE tenant_id=$1 AND environment_id=$2 AND ${(0, goods_receipt_js_1.quoteReceiptIdentifier)(binding.movement.legalEntity.column)}=$3 AND ${m('source_id')}=$4`, [...scope, source])).rows;
    const receive = async (order, quantity, unitCost) => {
        const header = await document(order, 'initial', quantity, unitCost);
        await operate('goods_receipt_post', header);
        const [movement] = await movements(header.recordId);
        return { receipt: header.recordId, movement: movement.id, unitCost };
    };
    /** A return's line states what leaves as a minus, as a correction does. */
    const draftReturn = (order, from, quantity) => document(order, 'supplier_return', `-${quantity}`, from.unitCost, from);
    const sendBack = async (order, from, quantity) => {
        const header = await draftReturn(order, from, quantity);
        await (0, pool_of_one_js_1.onPoolOfOne)('sending goods back', () => operate('goods_receipt_return', header, 'manager'));
        return header.recordId;
    };
    const bill = async (order, total) => {
        const draft = await f.create('vendor_bill', {
            state: `${ns}:option.vendor_bill_state_draft`,
            bill_date: new Date().toISOString(),
            supplier_total: total,
            supplier_invoice_number: null,
        }, { order: order.order });
        return (await operate('vendor_bill_post', draft)).readBack;
    };
    /** What a list, report or assistant total over receipt lines adds up. */
    const linesTotal = async (order) => (await f.pool.query(`SELECT trim_scale(sum(${(0, goods_receipt_js_1.quoteReceiptIdentifier)((0, goods_receipt_js_1.receiptColumn)(binding.line, 'goods_receipt_line_quantity'))}))::text AS quantity
           FROM ${(0, goods_receipt_js_1.receiptTable)(binding.line)}
          WHERE tenant_id=$1 AND environment_id=$2 AND ${(0, goods_receipt_js_1.quoteReceiptIdentifier)(binding.line.legalEntity.column)}=$3 AND archived_at IS NULL
            AND ${(0, goods_receipt_js_1.quoteReceiptIdentifier)((0, goods_receipt_js_1.receiptRelation)(binding, binding.line, 'goods_receipt_line_order_line'))}=$4`, [...scope, order.line])).rows[0].quantity;
    const received = async (order) => (await f.pool.query(`SELECT trim_scale(${(0, goods_receipt_js_1.quoteReceiptIdentifier)((0, goods_receipt_js_1.receiptColumn)(binding.received, 'purchase_order_received_received_quantity'))})::text AS quantity
           FROM ${(0, goods_receipt_js_1.receiptTable)(binding.received)}
          WHERE tenant_id=$1 AND environment_id=$2 AND ${(0, goods_receipt_js_1.quoteReceiptIdentifier)(binding.received.legalEntity.column)}=$3 AND archived_at IS NULL
            AND ${(0, goods_receipt_js_1.quoteReceiptIdentifier)((0, goods_receipt_js_1.receiptRelation)(binding, binding.received, 'purchase_order_received_order_line'))}=$4`, [...scope, order.line])).rows.map((row) => row.quantity);
    const value = async (product) => {
        const read = await f.app.runtime.entry.run({ headers: {} }, (view) => {
            const query = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, `${ns}:query.inventory_value_get`);
            return f.app.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: query.queryId,
                arguments: {
                    recordId: product,
                    includeArchived: false,
                    [query.legalEntityScope.operand.parameterId]: f.scope,
                },
            });
        });
        const values = read.records[0].values;
        return ['on_hand', 'inventory_value'].map((name) => values[`${ns}:metric.${name}`]);
    };
    /** BATCH-254: what a bill's page takes off "left to bill" for a receipt. */
    const wentBack = async (receipt, unit = 'EA') => {
        const [line] = (await f.pool.query(`SELECT record_id::text AS id FROM ${(0, goods_receipt_js_1.receiptTable)(binding.line)}
          WHERE ${(0, goods_receipt_js_1.quoteReceiptIdentifier)((0, goods_receipt_js_1.receiptRelation)(binding, binding.line, 'goods_receipt_line_receipt'))}=$1`, [receipt])).rows;
        return f.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => (0, staff_charge_sources_js_1.goodsSentBack)(f.app.runtime.queryGateway, view, f.scope, { entityId: `${ns}:entity.goods_receipt_line`, recordId: line.id }, unit));
    };
    const take = async (product, quantity) => {
        const taken = (0, node_crypto_1.randomUUID)();
        const out = await f.create('inventory_transaction', {
            actor_id: 'supplier-return-test',
            effective_at: new Date().toISOString(),
            reason_code: 'USED',
            reason_narrative: 'Taken from stock',
            recorded_at: new Date().toISOString(),
            source_id: taken,
            source_type: 'inventoryTransaction',
            state: `${ns}:option.inventory_transaction_state_draft`,
            type: `${ns}:option.inventory_transaction_type_adjustment`,
        }, {}, true, taken);
        await f.create('inventory_transaction_line', {
            from_location_id: f.location,
            to_location_id: null,
            item_id: product,
            line_number: '1',
            quantity: `-${quantity}`,
            unit_id: 'EA',
        }, { transaction: out.recordId });
        await operate('inventory_transaction_post', out);
    };
    /** A page of the application as the manager, read or submitted. */
    const page = async (target, form) => {
        const response = await fetch(target, {
            headers: {
                cookie: 'northstar-demo-actor=manager',
                'content-type': 'application/x-www-form-urlencoded',
            },
            redirect: 'manual',
            ...(form
                ? { method: 'POST', body: new URLSearchParams(form).toString() }
                : {}),
        });
        return { status: response.status, html: await response.text() };
    };
    const pageOf = (surface, query, parameters) => {
        const target = new URL(f.app.baseUrl);
        target.searchParams.set('surface', `${ns}:surface.${surface}`);
        target.searchParams.set(`${ns}:parameter.${query}_legal_entity_scope`, f.scope);
        for (const [name, value] of Object.entries(parameters))
            target.searchParams.set(name, value);
        return target.href;
    };
    const hidden = (html, name) => {
        const value = new RegExp(`name="${name}" value="([^"]+)"`, 'u').exec(html)?.[1];
        strict_1.default.ok(value, `no ${name} in ${html.slice(-3000)}`);
        return value;
    };
    /** The person's own way: select the receipt, type a quantity, review. */
    const returnForm = async (order, from, typed) => {
        const receipts = `${ns}:dataset.purchasing_receipts`;
        const target = pageOf('purchase_order_detail', 'commercial_purchase_order_get', {
            record: order.order,
            dataset: receipts,
            selected: from.receipt,
            [`select:${receipts}`]: from.receipt,
        });
        const action = `${ns}:action.return_to_supplier`;
        const started = await page(target, { compositionAction: action });
        const token = hidden(started.html, 'taskToken');
        const quantity = /name="([^"]*return_to_supplier_quantity[^"]*)"/u.exec(started.html)?.[1];
        strict_1.default.ok(quantity, 'the form asks for no quantity');
        const common = { taskToken: token, compositionAction: action };
        const review = await page(target, {
            ...common,
            taskStage: 'prepare',
            [quantity]: typed,
            [`${ns}:input.return_to_supplier_reason`]: 'Wrong colour',
        });
        return {
            review: review.html,
            confirm: async () => (await page(target, {
                ...common,
                taskStage: 'confirm',
                preparedId: hidden(review.html, 'preparedId'),
            })).html,
        };
    };
    const context = await new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
        tenantId: f.app.runtime.identity.tenantId,
        environmentId: f.app.runtime.identity.environmentId,
        principalId: f.app.runtime.identity.principalId,
    })).enter({ headers: {} });
    const asRole = (user) => new pg_1.default.Pool({ ...f.pool.options, user, max: 2 });
    return {
        target,
        context,
        asRole,
        item,
        operate,
        purchase,
        document,
        movements,
        receive,
        draftReturn,
        sendBack,
        bill,
        received,
        linesTotal,
        value,
        take,
        wentBack,
        page,
        pageOf,
        returnForm,
    };
}
(0, node_test_1.default)('SUPPLIER-RETURN-1: received goods go back to the supplier before they are billed', { timeout: 600_000 }, async (t) => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
        const w = await world(f);
        const invoke = (operation, header, actor) => f.invoke(operation, { recordId: header.recordId, expectedRevision: header.revision }, (0, node_crypto_1.randomUUID)(), actor);
        await t.test('receive 10, return 3, bill 7', async () => {
            const order = await w.purchase(await w.item(), '10');
            const from = await w.receive(order, '10', '4');
            strict_1.default.equal(await w.wentBack(from.receipt), '0');
            const returned = await w.sendBack(order, from, '3');
            strict_1.default.equal(await w.wentBack(from.receipt), '3', 'the goods that went back were not found from their receipt line');
            strict_1.default.equal(await w.wentBack(from.receipt, 'BOX'), null);
            strict_1.default.deepEqual((await w.movements(returned)).map((row) => [row.quantity, row.role]), [['-3', `${ns}:option.inventory_posting_role_supplier_return`]]);
            strict_1.default.deepEqual(await w.received(order), ['7']);
            strict_1.default.deepEqual(await w.value(order.product), ['7', 'CAD 28.00']);
            const billed = await w.bill(order, '28');
            strict_1.default.equal(Number(billed.values[`${ns}:field.vendor_bill_subtotal`]), 28, 'the bill charged for goods that went back');
            await strict_1.default.rejects(w.bill(order, '28'), refused('PAYABLES_NOTHING_TO_BILL'));
            // Seven are left and all seven are billed: an eighth has nowhere to come from.
            await strict_1.default.rejects(w.sendBack(order, from, '1'), refused('SUPPLIER_RETURN_ALREADY_BILLED', /already billed these goods/u), 'billed goods were sent back');
            await strict_1.default.rejects(w.sendBack(order, from, '8'), refused('RECEIPT_QUANTITY_OUT_OF_BOUNDS'));
            strict_1.default.deepEqual(await w.received(order), ['7']);
        });
        await t.test('a return leaves at the cost of its own receipt line', async () => {
            const product = await w.item();
            const cheap = await w.purchase(product, '10');
            const dear = await w.purchase(product, '10');
            await w.receive(cheap, '10', '4');
            const from = await w.receive(dear, '10', '8');
            strict_1.default.deepEqual(await w.value(product), ['20', 'CAD 120.00']);
            await w.sendBack(dear, from, '3');
            // 3 at 8.00 left, not 3 at the 6.00 average.
            strict_1.default.deepEqual(await w.value(product), ['17', 'CAD 96.00'], 'the return did not leave at its receipt line cost');
            await strict_1.default.rejects(w.sendBack(dear, { ...from, unitCost: '5' }, '1'), refused('SUPPLIER_RETURN_INVALID', /cost their receipt line/u), 'a return stated a cost of its own');
        });
        await t.test('never more than the receipt line holds or is on hand', async () => {
            const product = await w.item();
            const order = await w.purchase(product, '10');
            const first = await w.receive(order, '4', '4');
            await w.receive(order, '6', '4');
            await strict_1.default.rejects(w.sendBack(order, first, '5'), refused('SUPPLIER_RETURN_INVALID', /More is being sent back than this receipt line still holds/u), 'one receipt line gave back more than it brought in');
            await w.take(product, '8');
            await strict_1.default.rejects(w.sendBack(order, first, '3'), (error) => error instanceof inventory_posting_error_js_1.InventoryPostingError &&
                /NEGATIVE/u.test(error.code), 'goods that are no longer in stock were sent back');
            await w.sendBack(order, first, '2');
            strict_1.default.deepEqual(await w.received(order), ['8']);
        });
        await t.test('a return is a minus wherever receipt lines are listed or added up', async () => {
            const order = await w.purchase(await w.item(), '10');
            const from = await w.receive(order, '10', '4');
            const form = await w.returnForm(order, from, '3');
            strict_1.default.doesNotMatch(form.review, /data-task-review-notice/u);
            // The person reads the quantity they typed, not a minus.
            strict_1.default.match(form.review, /data-column-label="Quantity to send back"[^>]*>3</u);
            const done = await form.confirm();
            strict_1.default.equal(await w.linesTotal(order), '7', 'a return was added up as goods in');
            strict_1.default.match(done, /Return to supplier: done/u, 'the reviewed return was not posted');
            strict_1.default.deepEqual(await w.received(order), ['7']);
            // Written as goods in by any other way, it does not post.
            const wrong = await w.document(order, 'supplier_return', '1', '4', from);
            await strict_1.default.rejects(invoke('goods_receipt_return', wrong, 'manager'), refused('SUPPLIER_RETURN_INVALID', /quantity as a minus/u));
        });
        await t.test('a return that leaves the value unstated says so first, with both figures', async () => {
            const product = await w.item();
            const cheap = await w.purchase(product, '10');
            const dear = await w.purchase(product, '10');
            await w.receive(cheap, '10', '4');
            const from = await w.receive(dear, '10', '8');
            await w.take(product, '12');
            strict_1.default.deepEqual(await w.value(product), ['8', 'CAD 48.00']);
            // Five leave 8.00 on three units: nothing to say.
            const fine = await w.returnForm(dear, from, '5');
            strict_1.default.doesNotMatch(fine.review, /data-task-review-notice/u);
            const form = await w.returnForm(dear, from, '8');
            const said = /data-task-review-notice><p>([^<]*)</u.exec(form.review)?.[1] ?? '';
            strict_1.default.match(said, /Returned notebook: these goods leave at CAD 64\.00, .* valued at CAD 48\.00\. .*Unstated/u, 'the return hid that the value will be unstated');
            // The same words on the page of a return drafted by hand.
            const draft = await w.draftReturn(dear, from, '8');
            const target = w.pageOf('goods_receipt_detail', 'goods_receipt_get', {
                record: draft.recordId,
            });
            const command = await w.page(target, {
                operationId: `${ns}:operation.goods_receipt_return`,
                recordId: draft.recordId,
                expectedRevision: String(draft.revision),
            });
            strict_1.default.match(command.html, /leave at CAD 64\.00, .* valued at CAD 48\.00/u, 'the drafted return hid that the value will be unstated');
            // Told, not refused: the frozen cost stands.
            const done = await form.confirm();
            strict_1.default.match(done, /Return to supplier: done/u, 'the reviewed return was not posted');
            strict_1.default.deepEqual(await w.value(product), ['0', null]);
        });
        await t.test('only a named grant sends goods back', async () => {
            const order = await w.purchase(await w.item(), '10');
            const from = await w.receive(order, '10', '4');
            const draft = await w.draftReturn(order, from, '2');
            await strict_1.default.rejects(invoke('goods_receipt_return', draft, 'buyer'), (error) => error instanceof Error &&
                error.name === 'SemanticOperationPolicyDeniedError', 'a role with every ordinary permission sent goods back');
            await strict_1.default.rejects(invoke('goods_receipt_post', draft, 'buyer'), refused('SUPPLIER_RETURN_INVALID', /only by Return to supplier/u), 'the right to receive sent goods back');
            const correction = await w.document(order, 'correction', '-2', '4', from);
            await strict_1.default.rejects(invoke('goods_receipt_return', correction, 'manager'), refused('SUPPLIER_RETURN_INVALID', /only a supplier return/u));
            strict_1.default.deepEqual(await w.received(order), ['10']);
        });
        await t.test('a retry posts once and two returns cannot share the same units', async () => {
            const order = await w.purchase(await w.item(), '10');
            const from = await w.receive(order, '10', '4');
            const draft = await w.draftReturn(order, from, '4');
            const key = (0, node_crypto_1.randomUUID)();
            const input = {
                recordId: draft.recordId,
                expectedRevision: draft.revision,
            };
            const posted = await f.invoke('goods_receipt_return', input, key, 'manager');
            const again = await f.invoke('goods_receipt_return', input, key, 'manager');
            strict_1.default.deepEqual(again.trust, posted.trust);
            await f.invoke('goods_receipt_return', input, (0, node_crypto_1.randomUUID)(), 'manager');
            strict_1.default.equal((await w.movements(draft.recordId)).length, 1);
            strict_1.default.deepEqual(await w.received(order), ['6']);
            const [one, two] = [
                await w.draftReturn(order, from, '5'),
                await w.draftReturn(order, from, '5'),
            ];
            const raced = await Promise.allSettled([one, two].map((header) => invoke('goods_receipt_return', header, 'manager')));
            strict_1.default.deepEqual(raced.map((r) => r.status).sort(), [
                'fulfilled',
                'rejected',
            ]);
            strict_1.default.deepEqual(await w.received(order), ['1']);
        });
        await t.test('a bill and a return cannot take the same goods', async () => {
            const order = await w.purchase(await w.item(), '10');
            const from = await w.receive(order, '10', '4');
            const draft = await w.draftReturn(order, from, '3');
            const [billed, returned] = await Promise.allSettled([
                w.bill(order, '40'),
                invoke('goods_receipt_return', draft, 'manager'),
            ]);
            strict_1.default.notEqual(billed.status, returned.status, 'a bill and a return both took the same goods');
            strict_1.default.deepEqual(await w.received(order), [
                billed.status === 'fulfilled' ? '10' : '7',
            ]);
            // Whoever won, once the rest is billed nothing more goes back.
            if (billed.status === 'rejected')
                await w.bill(order, '28');
            await strict_1.default.rejects(w.sendBack(order, from, '1'), refused('SUPPLIER_RETURN_ALREADY_BILLED'), 'a bill and a return both took the same goods');
        });
        await t.test('the received figure rebuilds and reconciles with returns in it', async () => {
            const pools = [
                w.asRole('north_star_module_materializer'),
                w.asRole('north_star_module_runtime'),
                w.asRole('north_star_runtime'),
            ];
            try {
                const order = await w.purchase(await w.item(), '10');
                const from = await w.receive(order, '10', '4');
                await w.sendBack(order, from, '3');
                await new module_storage_materializer_js_1.PostgresModuleStorageMaterializer(pools[0], pools[1]).rebuildReceivedQuantities(w.context);
                strict_1.default.deepEqual(await w.received(order), ['7'], 'the rebuild differs from the live received quantity');
                const report = await new inventory_reconciliation_service_js_1.PostgresInventoryReconciliationService(pools[2], {
                    storageTarget: w.target,
                    aggregateQueryId: `${ns}:query.inventory_movement_on_hand`,
                    aggregateParameterIds: {
                        atTime: `${ns}:parameter.on_hand_at_time`,
                        recordedAtHorizon: `${ns}:parameter.on_hand_recorded_at_horizon`,
                        itemId: `${ns}:parameter.on_hand_item_id`,
                        locationId: `${ns}:parameter.on_hand_location_id`,
                        legalEntityId: `${ns}:parameter.on_hand_legal_entity_id`,
                    },
                }).reconcile(w.context, {
                    legalEntityIds: [f.scope],
                    scopeId: 'supplier-return',
                });
                // Arms with nothing to look at say so; nothing else may be reported.
                strict_1.default.deepEqual(report.findings.filter((finding) => finding.code !== 'SCOPE_OBSERVED_NO_SUBJECTS'), []);
            }
            finally {
                for (const pool of pools)
                    await pool.end();
            }
        });
    });
});
(0, node_test_1.default)('SUPPLIER-RETURN-1: a company that keeps stock in the books refuses a return in plain words', { timeout: 600_000 }, async () => {
    await (0, document_stock_world_js_1.withStockDocuments)(false, async (w) => {
        await (0, actual_receipt_books_js_1.actualReceiptBooks)(w.pool, w.scope);
        const books = (0, stock_books_fixture_js_1.stockReceipts)(w, await w.master('party'));
        const received = await books.receive([{ quantity: '5', unitCost: '4' }], agent_world_js_1.COMPANY);
        const facts = async () => (await w.pool.query('SELECT movement_id FROM platform.inventory_movement_facts WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)', [w.scope.t, w.scope.e, agent_world_js_1.COMPANY])).rows;
        const before = await facts();
        const [source] = (await w.pool.query('SELECT movement_id FROM platform.inventory_movement_facts WHERE source_record_id=$1', [received.receipt])).rows;
        const draft = await books.supplierReturn(received, [
            {
                orderLine: 0,
                movement: source.movement_id,
                quantity: '2',
                unitCost: '4',
            },
        ], agent_world_js_1.COMPANY);
        await strict_1.default.rejects(w.world.invoke('goods_receipt_return', draft), refused('INVENTORY_STOCK_ACCOUNTING_REFUSED', /keeps its stock in the books/u));
        strict_1.default.deepEqual(await facts(), before);
    }, false, 'enrol');
});
