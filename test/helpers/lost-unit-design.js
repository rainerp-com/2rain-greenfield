"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.composeLost = exports.LOST_TAXED_STEPS = exports.LOST_TOLD_STEPS = exports.LOST_AHEAD_STEPS = exports.LOST_DATES_STEPS = exports.LOST_BARE_STEPS = exports.LOST_STEPS = exports.LOST_BASE = exports.reportLost = exports.lossSetup = exports.does = exports.doesOn = exports.LOST_SLOT = exports.LOSSES = void 0;
/**
 * LOST-UNIT-1B: the three-in-one company whose rental orders can report the
 * fleet unit lost, and take that back. Every change is one the Customize form
 * drafts; no code knows these words. The unit gets a replacement price and a
 * stage Lost; the order gets the day, a table of what was lost that takes stock
 * at cost and is billed, and two actions with their steps.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const linked_step_js_1 = require("../../packages/customization/src/linked-step.js");
const document_tax_js_1 = require("../../packages/customization/src/apply/document-tax.js");
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const NS = 'northstar.app';
exports.LOSSES = `${three_in_one_setup_js_1.TYPES.rental}_lines`;
exports.LOST_SLOT = `${NS}:slot.${three_in_one_setup_js_1.TYPES.rental}_unit`;
const order = (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.rental);
const unit = (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.unit);
/** One step of an action, chosen from the form's own list by its words. */
const doesOn = (type) => (action, what, more = {}, 
/** The step whose record it posts, where several make one. */
of) => ({
    name: `${action}: ${what}`,
    draft: (authored) => {
        const targets = (0, linked_step_js_1.linkedStepTargets)(authored);
        const target = targets.find((one) => one.entityId === type);
        strict_1.default.ok(target, 'the record takes steps');
        const found = (0, linked_step_js_1.listedSteps)(target).filter((one) => (one.operationLabel === what || one.words === what) &&
            (!one.onlyAfter || one.onlyAfter.includes(action)) &&
            (!of || one.makerLabel === of));
        strict_1.default.equal(found.length, 1, `${what}; offered: ${(0, linked_step_js_1.listedSteps)(target)
            .map((one) => one.words ?? one.operationLabel)
            .join(' | ')}`);
        const step = found[0];
        const drafted = (0, linked_step_js_1.draftLinkedStep)(targets, {
            kind: 'addLinkedStep',
            entity: type,
            action,
            ...(step.link ? { link: step.link } : {}),
            operation: step.operation,
            ...(step.madeBy ? { madeBy: step.madeBy } : {}),
            ...(step.press ? { press: step.press } : {}),
            ...more,
        });
        const dated = (0, linked_step_js_1.draftIssueDate)(targets, drafted);
        return dated ? (0, three_in_one_setup_js_1.set)([dated, drafted]) : drafted;
    },
});
exports.doesOn = doesOn;
exports.does = (0, exports.doesOn)(order);
exports.lossSetup = [
    {
        name: 'A unit has a replacement price and can be lost',
        draft: () => (0, three_in_one_setup_js_1.set)([
            {
                kind: 'addField',
                entity: unit,
                field: {
                    label: 'Replacement price',
                    type: 'money',
                    currency: { kind: 'fixed', code: 'CAD' },
                },
            },
            {
                kind: 'extendLifecycle',
                entity: unit,
                states: [{ label: 'Lost', role: 'blocked' }],
                transitions: [
                    { label: 'Write off', from: 'Available', to: 'Lost' },
                    { label: 'Found', from: 'Lost', to: 'Available' },
                ],
            },
        ]),
    },
    {
        name: 'A lost unit cannot be booked',
        draft: (authored) => {
            const offers = (0, booking_rules_js_1.bookingRuleTargets)(authored);
            const block = offers.blocks.find((one) => one.resourceEntity === unit);
            return (0, three_in_one_setup_js_1.set)((0, booking_rules_js_1.draftResourceStatusChange)(offers, unit, {
                fieldId: block.current.predicate.fieldId,
                values: [
                    `${NS}:state.${three_in_one_setup_js_1.TYPES.unit}_in_repair`,
                    `${NS}:state.${three_in_one_setup_js_1.TYPES.unit}_lost`,
                ],
            }, []));
        },
    },
    {
        name: 'The order says when it was lost and what',
        draft: () => (0, three_in_one_setup_js_1.set)([
            {
                kind: 'addField',
                entity: order,
                field: { label: 'Lost on', type: 'date' },
            },
            {
                kind: 'addLineTable',
                entity: order,
                label: 'Losses',
                fields: [
                    { label: 'What', type: 'text', required: true },
                    {
                        label: 'Quantity',
                        type: 'exactDecimal',
                        precision: 20,
                        scale: 2,
                        required: true,
                    },
                    { label: 'Unit', type: 'text', required: true },
                    {
                        label: 'Charge',
                        type: 'money',
                        currency: { kind: 'stored', fieldLabel: 'Currency' },
                        required: true,
                    },
                ],
            },
            (0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)(exports.LOSSES), 'Product', (0, three_in_one_setup_js_1.entity)('item'), false),
            (0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)(exports.LOSSES), 'Location', (0, three_in_one_setup_js_1.entity)('location'), false),
        ]),
    },
    {
        name: 'What a role books can be reported lost',
        draft: (authored) => (0, index_js_1.draftSlotLosses)((0, index_js_1.slotLossesTargets)(authored), {
            action: 'allowLosses',
            slotId: exports.LOST_SLOT,
        }),
    },
    {
        name: 'Report lost, and back',
        draft: (authored) => {
            const back = authored.operations.find((op) => op.operationId === `${NS}:operation.${three_in_one_setup_js_1.TYPES.rental}_unit_return`);
            const right = back.permission.targetId;
            return {
                kind: 'extendLifecycle',
                entity: order,
                states: [{ label: 'Lost', role: 'attention' }],
                transitions: [
                    {
                        label: 'Report lost',
                        from: 'Agreed',
                        to: 'Lost',
                        asks: [(0, three_in_one_setup_js_1.field)(`${three_in_one_setup_js_1.TYPES.rental}_lost_on`)],
                        right,
                    },
                    { label: 'Undo report lost', from: 'Lost', to: 'Agreed', right },
                ],
            };
        },
    },
    {
        name: 'Losses leave stock at cost',
        draft: () => ({
            kind: 'declareLineStock',
            schemaVersion: 'v6',
            recordType: order,
            lines: (0, three_in_one_setup_js_1.relation)(`${exports.LOSSES}_parent`),
            item: (0, three_in_one_setup_js_1.relation)(`${exports.LOSSES}_product`),
            quantity: (0, three_in_one_setup_js_1.field)(`${exports.LOSSES}_quantity`),
            unit: (0, three_in_one_setup_js_1.field)(`${exports.LOSSES}_unit`),
            location: { on: 'line', link: (0, three_in_one_setup_js_1.relation)(`${exports.LOSSES}_location`) },
            take: {
                when: 'button',
                inStates: [
                    `${NS}:state.${three_in_one_setup_js_1.TYPES.rental}_lost`,
                    `${NS}:state.${three_in_one_setup_js_1.TYPES.rental}_agreed`,
                ],
            },
            costing: 'withCost',
        }),
    },
    {
        name: 'Losses are billed onto the customer invoice',
        draft: (authored) => {
            const offers = (0, index_js_1.lineBillingTargets)(authored).filter((t) => t.source === order && t.document === (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.invoice));
            strict_1.default.equal(offers.length, 1, 'one way to bill a loss');
            return (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), 'Bill losses')
                .member;
        },
    },
];
const ADD_LOSS = 'Add a line to Losses, charged at Replacement price';
exports.reportLost = [
    (0, exports.does)('Report lost', 'End the booking: the Fleet units is lost, on Lost on'),
    (0, exports.does)('Report lost', 'Write off on the booked Fleet units'),
    (0, exports.does)('Report lost', ADD_LOSS),
    (0, exports.does)('Report lost', 'Take losses from stock', { whenNothing: 'goOn' }),
    (0, exports.does)('Report lost', 'Take from stock'),
    (0, exports.does)('Report lost', 'Generate charges', { whenNothing: 'goOn' }),
    (0, exports.does)('Report lost', 'Bill losses', { whenNothing: 'goOn' }),
    (0, exports.does)('Report lost', 'Issue', {}, 'Bill losses'),
    (0, exports.does)('Undo report lost', 'Take back Report lost'),
];
/** The approver roles and the roles of other trades are not what this is about. */
exports.LOST_BASE = three_in_one_setup_js_1.STEPS.filter(({ name }) => !name.startsWith('Staff role') &&
    !name.startsWith('The named role') &&
    !['Billing rates per person', 'Jobs bill their clocked time'].includes(name));
exports.LOST_STEPS = [
    ...exports.LOST_BASE,
    ...exports.lossSetup,
    ...exports.reportLost,
];
const weekly = {
    record: order,
    name: 'Time rates',
    unit: 'day',
    also: ['week'],
    schedule: 'days7',
    currency: 'CAD',
    customer: (0, three_in_one_setup_js_1.relation)(`${three_in_one_setup_js_1.TYPES.rental}_customer`),
    currencyField: (0, three_in_one_setup_js_1.field)(`${three_in_one_setup_js_1.TYPES.rental}_currency`),
    start: (0, three_in_one_setup_js_1.field)(`${three_in_one_setup_js_1.TYPES.rental}_starts_at`),
    end: (0, three_in_one_setup_js_1.field)(`${three_in_one_setup_js_1.TYPES.rental}_ends_at`),
    zone: 'America/Edmonton',
    invoice: { target: (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.invoice) },
};
/** And at least fourteen days of it, whenever it comes back. */
const atLeast = (patch) => {
    const rule = structuredClone(patch);
    const bind = rule.patches.find((p) => p.kind === 'bindRatePlan');
    const { earlyReturn } = bind.source;
    earlyReturn.minimumTerm = { period: 'day', count: 14 };
    return rule;
};
/**
 * The same company where hand-overs move no stock, the time is billed every
 * seven days and charged until the agreed end and for fourteen days at least,
 * and a unit can be exchanged.
 */
exports.LOST_BARE_STEPS = exports.LOST_STEPS.flatMap((step) => {
    if (step.name === 'Hand over and Return move the unit in stock')
        return [];
    if (step.name === 'Time rates')
        return [
            {
                name: step.name,
                draft: (authored) => atLeast((0, index_js_1.draftPriceRule)(authored, {
                    ...weekly,
                    slot: exports.LOST_SLOT,
                    early: 'agreedEnd',
                })),
            },
        ];
    if (step.name === 'What a role books can be reported lost')
        return [
            {
                name: 'A unit can be exchanged',
                draft: (authored) => (0, index_js_1.draftSlotExchange)((0, index_js_1.slotExchangeTargets)(authored), {
                    action: 'allowExchange',
                    slotId: exports.LOST_SLOT,
                }),
            },
            step,
        ];
    if (step.name.endsWith(ADD_LOSS))
        return [(0, exports.does)('Report lost', `${ADD_LOSS}, in stock at Kept at`)];
    return [step];
});
/** As that one, billed by the order's own dates, and an order may book a spare
 * unit beside the first. */
exports.LOST_DATES_STEPS = [
    ...exports.LOST_BARE_STEPS.map((step) => step.name === 'Time rates'
        ? {
            name: step.name,
            draft: (authored) => (0, index_js_1.draftPriceRule)(authored, { ...weekly, also: [] }),
        }
        : step),
    {
        name: 'A rental order may book a spare unit',
        draft: (authored) => (0, index_js_1.draftBookingSlot)((0, index_js_1.bookableResourceTargets)(authored), (0, index_js_1.bookingOwnerTargets)(authored), {
            kind: 'declareBookingSlot',
            bookingSlot: {
                action: 'declare',
                ownerEntityId: order,
                resourceEntityId: unit,
                role: 'spare',
                roleLabel: 'Spare unit',
                fulfilment: 'tracked',
                maxBackdateDays: 31,
            },
        }),
    },
    // LOST-UNIT-2: one that nobody hands over, as an operator or a place is.
    {
        name: 'A rental order may plan a helper',
        draft: (authored) => (0, index_js_1.draftBookingSlot)((0, index_js_1.bookableResourceTargets)(authored), (0, index_js_1.bookingOwnerTargets)(authored), {
            kind: 'declareBookingSlot',
            bookingSlot: {
                action: 'declare',
                ownerEntityId: order,
                resourceEntityId: unit,
                role: 'helper',
                roleLabel: 'Helper',
                fulfilment: 'scheduled',
            },
        }),
    },
    // LOST-UNIT-2: a shorter action of the owner's: no rent is billed by it.
    {
        name: 'Bill the loss alone',
        draft: (authored) => {
            const back = authored.operations.find((op) => op.operationId === `${NS}:operation.${three_in_one_setup_js_1.TYPES.rental}_unit_return`);
            return {
                kind: 'extendLifecycle',
                entity: order,
                states: [],
                transitions: [
                    {
                        label: 'Bill the loss alone',
                        from: 'Agreed',
                        to: 'Lost',
                        asks: [(0, three_in_one_setup_js_1.field)(`${three_in_one_setup_js_1.TYPES.rental}_lost_on`)],
                        right: back.permission.targetId,
                    },
                ],
            };
        },
    },
    (0, exports.does)('Bill the loss alone', 'End the booking: the Fleet units is lost, on Lost on'),
    (0, exports.does)('Bill the loss alone', `${ADD_LOSS}, in stock at Kept at`),
    (0, exports.does)('Bill the loss alone', 'Bill losses', { whenNothing: 'goOn' }),
    (0, exports.does)('Bill the loss alone', 'Issue', {}, 'Bill losses'),
];
/** As the bare one, with a rent of 900.00 for thirty days, billed in advance by
 * the hand-over; one that comes back keeps the time that was paid. */
exports.LOST_AHEAD_STEPS = exports.LOST_BARE_STEPS.map((step) => step.name === 'Time rates'
    ? {
        name: step.name,
        draft: (authored) => {
            const rule = structuredClone((0, index_js_1.draftPriceRule)(authored, {
                ...weekly,
                name: 'Rent ahead',
                unit: 'atStart',
                also: [],
                schedule: 'end',
                slot: exports.LOST_SLOT,
                early: 'actualEnd',
            }));
            const part = (kind) => rule.patches.find((one) => one.kind === kind);
            const ratePlan = part('addRatePlanVersion').ratePlan;
            const thirty = { kind: 'fixedDays', days: 30 };
            ratePlan.schedule = thirty;
            const [rent] = ratePlan.components;
            rent.occurrence = {
                kind: 'recurring',
                cadence: thirty,
                fixedFeeDuringPause: 'continue',
            };
            part('bindRatePlan').timing = {
                [String(rent.id)]: { when: 'advance', earlyEnd: 'keepPaidPeriod' },
            };
            return rule;
        },
    }
    : step);
/** LOST-UNIT-2: as the first one, where whoever reports a loss, or takes the
 * report back, also says why, and the order's page lists its changes. */
exports.LOST_TOLD_STEPS = exports.LOST_STEPS.flatMap((step) => {
    if (step.name !== 'Report lost, and back')
        return [step];
    return [
        {
            name: 'The order says why, and its page lists what changed',
            draft: () => (0, three_in_one_setup_js_1.set)([
                {
                    kind: 'addField',
                    entity: order,
                    field: { label: 'Why', type: 'text' },
                },
                {
                    kind: 'declareChangeHistory',
                    entity: order,
                    show: true,
                },
            ]),
        },
        {
            name: step.name,
            draft: (authored) => {
                const action = structuredClone(step.draft(authored));
                for (const one of action.transitions)
                    one.asks = [...(one.asks ?? []), (0, three_in_one_setup_js_1.field)(`${three_in_one_setup_js_1.TYPES.rental}_why`)];
                return action;
            },
        },
    ];
});
/** LOST-UNIT-2: as the first one, with sales tax on the invoice. The company's
 * own rules name the code of rent, of a delivery and of what is replaced. The
 * order says the place. Every code is invented. */
exports.LOST_TAXED_STEPS = [
    ...exports.LOST_STEPS.slice(0, exports.LOST_BASE.length + exports.lossSetup.length),
    {
        name: 'An order says where it is used',
        draft: () => ({
            kind: 'addField',
            entity: order,
            field: { label: 'Used at', type: 'text' },
        }),
    },
    {
        name: 'Sales tax on customer invoices and credit notes',
        draft: (authored) => {
            const makers = (0, document_tax_js_1.documentTaxLineMakers)(authored, (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.invoice));
            const of = (words) => {
                const [found, ...more] = makers.filter(({ label }) => words.test(label));
                strict_1.default.ok(found && !more.length, `${String(words)}: ${makers.map(({ label }) => label).join(' | ')}`);
                return found.maker;
            };
            return (0, three_in_one_setup_js_1.set)([
                {
                    kind: 'declareDocumentTax',
                    schemaVersion: 'v6',
                    entity: (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.invoice),
                    rules: {
                        places: [
                            { entity: order, field: (0, three_in_one_setup_js_1.field)(`${three_in_one_setup_js_1.TYPES.rental}_used_at`) },
                        ],
                    },
                    lineCodes: [
                        { maker: of(/Time rates/u), kind: 'Rent' },
                        { maker: of(/Delivery/u), kind: 'Delivery' },
                        { maker: of(/Bill losses/u), kind: 'Replacement' },
                    ],
                },
                {
                    kind: 'declareDocumentTax',
                    schemaVersion: 'v6',
                    entity: (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.credit),
                },
            ]);
        },
    },
    ...exports.reportLost,
];
const composeLost = (steps = exports.LOST_STEPS) => (0, three_in_one_setup_js_1.composeSteps)(steps);
exports.composeLost = composeLost;
