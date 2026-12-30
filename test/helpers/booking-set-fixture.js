"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OPTION = exports.CONDITION = exports.slotOf = exports.RENTAL = exports.DELIVERY = exports.retireSet = exports.addRoles = exports.declare = exports.HELPER_SLOT = exports.TECH_SLOT = exports.TRUCK_SLOT = exports.CREW = void 0;
exports.applied = applied;
exports.setFixture = setFixture;
exports.wideFixture = wideFixture;
exports.blockFixture = blockFixture;
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const booking_slot_js_1 = require("../../packages/customization/src/booking-slot.js");
const resource_rows_fixture_js_1 = require("./resource-rows-fixture.js");
Object.defineProperty(exports, "DELIVERY", { enumerable: true, get: function () { return resource_rows_fixture_js_1.DELIVERY; } });
Object.defineProperty(exports, "RENTAL", { enumerable: true, get: function () { return resource_rows_fixture_js_1.RENTAL; } });
Object.defineProperty(exports, "slotOf", { enumerable: true, get: function () { return resource_rows_fixture_js_1.slotOf; } });
exports.CREW = 'northstar.app:set.custom_delivery_work_order_crew';
exports.TRUCK_SLOT = (0, resource_rows_fixture_js_1.slotOf)(resource_rows_fixture_js_1.DELIVERY, 'truck');
exports.TECH_SLOT = (0, resource_rows_fixture_js_1.slotOf)(resource_rows_fixture_js_1.DELIVERY, 'technician');
exports.HELPER_SLOT = (0, resource_rows_fixture_js_1.slotOf)(resource_rows_fixture_js_1.DELIVERY, 'helper');
function applied(patches, from = (0, resource_rows_fixture_js_1.readBase)()) {
    const result = (0, index_js_1.applyCustomizationPatches)(from, patches);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status === 'applied' ? null : result).slice(0, 600));
    return result.authored;
}
const declare = (authored, slotIds, extra = {}) => (0, index_js_1.draftBookingSet)(authored, {
    kind: 'declareBookingSet',
    bookingSet: {
        action: 'declare',
        ownerEntityId: extra.ownerEntityId ?? resource_rows_fixture_js_1.DELIVERY,
        setKey: extra.setKey ?? 'crew',
        setLabel: extra.setLabel ?? 'Delivery crew',
        slotIds: [...slotIds],
    },
});
exports.declare = declare;
const addRoles = (authored, slotIds) => (0, index_js_1.draftBookingSet)(authored, {
    kind: 'declareBookingSet',
    bookingSet: { action: 'addRoles', setId: exports.CREW, slotIds: [...slotIds] },
});
exports.addRoles = addRoles;
const retireSet = (authored, setId = exports.CREW) => (0, index_js_1.draftBookingSet)(authored, {
    kind: 'declareBookingSet',
    bookingSet: { action: 'retire', setId },
});
exports.retireSet = retireSet;
/** Types, resources, roles (Helper added), the calendar, then the set. */
function setFixture(base = (0, resource_rows_fixture_js_1.readBase)()) {
    const roles = (0, resource_rows_fixture_js_1.rolesChain)(base);
    const typed = applied(roles, base);
    const targets = (0, index_js_1.customizationTargets)(typed);
    const helper = (0, index_js_1.draftBookingSlot)(targets.bookableResources, targets.bookingOwners, {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: resource_rows_fixture_js_1.DELIVERY,
            resourceEntityId: resource_rows_fixture_js_1.TECHNICIAN,
            role: 'helper',
            roleLabel: 'Helper',
        },
    });
    const chain = [...roles, helper];
    const withRoles = applied(chain, base);
    const calendar = (0, index_js_1.draftResourceRowsRevision)(withRoles, {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Dispatch day',
        entity: resource_rows_fixture_js_1.DELIVERY,
    });
    const viewed = applied([...chain, calendar], base);
    const crew = (0, exports.declare)(viewed, [exports.TRUCK_SLOT, exports.TECH_SLOT]);
    let published;
    return {
        base,
        chain,
        withRoles,
        calendar,
        viewed,
        crew,
        /** Lazy: the gated apply runs only for the tests that read it, so a
         * control's mutation reaches a test's named assertion first. */
        get published() {
            return (published ??= applied([...chain, calendar, crew], base));
        },
    };
}
/** H6: Delivery with 20 roles, a calendar of all 20 and a set of all 20.
 * A Customize page holds 24 actions (8 roles with Hold, Confirm and Cancel
 * buttons), so the 17 roles after Truck, Technician and Helper are declared as
 * `booking.slot/v1` members, which write no page buttons; they alternate
 * Truck and Technician. */
function wideFixture(base = (0, resource_rows_fixture_js_1.readBase)()) {
    const f = setFixture(base);
    const slotPatches = flat(f.chain).filter((p) => p.kind === 'declareBookingSlot' && p.choices.owner.entityId === resource_rows_fixture_js_1.DELIVERY);
    const like = (resource) => slotPatches.find((p) => p.choices.resource.entityId === resource).choices;
    const extra = Array.from({ length: 17 }, (_, i) => {
        const c = like(i % 2 === 0 ? resource_rows_fixture_js_1.TRUCK : resource_rows_fixture_js_1.TECHNICIAN);
        const role = 'position_' + String(i + 4);
        const ids = (0, booking_slot_js_1.bookingSlotIds)(resource_rows_fixture_js_1.DELIVERY, role);
        const choices = {
            owner: c.owner,
            resource: c.resource,
            role,
            roleLabel: 'Position ' + String(i + 4),
            fulfilment: 'scheduled',
            maxBackdateDays: 0,
            operationIds: ids.operationIds,
            steward: null,
        };
        return {
            kind: 'declareBookingSlot',
            slotId: ids.slotId,
            slotRevision: (0, booking_slot_js_1.slotRevision)(ids.slotId, choices),
            choices,
        };
    });
    const chain = [...f.chain, ...extra];
    const calendar = (0, index_js_1.draftResourceRowsRevision)(applied(chain, base), {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Dispatch day',
        entity: resource_rows_fixture_js_1.DELIVERY,
    });
    const viewed = applied([...chain, calendar], base);
    const slots = [
        exports.TRUCK_SLOT,
        exports.TECH_SLOT,
        exports.HELPER_SLOT,
        ...extra.map((s) => s.slotId),
    ];
    const crew = (0, exports.declare)(viewed, slots);
    const published = applied([...chain, calendar, crew], base);
    /** The resource type each position books, in set order. */
    const kinds = [
        resource_rows_fixture_js_1.TRUCK,
        resource_rows_fixture_js_1.TECHNICIAN,
        resource_rows_fixture_js_1.TECHNICIAN,
        ...extra.map((s) => s.choices.resource.entityId),
    ];
    return { chain, calendar, crew, published, slots, kinds };
}
const flat = (c) => c.flatMap((p) => (p.kind === 'changeSet' ? p.patches : [p]));
const CONDITION = (type) => `northstar.app:field.custom_${type}_condition`;
exports.CONDITION = CONDITION;
const OPTION = (type, value) => `northstar.app:option.custom_${type}_condition_${value}`;
exports.OPTION = OPTION;
/** H16: Truck and Technician carry a required Condition; the Truck block is
 * declared before the set (block-then-set). */
function blockFixture(base = (0, resource_rows_fixture_js_1.readBase)()) {
    const conditions = ['Truck', 'Technician'].map((label) => ({
        kind: 'addField',
        entity: label === 'Truck' ? resource_rows_fixture_js_1.TRUCK : resource_rows_fixture_js_1.TECHNICIAN,
        screens: 'record',
        field: {
            label: 'Condition',
            type: 'choice',
            required: true,
            options: ['Ready', 'Offline'],
        },
    }));
    const f = setFixture(base);
    const roles = [...f.chain, ...conditions];
    const block = (on, authored) => (0, index_js_1.draftResourceBlock)((0, index_js_1.customizationTargets)(authored).bookingRules, {
        kind: 'declareResourceBlock',
        resourceBlock: {
            action: 'declare',
            resourceEntity: on === 'truck' ? resource_rows_fixture_js_1.TRUCK : resource_rows_fixture_js_1.TECHNICIAN,
            fieldId: (0, exports.CONDITION)(on),
            values: [(0, exports.OPTION)(on, 'offline')],
        },
    });
    const truckBlock = block('truck', applied(roles, base));
    const calendar = (0, index_js_1.draftResourceRowsRevision)(applied([...roles, truckBlock], base), {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Dispatch day',
        entity: resource_rows_fixture_js_1.DELIVERY,
    });
    const viewed = applied([...roles, truckBlock, calendar], base);
    const crew = (0, exports.declare)(viewed, [exports.TRUCK_SLOT, exports.TECH_SLOT]);
    const published = applied([...roles, truckBlock, calendar, crew], base);
    const technicianBlock = block('technician', published);
    const blocked = applied([...roles, truckBlock, calendar, crew, technicianBlock], base);
    return {
        chain: [...roles, truckBlock, calendar, crew],
        published,
        technicianBlock,
        blocked,
        retire: (0, exports.retireSet)(blocked),
    };
}
