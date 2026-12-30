"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LOST_OF_SEVERAL = exports.planVisit = exports.VISIT = exports.reportOneLost = exports.lossesOfSeveral = exports.UNDO = exports.REPORT = exports.LOSS = void 0;
/**
 * LOST-UNIT-2, step 3: one order whose lines each book a unit
 * (`several-units-steps.ts`), one of which can be reported lost on its own
 * line: its booking and its rent end, and what it costs stands with the order,
 * on one bill beside the rent of the others. Drafts only, by Customize's forms.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const lost_unit_design_js_1 = require("./lost-unit-design.js");
const several_units_steps_js_1 = require("./several-units-steps.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const NS = 'northstar.app';
exports.LOSS = `${several_units_steps_js_1.ORDER}_losses`;
exports.REPORT = `${NS}:operation.${several_units_steps_js_1.UNIT}_action_report_lost`;
exports.UNDO = `${NS}:operation.${several_units_steps_js_1.UNIT}_action_undo_report_lost`;
const step = (0, lost_unit_design_js_1.doesOn)((0, three_in_one_setup_js_1.entity)(several_units_steps_js_1.UNIT));
exports.lossesOfSeveral = [
    {
        name: 'A pump has a replacement price and can be lost',
        draft: () => (0, three_in_one_setup_js_1.set)([
            {
                kind: 'addField',
                entity: (0, three_in_one_setup_js_1.entity)(several_units_steps_js_1.PUMP),
                field: {
                    label: 'Replacement price',
                    type: 'money',
                    currency: { kind: 'fixed', code: 'CAD' },
                },
            },
            {
                kind: 'declareLifecycle',
                entity: (0, three_in_one_setup_js_1.entity)(several_units_steps_js_1.PUMP),
                initial: 'Available',
                states: [
                    { label: 'Available', role: 'success' },
                    { label: 'Lost', role: 'blocked' },
                ],
                transitions: [
                    { label: 'Write off', from: 'Available', to: 'Lost' },
                    { label: 'Found', from: 'Lost', to: 'Available' },
                ],
            },
        ]),
    },
    {
        name: 'A unit says when it was lost; the order says what',
        draft: () => (0, three_in_one_setup_js_1.set)([
            {
                kind: 'addField',
                entity: (0, three_in_one_setup_js_1.entity)(several_units_steps_js_1.UNIT),
                field: { label: 'Lost on', type: 'date' },
            },
            {
                kind: 'addLineTable',
                entity: (0, three_in_one_setup_js_1.entity)(several_units_steps_js_1.ORDER),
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
            (0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)(exports.LOSS), 'Product', (0, three_in_one_setup_js_1.entity)('item'), false),
            (0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)(exports.LOSS), 'Location', (0, three_in_one_setup_js_1.entity)('location'), false),
        ]),
    },
    {
        name: 'What a unit books can be reported lost',
        draft: (authored) => (0, index_js_1.draftSlotLosses)((0, index_js_1.slotLossesTargets)(authored), {
            action: 'allowLosses',
            slotId: several_units_steps_js_1.SLOT,
        }),
    },
    {
        name: 'Report lost, and back, on the unit',
        draft: (authored) => {
            const back = authored.operations.find((op) => op.operationId === `${NS}:operation.${several_units_steps_js_1.UNIT}_pump_return`);
            const right = back.permission.targetId;
            return {
                kind: 'extendLifecycle',
                entity: (0, three_in_one_setup_js_1.entity)(several_units_steps_js_1.UNIT),
                states: [{ label: 'Lost', role: 'attention' }],
                transitions: [
                    {
                        label: 'Report lost',
                        from: 'Agreed',
                        to: 'Lost',
                        asks: [(0, three_in_one_setup_js_1.field)(`${several_units_steps_js_1.UNIT}_lost_on`)],
                        right,
                    },
                    { label: 'Undo report lost', from: 'Lost', to: 'Agreed', right },
                ],
            };
        },
    },
    {
        name: 'Losses leave stock',
        draft: () => ({
            kind: 'declareLineStock',
            schemaVersion: 'v6',
            recordType: (0, three_in_one_setup_js_1.entity)(several_units_steps_js_1.ORDER),
            lines: (0, three_in_one_setup_js_1.relation)(`${exports.LOSS}_parent`),
            item: (0, three_in_one_setup_js_1.relation)(`${exports.LOSS}_product`),
            quantity: (0, three_in_one_setup_js_1.field)(`${exports.LOSS}_quantity`),
            unit: (0, three_in_one_setup_js_1.field)(`${exports.LOSS}_unit`),
            location: { on: 'line', link: (0, three_in_one_setup_js_1.relation)(`${exports.LOSS}_location`) },
            take: {
                when: 'button',
                inStates: [`${NS}:state.${several_units_steps_js_1.ORDER}_agreed`],
            },
            costing: 'quantityOnly',
        }),
    },
    {
        name: 'Losses are billed onto the order invoice',
        draft: (authored) => {
            const offers = (0, index_js_1.lineBillingTargets)(authored).filter((t) => t.source === (0, three_in_one_setup_js_1.entity)(several_units_steps_js_1.ORDER) && t.document === (0, three_in_one_setup_js_1.entity)(several_units_steps_js_1.INVOICE));
            strict_1.default.equal(offers.length, 1, 'one way to bill a loss');
            return (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), 'Bill losses')
                .member;
        },
    },
];
exports.reportOneLost = [
    step('Report lost', 'End the booking: the Pumps is lost, on Lost on'),
    step('Report lost', 'Write off on the booked Pumps'),
    step('Report lost', 'Add a line to Losses, charged at Replacement price'),
    step('Report lost', 'Take losses from stock', { whenNothing: 'goOn' }),
    step('Report lost', 'Take from stock'),
    step('Report lost', 'Generate charges', { whenNothing: 'goOn' }),
    step('Report lost', 'Bill losses', { whenNothing: 'goOn' }),
    step('Report lost', 'Issue', {}, 'Bill losses'),
    step('Undo report lost', 'Take back Report lost'),
];
/** Something is planned for each unit that is out, for its own day: a check, a
 * collection, a visit. It follows the unit (RECORD-FOLLOWS-1). */
exports.VISIT = 'custom_visits';
const visit = (kind, local) => `${NS}:${kind}.${exports.VISIT}${local && `_${local}`}`;
exports.planVisit = [
    {
        name: 'A visit is planned for the day a unit stops',
        draft: () => (0, three_in_one_setup_js_1.set)([
            {
                kind: 'addField',
                entity: (0, three_in_one_setup_js_1.entity)(several_units_steps_js_1.UNIT),
                field: { label: 'Stops on', type: 'date' },
            },
            (0, three_in_one_setup_js_1.recordType)('Visits', [
                { label: 'Name', type: 'text', required: true },
                { label: 'Day', type: 'date' },
            ]),
            (0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)(exports.VISIT), 'Unit', (0, three_in_one_setup_js_1.entity)(several_units_steps_js_1.UNIT), false),
            {
                kind: 'declareLifecycle',
                entity: (0, three_in_one_setup_js_1.entity)(exports.VISIT),
                initial: 'Planned',
                states: [
                    { label: 'Planned' },
                    { label: 'Under way' },
                    { label: 'Not needed' },
                ],
                transitions: [
                    { label: 'Start', from: 'Planned', to: 'Under way' },
                    {
                        label: 'Call off',
                        from: 'Planned',
                        to: 'Not needed',
                        cancels: true,
                    },
                    { label: 'Plan again', from: 'Not needed', to: 'Planned' },
                ],
            },
        ]),
    },
    {
        name: 'Plan visit',
        draft: () => ({
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Plan visit',
            source: (0, three_in_one_setup_js_1.entity)(several_units_steps_js_1.UNIT),
            target: {
                kind: 'create',
                entity: (0, three_in_one_setup_js_1.entity)(exports.VISIT),
                backLink: (0, three_in_one_setup_js_1.relation)(`${exports.VISIT}_unit`),
                header: [
                    { from: (0, three_in_one_setup_js_1.field)(`${several_units_steps_js_1.UNIT}_what`), to: (0, three_in_one_setup_js_1.field)(`${exports.VISIT}_name`) },
                    { from: (0, three_in_one_setup_js_1.field)(`${several_units_steps_js_1.UNIT}_stops_on`), to: (0, three_in_one_setup_js_1.field)(`${exports.VISIT}_day`) },
                ],
                repeat: 'once',
            },
        }),
    },
    {
        name: 'The visit follows the unit while it is agreed',
        draft: () => ({
            kind: 'declareFollower',
            entity: (0, three_in_one_setup_js_1.entity)(several_units_steps_js_1.UNIT),
            madeBy: `${NS}:operation.${several_units_steps_js_1.UNIT}_visits_generate`,
            dateFrom: (0, three_in_one_setup_js_1.field)(`${several_units_steps_js_1.UNIT}_stops_on`),
            dateTo: (0, three_in_one_setup_js_1.field)(`${exports.VISIT}_day`),
            stages: [`${NS}:state.${several_units_steps_js_1.UNIT}_agreed`],
            follows: [visit('state', 'planned')],
            callOff: [visit('operation', 'action_call_off')],
            takeUp: visit('operation', 'action_plan_again'),
        }),
    },
];
exports.LOST_OF_SEVERAL = [
    ...several_units_steps_js_1.UNIT_STEPS,
    // Its prices may differ by the pump, so a line can have one of its own.
    {
        ...several_units_steps_js_1.price,
        draft: (authored) => (0, index_js_1.draftPriceRule)(authored, (0, several_units_steps_js_1.priceOf)({ pricedBy: { item: { slotId: several_units_steps_js_1.SLOT } } })),
    },
    ...exports.lossesOfSeveral,
    ...exports.reportOneLost,
    ...exports.planVisit,
];
