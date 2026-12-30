"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * FACTS-OF-DATES-1: the designs of the date half compile, read in words, and
 * refuse what has no meaning.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const derived_calculation_js_1 = require("../../packages/canonical-model/src/derived-calculation.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const facts_of_dates_steps_js_1 = require("../helpers/facts-of-dates-steps.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const made = (0, three_in_one_setup_js_1.composeSteps)(facts_of_dates_steps_js_1.DATE_STEPS);
const design = (0, three_in_one_setup_js_1.normalized)(made.authored);
(0, node_test_1.default)('the design composes step by step', () => {
    const targets = (0, index_js_1.customizationTargets)(design);
    const visit = targets.validationTargets.find((t) => t.entityId === (0, proof_names_js_1.entity)(facts_of_dates_steps_js_1.VISIT));
    strict_1.default.ok(visit.linkFields.some((f) => f.label === 'Began' && f.date));
    strict_1.default.ok(targets
        .validationTargets.find((t) => t.entityId === (0, proof_names_js_1.entity)(facts_of_dates_steps_js_1.VISIT_LINES))
        .headerFields.some((f) => f.label === 'Out' && f.date));
    strict_1.default.deepEqual(targets.bookedTimes?.map((o) => o.entityId), [(0, proof_names_js_1.entity)(facts_of_dates_steps_js_1.HIRE.local)]);
});
(0, node_test_1.default)('the approver reads each figure in words', () => {
    const { text } = (0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, three_in_one_setup_js_1.normalized)(made.base),
        to: design,
        storage: [],
    });
    for (const one of [
        'the whole calendar months from “Out” to “Back”, a started day counting as a day (the same date twice is 0 days); empty when the second is before the first',
        "the whole weeks left after its whole months from the header's “Out” to “Checked”",
        'the “Began” of the linked Contract (read when this record is saved)',
        'the whole months, by the calendar, from the first hand-over of “Pumps” until its charge ended (when it was stopped, else collected, else back)',
        'Empty while its charge goes on. It follows a corrected hand-over, stop, collection or return; what is already billed stays.',
    ])
        strict_1.default.ok(text.includes(one), one);
});
(0, node_test_1.default)('264 hours from the owner’s own formula, on one record', () => {
    const bound = (0, line_totals_js_1.bindLineTotals)(design);
    strict_1.default.ok(bound.status === 'bound', JSON.stringify(bound).slice(0, 600));
    const allowed = bound.binding.derived
        .get((0, proof_names_js_1.entity)(facts_of_dates_steps_js_1.VISIT))
        .find((one) => one.fieldId === (0, proof_names_js_1.field)(`${facts_of_dates_steps_js_1.VISIT}_hours_allowed`));
    const value = (out, back) => (0, line_totals_js_1.evaluateDerivedField)(allowed, {
        [(0, proof_names_js_1.field)(`${facts_of_dates_steps_js_1.VISIT}_out`)]: out,
        [(0, proof_names_js_1.field)(`${facts_of_dates_steps_js_1.VISIT}_back`)]: back,
    });
    strict_1.default.deepEqual(value('2026-06-03', '2026-07-20').kind, 'value');
    strict_1.default.equal(value('2026-06-03', '2026-07-20').value, '264');
    strict_1.default.equal(value('2026-07-20', '2026-06-03').kind, 'absent');
    strict_1.default.equal(value('2026-06-03', null).kind, 'absent');
    strict_1.default.equal(line_totals_js_1.MAXIMUM_DERIVED_DEPTH, 4);
});
(0, node_test_1.default)('an older runtime refuses the release; one without the part keeps its floor', () => {
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(design, 0).includes(derived_calculation_js_1.CALENDAR_COUNT_OPERATION_READER));
    strict_1.default.equal((0, line_totals_js_1.lineTotalsReaderFloors)(design)?.bookedTimes, true);
    const before = (0, three_in_one_setup_js_1.normalized)(made.base);
    strict_1.default.ok(!(0, document_posting_engines_js_1.postingOperationReaderFloors)(before, 0).includes(derived_calculation_js_1.CALENDAR_COUNT_OPERATION_READER));
    strict_1.default.equal((0, line_totals_js_1.lineTotalsReaderFloors)(before)?.bookedTimes, false);
});
(0, node_test_1.default)('what has no meaning is refused in words', () => {
    const refused = (value, of = facts_of_dates_steps_js_1.VISIT) => {
        const result = (0, index_js_1.applyCustomizationPatches)(structuredClone(made.authored), [
            index_js_1.CustomizationPatchSchema.parse({
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: (0, proof_names_js_1.entity)(of),
                value,
            }),
        ]);
        if (result.status !== 'applied')
            return JSON.stringify(result);
        const bound = (0, line_totals_js_1.bindLineTotals)((0, three_in_one_setup_js_1.normalized)(result.authored));
        strict_1.default.equal(bound.status, 'refused', JSON.stringify(value));
        return JSON.stringify(bound);
    };
    const count = (from, to) => ({
        kind: 'total',
        label: 'X',
        source: { kind: 'booking', slotId: from, count: to },
    });
    strict_1.default.match(refused(count(`${facts_of_dates_steps_js_1.HIRE_SLOT}_other`, 'months'), facts_of_dates_steps_js_1.HIRE.local), /no such booking role/u);
    strict_1.default.match(refused(count(facts_of_dates_steps_js_1.HIRE_SLOT, 'months')), /no such booking role/u);
    strict_1.default.match(refused({ ...count(facts_of_dates_steps_js_1.HIRE_SLOT, 'months'), scale: 2 }, facts_of_dates_steps_js_1.HIRE.local), /names nothing but the booking role/u);
    // A date is no number, and a number no date, also through a link.
    const target = structuredClone(made.authored);
    target.derivedDecimals.find((one) => one.fieldId === (0, proof_names_js_1.field)(`${facts_of_dates_steps_js_1.VISIT}_contract_months`)).expression = {
        kind: 'path',
        relationIds: [facts_of_dates_steps_js_1.VISIT_CONTRACT],
        fieldId: (0, proof_names_js_1.field)(`${facts_of_dates_steps_js_1.CONTRACT}_began`),
    };
    const bound = (0, line_totals_js_1.bindLineTotals)((0, three_in_one_setup_js_1.normalized)(target));
    strict_1.default.equal(bound.status, 'refused');
    strict_1.default.match(JSON.stringify(bound), /not a number/u);
});
(0, node_test_1.default)('the form refuses two figures of one name and an allowance that is no number', () => {
    const offers = (0, index_js_1.bookedTimeOffers)(design);
    const choice = {
        entityId: (0, proof_names_js_1.entity)(facts_of_dates_steps_js_1.HIRE.local),
        slotId: facts_of_dates_steps_js_1.HIRE_SLOT,
        labels: { months: 'A', weeks: 'B', days: 'C' },
    };
    strict_1.default.ok((0, index_js_1.draftBookedTime)(offers, choice));
    strict_1.default.equal((0, index_js_1.draftBookedTime)(offers, {
        ...choice,
        labels: { months: 'A', weeks: 'a', days: 'C' },
    }), null);
    strict_1.default.equal((0, index_js_1.draftBookedTime)(offers, {
        ...choice,
        allowance: { label: 'D', months: '160', weeks: 'many', days: '8' },
    }), null);
    strict_1.default.equal((0, index_js_1.draftBookedTime)(offers, { ...choice, slotId: 'other' }), null);
});
