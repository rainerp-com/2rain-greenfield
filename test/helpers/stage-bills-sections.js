"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SECTION_STEPS = void 0;
/**
 * STAGE-BILLS-1: work agreed in sections, as PROOF-2 sets it up, whose deposit
 * is typed once on the project: "Finish" of a section bills all of it, and its
 * part of the deposit is worked out.
 */
const proof2_make_contract_js_1 = require("./proof2-make-contract.js");
const proof_names_js_1 = require("./proof-names.js");
const stage_bills_steps_js_1 = require("./stage-bills-steps.js");
const BILLS = 'A section is billed up to a percent, less its deposit';
const at = proof2_make_contract_js_1.CONTRACT_STEPS.findIndex(({ name }) => name === BILLS);
exports.SECTION_STEPS = [
    ...proof2_make_contract_js_1.CONTRACT_STEPS.slice(0, at),
    {
        name: 'The deposit of a project',
        draft: () => ({
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.DEAL),
            field: {
                label: 'Deposit agreed',
                type: 'money',
                currency: { kind: 'stored', fieldId: (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.DEAL}_currency`) },
            },
        }),
    },
    {
        name: 'A section is billed up to a percent',
        draft: (authored) => {
            const member = structuredClone(proof2_make_contract_js_1.CONTRACT_STEPS[at].draft(authored));
            delete member.target.lines.share.deposit;
            return member;
        },
    },
    (0, stage_bills_steps_js_1.rulesOf)('Bill up to', {
        deposit: {
            relationId: (0, proof_names_js_1.relation)(`${proof2_make_contract_js_1.SECTION}_project`),
            fieldId: (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.DEAL}_deposit_agreed`),
            currencyFieldId: (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.DEAL}_currency`),
        },
        upTo: [{ stateId: `${proof_names_js_1.N}state.${proof2_make_contract_js_1.SECTION}_done`, percent: '100' }],
    }),
    (0, stage_bills_steps_js_1.whenReached)(proof2_make_contract_js_1.SECTION, 'Finish'),
    ...proof2_make_contract_js_1.CONTRACT_STEPS.slice(at + 1),
];
