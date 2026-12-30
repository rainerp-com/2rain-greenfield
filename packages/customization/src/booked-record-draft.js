import { preparedBillsHosts } from './apply/declare-prepared-bills.js';
import { isDeepStrictEqual } from 'node:util';
import { COMPANY_ACCESS_INDEX } from '@north-star/canonical-model';
import { hasBillingPriceReached, } from '../../canonical-model/src/billing.js';
import { applyCustomizationPatches } from './apply.js';
import { recordTypeEntityId, slug } from './apply/shared.js';
import { bindingWords } from './billing-binding.js';
import { draftRatePlanBinding, ratePlanBindingTargets, } from './billing-binding-draft.js';
import { bookableResourceTargets, bookingOwnerTargets, DEFAULT_CORRECTION_AGE_DAYS, draftBookableResource, draftBookingSlot, } from './booking-slot.js';
import { chargeStagesSentence, lineStagesSentence } from './charge-stages.js';
import { slotStockTargets } from './booking-slot-stock.js';
import { draftBookingStates } from './booking-states.js';
import { contractChoice, contractConsentId, contractConsentRevision, contractMembers, contractSentences, } from './contract-draft.js';
import { stateFieldOf } from './guard-move.js';
import { editableStageLabels } from './signed-terms.js';
import { draftMoveApproval } from './move-approval-draft.js';
import { NAMED_APPROVER_WAITS } from './render.js';
import { CONSENT_REVISION_UNREAD } from './signature-consent.js';
import { slotExchangeMember, slotExchangeSentence, } from './booking-slot-exchange.js';
import { slotCorrectionsMember, slotCorrectionsSentence, } from './booking-slot-corrections.js';
import { slotDatesMember, slotDatesSentence } from './booking-slot-dates.js';
import { allowsExchange } from './stocked-booking-draft.js';
import { openDocument } from './linked-document-draft.js';
import { parseCustomizationPatch, pinCompiledPostings, preparePatchForRecording, } from './patch.js';
import { catalogDefinition } from './document-generation-draft.js';
import { EARLY_START_EFFECTS } from './early-start-words.js';
import { slotStockMembers, stockLinkMembers, } from './stocked-booking-draft.js';
import { calendarMonthWords, closingDayWords, monthCountWords, EACH_PERIOD_WORDS, PRICE_LENGTH_WORDS, PERCENTAGES_REMADE_WORDS, PERCENTAGES_WORDS, FIRST_TIME_BILL_WORDS, PRICE_REACHED_WORDS, PRICING_WINDOW_WORDS, } from './pricing-window-words.js';
import { pricedByKey, pricedBySentences, } from './priced-by-words.js';
import { oncePerRelease } from './release-authored.js';
import { rhythmSentences } from './rhythm-words.js';
import { withUnusedTimeCredit } from './unused-time-draft.js';
export const MAX_BOOKED_AMOUNTS = 3;
/** The stages a booked record can be given. Each action has its own name, so
 * the three ways to cancel do too. */
export const BOOKED_STAGES = Object.freeze({
    initial: 'Quote',
    approve: 'Approve',
    /** The action that makes the agreement, and the one stage that books. */
    contract: 'Contract',
    booking: 'Contracted',
    /** The way back of a contracted record whose dates or terms change. */
    change: 'Change the contract',
    states: [
        { label: 'Quote' },
        { label: 'Approved', role: 'inProgress', locked: true },
        { label: 'Contracted', role: 'inProgress', locked: true },
        { label: 'Closed', role: 'success', locked: true },
        { label: 'Cancelled', role: 'blocked', locked: true },
    ],
    transitions: [
        { label: 'Approve', from: 'Quote', to: 'Approved' },
        { label: 'Revise', from: 'Approved', to: 'Quote' },
        { label: 'Contract', from: 'Approved', to: 'Contracted' },
        // Refused while the unit is held, confirmed or out (the booking limit).
        { label: 'Change the contract', from: 'Contracted', to: 'Quote' },
        { label: 'Close', from: 'Contracted', to: 'Closed' },
        { label: 'Cancel quote', from: 'Quote', to: 'Cancelled', cancels: true },
        {
            label: 'Cancel approved',
            from: 'Approved',
            to: 'Cancelled',
            cancels: true,
        },
        {
            label: 'Cancel contract',
            from: 'Contracted',
            to: 'Cancelled',
            cancels: true,
        },
    ],
});
export const PRICE_UNITS = [
    'hour',
    'day',
    'week',
    'fourWeek',
    'month',
    'atStart',
    'atEnd',
    'eachMonth',
    'each28Days',
    'eachQuarter',
];
export const isPriceUnit = (value) => PRICE_UNITS.some((unit) => unit === value);
/** RATE-CARD-1: the time prices one rule can hold together, shortest first. */
export const TIME_PRICE_UNITS = [
    'hour',
    'day',
    'week',
    'fourWeek',
    'month',
];
/** What one price buys, in the words every screen shows beside an amount. */
export const PRICE_UNIT_WORDS = {
    hour: 'per hour',
    day: 'per day',
    week: 'per week',
    fourWeek: 'per 4 weeks (28 days)',
    month: 'per month',
    atStart: 'once, at the start',
    atEnd: 'once, at the end',
    eachMonth: 'a fixed amount every month',
    each28Days: 'a fixed amount every 28 days',
    eachQuarter: 'a fixed amount every 3 months',
};
/** REPEAT-BILL-1: a fixed amount that repeats is usually billed when each of
 * its periods has ended. */
const REPEATS = {
    eachMonth: 'month',
    each28Days: 'days28',
    eachQuarter: 'quarter',
};
const repeats = (unit) => Object.hasOwn(REPEATS, unit);
export const REPEATING_PRICE_WORDS = 'A fixed amount that repeats counts from the start and is billed when its period has ended: the amount for January is billed on 1 February. One that starts on the 31st ends on the last day of a shorter month. A period that has started is charged whole, also when the agreement is stopped on its second day. The amount is the same whatever the quantity; “per month” is for each unit.';
export const PRICE_SCHEDULES = [
    'end',
    'days28Reached',
    'days7',
    'days28',
    'month',
    'calendarMonth',
    'quarter',
    'withTime',
];
export const isPriceSchedule = (value) => PRICE_SCHEDULES.some((schedule) => schedule === value);
export const PRICE_SCHEDULE_WORDS = {
    end: 'Once, when it has ended',
    days28Reached: 'At least every 28 days, and as soon as the 28-day price is reached',
    days7: 'Every 7 days from the start',
    days28: 'Every 28 days from the start',
    month: 'Every month from the start',
    calendarMonth: 'Every calendar month, on its first day',
    quarter: 'Every 3 months from the start',
    withTime: 'With the first bill of the time it belongs to',
};
const SCHEDULES = {
    end: { kind: 'onServiceEnd' },
    days28Reached: { kind: 'fixedDays', days: 28, orWhen: 'priceReached' },
    days7: { kind: 'fixedDays', days: 7 },
    days28: { kind: 'fixedDays', days: 28 },
    month: { kind: 'anniversary', months: 1 },
    // FORM-GAPS-1: cut at midnight, in the rule's own time zone.
    calendarMonth: { kind: 'calendarMonth', boundaryMinutes: 0 },
    quarter: { kind: 'anniversary', months: 3 },
    withTime: { kind: 'onServiceEnd', orWith: 'firstTimeBill' },
};
export const EARLY_RETURNS = ['actualEnd', 'agreedEnd'];
export const isEarlyReturn = (value) => EARLY_RETURNS.some((early) => early === value);
export const EARLY_RETURN_WORDS = {
    actualEnd: 'Charge only until it is returned',
    agreedEnd: 'Charge until the agreed end',
};
export const PRICE_CURRENCIES = ['CAD', 'USD', 'EUR'];
export const isPriceCurrency = (value) => PRICE_CURRENCIES.some((currency) => currency === value);
const NAME_LIMIT = 23;
const sentence = (text) => {
    throw new Error(text);
};
const named = (value, what) => {
    const label = value.trim();
    if (!label || label.length > 80 || !/[\p{L}\p{N}]/u.test(label))
        return sentence(`Give ${what} a name of at most 80 characters.`);
    return label;
};
function parsedSet(patches) {
    // A set holds two members or more.
    const parsed = parseCustomizationPatch(patches.length === 1 ? patches[0] : { kind: 'changeSet', patches });
    if (parsed.status !== 'parsed')
        return sentence(parsed.status === 'invalid' ? parsed.issues.join('; ') : parsed.message);
    return parsed.patch;
}
/** The set so far, applied; a refusal is the engine's own sentence. */
function applied(authored, patches) {
    const patch = parsedSet(patches);
    const result = applyCustomizationPatches(authored, [patch], undefined, true);
    if (result.status !== 'applied')
        return sentence(result.message);
    return { authored: result.authored, patch };
}
/** The existing record types the form offers to book: the owner's own. */
export function ownBookableTypes(authored) {
    const entities = authored.entities;
    return new Set(bookableResourceTargets(authored)
        .map((r) => r.entityId)
        .filter((id) => id.includes(':entity.custom_') &&
        entities.some((e) => e.entityId === id && e.companyOwnership === 'entityOwned')));
}
/** The record types, links and fields of the choices, applied. */
function bookedRecordBase(authored, choice) {
    const label = named(choice.label, 'the record type');
    const customer = named(choice.customer.label, 'the customer link');
    const namespace = String(authored.package?.namespace);
    const entity = recordTypeEntityId(namespace, label);
    const bookedLabel = 'newLabel' in choice.booked
        ? named(choice.booked.newLabel, 'what is booked')
        : String(authored.entities.find((e) => e.entityId === choice.booked.target)?.label ?? '');
    const booked = 'newLabel' in choice.booked
        ? recordTypeEntityId(namespace, bookedLabel)
        : choice.booked.target;
    if (booked === entity)
        return sentence('Give the record type and what it books different names.');
    const { stock } = choice;
    if (stock && !('newLabel' in choice.booked))
        return sentence('Stock moves only with a new record type that is booked, because its links to the item and the two places are made with it. Name a new one, or leave stock out.');
    // Every role that hands a unit over must move its stock (the compiler's
    // rule); this design cannot add that to a type somebody else made.
    if ('target' in choice.booked &&
        slotStockTargets(authored).some((t) => t.resource === booked && t.linked))
        return sentence(`${bookedLabel} already moves stock when it is handed over, so a second record type cannot book it from this form yet.`);
    const links = stock && {
        itemLink: named(stock.itemLink, 'the link to the stock item'),
        homeLink: named(stock.homeLink, 'the link to where it is kept'),
        outLink: named(stock.outLink, 'the link to where it is when it is out'),
    };
    const amounts = (choice.amounts ?? []).map((name) => named(name, 'every amount'));
    if (amounts.length > MAX_BOOKED_AMOUNTS)
        return sentence(`Name at most ${String(MAX_BOOKED_AMOUNTS)} amounts of money.`);
    const field = (local) => entity.replace(':entity.', ':field.') + '_' + local;
    const base = [
        ...('newLabel' in choice.booked
            ? [
                {
                    kind: 'addRecordType',
                    label: bookedLabel,
                    companyOwnership: 'entityOwned',
                    companyAccessIndex: COMPANY_ACCESS_INDEX,
                    fields: [{ label: 'Name', type: 'text', required: true }],
                },
            ]
            : []),
        ...(links ? stockLinkMembers(booked, links) : []),
        {
            kind: 'addRecordType',
            label,
            companyOwnership: 'entityOwned',
            companyAccessIndex: COMPANY_ACCESS_INDEX,
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Currency', type: 'currency', required: true },
                ...amounts.map((name) => ({
                    label: name,
                    type: 'money',
                    currency: { kind: 'stored', fieldLabel: 'Currency' },
                })),
            ],
        },
        {
            kind: 'addLink',
            entity,
            label: customer,
            target: choice.customer.target,
            // The customer who pays is the one who signs.
            ...(choice.contract && { recipientScope: 'tenantShared' }),
            required: true,
        },
        ...['Starts at', 'Ends at'].map((name) => ({
            kind: 'addDateTimeField',
            schemaVersion: 'northstar.date-time-field/v1',
            target: { kind: 'tenantRecordType', recordTypeId: entity },
            fieldId: field(slug(name)),
            label: name,
            required: true,
            zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
        })),
    ];
    if (choice.contract && !choice.stages)
        return sentence('A contract is signed before the Contract action, so it needs the stages. Choose them, or leave the contract out.');
    if (choice.approval && !choice.stages)
        return sentence('Who approves is part of the stages. Choose them, or leave who approves as it is.');
    if (choice.approval?.roleKey !== undefined &&
        approverLabel(authored, choice.approval.roleKey) === undefined)
        return sentence('Choose a listed staff role to approve. A role that does not have all permissions cannot approve a record type that does not exist yet: name it afterwards, with “Approval of a move”.');
    const before = applied(authored, base).authored;
    return { before, entity, label, base, booked, bookedLabel, links };
}
/**
 * The staff roles that can be named to approve on this form. The compiler
 * refuses an approver who may not approve or read the record, and a role that
 * lists its permissions cannot list those of a type that does not exist yet:
 * only a role with all permissions has them. Any other is named afterwards,
 * with "Approval of a move".
 */
export function bookedApproverRoles(authored) {
    return (authored.staffRoles ?? [])
        .filter((role) => role.applicationPermissions === 'all')
        .map((role) => ({
        roleKey: String(role.roleKey),
        label: String(role.label),
    }));
}
const approverLabel = (authored, roleKey) => bookedApproverRoles(authored).find((role) => role.roleKey === roleKey)?.label;
const stagesOf = (entity) => ({
    kind: 'declareLifecycle',
    entity,
    initial: BOOKED_STAGES.initial,
    states: BOOKED_STAGES.states,
    transitions: BOOKED_STAGES.transitions,
});
/** What a contract is drafted over: the record type with its stages. */
const staged = (before, entity) => applied(before, [stagesOf(entity)]).authored;
const waiting = (contract) => ({
    ...contract,
    action: BOOKED_STAGES.contract,
});
/** The consent whose next revision a design with a contract needs from the
 * server; null when it has no contract. */
export function bookedConsentId(authored, choice) {
    if (!choice.contract)
        return null;
    const { before, entity } = bookedRecordBase(authored, choice);
    return contractConsentId(staged(before, entity), entity, waiting(choice.contract));
}
/** Throws the sentence to show when the choices cannot be drafted. A contract
 * needs the server's next revision of its consent (`bookedConsentId`). */
export function draftBookedRecord(authored, choice, consentRevision) {
    const { before, entity, label, base, booked, bookedLabel, links } = bookedRecordBase(authored, choice);
    const resources = bookableResourceTargets(before);
    const offer = resources.find((r) => r.entityId === booked);
    const resource = offer?.declared === undefined
        ? draftBookableResource(resources, {
            kind: 'declareBookableResource',
            bookableResource: { action: 'declare', entityId: booked },
        })
        : undefined;
    const slot = draftBookingSlot(resources, bookingOwnerTargets(before), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: entity,
            resourceEntityId: booked,
            role: slug(bookedLabel).slice(0, 40).replace(/_+$/u, ''),
            roleLabel: bookedLabel,
            fulfilment: 'tracked',
            maxBackdateDays: 2,
        },
    }, resource ? [resource] : []);
    // A type made bookable by an earlier change is known to the change chain,
    // not to the release alone: the draft service checks that one on Save.
    const booking = resource ? [resource, slot] : [slot];
    const moved = links &&
        slotStockMembers(applied(authored, [...base, ...booking]).authored, slot.slotId, links);
    if (moved === null)
        return sentence('Give the item link and the two place links three different names.');
    if (choice.contract && consentRevision === undefined)
        return sentence(CONSENT_REVISION_UNREAD);
    const drafted = [
        ...base,
        ...booking,
        ...(moved ?? []),
        // After the stock link: an exchange moves what the hand-over moves.
        ...(choice.exchange ? [slotExchangeMember(slot.slotId, true)] : []),
        ...(choice.dates ? [slotDatesMember(slot.slotId, ownDates(entity))] : []),
        ...(choice.corrections ? [slotCorrectionsMember(slot.slotId, true)] : []),
        ...(choice.stages
            ? stageMembers(before, entity, label, slot, choice.approval)
            : []),
        ...(choice.contract
            ? contractMembers(staged(before, entity), entity, waiting(choice.contract), consentRevision)
            : []),
    ];
    if (!resource)
        return parsedSet(drafted);
    return applied(authored, drafted).patch;
}
/** The two dates every such record has. */
const ownDates = (entity) => {
    const at = (name) => `${entity.replace(':entity.', ':field.')}_${slug(name)}`;
    return { start: at('Starts at'), end: at('Ends at') };
};
/**
 * The stages, the approval of Approve, and the limit that lets the booking be
 * held, confirmed or moved only once contracted, and keeps the record there
 * while it is. All three are ordinary members; the limit is drafted by the
 * same function the Customize form uses, over the stages as they will be.
 */
function stageMembers(before, entity, ownerLabel, slot, approval) {
    const machine = staged(before, entity).stateMachines.find((m) => m.entity.targetId === entity);
    const limit = draftBookingStates([
        {
            slotId: slot.slotId,
            ownerEntity: entity,
            ownerLabel,
            roleLabel: slot.choices.roleLabel,
            stateField: stateFieldOf(String(machine.machineId)),
            states: machine.states.map((s) => ({
                stateId: String(s.stateId),
                label: String(s.label),
            })),
            cancelledOnly: ['Cancelled'],
            current: null,
            moves: true,
            releases: false,
            canRelease: true,
        },
    ], {
        kind: 'limitBookingStates',
        bookingStates: {
            action: 'limit',
            slotId: slot.slotId,
            states: [BOOKED_STAGES.booking],
            release: true,
        },
    });
    return [
        stagesOf(entity),
        draftMoveApproval({
            entity,
            action: BOOKED_STAGES.approve,
            required: true,
            ...(approval?.roleKey !== undefined && { roleKey: approval.roleKey }),
            requesterMayDecide: approval?.requesterMayDecide === true,
        }),
        ...limit,
    ];
}
/** Record types a price rule can bill, and the invoices each may use. */
export function priceRuleTargets(authored, 
/** Record types the person can read; a customer or booked type they cannot
 * read is not offered. */
readable) {
    // The binding's own catalog lists record types once a plan exists, so a
    // plan that is never saved stands in for the one the rule will add.
    const offered = oncePerRelease(authored, 'priceRuleOffers', () => ratePlanBindingTargets({
        ...authored,
        billingPlans: [
            ...(authored.billingPlans ?? []),
            pricePlan({
                name: 'Offered price',
                unit: 'day',
                schedule: 'end',
                currency: 'CAD',
            }),
        ],
    }));
    return offered.billedTypes
        .filter((t) => readable.has(t.entityId))
        .map((t) => {
        const customers = t.customers.filter((c) => c.targetEntityId !== undefined && readable.has(c.targetEntityId));
        const parties = new Set(customers.map((c) => c.targetEntityId));
        return {
            record: t.entityId,
            label: t.label,
            customers: customers.map(({ id, label }) => ({ id, label })),
            currencies: t.currencies,
            dateTimes: t.dateTimes,
            slots: t.slots,
            ...(t.pricedBy?.some((o) => o.reads.every((e) => readable.has(e))) && {
                pricedBy: t.pricedBy
                    .filter((o) => o.reads.every((e) => readable.has(e)))
                    .map((o) => ({ id: o.id, label: o.label })),
            }),
            ...(t.within && { within: t.within.label }),
            rules: (t.bound ?? []).map((b) => b.planId).sort(),
            invoices: offered.invoices
                .filter((i) => parties.has(i.counterpartyEntityId) &&
                (t.boundInvoice === undefined || t.boundInvoice === i.entityId))
                .flatMap((i) => i.roleIds.length
                ? i.roleIds.map((roleId) => ({
                    target: i.entityId,
                    roleId,
                    label: i.label,
                }))
                : [{ target: i.entityId, label: i.label }]),
        };
    })
        .filter((t) => t.customers.length);
}
/** Every price of a rule, shortest time first; the order of the choice and a
 * unit named twice make no other rule. */
export function priceRuleUnits(choice) {
    const { unit, also = [] } = choice;
    if (!also.length)
        return [unit];
    const units = TIME_PRICE_UNITS.filter((u) => u === unit || also.includes(u));
    if (!units.some((u) => u === unit))
        return sentence(repeats(unit)
            ? 'A fixed amount that repeats is a rule of its own: choose no further time prices with it.'
            : 'A price charged once is a rule of its own: choose no further time prices with it.');
    return units;
}
const pricesFourWeeks = (units) => units.length > 1 && !units.includes('month');
/** The pricing window a rule states: none for one price and for month by
 * month, which is what a plan that states none has. A price per month alone
 * goes by the calendar (PRICE-DAYS-1); beside others it does not. */
const windowOf = (units, eachPeriod) => units.length > 1 && !eachPeriod
    ? 'serviceTerm'
    : units.length === 1 && units[0] === 'month'
        ? 'calendarMonth'
        : pricesFourWeeks(units)
            ? 'fourWeek'
            : undefined;
/** BILL-AT-CAP-1: when a rule is billed if the form leaves it open. A price
 * for 4 weeks beside others is the usual long price: at least every 28 days,
 * and as soon as that price is reached. Any other rule: once, at the end. */
export const usualPriceSchedule = (choice) => repeats(choice.unit)
    ? REPEATS[choice.unit]
    : choice.also?.length &&
        !choice.eachPeriod &&
        [choice.unit, ...choice.also].includes('fourWeek')
        ? 'days28Reached'
        : 'end';
/** FEE-28-1: the most percentages the form takes beside a rule's prices. */
export const MOST_PERCENTAGES = 3;
const percentageSlot = (id) => `${id}_percent`;
/** The component IDs of a rule's percentages, in the order chosen. */
function percentageIds(choice) {
    const names = choice.percentages ?? [];
    if (!names.length)
        return [];
    if (choice.schedule !== 'days28Reached')
        return sentence(`This form takes percentages only for prices that are billed ${PRICE_SCHEDULE_WORDS.days28Reached.toLowerCase()}. Choose that, or leave the percentages out.`);
    if (names.length > MOST_PERCENTAGES)
        return sentence(`Name at most ${String(MOST_PERCENTAGES)} percentages in one price rule.`);
    // Its name on the invoice is read back from its ID, so nothing may be lost.
    if (names.some((name) => !/^ *[A-Za-z][A-Za-z0-9 ]{0,39}$/u.test(name)))
        return sentence('Name each percentage in at most 40 letters from A to Z, digits and spaces, starting with a letter, such as Waiver.');
    const ids = names.map((name) => slug(name.trim()));
    if (new Set([slug(choice.name.trim()), ...ids]).size !== ids.length + 1)
        return sentence('Give the price rule and each of its percentages different names.');
    return ids;
}
/** How a price per month alone charges a month that is not whole. */
const CALENDAR_MONTH_TERMS = {
    partial: { month: 'prorate' },
    partialBy: 'startedDays',
};
/** The rate plan of a rule: one component, one money slot for each price.
 * Several time prices state no way to combine them, which is the engine's
 * cheapest combination, over the whole time as one stretch (`serviceTerm`).
 * Month by month instead, a set without a month price is priced 4 weeks at a
 * time, which no week is cut by. */
export function pricePlan(choice) {
    const name = choice.name.trim();
    const units = priceRuleUnits(choice);
    // One price keeps the slot name, and so the bytes, it always had.
    const slotOf = (unit) => (units.length === 1 ? 'price' : unit);
    const { unit } = choice;
    const fee = unit === 'atStart' || unit === 'atEnd' || repeats(unit);
    const pricingWindow = windowOf(units, choice.eachPeriod);
    const percentages = percentageIds(choice);
    return {
        schemaVersion: 'v6',
        id: name,
        version: '1',
        currency: choice.currency,
        // The unit a booking of a named record counts.
        serviceUnit: 'each',
        ...(pricingWindow && { pricingWindow }),
        schedule: {
            ...SCHEDULES[choice.schedule],
            ...(choice.closingDay !== undefined && { closingDay: choice.closingDay }),
        },
        slots: [
            ...units.map((unit) => ({
                kind: 'money',
                id: slotOf(unit),
                currency: choice.currency,
                scale: 2,
            })),
            ...percentages.map((id) => ({
                kind: 'percentage',
                id: percentageSlot(id),
                scale: 2,
            })),
        ],
        components: [
            fee
                ? {
                    id: slug(name),
                    kind: 'fixed',
                    base: 'enrollment',
                    stage: 'afterCapBeforeTax',
                    taxClassification: 'standard',
                    amount: 'price',
                    occurrence: repeats(unit)
                        ? {
                            kind: 'recurring',
                            cadence: SCHEDULES[REPEATS[unit]],
                            feeProration: 'none',
                        }
                        : {
                            kind: 'oneOff',
                            at: unit === 'atStart' ? 'serviceStart' : 'serviceEnd',
                        },
                }
                : {
                    id: slug(name),
                    kind: 'time',
                    base: 'serviceInterval',
                    stage: 'beforeMinimum',
                    taxClassification: 'standard',
                    rates: Object.fromEntries(units.map((unit) => [unit, slotOf(unit)])),
                    ...(pricingWindow === 'calendarMonth' && CALENDAR_MONTH_TERMS),
                    // A plan with a percentage states when its time is billed.
                    ...(percentages.length && { timing: { when: 'arrears' } }),
                },
            ...percentages.map((id) => ({
                id,
                kind: 'percentage',
                stage: 'afterCapBeforeTax',
                taxClassification: 'standard',
                rate: percentageSlot(id),
                base: { componentId: slug(name), stage: 'gross' },
            })),
        ],
    };
}
/** What a component may state and still charge its plain price: a minimum, a
 * cap, a discount or a partial rule changes the amount, so it is not here. */
const PLAIN_TERMS = new Set([
    'id',
    'kind',
    'base',
    'stage',
    'taxClassification',
    'rates',
    'amount',
    'occurrence',
    'timing',
    // Read only beside a minimum, which is not listed.
    'minimumScope',
    // Named beside the price by `planPriceWords`.
    'perQuantity',
]);
/** The one component the prices of a plan are for. FEE-28-1: percentages beside
 * a price billed as soon as it is reached are told by themselves, each with its
 * own slot and its own invoice line, so the prices are told without them. */
const pricedComponents = (plan) => hasBillingPriceReached(plan)
    ? plan.components.filter((c) => c.kind !== 'percentage')
    : plan.components;
/** What each money slot of a plan buys, shortest time first, or null when the
 * plan has any other term, which "CAD 45.00 per day" would leave out. */
export function planPriceUnits(plan) {
    const [component, ...more] = pricedComponents(plan);
    if (!component ||
        more.length ||
        Object.entries(component).some(([term, value]) => value !== undefined &&
            !PLAIN_TERMS.has(term) &&
            // The default a release states: a started period is charged whole.
            !(term === 'partialTime' && value === 'wholeStarted') &&
            // What a price per month by the calendar is.
            !(plan.pricingWindow === 'calendarMonth' &&
                isDeepStrictEqual(value, CALENDAR_MONTH_TERMS[term])) &&
            // The combination a plan that states none has.
            !(term === 'combination' &&
                value.rule === 'bestPrice')))
        return null;
    const source = plan.bindings?.arrearsSource;
    if (source?.earlyReturn?.minimumTerm)
        return null;
    if (component.kind === 'time') {
        const rates = component.rates;
        const units = TIME_PRICE_UNITS.flatMap((unit) => {
            const slot = rates[unit];
            return slot === undefined ? [] : [{ slot, unit }];
        });
        // One amount for two units has no one unit to be shown beside.
        return units.length &&
            new Set(units.map((u) => u.slot)).size === units.length
            ? units
            : null;
    }
    if (component.kind !== 'fixed')
        return null;
    const { occurrence } = component;
    if (occurrence?.kind === 'recurring') {
        // Only what the form writes: whole periods.
        const unit = PRICE_UNITS.filter(repeats).find((u) => isDeepStrictEqual(occurrence.cadence, SCHEDULES[REPEATS[u]]));
        return unit &&
            occurrence.feeProration === 'none' &&
            (occurrence.fixedFeeDuringPause ?? 'suspend') === 'suspend'
            ? [{ slot: component.amount ?? '', unit }]
            : null;
    }
    if (occurrence?.kind !== 'oneOff')
        return null;
    return [
        {
            slot: component.amount ?? '',
            unit: occurrence.at === 'serviceEnd' ? 'atEnd' : 'atStart',
        },
    ];
}
/** The unit of a plan's one money price, or null when it has several prices
 * or any other term. */
export function planPriceUnit(plan) {
    const units = planPriceUnits(plan);
    return units?.length === 1 ? units[0].unit : null;
}
/** What one slot of a plan buys, in words, saying "per unit" when the engine
 * multiplies by the record's quantity: always for time, for a fee only when
 * it says so. */
export function planPriceWords(plan, slot) {
    const unit = planPriceUnits(plan)?.find((u) => u.slot === slot)?.unit;
    if (!unit)
        return null;
    const component = pricedComponents(plan)[0];
    const each = component.kind === 'time'
        ? plan.bindings?.agreedInterval?.quantityFieldId !== undefined
        : 'perQuantity' in component && component.perQuantity === true;
    return `${each ? 'per unit, ' : ''}${PRICE_UNIT_WORDS[unit]}`;
}
/** Throws the sentence to show when the rule cannot be drafted. */
export function draftPriceRule(authored, choice) {
    const name = named(choice.name, 'the price rule');
    const binding = slug(name);
    if (binding.length > NAME_LIMIT || !/^[a-z][a-z0-9_]*$/u.test(binding))
        return sentence(`Name the price rule in at most ${String(NAME_LIMIT)} letters, digits and spaces, starting with a letter, such as Daily rate.`);
    if (repeats(choice.unit) &&
        choice.schedule !== 'end' &&
        choice.schedule !== REPEATS[choice.unit])
        return sentence(`The price is ${PRICE_UNIT_WORDS[choice.unit]}, so it is billed ${PRICE_SCHEDULE_WORDS[REPEATS[choice.unit]].toLowerCase()}, or once, when it has ended.`);
    if (choice.schedule === 'withTime' && choice.unit !== 'atStart')
        return sentence(`Only an amount charged ${PRICE_UNIT_WORDS.atStart} is billed with the first bill of the time it belongs to. Choose that price, or choose another time to bill.`);
    if (choice.schedule === 'days28Reached' &&
        (priceRuleUnits(choice).length < 2 ||
            !priceRuleUnits(choice).includes('fourWeek') ||
            choice.eachPeriod))
        return sentence('Billing as soon as the 28-day price is reached needs a price per 4 weeks (28 days) beside another time price in this rule, priced as one stretch. Add it, or choose another time to bill.');
    if (choice.closingDay !== undefined &&
        (choice.schedule !== 'calendarMonth' ||
            !Number.isInteger(choice.closingDay) ||
            choice.closingDay < 1 ||
            choice.closingDay > 30))
        return sentence('The last day billed in a month is a day from 1 to 30, for a rule billed every calendar month. Leave it out for the last day of every month.');
    const plans = authored.billingPlans ?? [];
    if (plans.some((p) => slug(String(p.id)) === binding))
        return sentence(`A price rule named ${name} exists already; choose another name.`);
    const planPatch = {
        kind: 'addRatePlanVersion',
        schemaVersion: 'v6',
        ratePlan: pricePlan({ ...choice, name }),
    };
    const entities = authored.entities;
    let invoice;
    let document = [];
    if ('newLabel' in choice.invoice) {
        const label = named(choice.invoice.newLabel, 'the invoice');
        if (!/^[A-Z][A-Z0-9]{0,7}$/u.test(choice.invoice.prefix))
            return sentence('Give the invoice a number prefix of up to 8 capital letters or digits, starting with a letter.');
        const customer = (authored.relations ?? []).find((r) => r.relationId === choice.customer);
        const party = customer?.targetEntity?.targetId;
        if (typeof party !== 'string' ||
            !entities.some((e) => e.entityId === party))
            return sentence('Choose the customer link the invoice is addressed to.');
        const target = recordTypeEntityId(String(authored.package.namespace), label);
        document = openDocument(target, label, party, choice.invoice.prefix);
        // Its charges post to the one role the document names (revenue).
        invoice = { target };
    }
    else
        invoice = choice.invoice;
    const base = [...document, planPatch];
    const targets = ratePlanBindingTargets(applied(authored, base).authored);
    // Several prices: the invoice line says which of them made its amount, in
    // the first plain text field its lines have. So does time charged after an
    // early hand-over: the line says from when.
    const earlyStart = (choice.slot && choice.earlyStart) || 'ask';
    const time = planPatch.ratePlan.components[0].kind === 'time';
    const wordsField = planPatch.ratePlan.slots.length > 1 ||
        // PRICE-DAYS-1: which days of which month.
        planPatch.ratePlan.pricingWindow === 'calendarMonth' ||
        // SEVERAL-UNITS-1: a line's charge always says which line it is for.
        targets.billedTypes.some((t) => t.entityId === choice.record && t.within) ||
        choice.pricedBy ||
        (time && earlyStart !== 'ask')
        ? targets.invoices.find((i) => i.entityId === invoice.target)
            ?.lineTexts?.[0]?.id
        : undefined;
    const member = draftRatePlanBinding(targets, {
        kind: 'bindRatePlan',
        binding,
        plan: { id: name, version: '1' },
        billedType: choice.record,
        roles: {
            customer: choice.customer,
            currency: choice.currencyField,
            start: choice.start,
            end: choice.end,
            zone: choice.zone.trim(),
        },
        source: choice.slot
            ? {
                kind: 'bookingPossession',
                slotId: choice.slot,
                earlyReturn: { bill: choice.early ?? 'actualEnd' },
                ...(earlyStart !== 'ask' && { earlyHandOver: earlyStart }),
            }
            : { kind: 'agreedInterval' },
        ...(choice.pricedBy && {
            pricedBy: {
                ...choice.pricedBy,
                ...(choice.fillGaps && { gaps: 'fromList' }),
            },
        }),
        ...(choice.rhythm && { rhythm: choice.rhythm }),
        drafts: {
            documentType: invoice.target,
            ...(invoice.roleId && {
                // A percentage of the time is posted as the time is.
                lines: planPatch.ratePlan.components.map(({ id }) => ({
                    componentId: id,
                    roleId: invoice.roleId,
                })),
            }),
            ...(wordsField && { wordsField }),
        },
    });
    const rule = [...base, ...withUnusedTimeCredit(targets, member)];
    // Prepared are the drafts of the record a line belongs to.
    const prepares = member.within?.record ?? choice.record;
    const already = preparedBillsHosts(authored).some((host) => host.entityId === prepares && host.prepared);
    return applied(authored, [
        ...rule,
        ...(choice.prepared && !already
            ? [
                {
                    kind: 'declarePreparedBills',
                    entity: prepares,
                    prepare: 'whenDue',
                },
            ]
            : []),
    ]).patch;
}
/** The saved change, rebuilt from the choices it states, or refused. */
function sameChange(authored, patch, rebuild) {
    try {
        const expected = preparePatchForRecording(rebuild());
        // Only a set that declares postings has account maps to pin.
        if (expected.kind === 'changeSet' &&
            !expected.patches.some((m) => m.kind === 'declareOpenItemPosting'))
            return isDeepStrictEqual(expected, patch);
        const model = applied(authored, expected.patches).authored;
        const pinned = pinCompiledPostings(expected, catalogDefinition(model));
        return !!pinned && isDeepStrictEqual(pinned, patch);
    }
    catch {
        return false;
    }
}
/** Whether a member lets a hand-over or return be put right. */
const putsRight = (member) => member.kind === 'addBookingSlotTasks' &&
    !!member.choices?.corrections;
/** Whether a member lets the dates of a booking be changed. */
const changesDates = (member) => member.kind === 'addBookingSlotTasks' &&
    !!member.choices?.dates;
export function matchesBookedRecord(authored, patch) {
    const parsed = parseCustomizationPatch(patch);
    if (parsed.status !== 'parsed' || parsed.patch.kind !== 'changeSet')
        return false;
    // Its parts by what they are, never by place; the rebuild below then
    // compares the whole change, so nothing found here is trusted.
    const members = parsed.patch.patches;
    const exchange = members.some((member) => allowsExchange(member));
    const slot = members.find((m) => m.kind === 'declareBookingSlot');
    if (slot?.kind !== 'declareBookingSlot')
        return false;
    const ownerId = slot.choices.owner.entityId;
    const bookedId = slot.choices.resource.entityId;
    const namespace = ownerId.split(':')[0];
    const typeOf = (entityId) => members
        .filter((m) => m.kind === 'addRecordType')
        .find((m) => recordTypeEntityId(namespace, m.label) === entityId);
    const linksOf = (entityId) => members
        .filter((m) => m.kind === 'addLink')
        .filter((m) => m.entity === entityId);
    const owner = typeOf(ownerId);
    const booked = typeOf(bookedId);
    const [customer] = linksOf(ownerId);
    if (!owner ||
        !customer ||
        (!booked && !ownBookableTypes(authored).has(bookedId)))
        return false;
    const [item, home, out] = linksOf(bookedId);
    const amounts = owner.fields
        .filter((f) => f.type === 'money')
        .map((f) => f.label);
    const decided = members.find((m) => m.kind === 'requireApproval');
    const approval = {
        ...(decided?.approver && { roleKey: decided.approver.roleKey }),
        ...(decided?.requesterMayDecide && { requesterMayDecide: true }),
    };
    // Its action is this design's own, so another one cannot be rebuilt.
    const contract = contractChoice(members);
    return sameChange(authored, patch, () => draftBookedRecord(authored, {
        label: owner.label,
        customer: { target: customer.target, label: customer.label },
        booked: booked ? { newLabel: booked.label } : { target: bookedId },
        ...(item &&
            home &&
            out && {
            stock: {
                itemLink: item.label,
                homeLink: home.label,
                outLink: out.label,
            },
        }),
        ...(members.some((m) => m.kind === 'declareLifecycle') && {
            stages: true,
        }),
        ...(Object.keys(approval).length && { approval }),
        ...(amounts.length && { amounts }),
        ...(contract && { contract }),
        ...(exchange && { exchange: true }),
        ...(members.some(changesDates) && { dates: true }),
        ...(members.some(putsRight) && { corrections: true }),
    }, contractConsentRevision(members) ?? undefined));
}
/** The names a rule's percentages read back as; the same IDs come of them. */
const reachedPercentagesInOrder = (plan) => plan.components
    .filter((c) => c.kind === 'percentage')
    .map((c) => bindingWords(c.id));
export function matchesPriceRule(authored, patch) {
    const parsed = parseCustomizationPatch(patch);
    if (parsed.status !== 'parsed' || parsed.patch.kind !== 'changeSet')
        return false;
    const prepared = parsed.patch.patches.at(-1)?.kind === 'declarePreparedBills';
    const told = parsed.patch.patches.slice(0, prepared ? -1 : undefined);
    // RHYTHM-CUSTOMER-1: a rule that may bill ahead brings its credit button.
    const members = told.at(-1)?.kind === 'declareDocumentGeneration'
        ? told.slice(0, -1)
        : told;
    const bind = members.at(-1);
    const plan = members.at(-2);
    if (bind?.kind !== 'bindRatePlan' || plan?.kind !== 'addRatePlanVersion')
        return false;
    const [unit, ...also] = (planPriceUnits(plan.ratePlan) ?? []).map((price) => price.unit);
    const { closingDay, ...own } = {
        closingDay: undefined,
        ...plan.ratePlan.schedule,
    };
    const schedule = PRICE_SCHEDULES.find((key) => isDeepStrictEqual(SCHEDULES[key], own));
    const drafts = bind.drafts;
    if (!unit || !schedule || !drafts)
        return false;
    const percentages = reachedPercentagesInOrder(plan.ratePlan);
    const document = members[0];
    const item = members.find((m) => m.kind === 'declareOpenItem');
    const roleId = drafts.lines?.[0]?.roleId;
    return sameChange(authored, patch, () => draftPriceRule(authored, {
        record: bind.billedType,
        name: plan.ratePlan.id,
        unit,
        ...(also.length && {
            also: also,
            eachPeriod: plan.ratePlan.pricingWindow !== 'serviceTerm',
        }),
        ...(percentages.length && { percentages }),
        schedule,
        ...(closingDay !== undefined && { closingDay }),
        ...(bind.rhythm && { rhythm: bind.rhythm }),
        currency: plan.ratePlan.currency,
        customer: bind.roles.customer,
        currencyField: bind.roles.currency,
        start: bind.roles.start,
        end: bind.roles.end,
        zone: bind.roles.zone,
        ...(prepared && { prepared: true }),
        ...(bind.source.kind === 'bookingPossession' && {
            slot: bind.source.slotId,
            ...(bind.source.earlyReturn && {
                early: bind.source.earlyReturn.bill,
            }),
            ...(bind.source.earlyHandOver && {
                earlyStart: bind.source.earlyHandOver,
            }),
        }),
        ...(bind.pricedBy && {
            pricedBy: {
                ...(bind.pricedBy.item && { item: bind.pricedBy.item }),
                ...(bind.pricedBy.group !== undefined && {
                    group: bind.pricedBy.group,
                }),
            },
            ...(bind.pricedBy.gaps && { fillGaps: true }),
        }),
        invoice: document?.kind === 'addRecordType' && item?.kind === 'declareOpenItem'
            ? { newLabel: document.label, prefix: item.numbering.prefix }
            : { target: drafts.documentType, ...(roleId && { roleId }) },
    }));
}
/** Who decides Approve, and what the owner still has to do for that. */
function approvalWords(authored, approval) {
    const role = approval?.roleKey === undefined
        ? undefined
        : (approverLabel(authored, approval.roleKey) ?? approval.roleKey);
    const right = `When this goes live only the owner holds the right to approve it: add “Approve ${BOOKED_STAGES.approve}” to a staff role and give the role to the people who approve.`;
    if (role === undefined)
        return approval?.requesterMayDecide
            ? `Approve needs an approval. The person who asks may give it to themself, so no second person has to look. ${right}`
            : `Approve needs an approval, asked for by one person and given by another. ${right}`;
    return `Approve needs an approval, given by somebody in the staff role “${role}”. ${approval?.requesterMayDecide
        ? 'The person who asks may give it to themself, if they hold that role.'
        : 'The person who asks cannot give it.'} ${NAMED_APPROVER_WAITS}`;
}
/** What a drafted design would do, for the person who asked for it. The
 * labels come from the release and the choice, never from the page. */
export function bookedRecordSentences(authored, choice) {
    const label = choice.label.trim();
    const booked = 'newLabel' in choice.booked
        ? choice.booked.newLabel.trim()
        : entityLabel(authored, choice.booked.target);
    return [
        `Create ${label}. Each one needs a Name, a Currency, a ${choice.customer.label.trim()} (${entityLabel(authored, choice.customer.target)}), and when it Starts at and Ends at.`,
        'newLabel' in choice.booked
            ? `Create ${booked}, a list of what can be booked. Each one needs a Name.`
            : `Use the existing ${booked}. Its records stay as they are.`,
        `Each of the ${label} can hold, confirm, hand over and take back one of the ${booked}. One of them cannot be booked twice for the same time.`,
        ...(choice.amounts?.length
            ? [
                `Each of the ${label} can also carry these amounts, in its own currency: ${choice.amounts.map((a) => a.trim()).join(', ')}. A person types them; they charge nothing by themselves.`,
            ]
            : []),
        ...(choice.stages
            ? [
                `Each of the ${label} starts as a Quote. ${approvalWords(authored, choice.approval)} Then Contract, then Close. An approved one can go back to Quote with Revise, and any of them can be cancelled before it is closed.`,
                `${booked} can be held, confirmed or moved only while the record is Contracted. While one is held, confirmed or out, the record cannot be closed or cancelled.`,
                `The fields of ${label} can be edited only while it is a Quote. To change an approved one, press Revise: it is a Quote again, the approval no longer counts, and it has to be approved again.`,
                `To change a contracted one, press ${BOOKED_STAGES.change}: it is a Quote again and has to be approved${choice.contract ? ' and signed' : ''} again. That is refused while ${booked} is held, confirmed or out. If the hours really used differ from the record’s own dates, change the record this way once ${booked} is back; only then can those hours be billed. Until it is Contracted again its charges cannot be generated.`,
                `One can be closed while time is not billed yet or a deposit is still held for it. The confirmation says so; it does not refuse. A closed one can still be billed, a cancelled one never.`,
                ...(choice.contract
                    ? [
                        `${choice.contract.title.trim()} can be made and sent only while the record is Approved. After Revise, one that was sent can no longer be signed, and one that was signed no longer counts: void that signature before you ask again.`,
                    ]
                    : []),
            ]
            : []),
        ...(choice.contract
            ? contractSentences(label, waiting(choice.contract))
            : []),
        ...(choice.exchange
            ? [
                slotExchangeSentence({
                    role: booked,
                    ownerLabel: label,
                    resourceLabel: booked,
                    ...(choice.stock && { movesStock: true }),
                }),
            ]
            : []),
        ...(choice.dates
            ? [
                slotDatesSentence({
                    role: booked,
                    ownerLabel: label,
                    resourceLabel: booked,
                    follows: ['Starts at', 'Ends at'],
                }),
            ]
            : []),
        ...(choice.corrections
            ? [
                slotCorrectionsSentence({
                    role: booked,
                    ownerLabel: label,
                    resourceLabel: booked,
                    days: DEFAULT_CORRECTION_AGE_DAYS,
                    right: `Correct ${label} hand-overs and returns`,
                    ...(choice.stock && { movesStock: true }),
                }),
            ]
            : []),
        ...(choice.stock
            ? [
                `Each of the ${booked} is one unit of a stock item. It needs a ${choice.stock.itemLink.trim()}, a ${choice.stock.homeLink.trim()} location and an ${choice.stock.outLink.trim()} location. Hand over moves one from the first place to the second, and Return moves it back. An item followed by lot or serial number moves under the Name of the ${booked}, so give each its own number as its Name. The value of stock does not change.`,
                'This does not set a price.',
            ]
            : ['This does not move stock and does not set a price.']),
    ];
}
export function priceRuleSentences(authored, choice) {
    const record = entityLabel(authored, choice.record);
    const labelOf = (id) => memberLabel(authored, id);
    const fee = choice.unit === 'atStart' || choice.unit === 'atEnd';
    const prices = priceRuleUnits(choice);
    const units = prices.map((unit) => PRICE_UNIT_WORDS[unit]);
    const target = priceRuleTargets(authored, everyEntity(authored)).find((t) => t.record === choice.record);
    const slot = choice.slot
        ? target?.slots.find((s) => s.id === choice.slot)?.label
        : undefined;
    const within = target?.within;
    const invoice = 'newLabel' in choice.invoice
        ? choice.invoice.newLabel.trim()
        : entityLabel(authored, choice.invoice.target);
    return [
        ...(units.length === 1
            ? [
                `${choice.name.trim()} charges one ${choice.currency} price ${units[0]} on each of the ${record}.`,
            ]
            : [
                `${choice.name.trim()} holds ${String(units.length)} ${choice.currency} prices for the time of each of the ${record}: ${units.slice(0, -1).join(', ')} and ${units.at(-1)}.`,
                'The cheapest combination of them is charged, so a longer price is used as soon as it costs less than the shorter ones. A started hour, day, week or month counts as a whole one.',
                PRICING_WINDOW_WORDS[windowOf(prices, choice.eachPeriod) ?? 'month'],
                ...(choice.eachPeriod ? [EACH_PERIOD_WORDS] : []),
                PRICE_LENGTH_WORDS,
            ]),
        ...(choice.percentages?.length
            ? [
                `Beside the time it charges ${choice.percentages.length === 1 ? 'a percentage' : 'percentages'} of it: ${percentageIds(choice).map(bindingWords).join(', ')}. ${PERCENTAGES_WORDS}`,
            ]
            : []),
        repeats(choice.unit)
            ? `${REPEATING_PRICE_WORDS} It counts from ${slot ? `the hand-over of ${slot} to its return` : `${labelOf(choice.start)} to ${labelOf(choice.end)}`}.`
            : fee
                ? `It counts the ${choice.unit === 'atStart' ? 'start' : 'end'} of ${slot ? `the time ${slot} was out, from hand-over to return` : `the agreed time, ${labelOf(choice.start)} to ${labelOf(choice.end)}`}.`
                : slot
                    ? `It bills the actual time: each hand-over to its return of ${slot}.`
                    : `It bills the agreed time: ${labelOf(choice.start)} to ${labelOf(choice.end)}.`,
        ...(slot
            ? [
                `If it comes back early: ${EARLY_RETURN_WORDS[choice.early ?? 'actualEnd'].toLowerCase()}.`,
                EARLY_START_EFFECTS[choice.earlyStart ?? 'ask'],
            ]
            : []),
        `When it is billed: ${choice.closingDay === undefined ? PRICE_SCHEDULE_WORDS[choice.schedule].toLowerCase() : closingDayWords(choice.closingDay)}. Days are counted in ${choice.zone.trim()}.`,
        ...rhythmOfRule(authored, choice, record),
        ...(choice.schedule === 'days28Reached'
            ? [PRICE_REACHED_WORDS, PERCENTAGES_REMADE_WORDS]
            : choice.schedule === 'withTime'
                ? [FIRST_TIME_BILL_WORDS]
                : []),
        ...pricePlan(choice).components.flatMap((component) => 
        // Only the time has rates, whatever percentages stand beside it.
        'rates' in component
            ? [
                ...calendarMonthWords(pricePlan(choice), component),
                ...monthCountWords(pricePlan(choice), component, units.length > 1),
            ]
            : []),
        'newLabel' in choice.invoice
            ? `Create ${invoice} with number prefix ${choice.invoice.prefix}. Issuing it debits receivables and credits revenue.`
            : `Its charges go onto a draft ${invoice}.`,
        ...(choice.prepared
            ? [
                `The draft ${invoice} of each period is prepared when it is due: by “Prepare what is due” on the list of ${invoice}, one draft for each period and never twice. A person checks each one in the list “Ready to check”, which you add under “Save a list view”, and issues it. Nothing is issued or sent by itself.`,
            ]
            : []),
        within === undefined
            ? `A person presses Generate charges on the record. That drafts every price rule of ${record} onto one ${invoice}, and never the same time or fee twice. Issuing the invoice is a separate step.`
            : `A person presses Generate charges on one of the ${within}. That drafts every price rule of it and of all its ${record} onto one ${invoice}, and never the same time or fee twice. Each line of the invoice says which of the ${record} it is for. Issuing the invoice is a separate step.`,
        ...(within === undefined
            ? []
            : withinWords(record, within, invoice, choice)),
        ...pricedByWords(authored, choice),
        ...(units.length > 1 ||
            choice.pricedBy ||
            pricePlan(choice).pricingWindow === 'calendarMonth'
            ? [reasonSentence(authored, choice, invoice)]
            : []),
        ...chargeStageWords(authored, choice, record),
        `This sets no price. After it is live, publish ${units.length === 1 ? 'the price' : 'all its prices together'} on one of the records${priceStages(authored, choice.record)}.`,
    ];
}
/** SEVERAL-UNITS-1: what billing several lines together means, before the yes. */
const withinWords = (record, within, invoice, choice) => [
    `One of the ${record} that was not handed over yet, or whose hand-over was taken back, is left out and named; the others are billed. Anything else that is not clear stops the whole press, and names it.`,
    `Each of the ${record} counts its days and periods from its own start.${choice.prepared ? ` Those whose periods end on the same day stand on one prepared ${invoice}; those that end on different days get one for each day.` : ''}`,
    `An approval that depends on the amount of an ${invoice} sees the sum of all ${record} on it.`,
    `Once one of the ${record} is on an issued ${invoice}, the customer of its record on ${within} can no longer be changed.`,
];
/** RHYTHM-CUSTOMER-1: who is asked, read from the change itself. */
function rhythmOfRule(authored, choice, record) {
    if (!choice.rhythm)
        return [];
    const change = draftPriceRule(authored, choice);
    const plan = applied(authored, [change]).authored.billingPlans
        .map((one) => one)
        .find(({ id }) => id === choice.name.trim());
    const rhythm = plan?.bindings?.rhythm;
    return rhythm
        ? rhythmSentences(rhythm, record, choice.slot !== undefined, SCHEDULES[choice.schedule])
        : [];
}
/** What its prices go by, by the offer's own label. */
function pricedByWords(authored, choice) {
    const { pricedBy } = choice;
    if (!pricedBy)
        return [];
    const label = priceRuleTargets(authored, everyEntity(authored))
        .find((t) => t.record === choice.record)
        ?.pricedBy?.find((o) => o.id === pricedByKey(pricedBy))?.label;
    return pricedBySentences(label ?? 'what it names', {
        booked: !!pricedBy.item && 'slotId' in pricedBy.item,
        gaps: choice.fillGaps === true,
    });
}
/** In which stages its charges are generated, read from the change itself. */
function chargeStageWords(authored, choice, record) {
    const change = draftPriceRule(authored, choice);
    if (change.kind !== 'changeSet')
        return [];
    const made = applied(authored, change.patches).authored;
    const plan = (made.billingPlans ?? []).find(({ id }) => id === choice.name.trim());
    const drafts = plan?.bindings?.drafts;
    const generate = made.operations.find((o) => o.operationId === drafts?.generateOperationId);
    const within = drafts?.within;
    const held = within
        ? made.relations.find((r) => r.relationId === within.relationId)
            ?.targetEntity
        : undefined;
    const holder = held ? String(held.targetId) : choice.record;
    const said = [
        chargeStagesSentence(made, holder, held ? entityLabel(authored, holder) : record, String(generate?.label), generate?.precondition),
        lineStagesSentence(made, choice.record, record, within?.stages?.states),
    ];
    return said.flatMap((words) => words ?? []);
}
/** A price is published from a record that can still be edited: the price's
 * own action keeps the record's edit limit. Said only when there is one. */
function priceStages(authored, record) {
    const stages = editableStageLabels(authored, record);
    return stages.length
        ? ` that is still “${stages.join('” or “')}”; in its other stages no price can be published from it`
        : '';
}
/** Where the reason of an amount is written, by the field's own name. */
function reasonSentence(authored, choice, invoice) {
    const change = draftPriceRule(authored, choice);
    const bind = change.kind === 'changeSet' ? change.patches.at(-1) : undefined;
    const field = bind?.kind === 'bindRatePlan' ? bind.drafts?.wordsField : undefined;
    return ('The page that person confirms says which prices were used and why. ' +
        (field
            ? `The same words are written into “${memberLabel(applied(authored, [change]).authored, field)}” on each line of the ${invoice}.`
            : `The lines of the ${invoice} have no text field for them.`));
}
const everyEntity = (authored) => new Set(authored.entities.map((e) => String(e.entityId)));
const entityLabel = (authored, id) => String(authored.entities.find((e) => e.entityId === id)
    ?.label ?? id);
const memberLabel = (authored, id) => String(authored.fields.find((f) => f.fieldId === id)
    ?.label ?? id);
