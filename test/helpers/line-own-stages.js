"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hireSteps = exports.RETIRE_WHEN_BACK = void 0;
/**
 * PARTS-BY-SECTION-1, C1: a hire whose lines have stages of their own (Out,
 * Back), and a machine that is only retired once every such line is Back. The
 * change names no record above the line, as it was drafted before a condition
 * could look through one.
 */
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const HIRE = 'custom_hires';
const LINE = `${HIRE}_lines`;
const MACHINE = 'custom_machines';
const name = [{ label: 'Name', type: 'text', required: true }];
exports.RETIRE_WHEN_BACK = {
    kind: 'guardMove',
    entity: (0, proof_names_js_1.entity)(MACHINE),
    action: 'Retire',
    requires: {
        kind: 'linkedHereIn',
        link: (0, proof_names_js_1.relation)(`${LINE}_machine`),
        states: ['Back'],
        whenNone: 'allow',
    },
};
const lifecycle = (of, states, action) => ({
    kind: 'declareLifecycle',
    entity: (0, proof_names_js_1.entity)(of),
    initial: states[0],
    states: states.map((label) => ({ label })),
    transitions: [{ label: action, from: states[0], to: states[1] }],
});
const hireSteps = (hireHasStages) => [
    {
        name: 'Machines',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Machines', name),
            lifecycle(MACHINE, ['In use', 'Retired'], 'Retire'),
        ]),
    },
    {
        name: 'Hires with a line for each machine',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Hires', name),
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(HIRE),
                label: 'Machines',
                fields: [{ label: 'What', type: 'text', required: true }],
            },
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(LINE), 'Machine', (0, proof_names_js_1.entity)(MACHINE), false),
            ...(hireHasStages
                ? [lifecycle(HIRE, ['Draft', 'Closed'], 'Close')]
                : []),
        ]),
    },
    {
        name: 'Each line is out, then back',
        draft: () => lifecycle(LINE, ['Out', 'Back'], 'Bring back'),
    },
    { name: 'Retired once every line is back', draft: () => exports.RETIRE_WHEN_BACK },
];
exports.hireSteps = hireSteps;
