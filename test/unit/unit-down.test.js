"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * UNIT-DOWN-1 (docs/design-notes/UNIT-DOWN.md §5.1, slice 1 "Down blocks"):
 * a unit's own status, or its lifecycle state, blocks booking; a class member
 * is blocked through its class; the block's anchor cannot be removed under it.
 * Runtime proof is test/postgres/unit-down.test.ts and unit-down-members.test.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const NS = 'northstar.app';
const ent = (local) => `${NS}:entity.custom_${local}`;
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const base = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application;
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application');
const equipment = ent('equipment'), equipmentType = ent('equipment_type'), order = ent('rental_order');
const statusField = `${NS}:field.custom_equipment_status`;
const status = (name) => `${NS}:option.custom_equipment_status_${name}`;
const stateField = (0, booking_rules_js_1.lifecycleStateField)(`${NS}:machine.custom_equipment`);
const state = (name) => `${NS}:state.custom_equipment_${name}`;
const named = (label, fields = []) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const types = [
    named('Equipment type'),
    named('Equipment', [
        {
            label: 'Status',
            type: 'choice',
            required: true,
            options: ['Ready', 'Down'],
        },
        { label: 'Condition', type: 'choice', options: ['Good', 'Worn'] },
    ]),
    named('Rental order'),
];
const repairLifecycle = {
    kind: 'declareLifecycle',
    entity: equipment,
    initial: 'Ready',
    states: [{ label: 'Ready' }, { label: 'In repair' }],
    transitions: [
        { from: 'Ready', label: 'Send to repair', to: 'In repair' },
        { from: 'In repair', label: 'Repair done', to: 'Ready' },
    ],
};
function authored(chain) {
    const result = (0, index_js_2.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 800));
    return result.authored;
}
function refusal(chain) {
    const result = (0, index_js_2.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(result.status, 'refused', JSON.stringify(result).slice(0, 400));
    return result;
}
const compile = (chain) => (0, index_js_2.compileInSandbox)({
    acknowledgement,
    base,
    chain,
    tip: (0, index_js_2.serializeRelease)(tip),
});
function rules(chain) {
    return (0, booking_rules_js_1.bookingRuleTargets)(authored(chain));
}
function block(chain, resourceEntity, fieldId, values, action = 'declare') {
    return (0, booking_rules_js_1.draftResourceBlock)(rules(chain), {
        kind: 'declareResourceBlock',
        resourceBlock: action === 'declare'
            ? { action, resourceEntity, fieldId, values }
            : { action, resourceEntity },
    });
}
// The rental order books one named unit (BOOKING-SLOT-1).
const resource = (0, index_js_2.draftBookableResource)((0, index_js_2.bookableResourceTargets)(authored(types)), {
    kind: 'declareBookableResource',
    bookableResource: { action: 'declare', entityId: equipment },
});
const withResource = [...types, resource];
const slot = (() => {
    const a = authored(withResource);
    return (0, index_js_2.draftBookingSlot)((0, index_js_2.bookableResourceTargets)(a), (0, index_js_2.bookingOwnerTargets)(a), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: order,
            resourceEntityId: equipment,
            role: 'unit',
            roleLabel: 'Unit',
        },
    }, [resource]);
})();
const named_ = [...withResource, slot];
// The rental order reserves an Equipment type; units are its members (S11).
const declareClass = (chain) => (0, index_js_2.draftBookingClass)((0, index_js_2.customizationTargets)(authored(chain)).bookingClasses, {
    kind: 'declareBookingClass',
    bookingClass: {
        action: 'declare',
        resource: { entityId: equipmentType },
        member: { entityId: equipment },
        owner: { entityId: order },
    },
});
const classChain = [
    ...types,
    repairLifecycle,
    declareClass([...types, repairLifecycle]),
];
const availabilityOf = (d) => d.queries.filter((q) => q.sourceEntity.targetId === equipment &&
    q.readModel?.capability
        ?.targetId === 'northstar.booking:capability.availability');
const selectsField = (q, fieldId) => q.selections.some((s) => s.field.targetId === fieldId);
(0, node_test_1.default)('a lifecycle state declared after the role is offered as the status, grows the availability read and compiles (G1, G2)', async () => {
    const chain = [...named_, repairLifecycle];
    // Lifecycle never adds its state to a read-model query (apply/lifecycle.ts).
    strict_1.default.equal(availabilityOf(authored(chain)).some((q) => selectsField(q, stateField)), false);
    const offer = rules(chain).blocks.find((t) => t.resourceEntity === equipment);
    strict_1.default.equal(offer.carrier, 'resourceBlocks');
    strict_1.default.deepEqual(offer.fields.find((f) => f.fieldId === stateField), {
        fieldId: stateField,
        label: 'State',
        values: [
            { valueId: state('ready'), label: 'Ready' },
            { valueId: state('in_repair'), label: 'In repair' },
        ],
    });
    const down = block(chain, equipment, stateField, [state('in_repair')]);
    const full = [...chain, down];
    const d = authored(full);
    const queries = availabilityOf(d);
    strict_1.default.ok(queries.length > 0);
    for (const q of queries)
        strict_1.default.ok(selectsField(q, stateField), 'availability does not read the state');
    const hold = d.operations.find((op) => op.booking?.resourceBlocks);
    strict_1.default.deepEqual(hold.booking.resourceBlocks, {
        fieldId: stateField,
        values: [state('in_repair')],
    });
    // Replay reproduces the same package byte for byte.
    strict_1.default.equal((0, index_js_1.canonicalize)(authored(full)), (0, index_js_1.canonicalize)(d));
    const compiled = await compile(full);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 1500));
    const lines = compiled.steps.at(-1).rendered.lines;
    strict_1.default.ok(lines.includes('Blocks new bookings of “Equipment” while it is “In repair”. Each move is confirmed by a person; moving it on makes it bookable again.'), lines.join('\n'));
});
(0, node_test_1.default)('the lifecycle moves that put a unit in repair and take it out are confirmed by a person', () => {
    const d = authored([...named_, repairLifecycle]);
    for (const local of ['send_to_repair', 'repair_done']) {
        const op = d.operations.find((o) => o.operationId === `${NS}:operation.custom_equipment_action_${local}`);
        strict_1.default.equal(op.confirmation, 'humanRequired', local);
    }
});
(0, node_test_1.default)('an optional choice field is refused with its cause (G3)', () => {
    strict_1.default.throws(() => block(named_, equipment, `${NS}:field.custom_equipment_condition`, [
        `${NS}:option.custom_equipment_condition_worn`,
    ]), {
        message: "Condition can be left empty, so it cannot decide whether Equipment is down. Make it required, or use Equipment's status.",
    });
});
(0, node_test_1.default)('a class member is blocked through its class with no availability query (G4, OR-1)', async () => {
    const offers = rules(classChain);
    const member = offers.blocks.find((t) => t.resourceEntity === equipment);
    strict_1.default.equal(member.carrier, 'memberBlocks');
    strict_1.default.ok(member.fields.some((f) => f.fieldId === statusField));
    strict_1.default.ok(member.fields.some((f) => f.fieldId === stateField));
    const down = block(classChain, equipment, stateField, [state('in_repair')]);
    const full = [...classChain, down];
    const d = authored(full);
    strict_1.default.equal(availabilityOf(d).length, 0, 'an availability read was minted');
    const carriers = d.operations.filter((op) => op.booking?.memberBlocks);
    strict_1.default.equal(carriers.length, 1, 'the member block was copied');
    const b = carriers[0].booking;
    strict_1.default.equal(b.bindingVersion, 'booking.class/v1');
    strict_1.default.equal(b.memberEntity, equipment);
    strict_1.default.equal(b.resourceBlocks, undefined, 'the class itself was blocked');
    const pkg = structuredClone(d);
    pkg.package = base.package;
    strict_1.default.equal((0, index_js_1.bookingReaderFloor)((0, index_js_1.normalizeApplicationPackage)(pkg)), index_js_1.BOOKING_RESOURCE_BLOCK_OPERATION_READER);
    // Declaring again is refused: there is one rule, never a second mark.
    strict_1.default.throws(() => block(full, equipment, stateField, [state('in_repair')]), /requested rule state/u);
    strict_1.default.match(refusal([...full, down]).code, /CUSTOMIZE_BOOKING_RULE_CONFLICT/u);
    strict_1.default.equal((0, index_js_1.canonicalize)(authored(full)), (0, index_js_1.canonicalize)(d));
    const compiled = await compile(full);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 1500));
    // Retiring the rule restores the class binding exactly.
    const retired = [...full, block(full, equipment, '', [], 'retire')];
    strict_1.default.equal(authored(retired).operations.some((op) => op.booking?.memberBlocks), false);
});
(0, node_test_1.default)('removing the class that carries a member block is refused in plain words (W3, C11)', () => {
    const down = block(classChain, equipment, statusField, [status('down')]);
    const full = [...classChain, down];
    const retireClass = (0, index_js_2.draftBookingClass)((0, index_js_2.customizationTargets)(authored(full)).bookingClasses, {
        kind: 'declareBookingClass',
        bookingClass: { action: 'retire', classEntity: equipmentType },
    });
    const refused = refusal([...full, retireClass]);
    strict_1.default.equal(refused.code, 'CUSTOMIZE_BOOKING_RULE_CONFLICT');
    strict_1.default.equal(refused.message, 'The booking of Equipment type carries the rule that blocks Equipment. Remove that rule first, then remove the booking.');
    // Rule first, then the class: accepted.
    const retireRule = block(full, equipment, '', [], 'retire');
    authored([...full, retireRule, retireClass]);
});
(0, node_test_1.default)('the compiler refuses a member block its member read cannot see, two class carriers for one entity that disagree, and a field with no column (C13, W2)', () => {
    const down = block(classChain, equipment, statusField, [status('down')]);
    const d = authored([...classChain, down]);
    d.package = base.package;
    const ok = (0, index_js_1.normalizeApplicationPackage)(d);
    strict_1.default.equal((0, index_js_1.bookingDeclarationProblem)(ok), undefined);
    const carrier = (pkg) => pkg.operations.find((op) => op.booking?.memberBlocks);
    const mutate = (edit) => {
        const copy = structuredClone(d);
        edit(copy);
        try {
            return (0, index_js_1.bookingDeclarationProblem)((0, index_js_1.normalizeApplicationPackage)(copy));
        }
        catch (error) {
            throw new Error(JSON.stringify(error.diagnostics).slice(0, 600));
        }
    };
    // A required choice field the member's Q0 get does not select.
    strict_1.default.equal(mutate((pkg) => {
        const fields = pkg.fields;
        const hidden = structuredClone(fields.find((f) => f.fieldId === statusField));
        hidden.fieldId = `${NS}:field.custom_equipment_hidden`;
        hidden.label = 'Hidden';
        hidden.orderKey = 9990;
        for (const o of hidden.fieldType.options)
            o.optionId = String(o.optionId).replace('_status_', '_hidden_');
        fields.push(hidden);
        carrier(pkg).booking.memberBlocks.values = [
            `${NS}:option.custom_equipment_hidden_down`,
        ];
        carrier(pkg).booking.memberBlocks.fieldId =
            hidden.fieldId;
    }), String(carrier(d).operationId), 'a member block its member read cannot see was compiled');
    // A field that is not a stored column of the member (no domain).
    strict_1.default.equal(mutate((pkg) => {
        carrier(pkg).booking.memberBlocks.fieldId =
            `${NS}:field.custom_equipment_nothing`;
    }), String(carrier(d).operationId));
    // Two class carriers for one entity must agree (the unit block and the member
    // block are separate paths; this pins carrier agreement only).
    const other = d.operations.find((op) => op.booking?.bindingVersion === 'booking.class/v1' &&
        op !== carrier(d));
    strict_1.default.ok(mutate((pkg) => {
        const twin = pkg.operations.find((op) => op.operationId === other.operationId);
        twin.booking.memberBlocks = {
            fieldId: statusField,
            values: [status('ready')],
        };
    }));
});
