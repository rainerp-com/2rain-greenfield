"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOOKING-SLOT-1 (docs/design-notes/BOOKING-SLOT.md §10, test U): the
 * Customize members that make an owner-built record type book named records.
 * Two businesses: a rental order books one equipment unit; a handyman service
 * visit books a van and two installers (two roles on one resource type).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const booking_slot_js_1 = require("../../packages/customization/src/booking-slot.js");
const booking_slot_period_js_1 = require("../../packages/customization/src/booking-slot-period.js");
const booking_slot_stock_js_1 = require("../../packages/customization/src/booking-slot-stock.js");
const booking_slot_exchange_js_1 = require("../../packages/customization/src/booking-slot-exchange.js");
const booking_slot_corrections_js_1 = require("../../packages/customization/src/booking-slot-corrections.js");
const booking_slot_losses_js_1 = require("../../packages/customization/src/booking-slot-losses.js");
const booking_slot_dates_js_1 = require("../../packages/customization/src/booking-slot-dates.js");
const booking_slot_late_js_1 = require("../../packages/customization/src/booking-slot-late.js");
const booking_slot_kind_js_1 = require("../../packages/customization/src/booking-slot-kind.js");
const booking_slot_pause_js_1 = require("../../packages/customization/src/booking-slot-pause.js");
const booking_slot_moments_js_1 = require("../../packages/customization/src/booking-slot-moments.js");
const booking_slot_stop_js_1 = require("../../packages/customization/src/booking-slot-stop.js");
const editor_js_1 = require("../../packages/customization/src/apply/editor.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const booking_rule_fixture_js_1 = require("../helpers/booking-rule-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const NS = 'northstar.app';
const ent = (local) => `${NS}:entity.custom_${local}`;
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const base = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application;
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application');
const golden = JSON.parse((0, node_fs_1.readFileSync)('test/fixtures/booking-slot/visit-equipment.golden.json', 'utf8'));
const named = (label, fields = []) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const rentalTypes = [
    named('Equipment', [
        { label: 'Status', type: 'choice', options: ['Ready', 'Down'] },
    ]),
    named('Rental order'),
];
const handymanTypes = [
    named('Van'),
    named('Installer'),
    named('Service visit'),
];
function apply(chain) {
    return (0, index_js_2.applyCustomizationPatches)(base, chain);
}
function authored(chain) {
    const result = apply(chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    return result.authored;
}
function resourceOf(chain, entityId, holdSeconds) {
    return (0, index_js_2.draftBookableResource)((0, index_js_2.bookableResourceTargets)(authored(chain)), {
        kind: 'declareBookableResource',
        bookableResource: {
            action: 'declare',
            entityId,
            ...(holdSeconds && { holdSeconds }),
        },
    });
}
function slotOf(chain, owner, resource, role, roleLabel, prior = [], extra = {}) {
    const a = authored(chain);
    return (0, index_js_2.draftBookingSlot)((0, index_js_2.bookableResourceTargets)(a), (0, index_js_2.bookingOwnerTargets)(a), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: owner,
            resourceEntityId: resource,
            role,
            roleLabel,
            ...extra,
        },
    }, prior);
}
const rentalResource = resourceOf(rentalTypes, ent('equipment'));
const rentalSlot = slotOf(rentalTypes, ent('rental_order'), ent('equipment'), 'equipment', 'Equipment', [rentalResource]);
const rentalChain = [...rentalTypes, rentalResource, rentalSlot];
async function compile(chain) {
    return (0, index_js_2.compileInSandbox)({
        acknowledgement,
        base,
        chain,
        tip: (0, index_js_2.serializeRelease)(tip),
    });
}
const sortById = (rows) => [...rows].sort((a, b) => String(a.operationId).localeCompare(String(b.operationId)));
(0, node_test_1.default)('slot operations equal the frozen visit-equipment golden', () => {
    const chain = (0, booking_rule_fixture_js_1.bookingRuleChain)(base);
    const [resource, slot] = chain.slice(-2);
    const d = authored(chain);
    // §10 ID map, and nothing else.
    const mapped = golden.operations.map((op) => {
        const text = JSON.stringify(op)
            .replaceAll('operation.custom_reserve_equipment', 'operation.custom_visit_equipment_hold')
            .replaceAll('operation.custom_equipment_confirm', 'operation.custom_visit_equipment_confirm')
            .replaceAll('operation.custom_equipment_cancel', 'operation.custom_visit_equipment_cancel')
            .replaceAll(`"${NS}:revision.custom_visit_equipment"`, `"${slot.slotRevision}"`)
            .replaceAll(`"${NS}:revision.custom_equipment"`, `"${resource.declarationRevision}"`);
        const row = JSON.parse(text);
        const verb = String(row.booking.operation);
        return {
            ...row,
            label: verb[0].toUpperCase() + verb.slice(1) + ' Equipment',
        };
    });
    // BOOKING-SLOT-2 (§3.2): every new role also writes Change hours, the
    // golden's Confirm with only its verb, ID and label changed.
    const confirm = mapped.find((op) => op.booking.operation === 'confirm');
    mapped.push({
        ...confirm,
        operationId: `${NS}:operation.custom_visit_equipment_change_interval`,
        label: 'Change hours for Equipment',
        booking: { ...confirm.booking, operation: 'changeInterval' },
    });
    const members = d.operations.filter((op) => op.booking);
    strict_1.default.equal((0, index_js_1.canonicalize)(sortById(members)), (0, index_js_1.canonicalize)(sortById(mapped)));
    // Slot, permission, query, selection and metric IDs match literally. The
    // minted permission's `label` is the one allowed change (review NOTE 4): the
    // golden keeps main's hand-written "Equipment read"; the member names it
    // "See Equipment availability" so no grant screen shows two "Equipment read".
    const allowed = {
        [`${NS}:permission.custom_equipment_availability`]: {
            label: 'See Equipment availability',
        },
    };
    for (const [table, key] of [
        ['permissions', 'permissionId'],
        ['queries', 'queryId'],
    ])
        for (const row of golden[table])
            strict_1.default.equal((0, index_js_1.canonicalize)(d[table].find((r) => r[key] === row[key])), (0, index_js_1.canonicalize)({ ...row, ...allowed[String(row[key])] }), String(row[key]));
    for (const row of golden.capabilityRequirements)
        strict_1.default.equal((0, index_js_1.canonicalize)(d.capabilityRequirements.find((r) => r.capabilityId === row.capabilityId)), (0, index_js_1.canonicalize)(row));
});
(0, node_test_1.default)('compiled floors equal fixture floors', () => {
    const members = authored((0, booking_rule_fixture_js_1.bookingRuleChain)(base)).operations.filter((op) => op.booking);
    strict_1.default.equal((0, index_js_1.bookingReaderFloor)({ operations: members }), index_js_1.BOOKING_OPERATION_READER);
    strict_1.default.equal((0, index_js_1.bookingReaderFloor)(golden), index_js_1.BOOKING_OPERATION_READER);
    strict_1.default.equal((0, index_js_1.bookingAvailabilityReaderFloor)({ operations: members }), index_js_1.BOOKING_AVAILABILITY_QUERY_READER);
    strict_1.default.equal((0, index_js_1.bookingAvailabilityReaderFloor)(golden), index_js_1.BOOKING_AVAILABILITY_QUERY_READER);
});
(0, node_test_1.default)('resource alone compiles; first slot mints availability', async () => {
    const alone = [...rentalTypes, rentalResource];
    // Declaring the resource writes nothing to the catalog.
    strict_1.default.equal((0, index_js_1.canonicalize)(authored(alone)), (0, index_js_1.canonicalize)(authored(rentalTypes)), 'declaring a resource on its own changed the catalog');
    const compiledAlone = await compile(alone);
    strict_1.default.equal(compiledAlone.status, 'compiled', JSON.stringify(compiledAlone).slice(0, 1500));
    const d = authored(rentalChain);
    strict_1.default.ok(d.queries.some((q) => q.queryId === `${NS}:query.custom_equipment_availability`), 'the first slot mints the availability query');
    const both = await compile(rentalChain);
    strict_1.default.equal(both.status, 'compiled', JSON.stringify(both).slice(0, 1500));
});
(0, node_test_1.default)('permission diff is exactly the minted IDs', () => {
    const key = (b) => `${b.permissionId} ${b.action} ${b.resource}`;
    const before = new Set((0, apply_js_1.customPermissionBindings)(authored(rentalTypes)).map(key));
    const after = (0, apply_js_1.customPermissionBindings)(authored(rentalChain)).map(key);
    strict_1.default.deepEqual(after.filter((k) => !before.has(k)), [
        `${NS}:permission.custom_equipment_availability read ${ent('equipment')}`,
        // BOOKING-SLOT-UI §3.2.1: the owner's bookings read.
        `${NS}:permission.custom_rental_order_bookings read ${ent('rental_order')}`,
    ], 'the role minted a permission other than the availability read');
    // No existing permission changed its action or resource.
    const rows = (d) => new Map(d.permissions.map((p) => [p.permissionId, (0, index_js_1.canonicalize)(p)]));
    const was = rows(authored(rentalTypes)), now = rows(authored(rentalChain));
    for (const [permissionId, row] of was)
        strict_1.default.equal(now.get(permissionId), row);
});
(0, node_test_1.default)('shared owner type refused with its entity ID', () => {
    const shared = [
        named('Truck'),
        { ...named('Pickup'), companyOwnership: 'tenantShared' },
    ];
    const resource = resourceOf(shared, ent('truck'));
    // The drafter offers only company-owned owners.
    strict_1.default.throws(() => slotOf(shared, ent('pickup'), ent('truck'), 'truck', 'Truck', [resource]), /company-owned/u);
    // Built by hand from a company-owned twin, the member still refuses it.
    const twin = [
        named('Truck'),
        named('Pickup'),
    ];
    const slot = slotOf(twin, ent('pickup'), ent('truck'), 'truck', 'Truck', [
        resource,
    ]);
    const outcome = apply([...shared, resource, slot]);
    strict_1.default.equal(outcome.status, 'refused', 'a type shared by every company was given a booking role');
    const refused = outcome;
    strict_1.default.equal(refused.code, 'CUSTOMIZE_BOOKING_SLOT_CONFLICT');
    strict_1.default.equal(refused.message, `Pickup must belong to one company to book resources; types shared by every company cannot. (${ent('pickup')})`);
});
(0, node_test_1.default)('a later role on the same resource reuses its availability list', () => {
    const van = resourceOf(handymanTypes, ent('van'));
    const installer = resourceOf(handymanTypes, ent('installer'), 3600);
    const visit = ent('service_visit');
    const slots = [
        slotOf(handymanTypes, visit, ent('van'), 'van', 'Van', [van]),
        slotOf(handymanTypes, visit, ent('installer'), 'installer_1', 'Installer 1', [installer]),
        slotOf(handymanTypes, visit, ent('installer'), 'installer_2', 'Installer 2', [installer]),
    ];
    const d = authored([...handymanTypes, van, installer, ...slots]);
    const ops = d.operations.filter((op) => op.booking);
    // Three roles of Hold, Confirm, Cancel and (BOOKING-SLOT-2) Change hours.
    strict_1.default.equal(ops.length, 12);
    strict_1.default.deepEqual([...new Set(ops.map((op) => op.booking.slotId))].sort(), [
        `${NS}:slot.custom_service_visit_installer_1`,
        `${NS}:slot.custom_service_visit_installer_2`,
        `${NS}:slot.custom_service_visit_van`,
    ]);
    for (const op of ops)
        strict_1.default.equal(op.booking.holdSeconds, op.booking.resourceEntity === ent('installer') ? 3600 : 900);
    strict_1.default.equal(d.queries.filter((q) => q.queryId === `${NS}:query.custom_installer_availability`).length, 1);
});
(0, node_test_1.default)('field added between two roles: the later role still books the resource', async () => {
    // Review DEFECT 1: a field added to Equipment grows its detail query, never
    // the availability list the first role minted.
    const order = ent('rental_order'), equipment = ent('equipment');
    const serial = {
        kind: 'addField',
        entity: equipment,
        field: { label: 'Serial number', type: 'text' },
    };
    const before = [...rentalChain, serial];
    const spare = slotOf(before, order, equipment, 'spare', 'Spare unit', [
        rentalResource,
    ]);
    const chain = [...before, spare];
    const outcome = apply(chain);
    strict_1.default.equal(outcome.status, 'applied', 'a field added to the resource blocked a later role: ' +
        JSON.stringify(outcome));
    const d = outcome.authored;
    strict_1.default.equal(d.operations.filter((op) => op.booking?.slotId ===
        `${NS}:slot.custom_rental_order_spare`).length, 4);
    // The list is unchanged: the new field is not in it in this slice.
    const list = (x) => x.queries.find((q) => q.queryId === `${NS}:query.custom_equipment_availability`);
    strict_1.default.equal((0, index_js_1.canonicalize)(list(d)), (0, index_js_1.canonicalize)(list(authored(rentalChain))));
    const compiled = await compile(chain);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 1500));
});
const lifecycleOn = (entity) => ({
    kind: 'declareLifecycle',
    entity,
    initial: 'Available',
    states: [{ label: 'Available' }, { label: 'Out' }, { label: 'In repair' }],
    transitions: [
        { from: 'Available', label: 'Send out', to: 'Out' },
        { from: 'Out', label: 'Send to repair', to: 'In repair' },
    ],
});
const stateColumns = (d, queryId) => d.queries.find((q) => q.queryId === queryId).selections.filter((sel) => String(sel.selectionId).endsWith('_state'));
(0, node_test_1.default)('lifecycle declared on a booked resource still compiles', async () => {
    // Review DEFECT 1 (round 2): role first, then a lifecycle on the resource.
    const chain = [...rentalChain, lifecycleOn(ent('equipment'))];
    const outcome = apply(chain);
    strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome));
    const d = outcome.authored;
    strict_1.default.equal(stateColumns(d, `${NS}:query.custom_equipment_availability`).length, 0, 'the availability list grew a state column');
    strict_1.default.equal(stateColumns(d, `${NS}:query.custom_equipment_get`).length, 1);
    const compiled = await compile(chain);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 1500));
});
(0, node_test_1.default)('role declared after a lifecycle on the resource compiles, and the availability list is what the first role check expects', async () => {
    const order = ent('rental_order'), equipment = ent('equipment');
    const before = [...rentalTypes, lifecycleOn(equipment)];
    const resource = resourceOf(before, equipment);
    const first = slotOf(before, order, equipment, 'equipment', 'Equipment', [
        resource,
    ]);
    const second = slotOf([...before, resource, first], order, equipment, 'spare', 'Spare unit', [resource]);
    const chain = [...before, resource, first, second];
    const outcome = apply(chain);
    strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome));
    const d = outcome.authored;
    strict_1.default.equal(d.queries.filter((q) => q.queryId === `${NS}:query.custom_equipment_availability`).length, 1);
    const compiled = await compile(chain);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 1500));
});
(0, node_test_1.default)('lifecycle declared on the owner type after a role compiles', async () => {
    const chain = [...rentalChain, lifecycleOn(ent('rental_order'))];
    const outcome = apply(chain);
    strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome));
    const compiled = await compile(chain);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 1500));
});
function laterRoleAfterTamper(mutate) {
    const base2 = structuredClone(authored(rentalChain));
    mutate(base2);
    const spare = slotOf(rentalTypes, ent('rental_order'), ent('equipment'), 'spare', 'Spare unit', [rentalResource]);
    return (0, apply_js_1.applyOne)(base2, spare, [...rentalTypes, rentalResource, rentalSlot]);
}
(0, node_test_1.default)('permission resource changed: a later role is refused', () => {
    const outcome = laterRoleAfterTamper((d) => {
        const permission = d.permissions.find((p) => p.permissionId === `${NS}:permission.custom_equipment_availability`);
        permission.resource = d.permissions.find((p) => p.permissionId === `${NS}:permission.custom_rental_order_read`).resource;
    });
    strict_1.default.equal(outcome?.status, 'refused', 'a later role passed with the permission resource changed: ' +
        JSON.stringify(outcome));
    strict_1.default.equal(outcome.code, 'CUSTOMIZE_BOOKING_SLOT_CONFLICT');
});
(0, node_test_1.default)('company scope removed: a later role is refused', () => {
    const outcome = laterRoleAfterTamper((d) => {
        const query = d.queries.find((q) => q.queryId === `${NS}:query.custom_equipment_availability`);
        delete query.legalEntityScope;
        delete query.parameters;
    });
    strict_1.default.equal(outcome?.status, 'refused', 'a later role passed with the company scope removed: ' +
        JSON.stringify(outcome));
    strict_1.default.equal(outcome.code, 'CUSTOMIZE_BOOKING_SLOT_CONFLICT');
});
(0, node_test_1.default)('the minted permission has its own label', () => {
    const permission = authored(rentalChain).permissions.find((p) => p.permissionId === `${NS}:permission.custom_equipment_availability`);
    strict_1.default.equal(permission?.label, 'See Equipment availability');
});
const causes = Object.keys(index_js_2.BOOKING_SLOT_REFUSALS);
(0, node_test_1.default)('every refusal cause has a plain sentence with its ID', () => {
    const seen = new Map();
    const order = ent('rental_order'), equipment = ent('equipment');
    const r = rentalResource, s = rentalSlot;
    const check = (cause, outcome, subject, code = 'CUSTOMIZE_BOOKING_SLOT_CONFLICT') => {
        const refused = outcome;
        strict_1.default.equal(refused?.status, 'refused', `${cause}: ${JSON.stringify(outcome)}`);
        strict_1.default.equal(refused.code, code, cause);
        const plain = index_js_2.BOOKING_SLOT_REFUSALS[cause]
            .replaceAll('{X}', '[^()]+')
            .replaceAll('{Owner}', '[^()]+')
            .replaceAll('{Resource}', '[^()]+')
            .replaceAll('{role}', '[^()]+')
            .replaceAll('{count}', '\\d+')
            .replaceAll('{more}', '\\d+')
            .replaceAll('{sentence}', '[^()]+');
        strict_1.default.match(refused.message, new RegExp('^' +
            plain.replaceAll('.', '\\.') +
            ' \\(' +
            subject.replaceAll('.', '\\.') +
            '\\)$', 'u'), cause);
        seen.set(cause, refused.message);
    };
    const resourceCode = 'CUSTOMIZE_BOOKABLE_RESOURCE_CONFLICT';
    // In a chain.
    const stale = `${NS}:revision.stale`;
    check('resourceRevision', apply([...rentalTypes, { ...r, declarationRevision: stale }]), stale, resourceCode);
    check('resourceDeclared', apply([...rentalTypes, r, r]), equipment, resourceCode);
    check('resourceInUse', apply([...rentalChain, { ...r, choices: null }]), s.slotId, resourceCode);
    const pairChoices = {
        ...r.choices,
        resource: {
            ...r.choices.resource,
            queryId: `${NS}:query.custom_equipment_list`,
        },
    };
    check('resourcePair', apply([
        ...rentalTypes,
        {
            ...r,
            choices: pairChoices,
            declarationRevision: (0, booking_slot_js_1.resourceRevision)(pairChoices),
        },
    ]), `${NS}:query.custom_equipment_list`, resourceCode);
    check('resourceUndeclared', apply([...rentalTypes, s]), s.choices.resource.declarationRevision);
    // Review NOTE 13: made bookable earlier with a one-hour hold and no role,
    // a role drafted from the catalog alone assumes the default declaration.
    const hourly = resourceOf(rentalTypes, equipment, 3600);
    const assumed = slotOf(rentalTypes, order, equipment, 'equipment', 'Equipment');
    check('resourceMismatch', apply([...rentalTypes, hourly, assumed]), assumed.choices.resource.declarationRevision);
    check('slotDeclared', apply([...rentalChain, s]), s.slotId);
    check('slotRevision', apply([...rentalTypes, r, { ...s, slotRevision: stale }]), stale);
    const self = slotOf(rentalTypes, equipment, equipment, 'unit', 'Unit', [r]);
    check('selfBooking', apply([...rentalTypes, r, self]), equipment);
    const renamed = { ...s.choices, role: 'unit' };
    check('slotIds', apply([
        ...rentalTypes,
        r,
        { ...s, choices: renamed, slotRevision: (0, booking_slot_js_1.slotRevision)(s.slotId, renamed) },
    ]), s.slotId);
    // BOOKING-SLOT-2 (§4): a tracked role and its steward permission.
    const tracked = (role, prior = [r]) => slotOf(rentalTypes, order, equipment, role, 'Unit ' + role, prior, {
        fulfilment: 'tracked',
    });
    const t1 = tracked('out_1'), t2 = tracked('out_2');
    const noSteward = { ...t1.choices, steward: null };
    check('stewardMismatch', apply([
        ...rentalTypes,
        r,
        {
            ...t1,
            choices: noSteward,
            slotRevision: (0, booking_slot_js_1.slotRevision)(t1.slotId, noSteward),
        },
    ]), t1.slotId);
    const stewardId = `${NS}:permission.custom_rental_order_booking_steward`;
    const firstApplied = (d) => d.permissions.push({
        ...d.permissions.find((p) => p.permissionId === `${NS}:permission.custom_rental_order_update`),
        permissionId: stewardId,
        action: 'transition',
    });
    check('stewardTaken', (0, apply_js_1.applyOne)((() => {
        const d = structuredClone(authored([...rentalTypes, r]));
        firstApplied(d);
        return d;
    })(), t1, [r]), stewardId);
    check('stewardChanged', (0, apply_js_1.applyOne)((() => {
        const d = structuredClone(authored([...rentalTypes, r, t1]));
        d.permissions.find((p) => p.permissionId === stewardId).action = 'update';
        return d;
    })(), t2, [r, t1]), stewardId);
    // On a catalog changed outside the members (applyOne with the chain so far).
    const at = (mutate, chain = rentalTypes) => {
        const d = structuredClone(authored(chain));
        mutate(d);
        return d;
    };
    const retire = (d, permissionId) => {
        d.permissions.find((p) => p.permissionId === permissionId).lifecycle = 'retired';
    };
    const one = (d, patch, previous = []) => {
        const outcome = (0, apply_js_1.applyOne)(d, patch, previous);
        return outcome && { ...outcome };
    };
    check('resourceNotOffered', one(at((d) => retire(d, `${NS}:permission.custom_equipment_read`)), r), equipment, resourceCode);
    const getQuery = (d, queryId) => d.queries.find((q) => q.queryId === queryId);
    check('resourceTaken', one(at((d) => d.queries.push({
        ...getQuery(d, `${NS}:query.custom_equipment_get`),
        queryId: `${NS}:query.custom_equipment_availability`,
    })), r), `${NS}:query.custom_equipment_availability`, resourceCode);
    const classOp = (d) => d.operations.push({
        operationId: `${NS}:operation.custom_class_hold`,
        lifecycle: 'active',
        booking: { kind: 'class', resourceEntity: equipment },
    });
    check('resourceIsClass', one(at(classOp), r), equipment, resourceCode);
    check('ownerNotOffered', one(at((d) => retire(d, `${NS}:permission.custom_rental_order_update`)), s, [r]), `${NS}:permission.custom_rental_order_update`);
    check('ownerShared', one(at((d) => {
        d.entities.find((e) => e.entityId === order).companyOwnership = 'tenantShared';
    }), s, [r]), order);
    check('capability', one(at((d) => {
        d.capabilityRequirements.push({
            kind: 'capabilityRequirement',
            schemaVersion: 'v6',
            capabilityId: index_js_1.BOOKING_CAPABILITY,
            capabilityVersion: 1,
            supportStatus: 'supported',
            declaredEffects: ['read'],
            requiredProjections: ['operation'],
        });
    }), s, [r]), index_js_1.BOOKING_CAPABILITY);
    const second = slotOf(rentalTypes, order, equipment, 'spare', 'Spare unit', [
        r,
    ]);
    const changed = at((d) => {
        getQuery(d, `${NS}:query.custom_equipment_availability`).tier = 'q0';
    }, rentalChain);
    check('availabilityChanged', one(changed, second, [r, s]), `${NS}:query.custom_equipment_availability`);
    // BOOKING-SLOT-UI §3.1: the bookings read, the Tasks and addBookingSlotTasks.
    const bookingsQuery = `${NS}:query.custom_rental_order_bookings`;
    check('bookingsTaken', one(at((d) => d.queries.push({
        ...getQuery(d, `${NS}:query.custom_rental_order_get`),
        queryId: bookingsQuery,
    })), s, [r]), bookingsQuery);
    check('bookingsChanged', one(at((d) => {
        getQuery(d, bookingsQuery).tier = 'q0';
    }, rentalChain), second, [r, s]), bookingsQuery);
    const noTasks = { ...s.choices, taskIds: null };
    check('taskIds', apply([
        ...rentalTypes,
        r,
        { ...s, choices: noTasks, slotRevision: (0, booking_slot_js_1.slotRevision)(s.slotId, noTasks) },
    ]), s.slotId);
    const page = `${NS}:surface.custom_rental_order_detail`;
    check('pageFull', one(at((d) => {
        const surface = d.surfaces.find((x) => x.surfaceId === page);
        const actions = (0, editor_js_1.recordComposition)(d, surface, order).actions;
        while (actions.length < 22)
            actions.push({ actionId: `${NS}:action.filler_${actions.length}` });
    }), s, [r]), page);
    check('resourceNoList', one(at((d) => {
        d.queries = d.queries.filter((q) => q.queryId !== `${NS}:query.custom_equipment_list`);
    }), s, [r]), equipment);
    const v1Choices = { ...s.choices };
    delete v1Choices.taskIds;
    delete v1Choices.bookings;
    // BOOKING-SLOT-2: a v1 role had Hold, Confirm and Cancel only.
    v1Choices.operationIds = Object.fromEntries(Object.entries(v1Choices.operationIds).filter(([verb]) => verb !== 'changeInterval'));
    const v1 = booking_slot_js_1.BookingSlotPatch.parse({
        ...s,
        choices: v1Choices,
        slotRevision: (0, booking_slot_js_1.slotRevision)(s.slotId, v1Choices),
    });
    const tasks = (0, booking_slot_js_1.draftBookingSlotTasks)([v1], {
        kind: 'addBookingSlotTasks',
        bookingSlotTasks: { action: 'add', slotId: s.slotId },
    });
    check('slotUnknown', apply([...rentalTypes, r, tasks]), s.slotId);
    // UNIT-STOCK-2: a scheduled role has no hand-over to move stock with.
    const none = { stock: null };
    check('slotStock', apply([
        ...rentalTypes,
        r,
        s,
        {
            kind: 'addBookingSlotTasks',
            slotId: s.slotId,
            revision: (0, booking_slot_stock_js_1.slotStockRevision)(s.slotId, none),
            choices: none,
        },
    ]), s.slotId);
    // BOOKING-EDGES-1: a role that takes no dates has none to take off.
    const undated = { period: null };
    check('slotPeriod', apply([
        ...rentalTypes,
        r,
        s,
        {
            kind: 'addBookingSlotTasks',
            slotId: s.slotId,
            revision: (0, booking_slot_period_js_1.slotPeriodRevision)(s.slotId, undated),
            choices: undated,
        },
    ]), s.slotId);
    // UNIT-EXCHANGE-1: nor is there anything to exchange on it.
    const allowed = { exchange: (0, booking_slot_exchange_js_1.slotExchangeIds)(s.slotId) };
    const DATES = { dates: null };
    const CORRECTIONS = { corrections: (0, booking_slot_corrections_js_1.slotCorrectionsIds)(s.slotId) };
    check('slotExchange', apply([
        ...rentalTypes,
        r,
        s,
        {
            kind: 'addBookingSlotTasks',
            slotId: s.slotId,
            revision: (0, booking_slot_exchange_js_1.slotExchangeRevision)(s.slotId, allowed),
            choices: allowed,
        },
    ]), s.slotId);
    // HIRE-CORRECT-1: there is no button to change its dates to take away, and
    // only a role that tracks has a hand-over to put right.
    for (const [cause, choices, revision] of [
        ['slotDates', DATES, (0, booking_slot_dates_js_1.slotDatesRevision)(s.slotId, DATES)],
        [
            'slotCorrections',
            CORRECTIONS,
            (0, booking_slot_corrections_js_1.slotCorrectionsRevision)(s.slotId, CORRECTIONS),
        ],
    ])
        check(cause, apply([
            ...rentalTypes,
            r,
            s,
            {
                kind: 'addBookingSlotTasks',
                slotId: s.slotId,
                revision,
                choices,
            },
        ]), s.slotId);
    // PAUSE-RENT-1: nor any time out to take something off.
    const recorded = { downTime: (0, booking_slot_pause_js_1.slotPauseIds)(s.slotId) };
    check('slotPause', apply([
        ...rentalTypes,
        r,
        s,
        {
            kind: 'addBookingSlotTasks',
            slotId: s.slotId,
            revision: (0, booking_slot_pause_js_1.slotPauseRevision)(s.slotId, recorded),
            choices: recorded,
        },
    ]), s.slotId);
    // LOST-UNIT-1B: nor one that is out and can be lost.
    const losses = { losses: (0, booking_slot_losses_js_1.slotLossesIds)(s.slotId) };
    check('slotLosses', apply([
        ...rentalTypes,
        r,
        s,
        {
            kind: 'addBookingSlotTasks',
            slotId: s.slotId,
            revision: (0, booking_slot_losses_js_1.slotLossesRevision)(s.slotId, losses),
            choices: losses,
        },
    ]), s.slotId);
    // GOING-OUT-1: nor goes out after its booked end what goes out nowhere here.
    check('slotLate', apply([...rentalTypes, r, s, (0, booking_slot_late_js_1.slotLateMember)(s.slotId, true)]), s.slotId);
    // KIND-COUNT-1: nor anything asked for by kind.
    check('slotKind', apply([...rentalTypes, r, s, (0, booking_slot_kind_js_1.slotKindMember)(s.slotId, null)]), s.slotId);
    const stopped = { chargeStop: (0, booking_slot_stop_js_1.slotStopIds)(s.slotId) };
    check('slotStop', apply([
        ...rentalTypes,
        r,
        s,
        {
            kind: 'addBookingSlotTasks',
            slotId: s.slotId,
            revision: (0, booking_slot_stop_js_1.slotStopRevision)(s.slotId, stopped),
            choices: stopped,
        },
    ]), s.slotId);
    const moments = { moments: (0, booking_slot_moments_js_1.slotMomentsIds)(s.slotId) };
    check('slotMoments', apply([
        ...rentalTypes,
        r,
        s,
        {
            kind: 'addBookingSlotTasks',
            slotId: s.slotId,
            revision: (0, booking_slot_moments_js_1.slotMomentsRevision)(s.slotId, moments),
            choices: moments,
        },
    ]), s.slotId);
    check('slotTasksRevision', apply([...rentalTypes, r, v1, { ...tasks, revision: stale }]), stale);
    check('tasksPresent', apply([...rentalChain, tasks]), tasks.choices.taskIds.hold);
    check('ownerNoPage', one(at((d) => {
        d.surfaces.find((x) => x.surfaceId === page).lifecycle =
            'retired';
    }), tasks, [r, v1]), page);
    strict_1.default.equal((0, booking_slot_js_1.slotTasksRevision)(s.slotId, tasks.choices), tasks.revision, 'the drafter records the member revision');
    strict_1.default.deepEqual([...seen.keys()].sort(), [...causes].sort());
});
(0, node_test_1.default)('preview names the role, its tasks, who may hold, and who receives the new permission', async () => {
    const both = await compile(rentalChain);
    strict_1.default.equal(both.status, 'compiled', JSON.stringify(both).slice(0, 1500));
    const lines = both.steps.at(-1).rendered.lines;
    for (const line of [
        // BOOKING-SLOT-2: a drafted role also adds Change hours.
        'Rental order can book one Equipment in the role “Equipment”: adds Hold, Confirm, Cancel, Change hours.',
        'Anyone allowed to change a Rental order and see Equipment may use Hold, Confirm, Cancel and Change hours on its Equipment.',
        'Restricting Edit on Rental order does not stop Hold, Confirm, Cancel or Change hours; restrict each of them separately.',
        'New permission: See Equipment availability. Roles with every permission receive it; no other role does.',
    ])
        strict_1.default.ok(lines.includes(line), `${line}\n${lines.join('\n')}`);
    // A resource declared on its own changes nothing in the published app.
    const alone = await compile([...rentalTypes, rentalResource]);
    strict_1.default.equal(alone.status, 'compiled');
    strict_1.default.equal(alone.steps.at(-1).rendered.lines[0], 'No change a person would see.');
});
