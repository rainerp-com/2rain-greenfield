"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.REMINDER_STEPS = exports.REMINDERS = void 0;
/** RECORD-FOLLOWS-1 test case: an invoice that is owed has a reminder. */
const billed_stands_fixture_js_1 = require("./billed-stands-fixture.js");
const proof_names_js_1 = require("./proof-names.js");
const proof2_make_contract_js_1 = require("./proof2-make-contract.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const step = (name, patch) => ({
    name,
    draft: () => patch,
});
exports.REMINDERS = [
    // An invoice that is owed has a reminder.
    step('Reminders', (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Reminder', [{ label: 'Name', type: 'text', required: true }]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)('custom_reminder'), 'Invoice', (0, proof_names_js_1.entity)(proof2_make_contract_js_1.BILL), false),
    ])),
    step('The button of an invoice', {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Plan reminder',
        source: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.BILL),
        target: {
            kind: 'create',
            entity: (0, proof_names_js_1.entity)('custom_reminder'),
            backLink: (0, proof_names_js_1.relation)('custom_reminder_invoice'),
            header: [
                { from: (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.BILL}_name`), to: (0, proof_names_js_1.field)('custom_reminder_name') },
            ],
            repeat: 'once',
        },
    }),
    step('A reminder follows', {
        kind: 'declareFollower',
        entity: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.BILL),
        madeBy: `${proof_names_js_1.N}operation.${proof2_make_contract_js_1.BILL}_reminder_generate`,
        stages: ['open', 'partially_settled', 'settled'].map((one) => `${proof_names_js_1.N}state.${proof2_make_contract_js_1.BILL}_${one}`),
    }),
];
exports.REMINDER_STEPS = [...billed_stands_fixture_js_1.STANDS_STEPS, ...exports.REMINDERS];
