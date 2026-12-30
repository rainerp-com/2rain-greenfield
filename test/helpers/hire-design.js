"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.slotOf = exports.VISITS = exports.UNITS = exports.ZONE = void 0;
exports.composeHires = composeHires;
/**
 * RATE-CARD-1, moved here by CREDIT-AHEAD-1: the hires of the PostgreSQL tests
 * as a design only, drafted as the forms draft it. It starts no database, so
 * a unit test may use it. Hires and tools are a test case only (rule 17).
 */
const prepared_source_js_1 = require("../../packages/canonical-model/src/prepared-source.js");
const source_lists_js_1 = require("./source-lists.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const booking_slot_period_js_1 = require("../../packages/customization/src/booking-slot-period.js");
const booking_slot_pause_js_1 = require("../../packages/customization/src/booking-slot-pause.js");
const booking_slot_moments_js_1 = require("../../packages/customization/src/booking-slot-moments.js");
const booking_slot_stop_js_1 = require("../../packages/customization/src/booking-slot-stop.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const credit_ahead_plan_js_1 = require("./credit-ahead-plan.js");
const NS = 'northstar.app:';
exports.ZONE = 'America/Edmonton';
/** Billed for its agreed time, times the units it states. */
exports.UNITS = { local: 'custom_unit_orders', tools: '' };
/** PRICE-KIND-1: a visit billed for its agreed hours at the price of its kind
 * of work, a link of the visit itself. */
exports.VISITS = { local: 'custom_visits', tools: '' };
const slotOf = (type) => type.tools.toLowerCase();
exports.slotOf = slotOf;
/** Hold of this role takes its hours from the record's own two dates. */
function slotHoursMember(slotId, local) {
    const choices = {
        period: {
            start: `${NS}field.${local}_starts_at`,
            end: `${NS}field.${local}_ends_at`,
        },
    };
    return {
        kind: 'addBookingSlotTasks',
        slotId,
        revision: (0, booking_slot_period_js_1.slotPeriodRevision)(slotId, choices),
        choices,
    };
}
/** The two forms' own drafts, for two record types, in one change. */
function composeHires(types, eachPeriod, { unitRates, credits, payments, visits, more = [], prepared = [], } = {}) {
    let authored = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    let members = [];
    const later = [];
    const add = (change) => {
        const applied = (0, index_js_1.applyCustomizationPatches)(authored, [change], undefined, true);
        strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
        authored = applied.authored;
        members.push(...(change.kind === 'changeSet' ? change.patches : [change]));
    };
    for (const type of types) {
        const booked = (0, index_js_1.draftBookedRecord)(authored, {
            label: type.label,
            customer: { target: NS + 'entity.party', label: 'Customer' },
            booked: { newLabel: type.tools },
            ...(type.exchange && { exchange: true }),
            ...(type.corrections && { corrections: true }),
            ...(type.dates && { dates: true }),
        });
        strict_1.default.ok(booked.kind === 'changeSet');
        const slot = `${NS}slot.${type.local}_${(0, exports.slotOf)(type)}`;
        add({
            ...booked,
            patches: [
                ...booked.patches,
                ...(type.downTime ? [(0, booking_slot_pause_js_1.slotPauseMember)(slot, true)] : []),
                ...(type.hours ? [slotHoursMember(slot, type.local)] : []),
                ...(type.chargeStop ? [(0, booking_slot_stop_js_1.slotStopMember)(slot, true)] : []),
                ...(type.moments ? [(0, booking_slot_moments_js_1.slotMomentsMember)(slot, true)] : []),
            ],
        });
        if (type.kinds)
            add({
                kind: 'changeSet',
                patches: [
                    {
                        kind: 'addRecordType',
                        label: type.kinds,
                        companyOwnership: 'entityOwned',
                        fields: [{ label: 'Name', type: 'text', required: true }],
                    },
                    {
                        kind: 'addLink',
                        entity: `${NS}entity.custom_${(0, exports.slotOf)(type)}`,
                        label: 'Kind',
                        target: `${NS}entity.custom_${type.kinds.toLowerCase()}`,
                    },
                ],
            });
        if (type.contracted) {
            add({
                kind: 'declareLifecycle',
                entity: `${NS}entity.${type.local}`,
                initial: 'Quote',
                states: [{ label: 'Quote' }, { label: 'Contracted' }],
                transitions: [{ label: 'Contract', from: 'Quote', to: 'Contracted' }],
            });
            const [limit] = (0, index_js_1.draftBookingStates)((0, index_js_1.bookingStatesTargets)(authored), {
                kind: 'limitBookingStates',
                bookingStates: {
                    action: 'limit',
                    slotId: `${NS}slot.${type.local}_${(0, exports.slotOf)(type)}`,
                    states: ['Contracted'],
                },
            });
            add(limit);
        }
        const rule = {
            record: `${NS}entity.${type.local}`,
            name: type.rule,
            unit: type.units[0],
            also: type.units.slice(1),
            eachPeriod: type.eachPeriod ?? eachPeriod,
            schedule: type.schedule,
            currency: 'CAD',
            customer: `${NS}relation.${type.local}_customer`,
            currencyField: `${NS}field.${type.local}_currency`,
            start: `${NS}field.${type.local}_starts_at`,
            end: `${NS}field.${type.local}_ends_at`,
            zone: exports.ZONE,
            ...(!type.agreed && {
                slot: `${NS}slot.${type.local}_${(0, exports.slotOf)(type)}`,
                early: type.early ?? 'actualEnd',
            }),
            ...(type.percentages && { percentages: type.percentages }),
            ...(type.earlyStart && { earlyStart: type.earlyStart }),
            ...(type.kinds && {
                pricedBy: {
                    item: { slotId: slot },
                    group: `${NS}relation.custom_${(0, exports.slotOf)(type)}_kind`,
                },
                ...(type.fillGaps && { fillGaps: true }),
            }),
            invoice: type === types[0]
                ? { newLabel: 'Hire invoice', prefix: 'HI' }
                : { target: NS + 'entity.custom_hire_invoice' },
        };
        if (!type.ahead)
            if (type.later)
                later.push(rule);
            else
                add((0, index_js_1.draftPriceRule)(authored, rule));
        if (type.fee)
            add((0, index_js_1.draftPriceRule)(authored, {
                ...rule,
                percentages: [],
                name: type.fee,
                unit: 'atStart',
                also: [],
                schedule: type.feeWithTime ? 'withTime' : 'end',
                early: 'actualEnd',
                invoice: { target: NS + 'entity.custom_hire_invoice' },
            }));
    }
    const units = (kind, local) => `${NS}${kind}.${exports.UNITS.local}_${local}`;
    add({
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Unit orders',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Currency', type: 'currency', required: true },
                    { label: 'Units', type: 'number', required: true },
                ],
            },
            {
                kind: 'addLink',
                entity: `${NS}entity.${exports.UNITS.local}`,
                label: 'Customer',
                target: NS + 'entity.party',
                required: true,
            },
            ...['Starts at', 'Ends at'].map((label) => ({
                kind: 'addDateTimeField',
                schemaVersion: 'northstar.date-time-field/v1',
                target: {
                    kind: 'tenantRecordType',
                    recordTypeId: `${NS}entity.${exports.UNITS.local}`,
                },
                fieldId: units('field', label === 'Starts at' ? 'starts_at' : 'ends_at'),
                label,
                required: true,
                zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
            })),
            {
                kind: 'addRatePlanVersion',
                schemaVersion: 'v6',
                ratePlan: (0, index_js_1.pricePlan)({
                    name: 'Unit rates',
                    unit: 'hour',
                    also: ['day', 'week', 'month'],
                    schedule: 'end',
                    ...unitRates,
                    eachPeriod,
                    currency: 'CAD',
                }),
            },
            {
                kind: 'bindRatePlan',
                schemaVersion: 'v6',
                binding: 'unit_rates',
                plan: { id: 'Unit rates', version: '1' },
                billedType: `${NS}entity.${exports.UNITS.local}`,
                roles: {
                    customer: units('relation', 'customer'),
                    currency: units('field', 'currency'),
                    start: units('field', 'starts_at'),
                    end: units('field', 'ends_at'),
                    quantity: units('field', 'units'),
                    zone: exports.ZONE,
                },
                source: { kind: 'agreedInterval' },
                drafts: {
                    documentType: NS + 'entity.custom_hire_invoice',
                    wordsField: NS + 'field.custom_hire_invoice_lines_item',
                },
            },
        ],
    });
    if (visits) {
        const entity = `${NS}entity.${exports.VISITS.local}`;
        add({
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addRecordType',
                    label: 'Work',
                    companyOwnership: 'entityOwned',
                    fields: [{ label: 'Name', type: 'text', required: true }],
                },
                {
                    kind: 'addRecordType',
                    label: 'Visits',
                    companyOwnership: 'entityOwned',
                    fields: [
                        { label: 'Name', type: 'text', required: true },
                        { label: 'Currency', type: 'currency', required: true },
                    ],
                },
                ...[
                    ['Customer', NS + 'entity.party'],
                    ['Kind of work', NS + 'entity.custom_work'],
                ].map(([label, target]) => ({
                    kind: 'addLink',
                    entity,
                    label,
                    target,
                    required: true,
                })),
                ...['starts_at', 'ends_at'].map((local) => ({
                    kind: 'addDateTimeField',
                    schemaVersion: 'northstar.date-time-field/v1',
                    target: { kind: 'tenantRecordType', recordTypeId: entity },
                    fieldId: `${NS}field.${exports.VISITS.local}_${local}`,
                    label: local === 'starts_at' ? 'Starts at' : 'Ends at',
                    required: true,
                    zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
                })),
            ],
        });
        add((0, index_js_1.draftPriceRule)(authored, {
            record: entity,
            name: 'Work rate',
            unit: 'hour',
            schedule: 'end',
            currency: 'CAD',
            customer: `${NS}relation.${exports.VISITS.local}_customer`,
            currencyField: `${NS}field.${exports.VISITS.local}_currency`,
            start: `${NS}field.${exports.VISITS.local}_starts_at`,
            end: `${NS}field.${exports.VISITS.local}_ends_at`,
            zone: exports.ZONE,
            pricedBy: { group: `${NS}relation.${exports.VISITS.local}_kind_of_work` },
            invoice: { target: NS + 'entity.custom_hire_invoice' },
        }));
    }
    if (credits)
        add((0, index_js_1.draftSettlement)(authored, 'Hire credit', {
            target: NS + 'entity.custom_hire_invoice',
            applicationLabel: 'Use hire credit',
            prefix: 'HC',
            creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
        }));
    if (payments) {
        add((0, index_js_1.draftSettlement)(authored, 'Hire payment', {
            target: NS + 'entity.custom_hire_invoice',
            applicationLabel: 'Use hire payment',
            prefix: 'HP',
        }));
        add((0, index_js_1.draftSettlement)(authored, 'Goodwill', {
            target: NS + 'entity.custom_hire_invoice',
            applicationLabel: 'Use goodwill',
            prefix: 'GW',
            creditRole: 'northstar.ledger:role.revenue',
        }));
    }
    for (const change of more)
        add(typeof change === 'function' ? change(authored) : change);
    const bindAhead = (type) => {
        if (!type.ahead)
            return;
        add({
            kind: 'addRatePlanVersion',
            schemaVersion: 'v6',
            ratePlan: (0, credit_ahead_plan_js_1.aheadPlan)({ ...type.ahead, bound: false }),
        });
        const own = (name) => `${NS}field.${type.local}_${name}`;
        const targets = (0, index_js_1.ratePlanBindingTargets)(authored);
        add({
            kind: 'changeSet',
            patches: (0, index_js_1.withUnusedTimeCredit)(targets, (0, index_js_1.draftRatePlanBinding)(targets, {
                kind: 'bindRatePlan',
                plan: { id: credit_ahead_plan_js_1.AHEAD_PLAN, version: '1' },
                billedType: `${NS}entity.${type.local}`,
                roles: {
                    customer: `${NS}relation.${type.local}_customer`,
                    currency: own('currency'),
                    start: own('starts_at'),
                    end: own('ends_at'),
                    zone: exports.ZONE,
                },
                source: type.agreed
                    ? { kind: 'agreedInterval' }
                    : {
                        kind: 'bookingPossession',
                        slotId: `${NS}slot.${type.local}_${(0, exports.slotOf)(type)}`,
                        earlyReturn: { bill: 'actualEnd' },
                    },
                ...(type.kinds && {
                    pricedBy: {
                        item: { slotId: `${NS}slot.${type.local}_${(0, exports.slotOf)(type)}` },
                        group: `${NS}relation.custom_${(0, exports.slotOf)(type)}_kind`,
                    },
                }),
                timing: {
                    time: {
                        when: 'advance',
                        earlyEnd: type.ahead.keeps
                            ? 'keepPaidPeriod'
                            : 'prorateAndRefund',
                    },
                },
                drafts: {
                    documentType: NS + 'entity.custom_hire_invoice',
                    wordsField: NS + 'field.custom_hire_invoice_lines_item',
                },
            })),
        });
    };
    for (const type of types)
        if (!type.later)
            bindAhead(type);
    for (const local of prepared)
        add({
            kind: 'declarePreparedBills',
            entity: `${NS}entity.${local}`,
            prepare: 'whenDue',
        });
    // TICK-ACT-1: the ready-made lists a company adds with it.
    if (prepared.length)
        for (const source of [
            prepared_source_js_1.PREPARED_DRAFTS_SOURCE,
            prepared_source_js_1.PREPARED_LEFT_SOURCE,
            prepared_source_js_1.PREPARED_RUNS_SOURCE,
        ])
            add((0, source_lists_js_1.readyList)(source)(authored));
    const first = members;
    const before = authored;
    members = [];
    for (const rule of later)
        add((0, index_js_1.draftPriceRule)(authored, rule));
    for (const type of types)
        if (type.later)
            bindAhead(type);
    return { first, second: members, before, authored };
}
