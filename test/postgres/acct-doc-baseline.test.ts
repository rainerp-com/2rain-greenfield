// postgres-suite: postgres-299 (estimate 117 s)
// ACCT-DOC-BASELINE: the built-in Sales and Purchasing engine's figures for the
// X35 235.20 sale and 134.40 bill journeys, on the shipped release, through the
// governed operations. The figures live in test/helpers/acct-doc-baseline.ts,
// which ACCT-DOC-RECEIVABLES and ACCT-DOC-PAYABLES import for the
// predecessor/successor comparison (design read amendment 17).
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  formatCents,
  parseExact,
  toCents,
} from '../../packages/postgres-provider/src/commercial-amounts.js';
import { InventoryPostingError } from '../../packages/postgres-provider/src/inventory-posting-error.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticRecordDto,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  BILL_BASELINE,
  DIMES_BASELINE,
  LEGACY_TAX_CODE,
  SALE_BASELINE,
  UNTOUCHED_BOOKS_TABLES,
  VOID_BASELINE,
  type BaselineLine,
} from '../helpers/acct-doc-baseline.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';

const ns = 'northstar.app';
const shipTo = {
  ship_to_name: 'Receiving dock',
  ship_to_street: '100 Industrial Way',
  ship_to_city: 'Calgary',
  ship_to_region: 'AB',
  ship_to_postal_code: 'T2P 0A1',
  ship_to_country: 'Canada',
};
const DOCUMENT_FIGURES = [
  'subtotal',
  'charges',
  'tax',
  'total',
  'paid_amount',
  'credited_amount',
  'balance',
] as const;

/** A stored exact decimal as money: `22.500000000000000000` -> `22.50`. */
function money(value: ImmutableJsonValue | undefined): string | null {
  const parsed = parseExact(value);
  return parsed ? formatCents(toCents(parsed.units, parsed.scale)) : null;
}

/** A stored exact decimal in its shortest form: `2.000...` -> `2`. */
function exact(value: ImmutableJsonValue | undefined): string | null {
  const parsed = parseExact(value);
  if (!parsed) return null;
  const scale = 10n ** BigInt(parsed.scale);
  const fraction = (parsed.units % scale)
    .toString()
    .padStart(parsed.scale, '0')
    .replace(/0+$/u, '');
  return `${String(parsed.units / scale)}${fraction ? `.${fraction}` : ''}`;
}

/** A pinned amount as an operation input: exact decimals carry no trailing zeros. */
const input = (amount: string) =>
  amount.includes('.') ? amount.replace(/\.?0+$/u, '') : amount;

function refusedWith(code: string) {
  return (error: unknown) =>
    error instanceof InventoryPostingError && error.code === code;
}

type Fixture = Parameters<Parameters<typeof withOrderEntryFixture>[0]>[0];

function kit(fixture: Fixture) {
  const value = (record: SemanticRecordDto, local: string, name: string) =>
    record.values[`${ns}:field.${local}_${name}`];
  const operate = async (
    operation: string,
    record: { recordId: string; revision: number },
  ) => {
    const result = await fixture.invoke(operation, {
      recordId: record.recordId,
      expectedRevision: record.revision,
    });
    assert.equal(result.outcome, 'succeeded', operation);
    return result.readBack!;
  };
  const query = (
    local: string,
    arguments_: Record<string, ImmutableJsonValue>,
    scoped = true,
  ) =>
    fixture.app.runtime.entry.run({ headers: {} }, (view) => {
      const definition = registeredSemanticQueryFromPinnedView(
        view,
        `${ns}:query.${local}`,
      )!;
      return fixture.app.runtime.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: definition.queryId,
        arguments: {
          ...arguments_,
          ...(scoped && definition.legalEntityScope
            ? {
                [definition.legalEntityScope.operand.parameterId]:
                  fixture.scope,
              }
            : {}),
        },
      });
    });
  const reread = async (local: string, recordId: string, scoped = true) => {
    const result = await query(
      `${local}_get`,
      { recordId, includeArchived: false },
      scoped,
    );
    assert.equal(result.outcome, 'exact', `${local} ${recordId}`);
    return result.records[0]!;
  };
  const children = async (local: string, relation: string, parentId: string) =>
    (
      await query(`${local}_list`, {
        includeArchived: false,
        list: {
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          cursor: null,
          matchMode: 'substring',
          pageSize: 100,
          search: '',
          sort: [],
          relationLabels: [],
          parentScope: {
            relationId: `${ns}:relation.${relation}`,
            recordId: parentId,
          },
        },
      })
    ).records.toSorted(
      (left, right) =>
        Number(value(left, local, 'line_number')) -
        Number(value(right, local, 'line_number')),
    );
  const state = (record: SemanticRecordDto, local: string) =>
    String(value(record, local, 'state')).split(`${local}_state_`)[1];
  /** A document's state and money figures, in the baseline's shape. */
  const document = (record: SemanticRecordDto, local: string) => ({
    state: state(record, local),
    ...Object.fromEntries(
      DOCUMENT_FIGURES.map((name) => [name, money(value(record, local, name))]),
    ),
  });
  /** A stored line in the baseline's shape. */
  const line = (record: SemanticRecordDto, local: string): BaselineLine => ({
    quantity: exact(value(record, local, 'quantity'))!,
    unitPrice: exact(value(record, local, 'unit_price'))!,
    discountPercent: exact(value(record, local, 'discount_percent')),
    taxRatePercent: exact(value(record, local, 'tax_rate_percent'))!,
    amount: money(value(record, local, 'amount'))!,
    tax: money(value(record, local, 'tax'))!,
  });
  const dueAfterDays = (record: SemanticRecordDto, local: string, at: string) =>
    (Date.parse(String(value(record, local, 'due_date'))) -
      Date.parse(String(value(record, local, at)))) /
    86_400_000;
  /** Rows in every books table the legacy engine must leave alone. */
  const booksRows = async () =>
    Object.fromEntries(
      await Promise.all(
        UNTOUCHED_BOOKS_TABLES.map(async (table) => [
          table,
          Number(
            (
              await fixture.pool.query<{ n: string }>(
                `SELECT count(*)::text AS n FROM ${table}`,
              )
            ).rows[0]!.n,
          ),
        ]),
      ),
    );
  /** The customer's credit position as its party page states it. */
  const customerCredit = async () => {
    const values = (await reread('party_credit', fixture.customer, false))
      .values;
    const metric = (name: string) =>
      values[`${ns}:metric.customer_${name}`] ?? null;
    return {
      open_balance: metric('open_balance'),
      on_order: metric('on_order'),
      status: metric('credit_status'),
    };
  };
  return {
    value,
    operate,
    query,
    reread,
    children,
    state,
    document,
    line,
    dueAfterDays,
    booksRows,
    customerCredit,
  };
}

test(
  'ACCT-DOC-BASELINE: the built-in engine produces the pinned figures for the 235.20 sale and the 134.40 bill, and writes nothing to the books',
  { timeout: 480_000 },
  async (t) => {
    await withOrderEntryFixture(async (fixture) => {
      const k = kit(fixture);
      const booksBefore = await k.booksRows();
      const combined = await fixture.create(
        'tax_code',
        {
          code: LEGACY_TAX_CODE.code,
          name: LEGACY_TAX_CODE.name,
          rate_percent: LEGACY_TAX_CODE.ratePercent,
        },
        {},
        false,
      );

      // ---- Sales helpers --------------------------------------------------
      const salesOrder = async (
        lines: readonly BaselineLine[],
        taxCodeId: string,
        item: string,
      ) => {
        const header = await fixture.create('sales_order', {
          customer_party_id: fixture.customer,
          order_date: new Date().toISOString(),
          requested_date: null,
          currency: 'CAD',
          notes: null,
          payment_terms: `${ns}:option.sales_order_payment_terms_net_30`,
          ...shipTo,
        });
        const created = [];
        for (const [index, input] of lines.entries())
          created.push(
            await fixture.create(
              'sales_order_line',
              {
                item_id: item,
                unit_id: 'EA',
                line_number: String(index + 1),
                ordered_quantity: input.quantity,
                unit_price: input.unitPrice,
                discount_percent: input.discountPercent,
                tax_code_id: taxCodeId,
                tax_rate_percent: input.taxRatePercent,
              },
              { order: header.recordId },
            ),
          );
        return {
          header: await k.operate('sales_order_release', header),
          lines: created,
        };
      };
      const shipAll = async (
        orderId: string,
        lines: readonly { recordId: string }[],
        inputs: readonly BaselineLine[],
        item: string,
      ) => {
        for (const [index, orderLine] of lines.entries()) {
          const quantity = inputs[index]!.quantity;
          const reservation = await k.operate(
            'reservation_reserve',
            await fixture.create(
              'reservation',
              {
                number: randomUUID(),
                state: `${ns}:option.reservation_state_draft`,
                item_id: item,
                location_id: fixture.location,
                quantity,
                unit_id: 'EA',
                reason: 'ACCT-DOC-BASELINE',
              },
              { order_line: orderLine.recordId },
            ),
          );
          const shipment = await fixture.create(
            'shipment',
            {
              state: `${ns}:option.shipment_state_draft`,
              kind: `${ns}:option.shipment_kind_initial`,
              effective_at: new Date().toISOString(),
              location_id: fixture.location,
              external_reference: null,
              reason_code: 'SHIP',
              reason_narrative: 'ACCT-DOC-BASELINE',
              carrier: 'Purolator',
              shipping_reference_kind: `${ns}:option.shipment_shipping_reference_kind_tracking`,
              shipping_reference: randomUUID(),
              ...shipTo,
            },
            { order: orderId },
          );
          await fixture.create(
            'shipment_line',
            {
              line_number: '1',
              item_id: item,
              quantity,
              unit_id: 'EA',
              reversal_of_movement_id: null,
            },
            {
              shipment: shipment.recordId,
              order_line: orderLine.recordId,
              reservation: reservation.recordId,
            },
          );
          await k.operate('shipment_post', shipment);
        }
      };
      const invoice = async (orderId: string) =>
        k.operate(
          'customer_invoice_post',
          await fixture.create(
            'customer_invoice',
            {
              state: `${ns}:option.customer_invoice_state_draft`,
              invoice_date: new Date().toISOString(),
            },
            { order: orderId },
          ),
        );
      const invoiceLines = async (invoiceId: string) =>
        (
          await k.children(
            'customer_invoice_line',
            'customer_invoice_line_invoice',
            invoiceId,
          )
        ).map((record) => k.line(record, 'customer_invoice_line'));
      const settleInvoice = async (
        kind: 'payment' | 'credit',
        invoiceId: string,
        amount: string,
      ) => {
        const draft = await fixture.create(
          `customer_${kind}`,
          kind === 'payment'
            ? {
                state: `${ns}:option.customer_payment_state_draft`,
                payment_date: new Date().toISOString(),
                amount: input(amount),
                method: `${ns}:option.customer_payment_method_eft`,
                reference: `EFT-${randomUUID().slice(0, 8)}`,
              }
            : {
                state: `${ns}:option.customer_credit_state_draft`,
                credit_date: new Date().toISOString(),
                amount: input(amount),
                reason: 'ACCT-DOC-BASELINE credit',
              },
          { invoice: invoiceId },
        );
        return k.operate(`customer_${kind}_post`, draft);
      };

      // ---- Purchasing helpers ---------------------------------------------
      /** Fresh items, a released purchase order with freight, all received. */
      const purchaseReceived = async (
        lines: readonly BaselineLine[],
        freight: {
          readonly amount: string;
          readonly taxRatePercent: string;
        } | null,
        unitCost: string,
      ) => {
        const items = [];
        for (const index of lines.keys())
          items.push(
            (
              await fixture.create(
                'item',
                {
                  sku: `ACCT-BASE-${randomUUID().slice(0, 8)}`,
                  name: `Baseline goods ${String(index + 1)}`,
                  description: null,
                  base_unit: 'EA',
                },
                {},
                false,
              )
            ).recordId,
          );
        const header = await fixture.create('purchase_order', {
          supplier_party_id: fixture.customer,
          order_date: new Date().toISOString(),
          expected_date: null,
          currency: 'CAD',
          notes: null,
          payment_terms: `${ns}:option.purchase_order_payment_terms_net_30`,
          freight_amount: freight ? input(freight.amount) : null,
          freight_tax_code_id: freight ? combined.recordId : null,
          freight_tax_rate_percent: freight ? freight.taxRatePercent : null,
          other_fee_amount: null,
          other_fee_tax_code_id: null,
          other_fee_tax_rate_percent: null,
        });
        const orderLines = [];
        for (const [index, line] of lines.entries())
          orderLines.push(
            await fixture.create(
              'purchase_order_line',
              {
                line_number: String(index + 1),
                item_id: items[index]!,
                ordered_quantity: line.quantity,
                unit_price: line.unitPrice,
                discount_percent: line.discountPercent,
                tax_code_id: combined.recordId,
                tax_rate_percent: line.taxRatePercent,
              },
              { order: header.recordId },
            ),
          );
        await k.operate('purchase_order_release', header);
        const receipt = await fixture.create(
          'goods_receipt',
          {
            state: `${ns}:option.goods_receipt_state_draft`,
            kind: `${ns}:option.goods_receipt_kind_initial`,
            effective_at: new Date().toISOString(),
            location_id: fixture.location,
            reason_code: 'RECEIVE',
            reason_narrative: 'ACCT-DOC-BASELINE',
          },
          { order: header.recordId },
        );
        for (const [index, line] of lines.entries())
          await fixture.create(
            'goods_receipt_line',
            {
              line_number: String(index + 1),
              item_id: items[index]!,
              quantity: line.quantity,
              unit_id: 'EA',
              cost_status: `${ns}:option.goods_receipt_line_cost_status_known`,
              unit_cost: unitCost,
              currency: 'CAD',
              reversal_of_movement_id: null,
            },
            {
              receipt: receipt.recordId,
              order_line: orderLines[index]!.recordId,
            },
          );
        await k.operate('goods_receipt_post', receipt);
        return { items, header, orderLines };
      };
      /** Each order line's three-way match as the purchase order shows it. */
      const matchOf = async (
        orderId: string,
        orderLines: readonly { recordId: string }[],
      ) => {
        const shown = (
          await k.query('commercial_purchase_order_lines', {
            includeArchived: false,
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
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
          })
        ).records;
        return orderLines.map((orderLine) => {
          const values = shown.find(
            (record) => record.recordId === orderLine.recordId,
          )!.values;
          return {
            received: exact(values[`${ns}:metric.received`]),
            billed: exact(values[`${ns}:metric.billed`]),
            toBill: exact(values[`${ns}:metric.to_bill`]),
            match: values[`${ns}:metric.match_status`] ?? null,
          };
        });
      };
      /** Landed value per item as its inventory value page shows it. */
      const landedOf = async (items: readonly string[]) => {
        const shown = [];
        for (const item of items) {
          const values = (await k.reread('inventory_value', item)).values;
          shown.push({
            on_hand: values[`${ns}:metric.on_hand`],
            inventory_value: values[`${ns}:metric.inventory_value`],
            average_cost: values[`${ns}:metric.average_cost`],
          });
        }
        return shown;
      };
      const draftBillFor = (orderId: string, supplierTotal: string) =>
        fixture.create(
          'vendor_bill',
          {
            state: `${ns}:option.vendor_bill_state_draft`,
            bill_date: new Date().toISOString(),
            supplier_total: input(supplierTotal),
            supplier_invoice_number: `ACCT-BASE-${randomUUID().slice(0, 8)}`,
          },
          { order: orderId },
        );

      await t.test(
        'sale: 235.20 invoiced, 100.00 paid, 22.40 credited, 112.81 refused, cost and margin',
        async () => {
          // Stock of a fresh item at a known cost, so cost of goods and margin
          // are complete figures rather than withheld.
          const stocked = await purchaseReceived(
            [
              {
                ...SALE_BASELINE.lines[0]!,
                quantity: SALE_BASELINE.stock.quantity,
                unitPrice: SALE_BASELINE.stock.unitCost,
                discountPercent: null,
              },
            ],
            null,
            SALE_BASELINE.stock.unitCost,
          );
          const saleItem = stocked.items[0]!;
          const sale = await salesOrder(
            SALE_BASELINE.lines,
            combined.recordId,
            saleItem,
          );
          assert.deepEqual(
            await k.customerCredit(),
            SALE_BASELINE.creditAtRelease,
          );
          await shipAll(
            sale.header.recordId,
            sale.lines,
            SALE_BASELINE.lines,
            saleItem,
          );
          const posted = await invoice(sale.header.recordId);
          assert.match(
            String(k.value(posted, 'customer_invoice', 'number')),
            /^INV-\d{6}$/u,
          );
          assert.deepEqual(
            k.document(posted, 'customer_invoice'),
            SALE_BASELINE.invoice,
          );
          assert.equal(
            k.dueAfterDays(posted, 'customer_invoice', 'invoice_date'),
            SALE_BASELINE.dueAfterDays,
          );
          assert.deepEqual(
            await invoiceLines(posted.recordId),
            SALE_BASELINE.lines,
          );
          // Cost of goods and product margin as the invoice and its order show them.
          const costOf = (values: Record<string, ImmutableJsonValue>) => ({
            cost_of_goods: values[`${ns}:metric.cost_of_goods`] ?? null,
            cost_coverage: values[`${ns}:metric.cost_coverage`] ?? null,
            product_margin: values[`${ns}:metric.product_margin`] ?? null,
          });
          assert.deepEqual(
            {
              invoice: costOf(
                (await k.reread('valuation_customer_invoice', posted.recordId))
                  .values,
              ),
              order: costOf(
                (await k.reread('commercial_order', sale.header.recordId))
                  .values,
              ),
            },
            SALE_BASELINE.cost,
          );

          const payment = await settleInvoice(
            'payment',
            posted.recordId,
            SALE_BASELINE.payment.amount,
          );
          assert.equal(
            money(k.value(payment, 'customer_payment', 'amount')),
            SALE_BASELINE.payment.amount,
          );
          assert.equal(
            k.state(payment, 'customer_payment'),
            SALE_BASELINE.payment.state,
          );
          assert.match(
            String(k.value(payment, 'customer_payment', 'number')),
            /^PAY-\d{6}$/u,
          );
          assert.deepEqual(
            k.document(
              await k.reread('customer_invoice', posted.recordId),
              'customer_invoice',
            ),
            SALE_BASELINE.afterPayment,
          );

          const credit = await settleInvoice(
            'credit',
            posted.recordId,
            SALE_BASELINE.credit.amount,
          );
          assert.equal(
            money(k.value(credit, 'customer_credit', 'amount')),
            SALE_BASELINE.credit.amount,
          );
          assert.equal(
            k.state(credit, 'customer_credit'),
            SALE_BASELINE.credit.state,
          );
          assert.match(
            String(k.value(credit, 'customer_credit', 'number')),
            /^CM-\d{6}$/u,
          );
          const afterCredit = await k.reread(
            'customer_invoice',
            posted.recordId,
          );
          assert.deepEqual(
            k.document(afterCredit, 'customer_invoice'),
            SALE_BASELINE.afterCredit,
          );
          const centsOf = (name: string) => {
            const parsed = parseExact(
              k.value(afterCredit, 'customer_invoice', name),
            )!;
            return toCents(parsed.units, parsed.scale);
          };
          assert.equal(
            formatCents(centsOf('paid_amount') + centsOf('credited_amount')),
            SALE_BASELINE.applied,
          );
          await assert.rejects(
            settleInvoice(
              'payment',
              posted.recordId,
              SALE_BASELINE.refusedPayment.amount,
            ),
            refusedWith(SALE_BASELINE.refusedPayment.code),
            'a customer payment one cent over the open balance was accepted',
          );
          assert.deepEqual(
            k.document(
              await k.reread('customer_invoice', posted.recordId),
              'customer_invoice',
            ),
            SALE_BASELINE.afterCredit,
            'the refused payment changed nothing',
          );
          assert.deepEqual(await k.customerCredit(), SALE_BASELINE.creditAfter);
          assert.equal(
            exact(
              (await k.reread('commercial_order', sale.header.recordId)).values[
                `${ns}:metric.order_to_invoice`
              ],
            ),
            SALE_BASELINE.toInvoiceAfter,
          );
        },
      );

      await t.test(
        'dimes: three 0.10 lines at 5% round per line to 0.03',
        async () => {
          // Three dimes at 5%: per-line rounding, 0.03 tax.
          // The item's CAD price is the floor a line may not go under.
          const priced = await fixture.invoke('item_update', {
            recordId: fixture.item,
            expectedRevision: (await k.reread('item', fixture.item, false))
              .revision,
            patch: {
              [`${ns}:field.item_price_cad`]:
                DIMES_BASELINE.lines[0]!.unitPrice,
            },
          });
          assert.equal(priced.outcome, 'succeeded');
          const dimes = await salesOrder(
            DIMES_BASELINE.lines,
            fixture.taxCode,
            fixture.item,
          );
          await shipAll(
            dimes.header.recordId,
            dimes.lines,
            DIMES_BASELINE.lines,
            fixture.item,
          );
          const dimeInvoice = await invoice(dimes.header.recordId);
          assert.deepEqual(
            k.document(dimeInvoice, 'customer_invoice'),
            DIMES_BASELINE.invoice,
          );
          assert.deepEqual(
            await invoiceLines(dimeInvoice.recordId),
            DIMES_BASELINE.lines,
          );
        },
      );

      await t.test(
        'bill: 134.39 refused, 134.40 posted, matched, 50.00 paid, 84.41 refused, landed 96.00/24.00',
        async () => {
          const {
            items,
            header: purchaseHeader,
            orderLines: purchaseLines,
          } = await purchaseReceived(
            BILL_BASELINE.lines,
            BILL_BASELINE.freight,
            BILL_BASELINE.receiptUnitCost,
          );

          // The supplier's stated total is compared to the cent before posting.
          const draftBill = await draftBillFor(
            purchaseHeader.recordId,
            BILL_BASELINE.refusedSupplierTotal.stated,
          );
          await assert.rejects(
            k.operate('vendor_bill_post', draftBill),
            refusedWith(BILL_BASELINE.refusedSupplierTotal.code),
            'a supplier total one cent off the computed total was accepted',
          );
          const restated = await fixture.invoke('vendor_bill_update', {
            recordId: draftBill.recordId,
            expectedRevision: (
              await k.reread('vendor_bill', draftBill.recordId)
            ).revision,
            patch: {
              [`${ns}:field.vendor_bill_supplier_total`]: input(
                BILL_BASELINE.supplierTotal,
              ),
            },
          });
          assert.equal(restated.outcome, 'succeeded');
          const bill = await k.operate('vendor_bill_post', restated.readBack!);
          assert.match(
            String(k.value(bill, 'vendor_bill', 'number')),
            /^BILL-\d{6}$/u,
          );
          assert.deepEqual(k.document(bill, 'vendor_bill'), BILL_BASELINE.bill);
          assert.equal(
            money(k.value(bill, 'vendor_bill', 'supplier_total')),
            BILL_BASELINE.supplierTotal,
          );
          assert.equal(
            k.dueAfterDays(bill, 'vendor_bill', 'bill_date'),
            BILL_BASELINE.dueAfterDays,
          );
          assert.deepEqual(
            (
              await k.children(
                'vendor_bill_line',
                'vendor_bill_line_bill',
                bill.recordId,
              )
            ).map((record) => k.line(record, 'vendor_bill_line')),
            BILL_BASELINE.lines,
          );
          assert.deepEqual(
            await matchOf(purchaseHeader.recordId, purchaseLines),
            BILL_BASELINE.matchAfterBill,
          );

          const vendorPayment = await k.operate(
            'vendor_payment_post',
            await fixture.create(
              'vendor_payment',
              {
                state: `${ns}:option.vendor_payment_state_draft`,
                payment_date: new Date().toISOString(),
                amount: input(BILL_BASELINE.payment.amount),
                method: `${ns}:option.vendor_payment_method_cheque`,
                reference: `CHQ-${randomUUID().slice(0, 8)}`,
              },
              { bill: bill.recordId },
            ),
          );
          assert.equal(
            money(k.value(vendorPayment, 'vendor_payment', 'amount')),
            BILL_BASELINE.payment.amount,
          );
          assert.equal(
            k.state(vendorPayment, 'vendor_payment'),
            BILL_BASELINE.payment.state,
          );
          assert.deepEqual(
            k.document(
              await k.reread('vendor_bill', bill.recordId),
              'vendor_bill',
            ),
            BILL_BASELINE.afterPayment,
          );
          await assert.rejects(
            (async () =>
              k.operate(
                'vendor_payment_post',
                await fixture.create(
                  'vendor_payment',
                  {
                    state: `${ns}:option.vendor_payment_state_draft`,
                    payment_date: new Date().toISOString(),
                    amount: input(BILL_BASELINE.refusedPayment.amount),
                    method: `${ns}:option.vendor_payment_method_cheque`,
                    reference: `CHQ-${randomUUID().slice(0, 8)}`,
                  },
                  { bill: bill.recordId },
                ),
              ))(),
            refusedWith(BILL_BASELINE.refusedPayment.code),
            'a vendor payment one cent over the open balance was accepted',
          );

          // Landed value per receipt portion: 96.00 and 24.00, 12 a unit.
          assert.deepEqual(await landedOf(items), BILL_BASELINE.landed);
        },
      );

      await t.test(
        'void: three equal freight portions, then the unsettled bill voided',
        async () => {
          // ---- The voided bill: three equal portions, then void ----------------
          const voided = await purchaseReceived(
            VOID_BASELINE.lines,
            VOID_BASELINE.freight,
            VOID_BASELINE.receiptUnitCost,
          );
          const voidBill = await k.operate(
            'vendor_bill_post',
            await draftBillFor(
              voided.header.recordId,
              VOID_BASELINE.bill.total,
            ),
          );
          assert.deepEqual(
            k.document(voidBill, 'vendor_bill'),
            VOID_BASELINE.bill,
          );
          assert.deepEqual(
            await landedOf(voided.items),
            VOID_BASELINE.landedWhileBilled,
          );
          const voidedBill = await k.operate('vendor_bill_void', voidBill);
          assert.deepEqual(
            k.document(
              await k.reread('vendor_bill', voidedBill.recordId),
              'vendor_bill',
            ),
            VOID_BASELINE.afterVoid,
          );
          assert.deepEqual(
            await matchOf(voided.header.recordId, voided.orderLines),
            VOID_BASELINE.matchAfterVoid,
          );
          assert.deepEqual(
            await landedOf(voided.items),
            VOID_BASELINE.landedAfterVoid,
          );
        },
      );

      await t.test(
        'books: nothing written to any ledger, open-item or document-tax table',
        async () => {
          // ---- What does not post --------------------------------------------
          // Neither journey wrote a journal entry, disposition or tax row.
          assert.deepEqual(await k.booksRows(), booksBefore);
          assert.equal(
            SALE_BASELINE.booksRowsWritten + BILL_BASELINE.booksRowsWritten,
            0,
          );
        },
      );
    });
  },
);
