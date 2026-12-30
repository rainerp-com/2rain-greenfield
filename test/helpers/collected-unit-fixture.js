"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.collectedUnitRelease = exports.EXCHANGE_UNIT = exports.RETURN_UNIT = exports.doneOf = exports.SWEEP = exports.COLLECTION = void 0;
/**
 * DELIVER-UNIT-1: the returned-unit company, whose Return opens a check, with
 * two record types more: a Collection whose Done also returns the unit of the
 * rental it links to, and a Sweep whose Done returns those of two rentals.
 */
const booking_slot_exchange_js_1 = require("../../packages/customization/src/booking-slot-exchange.js");
const booking_edges_world_js_1 = require("./booking-edges-world.js");
const returned_unit_setup_js_1 = require("./returned-unit-setup.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const NS = 'northstar.app';
exports.COLLECTION = 'custom_collections';
exports.SWEEP = 'custom_sweeps';
const doneOf = (type) => (0, booking_edges_world_js_1.op)(`${type}_action_done`);
exports.doneOf = doneOf;
exports.RETURN_UNIT = (0, booking_edges_world_js_1.op)(`${three_in_one_setup_js_1.TYPES.rental}_unit_return`);
const job = (type, label, links) => [
    {
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
    },
    ...links.map((link) => ({
        kind: 'addLink',
        entity: (0, three_in_one_setup_js_1.entity)(type),
        label: link,
        target: (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.rental),
    })),
    {
        kind: 'declareLifecycle',
        entity: (0, three_in_one_setup_js_1.entity)(type),
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Finished', role: 'success' }],
        transitions: [{ from: 'Open', to: 'Finished', label: 'Done' }],
    },
    ...links.map((link) => ({
        kind: 'addLinkedStep',
        entity: (0, three_in_one_setup_js_1.entity)(type),
        action: 'Done',
        link: `${NS}:relation.${type}_${link.toLowerCase()}`,
        operation: exports.RETURN_UNIT,
    })),
];
/** The unit of a rental may be exchanged while it is out. */
exports.EXCHANGE_UNIT = `${three_in_one_setup_js_1.TYPES.rental}_unit_exchange`;
const exchangeable = () => (0, booking_slot_exchange_js_1.draftSlotExchange)((0, booking_slot_exchange_js_1.slotExchangeTargets)((0, returned_unit_setup_js_1.composeReturnedUnit)().authored), { action: 'allowExchange', slotId: `${NS}:slot.${three_in_one_setup_js_1.TYPES.rental}_unit` });
/** SERVICE-DUE-1 beside it: a unit is due for a check every 90 days, so the
 * check a return opens is the follow-up of that rule. */
const checkedAgain = () => [
    {
        kind: 'addField',
        entity: (0, three_in_one_setup_js_1.entity)(returned_unit_setup_js_1.CHECK_TYPES.check),
        field: { label: 'Checked on', type: 'date' },
    },
    {
        kind: 'declareDue',
        entity: (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.unit),
        followUp: `${NS}:relation.${returned_unit_setup_js_1.CHECK_TYPES.check}_fleet_unit`,
        label: 'Check due',
        every: '90',
        unit: 'day',
        soonDays: '7',
        doneStates: [`${NS}:state.${returned_unit_setup_js_1.CHECK_TYPES.check}_ready`],
        doneDay: `${NS}:field.${returned_unit_setup_js_1.CHECK_TYPES.check}_checked_on`,
    },
];
const collectedUnitRelease = (due = false) => (0, booking_edges_world_js_1.edgesRelease)([
    ...(due ? checkedAgain() : []),
    exchangeable(),
    ...job(exports.COLLECTION, 'Collections', ['Rental']),
    ...job(exports.SWEEP, 'Sweeps', ['First', 'Second']),
], undefined, undefined, (0, returned_unit_setup_js_1.composeReturnedUnit)());
exports.collectedUnitRelease = collectedUnitRelease;
