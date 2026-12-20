/**
 * X17-S4 slice 4a (docs/design-notes/X17-S4.md §1, §5): the resource-row
 * calendar member. Controls H7, H8, H9, H11, H12, H15 and H19 are in
 * test/evidence/X17-S4A.expected-red.json.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  applyResourceRowsRevision,
  bookingOwnerTargets,
  customizationTargets,
  draftBookingSlot,
  draftResourceRowsRevision,
  renderReleaseDiff,
  resourceRowsTargets,
  type CustomizationPatch,
  type ResourceRowsRevision,
} from '../../packages/customization/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  DELIVERY,
  NS,
  TECHNICIAN,
  TRUCK,
  VISIT,
  rolesChain,
  rowsFixture,
  slotOf,
} from '../helpers/resource-rows-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Row = Record<string, unknown>;
const fixture = rowsFixture();
const { base, chain, roles, calendar } = fixture;
const TRUCK_SLOT = slotOf(DELIVERY, 'truck');
const TECH_SLOT = slotOf(DELIVERY, 'technician');
const DETAIL = `${NS}:query.custom_delivery_work_order_booking_detail`;
const BOOKINGS = `${NS}:permission.custom_delivery_work_order_bookings`;
const TRUCK_DIARY = `${NS}:query.custom_delivery_work_order_custom_truck_diary`;

function applied(patches: readonly CustomizationPatch[], from: Row = base) {
  const result = applyCustomizationPatches(from, patches);
  assert.equal(
    result.status,
    'applied',
    JSON.stringify(result.status === 'applied' ? null : result),
  );
  return (result as { authored: Row }).authored;
}
function refusal(
  patches: readonly CustomizationPatch[],
  origins?: Parameters<typeof applyCustomizationPatches>[2],
) {
  const result = applyCustomizationPatches(base, patches, origins);
  assert.equal(result.status, 'refused', JSON.stringify(result).slice(0, 300));
  return (result as { message: string }).message;
}
const queries = (a: Row) => a.queries as Row[];
const query = (a: Row, id: string) => queries(a).find((q) => q.queryId === id)!;
const target = (v: unknown) => (v as { targetId: string }).targetId;
const flat = (c: readonly CustomizationPatch[]) =>
  c.flatMap((p) => (p.kind === 'changeSet' ? p.patches : [p]));
const published = applied([...chain, calendar]);
const rows = (a: Row, surfaceId = calendar.surfaceId) =>
  (a.surfaces as Row[]).find((s) => s.surfaceId === surfaceId)!;

test('rows calendar publishes from members only and compiles', () => {
  const surface = rows(published);
  assert.equal(surface.archetype, 'calendar');
  assert.match(String(surface.surfaceId), /:surface\.custom_timeline_/u);
  const body = (surface.calendarResourceRows as ResourceRowsRevision).body;
  assert.deepEqual(
    body.sources.map((s) => [s.kind, s.resourceEntityId]),
    [
      ['bookingSlot', TRUCK],
      ['bookingSlot', TECHNICIAN],
    ],
    'default rows: every declared unit role of the owner, in slot order',
  );
  published.package = base.package;
  const previous = readCompiledRelease('apps/web/release/app.compiled');
  const release = nextPlatformRelease(
    previous,
    published,
    customPermissionBindings(published),
  );
  assert.equal(
    release.applications.length,
    parseCompiledApplication(previous).applications.length + 1,
    'the rebuild appends one successor to the lineage',
  );
  // No permission minted: the permission set is the roles chain's.
  assert.deepEqual(
    (published.permissions as Row[]).map((p) => p.permissionId),
    (roles.permissions as Row[]).map((p) => p.permissionId),
  );
});

test('rows refuse a slot of another owner', () => {
  const installer = slotOf(VISIT, 'installer');
  assert.throws(
    () =>
      draftResourceRowsRevision(roles, {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Dispatch day',
        entity: DELIVERY,
        slotIds: [TRUCK_SLOT, installer],
      }),
    {
      message: `Every row comes from a role of Delivery work order; “Installer” belongs to Site visit. (${installer})`,
    },
  );
});

test('window permission is the resource availability permission', () => {
  const window = query(published, TRUCK_DIARY);
  assert.equal(
    target(window.permission),
    `${NS}:permission.custom_truck_availability`,
  );
  assert.equal(window.tier, 'q2');
  assert.equal(target(window.sourceEntity), TRUCK);
});

test('detail get permission is <own>_bookings, distinct from owner read, with one title selection', () => {
  const detail = query(published, DETAIL);
  const owner = query(published, calendar.body.getQueryId);
  assert.equal(target(detail.permission), BOOKINGS);
  assert.notEqual(target(detail.permission), target(owner.permission));
  assert.deepEqual(
    (detail.selections as Row[]).map((s) => target(s.field)),
    [calendar.body.title.fieldId],
  );
  assert.equal(detail.readModel, undefined);
});

test('second role after the calendar sees one owner read', () => {
  const owner = bookingOwnerTargets(published as never).find(
    (o) => o.entityId === DELIVERY,
  )!;
  assert.deepEqual(
    owner.reads.map((r) => r.queryId),
    [calendar.body.getQueryId],
  );
  const targets = customizationTargets(published as never);
  const helper = draftBookingSlot(
    targets.bookableResources!,
    targets.bookingOwners!,
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: DELIVERY,
        resourceEntityId: TECHNICIAN,
        role: 'helper',
        roleLabel: 'Helper',
      },
    },
  );
  applied([...chain, calendar, helper]);
});

const lifecycle = {
  kind: 'declareLifecycle',
  entity: DELIVERY,
  initial: 'Open',
  states: [{ label: 'Open' }, { label: 'Done' }],
  transitions: [{ from: 'Open', label: 'Finish', to: 'Done' }],
} as unknown as CustomizationPatch;

test('lifecycle after calendar leaves one selection', () => {
  const after = applied([...chain, calendar, lifecycle]);
  assert.equal((query(after, DETAIL).selections as Row[]).length, 1);
  // The owner get still gains its state column.
  assert.equal(
    (query(after, calendar.body.getQueryId).selections as Row[]).length,
    (query(published, calendar.body.getQueryId).selections as Row[]).length + 1,
  );
  // The next revision passes the meaning check.
  const revision = draftResourceRowsRevision(after, {
    kind: 'addCalendarResourceRowsRevision',
    label: 'Dispatch day',
    surface: calendar.surfaceId,
  });
  applied([...chain, calendar, lifecycle, revision]);
});

test('a revision adding a role after a field add on the resource applies (no selections compared)', () => {
  const truckOnly = draftResourceRowsRevision(roles, {
    kind: 'addCalendarResourceRowsRevision',
    label: 'Trucks',
    entity: DELIVERY,
    slotIds: [TRUCK_SLOT],
  });
  const plate = {
    kind: 'addField',
    entity: TRUCK,
    field: { label: 'Plate', type: 'text' },
  } as unknown as CustomizationPatch;
  const before = applied([...chain, truckOnly, plate]);
  const revision = draftResourceRowsRevision(before, {
    kind: 'addCalendarResourceRowsRevision',
    label: 'Trucks',
    surface: truckOnly.surfaceId,
    slotIds: [TECH_SLOT],
  });
  assert.deepEqual(
    revision.body.sources.map((s) => s.kind === 'bookingSlot' && s.slotId),
    [TRUCK_SLOT, TECH_SLOT],
    'a revision appends a role',
  );
  const after = applied([...chain, truckOnly, plate, revision]);
  // Replay from nothing: the first revision is superseded and applied under
  // the identity check, minting what is absent; the last verifies.
  assert.ok(query(after, TRUCK_DIARY));
});

test('replay rebinding a worker role to a vehicle refuses with the role ID; release unchanged', () => {
  const crew = (resource: string) => {
    const c = rolesChain(base);
    const typed = applied(c.slice(0, 9));
    const t = customizationTargets(typed as never);
    return [
      ...c.slice(0, 9),
      draftBookingSlot(t.bookableResources!, t.bookingOwners!, {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId: DELIVERY,
          resourceEntityId: resource,
          role: 'crew',
          roleLabel: 'Crew',
        },
      }),
    ];
  };
  const worker = crew(TECHNICIAN);
  const view = draftResourceRowsRevision(applied(worker), {
    kind: 'addCalendarResourceRowsRevision',
    label: 'Crew day',
    entity: DELIVERY,
  });
  const vehicle = crew(TRUCK);
  const message = refusal(
    [...vehicle, view],
    [...vehicle, view].map(() => ({ patchId: 'p', differentBase: true })),
  );
  assert.ok(
    message.endsWith(`(${slotOf(DELIVERY, 'crew')})`) &&
      message.includes('now books a different record type'),
    message,
  );
});

/** A hand-built exact set on the owner (4b.1 adds the member). */
function withSet(authored: Row, holdActive: boolean) {
  const copy = structuredClone(authored);
  const ops = copy.operations as Row[];
  const hold = ops.find(
    (op) =>
      (op.booking as Row | undefined)?.slotId === TRUCK_SLOT &&
      (op.booking as Row).operation === 'hold',
  )!;
  for (const verb of ['hold', 'cancel'])
    ops.push({
      ...hold,
      operationId: `${NS}:operation.custom_delivery_work_order_crew_set_${verb}`,
      label: verb === 'hold' ? 'Hold Delivery crew' : 'Cancel Delivery crew',
      lifecycle: verb === 'hold' && !holdActive ? 'retired' : 'active',
      booking: {
        ...(hold.booking as Row),
        operation: verb,
        bindingVersion: 'booking.exactSet/v1',
        setId: `${NS}:set.custom_delivery_work_order_crew`,
        slots: [TRUCK_SLOT, TECH_SLOT],
      },
    });
  return copy;
}
const retire = draftResourceRowsRevision(published, {
  kind: 'addCalendarResourceRowsRevision',
  label: 'Dispatch day',
  surface: calendar.surfaceId,
  lifecycle: 'retired',
});

test('retire of a rows view used by an active set refused', () => {
  const problem = applyResourceRowsRevision(
    withSet(published, true),
    retire,
    [...flat(chain), calendar],
    'authoring',
  );
  assert.equal(problem?.cause, 'inUseBySet');
  assert.equal(problem?.subject, `${NS}:set.custom_delivery_work_order_crew`);
  // Without a set the retire applies.
  applied([...chain, calendar, retire]);
});

test('retire of a rows view used by a retired set (Cancel active) refused', () => {
  const problem = applyResourceRowsRevision(
    withSet(published, false),
    retire,
    [...flat(chain), calendar],
    'authoring',
  );
  assert.equal(problem?.cause, 'inUseBySet');
});

test('refusals: a day list or detail read not made by this member, a changed detail read, too many roles', () => {
  const taken = structuredClone(roles);
  queries(taken).push({
    ...query(roles, `${NS}:query.custom_truck_list`),
    queryId: TRUCK_DIARY,
  });
  assert.equal(
    applyResourceRowsRevision(taken, calendar, flat(chain), 'authoring')?.cause,
    'windowTaken',
  );
  const changed = structuredClone(published);
  const detail = query(changed, DETAIL);
  detail.permission = {
    ...(detail.permission as Row),
    targetId: target(query(changed, calendar.body.getQueryId).permission),
  };
  const next = draftResourceRowsRevision(published, {
    kind: 'addCalendarResourceRowsRevision',
    label: 'Dispatch day 2',
    surface: calendar.surfaceId,
  });
  assert.equal(
    applyResourceRowsRevision(
      changed,
      next,
      [...flat(chain), calendar],
      'authoring',
    )?.cause,
    'detailChanged',
  );
  assert.throws(
    () =>
      draftResourceRowsRevision(roles, {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Too many',
        entity: DELIVERY,
        slotIds: Array.from(
          { length: 21 },
          (_, i) => `${NS}:slot.s${String(i)}`,
        ),
      }),
    /A calendar shows 1 to 20 roles; Delivery work order has 21, so choose up to 20\./u,
  );
});

test('targets list owners with roles; preview speaks plain words', () => {
  const owners = resourceRowsTargets(roles as never);
  assert.deepEqual(
    owners.find((o) => o.entityId === DELIVERY)!.roles.map((r) => r.roleLabel),
    ['Truck', 'Technician'],
  );
  const text = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(roles) as never,
    to: normalizeApplicationPackage(published) as never,
    storage: [],
  }).text;
  for (const line of [
    "Adds the calendar “Dispatch day” to Delivery work order: one row per Truck, Technician from the roles Truck, Technician, on the company's business calendar. Each bar shows the agreed hours.",
    "Booking details use the existing permission See Delivery work order bookings, which shows only the Delivery work order's name; without it a viewer sees only Busy time.",
    'Adds a day list for Truck on Delivery work order, read under See Truck availability.',
    'Adds a day list for Technician on Delivery work order, read under See Technician availability.',
  ])
    assert.ok(text.includes(line), text);
  const gone = applied([...chain, calendar, retire]);
  const removed = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(published) as never,
    to: normalizeApplicationPackage(gone) as never,
    storage: [],
  }).text;
  assert.ok(
    removed.includes(
      'Removes the calendar “Dispatch day”. Bookings, their history and the booking buttons stay.',
    ),
    removed,
  );
});
