"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TYPES = exports.slotOf = exports.EQUIPMENT = exports.RENTAL = exports.VISIT = exports.TECHNICIAN = exports.TRUCK = exports.DELIVERY = exports.ent = exports.NS = void 0;
exports.readBase = readBase;
exports.rolesChain = rolesChain;
exports.rowsFixture = rowsFixture;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
exports.NS = 'northstar.app';
const ent = (local) => `${exports.NS}:entity.custom_${local}`;
exports.ent = ent;
exports.DELIVERY = (0, exports.ent)('delivery_work_order');
exports.TRUCK = (0, exports.ent)('truck');
exports.TECHNICIAN = (0, exports.ent)('technician');
exports.VISIT = (0, exports.ent)('site_visit');
exports.RENTAL = (0, exports.ent)('rental_order');
exports.EQUIPMENT = (0, exports.ent)('equipment');
const slotOf = (owner, role) => owner.replace(':entity.', ':slot.') + '_' + role;
exports.slotOf = slotOf;
const resource = (label) => ({
    kind: 'addRecordType',
    label,
    fields: [{ label: 'Name', type: 'text', required: true }],
});
const owner = (label) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Notes', type: 'text' },
    ],
});
exports.TYPES = [
    owner('Delivery work order'),
    owner('Site visit'),
    owner('Rental order'),
    resource('Truck'),
    resource('Technician'),
    resource('Equipment'),
];
function readBase() {
    return JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
}
function apply(base, chain) {
    const applied = (0, index_js_1.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied.status === 'applied' ? null : applied));
    return applied.authored;
}
/** Resources and roles, drafted on the types. */
function rolesChain(base = readBase()) {
    const typed = apply(base, exports.TYPES);
    const targets = (0, index_js_1.customizationTargets)(typed);
    const resources = [exports.TRUCK, exports.TECHNICIAN, exports.EQUIPMENT].map((entityId) => (0, index_js_1.draftBookableResource)(targets.bookableResources, {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId },
    }));
    const slot = (ownerEntityId, resourceEntityId, role, roleLabel, fulfilment = 'scheduled') => (0, index_js_1.draftBookingSlot)(targets.bookableResources, targets.bookingOwners, {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId,
            resourceEntityId,
            role,
            roleLabel,
            fulfilment,
        },
    }, resources);
    return [
        ...exports.TYPES,
        ...resources,
        slot(exports.DELIVERY, exports.TRUCK, 'truck', 'Truck'),
        slot(exports.DELIVERY, exports.TECHNICIAN, 'technician', 'Technician'),
        slot(exports.VISIT, exports.TECHNICIAN, 'installer', 'Installer'),
        slot(exports.RENTAL, exports.EQUIPMENT, 'equipment', 'Equipment', 'tracked'),
        slot(exports.RENTAL, exports.TRUCK, 'delivery_truck', 'Delivery truck'),
    ];
}
/** The roles chain applied, plus a drafted Delivery calendar over it. */
function rowsFixture(base = readBase()) {
    const chain = rolesChain(base);
    const roles = apply(base, chain);
    const calendar = (0, index_js_1.draftResourceRowsRevision)(roles, {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Dispatch day',
        entity: exports.DELIVERY,
    });
    return { base, chain, roles, calendar, apply };
}
