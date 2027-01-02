/**
 * BOOKING-SLOT-1 (docs/design-notes/BOOKING-SLOT.md §10, test U): the
 * Customize members that make an owner-built record type book named records.
 * Two businesses: a rental order books one equipment unit; a handyman service
 * visit books a van and two installers (two roles on one resource type).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  BOOKING_CAPABILITY,
  BOOKING_AVAILABILITY_QUERY_READER,
  BOOKING_OPERATION_READER,
  bookingAvailabilityReaderFloor,
  bookingReaderFloor,
  canonicalize,
} from '../../packages/canonical-model/src/index.js';
import {
  applyOne,
  customPermissionBindings,
} from '../../packages/customization/src/apply.js';
import {
  BookingSlotPatch,
  draftBookingSlotTasks,
  resourceRevision,
  slotRevision,
  slotTasksRevision,
} from '../../packages/customization/src/booking-slot.js';
import { slotPeriodRevision } from '../../packages/customization/src/booking-slot-period.js';
import { slotStockRevision } from '../../packages/customization/src/booking-slot-stock.js';
import {
  slotExchangeIds,
  slotExchangeRevision,
} from '../../packages/customization/src/booking-slot-exchange.js';
import {
  slotCorrectionsIds,
  slotCorrectionsRevision,
} from '../../packages/customization/src/booking-slot-corrections.js';
import {
  slotLossesIds,
  slotLossesRevision,
} from '../../packages/customization/src/booking-slot-losses.js';
import { slotDatesRevision } from '../../packages/customization/src/booking-slot-dates.js';
import { slotMakingMember } from '../../packages/customization/src/booking-slot-making.js';
import { slotLateMember } from '../../packages/customization/src/booking-slot-late.js';
import { slotKindMember } from '../../packages/customization/src/booking-slot-kind.js';
import {
  slotPauseIds,
  slotPauseRevision,
} from '../../packages/customization/src/booking-slot-pause.js';
import {
  slotMomentsIds,
  slotMomentsRevision,
} from '../../packages/customization/src/booking-slot-moments.js';
import {
  slotStopIds,
  slotStopRevision,
} from '../../packages/customization/src/booking-slot-stop.js';
import { recordComposition } from '../../packages/customization/src/apply/editor.js';
import {
  BOOKING_SLOT_REFUSALS,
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
import { bookingRuleChain } from '../helpers/booking-rule-fixture.js';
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
const golden = JSON.parse(
  readFileSync(
    'test/fixtures/booking-slot/visit-equipment.golden.json',
    'utf8',
  ),
) as Record<
  'operations' | 'permissions' | 'queries' | 'capabilityRequirements',
  Row[]
>;

const named = (label: string, fields: unknown[] = []) => ({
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
] as unknown as CustomizationPatch[];
const handymanTypes = [
  named('Van'),
  named('Installer'),
  named('Service visit'),
] as unknown as CustomizationPatch[];

function apply(chain: readonly CustomizationPatch[]) {
  return applyCustomizationPatches(base, chain);
}
function authored(chain: readonly CustomizationPatch[]) {
  const result = apply(chain);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return (result as { authored: Row }).authored;
}
function resourceOf(
  chain: readonly CustomizationPatch[],
  entityId: string,
  holdSeconds?: number,
) {
  return draftBookableResource(
    bookableResourceTargets(authored(chain) as never),
    {
      kind: 'declareBookableResource',
      bookableResource: {
        action: 'declare',
        entityId,
        ...(holdSeconds && { holdSeconds }),
      },
    },
  );
}
function slotOf(
  chain: readonly CustomizationPatch[],
  owner: string,
  resource: string,
  role: string,
  roleLabel: string,
  prior: unknown[] = [],
  extra: Readonly<Record<string, unknown>> = {},
) {
  const a = authored(chain) as never;
  return draftBookingSlot(
    bookableResourceTargets(a),
    bookingOwnerTargets(a),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: owner,
        resourceEntityId: resource,
        role,
        roleLabel,
        ...extra,
      },
    },
    prior,
  );
}
const rentalResource = resourceOf(rentalTypes, ent('equipment'));
const rentalSlot = slotOf(
  rentalTypes,
  ent('rental_order'),
  ent('equipment'),
  'equipment',
  'Equipment',
  [rentalResource],
);
const rentalChain = [...rentalTypes, rentalResource, rentalSlot];

async function compile(chain: readonly CustomizationPatch[]) {
  return compileInSandbox({
    acknowledgement,
    base,
    chain,
    tip: serializeRelease(tip),
  });
}
const sortById = (rows: readonly Row[]) =>
  [...rows].sort((a, b) =>
    String(a.operationId).localeCompare(String(b.operationId)),
  );

test('slot operations equal the frozen visit-equipment golden', () => {
  const chain = bookingRuleChain(base);
  const [resource, slot] = chain.slice(-2) as [
    Extract<CustomizationPatch, { kind: 'declareBookableResource' }>,
    Extract<CustomizationPatch, { kind: 'declareBookingSlot' }>,
  ];
  const d = authored(chain);
  // §10 ID map, and nothing else.
  const mapped = golden.operations.map((op) => {
    const text = JSON.stringify(op)
      .replaceAll(
        'operation.custom_reserve_equipment',
        'operation.custom_visit_equipment_hold',
      )
      .replaceAll(
        'operation.custom_equipment_confirm',
        'operation.custom_visit_equipment_confirm',
      )
      .replaceAll(
        'operation.custom_equipment_cancel',
        'operation.custom_visit_equipment_cancel',
      )
      .replaceAll(
        `"${NS}:revision.custom_visit_equipment"`,
        `"${slot.slotRevision}"`,
      )
      .replaceAll(
        `"${NS}:revision.custom_equipment"`,
        `"${resource.declarationRevision}"`,
      );
    const row = JSON.parse(text) as Row;
    const verb = String((row.booking as Row).operation);
    return {
      ...row,
      label: verb[0]!.toUpperCase() + verb.slice(1) + ' Equipment',
    } as Row;
  });
  // BOOKING-SLOT-2 (§3.2): every new role also writes Change hours, the
  // golden's Confirm with only its verb, ID and label changed.
  const confirm = mapped.find(
    (op) => (op.booking as Row).operation === 'confirm',
  )!;
  mapped.push({
    ...confirm,
    operationId: `${NS}:operation.custom_visit_equipment_change_interval`,
    label: 'Change hours for Equipment',
    booking: { ...(confirm.booking as Row), operation: 'changeInterval' },
  });
  const members = (d.operations as Row[]).filter((op) => op.booking);
  assert.equal(canonicalize(sortById(members)), canonicalize(sortById(mapped)));
  // Slot, permission, query, selection and metric IDs match literally. The
  // minted permission's `label` is the one allowed change (review NOTE 4): the
  // golden keeps main's hand-written "Equipment read"; the member names it
  // "See Equipment availability" so no grant screen shows two "Equipment read".
  const allowed: Record<string, Row> = {
    [`${NS}:permission.custom_equipment_availability`]: {
      label: 'See Equipment availability',
    },
  };
  for (const [table, key] of [
    ['permissions', 'permissionId'],
    ['queries', 'queryId'],
  ] as const)
    for (const row of golden[table])
      assert.equal(
        canonicalize((d[table] as Row[]).find((r) => r[key] === row[key])),
        canonicalize({ ...row, ...allowed[String(row[key])] }),
        String(row[key]),
      );
  for (const row of golden.capabilityRequirements)
    assert.equal(
      canonicalize(
        (d.capabilityRequirements as Row[]).find(
          (r) => r.capabilityId === row.capabilityId,
        ),
      ),
      canonicalize(row),
    );
});

test('compiled floors equal fixture floors', () => {
  const members = (authored(bookingRuleChain(base)).operations as Row[]).filter(
    (op) => op.booking,
  );
  assert.equal(
    bookingReaderFloor({ operations: members }),
    BOOKING_OPERATION_READER,
  );
  assert.equal(bookingReaderFloor(golden), BOOKING_OPERATION_READER);
  assert.equal(
    bookingAvailabilityReaderFloor({ operations: members }),
    BOOKING_AVAILABILITY_QUERY_READER,
  );
  assert.equal(
    bookingAvailabilityReaderFloor(golden),
    BOOKING_AVAILABILITY_QUERY_READER,
  );
});

test('resource alone compiles; first slot mints availability', async () => {
  const alone = [...rentalTypes, rentalResource];
  // Declaring the resource writes nothing to the catalog.
  assert.equal(
    canonicalize(authored(alone)),
    canonicalize(authored(rentalTypes)),
    'declaring a resource on its own changed the catalog',
  );
  const compiledAlone = await compile(alone);
  assert.equal(
    compiledAlone.status,
    'compiled',
    JSON.stringify(compiledAlone).slice(0, 1500),
  );
  const d = authored(rentalChain);
  assert.ok(
    (d.queries as Row[]).some(
      (q) => q.queryId === `${NS}:query.custom_equipment_availability`,
    ),
    'the first slot mints the availability query',
  );
  const both = await compile(rentalChain);
  assert.equal(both.status, 'compiled', JSON.stringify(both).slice(0, 1500));
});

test('permission diff is exactly the minted IDs', () => {
  const key = (b: { permissionId: string; action: string; resource: string }) =>
    `${b.permissionId} ${b.action} ${b.resource}`;
  const before = new Set(
    customPermissionBindings(authored(rentalTypes)).map(key),
  );
  const after = customPermissionBindings(authored(rentalChain)).map(key);
  assert.deepEqual(
    after.filter((k) => !before.has(k)),
    [
      `${NS}:permission.custom_equipment_availability read ${ent('equipment')}`,
      // BOOKING-SLOT-UI §3.2.1: the owner's bookings read.
      `${NS}:permission.custom_rental_order_bookings read ${ent('rental_order')}`,
    ],
    'the role minted a permission other than the availability read',
  );
  // No existing permission changed its action or resource.
  const rows = (d: Row) =>
    new Map(
      (d.permissions as Row[]).map((p) => [p.permissionId, canonicalize(p)]),
    );
  const was = rows(authored(rentalTypes)),
    now = rows(authored(rentalChain));
  for (const [permissionId, row] of was)
    assert.equal(now.get(permissionId), row);
});

test('shared owner type refused with its entity ID', () => {
  const shared = [
    named('Truck'),
    { ...named('Pickup'), companyOwnership: 'tenantShared' },
  ] as unknown as CustomizationPatch[];
  const resource = resourceOf(shared, ent('truck'));
  // The drafter offers only company-owned owners.
  assert.throws(
    () =>
      slotOf(shared, ent('pickup'), ent('truck'), 'truck', 'Truck', [resource]),
    /company-owned/u,
  );
  // Built by hand from a company-owned twin, the member still refuses it.
  const twin = [
    named('Truck'),
    named('Pickup'),
  ] as unknown as CustomizationPatch[];
  const slot = slotOf(twin, ent('pickup'), ent('truck'), 'truck', 'Truck', [
    resource,
  ]);
  const outcome = apply([...shared, resource, slot]);
  assert.equal(
    outcome.status,
    'refused',
    'a type shared by every company was given a booking role',
  );
  const refused = outcome as { code: string; message: string };
  assert.equal(refused.code, 'CUSTOMIZE_BOOKING_SLOT_CONFLICT');
  assert.equal(
    refused.message,
    `Pickup must belong to one company to book resources; types shared by every company cannot. (${ent('pickup')})`,
  );
});

test('a later role on the same resource reuses its availability list', () => {
  const van = resourceOf(handymanTypes, ent('van'));
  const installer = resourceOf(handymanTypes, ent('installer'), 3600);
  const visit = ent('service_visit');
  const slots = [
    slotOf(handymanTypes, visit, ent('van'), 'van', 'Van', [van]),
    slotOf(
      handymanTypes,
      visit,
      ent('installer'),
      'installer_1',
      'Installer 1',
      [installer],
    ),
    slotOf(
      handymanTypes,
      visit,
      ent('installer'),
      'installer_2',
      'Installer 2',
      [installer],
    ),
  ];
  const d = authored([...handymanTypes, van, installer, ...slots]);
  const ops = (d.operations as Row[]).filter((op) => op.booking);
  // Three roles of Hold, Confirm, Cancel and (BOOKING-SLOT-2) Change hours.
  assert.equal(ops.length, 12);
  assert.deepEqual(
    [...new Set(ops.map((op) => (op.booking as Row).slotId))].sort(),
    [
      `${NS}:slot.custom_service_visit_installer_1`,
      `${NS}:slot.custom_service_visit_installer_2`,
      `${NS}:slot.custom_service_visit_van`,
    ],
  );
  for (const op of ops)
    assert.equal(
      (op.booking as Row).holdSeconds,
      (op.booking as Row).resourceEntity === ent('installer') ? 3600 : 900,
    );
  assert.equal(
    (d.queries as Row[]).filter(
      (q) => q.queryId === `${NS}:query.custom_installer_availability`,
    ).length,
    1,
  );
});

test('field added between two roles: the later role still books the resource', async () => {
  // Review DEFECT 1: a field added to Equipment grows its detail query, never
  // the availability list the first role minted.
  const order = ent('rental_order'),
    equipment = ent('equipment');
  const serial = {
    kind: 'addField',
    entity: equipment,
    field: { label: 'Serial number', type: 'text' },
  } as unknown as CustomizationPatch;
  const before = [...rentalChain, serial];
  const spare = slotOf(before, order, equipment, 'spare', 'Spare unit', [
    rentalResource,
  ]);
  const chain = [...before, spare];
  const outcome = apply(chain);
  assert.equal(
    outcome.status,
    'applied',
    'a field added to the resource blocked a later role: ' +
      JSON.stringify(outcome),
  );
  const d = (outcome as { authored: Row }).authored;
  assert.equal(
    (d.operations as Row[]).filter(
      (op) =>
        (op.booking as Row | undefined)?.slotId ===
        `${NS}:slot.custom_rental_order_spare`,
    ).length,
    4, // Hold, Confirm, Cancel and (BOOKING-SLOT-2) Change hours
  );
  // The list is unchanged: the new field is not in it in this slice.
  const list = (x: Row) =>
    (x.queries as Row[]).find(
      (q) => q.queryId === `${NS}:query.custom_equipment_availability`,
    );
  assert.equal(
    canonicalize(list(d)),
    canonicalize(list(authored(rentalChain))),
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
    initial: 'Available',
    states: [{ label: 'Available' }, { label: 'Out' }, { label: 'In repair' }],
    transitions: [
      { from: 'Available', label: 'Send out', to: 'Out' },
      { from: 'Out', label: 'Send to repair', to: 'In repair' },
    ],
  }) as unknown as CustomizationPatch;
const stateColumns = (d: Row, queryId: string) =>
  (
    (d.queries as Row[]).find((q) => q.queryId === queryId)!.selections as Row[]
  ).filter((sel) => String(sel.selectionId).endsWith('_state'));

test('lifecycle declared on a booked resource still compiles', async () => {
  // Review DEFECT 1 (round 2): role first, then a lifecycle on the resource.
  const chain = [...rentalChain, lifecycleOn(ent('equipment'))];
  const outcome = apply(chain);
  assert.equal(outcome.status, 'applied', JSON.stringify(outcome));
  const d = (outcome as { authored: Row }).authored;
  assert.equal(
    stateColumns(d, `${NS}:query.custom_equipment_availability`).length,
    0,
    'the availability list grew a state column',
  );
  assert.equal(stateColumns(d, `${NS}:query.custom_equipment_get`).length, 1);
  const compiled = await compile(chain);
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 1500),
  );
});

test('role declared after a lifecycle on the resource compiles, and the availability list is what the first role check expects', async () => {
  const order = ent('rental_order'),
    equipment = ent('equipment');
  const before = [...rentalTypes, lifecycleOn(equipment)];
  const resource = resourceOf(before, equipment);
  const first = slotOf(before, order, equipment, 'equipment', 'Equipment', [
    resource,
  ]);
  const second = slotOf(
    [...before, resource, first],
    order,
    equipment,
    'spare',
    'Spare unit',
    [resource],
  );
  const chain = [...before, resource, first, second];
  const outcome = apply(chain);
  assert.equal(outcome.status, 'applied', JSON.stringify(outcome));
  const d = (outcome as { authored: Row }).authored;
  assert.equal(
    (d.queries as Row[]).filter(
      (q) => q.queryId === `${NS}:query.custom_equipment_availability`,
    ).length,
    1,
  );
  const compiled = await compile(chain);
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 1500),
  );
});

test('lifecycle declared on the owner type after a role compiles', async () => {
  const chain = [...rentalChain, lifecycleOn(ent('rental_order'))];
  const outcome = apply(chain);
  assert.equal(outcome.status, 'applied', JSON.stringify(outcome));
  const compiled = await compile(chain);
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 1500),
  );
});

function laterRoleAfterTamper(mutate: (d: Row) => void) {
  const base2 = structuredClone(authored(rentalChain));
  mutate(base2);
  const spare = slotOf(
    rentalTypes,
    ent('rental_order'),
    ent('equipment'),
    'spare',
    'Spare unit',
    [rentalResource],
  );
  return applyOne(
    base2,
    spare as never,
    [...rentalTypes, rentalResource, rentalSlot] as never,
  ) as { status: string; code: string } | null;
}

test('permission resource changed: a later role is refused', () => {
  const outcome = laterRoleAfterTamper((d) => {
    const permission = (d.permissions as Row[]).find(
      (p) =>
        p.permissionId === `${NS}:permission.custom_equipment_availability`,
    )!;
    permission.resource = (
      (d.permissions as Row[]).find(
        (p) => p.permissionId === `${NS}:permission.custom_rental_order_read`,
      ) as Row
    ).resource;
  });
  assert.equal(
    outcome?.status,
    'refused',
    'a later role passed with the permission resource changed: ' +
      JSON.stringify(outcome),
  );
  assert.equal(outcome.code, 'CUSTOMIZE_BOOKING_SLOT_CONFLICT');
});

test('company scope removed: a later role is refused', () => {
  const outcome = laterRoleAfterTamper((d) => {
    const query = (d.queries as Row[]).find(
      (q) => q.queryId === `${NS}:query.custom_equipment_availability`,
    )!;
    delete query.legalEntityScope;
    delete query.parameters;
  });
  assert.equal(
    outcome?.status,
    'refused',
    'a later role passed with the company scope removed: ' +
      JSON.stringify(outcome),
  );
  assert.equal(outcome.code, 'CUSTOMIZE_BOOKING_SLOT_CONFLICT');
});

test('the minted permission has its own label', () => {
  const permission = (authored(rentalChain).permissions as Row[]).find(
    (p) => p.permissionId === `${NS}:permission.custom_equipment_availability`,
  );
  assert.equal(permission?.label, 'See Equipment availability');
});

const causes = Object.keys(BOOKING_SLOT_REFUSALS);
test('every refusal cause has a plain sentence with its ID', () => {
  const seen = new Map<string, string>();
  const order = ent('rental_order'),
    equipment = ent('equipment');
  const r = rentalResource,
    s = rentalSlot;
  const check = (
    cause: keyof typeof BOOKING_SLOT_REFUSALS,
    outcome: unknown,
    subject: string,
    code = 'CUSTOMIZE_BOOKING_SLOT_CONFLICT',
  ) => {
    const refused = outcome as {
      status: string;
      code: string;
      message: string;
    };
    assert.equal(
      refused?.status,
      'refused',
      `${cause}: ${JSON.stringify(outcome)}`,
    );
    assert.equal(refused.code, code, cause);
    const plain = BOOKING_SLOT_REFUSALS[cause]
      .replaceAll('{X}', '[^()]+')
      .replaceAll('{Owner}', '[^()]+')
      .replaceAll('{Resource}', '[^()]+')
      .replaceAll('{role}', '[^()]+')
      .replaceAll('{count}', '\\d+')
      .replaceAll('{more}', '\\d+')
      .replaceAll('{sentence}', '[^()]+');
    assert.match(
      refused.message,
      new RegExp(
        '^' +
          plain.replaceAll('.', '\\.') +
          ' \\(' +
          subject.replaceAll('.', '\\.') +
          '\\)$',
        'u',
      ),
      cause,
    );
    seen.set(cause, refused.message);
  };
  const resourceCode = 'CUSTOMIZE_BOOKABLE_RESOURCE_CONFLICT';
  // In a chain.
  const stale = `${NS}:revision.stale`;
  check(
    'resourceRevision',
    apply([...rentalTypes, { ...r, declarationRevision: stale }]),
    stale,
    resourceCode,
  );
  check(
    'resourceDeclared',
    apply([...rentalTypes, r, r]),
    equipment,
    resourceCode,
  );
  check(
    'resourceInUse',
    apply([...rentalChain, { ...r, choices: null }]),
    s.slotId,
    resourceCode,
  );
  const pairChoices = {
    ...r.choices!,
    resource: {
      ...r.choices!.resource,
      queryId: `${NS}:query.custom_equipment_list`,
    },
  };
  check(
    'resourcePair',
    apply([
      ...rentalTypes,
      {
        ...r,
        choices: pairChoices,
        declarationRevision: resourceRevision(pairChoices),
      },
    ]),
    `${NS}:query.custom_equipment_list`,
    resourceCode,
  );
  check(
    'resourceUndeclared',
    apply([...rentalTypes, s]),
    s.choices.resource.declarationRevision,
  );
  // Review NOTE 13: made bookable earlier with a one-hour hold and no role,
  // a role drafted from the catalog alone assumes the default declaration.
  const hourly = resourceOf(rentalTypes, equipment, 3600);
  const assumed = slotOf(
    rentalTypes,
    order,
    equipment,
    'equipment',
    'Equipment',
  );
  check(
    'resourceMismatch',
    apply([...rentalTypes, hourly, assumed]),
    assumed.choices.resource.declarationRevision,
  );
  check('slotDeclared', apply([...rentalChain, s]), s.slotId);
  check(
    'slotRevision',
    apply([...rentalTypes, r, { ...s, slotRevision: stale }]),
    stale,
  );
  const self = slotOf(rentalTypes, equipment, equipment, 'unit', 'Unit', [r]);
  check('selfBooking', apply([...rentalTypes, r, self]), equipment);
  const renamed = { ...s.choices, role: 'unit' };
  check(
    'slotIds',
    apply([
      ...rentalTypes,
      r,
      { ...s, choices: renamed, slotRevision: slotRevision(s.slotId, renamed) },
    ]),
    s.slotId,
  );
  // BOOKING-SLOT-2 (§4): a tracked role and its steward permission.
  const tracked = (role: string, prior: unknown[] = [r]) =>
    slotOf(rentalTypes, order, equipment, role, 'Unit ' + role, prior, {
      fulfilment: 'tracked',
    });
  const t1 = tracked('out_1'),
    t2 = tracked('out_2');
  const noSteward = { ...t1.choices, steward: null };
  check(
    'stewardMismatch',
    apply([
      ...rentalTypes,
      r,
      {
        ...t1,
        choices: noSteward,
        slotRevision: slotRevision(t1.slotId, noSteward as never),
      },
    ]),
    t1.slotId,
  );
  const stewardId = `${NS}:permission.custom_rental_order_booking_steward`;
  const firstApplied = (d: Row) =>
    (d.permissions as Row[]).push({
      ...(d.permissions as Row[]).find(
        (p) => p.permissionId === `${NS}:permission.custom_rental_order_update`,
      )!,
      permissionId: stewardId,
      action: 'transition',
    });
  check(
    'stewardTaken',
    applyOne(
      (() => {
        const d = structuredClone(authored([...rentalTypes, r]));
        firstApplied(d);
        return d;
      })(),
      t1 as never,
      [r] as never,
    ),
    stewardId,
  );
  check(
    'stewardChanged',
    applyOne(
      (() => {
        const d = structuredClone(authored([...rentalTypes, r, t1]));
        (d.permissions as Row[]).find(
          (p) => p.permissionId === stewardId,
        )!.action = 'update';
        return d;
      })(),
      t2 as never,
      [r, t1] as never,
    ),
    stewardId,
  );
  // On a catalog changed outside the members (applyOne with the chain so far).
  const at = (mutate: (d: Row) => void, chain = rentalTypes) => {
    const d = structuredClone(authored(chain));
    mutate(d);
    return d;
  };
  const retire = (d: Row, permissionId: string) => {
    (d.permissions as Row[]).find(
      (p) => p.permissionId === permissionId,
    )!.lifecycle = 'retired';
  };
  const one = (
    d: Row,
    patch: CustomizationPatch,
    previous: CustomizationPatch[] = [],
  ) => {
    const outcome = applyOne(d, patch as never, previous as never);
    return outcome && { ...outcome };
  };
  check(
    'resourceNotOffered',
    one(
      at((d) => retire(d, `${NS}:permission.custom_equipment_read`)),
      r,
    ),
    equipment,
    resourceCode,
  );
  const getQuery = (d: Row, queryId: string) =>
    (d.queries as Row[]).find((q) => q.queryId === queryId)!;
  check(
    'resourceTaken',
    one(
      at((d) =>
        (d.queries as Row[]).push({
          ...getQuery(d, `${NS}:query.custom_equipment_get`),
          queryId: `${NS}:query.custom_equipment_availability`,
        }),
      ),
      r,
    ),
    `${NS}:query.custom_equipment_availability`,
    resourceCode,
  );
  const classOp = (d: Row) =>
    (d.operations as Row[]).push({
      operationId: `${NS}:operation.custom_class_hold`,
      lifecycle: 'active',
      booking: { kind: 'class', resourceEntity: equipment },
    });
  check('resourceIsClass', one(at(classOp), r), equipment, resourceCode);
  check(
    'ownerNotOffered',
    one(
      at((d) => retire(d, `${NS}:permission.custom_rental_order_update`)),
      s,
      [r],
    ),
    `${NS}:permission.custom_rental_order_update`,
  );
  check(
    'ownerShared',
    one(
      at((d) => {
        (d.entities as Row[]).find(
          (e) => e.entityId === order,
        )!.companyOwnership = 'tenantShared';
      }),
      s,
      [r],
    ),
    order,
  );
  check(
    'capability',
    one(
      at((d) => {
        (d.capabilityRequirements as Row[]).push({
          kind: 'capabilityRequirement',
          schemaVersion: 'v6',
          capabilityId: BOOKING_CAPABILITY,
          capabilityVersion: 1,
          supportStatus: 'supported',
          declaredEffects: ['read'],
          requiredProjections: ['operation'],
        });
      }),
      s,
      [r],
    ),
    BOOKING_CAPABILITY,
  );
  const second = slotOf(rentalTypes, order, equipment, 'spare', 'Spare unit', [
    r,
  ]);
  const changed = at((d) => {
    getQuery(d, `${NS}:query.custom_equipment_availability`).tier = 'q0';
  }, rentalChain);
  check(
    'availabilityChanged',
    one(changed, second, [r, s]),
    `${NS}:query.custom_equipment_availability`,
  );
  // BOOKING-SLOT-UI §3.1: the bookings read, the Tasks and addBookingSlotTasks.
  const bookingsQuery = `${NS}:query.custom_rental_order_bookings`;
  check(
    'bookingsTaken',
    one(
      at((d) =>
        (d.queries as Row[]).push({
          ...getQuery(d, `${NS}:query.custom_rental_order_get`),
          queryId: bookingsQuery,
        }),
      ),
      s,
      [r],
    ),
    bookingsQuery,
  );
  check(
    'bookingsChanged',
    one(
      at((d) => {
        getQuery(d, bookingsQuery).tier = 'q0';
      }, rentalChain),
      second,
      [r, s],
    ),
    bookingsQuery,
  );
  const noTasks = { ...s.choices, taskIds: null };
  check(
    'taskIds',
    apply([
      ...rentalTypes,
      r,
      { ...s, choices: noTasks, slotRevision: slotRevision(s.slotId, noTasks) },
    ]),
    s.slotId,
  );
  const page = `${NS}:surface.custom_rental_order_detail`;
  check(
    'pageFull',
    one(
      at((d) => {
        const surface = (d.surfaces as Row[]).find(
          (x) => x.surfaceId === page,
        )!;
        const actions = recordComposition(d, surface, order).actions as Row[];
        while (actions.length < 22)
          actions.push({ actionId: `${NS}:action.filler_${actions.length}` });
      }),
      s,
      [r],
    ),
    page,
  );
  check(
    'resourceNoList',
    one(
      at((d) => {
        d.queries = (d.queries as Row[]).filter(
          (q) => q.queryId !== `${NS}:query.custom_equipment_list`,
        );
      }),
      s,
      [r],
    ),
    equipment,
  );
  const v1Choices: Record<string, unknown> = { ...s.choices };
  delete v1Choices.taskIds;
  delete v1Choices.bookings;
  // BOOKING-SLOT-2: a v1 role had Hold, Confirm and Cancel only.
  v1Choices.operationIds = Object.fromEntries(
    Object.entries(v1Choices.operationIds as Record<string, string>).filter(
      ([verb]) => verb !== 'changeInterval',
    ),
  );
  const v1 = BookingSlotPatch.parse({
    ...s,
    choices: v1Choices,
    slotRevision: slotRevision(s.slotId, v1Choices as never),
  });
  const tasks = draftBookingSlotTasks([v1], {
    kind: 'addBookingSlotTasks',
    bookingSlotTasks: { action: 'add', slotId: s.slotId },
  });
  check('slotUnknown', apply([...rentalTypes, r, tasks]), s.slotId);
  // UNIT-STOCK-2: a scheduled role has no hand-over to move stock with.
  const none = { stock: null };
  check(
    'slotStock',
    apply([
      ...rentalTypes,
      r,
      s,
      {
        kind: 'addBookingSlotTasks',
        slotId: s.slotId,
        revision: slotStockRevision(s.slotId, none),
        choices: none,
      },
    ]),
    s.slotId,
  );
  // BOOKING-EDGES-1: a role that takes no dates has none to take off.
  const undated = { period: null };
  check(
    'slotPeriod',
    apply([
      ...rentalTypes,
      r,
      s,
      {
        kind: 'addBookingSlotTasks',
        slotId: s.slotId,
        revision: slotPeriodRevision(s.slotId, undated),
        choices: undated,
      },
    ]),
    s.slotId,
  );
  // UNIT-EXCHANGE-1: nor is there anything to exchange on it.
  const allowed = { exchange: slotExchangeIds(s.slotId) };
  const DATES = { dates: null };
  const CORRECTIONS = { corrections: slotCorrectionsIds(s.slotId) };
  check(
    'slotExchange',
    apply([
      ...rentalTypes,
      r,
      s,
      {
        kind: 'addBookingSlotTasks',
        slotId: s.slotId,
        revision: slotExchangeRevision(s.slotId, allowed),
        choices: allowed,
      },
    ]),
    s.slotId,
  );
  // HIRE-CORRECT-1: there is no button to change its dates to take away, and
  // only a role that tracks has a hand-over to put right.
  for (const [cause, choices, revision] of [
    ['slotDates', DATES, slotDatesRevision(s.slotId, DATES)],
    [
      'slotCorrections',
      CORRECTIONS,
      slotCorrectionsRevision(s.slotId, CORRECTIONS),
    ],
  ] as const)
    check(
      cause,
      apply([
        ...rentalTypes,
        r,
        s,
        {
          kind: 'addBookingSlotTasks',
          slotId: s.slotId,
          revision,
          choices,
        } as CustomizationPatch,
      ]),
      s.slotId,
    );
  // PAUSE-RENT-1: nor any time out to take something off.
  const recorded = { downTime: slotPauseIds(s.slotId) };
  check(
    'slotPause',
    apply([
      ...rentalTypes,
      r,
      s,
      {
        kind: 'addBookingSlotTasks',
        slotId: s.slotId,
        revision: slotPauseRevision(s.slotId, recorded),
        choices: recorded,
      },
    ]),
    s.slotId,
  );
  // LOST-UNIT-1B: nor one that is out and can be lost.
  const losses = { losses: slotLossesIds(s.slotId) };
  check(
    'slotLosses',
    apply([
      ...rentalTypes,
      r,
      s,
      {
        kind: 'addBookingSlotTasks',
        slotId: s.slotId,
        revision: slotLossesRevision(s.slotId, losses),
        choices: losses,
      },
    ]),
    s.slotId,
  );
  // GOING-OUT-1: nor goes out after its booked end what goes out nowhere here.
  check(
    'slotLate',
    apply([...rentalTypes, r, s, slotLateMember(s.slotId, true)]),
    s.slotId,
  );
  // PICK-1: nor is anything left out yet that could be asked again.
  check(
    'slotMaking',
    apply([...rentalTypes, r, s, slotMakingMember(s.slotId, null)]),
    s.slotId,
  );
  // KIND-COUNT-1: nor anything asked for by kind.
  check(
    'slotKind',
    apply([...rentalTypes, r, s, slotKindMember(s.slotId, null)]),
    s.slotId,
  );
  const stopped = { chargeStop: slotStopIds(s.slotId) };
  check(
    'slotStop',
    apply([
      ...rentalTypes,
      r,
      s,
      {
        kind: 'addBookingSlotTasks',
        slotId: s.slotId,
        revision: slotStopRevision(s.slotId, stopped),
        choices: stopped,
      },
    ]),
    s.slotId,
  );
  const moments = { moments: slotMomentsIds(s.slotId) };
  check(
    'slotMoments',
    apply([
      ...rentalTypes,
      r,
      s,
      {
        kind: 'addBookingSlotTasks',
        slotId: s.slotId,
        revision: slotMomentsRevision(s.slotId, moments),
        choices: moments,
      },
    ]),
    s.slotId,
  );
  check(
    'slotTasksRevision',
    apply([...rentalTypes, r, v1, { ...tasks, revision: stale }]),
    stale,
  );
  check(
    'tasksPresent',
    apply([...rentalChain, tasks]),
    tasks.choices.taskIds.hold,
  );
  check(
    'ownerNoPage',
    one(
      at((d) => {
        (d.surfaces as Row[]).find((x) => x.surfaceId === page)!.lifecycle =
          'retired';
      }),
      tasks,
      [r, v1],
    ),
    page,
  );
  assert.equal(
    slotTasksRevision(s.slotId, tasks.choices),
    tasks.revision,
    'the drafter records the member revision',
  );
  assert.deepEqual([...seen.keys()].sort(), [...causes].sort());
});

test('preview names the role, its tasks, who may hold, and who receives the new permission', async () => {
  const both = await compile(rentalChain);
  assert.equal(both.status, 'compiled', JSON.stringify(both).slice(0, 1500));
  type Steps = {
    readonly steps: readonly { rendered: { lines: readonly string[] } }[];
  };
  const lines = (both as Steps).steps.at(-1)!.rendered.lines;
  for (const line of [
    // BOOKING-SLOT-2: a drafted role also adds Change hours.
    'Rental order can book one Equipment in the role “Equipment”: adds Hold, Confirm, Cancel, Change hours.',
    'Anyone allowed to change a Rental order and see Equipment may use Hold, Confirm, Cancel and Change hours on its Equipment.',
    'Restricting Edit on Rental order does not stop Hold, Confirm, Cancel or Change hours; restrict each of them separately.',
    'New permission: See Equipment availability. Roles with every permission receive it; no other role does.',
  ])
    assert.ok(lines.includes(line), `${line}\n${lines.join('\n')}`);
  // A resource declared on its own changes nothing in the published app.
  const alone = await compile([...rentalTypes, rentalResource]);
  assert.equal(alone.status, 'compiled');
  assert.equal(
    (alone as Steps).steps.at(-1)!.rendered.lines[0],
    'No change a person would see.',
  );
});
