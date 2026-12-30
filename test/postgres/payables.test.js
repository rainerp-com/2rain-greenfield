"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-32 (estimate 744 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const commercial_amounts_js_1 = require("../../packages/postgres-provider/src/commercial-amounts.js");
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const inventory_posting_error_js_1 = require("../../packages/postgres-provider/src/inventory-posting-error.js");
const payables_capability_executor_js_1 = require("../../packages/postgres-provider/src/payables-capability-executor.js");
const settlement_capability_executor_js_1 = require("../../packages/postgres-provider/src/settlement-capability-executor.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const ns = 'northstar.app';
/** A stored exact decimal as money: `22.500000000000000000` -> `22.50`. */
function money(value) {
    const parsed = (0, commercial_amounts_js_1.parseExact)(value);
    return parsed ? (0, commercial_amounts_js_1.formatCents)((0, commercial_amounts_js_1.toCents)(parsed.units, parsed.scale)) : null;
}
/** A stored exact quantity in its shortest form: `2.000...` -> `2`. */
function quantity(value) {
    const parsed = (0, commercial_amounts_js_1.parseExact)(value);
    if (!parsed)
        return null;
    const scale = 10n ** BigInt(parsed.scale);
    const fraction = (parsed.units % scale)
        .toString()
        .padStart(parsed.scale, '0')
        .replace(/0+$/u, '');
    return `${String(parsed.units / scale)}${fraction ? `.${fraction}` : ''}`;
}
function refusedWith(code) {
    return (error) => error instanceof inventory_posting_error_js_1.InventoryPostingError && error.code === code;
}
/** Purchase orders, their receipts and the payables documents over one fixture. */
function payablesKit(fixture) {
    const value = (record, local, name) => record.values[`${ns}:field.${local}_${name}`];
    const operate = async (operation, record) => {
        const result = await fixture.invoke(operation, {
            recordId: record.recordId,
            expectedRevision: record.revision,
        });
        strict_1.default.equal(result.outcome, 'succeeded', operation);
        return result.readBack;
    };
    /** A purchase order at Net 30 with freight and a fee, released unless not. */
    const purchase = async (lines, release = true, plain = false) => {
        const header = await fixture.create('purchase_order', {
            supplier_party_id: fixture.customer,
            order_date: new Date().toISOString(),
            expected_date: null,
            currency: 'CAD',
            notes: null,
            payment_terms: `${ns}:option.purchase_order_payment_terms_net_30`,
            // Freight taxed at its frozen 5%; an untaxed other fee.
            freight_amount: plain ? null : '25',
            freight_tax_code_id: fixture.taxCode,
            freight_tax_rate_percent: '5',
            other_fee_amount: plain ? null : '10',
            other_fee_tax_code_id: null,
            other_fee_tax_rate_percent: null,
        });
        const created = [];
        for (const [index, line] of lines.entries())
            created.push(await fixture.create('purchase_order_line', {
                line_number: String(index + 1),
                item_id: fixture.item,
                ordered_quantity: line.quantity,
                unit_price: line.cost,
                discount_percent: plain ? null : '10',
                tax_code_id: plain ? null : fixture.taxCode,
                tax_rate_percent: plain ? null : '5',
            }, { order: header.recordId }));
        return {
            header: release
                ? await operate('purchase_order_release', header)
                : header,
            lines: created,
        };
    };
    /** A receipt of one order line, posted; a correction names the original. */
    const receive = async (orderId, orderLineId, received, correcting, receiptCost) => {
        const header = await fixture.create('goods_receipt', {
            state: `${ns}:option.goods_receipt_state_draft`,
            kind: `${ns}:option.goods_receipt_kind_${correcting ? 'correction' : 'initial'}`,
            effective_at: new Date().toISOString(),
            location_id: fixture.location,
            reason_code: correcting ? 'CORRECT' : 'RECEIVE',
            reason_narrative: correcting
                ? 'One unit was not received'
                : 'Payables proof',
        }, {
            order: orderId,
            ...(correcting ? { supersedes: correcting.receiptId } : {}),
        });
        await fixture.create('goods_receipt_line', {
            line_number: '1',
            item_id: fixture.item,
            quantity: received,
            unit_id: 'EA',
            cost_status: `${ns}:option.goods_receipt_line_cost_status_${receiptCost === undefined ? 'absent' : 'known'}`,
            unit_cost: receiptCost ?? null,
            currency: receiptCost === undefined ? null : 'CAD',
            reversal_of_movement_id: correcting?.movementId ?? null,
        }, { receipt: header.recordId, order_line: orderLineId });
        return operate('goods_receipt_post', header);
    };
    const draftBill = (orderId, stated = null, supplierInvoice = null, billDate = new Date().toISOString()) => fixture.create('vendor_bill', {
        state: `${ns}:option.vendor_bill_state_draft`,
        bill_date: billDate,
        supplier_total: stated,
        supplier_invoice_number: supplierInvoice,
    }, { order: orderId });
    const bill = async (orderId, stated = null, supplierInvoice = null) => operate('vendor_bill_post', await draftBill(orderId, stated, supplierInvoice));
    const settle = async (kind, billId, amount) => fixture.invoke(`vendor_${kind}_post`, await (async () => {
        const draft = await fixture.create(`vendor_${kind}`, kind === 'payment'
            ? {
                state: `${ns}:option.vendor_payment_state_draft`,
                payment_date: new Date().toISOString(),
                amount,
                method: `${ns}:option.vendor_payment_method_cheque`,
                reference: `CHQ-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
            }
            : {
                state: `${ns}:option.vendor_credit_state_draft`,
                credit_date: new Date().toISOString(),
                amount,
                reason: 'Short-shipped carton',
            }, { bill: billId });
        return {
            recordId: draft.recordId,
            expectedRevision: draft.revision,
        };
    })());
    const query = async (local, arguments_) => fixture.app.runtime.entry.run({ headers: {} }, (view) => {
        const definition = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, `${ns}:query.${local}`);
        return fixture.app.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: definition.queryId,
            arguments: {
                ...arguments_,
                [definition.legalEntityScope.operand.parameterId]: fixture.scope,
            },
        });
    });
    const reread = async (local, recordId) => (await query(`${local}_get`, { recordId, includeArchived: false }))
        .records[0];
    /** What the order offers to bill (the commercial read model). */
    const toBill = async (orderId) => (await reread('commercial_purchase_order', orderId)).values[`${ns}:metric.order_to_bill`];
    /** The bill's lines, in line order. */
    const billLines = async (billId) => (await query('vendor_bill_line_list', {
        includeArchived: false,
        list: {
            schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
            cursor: null,
            matchMode: 'substring',
            pageSize: 100,
            search: '',
            sort: [],
            relationLabels: [],
            parentScope: {
                relationId: `${ns}:relation.vendor_bill_line_bill`,
                recordId: billId,
            },
        },
    })).records.toSorted((left, right) => Number(value(left, 'vendor_bill_line', 'line_number')) -
        Number(value(right, 'vendor_bill_line', 'line_number')));
    const figures = (record) => Object.fromEntries([
        'subtotal',
        'charges',
        'tax',
        'total',
        'paid_amount',
        'credited_amount',
        'balance',
    ].map((name) => [name, money(value(record, 'vendor_bill', name))]));
    const state = (record, local) => String(value(record, local, 'state')).split(`${local}_state_`)[1];
    /** The stock movement a posted receipt wrote, for a correction to name. */
    const movementOf = async (receiptId) => {
        const binding = (0, fulfillment_js_1.fulfillmentBinding)(await (0, governed_storage_target_js_1.governedStorageTarget)());
        const movement = await fixture.pool.query(`SELECT record_id::text FROM ${(0, fulfillment_js_1.fulfillmentTable)(binding.movement)}
        WHERE tenant_id=$1 AND environment_id=$2
          AND ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)(binding.movement.legalEntity.column)}=$3
          AND ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(binding.movement, 'inventory_movement_source_id'))}=$4`, [
            fixture.app.runtime.identity.tenantId,
            fixture.app.runtime.identity.environmentId,
            fixture.scope,
            receiptId,
        ]);
        strict_1.default.equal(movement.rows.length, 1);
        return movement.rows[0].record_id;
    };
    /**
     * Each order line's three-way match as the purchase-line read model states
     * it on the order page (PY-G).
     */
    const matchOf = async (orderId) => Object.fromEntries((await query('commercial_purchase_order_lines', {
        includeArchived: false,
        list: {
            schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
            cursor: null,
            matchMode: 'substring',
            pageSize: 100,
            search: '',
            sort: [],
            relationLabels: [],
            parentScope: {
                relationId: `${ns}:relation.purchase_order_line_order`,
                recordId: orderId,
            },
        },
    })).records.map((line) => [
        line.recordId,
        {
            received: quantity(line.values[`${ns}:metric.received`]),
            billed: quantity(line.values[`${ns}:metric.billed`]),
            toBill: quantity(line.values[`${ns}:metric.to_bill`]),
            match: line.values[`${ns}:metric.match_status`] ?? null,
        },
    ]));
    /**
     * The same match computed independently, straight from storage: what each
     * line's receiving projection holds, and its lines on bills that count
     * (open, partially paid, paid), compared by this test's own reading of
     * ruling PY-G.
     */
    const independentMatch = async (orderLineIds) => {
        const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
        const entity = (local) => target.entities.find((value) => value.entityId === `${ns}:entity.${local}`);
        const col = (local, field) => (0, fulfillment_js_1.quoteFulfillmentIdentifier)(entity(local).columns.find((column) => column.canonicalFieldId === `${ns}:field.${field}`).physicalName);
        const rel = (relationId) => (0, fulfillment_js_1.quoteFulfillmentIdentifier)(target.relations.find((value) => value.relationId === `${ns}:relation.${relationId}`).relationColumn.physicalName);
        const table = (local) => (0, fulfillment_js_1.fulfillmentTable)(entity(local));
        const scope = [
            fixture.app.runtime.identity.tenantId,
            fixture.app.runtime.identity.environmentId,
            fixture.scope,
        ];
        const received = await fixture.pool.query(`SELECT ${rel('purchase_order_received_order_line')}::text AS line,
              sum(${col('purchase_order_received', 'purchase_order_received_received_quantity')})::text AS q
         FROM ${table('purchase_order_received')}
        WHERE tenant_id=$1 AND environment_id=$2
          AND ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)(entity('purchase_order_received').legalEntity.column)}=$3
          AND archived_at IS NULL
          AND ${rel('purchase_order_received_order_line')} = ANY($4::uuid[])
        GROUP BY 1`, [...scope, orderLineIds]);
        const billed = await fixture.pool.query(`SELECT line.${rel('vendor_bill_line_order_line')}::text AS line,
              sum(line.${col('vendor_bill_line', 'vendor_bill_line_quantity')})::text AS q
         FROM ${table('vendor_bill_line')} line
         JOIN ${table('vendor_bill')} bill
           ON bill.tenant_id=line.tenant_id
          AND bill.environment_id=line.environment_id
          AND bill.record_id=line.${rel('vendor_bill_line_bill')}
        WHERE line.tenant_id=$1 AND line.environment_id=$2
          AND line.${(0, fulfillment_js_1.quoteFulfillmentIdentifier)(entity('vendor_bill_line').legalEntity.column)}=$3
          AND line.archived_at IS NULL
          AND bill.archived_at IS NULL
          AND bill.${col('vendor_bill', 'vendor_bill_state')} = ANY($5::text[])
          AND line.${rel('vendor_bill_line_order_line')} = ANY($4::uuid[])
        GROUP BY 1`, [
            ...scope,
            orderLineIds,
            ['open', 'partially_paid', 'paid'].map((state) => `${ns}:option.vendor_bill_state_${state}`),
        ]);
        const exact = (value) => Number(quantity(value ?? '0') ?? '0');
        return Object.fromEntries(orderLineIds.map((line) => {
            const r = exact(received.rows.find((row) => row.line === line)?.q);
            const b = exact(billed.rows.find((row) => row.line === line)?.q);
            return [
                line,
                {
                    received: String(r),
                    billed: String(b),
                    toBill: String(Math.max(0, r - b)),
                    match: b > r
                        ? 'Billed above received'
                        : r > b
                            ? 'Received, not billed'
                            : r === 0
                                ? 'Not received'
                                : 'Matched',
                },
            ];
        }));
    };
    return {
        value,
        operate,
        purchase,
        receive,
        draftBill,
        bill,
        settle,
        query,
        reread,
        toBill,
        billLines,
        figures,
        state,
        movementOf,
        matchOf,
        independentMatch,
    };
}
(0, node_test_1.default)('payables: bills take received, not yet billed quantities at frozen figures, dated when posted and due after the terms; a supplier invoice number is used once; payments and credits never exceed the balance; void only while unsettled', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const { value, operate, purchase, receive, draftBill, bill, settle, query, reread, toBill, billLines, figures, state, } = payablesKit(fixture);
        const a = await purchase([{ quantity: '3', cost: '12.5' }]);
        const [lineA] = a.lines;
        // Nothing is received yet, so there is nothing to bill (PY-B).
        await strict_1.default.rejects(bill(a.header.recordId), refusedWith('PAYABLES_NOTHING_TO_BILL'));
        strict_1.default.equal(await toBill(a.header.recordId), '0');
        await receive(a.header.recordId, lineA.recordId, '2');
        strict_1.default.equal(await toBill(a.header.recordId), '2');
        // 2 × 12.50 less 10% = 22.50, tax 1.125 → 1.13; the order's charges go
        // on its first bill: freight 25 (+1.25 tax) and an untaxed fee of 10
        // (PY-C). A draft dated in the past is dated when it posts (PY-D).
        const before = Date.now();
        const first = await operate('vendor_bill_post', await draftBill(a.header.recordId, '59.88', 'INV-7001', '2026-01-01T00:00:00.000Z'));
        strict_1.default.match(String(value(first, 'vendor_bill', 'number')), /^BILL-\d{6}$/u);
        strict_1.default.equal(state(first, 'vendor_bill'), 'open');
        strict_1.default.deepEqual(figures(first), {
            subtotal: '22.50',
            charges: '35.00',
            tax: '2.38',
            total: '59.88',
            paid_amount: '0.00',
            credited_amount: '0.00',
            balance: '59.88',
        });
        strict_1.default.equal(value(first, 'vendor_bill', 'currency'), 'CAD');
        strict_1.default.equal(value(first, 'vendor_bill', 'supplier_party_id'), fixture.customer);
        strict_1.default.equal(value(first, 'vendor_bill', 'supplier_invoice_number'), 'INV-7001');
        const billDate = Date.parse(String(value(first, 'vendor_bill', 'bill_date')));
        strict_1.default.ok(billDate >= before - 5_000 && billDate <= Date.now() + 5_000, 'the bill is dated when it posts');
        // Net 30 from the order: due thirty days after the bill date (PY-D).
        strict_1.default.equal(Date.parse(String(value(first, 'vendor_bill', 'due_date'))) - billDate, 30 * 86_400_000);
        // Its line: the order line's frozen cost, discount and rate, in the
        // unit the receipt recorded.
        const [firstLine, ...moreLines] = await billLines(first.recordId);
        strict_1.default.equal(moreLines.length, 0);
        strict_1.default.deepEqual([
            quantity(value(firstLine, 'vendor_bill_line', 'quantity')),
            value(firstLine, 'vendor_bill_line', 'unit_id'),
            money(value(firstLine, 'vendor_bill_line', 'unit_price')),
            quantity(value(firstLine, 'vendor_bill_line', 'discount_percent')),
            quantity(value(firstLine, 'vendor_bill_line', 'tax_rate_percent')),
            money(value(firstLine, 'vendor_bill_line', 'amount')),
            money(value(firstLine, 'vendor_bill_line', 'tax')),
        ], ['2', 'EA', '12.50', '10', '5', '22.50', '1.13']);
        strict_1.default.equal(await toBill(a.header.recordId), '0');
        // The same received quantity is never billed twice.
        await strict_1.default.rejects(bill(a.header.recordId), refusedWith('PAYABLES_NOTHING_TO_BILL'));
        // A later receipt is billed on its own, without the charges again; its
        // supplier invoice number may not repeat one of the vendor's live bills
        // (PY-F), whatever its case or spacing.
        await receive(a.header.recordId, lineA.recordId, '1');
        await strict_1.default.rejects(bill(a.header.recordId, '11.81', ' inv-7001 '), refusedWith('PAYABLES_DUPLICATE_SUPPLIER_INVOICE'));
        // 1 × 12.50 less 10% = 11.25, tax 0.5625 → 0.56.
        const second = await bill(a.header.recordId, '11.81', 'INV-7002');
        strict_1.default.deepEqual(figures(second), {
            subtotal: '11.25',
            charges: '0.00',
            tax: '0.56',
            total: '11.81',
            paid_amount: '0.00',
            credited_amount: '0.00',
            balance: '11.81',
        });
        // A payment may not exceed the balance, nor be a fraction of a cent.
        await strict_1.default.rejects(settle('payment', first.recordId, '60'), refusedWith('PAYABLES_AMOUNT_EXCEEDS_BALANCE'));
        await strict_1.default.rejects(settle('payment', first.recordId, '0.001'), refusedWith('PAYABLES_AMOUNT_INVALID'));
        const paid = await settle('payment', first.recordId, '20');
        strict_1.default.equal(paid.outcome, 'succeeded');
        strict_1.default.match(String(value(paid.readBack, 'vendor_payment', 'number')), /^VPAY-\d{6}$/u);
        strict_1.default.equal(state(paid.readBack, 'vendor_payment'), 'posted');
        let current = await reread('vendor_bill', first.recordId);
        strict_1.default.equal(state(current, 'vendor_bill'), 'partially_paid');
        strict_1.default.equal(figures(current).balance, '39.88');
        // A vendor credit reduces the same balance.
        const credited = await settle('credit', first.recordId, '9.88');
        strict_1.default.match(String(value(credited.readBack, 'vendor_credit', 'number')), /^VCM-\d{6}$/u);
        current = await reread('vendor_bill', first.recordId);
        strict_1.default.deepEqual([figures(current).credited_amount, figures(current).balance], ['9.88', '30.00']);
        // Two payments racing for one balance: the bill row serializes them,
        // so exactly one posts and the other is refused.
        const race = await Promise.allSettled([
            settle('payment', first.recordId, '20'),
            settle('payment', first.recordId, '20'),
        ]);
        strict_1.default.equal(race.filter((outcome) => outcome.status === 'fulfilled').length, 1);
        strict_1.default.ok(race.some((outcome) => outcome.status === 'rejected' &&
            refusedWith('PAYABLES_AMOUNT_EXCEEDS_BALANCE')(outcome.reason)));
        current = await reread('vendor_bill', first.recordId);
        strict_1.default.deepEqual([figures(current).paid_amount, figures(current).balance], ['40.00', '10.00']);
        await settle('payment', first.recordId, '10');
        current = await reread('vendor_bill', first.recordId);
        strict_1.default.equal(state(current, 'vendor_bill'), 'paid');
        strict_1.default.equal(figures(current).balance, '0.00');
        await strict_1.default.rejects(settle('payment', first.recordId, '1'), refusedWith('PAYABLES_BILL_STATE_CONFLICT'));
        // Void only while nothing is settled: a paid bill stays; an open one
        // is voided and its quantity can be billed again. A voided bill's
        // supplier invoice number is free for the bill that replaces it.
        await strict_1.default.rejects(operate('vendor_bill_void', current), refusedWith('PAYABLES_BILL_SETTLED'));
        const voided = await operate('vendor_bill_void', second);
        strict_1.default.equal(state(voided, 'vendor_bill'), 'void');
        strict_1.default.equal(figures(voided).balance, '0.00');
        strict_1.default.equal(await toBill(a.header.recordId), '1');
        const rebilled = await bill(a.header.recordId, '11.81', 'INV-7002');
        strict_1.default.deepEqual([figures(rebilled).subtotal, figures(rebilled).total], ['11.25', '11.81']);
        // A generic write cannot change a posted bill.
        await strict_1.default.rejects(fixture.invoke('vendor_bill_update', {
            recordId: rebilled.recordId,
            expectedRevision: rebilled.revision,
            patch: { [`${ns}:field.vendor_bill_total`]: '0' },
        }), (error) => error.code ===
            'MODULE_OPERATION_PRECONDITION_REFUSED');
        // A draft order is not billed, and a received line without a cost is
        // refused rather than billed at nothing.
        const draft = await purchase([{ quantity: '1', cost: '5' }], false);
        await strict_1.default.rejects(bill(draft.header.recordId), refusedWith('PAYABLES_ORDER_NOT_BILLABLE'));
        const unpriced = await purchase([{ quantity: '1', cost: null }]);
        await receive(unpriced.header.recordId, unpriced.lines[0].recordId, '1');
        await strict_1.default.rejects(bill(unpriced.header.recordId), refusedWith('PAYABLES_LINE_UNPRICED'));
        // Current authority: without bill read the Bills List is refused by
        // its own name, and the order still reads -- stating nothing to bill
        // rather than a guessed zero.
        await fixture.measure('deny', undefined, undefined, 'vendor_bill_read');
        const refused = await query('vendor_bill_list', {
            includeArchived: false,
            list: {
                schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                cursor: null,
                matchMode: 'substring',
                pageSize: 10,
                search: '',
                sort: [],
                relationLabels: [],
            },
        }).then(() => null, (error) => error);
        strict_1.default.ok(refused instanceof semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
        strict_1.default.equal(refused.queryId, `${ns}:query.vendor_bill_list`);
        const withheld = await reread('commercial_purchase_order', a.header.recordId);
        strict_1.default.equal(withheld.values[`${ns}:metric.order_to_bill`], null);
        strict_1.default.notEqual(withheld.values[`${ns}:metric.order_total`], null);
        await fixture.measure('allow', undefined, undefined, 'vendor_bill_read');
        strict_1.default.equal(await toBill(a.header.recordId), '0');
    });
});
(0, node_test_1.default)("payables under concurrency and per line: two bills of one order take its quantity once; a receipt and a bill post serialize; a correction on one line hides no other line's unbilled quantity; posting reads only its order's received rows; each line's three-way match reads as storage says; a billed order is not cancelled until its bill is void", { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const { value, operate, purchase, receive, draftBill, bill, toBill, billLines, figures, movementOf, matchOf, independentMatch, reread, state, } = payablesKit(fixture);
        // Two bills racing for one order: the order row serializes them, so
        // one takes the received quantity and the other has nothing to bill.
        const b = await purchase([{ quantity: '2', cost: '8' }]);
        await receive(b.header.recordId, b.lines[0].recordId, '2');
        const drafts = [
            await draftBill(b.header.recordId, '51.37'),
            await draftBill(b.header.recordId, '51.37'),
        ];
        const racing = await Promise.allSettled(drafts.map((draft) => operate('vendor_bill_post', draft)));
        strict_1.default.equal(racing.filter((outcome) => outcome.status === 'fulfilled').length, 1);
        strict_1.default.ok(racing.some((outcome) => outcome.status === 'rejected' &&
            refusedWith('PAYABLES_NOTHING_TO_BILL')(outcome.reason)));
        strict_1.default.equal(await toBill(b.header.recordId), '0');
        // A receipt and a bill post of one order serialize on the order row:
        // whichever runs first, what is billed and what is left to bill add up
        // to exactly what was received.
        const c = await purchase([{ quantity: '3', cost: '2' }]);
        await receive(c.header.recordId, c.lines[0].recordId, '1');
        const pending = await draftBill(c.header.recordId, '38.14');
        const [posting, receiving] = await Promise.allSettled([
            operate('vendor_bill_post', pending),
            receive(c.header.recordId, c.lines[0].recordId, '1'),
        ]);
        strict_1.default.equal(receiving.status, 'fulfilled');
        if (posting.status === 'fulfilled') {
            const [line] = await billLines(posting.value.recordId);
            strict_1.default.equal(quantity(value(line, 'vendor_bill_line', 'quantity')), '1');
            strict_1.default.equal(await toBill(c.header.recordId), '1');
        }
        else {
            strict_1.default.ok(refusedWith('PAYABLES_SUPPLIER_TOTAL_MISMATCH')(posting.reason));
            strict_1.default.deepEqual(await billLines(pending.recordId), []);
            strict_1.default.equal(await toBill(c.header.recordId), '2');
        }
        // Per line, as the post bills: after a receipt correction leaves the
        // first line billed above what was received (2 over 1), the second
        // line's unbilled unit is still offered and billed (PY-G: the match is
        // shown, never enforced).
        const d = await purchase([
            { quantity: '2', cost: '10' },
            { quantity: '2', cost: '4' },
        ]);
        const [first, second] = d.lines;
        const receivedFirst = await receive(d.header.recordId, first.recordId, '2');
        await receive(d.header.recordId, second.recordId, '1');
        await bill(d.header.recordId, '58.93');
        strict_1.default.equal(await toBill(d.header.recordId), '0');
        await receive(d.header.recordId, first.recordId, '-1', {
            receiptId: receivedFirst.recordId,
            movementId: await movementOf(receivedFirst.recordId),
        });
        await receive(d.header.recordId, second.recordId, '1');
        // Across the order received (1 + 2) equals billed (2 + 1): a netted
        // offer would read zero.
        strict_1.default.equal(await toBill(d.header.recordId), '1');
        // Posting reads this order's received rows and no other's.
        const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
        const client = await fixture.pool.connect();
        try {
            const progressed = await (0, settlement_capability_executor_js_1.progressByOrderLine)(client, payables_capability_executor_js_1.PAYABLES_SETTLEMENT_SPEC, (0, settlement_capability_executor_js_1.settlementBinding)(payables_capability_executor_js_1.PAYABLES_SETTLEMENT_SPEC, target), {
                tenantId: fixture.app.runtime.identity.tenantId,
                environmentId: fixture.app.runtime.identity.environmentId,
                legalEntityId: fixture.scope,
            }, [first.recordId, second.recordId]);
            const byLine = (left, right) => String(left[0]).localeCompare(String(right[0]));
            strict_1.default.deepEqual([...progressed.entries()]
                .map(([orderLine, progress]) => [
                orderLine,
                progress.quantity,
                progress.unit,
            ])
                .sort(byLine), [
                [first.recordId, 10n ** 18n, 'EA'],
                [second.recordId, 2n * 10n ** 18n, 'EA'],
            ].sort(byLine));
            const received = (0, settlement_capability_executor_js_1.settlementBinding)(payables_capability_executor_js_1.PAYABLES_SETTLEMENT_SPEC, target).progress;
            const companyReceived = await client.query(`SELECT count(*)::text AS count FROM ${(0, fulfillment_js_1.fulfillmentTable)(received)}
            WHERE tenant_id=$1 AND environment_id=$2
              AND ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)(received.legalEntity.column)}=$3`, [
                fixture.app.runtime.identity.tenantId,
                fixture.app.runtime.identity.environmentId,
                fixture.scope,
            ]);
            strict_1.default.ok(Number(companyReceived.rows[0].count) > 2);
        }
        finally {
            client.release();
        }
        // The post bills the second line's unit alone, without the charges the
        // order's first bill carried: 1 × 4 less 10% = 3.60, tax 0.18.
        const corrected = await bill(d.header.recordId, '3.78');
        strict_1.default.deepEqual(figures(corrected), {
            subtotal: '3.60',
            charges: '0.00',
            tax: '0.18',
            total: '3.78',
            paid_amount: '0.00',
            credited_amount: '0.00',
            balance: '3.78',
        });
        const [only, ...rest] = await billLines(corrected.recordId);
        strict_1.default.equal(rest.length, 0);
        strict_1.default.equal(value(only, 'vendor_bill_line', 'item_id'), value(second, 'purchase_order_line', 'item_id'));
        strict_1.default.equal(await toBill(d.header.recordId), '0');
        // The three-way match (PY-G), as the order page reads it, equals an
        // independent computation from storage: the first line billed above
        // what was received (2 over 1), the second matched (2 and 2). It is
        // shown, never enforced: the correction above was not refused.
        const lineIds = [first.recordId, second.recordId];
        const stated = await matchOf(d.header.recordId);
        const expected = await independentMatch(lineIds);
        strict_1.default.deepEqual(stated, expected);
        strict_1.default.deepEqual(lineIds.map((line) => [stated[line].match, stated[line].toBill]), [
            ['Billed above received', '0'],
            ['Matched', '0'],
        ]);
        // A line received and not yet billed, and one not received at all.
        const e = await purchase([
            { quantity: '3', cost: '2' },
            { quantity: '1', cost: '2' },
        ]);
        await receive(e.header.recordId, e.lines[0].recordId, '2');
        const partly = await matchOf(e.header.recordId);
        strict_1.default.deepEqual(partly, await independentMatch(e.lines.map((line) => line.recordId)));
        strict_1.default.deepEqual(e.lines.map((line) => [
            partly[line.recordId].match,
            partly[line.recordId].toBill,
        ]), [
            ['Received, not billed', '2'],
            ['Not received', '0'],
        ]);
        // PY-H: a purchase order with a live bill is not cancelled, even once
        // its receipts are taken back; voiding the bill lets it cancel.
        const f = await purchase([{ quantity: '2', cost: '5' }]);
        const receivedF = await receive(f.header.recordId, f.lines[0].recordId, '2');
        const billedF = await bill(f.header.recordId, '45.7');
        await receive(f.header.recordId, f.lines[0].recordId, '-2', {
            receiptId: receivedF.recordId,
            movementId: await movementOf(receivedF.recordId),
        });
        await strict_1.default.rejects(operate('purchase_order_cancel', await reread('purchase_order', f.header.recordId)), refusedWith('PAYABLES_ORDER_BILLED'));
        // Refused before anything changed: the order is still released.
        strict_1.default.match(String((await reread('purchase_order', f.header.recordId)).values[`${ns}:derived_state_field.machine.purchase_order_lifecycle`]), /:state\.purchase_order_released$/u);
        strict_1.default.equal(state(await operate('vendor_bill_void', billedF), 'vendor_bill'), 'void');
        const cancelled = await operate('purchase_order_cancel', await reread('purchase_order', f.header.recordId));
        strict_1.default.match(String(cancelled.values[`${ns}:derived_state_field.machine.purchase_order_lifecycle`]), /:state\.purchase_order_cancelled$/u);
    });
});
(0, node_test_1.default)('X26 supplier amount, partial invoice and one-cent difference leave a draft with no lines', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const { purchase, receive, draftBill, operate, reread, billLines, state, figures, value, query, } = payablesKit(fixture);
        const { header, lines } = await purchase([{ quantity: '1000', cost: '10' }], true, true);
        await receive(header.recordId, lines[0].recordId, '600', undefined, '9.75');
        await receive(header.recordId, lines[0].recordId, '400');
        const draft = await draftBill(header.recordId, '10400');
        const preview = async () => (await query('bill_comparison_get', {
            recordId: draft.recordId,
            includeArchived: false,
        })).records[0].values;
        const shown = await preview();
        strict_1.default.equal(shown[`${ns}:metric.computed_total`], '10000.00');
        strict_1.default.equal(shown[`${ns}:metric.total_difference`], '400.00');
        strict_1.default.match(String(shown[`${ns}:metric.receipt_prices`]), /receipt CAD 9\.75, PO CAD 10/u);
        strict_1.default.match(String(shown[`${ns}:metric.receipt_prices`]), /receipt unstated, PO CAD 10/u);
        const edit = async (amount) => {
            const before = await reread('vendor_bill', draft.recordId);
            return (await fixture.invoke('vendor_bill_update', {
                recordId: draft.recordId,
                expectedRevision: before.revision,
                patch: { [`${ns}:field.vendor_bill_supplier_total`]: amount },
            })).readBack;
        };
        const mismatch = async (record, amount, diagnostic) => {
            await strict_1.default.rejects(operate('vendor_bill_post', record), (error) => refusedWith('PAYABLES_SUPPLIER_TOTAL_MISMATCH')(error) &&
                error instanceof Error &&
                error.message.includes(amount) &&
                error.message.includes('10000.00'), diagnostic);
            const after = await reread('vendor_bill', draft.recordId);
            strict_1.default.equal(state(after, 'vendor_bill'), 'draft');
            strict_1.default.equal(after.revision, record.revision);
            strict_1.default.deepEqual(await billLines(record.recordId), []);
            strict_1.default.equal(figures(after).total, null);
        };
        await mismatch(draft, '10400.00', 'a supplier price difference escaped the exact total check');
        await mismatch(await edit('6000'), '6000.00', 'a partial invoice posted all received quantities');
        await mismatch(await edit('9999.99'), '9999.99', 'one cent was silently accepted');
        await strict_1.default.rejects(fixture.invoke('vendor_bill_post', {
            recordId: draft.recordId,
            expectedRevision: (await reread('vendor_bill', draft.recordId))
                .revision,
            supplier_total: '10000.00',
        }), { code: 'MALFORMED_SEMANTIC_OPERATION_REQUEST' });
        const posted = await operate('vendor_bill_post', await edit('10000'));
        strict_1.default.equal(figures(posted).total, '10000.00');
        strict_1.default.equal(money(value(posted, 'vendor_bill', 'supplier_total')), '10000.00');
        strict_1.default.equal((await preview())[`${ns}:metric.total_difference`], '0.00');
        await strict_1.default.rejects(edit('9999.99'), (error) => error.code ===
            'MODULE_OPERATION_PRECONDITION_REFUSED');
        await operate('vendor_bill_void', posted);
        const replacement = await draftBill(header.recordId, '6000');
        await strict_1.default.rejects(operate('vendor_bill_post', replacement), refusedWith('PAYABLES_SUPPLIER_TOTAL_MISMATCH'));
        strict_1.default.deepEqual(await billLines(replacement.recordId), []);
    });
});
(0, node_test_1.default)('X26 missing supplier total refuses even a zero bill', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const { purchase, receive, draftBill, operate, billLines, figures, query, } = payablesKit(fixture);
        const { header, lines } = await purchase([{ quantity: '1', cost: '0' }], true, true);
        await receive(header.recordId, lines[0].recordId, '1');
        const empty = await draftBill(header.recordId);
        const shown = (await query('bill_comparison_get', {
            recordId: empty.recordId,
            includeArchived: false,
        })).records[0].values;
        strict_1.default.equal(shown[`${ns}:metric.computed_total`], '0.00');
        strict_1.default.equal(shown[`${ns}:metric.total_difference`], null);
        await strict_1.default.rejects(operate('vendor_bill_post', empty), refusedWith('PAYABLES_SUPPLIER_TOTAL_MISSING'), 'a missing supplier amount was accepted as zero');
        strict_1.default.deepEqual(await billLines(empty.recordId), []);
        const zero = await operate('vendor_bill_post', await draftBill(header.recordId, '0'));
        strict_1.default.equal(figures(zero).total, '0.00');
    });
});
(0, node_test_1.default)('X26 compares the saved draft with freight, fees and tax included', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const { purchase, receive, draftBill, operate, billLines, figures, query, } = payablesKit(fixture);
        const { header, lines } = await purchase([
            { quantity: '2', cost: '12.5' },
        ]);
        await receive(header.recordId, lines[0].recordId, '2');
        const beforeCharges = await draftBill(header.recordId, '22.5');
        const read = (await query('bill_comparison_get', {
            recordId: beforeCharges.recordId,
            includeArchived: false,
        })).records[0].values;
        strict_1.default.equal(read[`${ns}:metric.computed_total`], '59.88');
        strict_1.default.equal(read[`${ns}:metric.total_difference`], '-37.38');
        await strict_1.default.rejects(operate('vendor_bill_post', beforeCharges), refusedWith('PAYABLES_SUPPLIER_TOTAL_MISMATCH'), 'the comparison ignored charges and tax');
        strict_1.default.deepEqual(await billLines(beforeCharges.recordId), []);
        const posted = await operate('vendor_bill_post', await draftBill(header.recordId, '59.88'));
        strict_1.default.equal(figures(posted).total, '59.88');
    });
});
(0, node_test_1.default)('X26 posts using the revised draft amount with only its identity and revision', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const { purchase, receive, draftBill, operate, figures } = payablesKit(fixture);
        const { header, lines } = await purchase([{ quantity: '1000', cost: '10' }], true, true);
        await receive(header.recordId, lines[0].recordId, '1000');
        const draft = await draftBill(header.recordId, '10400');
        const edited = (await fixture.invoke('vendor_bill_update', {
            recordId: draft.recordId,
            expectedRevision: draft.revision,
            patch: { [`${ns}:field.vendor_bill_supplier_total`]: '10000' },
        })).readBack;
        await strict_1.default.rejects(operate('vendor_bill_post', draft), refusedWith('INVENTORY_TRANSACTION_STATE_CONFLICT'));
        let posted;
        await strict_1.default.doesNotReject(async () => {
            posted = await operate('vendor_bill_post', edited);
        }, 'post failed to use the saved supplier amount');
        strict_1.default.equal(figures(posted).total, '10000.00');
    });
});
(0, node_test_1.default)('X26 company-scoped posting conceals a foreign bill and refuses a foreign order', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const { purchase, draftBill, operate, reread, state } = payablesKit(fixture);
        const company = await fixture.create('legal_entity', {
            name: 'Second company',
            code: 'X26B',
            is_default: false,
            status: `${ns}:option.legal_entity_status_active`,
        }, {}, false);
        const order = await fixture.create('purchase_order', {
            supplier_party_id: fixture.customer,
            order_date: new Date().toISOString(),
            currency: 'CAD',
            payment_terms: `${ns}:option.purchase_order_payment_terms_net_30`,
        }, {}, true, (0, node_crypto_1.randomUUID)(), company.recordId);
        const ours = await purchase([{ quantity: '1', cost: '10' }], true, true);
        const ownBill = await draftBill(ours.header.recordId, '10');
        const values = {
            state: `${ns}:option.vendor_bill_state_draft`,
            bill_date: new Date().toISOString(),
            supplier_total: '10',
        };
        await strict_1.default.rejects(fixture.create('vendor_bill', values, { order: ours.header.recordId }, true, (0, node_crypto_1.randomUUID)(), company.recordId));
        const foreign = await fixture.create('vendor_bill', values, { order: order.recordId }, true, (0, node_crypto_1.randomUUID)(), company.recordId);
        const limited = await fixture.pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$3 WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id IS NULL', [
            fixture.app.runtime.identity.tenantId,
            fixture.app.runtime.identity.environmentId,
            fixture.scope,
        ]);
        strict_1.default.ok(limited.rowCount);
        const message = async (id) => {
            try {
                await operate('vendor_bill_post', {
                    recordId: id,
                    revision: foreign.revision,
                });
            }
            catch (error) {
                strict_1.default.ok(refusedWith('INVENTORY_POSTING_INPUT_INVALID')(error));
                return error.message;
            }
            strict_1.default.fail('foreign or unknown bill posted');
        };
        strict_1.default.equal(await message(foreign.recordId), await message((0, node_crypto_1.randomUUID)()));
        strict_1.default.equal(state(await reread('vendor_bill', ownBill.recordId), 'vendor_bill'), 'draft');
    });
});
