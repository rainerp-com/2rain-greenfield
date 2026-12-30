"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.unitPairSteps = exports.JOBS = void 0;
/**
 * RECORD-FOLLOWS-2 beside SEVERAL-UNITS-1 (BATCH-275): each unit of an order
 * has a delivery on the day it starts and a collection on the day it ends, both
 * in ONE list of jobs, told apart by a choice their buttons write. Drafts only,
 * no database (trade words: rule 17).
 */
const proof_names_js_1 = require("./proof-names.js");
const several_units_steps_js_1 = require("./several-units-steps.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.JOBS = 'custom_jobs';
const DIRECTION = (0, proof_names_js_1.field)(`${exports.JOBS}_direction`);
const option = (name) => `${proof_names_js_1.N}option.${exports.JOBS}_direction_${name}`;
const made = (as = '') => `${proof_names_js_1.N}operation.${several_units_steps_js_1.UNIT}_jobs${as}_generate`;
const BACK = `_as_${exports.JOBS}_direction_back`;
const action = (name) => `${proof_names_js_1.N}operation.${exports.JOBS}_action_${name}`;
const button = (label, from, more = {}) => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source: (0, proof_names_js_1.entity)(several_units_steps_js_1.UNIT),
    target: {
        kind: 'create',
        entity: (0, proof_names_js_1.entity)(exports.JOBS),
        backLink: (0, proof_names_js_1.relation)(`${exports.JOBS}_unit`),
        header: [{ from: (0, proof_names_js_1.field)(`${several_units_steps_js_1.UNIT}_what`), to: (0, proof_names_js_1.field)(`${exports.JOBS}_name`) }],
        moments: [{ from: (0, proof_names_js_1.field)(`${several_units_steps_js_1.UNIT}_${from}`), to: (0, proof_names_js_1.field)(`${exports.JOBS}_day`) }],
        repeat: 'once',
        ...more,
    },
});
const follows = (madeBy, from) => ({
    name: `The jobs of ${madeBy} follow the unit`,
    draft: () => ({
        kind: 'declareFollower',
        entity: (0, proof_names_js_1.entity)(several_units_steps_js_1.UNIT),
        madeBy,
        dateFrom: (0, proof_names_js_1.field)(`${several_units_steps_js_1.UNIT}_${from}`),
        dateTo: (0, proof_names_js_1.field)(`${exports.JOBS}_day`),
        callOff: [action('call_off')],
    }),
});
exports.unitPairSteps = [
    {
        name: 'One list of jobs',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Jobs', [
                { label: 'Name', type: 'text', required: true },
                { label: 'Direction', type: 'choice', options: ['Out', 'Back'] },
                { label: 'Day', type: 'date', required: false },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.JOBS), 'Unit', (0, proof_names_js_1.entity)(several_units_steps_js_1.UNIT), false),
        ]),
    },
    {
        name: 'Its stages',
        draft: () => ({
            kind: 'declareLifecycle',
            entity: (0, proof_names_js_1.entity)(exports.JOBS),
            initial: 'Planned',
            states: [
                { label: 'Planned' },
                { label: 'Under way' },
                { label: 'Not needed' },
            ],
            transitions: [
                { label: 'Leave', from: 'Planned', to: 'Under way' },
                { label: 'Call off', from: 'Planned', to: 'Not needed', cancels: true },
            ],
        }),
    },
    {
        name: 'The delivery of a unit',
        draft: () => button('Plan delivery', 'starts_at'),
    },
    {
        name: 'The collection of a unit, beside it',
        draft: () => ({
            ...button('Plan collection', 'ends_at', {
                mark: {
                    field: DIRECTION,
                    option: option('back'),
                    first: option('out'),
                },
            }),
            // Where a design is compiled; saved, the service gives them.
            ids: {
                stem: `orders_lines_jobs${BACK}`,
                operationId: made(BACK),
                permissionId: made(BACK).replace(':operation.', ':permission.'),
            },
        }),
    },
    follows(made(), 'starts_at'),
    follows(made(BACK), 'ends_at'),
];
