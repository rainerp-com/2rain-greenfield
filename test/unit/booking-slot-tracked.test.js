"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOOKING-SLOT-2 (docs/design-notes/BOOKING-SLOT.md §3.2-3.3, §4, §10 rows C3,
 * C14, C16 and the slice-2 rows): a tracked role records the hand-over (Start)
 * and the return, every new role can change its hours, a hand-over or return
 * may be recorded late within the role's bounded days, and a resource booked
 * through the members takes a block that stays retirable after a second role.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const service_evidence_js_1 = require("../../packages/canonical-model/src/service-evidence.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const editor_js_1 = require("../../packages/customization/src/apply/editor.js");
const booking_class_js_1 = require("../../packages/customization/src/booking-class.js");
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const booking_slot_js_1 = require("../../packages/customization/src/booking-slot.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const NS = 'northstar.app';
const ent = (local) => `${NS}:entity.custom_${local}`;
const PARTY = `${NS}:entity.party`;
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const base = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application;
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application');
const named = (label, fields = []) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const types = [
    named('Equipment', [
        {
            label: 'Status',
            type: 'choice',
            required: true,
            options: ['Ready', 'Down'],
        },
    ]),
    named('Rental order'),
    named('Repair job'),
];
const equipment = ent('equipment'), order = ent('rental_order'), repair = ent('repair_job');
function authored(chain) {
    const result = (0, index_js_2.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 800));
    return result.authored;
}
function resourceOf(chain, entityId) {
    return (0, index_js_2.draftBookableResource)((0, index_js_2.bookableResourceTargets)(authored(chain)), {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId },
    });
}
function slotOf(chain, owner, resource, role, extra = {}, prior = []) {
    const a = authored(chain);
    return (0, index_js_2.draftBookingSlot)((0, index_js_2.bookableResourceTargets)(a), (0, index_js_2.bookingOwnerTargets)(a), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: owner,
            resourceEntityId: resource,
            role,
            roleLabel: 'Equipment',
            ...extra,
        },
    }, prior);
}
const resource = resourceOf(types, equipment);
const tracked = slotOf(types, order, equipment, 'unit', { fulfilment: 'tracked', maxBackdateDays: 2 }, [resource]);
const trackedChain = [...types, resource, tracked];
const bookingOps = (d, slotId) => d.operations.filter((op) => op.booking && (!slotId || op.booking.slotId === slotId));
async function compile(chain) {
    return (0, index_js_2.compileInSandbox)({
        acknowledgement,
        base,
        chain,
        tip: (0, index_js_2.serializeRelease)(tip),
    });
}
(0, node_test_1.default)('a tracked role writes Hand over and Return on booking.fulfilment/v1 and compiles', async () => {
    const d = authored(trackedChain);
    const ops = bookingOps(d, tracked.slotId);
    const byVerb = new Map(ops.map((op) => [String(op.booking.operation), op]));
    strict_1.default.deepEqual([...byVerb.keys()].sort(), [
        'cancel',
        'changeInterval',
        'confirm',
        'hold',
        'return',
        'start',
    ]);
    const steward = (0, booking_slot_js_1.stewardPermissionId)(order);
    strict_1.default.equal(steward, `${NS}:permission.custom_rental_order_booking_steward`);
    for (const [verb, op] of byVerb) {
        const b = op.booking;
        // A person confirms every change but a Hold (owner ruling), each
        // hand-over and return included.
        strict_1.default.equal(op.confirmation, verb === 'hold' ? 'none' : 'humanRequired', `${verb}: a booking change runs without a person's confirmation`);
        strict_1.default.equal(op.permission.targetId, `${NS}:permission.custom_rental_order_update`, verb);
        strict_1.default.equal(b.fulfilmentMode, 'tracked');
        strict_1.default.equal(b.maxBackdateDays, 2, verb);
        strict_1.default.equal(b.kind, 'unit');
        if (verb === 'start' || verb === 'return') {
            strict_1.default.equal(b.bindingVersion, 'booking.fulfilment/v1');
            strict_1.default.equal(b.stewardPermission, steward);
            strict_1.default.equal(typeof b.maxCorrectionAgeDays, 'number');
        }
        else {
            strict_1.default.equal(b.bindingVersion, 'booking.commitment/v1');
            strict_1.default.equal('stewardPermission' in b, false);
        }
    }
    strict_1.default.equal(byVerb.get('start').operationId, `${NS}:operation.custom_rental_order_unit_start`);
    strict_1.default.equal(byVerb.get('start').label, 'Hand over Equipment');
    strict_1.default.equal(byVerb.get('return').label, 'Return Equipment');
    strict_1.default.equal(byVerb.get('changeInterval').operationId, `${NS}:operation.custom_rental_order_unit_change_interval`);
    strict_1.default.equal((0, index_js_1.bookingReaderFloor)({ operations: ops }), index_js_1.BOOKING_FULFILMENT_READER);
    const compiled = await compile(trackedChain);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 1500));
    const lines = compiled.steps.at(-1).rendered.lines;
    for (const line of [
        'Rental order can book one Equipment in the role “Equipment”: adds Hold, Confirm, Cancel, Change hours, Hand over, Return.',
        'A person confirms each hand-over and return of the Equipment. It can be recorded up to 2 days late, with a reason.',
        'New permission: Correct Rental order hand-overs and returns. Roles with every permission receive it; no other role does. Nothing uses it until a correction task is added.',
    ])
        strict_1.default.ok(lines.includes(line), `${line}\n${lines.join('\n')}`);
});
(0, node_test_1.default)('billing from possession accepts the tracked role as its subject', () => {
    // BILLING-BINDINGS §3.1 step 4: bookingPossession needs an active booking
    // operation with this slot, owner, tracked mode and the plan's unit.
    // The provider reads the normalized catalog, where every row has a lifecycle.
    const normal = (x) => ({
        ...x,
        operations: x.operations.map((op) => ({
            lifecycle: 'active',
            ...op,
        })),
    });
    const d = normal(authored(trackedChain));
    const usage = d.queries.find((q) => q.queryId === `${NS}:query.custom_rental_order_bookings`);
    const provider = (0, service_evidence_js_1.serviceUseProvider)(index_js_1.BOOKING_USAGE_BINDING);
    strict_1.default.equal(provider.subjectProblem(d, usage, tracked.slotId, 'each'), undefined);
    const scheduled = slotOf(types, order, equipment, 'plain', {}, [resource]);
    const s = normal(authored([...types, resource, scheduled]));
    strict_1.default.equal(provider.subjectProblem(s, s.queries.find((q) => q.queryId === `${NS}:query.custom_rental_order_bookings`), scheduled.slotId, 'each'), 'booking.trackedSlotRequired');
});
(0, node_test_1.default)('permission diff is exactly the minted IDs', () => {
    const before = authored([...types, resource]);
    const after = authored(trackedChain);
    const ids = (d) => new Set(d.permissions.map((p) => String(p.permissionId)));
    const old = ids(before);
    const minted = after.permissions
        .filter((p) => !old.has(String(p.permissionId)))
        .map((p) => ({
        permissionId: p.permissionId,
        action: p.action,
        resource: p.resource.targetId,
    }))
        .sort((a, b) => String(a.permissionId).localeCompare(String(b.permissionId)));
    strict_1.default.deepEqual(minted, [
        {
            permissionId: `${NS}:permission.custom_equipment_availability`,
            action: 'read',
            resource: equipment,
        },
        {
            permissionId: `${NS}:permission.custom_rental_order_booking_steward`,
            action: 'transition',
            resource: order,
        },
        {
            permissionId: `${NS}:permission.custom_rental_order_bookings`,
            action: 'read',
            resource: order,
        },
    ], 'the role minted a permission other than the availability read, the bookings read and the steward transition');
    // No permission that existed changed.
    for (const p of before.permissions)
        strict_1.default.equal((0, index_js_1.canonicalize)(after.permissions.find((q) => q.permissionId === p.permissionId)), (0, index_js_1.canonicalize)(p), String(p.permissionId));
    // A second tracked role on the same owner mints nothing new.
    const second = slotOf(trackedChain, order, equipment, 'spare', { fulfilment: 'tracked' }, [resource, tracked]);
    const again = authored([...trackedChain, second]);
    strict_1.default.deepEqual([...ids(again)].sort(), [...ids(after)].sort(), 'a later tracked role minted a permission');
    strict_1.default.equal(bookingOps(again, second.slotId).length, 6);
});
(0, node_test_1.default)('a scheduled role has Change hours but no hand-over, return or steward', () => {
    const scheduled = slotOf(types, order, equipment, 'plain', {}, [resource]);
    strict_1.default.equal(scheduled.choices.fulfilment, 'scheduled');
    strict_1.default.equal(scheduled.choices.steward, null);
    const d = authored([...types, resource, scheduled]);
    strict_1.default.deepEqual(bookingOps(d, scheduled.slotId)
        .map((op) => String(op.booking.operation))
        .sort(), ['cancel', 'changeInterval', 'confirm', 'hold']);
    strict_1.default.equal(d.permissions.some((p) => p.permissionId === (0, booking_slot_js_1.stewardPermissionId)(order)), false);
});
(0, node_test_1.default)('a hand-over or return can be recorded late only within 0 to 31 days', () => {
    for (const days of [0, 31]) {
        const s = slotOf(types, order, equipment, 'd' + String(days), { fulfilment: 'tracked', maxBackdateDays: days }, [resource]);
        for (const op of bookingOps(authored([...types, resource, s]), s.slotId))
            strict_1.default.equal(op.booking.maxBackdateDays, days, 'the role carried another backdate bound');
    }
    for (const days of [-1, 32, 1.5])
        strict_1.default.throws(() => slotOf(types, order, equipment, 'bad', { fulfilment: 'tracked', maxBackdateDays: days }, [resource]), /./u, String(days));
});
(0, node_test_1.default)('the record page offers Hand over when confirmed and Return when handed over', () => {
    const d = authored(trackedChain);
    const surface = d.surfaces.find((s) => s.surfaceId === `${NS}:surface.custom_rental_order_detail`);
    const actions = (0, editor_js_1.recordComposition)(d, surface, order).actions;
    const task = (verb) => actions.find((a) => a.actionId === `${NS}:action.custom_rental_order_unit_${verb}`);
    for (const [verb, state, label] of [
        ['start', 'confirmed', 'Hand over Equipment'],
        ['return', 'inUse', 'Return Equipment'],
    ]) {
        const t = task(verb);
        strict_1.default.ok(t, verb);
        strict_1.default.equal(t.label, label);
        strict_1.default.deepEqual(t.conditions, [
            {
                value: { source: 'booking', slotId: tracked.slotId, field: 'state' },
                operator: 'equals',
                compare: state,
            },
        ]);
        const [step] = t.steps;
        strict_1.default.equal(step.operation.targetId, `${NS}:operation.custom_rental_order_unit_${verb}`);
        const bound = new Map(step.bindings.map((b) => [
            b.path.join('.'),
            b.value,
        ]));
        strict_1.default.deepEqual(bound.get('arguments.bookingId'), {
            source: 'booking',
            slotId: tracked.slotId,
            field: 'bookingId',
        });
        strict_1.default.deepEqual(bound.get('arguments.bookingRevision'), {
            source: 'booking',
            slotId: tracked.slotId,
            field: 'revision',
        });
    }
    // Cancel stays hidden while the unit is out (slice 1's conditions).
    strict_1.default.ok(task('cancel').conditions.some((c) => c.operator === 'notEquals' && c.compare === 'inUse'));
    // A scheduled role gets no Hand over or Return.
    const scheduled = slotOf(types, order, equipment, 'plain', {}, [resource]);
    const s = authored([...types, resource, scheduled]);
    const page = s.surfaces.find((x) => x.surfaceId === `${NS}:surface.custom_rental_order_detail`);
    const ids = (0, editor_js_1.recordComposition)(s, page, order).actions.map((a) => String(a.actionId));
    strict_1.default.equal(ids.some((x) => x.endsWith('_start') || x.endsWith('_return')), false);
});
const draftBlock = (d, action) => (0, booking_rules_js_1.draftResourceBlock)((0, index_js_2.customizationTargets)(d).bookingRules, action === 'declare'
    ? {
        kind: 'declareResourceBlock',
        resourceBlock: {
            action,
            resourceEntity: equipment,
            fieldId: `${NS}:field.custom_equipment_status`,
            values: [`${NS}:option.custom_equipment_status_down`],
        },
    }
    : {
        kind: 'declareResourceBlock',
        resourceBlock: { action, resourceEntity: equipment },
    });
(0, node_test_1.default)('retire block after second slot', async () => {
    // A unit marked Down cannot be booked through the member-built role (S12b).
    const block = draftBlock(authored(trackedChain), 'declare');
    const blocked = [...trackedChain, block];
    // A second role on the same resource, from another owner type.
    const job = slotOf(blocked, repair, equipment, 'unit', {}, [resource]);
    const both = [...blocked, job];
    const d = authored(both);
    const carrying = (x) => bookingOps(x).filter((op) => op.lifecycle !== 'retired' && op.booking.resourceBlocks);
    // §3.3 item 1: the new role does not copy the block; one anchor carries it.
    strict_1.default.equal(carrying(d).length, 1, 'the block was copied onto a new role');
    const retire = draftBlock(d, 'retire');
    const retired = [...both, retire];
    const after = (0, index_js_2.applyCustomizationPatches)(base, retired);
    strict_1.default.equal(after.status, 'applied', 'the block could not be retired after a second role: ' +
        JSON.stringify(after).slice(0, 600));
    strict_1.default.equal(carrying(after.authored).length, 0);
    const compiled = await compile(retired);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 1500));
});
(0, node_test_1.default)('party resource mints custom_ IDs bound by customPermissionBindings', async () => {
    // §3.6 / Q7: a person booked through the first-party party type.
    const stem = (0, booking_slot_js_1.bookingStem)(PARTY);
    const party = resourceOf(types, PARTY);
    strict_1.default.deepEqual(party.choices.availability, (0, booking_slot_js_1.availabilityIds)(PARTY));
    strict_1.default.equal(party.choices.availability.permissionId, `${NS}:permission.${stem}_availability`);
    const crew = slotOf(types, repair, PARTY, 'technician', { fulfilment: 'tracked', roleLabel: 'Technician' }, [party]);
    const chain = [...types, party, crew];
    const d = authored(chain);
    const bound = (0, apply_js_1.customPermissionBindings)(d).map((b) => b.permissionId);
    for (const id of [
        `${NS}:permission.${stem}_availability`,
        `${NS}:permission.custom_repair_job_booking_steward`,
    ])
        strict_1.default.ok(bound.includes(id), `${id} has no binding`);
    strict_1.default.match(stem, /^custom_booking_[0-9a-f]{24}$/u);
    strict_1.default.ok(d.queries.some((q) => q.queryId === `${NS}:query.${stem}_availability`));
    const compiled = await compile(chain);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 1500));
});
(0, node_test_1.default)('a type booked by named record cannot also be booked by class', () => {
    const d = authored(trackedChain);
    const patch = (0, booking_class_js_1.draftBookingClass)((0, booking_class_js_1.bookingClassTargets)(d), {
        kind: 'declareBookingClass',
        bookingClass: {
            action: 'declare',
            resource: { entityId: equipment },
            member: { entityId: repair },
        },
    });
    const outcome = (0, index_js_2.applyCustomizationPatches)(base, [...trackedChain, patch]);
    strict_1.default.equal(outcome.status, 'refused', JSON.stringify(outcome));
    const refused = outcome;
    strict_1.default.equal(refused.code, 'CUSTOMIZE_BOOKING_CLASS_CONFLICT');
    strict_1.default.match(refused.message, /^Equipment is booked by named record; a type is booked either by class or by named record, not both\. \(northstar\.app:operation\.custom_rental_order_unit_[a-z_]+\)$/u, 'the class refusal is not the plain named-record sentence');
});
(0, node_test_1.default)('a scheduled role refuses a late-recording bound at authoring', () => {
    strict_1.default.throws(() => slotOf(types, order, equipment, 'sched_late', { maxBackdateDays: 2 }, [
        resource,
    ]), /Late recording applies only to a role that tracks hand-over and return/u);
    // Zero is the same as leaving it out.
    strict_1.default.equal(slotOf(types, order, equipment, 'sched_zero', { maxBackdateDays: 0 }, [
        resource,
    ]).choices.fulfilment, 'scheduled');
});
(0, node_test_1.default)('the preview for a 0-day role says it can be recorded later the same day, with a reason', async () => {
    const zero = slotOf(types, order, equipment, 'zero_day', { fulfilment: 'tracked', maxBackdateDays: 0 }, [resource]);
    const compiled = await compile([...types, resource, zero]);
    strict_1.default.equal(compiled.status, 'compiled');
    const lines = compiled.steps.at(-1).rendered.lines;
    strict_1.default.ok(lines.includes('A person confirms each hand-over and return of the Equipment. It is recorded as it happens. It can be recorded later the same day, with a reason; not on a later day.'), `the 0-day preview sentence does not match the engine\n${lines.join('\n')}`);
    strict_1.default.ok(!lines.some((line) => line.includes('cannot be recorded late')), 'the preview told the approver a 0-day role cannot be recorded late');
});
