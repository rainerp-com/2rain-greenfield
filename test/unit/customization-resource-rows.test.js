"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * X17-S4 slice 4a (docs/design-notes/X17-S4.md §1, §5): the resource-row
 * calendar member. Controls H7, H8, H9, H11, H12, H15 and H19 are in
 * test/evidence/X17-S4A.expected-red.json.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const resource_rows_fixture_js_1 = require("../helpers/resource-rows-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const fixture = (0, resource_rows_fixture_js_1.rowsFixture)();
const { base, chain, roles, calendar } = fixture;
const TRUCK_SLOT = (0, resource_rows_fixture_js_1.slotOf)(resource_rows_fixture_js_1.DELIVERY, 'truck');
const TECH_SLOT = (0, resource_rows_fixture_js_1.slotOf)(resource_rows_fixture_js_1.DELIVERY, 'technician');
const DETAIL = `${resource_rows_fixture_js_1.NS}:query.custom_delivery_work_order_booking_detail`;
const BOOKINGS = `${resource_rows_fixture_js_1.NS}:permission.custom_delivery_work_order_bookings`;
const TRUCK_DIARY = `${resource_rows_fixture_js_1.NS}:query.custom_delivery_work_order_custom_truck_diary`;
function applied(patches, from = base) {
    const result = (0, index_js_2.applyCustomizationPatches)(from, patches);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status === 'applied' ? null : result));
    return result.authored;
}
function refusal(patches, origins) {
    const result = (0, index_js_2.applyCustomizationPatches)(base, patches, origins);
    strict_1.default.equal(result.status, 'refused', JSON.stringify(result).slice(0, 300));
    return result.message;
}
const queries = (a) => a.queries;
const query = (a, id) => queries(a).find((q) => q.queryId === id);
const target = (v) => v.targetId;
const flat = (c) => c.flatMap((p) => (p.kind === 'changeSet' ? p.patches : [p]));
const published = applied([...chain, calendar]);
const rows = (a, surfaceId = calendar.surfaceId) => a.surfaces.find((s) => s.surfaceId === surfaceId);
(0, node_test_1.default)('rows calendar publishes from members only and compiles', () => {
    const surface = rows(published);
    strict_1.default.equal(surface.archetype, 'calendar');
    strict_1.default.match(String(surface.surfaceId), /:surface\.custom_timeline_/u);
    const body = surface.calendarResourceRows.body;
    strict_1.default.deepEqual(body.sources.map((s) => [s.kind, s.resourceEntityId]), [
        ['bookingSlot', resource_rows_fixture_js_1.TRUCK],
        ['bookingSlot', resource_rows_fixture_js_1.TECHNICIAN],
    ], 'default rows: every declared unit role of the owner, in slot order');
    published.package = base.package;
    const previous = (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled');
    const release = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)(previous, published, (0, apply_js_1.customPermissionBindings)(published));
    strict_1.default.equal(release.applications.length, (0, composed_application_runtime_js_1.parseCompiledApplication)(previous).applications.length + 1, 'the rebuild appends one successor to the lineage');
    // No permission minted: the permission set is the roles chain's.
    strict_1.default.deepEqual(published.permissions.map((p) => p.permissionId), roles.permissions.map((p) => p.permissionId));
});
(0, node_test_1.default)('rows refuse a slot of another owner', () => {
    const installer = (0, resource_rows_fixture_js_1.slotOf)(resource_rows_fixture_js_1.VISIT, 'installer');
    strict_1.default.throws(() => (0, index_js_2.draftResourceRowsRevision)(roles, {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Dispatch day',
        entity: resource_rows_fixture_js_1.DELIVERY,
        slotIds: [TRUCK_SLOT, installer],
    }), {
        message: `Every row comes from a role of Delivery work order; “Installer” belongs to Site visit. (${installer})`,
    });
});
(0, node_test_1.default)('window permission is the resource availability permission', () => {
    const window = query(published, TRUCK_DIARY);
    strict_1.default.equal(target(window.permission), `${resource_rows_fixture_js_1.NS}:permission.custom_truck_availability`);
    strict_1.default.equal(window.tier, 'q2');
    strict_1.default.equal(target(window.sourceEntity), resource_rows_fixture_js_1.TRUCK);
});
(0, node_test_1.default)('detail get permission is <own>_bookings, distinct from owner read, with one title selection', () => {
    const detail = query(published, DETAIL);
    const owner = query(published, calendar.body.getQueryId);
    strict_1.default.equal(target(detail.permission), BOOKINGS);
    strict_1.default.notEqual(target(detail.permission), target(owner.permission));
    strict_1.default.deepEqual(detail.selections.map((s) => target(s.field)), [calendar.body.title.fieldId]);
    strict_1.default.equal(detail.readModel, undefined);
});
(0, node_test_1.default)('second role after the calendar sees one owner read', () => {
    const owner = (0, index_js_2.bookingOwnerTargets)(published).find((o) => o.entityId === resource_rows_fixture_js_1.DELIVERY);
    strict_1.default.deepEqual(owner.reads.map((r) => r.queryId), [calendar.body.getQueryId]);
    const targets = (0, index_js_2.customizationTargets)(published);
    const helper = (0, index_js_2.draftBookingSlot)(targets.bookableResources, targets.bookingOwners, {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: resource_rows_fixture_js_1.DELIVERY,
            resourceEntityId: resource_rows_fixture_js_1.TECHNICIAN,
            role: 'helper',
            roleLabel: 'Helper',
        },
    });
    applied([...chain, calendar, helper]);
});
const lifecycle = {
    kind: 'declareLifecycle',
    entity: resource_rows_fixture_js_1.DELIVERY,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Done' }],
    transitions: [{ from: 'Open', label: 'Finish', to: 'Done' }],
};
(0, node_test_1.default)('lifecycle after calendar leaves one selection', () => {
    const after = applied([...chain, calendar, lifecycle]);
    strict_1.default.equal(query(after, DETAIL).selections.length, 1);
    // The owner get still gains its state column.
    strict_1.default.equal(query(after, calendar.body.getQueryId).selections.length, query(published, calendar.body.getQueryId).selections.length + 1);
    // The next revision passes the meaning check.
    const revision = (0, index_js_2.draftResourceRowsRevision)(after, {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Dispatch day',
        surface: calendar.surfaceId,
    });
    applied([...chain, calendar, lifecycle, revision]);
});
(0, node_test_1.default)('a revision adding a role after a field add on the resource applies (no selections compared)', () => {
    const truckOnly = (0, index_js_2.draftResourceRowsRevision)(roles, {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Trucks',
        entity: resource_rows_fixture_js_1.DELIVERY,
        slotIds: [TRUCK_SLOT],
    });
    const plate = {
        kind: 'addField',
        entity: resource_rows_fixture_js_1.TRUCK,
        field: { label: 'Plate', type: 'text' },
    };
    const before = applied([...chain, truckOnly, plate]);
    const revision = (0, index_js_2.draftResourceRowsRevision)(before, {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Trucks',
        surface: truckOnly.surfaceId,
        slotIds: [TECH_SLOT],
    });
    strict_1.default.deepEqual(revision.body.sources.map((s) => s.kind === 'bookingSlot' && s.slotId), [TRUCK_SLOT, TECH_SLOT], 'a revision appends a role');
    const after = applied([...chain, truckOnly, plate, revision]);
    // Replay from nothing: the first revision is superseded and applied under
    // the identity check, minting what is absent; the last verifies.
    strict_1.default.ok(query(after, TRUCK_DIARY));
});
(0, node_test_1.default)('replay rebinding a worker role to a vehicle refuses with the role ID; release unchanged', () => {
    const crew = (resource) => {
        const c = (0, resource_rows_fixture_js_1.rolesChain)(base);
        const typed = applied(c.slice(0, 9));
        const t = (0, index_js_2.customizationTargets)(typed);
        return [
            ...c.slice(0, 9),
            (0, index_js_2.draftBookingSlot)(t.bookableResources, t.bookingOwners, {
                kind: 'declareBookingSlot',
                bookingSlot: {
                    action: 'declare',
                    ownerEntityId: resource_rows_fixture_js_1.DELIVERY,
                    resourceEntityId: resource,
                    role: 'crew',
                    roleLabel: 'Crew',
                },
            }),
        ];
    };
    const worker = crew(resource_rows_fixture_js_1.TECHNICIAN);
    const view = (0, index_js_2.draftResourceRowsRevision)(applied(worker), {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Crew day',
        entity: resource_rows_fixture_js_1.DELIVERY,
    });
    const vehicle = crew(resource_rows_fixture_js_1.TRUCK);
    const message = refusal([...vehicle, view], [...vehicle, view].map(() => ({ patchId: 'p', differentBase: true })));
    strict_1.default.ok(message.endsWith(`(${(0, resource_rows_fixture_js_1.slotOf)(resource_rows_fixture_js_1.DELIVERY, 'crew')})`) &&
        message.includes('now books a different record type'), message);
});
/** A hand-built exact set on the owner (4b.1 adds the member). */
function withSet(authored, holdActive) {
    const copy = structuredClone(authored);
    const ops = copy.operations;
    const hold = ops.find((op) => op.booking?.slotId === TRUCK_SLOT &&
        op.booking.operation === 'hold');
    for (const verb of ['hold', 'cancel'])
        ops.push({
            ...hold,
            operationId: `${resource_rows_fixture_js_1.NS}:operation.custom_delivery_work_order_crew_set_${verb}`,
            label: verb === 'hold' ? 'Hold Delivery crew' : 'Cancel Delivery crew',
            lifecycle: verb === 'hold' && !holdActive ? 'retired' : 'active',
            booking: {
                ...hold.booking,
                operation: verb,
                bindingVersion: 'booking.exactSet/v1',
                setId: `${resource_rows_fixture_js_1.NS}:set.custom_delivery_work_order_crew`,
                slots: [TRUCK_SLOT, TECH_SLOT],
            },
        });
    return copy;
}
const retire = (0, index_js_2.draftResourceRowsRevision)(published, {
    kind: 'addCalendarResourceRowsRevision',
    label: 'Dispatch day',
    surface: calendar.surfaceId,
    lifecycle: 'retired',
});
(0, node_test_1.default)('retire of a rows view used by an active set refused', () => {
    const problem = (0, index_js_2.applyResourceRowsRevision)(withSet(published, true), retire, [...flat(chain), calendar], 'authoring');
    strict_1.default.equal(problem?.cause, 'inUseBySet');
    strict_1.default.equal(problem?.subject, `${resource_rows_fixture_js_1.NS}:set.custom_delivery_work_order_crew`);
    // Without a set the retire applies.
    applied([...chain, calendar, retire]);
});
(0, node_test_1.default)('retire of a rows view used by a retired set (Cancel active) refused', () => {
    const problem = (0, index_js_2.applyResourceRowsRevision)(withSet(published, false), retire, [...flat(chain), calendar], 'authoring');
    strict_1.default.equal(problem?.cause, 'inUseBySet');
});
(0, node_test_1.default)('refusals: a day list or detail read not made by this member, a changed detail read, too many roles', () => {
    const taken = structuredClone(roles);
    queries(taken).push({
        ...query(roles, `${resource_rows_fixture_js_1.NS}:query.custom_truck_list`),
        queryId: TRUCK_DIARY,
    });
    strict_1.default.equal((0, index_js_2.applyResourceRowsRevision)(taken, calendar, flat(chain), 'authoring')?.cause, 'windowTaken');
    const changed = structuredClone(published);
    const detail = query(changed, DETAIL);
    detail.permission = {
        ...detail.permission,
        targetId: target(query(changed, calendar.body.getQueryId).permission),
    };
    const next = (0, index_js_2.draftResourceRowsRevision)(published, {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Dispatch day 2',
        surface: calendar.surfaceId,
    });
    strict_1.default.equal((0, index_js_2.applyResourceRowsRevision)(changed, next, [...flat(chain), calendar], 'authoring')?.cause, 'detailChanged');
    strict_1.default.throws(() => (0, index_js_2.draftResourceRowsRevision)(roles, {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Too many',
        entity: resource_rows_fixture_js_1.DELIVERY,
        slotIds: Array.from({ length: 21 }, (_, i) => `${resource_rows_fixture_js_1.NS}:slot.s${String(i)}`),
    }), /A calendar shows 1 to 20 roles; Delivery work order has 21, so choose up to 20\./u);
});
(0, node_test_1.default)('targets list owners with roles; preview speaks plain words', () => {
    const owners = (0, index_js_2.resourceRowsTargets)(roles);
    strict_1.default.deepEqual(owners.find((o) => o.entityId === resource_rows_fixture_js_1.DELIVERY).roles.map((r) => r.roleLabel), ['Truck', 'Technician']);
    const text = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(roles),
        to: (0, index_js_1.normalizeApplicationPackage)(published),
        storage: [],
    }).text;
    for (const line of [
        "Adds the calendar “Dispatch day” to Delivery work order: one row per Truck, Technician from the roles Truck, Technician, on the company's business calendar. Each bar shows the agreed hours.",
        "Booking details use the existing permission See Delivery work order bookings, which shows only the Delivery work order's name; without it a viewer sees only Busy time.",
        'Adds a day list for Truck on Delivery work order, read under See Truck availability.',
        'Adds a day list for Technician on Delivery work order, read under See Technician availability.',
    ])
        strict_1.default.ok(text.includes(line), text);
    const gone = applied([...chain, calendar, retire]);
    const removed = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(published),
        to: (0, index_js_1.normalizeApplicationPackage)(gone),
        storage: [],
    }).text;
    strict_1.default.ok(removed.includes('Removes the calendar “Dispatch day”. Bookings, their history and the booking buttons stay.'), removed);
});
