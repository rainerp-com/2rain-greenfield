"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TWO_ACCOUNT_STEPS = exports.REASON_STEPS = void 0;
/**
 * BATCH-276: the hires of `rhythm-hires.ts` beside what this batch joins: an
 * exchange that asks for a reason, and an invoice whose lines go to two
 * accounts. Drafts only, no database.
 */
const booking_slot_exchange_js_1 = require("../../packages/customization/src/booking-slot-exchange.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const line_account_design_js_1 = require("./line-account-design.js");
const proof_hire_designs_js_1 = require("./proof-hire-designs.js");
const proof_names_js_1 = require("./proof-names.js");
const rhythm_hires_js_1 = require("./rhythm-hires.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.REASON_STEPS = [
    ...rhythm_hires_js_1.RHYTHM_STEPS,
    {
        name: 'An exchange asks for its reason',
        draft: (authored) => (0, booking_slot_exchange_js_1.draftSlotExchange)((0, booking_slot_exchange_js_1.slotExchangeTargets)((0, three_in_one_setup_js_1.normalized)(authored)), {
            action: 'allowExchange',
            slotId: `${proof_names_js_1.N}slot.${rhythm_hires_js_1.HIRE.local}_pumps`,
            askReason: true,
        }),
    },
];
const credit = rhythm_hires_js_1.RHYTHM_AHEAD_STEPS.at(-2);
/** The time goes to 4000 and the fee to 4500, on one invoice. */
exports.TWO_ACCOUNT_STEPS = [
    ...rhythm_hires_js_1.RHYTHM_AHEAD_STEPS.slice(0, -3),
    {
        name: 'A hire invoice whose lines choose between two accounts',
        draft: () => {
            const patches = (0, linked_document_draft_js_1.openDocument)((0, proof_names_js_1.entity)(proof_hire_designs_js_1.INVOICE), 'Hire invoice', (0, proof_names_js_1.entity)('party'), 'HI', 'debit', 'receivable');
            return (0, three_in_one_setup_js_1.set)([
                ...patches.slice(0, -1),
                {
                    ...patches.at(-1),
                    allowedRoleIds: [line_account_design_js_1.OTHER_INCOME, line_account_design_js_1.REVENUE],
                    lineChoosesAccount: true,
                },
            ]);
        },
    },
    {
        name: 'A fee charged once, onto 4500',
        draft: (authored) => {
            const { also, rhythm, slot, early, ...rest } = (0, rhythm_hires_js_1.ruleChoice)({
                name: 'Delivery',
                unit: 'atStart',
                schedule: 'days28',
                invoice: { target: (0, proof_names_js_1.entity)(proof_hire_designs_js_1.INVOICE), roleId: line_account_design_js_1.OTHER_INCOME },
            });
            void [also, rhythm, slot, early];
            return (0, index_js_1.draftPriceRule)(authored, rest);
        },
    },
    credit,
    {
        name: 'The time, onto 4000',
        draft: (authored) => (0, index_js_1.draftPriceRule)(authored, (0, rhythm_hires_js_1.ruleChoice)({
            rhythm: { ahead: true },
            invoice: { target: (0, proof_names_js_1.entity)(proof_hire_designs_js_1.INVOICE), roleId: line_account_design_js_1.REVENUE },
        })),
    },
];
