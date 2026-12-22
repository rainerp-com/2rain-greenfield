/**
 * BOOKING-SLOT-2 (docs/design-notes/BOOKING-SLOT.md §3.2-3.3, §4, §10 rows C3,
 * C14, C16 and the slice-2 rows): a tracked role records the hand-over (Start)
 * and the return, every new role can change its hours, a hand-over or return
 * may be recorded late within the role's bounded days, and a resource booked
 * through the members takes a block that stays retirable after a second role.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  BOOKING_FULFILMENT_READER,
  bookingReaderFloor,
  canonicalize,
  BOOKING_USAGE_BINDING,
} from '../../packages/canonical-model/src/index.js';
import { serviceUseProvider } from '../../packages/canonical-model/src/service-evidence.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { recordComposition } from '../../packages/customization/src/apply/editor.js';
import {
  bookingClassTargets,
  draftBookingClass,
} from '../../packages/customization/src/booking-class.js';
import { draftResourceBlock } from '../../packages/customization/src/booking-rules.js';
import {
  availabilityIds,
  bookingStem,
  stewardPermissionId,
} from '../../packages/customization/src/booking-slot.js';
import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  compileInSandbox,
  customizationTargets,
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
const PARTY = `${NS}:entity.party`;
const authoredPath = resolve('apps/web/release/app.authored.json');
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Row;
const tip = parseCompiledApplication(
  readCompiledRelease(resolve('apps/web/release/app.compiled')) as unknown,
).application;
const acknowledgement = readUnboundPermissionAcknowledgementFor(
  authoredPath,
  'northstar.app:package.application',
);

const named = (label: string, fields: unknown[] = []) => ({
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
] as unknown as CustomizationPatch[];
const equipment = ent('equipment'),
  order = ent('rental_order'),
  repair = ent('repair_job');

function authored(chain: readonly CustomizationPatch[]) {
  const result = applyCustomizationPatches(base, chain);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 800));
  return (result as { authored: Row }).authored;
}
function resourceOf(chain: readonly CustomizationPatch[], entityId: string) {
  return draftBookableResource(
    bookableResourceTargets(authored(chain) as never),
    {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId },
    },
  );
}
function slotOf(
  chain: readonly CustomizationPatch[],
  owner: string,
  resource: string,
  role: string,
  extra: Readonly<Record<string, unknown>> = {},
  prior: unknown[] = [],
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
        roleLabel: 'Equipment',
        ...extra,
      },
    },
    prior,
  );
}
const resource = resourceOf(types, equipment);
const tracked = slotOf(
  types,
  order,
  equipment,
  'unit',
  { fulfilment: 'tracked', maxBackdateDays: 2 },
  [resource],
);
const trackedChain = [...types, resource, tracked];
const bookingOps = (d: Row, slotId?: string) =>
  (d.operations as Row[]).filter(
    (op) => op.booking && (!slotId || (op.booking as Row).slotId === slotId),
  );
async function compile(chain: readonly CustomizationPatch[]) {
  return compileInSandbox({
    acknowledgement,
    base,
    chain,
    tip: serializeRelease(tip),
  });
}

test('a tracked role writes Hand over and Return on booking.fulfilment/v1 and compiles', async () => {
  const d = authored(trackedChain);
  const ops = bookingOps(d, tracked.slotId);
  const byVerb = new Map(
    ops.map((op) => [String((op.booking as Row).operation), op]),
  );
  assert.deepEqual([...byVerb.keys()].sort(), [
    'cancel',
    'changeInterval',
    'confirm',
    'hold',
    'return',
    'start',
  ]);
  const steward = stewardPermissionId(order);
  assert.equal(steward, `${NS}:permission.custom_rental_order_booking_steward`);
  for (const [verb, op] of byVerb) {
    const b = op.booking as Row;
    // A person confirms every change but a Hold (owner ruling), each
    // hand-over and return included.
    assert.equal(
      op.confirmation,
      verb === 'hold' ? 'none' : 'humanRequired',
      `${verb}: a booking change runs without a person's confirmation`,
    );
    assert.equal(
      (op.permission as Row).targetId,
      `${NS}:permission.custom_rental_order_update`,
      verb,
    );
    assert.equal(b.fulfilmentMode, 'tracked');
    assert.equal(b.maxBackdateDays, 2, verb);
    assert.equal(b.kind, 'unit');
    if (verb === 'start' || verb === 'return') {
      assert.equal(b.bindingVersion, 'booking.fulfilment/v1');
      assert.equal(b.stewardPermission, steward);
      assert.equal(typeof b.maxCorrectionAgeDays, 'number');
    } else {
      assert.equal(b.bindingVersion, 'booking.commitment/v1');
      assert.equal('stewardPermission' in b, false);
    }
  }
  assert.equal(
    byVerb.get('start')!.operationId,
    `${NS}:operation.custom_rental_order_unit_start`,
  );
  assert.equal(byVerb.get('start')!.label, 'Hand over Equipment');
  assert.equal(byVerb.get('return')!.label, 'Return Equipment');
  assert.equal(
    byVerb.get('changeInterval')!.operationId,
    `${NS}:operation.custom_rental_order_unit_change_interval`,
  );
  assert.equal(
    bookingReaderFloor({ operations: ops }),
    BOOKING_FULFILMENT_READER,
  );
  const compiled = await compile(trackedChain);
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 1500),
  );
  type Steps = {
    readonly steps: readonly { rendered: { lines: readonly string[] } }[];
  };
  const lines = (compiled as Steps).steps.at(-1)!.rendered.lines;
  for (const line of [
    'Rental order can book one Equipment in the role “Equipment”: adds Hold, Confirm, Cancel, Change hours, Hand over, Return.',
    'A person confirms each hand-over and return of the Equipment. It can be recorded up to 2 days late, with a reason.',
    'New permission: Correct Rental order hand-overs and returns. Roles with every permission receive it; no other role does. Nothing uses it until a correction task is added.',
  ])
    assert.ok(lines.includes(line), `${line}\n${lines.join('\n')}`);
});

test('billing from possession accepts the tracked role as its subject', () => {
  // BILLING-BINDINGS §3.1 step 4: bookingPossession needs an active booking
  // operation with this slot, owner, tracked mode and the plan's unit.
  // The provider reads the normalized catalog, where every row has a lifecycle.
  const normal = (x: Row): Row => ({
    ...x,
    operations: (x.operations as Row[]).map((op) => ({
      lifecycle: 'active',
      ...op,
    })),
  });
  const d = normal(authored(trackedChain));
  const usage = (d.queries as Row[]).find(
    (q) => q.queryId === `${NS}:query.custom_rental_order_bookings`,
  )!;
  const provider = serviceUseProvider(BOOKING_USAGE_BINDING)!;
  assert.equal(
    provider.subjectProblem(d as never, usage as never, tracked.slotId, 'each'),
    undefined,
  );
  const scheduled = slotOf(types, order, equipment, 'plain', {}, [resource]);
  const s = normal(authored([...types, resource, scheduled]));
  assert.equal(
    provider.subjectProblem(
      s as never,
      (s.queries as Row[]).find(
        (q) => q.queryId === `${NS}:query.custom_rental_order_bookings`,
      ) as never,
      scheduled.slotId,
      'each',
    ),
    'booking.trackedSlotRequired',
  );
});

test('permission diff is exactly the minted IDs', () => {
  const before = authored([...types, resource]);
  const after = authored(trackedChain);
  const ids = (d: Row) =>
    new Set((d.permissions as Row[]).map((p) => String(p.permissionId)));
  const old = ids(before);
  const minted = (after.permissions as Row[])
    .filter((p) => !old.has(String(p.permissionId)))
    .map((p) => ({
      permissionId: p.permissionId,
      action: p.action,
      resource: (p.resource as Row).targetId,
    }))
    .sort((a, b) =>
      String(a.permissionId).localeCompare(String(b.permissionId)),
    );
  assert.deepEqual(
    minted,
    [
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
    ],
    'the role minted a permission other than the availability read, the bookings read and the steward transition',
  );
  // No permission that existed changed.
  for (const p of before.permissions as Row[])
    assert.equal(
      canonicalize(
        (after.permissions as Row[]).find(
          (q) => q.permissionId === p.permissionId,
        ),
      ),
      canonicalize(p),
      String(p.permissionId),
    );
  // A second tracked role on the same owner mints nothing new.
  const second = slotOf(
    trackedChain,
    order,
    equipment,
    'spare',
    { fulfilment: 'tracked' },
    [resource, tracked],
  );
  const again = authored([...trackedChain, second]);
  assert.deepEqual(
    [...ids(again)].sort(),
    [...ids(after)].sort(),
    'a later tracked role minted a permission',
  );
  assert.equal(bookingOps(again, second.slotId).length, 6);
});

test('a scheduled role has Change hours but no hand-over, return or steward', () => {
  const scheduled = slotOf(types, order, equipment, 'plain', {}, [resource]);
  assert.equal(scheduled.choices.fulfilment, 'scheduled');
  assert.equal(scheduled.choices.steward, null);
  const d = authored([...types, resource, scheduled]);
  assert.deepEqual(
    bookingOps(d, scheduled.slotId)
      .map((op) => String((op.booking as Row).operation))
      .sort(),
    ['cancel', 'changeInterval', 'confirm', 'hold'],
  );
  assert.equal(
    (d.permissions as Row[]).some(
      (p) => p.permissionId === stewardPermissionId(order),
    ),
    false,
  );
});

test('a hand-over or return can be recorded late only within 0 to 31 days', () => {
  for (const days of [0, 31]) {
    const s = slotOf(
      types,
      order,
      equipment,
      'd' + String(days),
      { fulfilment: 'tracked', maxBackdateDays: days },
      [resource],
    );
    for (const op of bookingOps(authored([...types, resource, s]), s.slotId))
      assert.equal(
        (op.booking as Row).maxBackdateDays,
        days,
        'the role carried another backdate bound',
      );
  }
  for (const days of [-1, 32, 1.5])
    assert.throws(
      () =>
        slotOf(
          types,
          order,
          equipment,
          'bad',
          { fulfilment: 'tracked', maxBackdateDays: days },
          [resource],
        ),
      /./u,
      String(days),
    );
});

test('the record page offers Hand over when confirmed and Return when handed over', () => {
  const d = authored(trackedChain);
  const surface = (d.surfaces as Row[]).find(
    (s) => s.surfaceId === `${NS}:surface.custom_rental_order_detail`,
  )!;
  const actions = recordComposition(d, surface, order).actions as Row[];
  const task = (verb: string) =>
    actions.find(
      (a) => a.actionId === `${NS}:action.custom_rental_order_unit_${verb}`,
    );
  for (const [verb, state, label] of [
    ['start', 'confirmed', 'Hand over Equipment'],
    ['return', 'inUse', 'Return Equipment'],
  ] as const) {
    const t = task(verb)!;
    assert.ok(t, verb);
    assert.equal(t.label, label);
    assert.deepEqual(t.conditions, [
      {
        value: { source: 'booking', slotId: tracked.slotId, field: 'state' },
        operator: 'equals',
        compare: state,
      },
    ]);
    const [step] = t.steps as Row[];
    assert.equal(
      (step!.operation as Row).targetId,
      `${NS}:operation.custom_rental_order_unit_${verb}`,
    );
    const bound = new Map(
      (step!.bindings as Row[]).map((b) => [
        (b.path as string[]).join('.'),
        b.value,
      ]),
    );
    assert.deepEqual(bound.get('arguments.bookingId'), {
      source: 'booking',
      slotId: tracked.slotId,
      field: 'bookingId',
    });
    assert.deepEqual(bound.get('arguments.bookingRevision'), {
      source: 'booking',
      slotId: tracked.slotId,
      field: 'revision',
    });
  }
  // Cancel stays hidden while the unit is out (slice 1's conditions).
  assert.ok(
    (task('cancel')!.conditions as Row[]).some(
      (c) => c.operator === 'notEquals' && c.compare === 'inUse',
    ),
  );
  // A scheduled role gets no Hand over or Return.
  const scheduled = slotOf(types, order, equipment, 'plain', {}, [resource]);
  const s = authored([...types, resource, scheduled]);
  const page = (s.surfaces as Row[]).find(
    (x) => x.surfaceId === `${NS}:surface.custom_rental_order_detail`,
  )!;
  const ids = (recordComposition(s, page, order).actions as Row[]).map((a) =>
    String(a.actionId),
  );
  assert.equal(
    ids.some((x) => x.endsWith('_start') || x.endsWith('_return')),
    false,
  );
});

const draftBlock = (d: Row, action: 'declare' | 'retire') =>
  draftResourceBlock(
    customizationTargets(d as never).bookingRules!,
    action === 'declare'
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
        },
  );

test('retire block after second slot', async () => {
  // A unit marked Down cannot be booked through the member-built role (S12b).
  const block = draftBlock(authored(trackedChain), 'declare');
  const blocked = [...trackedChain, block] as CustomizationPatch[];
  // A second role on the same resource, from another owner type.
  const job = slotOf(blocked, repair, equipment, 'unit', {}, [resource]);
  const both = [...blocked, job];
  const d = authored(both);
  const carrying = (x: Row) =>
    bookingOps(x).filter(
      (op) => op.lifecycle !== 'retired' && (op.booking as Row).resourceBlocks,
    );
  // §3.3 item 1: the new role does not copy the block; one anchor carries it.
  assert.equal(carrying(d).length, 1, 'the block was copied onto a new role');
  const retire = draftBlock(d, 'retire');
  const retired = [...both, retire] as CustomizationPatch[];
  const after = applyCustomizationPatches(base, retired);
  assert.equal(
    after.status,
    'applied',
    'the block could not be retired after a second role: ' +
      JSON.stringify(after).slice(0, 600),
  );
  assert.equal(carrying((after as { authored: Row }).authored).length, 0);
  const compiled = await compile(retired);
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 1500),
  );
});

test('party resource mints custom_ IDs bound by customPermissionBindings', async () => {
  // §3.6 / Q7: a person booked through the first-party party type.
  const stem = bookingStem(PARTY);
  const party = resourceOf(types, PARTY);
  assert.deepEqual(party.choices!.availability, availabilityIds(PARTY));
  assert.equal(
    party.choices!.availability.permissionId,
    `${NS}:permission.${stem}_availability`,
  );
  const crew = slotOf(
    types,
    repair,
    PARTY,
    'technician',
    { fulfilment: 'tracked', roleLabel: 'Technician' },
    [party],
  );
  const chain = [...types, party, crew];
  const d = authored(chain);
  const bound = customPermissionBindings(d).map((b) => b.permissionId);
  for (const id of [
    `${NS}:permission.${stem}_availability`,
    `${NS}:permission.custom_repair_job_booking_steward`,
  ])
    assert.ok(bound.includes(id as never), `${id} has no binding`);
  assert.match(stem, /^custom_booking_[0-9a-f]{24}$/u);
  assert.ok(
    (d.queries as Row[]).some(
      (q) => q.queryId === `${NS}:query.${stem}_availability`,
    ),
  );
  const compiled = await compile(chain);
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 1500),
  );
});

test('a type booked by named record cannot also be booked by class', () => {
  const d = authored(trackedChain);
  const patch = draftBookingClass(bookingClassTargets(d as never), {
    kind: 'declareBookingClass',
    bookingClass: {
      action: 'declare',
      resource: { entityId: equipment },
      member: { entityId: repair },
    },
  });
  const outcome = applyCustomizationPatches(base, [...trackedChain, patch]);
  assert.equal(outcome.status, 'refused', JSON.stringify(outcome));
  const refused = outcome as { code: string; message: string };
  assert.equal(refused.code, 'CUSTOMIZE_BOOKING_CLASS_CONFLICT');
  assert.match(
    refused.message,
    /^Equipment is booked by named record; a type is booked either by class or by named record, not both\. \(northstar\.app:operation\.custom_rental_order_unit_[a-z_]+\)$/u,
    'the class refusal is not the plain named-record sentence',
  );
});

test('a scheduled role refuses a late-recording bound at authoring', () => {
  assert.throws(
    () =>
      slotOf(types, order, equipment, 'sched_late', { maxBackdateDays: 2 }, [
        resource,
      ]),
    /Late recording applies only to a role that tracks hand-over and return/u,
  );
  // Zero is the same as leaving it out.
  assert.equal(
    slotOf(types, order, equipment, 'sched_zero', { maxBackdateDays: 0 }, [
      resource,
    ]).choices.fulfilment,
    'scheduled',
  );
});

test('the preview for a 0-day role says it can be recorded later the same day, with a reason', async () => {
  const zero = slotOf(
    types,
    order,
    equipment,
    'zero_day',
    { fulfilment: 'tracked', maxBackdateDays: 0 },
    [resource],
  );
  const compiled = await compile([...types, resource, zero]);
  assert.equal(compiled.status, 'compiled');
  const lines = (
    compiled as {
      steps: readonly { rendered: { lines: readonly string[] } }[];
    }
  ).steps.at(-1)!.rendered.lines;
  assert.ok(
    lines.includes(
      'A person confirms each hand-over and return of the Equipment. It is recorded as it happens. It can be recorded later the same day, with a reason; not on a later day.',
    ),
    `the 0-day preview sentence does not match the engine\n${lines.join('\n')}`,
  );
  assert.ok(
    !lines.some((line) => line.includes('cannot be recorded late')),
    'the preview told the approver a 0-day role cannot be recorded late',
  );
});
