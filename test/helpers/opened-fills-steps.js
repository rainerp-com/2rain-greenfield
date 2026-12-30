"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OPENED_FILLS_STEPS = exports.CONFIRM_OPENS = void 0;
/**
 * OPENED-FILLS-1: the hires of `proof-hire-stock-steps.ts`, where Confirm also
 * opens a check, and a hire that starts with a yes/no of its customer. Test
 * words only: no runtime code knows them.
 */
const proof_hire_stock_steps_js_1 = require("./proof-hire-stock-steps.js");
const proof_names_js_1 = require("./proof-names.js");
const returned_unit_setup_js_1 = require("./returned-unit-setup.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const cash = (on) => ({
    kind: 'addField',
    entity: (0, proof_names_js_1.entity)(on),
    field: { label: 'Pays cash', type: 'yesNo' },
});
exports.CONFIRM_OPENS = (0, returned_unit_setup_js_1.opening)({
    from: proof_hire_stock_steps_js_1.HIRE,
    action: /^Confirm/u,
    opens: proof_hire_stock_steps_js_1.CHECK,
    copies: { Name: 'Name' },
});
exports.OPENED_FILLS_STEPS = [
    ...proof_hire_stock_steps_js_1.CHECK_STEPS,
    { name: 'Pays cash', draft: () => (0, three_in_one_setup_js_1.set)([cash('party'), cash(proof_hire_stock_steps_js_1.HIRE)]) },
    {
        name: 'A hire starts as its customer pays',
        draft: () => ({
            kind: 'declareStartingValue',
            entity: (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.HIRE),
            fieldId: (0, proof_names_js_1.field)(`${proof_hire_stock_steps_js_1.HIRE}_pays_cash`),
            from: `${(0, proof_names_js_1.relation)(`${proof_hire_stock_steps_js_1.HIRE}_customer`)} ${(0, proof_names_js_1.field)('custom_party_pays_cash')}`,
        }),
    },
    exports.CONFIRM_OPENS,
];
