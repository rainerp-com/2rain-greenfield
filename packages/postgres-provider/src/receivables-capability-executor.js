import { settlementCapabilityExecutorFactory, } from './settlement-capability-executor.js';
/**
 * Receivables (owner ruling C): an internal invoice (INV-) for an order's
 * shipped and not yet invoiced quantities, a recorded payment (PAY-) and a
 * credit (CM-) against one invoice, and a balance per invoice. Every figure is
 * frozen when its document posts; an invoice is void only while nothing is
 * paid or credited on it, and an order with a live invoice is not reopened
 * (ruling F). No ledger, no provider, no other currency. An order is
 * confirmed here too (SALES-EXTRAS), the one place that reads its customer's
 * credit hold, limit and exposure under a lock on that customer. The
 * settlement executor runs it; this spec names what is Sales'.
 */
export const RECEIVABLES_CAPABILITY_ID = 'northstar.sales:capability.receivables';
export const RECEIVABLES_CAPABILITY_VERSION = 1;
export const RECEIVABLES_SETTLEMENT_SPEC = Object.freeze({
    capabilityId: RECEIVABLES_CAPABILITY_ID,
    eventSchemaVersion: 'northstar.receivables-event/v1',
    refusalReason: 'Only named receivables operations are admitted by this route',
    entities: Object.freeze({
        document: 'customer_invoice',
        line: 'customer_invoice_line',
        payment: 'customer_payment',
        credit: 'customer_credit',
        order: 'sales_order',
        orderLine: 'sales_order_line',
        progress: 'sales_order_shipped',
    }),
    relations: Object.freeze({
        documentOrder: 'customer_invoice_order',
        lineDocument: 'customer_invoice_line_invoice',
        lineOrderLine: 'customer_invoice_line_order_line',
        paymentDocument: 'customer_payment_invoice',
        creditDocument: 'customer_credit_invoice',
        orderLineOrder: 'sales_order_line_order',
        progressOrderLine: 'sales_order_shipped_order_line',
    }),
    fields: Object.freeze({
        documentDate: 'invoice_date',
        counterparty: 'customer_party_id',
        progressQuantity: 'shipped_quantity',
        unitFrom: 'orderLine',
    }),
    actions: Object.freeze([
        ['customer_invoice_post', 'post', 'document'],
        ['customer_invoice_void', 'void', 'document'],
        ['customer_payment_post', 'pay', 'payment'],
        ['customer_credit_post', 'credit', 'credit'],
        ['sales_order_reopen', 'reopen', 'order'],
        ['sales_order_release', 'confirm', 'order'],
    ]),
    datedAtPost: false,
    codes: Object.freeze({
        documentState: 'RECEIVABLES_INVOICE_STATE_CONFLICT',
        orderNotReady: 'RECEIVABLES_ORDER_NOT_INVOICEABLE',
        lineUnpriced: 'RECEIVABLES_LINE_UNPRICED',
        nothingToSettle: 'RECEIVABLES_NOTHING_TO_INVOICE',
        settled: 'RECEIVABLES_INVOICE_SETTLED',
        amountInvalid: 'RECEIVABLES_AMOUNT_INVALID',
        amountExceedsBalance: 'RECEIVABLES_AMOUNT_EXCEEDS_BALANCE',
        orderNotReopenable: 'RECEIVABLES_ORDER_NOT_REOPENABLE',
        orderNotConfirmable: 'RECEIVABLES_ORDER_NOT_CONFIRMABLE',
        customerOnHold: 'CREDIT_HOLD',
        creditLimitExceeded: 'CREDIT_LIMIT_EXCEEDED',
        creditCurrencyMismatch: 'CREDIT_CURRENCY_MISMATCH',
        creditUnstated: 'CREDIT_EXPOSURE_UNSTATED',
    }),
    messages: Object.freeze({
        targetMissing: 'Receivables target is missing or archived',
        authorizationUnbound: 'Receivables authorization is not bound to this execution',
        readBackInexact: 'Receivables change did not read back exactly',
        targetChanged: 'Receivables target changed after authorization',
        recordChanged: 'A receivables record changed during the operation',
        draftPosts: 'Only a draft invoice posts',
        orderNotReady: 'Only a confirmed or closed order is invoiced',
        linesWritten: "An invoice's lines are written when it posts",
        lineUnpriced: 'Every shipped line needs a price, a discount of 0-100% and a stated tax rate before it is invoiced',
        nothingToSettle: 'Every shipped quantity of this order is already invoiced',
        chargesUnpriced: "The order's freight and other fee each need a stated tax rate before they are invoiced",
        voidState: 'Only a posted invoice with nothing settled on it is voided',
        voidSettled: 'An invoice with a payment or a credit is not voided; credit it instead',
        settleDraft: (kind) => `Only a draft ${kind} posts`,
        amountInvalid: 'An amount is a positive figure in whole cents',
        settleState: (kind) => `A ${kind} posts only against an invoice with a balance`,
        exceedsBalance: (kind) => `The ${kind} exceeds the invoice balance`,
        reopenState: 'Only a closed order reopens',
        reopenSettled: 'An invoiced order is not reopened; void its invoices first',
        orderChanged: 'The order changed while it was being confirmed',
        confirmState: 'Only a draft order is confirmed',
        confirmRequired: 'Confirm needs a complete ship-to: street, city, postal code and country',
        customerOnHold: 'This customer is on credit hold; release the hold before confirming its orders',
        creditLimitExceeded: (overBy, currency) => overBy === null
            ? "Confirming this order would exceed the customer's credit limit. You cannot see by how much. Ask somebody who may."
            : `Confirming this order would exceed the customer's credit limit by ${overBy} ${currency}`,
        creditCurrencyMismatch: (limitCurrency) => limitCurrency
            ? `This customer's credit limit is in ${limitCurrency}; confirm its orders in that currency`
            : "This customer's credit limit has no currency; set the customer's currency first",
        creditUnstated: "The customer's credit cannot be checked: price every line and state each charge's tax on this order and on its other confirmed orders",
    }),
    metadataKeys: Object.freeze({
        lines: 'invoicedOrderLineIds',
        document: 'invoiceId',
    }),
    // Confirm (SALES-EXTRAS): a complete ship-to, and the customer's credit.
    confirm: Object.freeze({
        party: 'party',
        limit: 'party_credit_limit',
        hold: 'party_credit_hold',
        currency: 'party_default_currency',
        required: Object.freeze([
            'ship_to_street',
            'ship_to_city',
            'ship_to_postal_code',
            'ship_to_country',
        ]),
    }),
});
export const RECEIVABLES_CAPABILITY_EXECUTOR_FACTORY = settlementCapabilityExecutorFactory(RECEIVABLES_SETTLEMENT_SPEC);
