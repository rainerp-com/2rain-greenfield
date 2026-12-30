"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STAFFED_STEPS = exports.WORKSHOP_TECHNICIAN = void 0;
/**
 * PROOF-2, SCENARIOS-REPAIR.md: the jobs of PROOF-1 with an estimate beside
 * them, and the role a technician would be given, by the words the role
 * screen shows: jobs, their time and parts, and nothing that bills, closes,
 * reopens or cancels (rule 17: a test case only).
 */
const proof_jobs_js_1 = require("./proof-jobs.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.WORKSHOP_TECHNICIAN = {
    name: 'Workshop technician',
    permissions: [
        'Jobs read',
        'Parts read',
        'Clock in on Jobs',
        'See Jobs time',
        'Take parts from stock on Jobs',
        'Take and put back parts on Jobs',
        'Jobs parts slip read',
        'Lines read (Jobs parts slip)',
        'Complete',
        'legal_entity read',
        'item read',
        'location read',
        'inventory_movement read',
    ],
};
exports.STAFFED_STEPS = [
    ...proof_jobs_js_1.JOB_STEPS.filter(({ name }) => ![
        'Charges',
        'An invoice says from when to when it collects',
        'Collect charges',
        'Payments',
        'Deposits held',
        'Money given back',
    ].includes(name)),
    (0, three_in_one_setup_js_1.role)(exports.WORKSHOP_TECHNICIAN),
];
