"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.collectionSteps = exports.COLLECTION = void 0;
/**
 * RECORD-FOLLOWS-1 beside SEVERAL-UNITS-1 (BATCH-274): each unit of an order
 * has one collection for the day it stops, made by a button on its line and
 * called off with it. Drafts only, no database (trade words: rule 17).
 */
const proof_names_js_1 = require("./proof-names.js");
const several_units_steps_js_1 = require("./several-units-steps.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.COLLECTION = 'custom_collections';
const action = (name) => `${proof_names_js_1.N}operation.${exports.COLLECTION}_action_${name}`;
exports.collectionSteps = [
    {
        name: 'A collection of a unit',
        draft: () => (0, three_in_one_setup_js_1.set)([
            {
                kind: 'addField',
                entity: (0, proof_names_js_1.entity)(several_units_steps_js_1.UNIT),
                field: { label: 'Stops on', type: 'date', required: false },
            },
            (0, three_in_one_setup_js_1.recordType)('Collections', [
                { label: 'Name', type: 'text', required: true },
                { label: 'Day', type: 'date', required: false },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.COLLECTION), 'Unit', (0, proof_names_js_1.entity)(several_units_steps_js_1.UNIT), false),
        ]),
    },
    {
        name: 'Its stages',
        draft: () => ({
            kind: 'declareLifecycle',
            entity: (0, proof_names_js_1.entity)(exports.COLLECTION),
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
        name: 'The button on the unit',
        draft: () => ({
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Plan collection',
            source: (0, proof_names_js_1.entity)(several_units_steps_js_1.UNIT),
            target: {
                kind: 'create',
                entity: (0, proof_names_js_1.entity)(exports.COLLECTION),
                backLink: (0, proof_names_js_1.relation)(`${exports.COLLECTION}_unit`),
                header: [
                    { from: (0, proof_names_js_1.field)(`${several_units_steps_js_1.UNIT}_what`), to: (0, proof_names_js_1.field)(`${exports.COLLECTION}_name`) },
                    { from: (0, proof_names_js_1.field)(`${several_units_steps_js_1.UNIT}_stops_on`), to: (0, proof_names_js_1.field)(`${exports.COLLECTION}_day`) },
                ],
                repeat: 'once',
            },
        }),
    },
    {
        name: 'A collection follows its unit',
        draft: () => ({
            kind: 'declareFollower',
            entity: (0, proof_names_js_1.entity)(several_units_steps_js_1.UNIT),
            madeBy: `${proof_names_js_1.N}operation.${several_units_steps_js_1.UNIT}_collections_generate`,
            dateFrom: (0, proof_names_js_1.field)(`${several_units_steps_js_1.UNIT}_stops_on`),
            dateTo: (0, proof_names_js_1.field)(`${exports.COLLECTION}_day`),
            callOff: [action('call_off')],
        }),
    },
];
