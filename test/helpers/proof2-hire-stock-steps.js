"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LATER_STEPS = void 0;
/**
 * PROOF-2, SCENARIOS-HIRE.md: the company of `proof-hire-stock-steps.ts`, whose
 * pumps are stock, with what has been built since: hand-overs and returns are
 * corrected, dates changed, down time and a stop of the rent recorded, and the
 * delivery and the collection job move the pump. Drafts only, no database.
 *
 * Hires, pumps and jobs are a test case only (rule 17).
 */
const booking_slot_corrections_js_1 = require("../../packages/customization/src/booking-slot-corrections.js");
const booking_slot_dates_js_1 = require("../../packages/customization/src/booking-slot-dates.js");
const booking_slot_pause_js_1 = require("../../packages/customization/src/booking-slot-pause.js");
const booking_slot_stop_js_1 = require("../../packages/customization/src/booking-slot-stop.js");
const proof_names_js_1 = require("./proof-names.js");
const proof_hire_stock_steps_js_1 = require("./proof-hire-stock-steps.js");
const proof2_hire_money_steps_js_1 = require("./proof2-hire-money-steps.js");
const settings = [
    {
        name: 'A hand-over or a return can be corrected',
        draft: (authored) => (0, booking_slot_corrections_js_1.draftSlotCorrections)((0, booking_slot_corrections_js_1.slotCorrectionsTargets)(authored), {
            action: 'allowCorrections',
            slotId: proof_hire_stock_steps_js_1.SLOT,
        }),
    },
    {
        name: 'The dates of a hire can be changed',
        draft: (authored) => (0, booking_slot_dates_js_1.draftSlotDates)((0, booking_slot_dates_js_1.slotDatesTargets)(authored), {
            action: 'allowDates',
            slotId: proof_hire_stock_steps_js_1.SLOT,
        }),
    },
    {
        name: 'Down time of the pump on a hire',
        draft: (authored) => (0, booking_slot_pause_js_1.draftSlotPause)((0, booking_slot_pause_js_1.slotPauseTargets)(authored), {
            action: 'recordDownTime',
            slotId: proof_hire_stock_steps_js_1.SLOT,
        }),
    },
    {
        name: 'The rent can stop before the return',
        draft: (authored) => (0, booking_slot_stop_js_1.draftSlotStop)((0, booking_slot_stop_js_1.slotStopTargets)(authored), {
            action: 'allowChargeStop',
            slotId: proof_hire_stock_steps_js_1.SLOT,
        }),
    },
];
const collected = [
    {
        name: 'A collection job is done by Collected',
        draft: () => ({
            kind: 'extendLifecycle',
            entity: (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.JOB),
            states: [],
            transitions: [{ label: 'Collected', from: 'Planned', to: 'Done' }],
        }),
    },
    {
        name: 'Collected takes the pump back',
        draft: () => ({
            kind: 'addLinkedStep',
            entity: (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.JOB),
            action: 'Collected',
            link: (0, proof_names_js_1.relation)(`${proof_hire_stock_steps_js_1.JOB}_hire`),
            operation: `${proof_names_js_1.N}operation.${proof_hire_stock_steps_js_1.HIRE}_pump_return`,
        }),
    },
];
exports.LATER_STEPS = [
    ...proof_hire_stock_steps_js_1.STOCK_STEPS,
    ...settings,
    proof_hire_stock_steps_js_1.deliveredHandsOver,
    ...collected,
    ...proof2_hire_money_steps_js_1.FEE_STEPS,
];
