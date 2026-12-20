/**
 * CI-SPEED-1: the shared world of ../postgres/resource-allocation.test.ts's parts,
 * moved here unchanged when the file was split by top-level test
 * (scripts/split-test-file.mjs). Importing it registers the suite's hooks.
 */
/**
 * RESOURCE-ALLOCATION-1 (docs/execution/packets/RESOURCE-ALLOCATION-1.md): one
 * allocation block for every owner-built resource. Three unrelated record
 * pairs are built only from Customize members (declareBookableResource,
 * declareBookingSlot, declareResourceEligibility, declareLifecycle,
 * limitBookingStates): a rental asset on a rental order, a technician on a
 * work order (matched by skill), a vehicle on a delivery. They share one
 * availability engine and one set of booking rows. The work order's
 * technician role is limited to Open with `release`, so a cancelled work
 * order keeps no technician. Controls: test/evidence/RESOURCE-ALLOCATION-1.expected-red.json.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before } from 'node:test';
import type pg from 'pg';
import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  bookingStatesTargets,
  customizationTargets,
  draftBookableResource,
  draftBookingSlot,
  draftBookingStates,
  draftResourceBlock,
  draftResourceEligibility,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  NS,
  withAgentWorlds,
  type AgentWorld,
  type AgentWorlds,
} from '../agent/agent-world.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

export type Row = Record<string, unknown>;
export type World = AgentWorld & { close(): Promise<void> };
export const id = (local: string) => `${NS}:${local}`;
export const entity = (local: string) => id(`entity.custom_${local}`);
export const PAIRS = [
  { owner: 'rental_order', resource: 'asset', role: 'asset' },
  { owner: 'work_order', resource: 'technician', role: 'technician' },
  { owner: 'delivery', resource: 'vehicle', role: 'vehicle' },
] as const;
export const day = '2031-05-06';
export const interval = (start: string, end: string) => ({
  kind: 'time',
  start: `${day}T${start}`,
  end: `${day}T${end}`,
});

export function applied(base: Row, chain: readonly CustomizationPatch[]): Row {
  const result = applyCustomizationPatches(base, chain);
  assert.equal(
    result.status,
    'applied',
    JSON.stringify(result.status === 'applied' ? null : result).slice(0, 800),
  );
  return (result as { authored: Row }).authored;
}

export const recordType = (
  label: string,
  extra: readonly string[] = [],
  typed: readonly { label: string; type: string }[] = [],
) =>
  ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      ...extra.map((l) => ({ label: l, type: 'text' })),
      ...typed,
    ],
  }) as unknown as CustomizationPatch;

/** The application: three pairs through the same members, nothing else. */
export function allocationChain(base: Row): CustomizationPatch[] {
  const types = [
    recordType('Asset'),
    recordType('Technician', ['Skill']),
    recordType('Vehicle', [], [{ label: 'Capacity', type: 'number' }]),
    // Days off: an owner-built record linking a technician, from and to dates.
    recordType(
      'Time off',
      [],
      [
        { label: 'From', type: 'date' },
        { label: 'To', type: 'date' },
      ],
    ),
    {
      kind: 'addLink',
      entity: entity('time_off'),
      label: 'Technician',
      target: entity('technician'),
    } as unknown as CustomizationPatch,
    recordType('Rental order'),
    recordType('Work order', ['Skill']),
    recordType('Delivery'),
    {
      kind: 'declareLifecycle',
      entity: entity('work_order'),
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Cancelled' }],
      transitions: [
        { label: 'Cancel', from: 'Open', to: 'Cancelled' },
        { label: 'Reopen', from: 'Cancelled', to: 'Open' },
      ],
    } as unknown as CustomizationPatch,
  ];
  const typed = applied(base, types);
  const chain: CustomizationPatch[] = [...types];
  const resources: CustomizationPatch[] = [];
  for (const pair of PAIRS) {
    const resource = draftBookableResource(
      bookableResourceTargets(typed as never),
      {
        kind: 'declareBookableResource',
        bookableResource: {
          action: 'declare',
          entityId: entity(pair.resource),
        },
      },
    );
    resources.push(resource);
  }
  const withResources = applied(base, [...chain, ...resources]);
  const slots: CustomizationPatch[] = [];
  for (const [i, pair] of PAIRS.entries())
    slots.push(
      draftBookingSlot(
        bookableResourceTargets(withResources as never),
        bookingOwnerTargets(withResources as never),
        {
          kind: 'declareBookingSlot',
          bookingSlot: {
            action: 'declare',
            ownerEntityId: entity(pair.owner),
            resourceEntityId: entity(pair.resource),
            role: pair.role,
            roleLabel: pair.resource[0]!.toUpperCase() + pair.resource.slice(1),
          },
        },
        [resources[i]!],
      ),
    );
  chain.push(...resources, ...slots);
  const booked = applied(base, chain);
  // Skills: a technician is eligible only when its Skill matches the work's.
  const eligibility = draftResourceEligibility(
    customizationTargets(booked as never).bookingRules!,
    {
      kind: 'declareResourceEligibility',
      eligibility: {
        action: 'declare',
        holdOperationId: id('operation.custom_work_order_technician_hold'),
        condition: {
          source: 'candidate',
          required: true,
          workFields: [id('field.custom_work_order_skill')],
          fieldId: id('field.custom_technician_skill'),
        },
      },
    },
  );
  chain.push(eligibility);
  const ruled = applied(base, chain);
  // The business's policy: a technician is held while the work order is Open
  // and must be given back before it is cancelled.
  chain.push(
    ...draftBookingStates(bookingStatesTargets(ruled), {
      kind: 'limitBookingStates',
      bookingStates: {
        action: 'limit',
        slotId: id('slot.custom_work_order_technician'),
        states: ['Open'],
        release: true,
      },
    }),
  );
  // RESOURCE-ALLOCATION-1 (review fix): each resource's plan, drafted by the
  // same function the Customize form and the AI drafter use. A technician
  // works Monday to Friday 08:00-17:00 and has days off; a vehicle takes as
  // many deliveries at once as its Capacity says, and may be overbooked
  // through its own action.
  const planned = applied(base, chain);
  const offers = customizationTargets(planned as never).bookingRules!;
  const off = offers.blocks
    .find((b) => b.resourceEntity === entity('technician'))!
    .timeOffSources.find((x) => x.entityId === entity('time_off'))!;
  chain.push(
    draftResourceBlock(offers, {
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: entity('technician'),
        plan: {
          calendar: { days: [1, 2, 3, 4, 5], from: '08:00', to: '17:00' },
          timeOff: {
            entityId: off.entityId,
            relationId: off.relationId,
            fromFieldId: off.dates.find((d) => d.label === 'From')!.fieldId,
            toFieldId: off.dates.find((d) => d.label === 'To')!.fieldId,
          },
        },
      },
    }),
    draftResourceBlock(offers, {
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: entity('vehicle'),
        plan: {
          capacityFieldId: offers.blocks.find(
            (b) => b.resourceEntity === entity('vehicle'),
          )!.capacityFields[0]!.fieldId,
          overbook: true,
        },
      },
    }),
  );
  // Review fix (defect 1): a Technician role added AFTER the plan, on another
  // record type. Its Hold carries no plan of its own; the plan binds the
  // technician, so the booking writer reads it from the resource.
  chain.push(recordType('Inspection'));
  const later = applied(base, chain);
  chain.push(
    draftBookingSlot(
      bookableResourceTargets(later as never),
      bookingOwnerTargets(later as never),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId: entity('inspection'),
          resourceEntityId: entity('technician'),
          role: 'technician',
          roleLabel: 'Technician',
        },
      },
      [],
    ),
  );
  return chain;
}

export let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
export function allocationRelease() {
  if (!fixture) {
    const base = JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Row;
    const authored = applied(base, allocationChain(base));
    authored.package = base.package;
    fixture = nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      customPermissionBindings(authored),
    );
  }
  return fixture;
}

export let worlds!: AgentWorlds;
export let release!: () => void;
export let running!: Promise<unknown>;
before(async () => {
  await new Promise<void>((ready, failed) => {
    running = withAgentWorlds('resource-allocation', async (w) => {
      worlds = w;
      ready();
      await new Promise<void>((done) => (release = done));
    }).catch(failed);
  });
});
after(async () => {
  release?.();
  await running;
});

export const fresh = (name: string) =>
  worlds.fresh(name, allocationRelease()) as Promise<World>;
export const field = (local: string, name: string) =>
  id(`field.custom_${local}_${name}`);
export type Booking = { bookingId: string; revision: number; state: string };
export const holdIn = async (
  w: World,
  owner: string,
  role: string,
  recordId: string,
  resourceId: string,
  start: string,
  end: string,
) =>
  (
    await w.invoke(`custom_${owner}_${role}_hold`, {
      recordId,
      expectedRevision: (await w.read(`custom_${owner}`, recordId)).revision,
      arguments: { resourceId, quantity: '1', interval: interval(start, end) },
    })
  ).capabilityResult as Booking;
export const commandIn = async (
  w: World,
  owner: string,
  role: string,
  verb: 'confirm' | 'cancel',
  recordId: string,
  booking: { bookingId: string; revision: number },
) =>
  w.invoke(`custom_${owner}_${role}_${verb}`, {
    recordId,
    expectedRevision: (await w.read(`custom_${owner}`, recordId)).revision,
    arguments: {
      bookingId: booking.bookingId,
      bookingRevision: booking.revision,
      ...(verb === 'cancel' ? { reason: null } : {}),
    },
  });
export const move = async (
  w: World,
  recordId: string,
  verb: 'cancel' | 'reopen',
) =>
  w.invoke(`custom_work_order_action_${verb}`, {
    recordId,
    expectedRevision: (await w.read('custom_work_order', recordId)).revision,
  });
export const live = (admin: pg.Pool, recordId: string) =>
  admin
    .query<{ n: number }>(
      `SELECT count(*)::int AS n FROM platform.booking_commitments c
         JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE o.record_id=$1 AND c.state IN ('hold','confirmed','inUse')`,
      [recordId],
    )
    .then((r) => r.rows[0]!.n);

export const STATE_FIELD = id('derived_state_field.machine.custom_work_order');
export const OPEN = id('state.custom_work_order_open');
export const CANCELLED = id('state.custom_work_order_cancelled');
export const refusedRelease = (error: unknown) =>
  /bookingReleaseRequired|Cancel or return the booking/u.test(
    JSON.stringify(error, Object.getOwnPropertyNames(error as object)),
  );
/** A work order with technician Sam held and confirmed 09:00-12:00. */
export async function confirmedOrder(w: World) {
  const tech = await w.create('custom_technician', {
    name: 'Sam',
    skill: 'Electrical',
  });
  const order = await w.create('custom_work_order', {
    name: 'Rewire',
    skill: 'Electrical',
  });
  const held = await holdIn(
    w,
    'work_order',
    'technician',
    order.recordId,
    tech.recordId,
    '09:00',
    '12:00',
  );
  assert.equal(
    (
      await commandIn(
        w,
        'work_order',
        'technician',
        'confirm',
        order.recordId,
        held,
      )
    ).outcome,
    'succeeded',
  );
  return { tech, order, booking: { bookingId: held.bookingId, revision: 2 } };
}
export const viewOf = (w: World) =>
  w.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    async (view) => view,
  ) as Promise<RequestRuntimeView>;

/**
 * The writers of a lifecycle state column (the census in
 * test/architecture/record-state-writers.test.ts): each calls the single
 * state writer's check under the row lock. A capability writer's definition
 * differs only in its effect, so each is the work order's Cancel with that
 * writer's capability effect declaring the same move.
 */
export const WRITERS = [
  'document stock (document-stock.ts)',
  'line stock (line-stock-draft.ts)',
  'fulfilment (fulfillment-lifecycle.ts)',
  'purchasing (purchasing-order-lifecycle.ts)',
  'posting (open-item-capability-executor.ts)',
  'settlement (settlement-capability-executor.ts)',
] as const;

/** The work order's physical table, found by the record it holds. */
export async function ownerTable(admin: pg.Pool, recordId: string) {
  const { rows } = await admin.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.columns
      WHERE table_schema='north_star_module' AND column_name='record_id'`,
  );
  for (const { table_name } of rows) {
    const found = await admin.query(
      `SELECT 1 FROM north_star_module.${JSON.stringify(table_name)} WHERE record_id=$1`,
      [recordId],
    );
    if (found.rowCount) return table_name;
  }
  throw new Error('no work order table');
}
/** Waits until `n` sessions of this world wait on a lock. */
export async function waiters(admin: pg.Pool, database: string, n: number) {
  for (let i = 0; i < 400; i++) {
    const { rows } = await admin.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=$1 AND wait_event_type='Lock'`,
      [database],
    );
    if (rows[0]!.n >= n) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`fewer than ${n} sessions waited`);
}
export const settle = (p: Promise<unknown>) =>
  p.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );

export const holdOn = async (
  w: World,
  owner: 'work_order' | 'delivery',
  local: string,
  recordId: string,
  resourceId: string,
  date: string,
  start: string,
  end: string,
) =>
  (
    await w.invoke(local, {
      recordId,
      expectedRevision: (await w.read(`custom_${owner}`, recordId)).revision,
      arguments: {
        resourceId,
        quantity: '1',
        interval: {
          kind: 'time',
          start: `${date}T${start}`,
          end: `${date}T${end}`,
        },
      },
    })
  ).capabilityResult as Booking;

/** Two holds of the same resource queued behind its diary row, then released together. */
export async function raceTwo(
  w: World,
  admin: pg.Pool,
  resourceId: string,
  a: () => Promise<unknown>,
  b: () => Promise<unknown>,
) {
  const gate = await admin.connect();
  try {
    await gate.query('BEGIN');
    const locked = await gate.query(
      `SELECT 1 FROM platform.booking_resources WHERE record_id=$1 FOR UPDATE`,
      [resourceId],
    );
    assert.equal(locked.rowCount, 1);
    const x = settle(a());
    await waiters(admin, w.databaseName, 1);
    const y = settle(b());
    await waiters(admin, w.databaseName, 2);
    await gate.query('COMMIT');
    return await Promise.all([x, y]);
  } finally {
    await gate.query('ROLLBACK').catch(() => undefined);
    gate.release();
  }
}
export const won = (r: Awaited<ReturnType<typeof settle>>) =>
  r.ok && (r.value as { outcome?: string }).outcome === 'succeeded';
