"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SWAP_STEPS = void 0;
/**
 * LINK-SET-LATER S3, C3: the exchange of EXCHANGE-ASKS-1 whose Swap also takes
 * the customer of its hire, and may be put on another one later. Test words
 * only (rule 17).
 */
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const exchange_asks_steps_js_1 = require("./exchange-asks-steps.js");
const link_later_change_js_1 = require("./link-later-change.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const asks = (0, exchange_asks_steps_js_1.exchangeStep)(exchange_asks_steps_js_1.ASKS);
exports.SWAP_STEPS = [
    ...exchange_asks_steps_js_1.ASKS_STEPS.flatMap((step) => step.name === asks.name
        ? [
            {
                name: 'A swap is for a customer',
                draft: () => (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exchange_asks_steps_js_1.SWAP), 'Customer', (0, proof_names_js_1.entity)('party'), false),
            },
            (0, exchange_asks_steps_js_1.exchangeStep)({
                ...exchange_asks_steps_js_1.ASKS,
                writeDown: {
                    ...exchange_asks_steps_js_1.writeDown,
                    copies: [
                        ...exchange_asks_steps_js_1.writeDown.copies,
                        {
                            to: (0, proof_names_js_1.relation)(`${exchange_asks_steps_js_1.SWAP}_customer`),
                            from: (0, proof_names_js_1.relation)(`${exchange_asks_steps_js_1.HIRE}_customer`),
                        },
                    ],
                },
            }),
        ]
        : [step]),
    {
        name: 'Invoices are typed by hand, and name their hire',
        draft: () => (0, three_in_one_setup_js_1.set)([
            ...(0, linked_document_draft_js_1.openDocument)((0, proof_names_js_1.entity)('custom_bill'), 'Bill', (0, proof_names_js_1.entity)('party'), 'B'),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)('custom_bill'), 'For hire', (0, proof_names_js_1.entity)(exchange_asks_steps_js_1.HIRE), false),
        ]),
    },
    {
        name: 'Whom a swap is for may be changed later',
        draft: () => (0, link_later_change_js_1.mayChange)(exchange_asks_steps_js_1.SWAP, ['customer']),
    },
    {
        name: 'Whom a hire is for may be changed later',
        draft: () => (0, link_later_change_js_1.mayChange)(exchange_asks_steps_js_1.HIRE, ['customer']),
    },
];
