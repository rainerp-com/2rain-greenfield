"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.correctionsRelease = exports.correctionsAuthored = exports.correctionSteps = exports.DAY_STEPS = exports.DAY = exports.CREDIT_NOTES = exports.BACK = exports.CORRECT_PERMISSION = exports.CORRECT = exports.CREDIT = void 0;
/**
 * CLOCK-FIX-1: the application of time-billing-fixture.ts with what puts
 * recorded time right: "Correct time" on Visits (sold exactly as clocked,
 * approved by nobody) and on Jobs (sold only once approved), a credit note
 * whose lines take back lines of the invoice, and the button that drafts the
 * credit on a visit. Calls have none: the right on one record type gives
 * nothing on another. A Work day carries the clock of a person's whole day.
 * Visits are a test case only.
 */
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const time_lists_js_1 = require("./time-lists.js");
const time_billing_fixture_js_1 = require("./time-billing-fixture.js");
const NS = 'northstar.app';
exports.CREDIT = 'custom_credit_notes';
const CORRECT = (local) => `${local}_correct_time`;
exports.CORRECT = CORRECT;
const CORRECT_PERMISSION = (local) => `${NS}:permission.${(0, exports.CORRECT)(local)}`;
exports.CORRECT_PERMISSION = CORRECT_PERMISSION;
exports.BACK = 'custom_visits_time_back_generate';
const entity = (local) => `${NS}:entity.${local}`;
const CREDIT_NOTES = (authored) => (0, index_js_1.draftSettlement)(authored, 'Credit notes', {
    target: entity(time_billing_fixture_js_1.BILL),
    applicationLabel: 'Credit uses',
    prefix: 'CN',
    creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
});
exports.CREDIT_NOTES = CREDIT_NOTES;
exports.DAY = 'custom_work_day';
exports.DAY_STEPS = [
    () => ({
        kind: 'addRecordType',
        label: 'Work day',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    }),
    () => ({ kind: 'declareDayClock', entity: entity(exports.DAY) }),
    () => ({ kind: 'declareTimeCorrections', entity: entity(exports.DAY) }),
];
exports.correctionSteps = [
    exports.CREDIT_NOTES,
    () => ({ kind: 'declareTimeCorrections', entity: entity(time_billing_fixture_js_1.JOB) }),
    () => ({
        kind: 'declareTimeCorrections',
        entity: entity(time_billing_fixture_js_1.VISIT),
        credit: entity(exports.CREDIT),
    }),
    ...exports.DAY_STEPS,
];
const correctionsAuthored = () => (0, time_billing_fixture_js_1.timeBillingAuthored)(undefined, exports.correctionSteps);
exports.correctionsAuthored = correctionsAuthored;
let fixture;
const correctionsRelease = () => 
// With the lists of clocked time, as one press in Customize adds them.
(fixture ??= (0, time_billing_fixture_js_1.releaseOf)((0, time_lists_js_1.withTimeLists)((0, exports.correctionsAuthored)().authored)));
exports.correctionsRelease = correctionsRelease;
