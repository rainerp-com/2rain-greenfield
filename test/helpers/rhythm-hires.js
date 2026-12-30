"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BILLED = exports.RHYTHM_AHEAD_STEPS = exports.RHYTHM_STEPS = exports.STORE = exports.ruleChoice = exports.HIRE = void 0;
exports.says = says;
exports.historyOnTheClock = historyOnTheClock;
/**
 * RHYTHM-CUSTOMER-1 on PostgreSQL: one kind of hire whose rhythm of billing
 * follows the hire, then its customer, then the company. Drafts only, by the
 * functions of Customize's forms; what a test types is typed as a page does it.
 * Hires and pumps are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const proof_hire_designs_js_1 = require("./proof-hire-designs.js");
const proof_names_js_1 = require("./proof-names.js");
exports.HIRE = (0, proof_hire_designs_js_1.hireType)('Hires', { schedule: 'days28Reached' });
const ruleChoice = (more) => ({
    record: (0, proof_names_js_1.entity)(exports.HIRE.local),
    name: exports.HIRE.rule,
    unit: 'day',
    also: ['week', 'fourWeek'],
    schedule: 'days28Reached',
    rhythm: {},
    currency: 'CAD',
    customer: (0, proof_names_js_1.relation)(`${exports.HIRE.local}_customer`),
    currencyField: (0, proof_names_js_1.field)(`${exports.HIRE.local}_currency`),
    start: (0, proof_names_js_1.field)(`${exports.HIRE.local}_starts_at`),
    end: (0, proof_names_js_1.field)(`${exports.HIRE.local}_ends_at`),
    zone: proof_names_js_1.ZONE,
    slot: `${proof_names_js_1.N}slot.${exports.HIRE.local}_pumps`,
    early: 'actualEnd',
    invoice: { target: (0, proof_names_js_1.entity)(proof_hire_designs_js_1.INVOICE) },
    ...more,
});
exports.ruleChoice = ruleChoice;
const rule = (more) => ({
    name: `${exports.HIRE.label}: price rule`,
    draft: (authored) => (0, index_js_1.draftPriceRule)(authored, (0, exports.ruleChoice)(more)),
});
/** An agreement without anything booked: another trade, the same rule. */
exports.STORE = (0, proof_hire_designs_js_1.hireType)('Agreements');
/** A return may be written down as much as a month late: the same role, drafted
 * with another number of days. */
const lateReturns = (step) => ({
    ...step,
    draft: (authored) => {
        const { patches, ...change } = step.draft(authored);
        const at = patches.findIndex((p) => p.kind === 'declareBookableResource');
        const before = (0, index_js_1.applyCustomizationPatches)(authored, patches.slice(0, at), undefined, true);
        strict_1.default.equal(before.status, 'applied');
        const { authored: made } = before;
        const slot = (0, index_js_1.draftBookingSlot)((0, index_js_1.bookableResourceTargets)(made), (0, index_js_1.bookingOwnerTargets)(made), {
            kind: 'declareBookingSlot',
            bookingSlot: {
                action: 'declare',
                ownerEntityId: (0, proof_names_js_1.entity)(exports.HIRE.local),
                resourceEntityId: (0, proof_names_js_1.entity)(proof_hire_designs_js_1.PUMP),
                role: 'pumps',
                roleLabel: 'Pumps',
                fulfilment: 'tracked',
                maxBackdateDays: 31,
            },
        }, [patches[at]]);
        return {
            ...change,
            patches: patches.map((p) => (p.kind === slot.kind ? slot : p)),
        };
    },
});
const withRule = (last, types = [exports.HIRE]) => (0, proof_hire_designs_js_1.hireSteps)(types).flatMap((step) => step.name === `${exports.HIRE.label}: price rule`
    ? last
    : step.name === `${exports.STORE.label}: price rule`
        ? [
            {
                name: step.name,
                draft: (authored) => {
                    const { slot, early, ...choice } = (0, exports.ruleChoice)({
                        record: (0, proof_names_js_1.entity)(exports.STORE.local),
                        name: exports.STORE.rule,
                        schedule: 'days28',
                        customer: (0, proof_names_js_1.relation)(`${exports.STORE.local}_customer`),
                        currencyField: (0, proof_names_js_1.field)(`${exports.STORE.local}_currency`),
                        start: (0, proof_names_js_1.field)(`${exports.STORE.local}_starts_at`),
                        end: (0, proof_names_js_1.field)(`${exports.STORE.local}_ends_at`),
                    });
                    void [slot, early];
                    return (0, index_js_1.draftPriceRule)(authored, choice);
                },
            },
        ]
        : step.name === exports.HIRE.label
            ? [lateReturns(step)]
            : [step]);
exports.RHYTHM_STEPS = withRule([rule({ invoice: { newLabel: 'Hire invoice', prefix: 'HI' } })], [exports.HIRE, exports.STORE]);
/** The same, where a customer can also ask to be billed ahead: the invoice and
 * its credit note are there before the rule. */
exports.RHYTHM_AHEAD_STEPS = withRule([
    {
        name: 'A fee charged once brings the invoice',
        draft: (authored) => (0, index_js_1.draftPriceRule)(authored, {
            record: (0, proof_names_js_1.entity)(exports.HIRE.local),
            name: 'Delivery',
            unit: 'atStart',
            schedule: 'end',
            currency: 'CAD',
            customer: (0, proof_names_js_1.relation)(`${exports.HIRE.local}_customer`),
            currencyField: (0, proof_names_js_1.field)(`${exports.HIRE.local}_currency`),
            start: (0, proof_names_js_1.field)(`${exports.HIRE.local}_starts_at`),
            end: (0, proof_names_js_1.field)(`${exports.HIRE.local}_ends_at`),
            zone: proof_names_js_1.ZONE,
            invoice: { newLabel: 'Hire invoice', prefix: 'HI' },
        }),
    },
    {
        name: 'A credit note that takes invoice lines back',
        draft: (authored) => (0, index_js_1.draftSettlement)(authored, 'Hire credit', {
            target: (0, proof_names_js_1.entity)(proof_hire_designs_js_1.INVOICE),
            applicationLabel: 'Use hire credit',
            prefix: 'HC',
            creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
        }),
    },
    rule({ rhythm: { ahead: true } }),
]);
exports.BILLED = {
    days: 'billed_every_so_many_days',
    day: 'billed_monthly_through_this_day',
    done: 'billed_when_it_is_done',
    ahead: 'billed_ahead',
};
/** What a record says about how often it is billed, typed on it now. */
async function says(w, type, id, what) {
    // A field added to a ready-made record type carries `custom_` in its ID.
    const own = type.startsWith('custom_') ? type : `custom_${type}`;
    await w.press(`${type}_update`, {
        ...(await w.onRecord(type, id)),
        patch: Object.fromEntries(Object.entries(what).map(([k, value]) => [
            (0, proof_names_js_1.field)(`${own}_${exports.BILLED[k]}`),
            // A page types a whole number as text.
            typeof value === 'number' ? String(value) : value,
        ])),
    });
}
/** The history of a record on the test's clock too: bookings are confirmed by
 * it, so what a customer said then must be kept by the same one. */
async function historyOnTheClock(w) {
    await w.pool.query(`
    CREATE FUNCTION public.history_on_the_clock() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
      NEW.recorded_at := (SELECT instant FROM public.booking_test_clock) + (clock_timestamp() - statement_timestamp());
      RETURN NEW; END $$`);
    await w.pool.query('CREATE TRIGGER history_on_the_clock BEFORE INSERT ON platform.trust_business_change_documents FOR EACH ROW EXECUTE FUNCTION public.history_on_the_clock()');
}
