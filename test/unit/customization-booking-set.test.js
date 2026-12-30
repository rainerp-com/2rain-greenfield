"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * X17-S4 slice 4b.1 (docs/design-notes/X17-S4.md §2, §5): the booking-set
 * member. Controls H1-H3, H5, H11, H13, H14, H16, H18 and the role-after-set
 * and role-after-rate-plan offers are in
 * test/evidence/X17-S4B1.expected-red.json.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const booking_class_js_1 = require("../../packages/customization/src/booking-class.js");
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const dispatch_definition_js_1 = require("../helpers/dispatch-definition.js");
const booking_set_fixture_js_1 = require("../helpers/booking-set-fixture.js");
const role_binding_fixture_js_1 = require("../helpers/role-binding-fixture.js");
const resource_rows_fixture_js_1 = require("../helpers/resource-rows-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
// Lazy, so an expected-red mutation fails only the tests that reach it.
let cached;
const fx = () => (cached ??= (0, booking_set_fixture_js_1.setFixture)());
const base = (0, resource_rows_fixture_js_1.readBase)();
const NS = 'northstar.app';
const ops = (a) => a.operations;
const op = (a, id) => ops(a).find((o) => o.operationId === id);
const target = (v) => v.targetId;
const ids = (0, index_js_2.bookingSetIds)(resource_rows_fixture_js_1.DELIVERY, 'crew');
const roots = (a) => ops(a).filter((o) => o.booking?.bindingVersion === 'booking.exactSet/v1');
/** The set applied by the member alone, with no compiler gate: a control's
 * mutation then fails the named assertion, not the fixture's setup. */
function bare(...patches) {
    const authored = structuredClone(fx().viewed);
    // The final gate's problem, if a control's mutation causes one, is the
    // tests' business: the roots are written before it runs.
    for (const patch of patches)
        (0, index_js_2.applyBookingSet)(authored, patch);
    return authored;
}
function refusal(patches) {
    const result = (0, index_js_2.applyCustomizationPatches)(base, patches);
    strict_1.default.equal(result.status, 'refused', JSON.stringify(result).slice(0, 300));
    return result.message;
}
const message = (fn) => {
    try {
        fn();
    }
    catch (error) {
        return error.message;
    }
    return 'no refusal';
};
(0, node_test_1.default)('set publishes from members only and compiles', () => {
    strict_1.default.deepEqual(roots(fx().published).map((o) => [o.operationId, o.label, o.confirmation]), [
        [ids.operationIds.hold, 'Hold Delivery crew', 'humanRequired'],
        [ids.operationIds.confirm, 'Confirm Delivery crew', 'humanRequired'],
        [ids.operationIds.cancel, 'Cancel Delivery crew', 'humanRequired'],
    ]);
    const authored = structuredClone(fx().published);
    authored.package = base.package;
    const previous = (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled');
    const release = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)(previous, authored, (0, apply_js_1.customPermissionBindings)(authored));
    strict_1.default.equal(release.applications.length, (0, composed_application_runtime_js_1.parseCompiledApplication)(previous).applications.length + 1, 'the rebuild appends one successor to the lineage');
});
(0, node_test_1.default)("compiled floors equal the fixture's", () => {
    strict_1.default.equal((0, index_js_1.bookingReaderFloor)({ operations: roots(fx().published) }), index_js_1.BOOKING_EXACT_SET_OPERATION_READER);
    strict_1.default.equal((0, index_js_1.bookingReaderFloor)((0, dispatch_definition_js_1.exactSetDefinition)().authored), index_js_1.BOOKING_EXACT_SET_OPERATION_READER);
});
(0, node_test_1.default)('set refuses a role of another owner', () => {
    const installer = (0, resource_rows_fixture_js_1.slotOf)(resource_rows_fixture_js_1.VISIT, 'installer');
    strict_1.default.equal(message(() => (0, booking_set_fixture_js_1.declare)(fx().viewed, [booking_set_fixture_js_1.TRUCK_SLOT, installer])), `Every role in a set belongs to Delivery work order; “Installer” belongs to Site visit. (${installer})`);
});
(0, node_test_1.default)("set members equal the slots' verb operations in order", () => {
    const set = bare(fx().crew);
    for (const verb of ['hold', 'confirm', 'cancel']) {
        const b = op(set, ids.operationIds[verb]).booking;
        strict_1.default.deepEqual(b.slots, [booking_set_fixture_js_1.TRUCK_SLOT, booking_set_fixture_js_1.TECH_SLOT]);
        strict_1.default.deepEqual(b.memberOperations, [
            `${NS}:operation.custom_delivery_work_order_truck_${verb}`,
            `${NS}:operation.custom_delivery_work_order_technician_${verb}`,
        ]);
        strict_1.default.deepEqual(b.availabilityQueries, [
            `${NS}:query.custom_truck_availability`,
            `${NS}:query.custom_technician_availability`,
        ]);
        strict_1.default.equal(b.operation, verb);
        strict_1.default.equal(b.setId, booking_set_fixture_js_1.CREW);
    }
});
(0, node_test_1.default)('permission diff is exactly three new update copies, one per verb', () => {
    const set = bare(fx().crew);
    const before = new Set(fx().viewed.permissions.map((p) => p.permissionId));
    const added = set.permissions.filter((p) => !before.has(p.permissionId));
    strict_1.default.deepEqual(added.map((p) => [p.permissionId, p.action, p.label]), [
        [ids.permissions.hold, 'update', 'Hold Delivery crew'],
        [ids.permissions.confirm, 'update', 'Confirm Delivery crew'],
        [ids.permissions.cancel, 'update', 'Cancel Delivery crew'],
    ]);
    const write = set.permissions.find((p) => p.permissionId ===
        target(op(set, `${NS}:operation.custom_delivery_work_order_truck_hold`)
            .permission));
    for (const p of added)
        strict_1.default.equal((0, index_js_1.canonicalize)(p.resource), (0, index_js_1.canonicalize)(write.resource));
    for (const verb of ['hold', 'confirm', 'cancel'])
        strict_1.default.equal(target(op(set, ids.operationIds[verb]).permission), ids.permissions[verb]);
});
/** The hand-built exact set, renamed to the member's IDs (§5 H4). */
function oracle(business) {
    const def = (0, dispatch_definition_js_1.exactSetDefinition)(business);
    const job = def.job;
    const owner = `${NS}:entity.${job}`;
    const memberIds = (0, index_js_2.bookingSetIds)(owner, 'crew');
    const rename = (text) => text
        .replaceAll(`"${NS}:query.${job}_usage"`, `"${memberIds.usage.queryId}"`)
        .replaceAll(`"${NS}:permission.${job}_booking_detail"`, `"${memberIds.usage.permissionId}"`);
    const renamed = JSON.parse(rename(JSON.stringify(def.authored)));
    const isSet = (o) => o.booking?.bindingVersion === 'booking.exactSet/v1';
    const setPermissions = ['hold', 'confirm', 'cancel'].map((v) => `${NS}:permission.${job}_set_${v}`);
    const baseRows = structuredClone(renamed);
    baseRows.operations = ops(renamed).filter((o) => !isSet(o));
    baseRows.permissions = renamed.permissions.filter((p) => !setPermissions.includes(String(p.permissionId)));
    const patch = (0, booking_set_fixture_js_1.declare)(baseRows, def.sources.map((s) => s.slotId), { ownerEntityId: owner, setKey: 'crew', setLabel: 'resources' });
    const after = structuredClone(baseRows);
    strict_1.default.equal((0, index_js_2.applyBookingSet)(after, patch), null);
    const map = (text) => text
        .replaceAll(`"${NS}:set.${job}"`, `"${memberIds.setId}"`)
        .replaceAll(`"${NS}:revision.${job}_set"`, `"${patch.setRevision}"`)
        .replaceAll(`${NS}:operation.${job}_set_`, `${NS}:operation.${job}_crew_set_`)
        .replaceAll(`${NS}:permission.${job}_set_`, `${NS}:permission.${job}_crew_set_`);
    const expected = JSON.parse(map(JSON.stringify(ops(renamed).filter(isSet))));
    const labels = {
        hold: 'Hold resources',
        confirm: 'Confirm resources',
        cancel: 'Cancel resources',
    };
    const expectedPermissions = JSON.parse(map(JSON.stringify(renamed.permissions.filter((p) => setPermissions.includes(String(p.permissionId)))))).map((p) => ({
        ...p,
        label: labels[String(p.permissionId).split('_set_').at(-1)],
    }));
    return {
        roots: roots(after),
        expected,
        permissions: after.permissions.filter((p) => String(p.permissionId).includes('_crew_set_')),
        expectedPermissions,
    };
}
for (const business of dispatch_definition_js_1.businesses)
    (0, node_test_1.default)(`set equals exactSetDefinition's roots for ${business.job}`, () => {
        const o = oracle(business);
        strict_1.default.equal(o.roots.length, 3);
        strict_1.default.equal((0, index_js_1.canonicalize)(o.roots), (0, index_js_1.canonicalize)(o.expected));
        strict_1.default.equal((0, index_js_1.canonicalize)(o.permissions), (0, index_js_1.canonicalize)(o.expectedPermissions));
    });
(0, node_test_1.default)('set roots carry no resourceBlocks or resourceEligibility', () => {
    // The Repair members carry a unit block (dispatch-definition), the roots none.
    const o = oracle(dispatch_definition_js_1.businesses[0]);
    for (const root of o.roots) {
        const b = root.booking;
        strict_1.default.equal(b.resourceBlocks, undefined);
        strict_1.default.equal(b.resourceEligibility, undefined);
    }
});
(0, node_test_1.default)('set roots carry no resource plan or Overbook mark (RESOURCE-ALLOCATION-1)', () => {
    // The first member's Hold (the roots copy its terms) carrying a plan and
    // an Overbook mark: the roots carry neither (a plan rides unit Holds only).
    const authored = structuredClone(fx().viewed);
    const hold = ops(authored).find((o) => o.booking?.slotId === booking_set_fixture_js_1.TRUCK_SLOT &&
        o.booking.operation === 'hold');
    const capacity = 'northstar.app:field.custom_truck_name';
    Object.assign(hold.booking, {
        resourcePlan: { capacityFieldId: capacity },
        overbook: true,
    });
    const patch = (0, booking_set_fixture_js_1.declare)(authored, [booking_set_fixture_js_1.TRUCK_SLOT, booking_set_fixture_js_1.TECH_SLOT]);
    (0, index_js_2.applyBookingSet)(authored, patch);
    const written = roots(authored);
    strict_1.default.ok(written.length > 0);
    for (const root of written) {
        const b = root.booking;
        strict_1.default.equal(b.resourcePlan, undefined);
        strict_1.default.equal(b.overbook, undefined);
    }
});
(0, node_test_1.default)('set roots are never block or eligibility anchors', () => {
    const def = (0, dispatch_definition_js_1.exactSetDefinition)(dispatch_definition_js_1.businesses[0]);
    const offers = (0, booking_rules_js_1.bookingRuleTargets)(def.authored);
    const rootIds = new Set(roots(def.authored).map((o) => String(o.operationId)));
    strict_1.default.ok(rootIds.size > 0);
    const anchors = [...offers.blocks, ...offers.eligibility].flatMap((t) => t.anchors.map((a) => a.operationId));
    strict_1.default.ok(anchors.length > 0);
    strict_1.default.deepEqual(anchors.filter((a) => rootIds.has(a)), []);
});
(0, node_test_1.default)('set refuses a tracked role', () => {
    // DS02: the rental order's roles are exactly tracked Equipment and a
    // scheduled Delivery truck, so no other refusal can come first.
    const equipment = (0, resource_rows_fixture_js_1.slotOf)(resource_rows_fixture_js_1.RENTAL, 'equipment');
    strict_1.default.equal(message(() => (0, booking_set_fixture_js_1.declare)(fx().viewed, [equipment, (0, resource_rows_fixture_js_1.slotOf)(resource_rows_fixture_js_1.RENTAL, 'delivery_truck')], {
        ownerEntityId: resource_rows_fixture_js_1.RENTAL,
        setLabel: 'Rental crew',
    })), `A booking set can include only scheduled roles for now; Equipment is handed over and returned, so book it on its own. (${equipment})`);
});
(0, node_test_1.default)('set without a covering rows view refused (noView)', () => {
    const unviewed = (0, booking_set_fixture_js_1.applied)(fx().chain);
    const patch = (0, booking_set_fixture_js_1.declare)(unviewed, [booking_set_fixture_js_1.TRUCK_SLOT, booking_set_fixture_js_1.TECH_SLOT]);
    strict_1.default.equal(refusal([...fx().chain, patch]), `Add a calendar that shows every role of “Delivery crew” first; the set chooses its resources there. (${booking_set_fixture_js_1.CREW})`);
});
const grown = () => (0, booking_set_fixture_js_1.addRoles)(fx().published, [booking_set_fixture_js_1.HELPER_SLOT]);
(0, node_test_1.default)('a revision appends a role and keeps the set ID', () => {
    // The ID follows from owner and key, never the revision (checked before the
    // drafter, which looks the set up by that ID).
    strict_1.default.equal(op(bare(fx().crew), ids.operationIds.hold).booking.setId, booking_set_fixture_js_1.CREW);
    const after = (0, booking_set_fixture_js_1.applied)([...fx().chain, fx().calendar, fx().crew, grown()]);
    const b = op(after, ids.operationIds.cancel).booking;
    strict_1.default.deepEqual(b.slots, [booking_set_fixture_js_1.TRUCK_SLOT, booking_set_fixture_js_1.TECH_SLOT, booking_set_fixture_js_1.HELPER_SLOT]);
    strict_1.default.equal(b.setId, booking_set_fixture_js_1.CREW);
    strict_1.default.equal(grown().predecessor, fx().crew.setRevision);
    strict_1.default.notEqual(b.setRevision, fx().crew.setRevision);
});
(0, node_test_1.default)('revision dropping a role refused', () => {
    const choices = structuredClone(grown().choices);
    choices.slots = [choices.slots[0], choices.slots[2]];
    const patch = resign(choices);
    strict_1.default.equal(refusal([...fx().chain, fx().calendar, fx().crew, patch]), `“Technician” is already part of “Delivery crew”; a set can gain roles but not lose them. (${booking_set_fixture_js_1.TECH_SLOT})`);
});
(0, node_test_1.default)('revision dropping the trailing role refused', () => {
    // Only the drop check catches this: the roles that remain are still an exact
    // prefix of the prior ones.
    const chain = [...fx().chain, fx().calendar, fx().crew, grown()];
    const choices = structuredClone(grown().choices);
    choices.slots = [choices.slots[0], choices.slots[1]];
    const patch = {
        ...grown(),
        predecessor: grown().setRevision,
        choices,
        setRevision: (0, index_js_2.bookingSetRevision)(booking_set_fixture_js_1.CREW, grown().setRevision, choices),
    };
    strict_1.default.equal(refusal([...chain, patch]), `“Helper” is already part of “Delivery crew”; a set can gain roles but not lose them. (${booking_set_fixture_js_1.HELPER_SLOT})`);
});
(0, node_test_1.default)('revision inserting a role before an existing one refused', () => {
    const choices = structuredClone(grown().choices);
    choices.slots = [choices.slots[0], choices.slots[2], choices.slots[1]];
    const patch = resign(choices);
    strict_1.default.equal(refusal([...fx().chain, fx().calendar, fx().crew, patch]), `A set keeps its roles in order; add “Helper” after the existing roles. (${booking_set_fixture_js_1.HELPER_SLOT})`);
});
/** A revision with other choices, its revision ID re-derived honestly, so
 * only the order rule can refuse. */
function resign(choices) {
    return {
        ...grown(),
        choices,
        setRevision: (0, index_js_2.bookingSetRevision)(booking_set_fixture_js_1.CREW, grown().predecessor, choices),
    };
}
(0, node_test_1.default)('lineage: a second declaration, a stale predecessor and a retired set are refused', () => {
    strict_1.default.match(refusal([
        ...fx().chain,
        fx().calendar,
        fx().crew,
        (0, booking_set_fixture_js_1.declare)(fx().viewed, [booking_set_fixture_js_1.TRUCK_SLOT, booking_set_fixture_js_1.TECH_SLOT]),
    ]), /^Delivery work order already has a set “Delivery crew”; choose a new name\./u);
    const twice = (0, booking_set_fixture_js_1.addRoles)(fx().published, [booking_set_fixture_js_1.HELPER_SLOT]);
    strict_1.default.match(refusal([...fx().chain, fx().calendar, fx().crew, grown(), twice]), /^This set was drafted against an older version; draft it again\./u);
    const retire = (0, booking_set_fixture_js_1.retireSet)(fx().published);
    const retired = (0, booking_set_fixture_js_1.applied)([...fx().chain, fx().calendar, fx().crew, retire]);
    strict_1.default.equal(op(retired, ids.operationIds.hold).lifecycle, 'retired');
    strict_1.default.equal(op(retired, ids.operationIds.confirm).lifecycle, 'retired');
    strict_1.default.notEqual(op(retired, ids.operationIds.cancel).lifecycle, 'retired');
    strict_1.default.match(refusal([...fx().chain, fx().calendar, fx().crew, retire, grown()]), /^The set “Delivery crew” is retired; declare a new set to book these roles together\./u);
    strict_1.default.match(message(() => (0, booking_set_fixture_js_1.addRoles)(retired, [booking_set_fixture_js_1.HELPER_SLOT])), /^The set “Delivery crew” is retired;/u);
});
(0, node_test_1.default)('a set books 2 to 20 roles; the drafter refuses above 20 and never truncates', () => {
    strict_1.default.match(message(() => (0, booking_set_fixture_js_1.declare)(fx().viewed, [booking_set_fixture_js_1.TRUCK_SLOT])), /^A set books 2 to 20 roles\./u);
    strict_1.default.match(message(() => (0, booking_set_fixture_js_1.declare)(fx().viewed, Array.from({ length: 21 }, (_, i) => `${NS}:slot.s${String(i)}`))), /^A set books 2 to 20 roles\./u);
    strict_1.default.match(message(() => (0, booking_set_fixture_js_1.addRoles)(fx().published, [booking_set_fixture_js_1.TECH_SLOT])), /^Each role appears in a set once; “Technician” is listed twice\./u);
});
(0, node_test_1.default)('a calendar a member-built set uses cannot be retired', () => {
    const retire = (0, index_js_2.draftResourceRowsRevision)(fx().published, {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Dispatch day',
        surface: fx().calendar.surfaceId,
        lifecycle: 'retired',
    });
    strict_1.default.equal(refusal([...fx().chain, fx().calendar, fx().crew, retire]), `The set “Delivery crew” uses this calendar to choose resources; add another calendar that shows its roles first. (${booking_set_fixture_js_1.CREW})`);
    // The retired set still holds its calendar (its Cancel stays active).
    strict_1.default.match(refusal([
        ...fx().chain,
        fx().calendar,
        fx().crew,
        (0, booking_set_fixture_js_1.retireSet)(fx().published),
        retire,
    ]), /uses this calendar to choose resources/u);
});
(0, node_test_1.default)('targets list sets; preview speaks plain words', () => {
    const owner = (0, index_js_2.bookingSetTargets)(fx().published).find((t) => t.entityId === resource_rows_fixture_js_1.DELIVERY);
    strict_1.default.deepEqual(owner.sets, [
        {
            setId: booking_set_fixture_js_1.CREW,
            label: 'Delivery crew',
            slotIds: [booking_set_fixture_js_1.TRUCK_SLOT, booking_set_fixture_js_1.TECH_SLOT],
            lifecycle: 'active',
        },
    ]);
    strict_1.default.ok((0, index_js_2.customizationTargets)(fx().published).bookingSets?.length);
    const diff = (from, to) => (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(from),
        to: (0, index_js_1.normalizeApplicationPackage)(to),
        storage: [],
    }).text;
    const text = diff(fx().viewed, fx().published);
    for (const line of [
        'Delivery work order books “Delivery crew” together: Truck, Technician. Hold, Confirm and Cancel apply to all of them or none.',
        'New permissions: Hold Delivery crew, Confirm Delivery crew, Cancel Delivery crew. Roles with every permission receive them; no other role does.',
        "To hold, confirm or cancel “Delivery crew”, a person needs that action's permission, Edit Delivery work order, See Delivery work order, See Delivery work order bookings, See Truck, See Truck availability, See Technician and See Technician availability.",
        "A person confirms every Hold, Confirm and Cancel of this set, including the assistant's. Holding one role on its own still needs no confirmation.",
    ])
        strict_1.default.ok(text.includes(line), text);
    strict_1.default.ok(diff(fx().published, (0, booking_set_fixture_js_1.applied)([...fx().chain, fx().calendar, fx().crew, grown()])).includes('Adds Helper to “Delivery crew”. Bookings held before keep their roles; confirm or cancel them as they were held.'));
    strict_1.default.ok(diff(fx().published, (0, booking_set_fixture_js_1.applied)([
        ...fx().chain,
        fx().calendar,
        fx().crew,
        (0, booking_set_fixture_js_1.retireSet)(fx().published),
    ])).includes('Stops new holds and confirmations of “Delivery crew”. Held and confirmed sets can still be cancelled.'));
    strict_1.default.equal((0, index_js_2.bookingSetMessage)({ cause: 'count', subject: booking_set_fixture_js_1.CREW }), `A set books 2 to 20 roles. (${booking_set_fixture_js_1.CREW})`);
});
const SECOND_HELPER = {
    kind: 'declareBookingSlot',
    bookingSlot: {
        action: 'declare',
        ownerEntityId: resource_rows_fixture_js_1.DELIVERY,
        resourceEntityId: resource_rows_fixture_js_1.TECHNICIAN,
        role: 'second_helper',
        roleLabel: 'Second helper',
    },
};
const ownerOffer = (a) => (0, index_js_2.customizationTargets)(a).bookingOwners.find((o) => o.entityId === resource_rows_fixture_js_1.DELIVERY);
(0, node_test_1.default)('role after a set sees one owner edit permission', () => {
    const before = ownerOffer(fx().viewed).writes;
    strict_1.default.equal(before.length, 1);
    // The set's three update copies guard its roots; they are not the owner's.
    strict_1.default.deepEqual(ownerOffer(bare(fx().crew)).writes, before);
    const targets = (0, index_js_2.customizationTargets)(bare(fx().crew));
    const slot = (0, index_js_2.draftBookingSlot)(targets.bookableResources, targets.bookingOwners, SECOND_HELPER);
    strict_1.default.deepEqual(slot.choices.owner
        .writePermission, before[0]);
});
(0, node_test_1.default)('role after a rate-plan binding sees one owner edit permission', () => {
    const offered = (a) => (0, booking_class_js_1.bookingClassTargets)(a).find((t) => t.entityId === role_binding_fixture_js_1.AGREEMENT)
        .writes;
    const unbound = (0, role_binding_fixture_js_1.patchedFixture)().authored;
    const member = index_js_2.CustomizationPatchSchema.parse({
        kind: 'bindRatePlan',
        schemaVersion: 'v6',
        plan: { id: role_binding_fixture_js_1.HEADER_PLAN, version: '1' },
        billedType: role_binding_fixture_js_1.AGREEMENT,
        roles: {
            customer: role_binding_fixture_js_1.headerInterval.customerFieldId,
            currency: role_binding_fixture_js_1.headerInterval.currencyFieldId,
            start: role_binding_fixture_js_1.headerInterval.startFieldId,
            end: role_binding_fixture_js_1.headerInterval.endFieldId,
            zone: role_binding_fixture_js_1.ZONE,
        },
        source: { kind: 'agreedInterval' },
    });
    const result = (0, index_js_2.applyCustomizationPatches)(structuredClone(unbound), [member]);
    strict_1.default.equal(result.status, 'applied');
    const bound = result.authored;
    strict_1.default.ok(bound.permissions.some((p) => String(p.permissionId).endsWith('_billing_publish')), 'the binding left its publish copy');
    strict_1.default.deepEqual(offered(bound), offered(unbound));
    strict_1.default.equal(offered(bound).length, 1);
});
