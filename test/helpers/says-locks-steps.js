"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LOCK_STEPS = exports.FOUND = exports.CHARGE = void 0;
/**
 * LOST-SAYS-1, part 7: the order of `LOST_OF_SEVERAL`, whose lines have a second,
 * shorter pair of actions: a unit is charged and gone, with no rent, and that is
 * taken back. Such a list takes no coverage; for two products it shares no stock
 * key either, so only the order of the rows keeps two of them apart.
 */
const lost_unit_design_js_1 = require("./lost-unit-design.js");
const lost_of_several_steps_js_1 = require("./lost-of-several-steps.js");
const several_units_steps_js_1 = require("./several-units-steps.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const NS = 'northstar.app';
exports.CHARGE = `${NS}:operation.${several_units_steps_js_1.UNIT}_action_charge_it`;
exports.FOUND = `${NS}:operation.${several_units_steps_js_1.UNIT}_action_it_is_found`;
const CHECK = (0, three_in_one_setup_js_1.entity)('custom_checks');
const step = (0, lost_unit_design_js_1.doesOn)((0, three_in_one_setup_js_1.entity)(several_units_steps_js_1.UNIT));
exports.LOCK_STEPS = [
    // Without the visit that follows a unit: a list with followers waits for the
    // company first, which would hide what is proven here.
    ...lost_of_several_steps_js_1.LOST_OF_SEVERAL.filter((one) => !lost_of_several_steps_js_1.planVisit.includes(one)),
    {
        name: 'Charge it, and back, on the unit',
        draft: (authored) => {
            const back = authored.operations.find((op) => op.operationId === `${NS}:operation.${several_units_steps_js_1.UNIT}_pump_return`);
            const right = back.permission.targetId;
            return {
                kind: 'extendLifecycle',
                entity: (0, three_in_one_setup_js_1.entity)(several_units_steps_js_1.UNIT),
                states: [{ label: 'Charged', role: 'attention' }],
                transitions: [
                    {
                        label: 'Charge it',
                        from: 'Agreed',
                        to: 'Charged',
                        asks: [(0, three_in_one_setup_js_1.field)(`${several_units_steps_js_1.UNIT}_lost_on`)],
                        right,
                    },
                    { label: 'It is found', from: 'Charged', to: 'Agreed', right },
                ],
            };
        },
    },
    {
        name: 'An order has a button that makes a check of it',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Checks', [{ label: 'Name', type: 'text' }]),
            (0, three_in_one_setup_js_1.link)(CHECK, 'Order', (0, three_in_one_setup_js_1.entity)(several_units_steps_js_1.ORDER), false),
            {
                kind: 'declareDocumentGeneration',
                schemaVersion: 'v6',
                label: 'Plan a check',
                source: (0, three_in_one_setup_js_1.entity)(several_units_steps_js_1.ORDER),
                target: {
                    kind: 'create',
                    entity: CHECK,
                    backLink: `${CHECK.replace(':entity.', ':relation.')}_order`,
                    header: [
                        {
                            from: (0, three_in_one_setup_js_1.field)(`${several_units_steps_js_1.ORDER}_name`),
                            to: (0, three_in_one_setup_js_1.field)('custom_checks_name'),
                        },
                    ],
                    repeat: 'eachPress',
                },
            },
        ]),
    },
    step('Charge it', 'End the booking: the Pumps is lost, on Lost on'),
    step('Charge it', 'Write off on the booked Pumps'),
    step('Charge it', 'Add a line to Losses, charged at Replacement price'),
    step('Charge it', 'Take losses from stock', { whenNothing: 'goOn' }),
    step('Charge it', 'Take from stock'),
    step('Charge it', 'Bill losses', { whenNothing: 'goOn' }),
    step('Charge it', 'Issue', {}, 'Bill losses'),
    step('It is found', 'Take back Charge it'),
];
