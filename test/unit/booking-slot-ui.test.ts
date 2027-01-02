/**
 * BOOKING-SLOT-UI slice 1 (docs/design-notes/BOOKING-SLOT-UI.md §4, U): the
 * Tasks Customize writes, the bookings read it mints, and the generic Task
 * pieces (T1 interval, T3 booking values, T6 refusal sentences).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  BOOKING_REFUSALS,
  bookingCode,
  bookingHandedOverAt,
  bookingReadCause,
  bookingRefusal,
  bookingReview,
  bookingValue,
  bookingNotices,
  bookedRoleFacts,
  resolveInterval,
  resolveWhen,
  shownInterval,
  statableMove,
  whenWords,
  type LiveBookings,
} from '../../apps/web/src/booking-task.js';
import {
  taskConditionsHold,
  type CompositionData,
} from '../../apps/web/src/surface-composition.js';
import {
  BOOKING_USAGE_BINDING,
  BOOKING_USAGE_CAPABILITY,
  normalizeApplicationPackage,
  type SurfaceComposition,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  bookingRoleFigures,
  bookingRoleFigureId,
} from '../../packages/canonical-model/src/booking-facts-source.js';
import { validateSurfaceCompositions } from '../../packages/canonical-model/src/surface-composition.js';
import { SemanticQueryPolicyDeniedError } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  BookingSlotPatch,
  draftBookingSlotTasks,
  slotRevision,
} from '../../packages/customization/src/booking-slot.js';
import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  compileInSandbox,
  draftBookableResource,
  draftBookingSlot,
  serializeRelease,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const ent = (local: string) => `${NS}:entity.custom_${local}`;
const authoredPath = resolve('apps/web/release/app.authored.json');
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Row;
const tip = parseCompiledApplication(
  readCompiledRelease(resolve('apps/web/release/app.compiled')) as unknown,
).application;
const acknowledgement = readUnboundPermissionAcknowledgementFor(
  authoredPath,
  'northstar.app:package.application',
);
const compile = (chain: readonly CustomizationPatch[]) =>
  compileInSandbox({
    acknowledgement,
    base,
    chain,
    tip: serializeRelease(tip),
  });

const named = (label: string, fields: unknown[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
function authored(chain: readonly CustomizationPatch[]) {
  const result = applyCustomizationPatches(base, chain);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return (result as { authored: Row }).authored;
}
function roleChain(
  types: readonly string[],
  owner: string,
  roles: readonly (readonly [resource: string, role: string, label: string])[],
) {
  const chain = types.map((t) => named(t)) as unknown as CustomizationPatch[];
  const done: CustomizationPatch[] = [...chain];
  const resources = new Map<string, CustomizationPatch>();
  for (const [resource, role, label] of roles) {
    if (!resources.has(resource)) {
      const declared = draftBookableResource(
        bookableResourceTargets(authored(done) as never),
        {
          kind: 'declareBookableResource',
          bookableResource: { action: 'declare', entityId: ent(resource) },
        },
      );
      resources.set(resource, declared);
      done.push(declared);
    }
    const a = authored(done) as never;
    done.push(
      draftBookingSlot(
        bookableResourceTargets(a),
        bookingOwnerTargets(a),
        {
          kind: 'declareBookingSlot',
          bookingSlot: {
            action: 'declare',
            ownerEntityId: ent(owner),
            resourceEntityId: ent(resource),
            role,
            roleLabel: label,
          },
        },
        [...resources.values()],
      ),
    );
  }
  return done;
}
const rental = roleChain(['Equipment', 'Rental order'], 'rental_order', [
  ['equipment', 'equipment', 'Equipment'],
]);
const pageOf = (d: Row, owner: string) =>
  (d.surfaces as Row[]).find(
    (s) => s.surfaceId === `${NS}:surface.custom_${owner}_detail`,
  )!.composition as SurfaceComposition | undefined;
const SLOT = `${NS}:slot.custom_rental_order_equipment`;
test('APP-QUALITY-1: booking role figures use the actual company-scoped unit and ordinary authoring', () => {
  const design = authored(rental);
  const figures = bookingRoleFigures(design).filter(
    (figure) => figure.ofTypeId === ent('rental_order'),
  );
  assert.equal(figures.length, 1);
  const figure = figures[0]!;
  assert.equal(figure.figureId, bookingRoleFigureId(SLOT));
  assert.equal(figure.known, 'shown');
  assert.equal(figure.label, 'Equipment');
  assert.equal(figure.rests?.readQueryIds?.length, 2);
  const list = (design.surfaces as Row[]).find(
    (s) => s.surfaceId === `${NS}:surface.custom_rental_order_list`,
  );
  assert.ok(list);
  const title = ((list.list as Row).columns as Row[]).find(
    (column) => column.role === 'title',
  );
  assert.ok(title);
  const result = applyCustomizationPatches(design, [
    {
      kind: 'saveListView',
      surface: list.surfaceId,
      label: 'Unit status',
      columns: [String(title.columnId), figure.figureId],
      sort: [],
      filters: [],
    } as CustomizationPatch,
  ]);
  assert.equal(result.status, 'applied', JSON.stringify(result));
});
const tasksOf = (composition: SurfaceComposition | undefined) =>
  (composition?.actions ?? []).filter((a) =>
    String(a.actionId).startsWith(
      `${NS}:action.custom_rental_order_equipment_`,
    ),
  );

test('bookings query permission is the minted read, distinct from the owner read', () => {
  const d = authored(rental);
  const query = (d.queries as Row[]).find(
    (q) => q.queryId === `${NS}:query.custom_rental_order_bookings`,
  )!;
  const owner = (d.queries as Row[]).find(
    (q) => q.queryId === `${NS}:query.custom_rental_order_get`,
  )!;
  const permission = (query.permission as Row).targetId;
  assert.equal(
    permission,
    `${NS}:permission.custom_rental_order_bookings`,
    'the bookings read is served under another permission',
  );
  assert.notEqual(
    permission,
    (owner.permission as Row).targetId,
    'the bookings read shares the owner read permission',
  );
  const minted = (d.permissions as Row[]).find(
    (p) => p.permissionId === permission,
  )!;
  assert.equal(minted.action, 'read');
  assert.equal((minted.resource as Row).targetId, ent('rental_order'));
  assert.equal(minted.label, 'See Rental order bookings');
  assert.equal(query.tier, 'q2');
  assert.deepEqual(query.readModel, {
    capability: {
      kind: 'capabilityReference',
      targetId: BOOKING_USAGE_CAPABILITY,
      schemaVersion: 'v6',
    },
    binding: BOOKING_USAGE_BINDING,
    queries: {
      owner: {
        kind: 'queryReference',
        targetId: `${NS}:query.custom_rental_order_get`,
        schemaVersion: 'v6',
      },
    },
    resultFields: { usage: `${NS}:metric.custom_rental_order_bookings` },
  });
});

test('record page offers Hold Task, no bare Hold command', () => {
  const d = authored(rental);
  const tasks = tasksOf(pageOf(d, 'rental_order'));
  assert.deepEqual(
    tasks.map((t) => t.label),
    ['Hold Equipment', 'Confirm Equipment', 'Cancel Equipment'],
  );
  const hold = tasks[0]!;
  assert.deepEqual(
    hold.inputs.map((i) => [i.label, i.type, i.required]),
    [
      ['When', 'interval', true],
      ['Which Equipment', 'reference', true],
    ],
  );
  assert.deepEqual(
    hold.steps[0]!.bindings.map((b) => b.path.join('.')).sort(),
    [
      'arguments.interval',
      'arguments.quantity',
      'arguments.resourceId',
      'expectedRevision',
      'recordId',
    ],
  );
  // Confirm and Cancel take the booking from the bookings read, never typed.
  for (const t of tasks.slice(1))
    for (const path of ['bookingId', 'bookingRevision'])
      assert.equal(
        t.steps[0]!.bindings.find((b) => b.path[1] === path)?.value.source,
        'booking',
      );
  // DEFECT 2's skip is permanent: no Task is a bare command of the page.
  const model = normalizeApplicationPackage(
    d,
  ) as VersionedNormalizedApplicationPackage;
  validateSurfaceCompositions(model);
});

test('a booking value names an active slot of the page’s record type', () => {
  const d = structuredClone(authored(rental));
  const confirm = tasksOf(pageOf(d, 'rental_order'))[1]!;
  (confirm.conditions[0]!.value as { slotId: string }).slotId =
    `${NS}:slot.custom_rental_order_missing`;
  assert.throws(
    () =>
      validateSurfaceCompositions(
        normalizeApplicationPackage(d) as VersionedNormalizedApplicationPackage,
      ),
    /CANON_SCHEMA_INVALID/u,
  );
});

test('a Task whose booking values name two roles, or not the role of its first step, is refused', () => {
  const d = structuredClone(
    authored(
      roleChain(['Van', 'Installer', 'Service visit'], 'service_visit', [
        ['van', 'van', 'Van'],
        ['installer', 'installer_1', 'First installer'],
      ]),
    ),
  );
  const tasksIn = (model: Row) =>
    (pageOf(model, 'service_visit')?.actions ?? []).filter((a) =>
      /_(van|installer_1)_(hold|confirm|cancel)$/u.test(String(a.actionId)),
    );
  const tasks = tasksIn(d);
  const slotOf = (task: (typeof tasks)[number]) =>
    (task.conditions[0]!.value as { slotId: string }).slotId;
  const van = tasks[1]!;
  const installer = tasks[4]!;
  assert.equal(tasks.length, 6);
  assert.notEqual(slotOf(van), slotOf(installer));
  const refuses = (model: Row) => {
    let thrown: unknown;
    try {
      validateSurfaceCompositions(
        normalizeApplicationPackage(
          model,
        ) as VersionedNormalizedApplicationPackage,
      );
    } catch (error) {
      thrown = error;
    }
    assert.ok(
      thrown,
      'a Task that books one role while reading another was accepted',
    );
    assert.match(
      JSON.stringify((thrown as { diagnostics?: unknown }).diagnostics),
      /reads the bookings of one role, the role its first step books/u,
    );
  };
  // One role on the condition, another on the step's binding.
  const mixed = structuredClone(d);
  const mixedVan = tasksIn(mixed)[1]!;
  (mixedVan.conditions[0]!.value as { slotId: string }).slotId =
    slotOf(installer);
  refuses(mixed);
  // Every booking value names the other role than the step's operation.
  const other = structuredClone(d);
  const otherVan = tasksIn(other)[1]!;
  for (const value of [
    ...otherVan.conditions.map((c) => c.value),
    ...otherVan.steps.flatMap((s) => s.bindings.map((b) => b.value)),
  ])
    if (value.source === 'booking')
      (value as { slotId: string }).slotId = slotOf(installer);
  refuses(other);
});

test('tasks per role for rental, repair, distribution, logistics, handyman; labels follow renamed roles', () => {
  const cases = [
    roleChain(['Excavator', 'Hire'], 'hire', [
      ['excavator', 'unit', 'Excavator'],
    ]),
    roleChain(['Bay', 'Repair job'], 'repair_job', [
      ['bay', 'bay', 'Workshop bay'],
    ]),
    roleChain(['Dock', 'Shipment'], 'shipment', [
      ['dock', 'dock', 'Loading dock'],
    ]),
    roleChain(['Truck', 'Trip'], 'trip', [['truck', 'truck', 'Truck']]),
    roleChain(['Van', 'Installer', 'Service visit'], 'service_visit', [
      ['van', 'van', 'Van'],
      ['installer', 'installer_1', 'First installer'],
      ['installer', 'installer_2', 'Second installer'],
    ]),
  ];
  const labels = cases.map((chain) => {
    const owner = (
      chain.at(-1) as { choices: { owner: { entityId: string } } }
    ).choices.owner.entityId.split('custom_')[1]!;
    return (pageOf(authored(chain), owner)!.actions as Row[]).map(
      (a) => a.label,
    );
  });
  assert.deepEqual(labels, [
    ['Hold Excavator', 'Confirm Excavator', 'Cancel Excavator'],
    ['Hold Workshop bay', 'Confirm Workshop bay', 'Cancel Workshop bay'],
    ['Hold Loading dock', 'Confirm Loading dock', 'Cancel Loading dock'],
    ['Hold Truck', 'Confirm Truck', 'Cancel Truck'],
    [
      'Hold Van',
      'Confirm Van',
      'Cancel Van',
      'Hold First installer',
      'Confirm First installer',
      'Cancel First installer',
      'Hold Second installer',
      'Confirm Second installer',
      'Cancel Second installer',
    ],
  ]);
  // Three roles share one bookings read on the owner.
  const visit = authored(cases[4]!);
  assert.equal(
    (visit.queries as Row[]).filter((q) =>
      String(q.queryId).endsWith('custom_service_visit_bookings'),
    ).length,
    1,
  );
});

test('a booking.slot/v1 chain recorded on base 79fdcdac3 replays to the digest generated there', () => {
  const recorded = JSON.parse(
    readFileSync(
      resolve('test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json'),
      'utf8',
    ),
  ) as { base: string; digest: string; chain: CustomizationPatch[] };
  assert.equal(recorded.base, '79fdcdac3');
  const slot = recorded.chain.at(-1) as { choices: Row; slotRevision: string };
  assert.equal('taskIds' in slot.choices, false, 'not a v1 patch');
  const canonical = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(canonical)
      : value && typeof value === 'object'
        ? Object.fromEntries(
            Object.keys(value)
              .sort()
              .map((key) => [key, canonical((value as Row)[key])]),
          )
        : value;
  assert.equal(
    createHash('sha256')
      .update(JSON.stringify(canonical(authored(recorded.chain))))
      .digest('hex'),
    recorded.digest,
    'the authored package of a v1 chain moved from what base generated',
  );
});

test('a booking.slot/v2 chain recorded on base 79fdcdac3 replays to its own bytes and revision', () => {
  const recorded = JSON.parse(
    readFileSync(
      resolve('test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json'),
      'utf8',
    ),
  ) as { base: string; digest: string; chain: CustomizationPatch[] };
  assert.equal(recorded.base, '79fdcdac3');
  const slot = recorded.chain.at(-1) as {
    slotId: string;
    choices: Row;
    slotRevision: string;
  };
  assert.ok('taskIds' in slot.choices && 'bookings' in slot.choices);
  assert.equal(
    'changeInterval' in (slot.choices.operationIds as Row),
    false,
    'not a v2 patch',
  );
  // The revision recorded in the fixture is the one the v2 domain derives.
  assert.equal(
    slot.slotRevision,
    'northstar.app:revision.bs_9bd18c82078ebf7ce985a0c17556770125205f53f22d1123398d96f161867009',
  );
  assert.equal(
    slotRevision(slot.slotId, slot.choices as never),
    slot.slotRevision,
  );
  const canonical = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(canonical)
      : value && typeof value === 'object'
        ? Object.fromEntries(
            Object.keys(value)
              .sort()
              .map((key) => [key, canonical((value as Row)[key])]),
          )
        : value;
  assert.equal(
    createHash('sha256')
      .update(JSON.stringify(canonical(authored(recorded.chain))))
      .digest('hex'),
    recorded.digest,
    'the authored package of a v2 chain moved from what was recorded',
  );
});

test('a booking.slot/v1 patch replays to its bytes with no Tasks; addBookingSlotTasks adds them', async () => {
  const v2 = rental.at(-1) as Extract<
    CustomizationPatch,
    { kind: 'declareBookingSlot' }
  >;
  const choices: Record<string, unknown> = { ...v2.choices };
  delete choices.taskIds;
  delete choices.bookings;
  // BOOKING-SLOT-2: the drafter records booking.slot/v3 (Change hours); a
  // v1 role had Hold, Confirm and Cancel only.
  choices.operationIds = Object.fromEntries(
    Object.entries(choices.operationIds as Record<string, string>).filter(
      ([verb]) => verb !== 'changeInterval',
    ),
  );
  const v1 = BookingSlotPatch.parse({
    ...v2,
    choices,
    slotRevision: slotRevision(v2.slotId, choices as never),
  });
  assert.notEqual(v1.slotRevision, v2.slotRevision);
  const withoutTasks = authored([...rental.slice(0, -1), v1]);
  assert.deepEqual(tasksOf(pageOf(withoutTasks, 'rental_order')), []);
  assert.equal(
    (withoutTasks.queries as Row[]).some((q) =>
      String(q.queryId).endsWith('_bookings'),
    ),
    false,
  );
  const add = draftBookingSlotTasks([v1], {
    kind: 'addBookingSlotTasks',
    bookingSlotTasks: { action: 'add', slotId: v1.slotId },
  });
  const chain = [...rental.slice(0, -1), v1, add];
  const after = authored(chain);
  assert.deepEqual(
    tasksOf(pageOf(after, 'rental_order')).map((t) => t.label),
    ['Hold Equipment', 'Confirm Equipment', 'Cancel Equipment'],
  );
  // The same Tasks and read as a v2 role writes.
  assert.deepEqual(
    tasksOf(pageOf(after, 'rental_order')),
    tasksOf(pageOf(authored(rental), 'rental_order')),
  );
  const compiled = await compile(chain);
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 1500),
  );
});

const lifecycleOn = (entity: string) =>
  ({
    kind: 'declareLifecycle',
    entity,
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'Reserved' }],
    transitions: [{ from: 'Draft', label: 'Reserve', to: 'Reserved' }],
  }) as unknown as CustomizationPatch;

test('lifecycle on the owner type compiles', async () => {
  // Role first, then a lifecycle on the owner; and the lifecycle first.
  const after = [...rental, lifecycleOn(ent('rental_order'))];
  const types = rental.slice(0, 2);
  const first = roleChain(['Equipment', 'Rental order'], 'rental_order', [
    ['equipment', 'equipment', 'Equipment'],
  ]).slice(2);
  const before = [...types, lifecycleOn(ent('rental_order')), ...first];
  for (const chain of [after, before]) {
    const d = authored(chain);
    // Only plain q0 reads grow a state column; the bookings read is skipped.
    const bookings = (d.queries as Row[]).find(
      (q) => q.queryId === `${NS}:query.custom_rental_order_bookings`,
    )!;
    assert.ok(bookings.readModel);
    const compiled = await compile(chain);
    assert.equal(
      compiled.status,
      'compiled',
      JSON.stringify(compiled).slice(0, 1500),
    );
  }
});

// ---- the generic Task pieces ----

const live = (
  state: 'hold' | 'confirmed' | 'inUse',
  title: string | null = 'U-7',
  groupId: string | null = null,
): LiveBookings => ({
  status: 'ready',
  zone: 'Europe/Berlin',
  slots: new Map([
    [
      SLOT,
      {
        bookingId: 'b-1',
        revision: 1,
        slotId: SLOT,
        groupId,
        state,
        agreed: {
          start: '2031-03-04T08:00:00+00:00',
          end: '2031-03-04T11:00:00+00:00',
        },
        resourceId: title ? 'r-7' : null,
        deadline: '2031-03-04T07:15:00+00:00',
      },
    ],
  ]),
  titles: new Map(title ? [['b-1', title]] : []),
});
const none: LiveBookings = {
  status: 'ready',
  zone: 'Europe/Berlin',
  slots: new Map(),
  titles: new Map(),
};
test('APP-QUALITY-1: booking role facts distinguish assignment, withheld name, kind, group and history', () => {
  const roles = new Map([[SLOT, 'Equipment']]);
  const ready = (b: LiveBookings) => {
    assert.equal(b.status, 'ready');
    return b as Extract<LiveBookings, { status: 'ready' }>;
  };
  assert.deepEqual(bookedRoleFacts(roles, ready(none)), [
    { label: 'Equipment', state: 'Unassigned' },
  ]);
  for (const [state, word] of [
    ['hold', 'Held'],
    ['confirmed', 'Booked'],
    ['inUse', 'In use'],
  ] as const)
    assert.deepEqual(bookedRoleFacts(roles, ready(live(state))), [
      { label: 'Equipment', name: 'U-7', state: word },
    ]);
  assert.deepEqual(bookedRoleFacts(roles, ready(live('confirmed', null))), [
    { label: 'Equipment', state: 'Booked · Name not shown' },
  ]);
  for (const [stage, word] of [
    ['hold', 'Held'],
    ['confirmed', 'Booked'],
    ['inUse', 'In use'],
  ] as const) {
    assert.deepEqual(bookedRoleFacts(roles, ready(live(stage, 'U-7', 'g'))), [
      { label: 'Equipment', state: `${word} in a group` },
    ]);
    assert.deepEqual(
      bookedRoleFacts(roles, ready(live(stage)), new Set([SLOT])),
      [
        {
          label: 'Equipment',
          name: 'U-7',
          state: `${word} · 1 requested by kind`,
        },
      ],
    );
  }
  const previous = ready(live('confirmed'));
  assert.deepEqual(
    bookedRoleFacts(roles, {
      ...ready(none),
      titles: previous.titles,
      lapsed: { slots: previous.slots, actionIds: new Set() },
    }),
    [{ label: 'Equipment', name: 'U-7', state: 'Previous booking lapsed' }],
  );
  const returned: Extract<LiveBookings, { status: 'ready' }> = {
    ...ready(none),
    titles: new Map([['b-1', 'U-7']]),
    recorded: [
      {
        slotId: SLOT,
        bookingId: 'b-1',
        revision: 4,
        state: 'returned',
        resourceId: 'r-7',
        evidenceId: 'e-1',
        evidenceRevision: 2,
        handedOver: '2031-03-04T08:00:00.000Z',
        returned: '2031-03-04T11:00:00.000Z',
        exchanged: false,
        pressed: null,
        stop: null,
        paused: 0,
        others: [],
        agreed: {
          start: '2031-03-04T08:00:00.000Z',
          end: '2031-03-04T11:00:00.000Z',
        },
      },
    ],
  };
  assert.deepEqual(bookedRoleFacts(roles, returned), [
    { label: 'Equipment', name: 'U-7', state: 'Returned' },
  ]);
  assert.deepEqual(
    bookedRoleFacts(roles, {
      ...returned,
      recorded: [{ ...returned.recorded![0]!, exchanged: true }],
    }),
    [{ label: 'Equipment', state: 'Returned' }],
  );
});

function pageData(bookings: LiveBookings | undefined): CompositionData {
  return {
    record: { recordId: 'o-1', revision: 3, values: {} } as never,
    fields: { record: {} as never, cells: {} },
    fieldsFailed: false,
    children: [],
    selections: {},
    selected: null,
    selectedDatasetId: null,
    url: '/',
    scope: 'c-1',
    offeredActionIds: new Set(),
    ...(bookings ? { bookings } : {}),
  };
}
const offered = (bookings: LiveBookings | undefined) =>
  tasksOf(pageOf(authored(rental), 'rental_order'))
    .filter((t) => taskConditionsHold(t, pageData(bookings)))
    .map((t) => t.label);

test('without the bookings read no Hold, Book, Confirm or Cancel is offered and the page says so, with the sentence for its cause', () => {
  assert.deepEqual(offered(none), ['Hold Equipment']);
  assert.deepEqual(offered(live('hold')), [
    'Confirm Equipment',
    'Cancel Equipment',
  ]);
  assert.deepEqual(offered(live('confirmed')), ['Cancel Equipment']);
  assert.deepEqual(offered(live('inUse')), []);
  assert.deepEqual(offered(live('hold', 'U-7', 'g-1')), []);
  const composition = pageOf(authored(rental), 'rental_order')!;
  for (const [cause, sentence] of [
    ['permission', "You cannot see this Rental order's bookings."],
    [
      'usageLimit',
      'This Rental order has more booking records than can be shown here, so booking is switched off on this page. Ask your administrator.',
    ],
    [
      'failed',
      "This Rental order's bookings could not be read just now. Try again.",
    ],
  ] as const) {
    const unavailable: LiveBookings = { status: 'unavailable', cause };
    assert.deepEqual(
      offered(unavailable),
      [],
      'an unreadable bookings read offered a booking Task',
    );
    assert.ok(
      bookingNotices({} as never, composition, unavailable, 'Rental order')
        .map((n) => n.sentence)
        .includes(sentence),
      cause,
    );
  }
  // A page that never read the bookings offers none either.
  assert.deepEqual(offered(undefined), []);
});

test('a usage-limit answer says so and not "You cannot see"', () => {
  const cause = bookingReadCause(new Error('booking.usageLimit'));
  assert.equal(cause, 'usageLimit');
  const page = bookingNotices(
    {} as never,
    pageOf(authored(rental), 'rental_order')!,
    { status: 'unavailable', cause },
    'Rental order',
  )
    .map((n) => n.sentence)
    .join(' ');
  assert.match(page, /more booking records than can be shown here/u);
  assert.doesNotMatch(page, /You cannot see/u);
  assert.equal(
    bookingReadCause(
      new SemanticQueryPolicyDeniedError(`${NS}:query.x`, {
        release: { releaseId: 'r', contentHash: 'h' },
      } as never),
    ),
    'permission',
  );
  assert.equal(bookingReadCause(new Error('connection reset')), 'failed');
});

test('confirm review without a readable unit title does not render', () => {
  const shown = bookingReview(live('hold'), SLOT, 'Equipment');
  assert.ok('unit' in shown);
  assert.deepEqual(
    [shown.unit, shown.hours, shown.held],
    ['U-7', '2031-03-04 09:00 – 2031-03-04 12:00', 'held until 08:15'],
  );
  assert.equal(shown.deadline, '2031-03-04T07:15:00+00:00');
  const hidden = bookingReview(live('hold', null), SLOT, 'Equipment');
  assert.deepEqual(
    hidden,
    {
      refusal:
        'You cannot see which Equipment this booking holds, so it cannot be confirmed here.',
    },
    'a booking was offered for confirmation without its unit',
  );
  for (const [operation, word] of [
    ['start', 'handed over'],
    ['return', 'returned'],
  ] as const)
    assert.equal(
      (
        bookingReview(live('hold', null), SLOT, 'Equipment', operation) as {
          refusal: string;
        }
      ).refusal,
      `You cannot see which Equipment this booking holds, so it cannot be ${word} here.`,
    );
  assert.throws(() => bookingValue(live('hold', null), SLOT, 'resource'));
});

test('daylight-saving overlap asks which offset', () => {
  // 02:30 happens twice in Berlin on 26 Oct 2031.
  const asked = resolveInterval(
    {
      start: '2031-10-26T02:30',
      end: '2031-10-26T05:00',
      startOffset: '',
      endOffset: '',
    },
    'Europe/Berlin',
  );
  assert.equal(asked.kind, 'problem', 'an overlap was resolved silently');
  assert.ok(asked.kind === 'problem');
  assert.match(asked.problem, /^Which 02:30\?/u);
  assert.deepEqual(asked.offsets.start, [7200, 3600]);
  const chosen = resolveInterval(
    {
      start: '2031-10-26T02:30',
      end: '2031-10-26T05:00',
      startOffset: '3600',
      endOffset: '',
    },
    'Europe/Berlin',
  );
  assert.deepEqual(chosen, {
    kind: 'value',
    value: JSON.stringify({
      kind: 'time',
      start: '2031-10-26T02:30',
      end: '2031-10-26T05:00',
      startOffsetSeconds: 3600,
    }),
  });
  assert.equal(
    shownInterval(chosen.kind === 'value' ? chosen.value : '', 'Europe/Berlin'),
    '2031-10-26 02:30 (UTC+01:00) – 2031-10-26 05:00 (Europe/Berlin)',
  );
  // A gap is named; End must follow Start; an ordinary day needs no offset.
  const gap = resolveInterval(
    {
      start: '2031-03-30T02:30',
      end: '2031-03-30T05:00',
      startOffset: '',
      endOffset: '',
    },
    'Europe/Berlin',
  );
  assert.ok(
    gap.kind === 'problem' &&
      /02:30 does not exist on that day in Europe\/Berlin/u.test(gap.problem),
  );
  const backwards = resolveInterval(
    {
      start: '2031-03-04T12:00',
      end: '2031-03-04T09:00',
      startOffset: '',
      endOffset: '',
    },
    'Europe/Berlin',
  );
  assert.ok(
    backwards.kind === 'problem' &&
      backwards.problem === 'End must be after Start.',
  );
  assert.deepEqual(
    resolveInterval(
      {
        start: '2031-03-04T09:00',
        end: '2031-03-04T12:00',
        startOffset: '',
        endOffset: '',
      },
      'Europe/Berlin',
    ),
    {
      kind: 'value',
      value:
        '{"kind":"time","start":"2031-03-04T09:00","end":"2031-03-04T12:00"}',
    },
  );
});

const words = {
  unit: 'U-7',
  owner: 'Rental order',
  role: 'Equipment',
  zone: 'Europe/Berlin',
  pinnedDeadline: '2031-03-04T07:15:00+00:00',
  verb: 'confirm',
};

test('every booking refusal has a plain sentence', () => {
  const codes = [
    ...Object.keys(BOOKING_REFUSALS),
    'booking.closed',
    'booking.endpointUnavailable',
  ];
  for (const code of codes)
    for (const operation of ['hold', 'confirm', 'cancel']) {
      const refusal = bookingRefusal(code, operation, words, Date.now());
      assert.ok(refusal, code);
      assert.doesNotMatch(refusal.sentence, /booking\.[A-Za-z]|\{|\}/u, code);
    }
  // Confirm after expiry says the hold ran out (the deadline pinned at review).
  assert.equal(
    bookingRefusal(
      'booking.closed',
      'confirm',
      words,
      Date.parse('2031-03-04T07:16:00Z'),
    )?.sentence,
    'The hold on U-7 ran out at 08:15. Hold it again.',
  );
  assert.equal(
    bookingRefusal(
      'booking.closed',
      'confirm',
      words,
      Date.parse('2031-03-04T07:00:00Z'),
    )?.sentence,
    'This booking was already closed by someone else. Nothing was changed.',
  );
  // Another order's booking (BOOKING-SLOT-1 test P's answer) has its own sentence.
  assert.equal(
    bookingRefusal('booking.endpointUnavailable', 'cancel', words, 0)?.sentence,
    "This booking is not this Rental order's, or it can no longer be found. Nothing was changed; reload the Rental order.",
  );
  assert.equal(
    bookingRefusal('booking.noLongerAvailable', 'hold', words, 0)
      ?.returnsToEntry,
    true,
  );
  assert.equal(
    bookingCode(
      Object.assign(new Error('wrapped'), {
        cause: new Error('booking.closed'),
      }),
    ),
    'booking.closed',
  );
});

test('a moved start on a handed-over booking names the hand-over (BOOKING-START-GUARD-1)', () => {
  const refusal = Object.assign(new Error('booking.startHandedOver'), {
    handedOverAt: '2031-03-04T08:30:00.000Z',
  });
  const at = bookingHandedOverAt(
    Object.assign(new Error('wrapped'), { cause: refusal }),
  );
  assert.equal(at, '2031-03-04T08:30:00.000Z');
  assert.equal(
    bookingRefusal(
      bookingCode(refusal)!,
      'changeInterval',
      { ...words, handedOverAt: at },
      0,
    )?.sentence,
    'This booking was handed over on 2031-03-04 09:30; its start can no longer change. To change when it actually went out, correct the hand-over.',
  );
  // Without the instant (the database's refusal alone) the sentence stands.
  assert.equal(
    bookingRefusal('booking.startHandedOver', 'changeInterval', words, 0)
      ?.sentence,
    'This booking was handed over; its start can no longer change. To change when it actually went out, correct the hand-over.',
  );
  assert.equal(bookingHandedOverAt(new Error('booking.closed')), null);
});

test("a non-booking Task's refused step keeps 'Retry same request'", () => {
  // T6 reads only booking codes with a sentence; every other refusal keeps
  // the Task's ordinary refusal and its retry (surface-composition.ts).
  assert.equal(
    bookingCode(new Error('SEMANTIC_OPERATION_INPUT_INVALID')),
    null,
  );
  assert.equal(bookingCode(new Error('stock.insufficient')), null);
  assert.equal(bookingRefusal('booking.somethingNew', 'hold', words, 0), null);
  const source = readFileSync('apps/web/src/surface-composition.ts', 'utf8');
  assert.match(source, /value="retry">Retry same request<\/button>/u);
});

test('BOOKING-TIMES-1: a stated time is one instant of the business zone, read back from that instant', () => {
  const zone = 'Europe/Berlin';
  const at = resolveWhen('2031-03-04T09:00', '', zone);
  assert.deepEqual(at, { kind: 'value', instant: '2031-03-04T08:00:00.000Z' });
  assert.equal(
    whenWords('start', '2031-03-04T08:00:00.000Z', zone),
    'Handed over on Tuesday 4 March 2031 at 09:00 (Europe/Berlin).',
  );
  // 02:30 happens twice on 26 October 2031: asked, never guessed, and the
  // confirmation says which one was chosen.
  const twice = resolveWhen('2031-10-26T02:30', '', zone);
  assert.ok(twice.kind === 'problem');
  assert.match(twice.problem, /^Which 02:30\?/u);
  for (const [offset, instant, label] of [
    ['7200', '2031-10-26T00:30:00.000Z', 'UTC+02:00'],
    ['3600', '2031-10-26T01:30:00.000Z', 'UTC+01:00'],
  ] as const) {
    assert.deepEqual(resolveWhen('2031-10-26T02:30', offset, zone), {
      kind: 'value',
      instant,
    });
    assert.equal(
      whenWords('return', instant, zone),
      `Came back on Sunday 26 October 2031 at 02:30 ${label} (Europe/Berlin).`,
    );
  }
  // An offset left over from such a time does not move another one.
  assert.deepEqual(resolveWhen('2031-03-04T09:00', '7200', zone), at);
  const gap = resolveWhen('2031-03-30T02:30', '', zone);
  assert.ok(gap.kind === 'problem' && /does not exist/u.test(gap.problem));
  assert.equal(resolveWhen('soon', '', zone).kind, 'problem');
  assert.equal(resolveWhen('2031-03-04T09:00', '', null).kind, 'problem');
  assert.deepEqual(resolveWhen('', '', zone), { kind: 'empty' });
  assert.equal(
    whenWords('return', null, zone),
    'Came back at the moment this is confirmed.',
  );
});

test('BOOKING-TIMES-1: the time is asked only where it is sent whole and shown back', () => {
  const booking = {
    bindingVersion: 'booking.fulfilment/v1',
    kind: 'unit',
    operation: 'start',
  };
  const step = {
    stepId: 'one',
    operation: { targetId: 'x:operation.out' },
    bindings: [
      {
        path: ['arguments', 'reason'],
        value: { source: 'input', inputId: 'x:input.note' },
      },
    ],
  };
  const asked = (over: Row = {}, bound: Row = {}) =>
    statableMove({ steps: [step], ...over } as never, { ...booking, ...bound });
  assert.deepEqual(asked(), {
    stepId: 'one',
    operation: 'start',
    noteInputId: 'x:input.note',
  });
  assert.equal(
    asked({}, { operation: 'return', kind: 'pool' })?.operation,
    'return',
  );
  const timed = {
    path: ['arguments', 'effectiveAt'],
    value: { source: 'input', inputId: 'x:input.at' },
  };
  for (const [over, bound] of [
    [{ steps: [step, step] }],
    [{ steps: [{ ...step, each: 'lines' }] }],
    [{ steps: [{ ...step, bindings: [] }] }],
    [{ steps: [{ ...step, bindings: [...step.bindings, timed] }] }],
    [{ presentation: { task: {} } }],
    [{}, { kind: 'class' }],
    [{}, { operation: 'swap' }],
    [{}, { bindingVersion: 'booking.kit/v1' }],
  ] as const)
    assert.equal(asked(over, bound), null, JSON.stringify([over, bound]));
});

test('BOOKING-TIMES-1: only a refusal of a stated time returns to the field', () => {
  const words = {
    unit: 'U-7',
    owner: 'visit',
    role: 'Van',
    zone: null,
    pinnedDeadline: null,
    verb: 'return',
  };
  const of = (code: string, stated: boolean) =>
    bookingRefusal(code, 'return', { ...words, stated }, 0)!;
  for (const code of [
    'booking.effectiveTimeOutsideBound',
    'booking.inconsistentTimeline',
    'booking.historicalOverlap',
    'booking.stockPeriodClosed',
    'booking.stockShortThen',
    'booking.stockFollowedLater',
    'booking.beforeBooksStart',
    'booking.invalidEffectiveTime',
    'booking.invalidStart',
  ]) {
    assert.ok(of(code, true).besideTime, code);
    assert.ok(of(code, true).returnsToEntry, code);
    assert.equal(of(code, false).besideTime, undefined, code);
    assert.equal(of(code, false).returnsToEntry, false, code);
  }
  assert.equal(of('booking.capacityTaken', true).besideTime, undefined);
});

test('WORDS-PLAIN: a hand-over at another hour names the hour and what comes first, only where the page read the booking', () => {
  const said = (
    more: Partial<Parameters<typeof bookingRefusal>[2]>,
  ): string | undefined =>
    bookingRefusal(
      'booking.invalidStart',
      'start',
      {
        unit: 'Lamp 3',
        owner: 'visit',
        role: 'lamp',
        zone: 'UTC',
        pinnedDeadline: null,
        verb: 'hand over',
        ...more,
      },
      Date.now(),
    )?.sentence;
  const booked = {
    from: '2030-05-02T09:00:00Z',
    until: '2030-05-03T09:00:00Z',
    confirmed: true,
  };
  assert.equal(
    said({ booked, startsAt: '2030-05-02T08:00:00Z' }),
    'Lamp 3 is booked from 2030-05-02 09:00, so it cannot be handed over before that. Nothing was changed. To hand it over earlier, change the hours of the booking first, then hand it over.',
  );
  assert.equal(
    said({ booked, startsAt: '2030-05-03T09:00:00Z' }),
    'Lamp 3 was booked until 2030-05-03 09:00, so it cannot be handed over for those hours any more. Nothing was changed. Give it a new end where the hand-over asks for one, or book it again for the hours it is needed.',
  );
  assert.equal(
    said({ booked: { ...booked, confirmed: false } }),
    'Lamp 3 can be handed over once its booking is confirmed. Nothing was changed. Confirm it first.',
  );
  const general = said({ startsAt: '2030-05-02T08:00:00Z' })!;
  assert.match(general, /change the hours of the booking first/u);
  assert.doesNotMatch(general, /2030/u);
});
