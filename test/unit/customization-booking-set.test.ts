/**
 * X17-S4 slice 4b.1 (docs/design-notes/X17-S4.md §2, §5): the booking-set
 * member. Controls H1-H3, H5, H11, H13, H14, H16, H18 and the role-after-set
 * and role-after-rate-plan offers are in
 * test/evidence/X17-S4B1.expected-red.json.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BOOKING_EXACT_SET_OPERATION_READER,
  bookingReaderFloor,
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  applyBookingSet,
  applyCustomizationPatches,
  bookingSetIds,
  bookingSetMessage,
  bookingSetRevision,
  bookingSetTargets,
  customizationTargets,
  CustomizationPatchSchema,
  draftBookingSlot,
  draftResourceRowsRevision,
  renderReleaseDiff,
  type BookingSetPatch,
} from '../../packages/customization/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { bookingClassTargets } from '../../packages/customization/src/booking-class.js';
import { bookingRuleTargets } from '../../packages/customization/src/booking-rules.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  businesses,
  exactSetDefinition,
} from '../helpers/dispatch-definition.js';
import {
  CREW,
  HELPER_SLOT,
  TECH_SLOT,
  TRUCK_SLOT,
  addRoles,
  applied,
  declare,
  retireSet,
  setFixture,
} from '../helpers/booking-set-fixture.js';
import {
  AGREEMENT,
  HEADER_PLAN,
  ZONE,
  headerInterval,
  patchedFixture,
} from '../helpers/role-binding-fixture.js';
import {
  DELIVERY,
  RENTAL,
  VISIT,
  TECHNICIAN,
  readBase,
  slotOf,
} from '../helpers/resource-rows-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Row = Record<string, unknown>;
// Lazy, so an expected-red mutation fails only the tests that reach it.
let cached: ReturnType<typeof setFixture> | undefined;
const fx = () => (cached ??= setFixture());
const base = readBase();
const NS = 'northstar.app';
const ops = (a: Row) => a.operations as Row[];
const op = (a: Row, id: string) => ops(a).find((o) => o.operationId === id)!;
const target = (v: unknown) => (v as { targetId: string }).targetId;
const ids = bookingSetIds(DELIVERY, 'crew');
const roots = (a: Row) =>
  ops(a).filter(
    (o) =>
      (o.booking as Row | undefined)?.bindingVersion === 'booking.exactSet/v1',
  );
/** The set applied by the member alone, with no compiler gate: a control's
 * mutation then fails the named assertion, not the fixture's setup. */
function bare(...patches: BookingSetPatch[]) {
  const authored = structuredClone(fx().viewed);
  // The final gate's problem, if a control's mutation causes one, is the
  // tests' business: the roots are written before it runs.
  for (const patch of patches) applyBookingSet(authored, patch);
  return authored;
}
function refusal(patches: Parameters<typeof applyCustomizationPatches>[1]) {
  const result = applyCustomizationPatches(base, patches);
  assert.equal(result.status, 'refused', JSON.stringify(result).slice(0, 300));
  return (result as { message: string }).message;
}
const message = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return (error as Error).message;
  }
  return 'no refusal';
};

test('set publishes from members only and compiles', () => {
  assert.deepEqual(
    roots(fx().published).map((o) => [o.operationId, o.label, o.confirmation]),
    [
      [ids.operationIds.hold, 'Hold Delivery crew', 'humanRequired'],
      [ids.operationIds.confirm, 'Confirm Delivery crew', 'humanRequired'],
      [ids.operationIds.cancel, 'Cancel Delivery crew', 'humanRequired'],
    ],
  );
  const authored = structuredClone(fx().published);
  authored.package = base.package;
  const previous = readCompiledRelease('apps/web/release/app.compiled');
  const release = nextPlatformRelease(
    previous,
    authored,
    customPermissionBindings(authored),
  );
  assert.equal(
    release.applications.length,
    parseCompiledApplication(previous).applications.length + 1,
    'the rebuild appends one successor to the lineage',
  );
});

test("compiled floors equal the fixture's", () => {
  assert.equal(
    bookingReaderFloor({ operations: roots(fx().published) }),
    BOOKING_EXACT_SET_OPERATION_READER,
  );
  assert.equal(
    bookingReaderFloor(exactSetDefinition().authored),
    BOOKING_EXACT_SET_OPERATION_READER,
  );
});

test('set refuses a role of another owner', () => {
  const installer = slotOf(VISIT, 'installer');
  assert.equal(
    message(() => declare(fx().viewed, [TRUCK_SLOT, installer])),
    `Every role in a set belongs to Delivery work order; “Installer” belongs to Site visit. (${installer})`,
  );
});

test("set members equal the slots' verb operations in order", () => {
  const set = bare(fx().crew);
  for (const verb of ['hold', 'confirm', 'cancel'] as const) {
    const b = op(set, ids.operationIds[verb]).booking as Row;
    assert.deepEqual(b.slots, [TRUCK_SLOT, TECH_SLOT]);
    assert.deepEqual(b.memberOperations, [
      `${NS}:operation.custom_delivery_work_order_truck_${verb}`,
      `${NS}:operation.custom_delivery_work_order_technician_${verb}`,
    ]);
    assert.deepEqual(b.availabilityQueries, [
      `${NS}:query.custom_truck_availability`,
      `${NS}:query.custom_technician_availability`,
    ]);
    assert.equal(b.operation, verb);
    assert.equal(b.setId, CREW);
  }
});

test('permission diff is exactly three new update copies, one per verb', () => {
  const set = bare(fx().crew);
  const before = new Set(
    (fx().viewed.permissions as Row[]).map((p) => p.permissionId),
  );
  const added = (set.permissions as Row[]).filter(
    (p) => !before.has(p.permissionId),
  );
  assert.deepEqual(
    added.map((p) => [p.permissionId, p.action, p.label]),
    [
      [ids.permissions.hold, 'update', 'Hold Delivery crew'],
      [ids.permissions.confirm, 'update', 'Confirm Delivery crew'],
      [ids.permissions.cancel, 'update', 'Cancel Delivery crew'],
    ],
  );
  const write = (set.permissions as Row[]).find(
    (p) =>
      p.permissionId ===
      target(
        op(set, `${NS}:operation.custom_delivery_work_order_truck_hold`)
          .permission,
      ),
  )!;
  for (const p of added)
    assert.equal(canonicalize(p.resource), canonicalize(write.resource));
  for (const verb of ['hold', 'confirm', 'cancel'] as const)
    assert.equal(
      target(op(set, ids.operationIds[verb]).permission),
      ids.permissions[verb],
    );
});

/** The hand-built exact set, renamed to the member's IDs (§5 H4). */
function oracle(business: (typeof businesses)[number]) {
  const def = exactSetDefinition(business);
  const job = def.job;
  const owner = `${NS}:entity.${job}`;
  const memberIds = bookingSetIds(owner, 'crew');
  const rename = (text: string) =>
    text
      .replaceAll(`"${NS}:query.${job}_usage"`, `"${memberIds.usage.queryId}"`)
      .replaceAll(
        `"${NS}:permission.${job}_booking_detail"`,
        `"${memberIds.usage.permissionId}"`,
      );
  const renamed = JSON.parse(rename(JSON.stringify(def.authored))) as Row;
  const isSet = (o: Row) =>
    (o.booking as Row | undefined)?.bindingVersion === 'booking.exactSet/v1';
  const setPermissions = ['hold', 'confirm', 'cancel'].map(
    (v) => `${NS}:permission.${job}_set_${v}`,
  );
  const baseRows = structuredClone(renamed);
  baseRows.operations = ops(renamed).filter((o) => !isSet(o));
  baseRows.permissions = (renamed.permissions as Row[]).filter(
    (p) => !setPermissions.includes(String(p.permissionId)),
  );
  const patch = declare(
    baseRows,
    def.sources.map((s) => s.slotId),
    { ownerEntityId: owner, setKey: 'crew', setLabel: 'resources' },
  );
  const after = structuredClone(baseRows);
  assert.equal(applyBookingSet(after, patch), null);
  const map = (text: string) =>
    text
      .replaceAll(`"${NS}:set.${job}"`, `"${memberIds.setId}"`)
      .replaceAll(`"${NS}:revision.${job}_set"`, `"${patch.setRevision}"`)
      .replaceAll(
        `${NS}:operation.${job}_set_`,
        `${NS}:operation.${job}_crew_set_`,
      )
      .replaceAll(
        `${NS}:permission.${job}_set_`,
        `${NS}:permission.${job}_crew_set_`,
      );
  const expected = JSON.parse(
    map(JSON.stringify(ops(renamed).filter(isSet))),
  ) as Row[];
  const labels: Record<string, string> = {
    hold: 'Hold resources',
    confirm: 'Confirm resources',
    cancel: 'Cancel resources',
  };
  const expectedPermissions = (
    JSON.parse(
      map(
        JSON.stringify(
          (renamed.permissions as Row[]).filter((p) =>
            setPermissions.includes(String(p.permissionId)),
          ),
        ),
      ),
    ) as Row[]
  ).map((p) => ({
    ...p,
    label: labels[String(p.permissionId).split('_set_').at(-1)!],
  }));
  return {
    roots: roots(after),
    expected,
    permissions: (after.permissions as Row[]).filter((p) =>
      String(p.permissionId).includes('_crew_set_'),
    ),
    expectedPermissions,
  };
}
for (const business of businesses)
  test(`set equals exactSetDefinition's roots for ${business.job}`, () => {
    const o = oracle(business);
    assert.equal(o.roots.length, 3);
    assert.equal(canonicalize(o.roots), canonicalize(o.expected));
    assert.equal(
      canonicalize(o.permissions),
      canonicalize(o.expectedPermissions),
    );
  });

test('set roots carry no resourceBlocks or resourceEligibility', () => {
  // The Repair members carry a unit block (dispatch-definition), the roots none.
  const o = oracle(businesses[0]!);
  for (const root of o.roots) {
    const b = root.booking as Row;
    assert.equal(b.resourceBlocks, undefined);
    assert.equal(b.resourceEligibility, undefined);
  }
});

test('set roots carry no resource plan or Overbook mark (RESOURCE-ALLOCATION-1)', () => {
  // The first member's Hold (the roots copy its terms) carrying a plan and
  // an Overbook mark: the roots carry neither (a plan rides unit Holds only).
  const authored = structuredClone(fx().viewed);
  const hold = ops(authored).find(
    (o) =>
      (o.booking as Row | undefined)?.slotId === TRUCK_SLOT &&
      (o.booking as Row).operation === 'hold',
  )!;
  const capacity = 'northstar.app:field.custom_truck_name';
  Object.assign(hold.booking as Row, {
    resourcePlan: { capacityFieldId: capacity },
    overbook: true,
  });
  const patch = declare(authored, [TRUCK_SLOT, TECH_SLOT]);
  applyBookingSet(authored, patch);
  const written = roots(authored);
  assert.ok(written.length > 0);
  for (const root of written) {
    const b = root.booking as Row;
    assert.equal(b.resourcePlan, undefined);
    assert.equal(b.overbook, undefined);
  }
});

test('set roots are never block or eligibility anchors', () => {
  const def = exactSetDefinition(businesses[0]!);
  const offers = bookingRuleTargets(def.authored as never);
  const rootIds = new Set(
    roots(def.authored as Row).map((o) => String(o.operationId)),
  );
  assert.ok(rootIds.size > 0);
  const anchors = [...offers.blocks, ...offers.eligibility].flatMap((t) =>
    t.anchors.map((a) => a.operationId),
  );
  assert.ok(anchors.length > 0);
  assert.deepEqual(
    anchors.filter((a) => rootIds.has(a)),
    [],
  );
});

test('set refuses a tracked role', () => {
  // DS02: the rental order's roles are exactly tracked Equipment and a
  // scheduled Delivery truck, so no other refusal can come first.
  const equipment = slotOf(RENTAL, 'equipment');
  assert.equal(
    message(() =>
      declare(fx().viewed, [equipment, slotOf(RENTAL, 'delivery_truck')], {
        ownerEntityId: RENTAL,
        setLabel: 'Rental crew',
      }),
    ),
    `A booking set can include only scheduled roles for now; Equipment is handed over and returned, so book it on its own. (${equipment})`,
  );
});

test('set without a covering rows view refused (noView)', () => {
  const unviewed = applied(fx().chain);
  const patch = declare(unviewed, [TRUCK_SLOT, TECH_SLOT]);
  assert.equal(
    refusal([...fx().chain, patch]),
    `Add a calendar that shows every role of “Delivery crew” first; the set chooses its resources there. (${CREW})`,
  );
});

const grown = () => addRoles(fx().published, [HELPER_SLOT]);
test('a revision appends a role and keeps the set ID', () => {
  // The ID follows from owner and key, never the revision (checked before the
  // drafter, which looks the set up by that ID).
  assert.equal(
    (op(bare(fx().crew), ids.operationIds.hold).booking as Row).setId,
    CREW,
  );
  const after = applied([...fx().chain, fx().calendar, fx().crew, grown()]);
  const b = op(after, ids.operationIds.cancel).booking as Row;
  assert.deepEqual(b.slots, [TRUCK_SLOT, TECH_SLOT, HELPER_SLOT]);
  assert.equal(b.setId, CREW);
  assert.equal(grown().predecessor, fx().crew.setRevision);
  assert.notEqual(b.setRevision, fx().crew.setRevision);
});

test('revision dropping a role refused', () => {
  const choices = structuredClone(grown().choices!);
  choices.slots = [choices.slots[0]!, choices.slots[2]!];
  const patch = resign(choices);
  assert.equal(
    refusal([...fx().chain, fx().calendar, fx().crew, patch]),
    `“Technician” is already part of “Delivery crew”; a set can gain roles but not lose them. (${TECH_SLOT})`,
  );
});

test('revision dropping the trailing role refused', () => {
  // Only the drop check catches this: the roles that remain are still an exact
  // prefix of the prior ones.
  const chain = [...fx().chain, fx().calendar, fx().crew, grown()];
  const choices = structuredClone(grown().choices!);
  choices.slots = [choices.slots[0]!, choices.slots[1]!];
  const patch = {
    ...grown(),
    predecessor: grown().setRevision,
    choices,
    setRevision: bookingSetRevision(CREW, grown().setRevision, choices),
  };
  assert.equal(
    refusal([...chain, patch]),
    `“Helper” is already part of “Delivery crew”; a set can gain roles but not lose them. (${HELPER_SLOT})`,
  );
});

test('revision inserting a role before an existing one refused', () => {
  const choices = structuredClone(grown().choices!);
  choices.slots = [choices.slots[0]!, choices.slots[2]!, choices.slots[1]!];
  const patch = resign(choices);
  assert.equal(
    refusal([...fx().chain, fx().calendar, fx().crew, patch]),
    `A set keeps its roles in order; add “Helper” after the existing roles. (${HELPER_SLOT})`,
  );
});
/** A revision with other choices, its revision ID re-derived honestly, so
 * only the order rule can refuse. */
function resign(choices: NonNullable<BookingSetPatch['choices']>) {
  return {
    ...grown(),
    choices,
    setRevision: bookingSetRevision(CREW, grown().predecessor, choices),
  };
}

test('lineage: a second declaration, a stale predecessor and a retired set are refused', () => {
  assert.match(
    refusal([
      ...fx().chain,
      fx().calendar,
      fx().crew,
      declare(fx().viewed, [TRUCK_SLOT, TECH_SLOT]),
    ]),
    /^Delivery work order already has a set “Delivery crew”; choose a new name\./u,
  );
  const twice = addRoles(fx().published, [HELPER_SLOT]);
  assert.match(
    refusal([...fx().chain, fx().calendar, fx().crew, grown(), twice]),
    /^This set was drafted against an older version; draft it again\./u,
  );
  const retire = retireSet(fx().published);
  const retired = applied([...fx().chain, fx().calendar, fx().crew, retire]);
  assert.equal(op(retired, ids.operationIds.hold).lifecycle, 'retired');
  assert.equal(op(retired, ids.operationIds.confirm).lifecycle, 'retired');
  assert.notEqual(op(retired, ids.operationIds.cancel).lifecycle, 'retired');
  assert.match(
    refusal([...fx().chain, fx().calendar, fx().crew, retire, grown()]),
    /^The set “Delivery crew” is retired; declare a new set to book these roles together\./u,
  );
  assert.match(
    message(() => addRoles(retired, [HELPER_SLOT])),
    /^The set “Delivery crew” is retired;/u,
  );
});

test('a set books 2 to 20 roles; the drafter refuses above 20 and never truncates', () => {
  assert.match(
    message(() => declare(fx().viewed, [TRUCK_SLOT])),
    /^A set books 2 to 20 roles\./u,
  );
  assert.match(
    message(() =>
      declare(
        fx().viewed,
        Array.from({ length: 21 }, (_, i) => `${NS}:slot.s${String(i)}`),
      ),
    ),
    /^A set books 2 to 20 roles\./u,
  );
  assert.match(
    message(() => addRoles(fx().published, [TECH_SLOT])),
    /^Each role appears in a set once; “Technician” is listed twice\./u,
  );
});

test('a calendar a member-built set uses cannot be retired', () => {
  const retire = draftResourceRowsRevision(fx().published, {
    kind: 'addCalendarResourceRowsRevision',
    label: 'Dispatch day',
    surface: fx().calendar.surfaceId,
    lifecycle: 'retired',
  });
  assert.equal(
    refusal([...fx().chain, fx().calendar, fx().crew, retire]),
    `The set “Delivery crew” uses this calendar to choose resources; add another calendar that shows its roles first. (${CREW})`,
  );
  // The retired set still holds its calendar (its Cancel stays active).
  assert.match(
    refusal([
      ...fx().chain,
      fx().calendar,
      fx().crew,
      retireSet(fx().published),
      retire,
    ]),
    /uses this calendar to choose resources/u,
  );
});

test('targets list sets; preview speaks plain words', () => {
  const owner = bookingSetTargets(fx().published as never).find(
    (t) => t.entityId === DELIVERY,
  )!;
  assert.deepEqual(owner.sets, [
    {
      setId: CREW,
      label: 'Delivery crew',
      slotIds: [TRUCK_SLOT, TECH_SLOT],
      lifecycle: 'active',
      revision: fx().crew.setRevision,
    },
  ]);
  assert.ok(customizationTargets(fx().published as never).bookingSets?.length);
  const diff = (from: Row, to: Row) =>
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: normalizeApplicationPackage(from) as never,
      to: normalizeApplicationPackage(to) as never,
      storage: [],
    }).text;
  const text = diff(fx().viewed, fx().published);
  for (const line of [
    'Delivery work order books “Delivery crew” together: Truck, Technician. Hold, Confirm and Cancel apply to all of them or none.',
    'New permissions: Hold Delivery crew, Confirm Delivery crew, Cancel Delivery crew. Roles with every permission receive them; no other role does.',
    "To hold, confirm or cancel “Delivery crew”, a person needs that action's permission, Edit Delivery work order, See Delivery work order, See Delivery work order bookings, See Truck, See Truck availability, See Technician and See Technician availability.",
    "A person confirms every Hold, Confirm and Cancel of this set, including the assistant's. Holding one role on its own still needs no confirmation.",
  ])
    assert.ok(text.includes(line), text);
  assert.ok(
    diff(
      fx().published,
      applied([...fx().chain, fx().calendar, fx().crew, grown()]),
    ).includes(
      'Adds Helper to “Delivery crew”. Bookings held before keep their roles; confirm or cancel them as they were held.',
    ),
  );
  assert.ok(
    diff(
      fx().published,
      applied([
        ...fx().chain,
        fx().calendar,
        fx().crew,
        retireSet(fx().published),
      ]),
    ).includes(
      'Stops new holds and confirmations of “Delivery crew”. Held and confirmed sets can still be cancelled.',
    ),
  );
  assert.equal(
    bookingSetMessage({ cause: 'count', subject: CREW }),
    `A set books 2 to 20 roles. (${CREW})`,
  );
});

const SECOND_HELPER = {
  kind: 'declareBookingSlot',
  bookingSlot: {
    action: 'declare',
    ownerEntityId: DELIVERY,
    resourceEntityId: TECHNICIAN,
    role: 'second_helper',
    roleLabel: 'Second helper',
  },
};
const ownerOffer = (a: Row) =>
  customizationTargets(a as never).bookingOwners!.find(
    (o) => o.entityId === DELIVERY,
  )!;

test('role after a set sees one owner edit permission', () => {
  const before = ownerOffer(fx().viewed).writes;
  assert.equal(before.length, 1);
  // The set's three update copies guard its roots; they are not the owner's.
  assert.deepEqual(ownerOffer(bare(fx().crew)).writes, before);
  const targets = customizationTargets(bare(fx().crew) as never);
  const slot = draftBookingSlot(
    targets.bookableResources!,
    targets.bookingOwners!,
    SECOND_HELPER,
  );
  assert.deepEqual(
    (slot.choices as { owner: { writePermission: string } }).owner
      .writePermission,
    before[0],
  );
});

test('role after a rate-plan binding sees one owner edit permission', () => {
  const offered = (a: Row) =>
    bookingClassTargets(a as never).find((t) => t.entityId === AGREEMENT)!
      .writes;
  const unbound = patchedFixture().authored as Row;
  const member = CustomizationPatchSchema.parse({
    kind: 'bindRatePlan',
    schemaVersion: 'v6',
    plan: { id: HEADER_PLAN, version: '1' },
    billedType: AGREEMENT,
    roles: {
      customer: headerInterval.customerFieldId,
      currency: headerInterval.currencyFieldId,
      start: headerInterval.startFieldId,
      end: headerInterval.endFieldId,
      zone: ZONE,
    },
    source: { kind: 'agreedInterval' },
  });
  const result = applyCustomizationPatches(structuredClone(unbound), [member]);
  assert.equal(result.status, 'applied');
  const bound = (result as { authored: Row }).authored;
  assert.ok(
    (bound.permissions as Row[]).some((p) =>
      String(p.permissionId).endsWith('_billing_publish'),
    ),
    'the binding left its publish copy',
  );
  assert.deepEqual(offered(bound), offered(unbound));
  assert.equal(offered(bound).length, 1);
});
