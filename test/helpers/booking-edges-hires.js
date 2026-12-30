"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.STOPPED = exports.HIRES = exports.BOOKS = exports.TRAILER = void 0;
exports.changes = changes;
exports.loaders = loaders;
/**
 * BOOKING-EDGES-1 with UNIT-EXCHANGE-1: two record types that book a unit,
 * exchange it and move it by their own actions, one with stock and one
 * without, made as an owner makes them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const booking_slot_exchange_js_1 = require("../../packages/customization/src/booking-slot-exchange.js");
const booking_edges_world_js_1 = require("./booking-edges-world.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const named = (label) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
});
const UNIT = three_in_one_setup_js_1.TYPES.unit;
const entity = (type) => `${agent_world_js_1.NS}:entity.${type}`;
exports.TRAILER = 'custom_trailers';
/** What each books: a loader, which is stock, or a trailer, which is not. */
exports.BOOKS = { custom_hires: UNIT, custom_loans: exports.TRAILER };
exports.HIRES = ['custom_hires', 'custom_loans'];
exports.STOPPED = ['out', 'awaiting_check'];
/** Made as an owner makes them: the record, its booking, its exchange, and
 * the steps by which its own actions move the loader. */
function changes() {
    const { base, changes: own } = (0, three_in_one_setup_js_1.composeThreeInOne)();
    const more = [];
    const add = (...patches) => more.push(...patches);
    const now = () => {
        const applied = customization.applyCustomizationPatches(base, [
            ...own.map((change) => change.patch),
            ...more,
        ]);
        strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
        return applied.authored;
    };
    const states = [
        { label: 'Out', role: 'inProgress' },
        { label: 'Awaiting check', role: 'attention' },
    ];
    const transitions = [
        { label: 'Hand out', from: 'Available', to: 'Out' },
        { label: 'Take back', from: 'Out', to: 'Available' },
        { label: 'Take to check', from: 'Out', to: 'Awaiting check' },
        { label: 'Checked', from: 'Awaiting check', to: 'Available' },
    ];
    add({ kind: 'extendLifecycle', entity: entity(UNIT), states, transitions }, named('Trailers'), {
        kind: 'declareLifecycle',
        entity: entity(exports.TRAILER),
        initial: 'Available',
        states: [{ label: 'Available', role: 'success' }, ...states],
        transitions,
    });
    const trailer = customization.draftBookableResource(customization.bookableResourceTargets(now()), {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: entity(exports.TRAILER) },
    });
    for (const [type, label] of [
        [exports.HIRES[0], 'Hires'],
        [exports.HIRES[1], 'Loans'],
    ])
        add({
            ...named(label),
        }, {
            kind: 'addLink',
            entity: entity(type),
            label: 'Loader',
            target: entity(exports.BOOKS[type]),
            required: false,
        }, {
            kind: 'declareLifecycle',
            entity: entity(type),
            initial: 'Agreed',
            states: ['Agreed', 'On hire', 'Closed', 'Called off'].map((state) => ({
                label: state,
                role: 'inProgress',
            })),
            transitions: [
                { label: 'Start', from: 'Agreed', to: 'On hire' },
                { label: 'End', from: 'On hire', to: 'Closed' },
                { label: 'Call off', from: 'Agreed', to: 'Called off' },
            ],
        });
    for (const type of exports.HIRES) {
        const slot = customization.draftBookingSlot(customization.bookableResourceTargets(now()), customization.bookingOwnerTargets(now()), {
            kind: 'declareBookingSlot',
            bookingSlot: {
                action: 'declare',
                ownerEntityId: entity(type),
                resourceEntityId: entity(exports.BOOKS[type]),
                role: 'loader',
                roleLabel: 'Loader',
                fulfilment: 'tracked',
                maxBackdateDays: 2,
            },
        }, type === exports.HIRES[1] ? [trailer] : []);
        add(...(type === exports.HIRES[1] ? [trailer] : []), slot);
        if (type === exports.HIRES[1])
            add(customization.draftResourceBlock((0, booking_rules_js_1.bookingRuleTargets)(now()), {
                kind: 'declareResourceBlock',
                resourceBlock: {
                    action: 'declare',
                    resourceEntity: entity(exports.TRAILER),
                    fieldId: `${agent_world_js_1.NS}:derived_state_field.machine.${exports.TRAILER}`,
                    values: exports.STOPPED.map((state) => `${agent_world_js_1.NS}:state.${exports.TRAILER}_${state}`),
                },
            }));
        const { slotId } = slot;
        if (type === exports.HIRES[0])
            add(customization.draftSlotStock(customization.slotStockTargets(now()), {
                action: 'linkStock',
                slotId,
                item: `${agent_world_js_1.NS}:relation.${UNIT}_stock_item`,
                location: `${agent_world_js_1.NS}:relation.${UNIT}_kept_at`,
                outLocation: `${agent_world_js_1.NS}:relation.${UNIT}_out_at`,
            })[0]);
        add((0, booking_slot_exchange_js_1.draftSlotExchange)((0, booking_slot_exchange_js_1.slotExchangeTargets)(now()), {
            action: 'allowExchange',
            slotId,
        }), ...[
            ['Start', 'hand_out'],
            ['End', 'take_to_check'],
        ].map(([action, move]) => ({
            kind: 'addLinkedStep',
            entity: entity(type),
            action,
            link: `${agent_world_js_1.NS}:relation.${type}_loader`,
            operation: (0, booking_edges_world_js_1.op)(`${exports.BOOKS[type]}_action_${move}`),
        })));
    }
    return more;
}
/** Units of the type this hire books, the stocked ones with their stock. */
async function loaders(w, type, code, count = 2) {
    const units = [];
    const make = type === exports.HIRES[0] ? await w.setting(code) : undefined;
    for (let i = 1; i <= count; i += 1) {
        const name = `Loader ${code}${String(i)}`;
        units.push((make
            ? await make.unit(name)
            : await w.world.create(exports.TRAILER, { name }, {})).recordId);
    }
    if (make)
        await (0, arrange_js_1.openingStock)(w.world, make.stock, make.kept, String(count));
    return units;
}
