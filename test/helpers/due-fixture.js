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
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HIRE = exports.dueView = exports.DUE_LIST = exports.withDueList = exports.dueDefinition = void 0;
exports.applyDueChain = applyDueChain;
exports.dueAuthored = dueAuthored;
exports.dueRelease = dueRelease;
exports.dueBookingChain = dueBookingChain;
/** SERVICE-DUE-1: due-changes.ts applied, normalized and compiled. */
const due_again_source_js_1 = require("../../packages/canonical-model/src/due-again-source.js");
const source_lists_js_1 = require("./source-lists.js");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const booking_slot_exchange_js_1 = require("../../packages/customization/src/booking-slot-exchange.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const due_changes_js_1 = require("./due-changes.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
__exportStar(require("./due-changes.js"), exports);
const base = () => JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
function applyDueChain(chain, from = base()) {
    return (0, index_js_2.applyCustomizationPatches)(from, chain.map((patch) => {
        const parsed = (0, index_js_2.parseCustomizationPatch)(patch);
        if (parsed.status !== 'parsed')
            throw new Error(JSON.stringify(parsed));
        return parsed.patch;
    }));
}
function dueAuthored(chain = (0, due_changes_js_1.dueChain)()) {
    const applied = applyDueChain(chain);
    if (applied.status !== 'applied')
        throw new Error(JSON.stringify(applied));
    return applied.authored;
}
const dueDefinition = (chain) => (0, index_js_1.normalizeApplicationPackage)(dueAuthored(chain));
exports.dueDefinition = dueDefinition;
/** The compiled application an owner's changes give, ready to install. */
function dueRelease(chain = (0, due_changes_js_1.dueChain)(), place) {
    const authored = dueAuthored(chain);
    place?.(authored);
    authored.package = base().package;
    return (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, apply_js_1.customPermissionBindings)(authored));
}
/** A design with the list of what is due, as one press in Customize makes it. */
const withDueList = (chain = (0, due_changes_js_1.dueChain)()) => [
    ...chain,
    (0, source_lists_js_1.readyList)(due_again_source_js_1.DUE_SOURCE)(dueAuthored(chain)),
];
exports.withDueList = withDueList;
exports.DUE_LIST = `${due_changes_js_1.DUE_NS}:surface.custom_due_list`;
const dueView = (label) => `${due_changes_js_1.DUE_NS}:list_view.custom_custom_due_list_${label.toLowerCase().replaceAll(' ', '_')}`;
exports.dueView = dueView;
exports.HIRE = `${due_changes_js_1.DUE_NS}:entity.custom_hire`;
/** The same design with a second rule and a Hire that books a Machine. */
function dueBookingChain(rules = [(0, due_changes_js_1.checkDue)()], 
/** Tracked, and the booked one can be exchanged for another. */
exchange = false) {
    const chain = [
        ...(0, due_changes_js_1.dueChain)(),
        ...rules,
        {
            kind: 'addRecordType',
            label: 'Hire',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
    ];
    const resource = (0, index_js_2.draftBookableResource)((0, index_js_2.bookableResourceTargets)(dueAuthored(chain)), {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: due_changes_js_1.DUE.machine },
    });
    const owners = dueAuthored(chain);
    const slot = (0, index_js_2.draftBookingSlot)((0, index_js_2.bookableResourceTargets)(owners), (0, index_js_2.bookingOwnerTargets)(owners), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: exports.HIRE,
            resourceEntityId: due_changes_js_1.DUE.machine,
            role: 'machine',
            roleLabel: 'Machine',
            fulfilment: exchange ? 'tracked' : 'scheduled',
        },
    }, [resource]);
    chain.push({
        kind: 'changeSet',
        patches: [resource, slot],
    });
    if (exchange)
        chain.push((0, booking_slot_exchange_js_1.slotExchangeMember)(`${due_changes_js_1.DUE_NS}:slot.custom_hire_machine`, true));
    return chain;
}
