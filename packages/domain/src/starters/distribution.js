import { billFirstSteps } from './bill-first-steps.js';
import { tradeSteps } from './trade-steps.js';
/**
 * STARTER-INSTALL-1: the first starter, as data. Each step is the choices a
 * person makes on one Builder form today, in the order they make them; a
 * step names another step (or an installed record type) where its form asks
 * for a link. Nothing here runs: `packages/customization/src/starter.ts` is
 * the generic runner, and another starter is another list like this one.
 */
export const DISTRIBUTION_STARTER = {
    id: 'distribution',
    label: 'Buy, stock and sell goods',
    description: 'Purchase orders, goods receipts, supplier bills and payments, then sales orders with customer invoices and payments.',
    on: 'location',
    steps: [
        {
            id: 'purchase-orders',
            kind: 'record',
            about: 'What you ordered from a supplier, and what is still on order.',
            name: 'Purchase orders',
            header: { type: 'party', label: 'Supplier' },
            lines: 'Order lines',
            quantity: 'Ordered',
            columns: [
                { label: 'Unit', format: 'shortCode' },
                { label: 'Unit price', format: 'exactDecimal' },
                { label: 'Amount', format: 'money' },
            ],
            item: 'Product',
            stock: 'supply',
        },
        {
            id: 'goods-receipts',
            kind: 'record',
            about: 'Goods that arrived against a purchase order, at their cost.',
            name: 'Goods receipts',
            header: { step: 'purchase-orders', label: 'Purchase order' },
            lines: 'Received lines',
            quantity: 'Received',
            item: 'Product',
            stock: 'receiveAgainstSupplyWithCost',
        },
        {
            id: 'supplier-bills',
            kind: 'bill',
            about: 'What a supplier charges for goods you received.',
            name: 'Supplier bills',
            prefix: 'BILL',
            receipt: 'goods-receipts',
            account: 'party',
            item: 'item',
            compare: {
                step: 'purchase-orders',
                account: 'Supplier',
                price: 'Unit price',
            },
        },
        {
            id: 'supplier-payments',
            kind: 'settlement',
            about: 'Money you pay a supplier, applied to their bills.',
            name: 'Supplier payments',
            second: 'Supplier payment uses',
            prefix: 'PAY',
            settles: { step: 'supplier-bills' },
        },
        {
            id: 'sales-orders',
            kind: 'record',
            about: 'What a customer ordered, shipped from stock and invoiced.',
            name: 'Sales orders',
            header: { type: 'party', label: 'Customer' },
            lines: 'Order lines',
            quantity: 'Ordered',
            columns: [
                { label: 'Unit price', format: 'money' },
                { label: 'Amount', format: 'money' },
            ],
            item: 'Product',
            stock: 'demandAndTakeWithCost',
            invoice: { name: 'Customer invoices', amount: 'Amount', prefix: 'INV' },
        },
        {
            id: 'customer-payments',
            kind: 'settlement',
            about: 'Money a customer pays you, applied to their invoices.',
            name: 'Customer payments',
            second: 'Customer payment uses',
            prefix: 'RCPT',
            settles: { step: 'sales-orders', part: 'invoice' },
        },
        ...tradeSteps({
            buy: {
                step: 'purchase-orders',
                name: 'Purchase orders',
                supplier: 'Supplier',
                quantity: 'Ordered',
                price: 'Unit price',
                amount: 'Amount',
            },
            receive: {
                step: 'goods-receipts',
                back: 'Returned to supplier',
                again: 'Return taken back',
            },
            bill: { step: 'supplier-bills', name: 'Supplier bills' },
            sell: {
                step: 'sales-orders',
                name: 'Sales orders',
                one: 'an order',
                customer: 'Customer',
                item: 'Product',
                quantity: 'Ordered',
                price: 'Unit price',
                amount: 'Amount',
                invoices: 'Customer invoices',
                slip: 'Packing slip',
            },
        }),
        ...billFirstSteps({
            buy: {
                step: 'purchase-orders',
                name: 'Purchase orders',
                supplier: 'Supplier',
                item: 'Product',
                quantity: 'Ordered',
                price: 'Unit price',
                amount: 'Amount',
            },
            receive: {
                step: 'goods-receipts',
                name: 'Goods receipts',
                order: 'Purchase order',
                item: 'Product',
                quantity: 'Received',
            },
            bill: { step: 'supplier-bills', name: 'Supplier bills' },
            paper: { name: 'Supplier papers' },
            loose: {
                arrivals: 'Arrivals without an order',
                bills: 'Bills without an order',
                prefix: 'NOB',
            },
        }),
    ],
};
