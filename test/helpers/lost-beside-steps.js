"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LOST_FREE_STEPS = exports.LOST_MONEY_STEPS = exports.SHOP = exports.LOST_BESIDE_STEPS = exports.keptLater = exports.SWAP = void 0;
/**
 * BATCH-276, LOST-UNIT-2 beside the pieces it was joined with: the company of
 * `lost-unit-design.ts` whose unit can be exchanged for a reason, written down
 * as a Swap (EXCHANGE-ASKS-1), and whose place may be changed on a saved one
 * (MOVE-IN-BOOKS-1). Drafts only, no database.
 */
const booking_slot_exchange_js_1 = require("../../packages/customization/src/booking-slot-exchange.js");
const declare_result_mark_js_1 = require("../../packages/customization/src/apply/declare-result-mark.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const lost_unit_design_js_1 = require("./lost-unit-design.js");
const sell_home_steps_js_1 = require("./sell-home-steps.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.SWAP = 'custom_swap';
const swaps = {
    name: 'An exchange is written down as a Swap',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Swap', [
            { label: 'Name', type: 'text', required: true },
            { label: 'Day', type: 'date' },
            { label: 'Why', type: 'text' },
        ]),
        (0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)(exports.SWAP), 'Order', (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.rental), false),
        (0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)(exports.SWAP), 'Came back', (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.unit), false),
        (0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)(exports.SWAP), 'Went out', (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.unit), false),
        {
            kind: 'declareLifecycle',
            entity: (0, three_in_one_setup_js_1.entity)(exports.SWAP),
            initial: 'Open',
            states: [{ label: 'Open' }, { label: 'Taken back', role: 'blocked' }],
            transitions: [
                { label: 'Take back', from: 'Open', to: 'Taken back', cancels: true },
            ],
        },
    ]),
};
const exchanged = {
    name: 'An exchange asks why',
    draft: (authored) => (0, booking_slot_exchange_js_1.draftSlotExchange)((0, booking_slot_exchange_js_1.slotExchangeTargets)((0, three_in_one_setup_js_1.normalized)(authored)), {
        action: 'allowExchange',
        slotId: lost_unit_design_js_1.LOST_SLOT,
        askReason: true,
        writeDown: {
            record: (0, three_in_one_setup_js_1.entity)(exports.SWAP),
            link: (0, three_in_one_setup_js_1.relation)(`${exports.SWAP}_order`),
            cameBack: (0, three_in_one_setup_js_1.relation)(`${exports.SWAP}_came_back`),
            wentOut: (0, three_in_one_setup_js_1.relation)(`${exports.SWAP}_went_out`),
            copies: [
                {
                    to: (0, three_in_one_setup_js_1.field)(`${exports.SWAP}_name`),
                    from: (0, three_in_one_setup_js_1.field)(`${three_in_one_setup_js_1.TYPES.rental}_name`),
                },
            ],
            day: (0, three_in_one_setup_js_1.field)(`${exports.SWAP}_day`),
            reason: (0, three_in_one_setup_js_1.field)(`${exports.SWAP}_why`),
            undo: `northstar.app:operation.${exports.SWAP}_action_take_back`,
        },
    }),
};
exports.keptLater = {
    name: 'Where a unit is kept may be changed later',
    draft: (authored) => (0, index_js_1.draftSlotStock)((0, index_js_1.slotStockTargets)(authored), {
        action: 'linkStock',
        slotId: lost_unit_design_js_1.LOST_SLOT,
        item: (0, three_in_one_setup_js_1.relation)(`${three_in_one_setup_js_1.TYPES.unit}_stock_item`),
        location: (0, three_in_one_setup_js_1.relation)(`${three_in_one_setup_js_1.TYPES.unit}_kept_at`),
        outLocation: (0, three_in_one_setup_js_1.relation)(`${three_in_one_setup_js_1.TYPES.unit}_out_at`),
        placeChanges: true,
    })[0],
};
exports.LOST_BESIDE_STEPS = lost_unit_design_js_1.LOST_STEPS.flatMap((step) => step.name === 'Hand over and Return move the unit in stock'
    ? [swaps, exchanged, step, exports.keptLater]
    : [step]);
exports.SHOP = 'custom_shop';
const ORDER = three_in_one_setup_js_1.TYPES.rental;
/** What costs and brings in money is told by shop (SHOP-RESULT-1A and 2): the
 * order says whose goods leave, and an invoice whose income it is. */
const shops = [
    {
        name: 'Shops, and the links to them',
        draft: () => (0, three_in_one_setup_js_1.set)([
            {
                kind: 'addRecordType',
                label: 'Shop',
                companyOwnership: 'tenantShared',
                fields: [{ type: 'text', label: 'Name' }],
            },
            ...[ORDER, three_in_one_setup_js_1.TYPES.invoice].map((from) => (0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)(from), 'Shop', (0, three_in_one_setup_js_1.entity)(exports.SHOP), false)),
        ]),
    },
    {
        name: 'The result by shop',
        draft: (authored) => ({
            kind: 'declareResultMark',
            entity: (0, three_in_one_setup_js_1.entity)(exports.SHOP),
            name: 'Shop',
            sources: [
                ...new Set((0, declare_result_mark_js_1.resultMarkSources)(authored)
                    .filter(({ list }) => list === (0, three_in_one_setup_js_1.entity)(exports.SHOP))
                    .map(({ id }) => id)),
            ],
        }),
    },
];
/** A unit is sold only while nobody has it (SELL-HOME-1). */
const sold = [
    {
        name: 'A unit can be sold',
        draft: () => ({
            kind: 'extendLifecycle',
            entity: (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.unit),
            states: [{ label: 'Sold', role: 'success' }],
            transitions: [{ label: 'Sell', from: 'Available', to: 'Sold' }],
        }),
    },
    {
        name: 'Sold only while free',
        draft: () => (0, sell_home_steps_js_1.free)('Sell', 'sale', undefined, three_in_one_setup_js_1.TYPES.unit),
    },
];
/** The time by the day and the week, billed as the order says (RHYTHM-CUSTOMER-1). */
exports.LOST_MONEY_STEPS = [
    ...lost_unit_design_js_1.LOST_STEPS.map((step) => step.name === 'Time rates'
        ? {
            name: step.name,
            draft: (authored) => (0, index_js_1.draftPriceRule)(authored, {
                record: (0, three_in_one_setup_js_1.entity)(ORDER),
                name: 'Time rates',
                unit: 'day',
                also: ['week'],
                schedule: 'days28',
                rhythm: {},
                currency: 'CAD',
                customer: (0, three_in_one_setup_js_1.relation)(`${ORDER}_customer`),
                currencyField: (0, three_in_one_setup_js_1.field)(`${ORDER}_currency`),
                start: (0, three_in_one_setup_js_1.field)(`${ORDER}_starts_at`),
                end: (0, three_in_one_setup_js_1.field)(`${ORDER}_ends_at`),
                zone: 'America/Edmonton',
                slot: lost_unit_design_js_1.LOST_SLOT,
                early: 'actualEnd',
                invoice: { target: (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.invoice) },
            }),
        }
        : step),
    ...shops,
    ...sold,
];
const FREE = 'Lost at no charge';
/** A second action of the owner's: the unit is gone, the rent until that day is
 * billed and the unit itself is not. No line of a loss is added, so the action
 * posts the invoice that its charges stand on. */
exports.LOST_FREE_STEPS = [
    ...lost_unit_design_js_1.LOST_BARE_STEPS,
    {
        name: 'A loss that is not charged, and back',
        draft: (authored) => {
            const back = authored.operations.find(({ operationId }) => operationId === `northstar.app:operation.${ORDER}_unit_return`);
            const right = back.permission.targetId;
            return {
                kind: 'extendLifecycle',
                entity: (0, three_in_one_setup_js_1.entity)(ORDER),
                states: [{ label: 'Lost free', role: 'attention' }],
                transitions: [
                    {
                        label: FREE,
                        from: 'Agreed',
                        to: 'Lost free',
                        asks: [(0, three_in_one_setup_js_1.field)(`${ORDER}_lost_on`)],
                        right,
                    },
                    {
                        label: `Undo ${FREE.toLowerCase()}`,
                        from: 'Lost free',
                        to: 'Agreed',
                        right,
                    },
                ],
            };
        },
    },
    (0, lost_unit_design_js_1.does)(FREE, 'End the booking: the Fleet units is lost, on Lost on'),
    (0, lost_unit_design_js_1.does)(FREE, 'Write off on the booked Fleet units'),
    (0, lost_unit_design_js_1.does)(FREE, 'Generate charges', { whenNothing: 'goOn' }),
    (0, lost_unit_design_js_1.does)(FREE, 'Bill losses', { whenNothing: 'goOn' }),
    (0, lost_unit_design_js_1.does)(FREE, 'Issue', {}, 'Bill losses'),
    (0, lost_unit_design_js_1.does)(`Undo ${FREE.toLowerCase()}`, `Take back ${FREE}`),
];
