"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STAFF_STEPS = exports.WORKSHOP = exports.OFFICE = void 0;
/**
 * PROOF-2, SCENARIOS-MAKE.md 40: the company of `proof2-make-contract.ts` with
 * the two roles its office and its workshop would be given, by the permissions
 * the role screen offers.
 */
const proof2_make_contract_js_1 = require("./proof2-make-contract.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const may = (type, ...what) => what.map((one) => `${proof_names_js_1.N}permission.${type}_${one}`);
const EVERYBODY = ['legal_entity_read', 'party_read', 'location_read'].map((one) => `${proof_names_js_1.N}permission.${one}`);
exports.OFFICE = {
    name: 'Office',
    permissions: [
        ...EVERYBODY,
        ...may('custom_projects', 'read', 'create', 'update', 'action_agree', 'action_back_to_quote', 'work_orders_generate'),
        ...[
            'custom_sections',
            'custom_sections_lines',
            'custom_sections_tasks',
        ].flatMap((type) => may(type, 'read', 'create', 'update')),
        ...may('custom_sections', 'action_include', 'action_start_work', 'work_orders_generate'),
        ...may('custom_work_orders', 'read', 'create', 'update'),
        ...may('custom_work_orders_lines', 'read', 'create', 'update'),
    ],
};
exports.WORKSHOP = {
    name: 'Workshop',
    permissions: [
        ...EVERYBODY,
        ...may('custom_work_orders', 'read'),
        ...may('custom_work_orders_lines', 'read', 'clock', 'time_entries'),
    ],
};
exports.STAFF_STEPS = [
    ...proof2_make_contract_js_1.CONTRACT_STEPS,
    (0, three_in_one_setup_js_1.role)(exports.OFFICE),
    (0, three_in_one_setup_js_1.role)(exports.WORKSHOP),
];
