"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.REPAIR_SHOP = void 0;
const index_js_1 = require("../../packages/domain/src/starters/index.js");
const NAMES = {
    'purchase-orders': { name: 'Parts orders' },
    'goods-receipts': { name: 'Parts received' },
    'supplier-bills': { name: 'Parts bills', prefix: 'PB' },
    'supplier-payments': {
        name: 'Parts payments',
        second: 'Parts payment uses',
        prefix: 'PP',
    },
    'sales-orders': {
        name: 'Repairs',
        header: { type: 'party', label: 'Owner' },
        lines: 'Parts and work',
        quantity: 'Needed',
        columns: [
            { label: 'Charge each', format: 'money' },
            { label: 'Charge', format: 'money' },
        ],
        item: 'Part',
        invoice: { name: 'Counter invoices', amount: 'Charge', prefix: 'CI' },
    },
    'customer-payments': {
        name: 'Counter payments',
        second: 'Counter payment uses',
        prefix: 'CP',
    },
};
exports.REPAIR_SHOP = {
    id: 'repair-shop',
    label: 'Repairs with a counter',
    description: 'Parts in, repairs out.',
    on: 'location',
    steps: [
        ...index_js_1.DISTRIBUTION_STARTER.steps
            .filter((step) => step.kind !== 'parts')
            .map((step) => ({ ...step, ...NAMES[step.id] })),
        ...(0, index_js_1.tradeSteps)({
            buy: {
                step: 'purchase-orders',
                name: 'Parts orders',
                supplier: 'Supplier',
                quantity: 'Ordered',
                price: 'Unit price',
                amount: 'Amount',
            },
            receive: {
                step: 'goods-receipts',
                back: 'Parts sent back',
                again: 'Parts taken again',
            },
            bill: { step: 'supplier-bills', name: 'Parts bills' },
            sell: {
                step: 'sales-orders',
                name: 'Repairs',
                one: 'a repair',
                customer: 'Owner',
                item: 'Part',
                quantity: 'Needed',
                price: 'Charge each',
                amount: 'Charge',
                invoices: 'Counter invoices',
                slip: 'Repair ticket',
            },
        }),
    ],
};
