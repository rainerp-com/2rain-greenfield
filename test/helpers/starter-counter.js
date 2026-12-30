"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.COUNTER = void 0;
const starter_repair_shop_js_1 = require("./starter-repair-shop.js");
const step = (id) => starter_repair_shop_js_1.REPAIR_SHOP.steps.find((one) => one.id === id);
const papers = step('papers');
exports.COUNTER = {
    id: 'counter',
    label: 'A repair counter',
    description: 'Repairs with parts from stock, billed at the counter.',
    on: 'location',
    steps: [
        step('sales-orders'),
        step('list-price'),
        step('customer-returns'),
        {
            ...step('credit-notes'),
            name: 'Money off',
            second: 'Money off uses',
            prefix: 'MO',
        },
        step('return-credit'),
        {
            ...step('customer-refunds'),
            name: 'Paid back',
            second: 'Paid back uses',
            prefix: 'PBK',
        },
        ...(papers.kind === 'parts'
            ? [
                {
                    ...papers,
                    name: 'Papers of a repair',
                    about: 'Two papers: the repair with its prices, and the repair ticket with the parts as they were typed.',
                    needs: ['sales-orders'],
                    parts: papers.parts.slice(0, 2),
                },
            ]
            : []),
    ],
};
