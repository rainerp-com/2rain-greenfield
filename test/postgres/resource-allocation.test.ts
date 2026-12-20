// postgres-suite: postgres-135 (estimate 240 s)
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
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import pg from 'pg';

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
  COMPANY,
  NS,
  withAgentWorlds,
  type AgentWorld,
  type AgentWorlds,
} from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredOperationDefinition,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Row = Record<string, unknown>;
type World = AgentWorld & { close(): Promise<void> };
const id = (local: string) => `${NS}:${local}`;
const entity = (local: string) => id(`entity.custom_${local}`);
const PAIRS = [
  { owner: 'rental_order', resource: 'asset', role: 'asset' },
  { owner: 'work_order', resource: 'technician', role: 'technician' },
  { owner: 'delivery', resource: 'vehicle', role: 'vehicle' },
] as const;
const day = '2031-05-06';
const interval = (start: string, end: string) => ({
  kind: 'time',
  start: `${day}T${start}`,
  end: `${day}T${end}`,
});

function applied(base: Row, chain: readonly CustomizationPatch[]): Row {
  const result = applyCustomizationPatches(base, chain);
  assert.equal(
    result.status,
    'applied',
    JSON.stringify(result.status === 'applied' ? null : result).slice(0, 800),
  );
  return (result as { authored: Row }).authored;
}

const recordType = (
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
function allocationChain(base: Row): CustomizationPatch[] {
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

let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
function allocationRelease() {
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

let worlds!: AgentWorlds;
let release!: () => void;
let running!: Promise<unknown>;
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

const fresh = (name: string) =>
  worlds.fresh(name, allocationRelease()) as Promise<World>;
const field = (local: string, name: string) =>
  id(`field.custom_${local}_${name}`);
type Booking = { bookingId: string; revision: number; state: string };
const holdIn = async (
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
const commandIn = async (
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
const move = async (w: World, recordId: string, verb: 'cancel' | 'reopen') =>
  w.invoke(`custom_work_order_action_${verb}`, {
    recordId,
    expectedRevision: (await w.read('custom_work_order', recordId)).revision,
  });
const live = (admin: pg.Pool, recordId: string) =>
  admin
    .query<{ n: number }>(
      `SELECT count(*)::int AS n FROM platform.booking_commitments c
         JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE o.record_id=$1 AND c.state IN ('hold','confirmed','inUse')`,
      [recordId],
    )
    .then((r) => r.rows[0]!.n);

test('one block allocates an asset, a technician and a vehicle; a second confirmed allocation of a capacity-1 resource is refused', async () => {
  const w = await fresh('allocation-overlap');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    // One engine and one set of rows: every pair lands in the same tables.
    const rows = new Set<string>();
    for (const pair of PAIRS) {
      const resource = await w.create(`custom_${pair.resource}`, {
        name: `${pair.resource} 1`,
        ...(pair.resource === 'technician' ? { skill: 'Electrical' } : {}),
      });
      const values = (name: string) => ({
        name,
        ...(pair.owner === 'work_order' ? { skill: 'Electrical' } : {}),
      });
      const first = await w.create(`custom_${pair.owner}`, values('First'));
      const second = await w.create(`custom_${pair.owner}`, values('Second'));
      const a = await holdIn(
        w,
        pair.owner,
        pair.role,
        first.recordId,
        resource.recordId,
        '09:00',
        '12:00',
      );
      assert.equal(a.state, 'hold', pair.owner);
      const confirmed = await commandIn(
        w,
        pair.owner,
        pair.role,
        'confirm',
        first.recordId,
        a,
      );
      assert.equal(confirmed.outcome, 'succeeded', pair.owner);
      // The overlapping second allocation of the same capacity-1 resource.
      await assert.rejects(
        holdIn(
          w,
          pair.owner,
          pair.role,
          second.recordId,
          resource.recordId,
          '11:00',
          '13:00',
        ),
        { message: 'booking.noLongerAvailable' },
        `${pair.owner}: an overlapping allocation of a capacity-1 ${pair.resource} was accepted`,
      );
      // Back to back is not an overlap.
      const next = await holdIn(
        w,
        pair.owner,
        pair.role,
        second.recordId,
        resource.recordId,
        '12:00',
        '13:00',
      );
      assert.equal(next.state, 'hold', pair.owner);
      const found = await admin.query<{ entity_id: string }>(
        `SELECT DISTINCT d.entity_id FROM platform.booking_commitments c
           JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
          WHERE d.record_id=$1`,
        [resource.recordId],
      );
      assert.deepEqual(
        found.rows.map((r) => r.entity_id),
        [entity(pair.resource)],
      );
      rows.add(entity(pair.resource));
    }
    assert.equal(rows.size, 3);
  } finally {
    await admin.end();
    await w.close();
  }
});

test("a technician is matched by skill, and another company's technician is never allocated", async () => {
  const w = await fresh('allocation-company');
  try {
    const plumber = await w.create('custom_technician', {
      name: 'Plumber',
      skill: 'Plumbing',
    });
    const order = await w.create('custom_work_order', {
      name: 'Rewire',
      skill: 'Electrical',
    });
    await assert.rejects(
      holdIn(
        w,
        'work_order',
        'technician',
        order.recordId,
        plumber.recordId,
        '09:00',
        '10:00',
      ),
      { message: 'booking.resourceIneligible' },
    );
    const otherCompany = randomUUID();
    const company = await w.invoke('legal_entity_create', {
      recordId: otherCompany,
      values: {
        [`${NS}:field.legal_entity_code`]: 'RA-B',
        [`${NS}:field.legal_entity_name`]: 'Second company',
        [`${NS}:field.legal_entity_is_default`]: false,
        [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
      },
    });
    assert.equal(company.outcome, 'succeeded', JSON.stringify(company));
    const foreignId = randomUUID();
    const foreign = await w.invoke('custom_technician_create', {
      recordId: foreignId,
      legalEntityId: otherCompany,
      values: {
        [field('technician', 'name')]: 'Electrician B',
        [field('technician', 'skill')]: 'Electrical',
      },
      relations: {},
    });
    assert.equal(foreign.outcome, 'succeeded', JSON.stringify(foreign));
    assert.notEqual(otherCompany, COMPANY);
    await assert.rejects(
      holdIn(
        w,
        'work_order',
        'technician',
        order.recordId,
        foreignId,
        '09:00',
        '10:00',
      ),
      { message: 'booking.endpointUnavailable' },
      "another company's technician was allocated",
    );
  } finally {
    await w.close();
  }
});

test('a work order cannot be cancelled while it holds a technician; once given back it cancels', async () => {
  const w = await fresh('allocation-release');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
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
    const confirmed = await commandIn(
      w,
      'work_order',
      'technician',
      'confirm',
      order.recordId,
      held,
    );
    assert.equal(confirmed.outcome, 'succeeded');
    await assert.rejects(
      move(w, order.recordId, 'cancel'),
      (error: unknown) =>
        /Cancel or return the booking/u.test(String(error)) ||
        /MODULE_OPERATION_PRECONDITION_REFUSED/u.test(
          JSON.stringify(error, Object.getOwnPropertyNames(error as object)),
        ),
      'a work order was cancelled while keeping its technician',
    );
    // Nothing moved: still Open, still one live allocation.
    const state = id('derived_state_field.machine.custom_work_order');
    assert.equal(
      (await w.read('custom_work_order', order.recordId)).values[state],
      id('state.custom_work_order_open'),
    );
    assert.equal(await live(admin, order.recordId), 1);
    const cancelled = await commandIn(
      w,
      'work_order',
      'technician',
      'cancel',
      order.recordId,
      { bookingId: held.bookingId, revision: 2 },
    );
    assert.equal(cancelled.outcome, 'succeeded');
    assert.equal(
      (await move(w, order.recordId, 'cancel')).outcome,
      'succeeded',
    );
    assert.equal(
      (await w.read('custom_work_order', order.recordId)).values[state],
      id('state.custom_work_order_cancelled'),
    );
    assert.equal(await live(admin, order.recordId), 0);
    // Outside Open the technician cannot be held again (the state limit).
    await assert.rejects(
      holdIn(
        w,
        'work_order',
        'technician',
        order.recordId,
        tech.recordId,
        '13:00',
        '14:00',
      ),
      { message: 'booking.ownerStateNotAllowed' },
    );
  } finally {
    await admin.end();
    await w.close();
  }
});

const STATE_FIELD = id('derived_state_field.machine.custom_work_order');
const OPEN = id('state.custom_work_order_open');
const CANCELLED = id('state.custom_work_order_cancelled');
const refusedRelease = (error: unknown) =>
  /bookingReleaseRequired|Cancel or return the booking/u.test(
    JSON.stringify(error, Object.getOwnPropertyNames(error as object)),
  );
/** A work order with technician Sam held and confirmed 09:00-12:00. */
async function confirmedOrder(w: World) {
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
const viewOf = (w: World) =>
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
const WRITERS = [
  'document stock (document-stock.ts)',
  'line stock (line-stock-draft.ts)',
  'fulfilment (fulfillment-lifecycle.ts)',
  'purchasing (purchasing-order-lifecycle.ts)',
  'posting (open-item-capability-executor.ts)',
  'settlement (settlement-capability-executor.ts)',
] as const;

test('every writer of the work order state, and archive, is refused while the technician is live; once given back each goes through', async () => {
  const w = await fresh('allocation-writers');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const { order, booking } = await confirmedOrder(w);
    const view = await viewOf(w);
    const cancel = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find(
      (o) => o.operationId === id('operation.custom_work_order_action_cancel'),
    )!;
    assert.equal(cancel.effect.kind, 'transitionStateEffect');
    const move = {
      entityId: entity('work_order'),
      stateFieldId: STATE_FIELD,
      fromStateId: OPEN,
      toStateId: CANCELLED,
      recordId: order.recordId,
      legalEntityId: COMPANY,
    };
    const writers: [string, RegisteredOperationDefinition][] = [
      ['a person moving it (module-runtime-interpreter.ts)', cancel],
      ...WRITERS.map(
        (name, i) =>
          [
            name,
            {
              ...cancel,
              operationId: id(`operation.release_probe_${i}`),
              effect: {
                kind: 'registeredCapabilityEffect',
                capability: { targetId: `northstar.probe:capability.${i}` },
                moves: [move],
              },
            } as unknown as RegisteredOperationDefinition,
          ] as [string, RegisteredOperationDefinition],
      ),
    ];
    const { rows } = await admin.query<{ t: string; e: string }>(
      `SELECT tenant_id::text AS t, environment_id::text AS e FROM platform.booking_owner_cursors WHERE record_id=$1`,
      [order.recordId],
    );
    // Loaded after the runtime (its module and the interpreter import each other).
    const { assertRecordStateMove } =
      await import('../../packages/postgres-provider/src/record-state-move.js');
    const asWriter = async (writer: RegisteredOperationDefinition) => {
      const client = await admin.connect();
      try {
        await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
        await client.query(
          `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)`,
          [rows[0]!.t, rows[0]!.e],
        );
        await assertRecordStateMove(client, view, writer, move);
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    };
    for (const [name, writer] of writers)
      await assert.rejects(
        asWriter(writer),
        refusedRelease,
        `${name} moved a work order out of Open while its technician was live`,
      );
    // Archive, through the runtime: refused by the archive writer's own check
    // (require_record_archivable, 0088: any live booking), nothing changed.
    const archive = await settle(
      w.invoke('custom_work_order_archive', {
        recordId: order.recordId,
        expectedRevision: (await w.read('custom_work_order', order.recordId))
          .revision,
      }),
    );
    assert.equal(
      archive.ok ? 'archived' : (archive.error as { code?: string }).code,
      'MODULE_PROVIDER_FAILURE',
      'a work order was archived while keeping its technician',
    );
    assert.equal(await live(admin, order.recordId), 1);
    assert.equal(
      (await w.read('custom_work_order', order.recordId)).values[STATE_FIELD],
      OPEN,
    );
    // Given back: every writer's check passes, and archive goes through.
    assert.equal(
      (
        await commandIn(
          w,
          'work_order',
          'technician',
          'cancel',
          order.recordId,
          booking,
        )
      ).outcome,
      'succeeded',
    );
    for (const [, writer] of writers) await asWriter(writer);
    const archived = await w.invoke('custom_work_order_archive', {
      recordId: order.recordId,
      expectedRevision: (await w.read('custom_work_order', order.recordId))
        .revision,
    });
    assert.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
  } finally {
    await admin.end();
    await w.close();
  }
});

/** The work order's physical table, found by the record it holds. */
async function ownerTable(admin: pg.Pool, recordId: string) {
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
async function waiters(admin: pg.Pool, database: string, n: number) {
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
const settle = (p: Promise<unknown>) =>
  p.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );

test('a Hold and a Cancel racing on the same work order: in either order the work order never ends Cancelled with a live technician', async () => {
  const w = await fresh('allocation-race');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const tech = await w.create('custom_technician', {
      name: 'Sam',
      skill: 'Electrical',
    });
    for (const first of ['hold', 'cancel'] as const) {
      const order = await w.create('custom_work_order', {
        name: `Race ${first}`,
        skill: 'Electrical',
      });
      const table = await ownerTable(admin, order.recordId);
      const revision = (await w.read('custom_work_order', order.recordId))
        .revision;
      const hold = () =>
        w.invoke('custom_work_order_technician_hold', {
          recordId: order.recordId,
          expectedRevision: revision,
          arguments: {
            resourceId: tech.recordId,
            quantity: '1',
            interval: interval(
              first === 'hold' ? '09:00' : '13:00',
              first === 'hold' ? '10:00' : '14:00',
            ),
          },
        });
      const cancel = () =>
        w.invoke('custom_work_order_action_cancel', {
          recordId: order.recordId,
          expectedRevision: revision,
        });
      // A third session holds the work order's row; both requests queue behind
      // it in a known order, and run as soon as it lets go.
      const gate = await admin.connect();
      try {
        await gate.query('BEGIN');
        await gate.query(
          `SELECT 1 FROM north_star_module.${JSON.stringify(table)} WHERE record_id=$1 FOR UPDATE`,
          [order.recordId],
        );
        const a = settle(first === 'hold' ? hold() : cancel());
        await waiters(admin, w.databaseName, 1);
        const b = settle(first === 'hold' ? cancel() : hold());
        await waiters(admin, w.databaseName, 2);
        await gate.query('COMMIT');
        const [x, y] = await Promise.all([a, b]);
        const [held, moved] = first === 'hold' ? [x, y] : [y, x];
        const ok = (r: Awaited<ReturnType<typeof settle>>) =>
          r.ok && (r.value as { outcome?: string }).outcome === 'succeeded';
        const state = (await w.read('custom_work_order', order.recordId))
          .values[STATE_FIELD];
        const n = await live(admin, order.recordId);
        assert.ok(
          !(state === CANCELLED && n > 0),
          `${first} first: the work order is Cancelled with ${n} live technician booking(s)`,
        );
        // Whoever took the row first wins; the other is refused.
        if (first === 'hold') {
          assert.ok(
            ok(held),
            `hold first: ${JSON.stringify(held).slice(0, 400)}`,
          );
          assert.ok(!ok(moved), 'hold first: the cancel went through');
          // Refused by the release check itself (the Hold leaves the work
          // order's revision alone), not by a stale revision.
          assert.equal(
            moved.ok
              ? null
              : (moved.error as { details?: { reason?: string } }).details
                  ?.reason,
            'bookingReleaseRequired',
          );
          assert.deepEqual([state, n], [OPEN, 1]);
        } else {
          assert.ok(
            ok(moved),
            `cancel first: ${JSON.stringify(moved).slice(0, 400)}`,
          );
          assert.ok(!ok(held), 'cancel first: the hold went through');
          assert.deepEqual([state, n], [CANCELLED, 0]);
        }
      } finally {
        await gate.query('ROLLBACK').catch(() => undefined);
        gate.release();
      }
    }
  } finally {
    await admin.end();
    await w.close();
  }
});

test('a Cancel running under REPEATABLE READ while a Hold commits ahead of it is refused, never answered from a stale snapshot', async (t) => {
  // Only the Cancel's transaction opens at REPEATABLE READ (the runtime opens
  // plain BEGIN, READ COMMITTED by default); its snapshot predates the Hold.
  const query = pg.Client.prototype.query;
  let repeatable = false;
  t.mock.method(
    pg.Client.prototype,
    'query',
    function (this: pg.Client, ...args: unknown[]) {
      if (repeatable && args[0] === 'BEGIN')
        args[0] = 'BEGIN ISOLATION LEVEL REPEATABLE READ';
      return Reflect.apply(query, this, args);
    },
  );
  const w = await fresh('allocation-isolation');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const tech = await w.create('custom_technician', {
      name: 'Sam',
      skill: 'Electrical',
    });
    const order = await w.create('custom_work_order', {
      name: 'Stale',
      skill: 'Electrical',
    });
    const table = await ownerTable(admin, order.recordId);
    const revision = (await w.read('custom_work_order', order.recordId))
      .revision;
    const gate = await admin.connect();
    try {
      await gate.query('BEGIN');
      await gate.query(
        `SELECT 1 FROM north_star_module.${JSON.stringify(table)} WHERE record_id=$1 FOR UPDATE`,
        [order.recordId],
      );
      const held = settle(
        w.invoke('custom_work_order_technician_hold', {
          recordId: order.recordId,
          expectedRevision: revision,
          arguments: {
            resourceId: tech.recordId,
            quantity: '1',
            interval: interval('09:00', '10:00'),
          },
        }),
      );
      await waiters(admin, w.databaseName, 1);
      repeatable = true;
      const moved = settle(
        w.invoke('custom_work_order_action_cancel', {
          recordId: order.recordId,
          expectedRevision: revision,
        }),
      );
      await waiters(admin, w.databaseName, 2);
      repeatable = false;
      await gate.query('COMMIT');
      const [h, m] = await Promise.all([held, moved]);
      assert.ok(
        h.ok && (h.value as { outcome?: string }).outcome === 'succeeded',
        JSON.stringify(h).slice(0, 400),
      );
      const state = (await w.read('custom_work_order', order.recordId)).values[
        STATE_FIELD
      ];
      const n = await live(admin, order.recordId);
      assert.ok(
        !(state === CANCELLED && n > 0),
        `a stale snapshot let the work order be cancelled with ${n} live technician booking(s)`,
      );
      assert.deepEqual([state, n], [OPEN, 1]);
      // booking.releaseNeedsReadCommitted (a database refusal, P0001).
      assert.equal(
        m.ok
          ? null
          : (m.error as { providerMetadata?: { sqlstate?: string } })
              .providerMetadata?.sqlstate,
        'P0001',
      );
    } finally {
      repeatable = false;
      await gate.query('ROLLBACK').catch(() => undefined);
      gate.release();
    }
  } finally {
    await admin.end();
    await w.close();
  }
});

const holdOn = async (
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

test('a technician is allocated only inside working hours on working days, and never on a day off', async () => {
  const w = await fresh('allocation-calendar');
  try {
    const sam = await w.create('custom_technician', {
      name: 'Sam',
      skill: 'Electrical',
    });
    const kim = await w.create('custom_technician', {
      name: 'Kim',
      skill: 'Electrical',
    });
    const order = () =>
      w.create('custom_work_order', { name: 'Job', skill: 'Electrical' });
    const hold = 'custom_work_order_technician_hold';
    const on = 'work_order' as const;
    // 07:00 is before working hours; Saturday is not a working day.
    await assert.rejects(
      holdOn(
        w,
        on,
        hold,
        (await order()).recordId,
        sam.recordId,
        day,
        '07:00',
        '09:00',
      ),
      { message: 'booking.outsideWorkingCalendar' },
      'a technician was allocated outside the working calendar',
    );
    await assert.rejects(
      holdOn(
        w,
        on,
        hold,
        (await order()).recordId,
        sam.recordId,
        '2031-05-10',
        '09:00',
        '10:00',
      ),
      { message: 'booking.outsideWorkingCalendar' },
      'a technician was allocated on a day that is not a working day',
    );
    // A day off, kept as an owner-built record linking the technician.
    await w.create(
      'custom_time_off',
      { name: 'Leave', from: day, to: day },
      { technician: sam.recordId },
    );
    await assert.rejects(
      holdOn(
        w,
        on,
        hold,
        (await order()).recordId,
        sam.recordId,
        day,
        '09:00',
        '10:00',
      ),
      { message: 'booking.resourceTimeOff' },
      'a technician was allocated on a day off',
    );
    // Inside the calendar, on another technician (no day off), it is held.
    const held = await holdOn(
      w,
      on,
      hold,
      (await order()).recordId,
      kim.recordId,
      day,
      '08:00',
      '17:00',
    );
    assert.equal(held.state, 'hold');
    // The next working day, Sam works again.
    const next = await holdOn(
      w,
      on,
      hold,
      (await order()).recordId,
      sam.recordId,
      '2031-05-07',
      '09:00',
      '10:00',
    );
    assert.equal(next.state, 'hold');
  } finally {
    await w.close();
  }
});

test('a vehicle with capacity two takes two overlapping deliveries and refuses a third; only the Overbook action, under its own permission, exceeds it', async () => {
  const w = await fresh('allocation-capacity');
  try {
    const van = await w.create('custom_vehicle', {
      name: 'Van',
      capacity: '2',
    });
    const delivery = () => w.create('custom_delivery', { name: 'Drop' });
    const hold = 'custom_delivery_vehicle_hold';
    const on = 'delivery' as const;
    const a = await holdOn(
      w,
      on,
      hold,
      (await delivery()).recordId,
      van.recordId,
      day,
      '09:00',
      '12:00',
    );
    const b = await holdOn(
      w,
      on,
      hold,
      (await delivery()).recordId,
      van.recordId,
      day,
      '10:00',
      '11:00',
    );
    assert.deepEqual([a.state, b.state], ['hold', 'hold']);
    const third = await delivery();
    await assert.rejects(
      holdOn(w, on, hold, third.recordId, van.recordId, day, '10:30', '11:30'),
      { message: 'booking.noLongerAvailable' },
      'a third overlapping delivery was allocated on a capacity-2 vehicle',
    );
    // After 11:00 one place is free again.
    const c = await holdOn(
      w,
      on,
      hold,
      (await delivery()).recordId,
      van.recordId,
      day,
      '11:00',
      '12:00',
    );
    assert.equal(c.state, 'hold');
    // The Overbook action exceeds the capacity; it runs under its own
    // permission, not the delivery's edit permission.
    const over = await holdOn(
      w,
      on,
      `${hold}_overbook`,
      third.recordId,
      van.recordId,
      day,
      '10:30',
      '11:30',
    );
    assert.equal(over.state, 'hold');
    const view = await viewOf(w);
    const catalog = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    );
    const permissionOf = (local: string) =>
      catalog.find((o) => o.operationId === id(`operation.${local}`))!
        .permissionId;
    assert.equal(
      permissionOf(`${hold}_overbook`),
      id('permission.custom_delivery_vehicle_hold_overbook'),
    );
    assert.notEqual(permissionOf(`${hold}_overbook`), permissionOf(hold));
  } finally {
    await w.close();
  }
});

// ---------------------------------------------------------------------------
// Review fixes (RESOURCE-ALLOCATION-1 fix lane, orchestrator rulings 1-5).

test('the plan binds the technician, not the role: a Technician role added after the plan refuses 07:00, a non-working day and a day off', async () => {
  const w = await fresh('allocation-later-role');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const sam = await w.create('custom_technician', {
      name: 'Sam',
      skill: 'Electrical',
    });
    const inspection = () => w.create('custom_inspection', { name: 'Check' });
    const hold = 'custom_inspection_technician_hold';
    // The later role's own Hold carries no plan (it was declared afterwards).
    const view = await viewOf(w);
    const later = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find((o) => o.operationId === id(`operation.${hold}`))! as unknown as {
      booking: Row;
    };
    assert.equal(later.booking.resourcePlan, undefined);
    const holdInspection = async (date: string, start: string, end: string) => {
      const record = await inspection();
      return (
        await w.invoke(hold, {
          recordId: record.recordId,
          expectedRevision: (await w.read('custom_inspection', record.recordId))
            .revision,
          arguments: {
            resourceId: sam.recordId,
            quantity: '1',
            interval: {
              kind: 'time',
              start: `${date}T${start}`,
              end: `${date}T${end}`,
            },
          },
        })
      ).capabilityResult as Booking;
    };
    await assert.rejects(
      holdInspection(day, '03:00', '04:00'),
      { message: 'booking.outsideWorkingCalendar' },
      'a role added after the plan booked the technician outside working hours',
    );
    await assert.rejects(
      holdInspection('2031-05-11', '09:00', '10:00'),
      { message: 'booking.outsideWorkingCalendar' },
      'a role added after the plan booked the technician on a Sunday',
    );
    await w.create(
      'custom_time_off',
      { name: 'Leave', from: '2031-05-08', to: '2031-05-08' },
      { technician: sam.recordId },
    );
    await assert.rejects(
      holdInspection('2031-05-08', '09:00', '10:00'),
      { message: 'booking.resourceTimeOff' },
      'a role added after the plan booked the technician on his day off',
    );
    const ok = await holdInspection(day, '09:00', '10:00');
    assert.equal(ok.state, 'hold');
    // The row carries the resource's current plan, so the count sees it.
    const { rows } = await admin.query<{ planned: boolean }>(
      `SELECT binding ? 'resourcePlan' AS planned FROM platform.booking_commitments WHERE booking_id=$1`,
      [ok.bookingId],
    );
    assert.equal(rows[0]!.planned, true);
    // And a work order's role meets the inspection's booking (one technician).
    await assert.rejects(
      holdIn(
        w,
        'work_order',
        'technician',
        (
          await w.create('custom_work_order', {
            name: 'Job',
            skill: 'Electrical',
          })
        ).recordId,
        sam.recordId,
        '09:30',
        '10:30',
      ),
      { message: 'booking.noLongerAvailable' },
    );
  } finally {
    await admin.end();
    await w.close();
  }
});

test('a calendar and a day off are checked again on Confirm and on Change hours', async () => {
  const w = await fresh('allocation-recheck');
  try {
    const sam = await w.create('custom_technician', {
      name: 'Sam',
      skill: 'Electrical',
    });
    const order = await w.create('custom_work_order', {
      name: 'Job',
      skill: 'Electrical',
    });
    const held = await holdIn(
      w,
      'work_order',
      'technician',
      order.recordId,
      sam.recordId,
      '09:00',
      '10:00',
    );
    // Change hours to start before opening: refused, nothing moves.
    await assert.rejects(
      w.invoke('custom_work_order_technician_change_interval', {
        recordId: order.recordId,
        expectedRevision: (await w.read('custom_work_order', order.recordId))
          .revision,
        arguments: {
          bookingId: held.bookingId,
          bookingRevision: held.revision,
          interval: interval('06:00', '10:00'),
        },
      }),
      { message: 'booking.outsideWorkingCalendar' },
      'Change hours moved a booking outside the working calendar',
    );
    // A day off recorded after the hold: Confirm is refused.
    await w.create(
      'custom_time_off',
      { name: 'Sick', from: day, to: day },
      { technician: sam.recordId },
    );
    await assert.rejects(
      commandIn(w, 'work_order', 'technician', 'confirm', order.recordId, held),
      { message: 'booking.resourceTimeOff' },
      'a booking was confirmed on a day off',
    );
  } finally {
    await w.close();
  }
});

test('a day-off record whose To is before its From refuses that technician with a readable code, and never another technician', async () => {
  const w = await fresh('allocation-bad-day-off');
  try {
    const sam = await w.create('custom_technician', {
      name: 'Sam',
      skill: 'Electrical',
    });
    const kim = await w.create('custom_technician', {
      name: 'Kim',
      skill: 'Electrical',
    });
    await w.create(
      'custom_time_off',
      { name: 'Typo', from: '2031-05-09', to: '2031-05-01' },
      { technician: sam.recordId },
    );
    const order = () =>
      w.create('custom_work_order', { name: 'Job', skill: 'Electrical' });
    await assert.rejects(
      holdIn(
        w,
        'work_order',
        'technician',
        (await order()).recordId,
        sam.recordId,
        '09:00',
        '10:00',
      ),
      { message: 'booking.invalidResourceTimeOff' },
      'a malformed day off was ignored or answered with a range error',
    );
    const held = await holdIn(
      w,
      'work_order',
      'technician',
      (await order()).recordId,
      kim.recordId,
      '09:00',
      '10:00',
    );
    assert.equal(
      held.state,
      'hold',
      "another technician's bad day off broke Kim",
    );
  } finally {
    await w.close();
  }
});

/** Two holds of the same resource queued behind its diary row, then released together. */
async function raceTwo(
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
const won = (r: Awaited<ReturnType<typeof settle>>) =>
  r.ok && (r.value as { outcome?: string }).outcome === 'succeeded';

test('two sessions taking the last place: exactly one wins, for a capacity-1 plan and for the last of two places', async () => {
  const w = await fresh('allocation-last-place');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  const holdOp = async (
    local: string,
    owner: string,
    recordId: string,
    resourceId: string,
  ) =>
    w.invoke(local, {
      recordId,
      expectedRevision: (await w.read(owner, recordId)).revision,
      arguments: {
        resourceId,
        quantity: '1',
        interval: interval('10:00', '11:00'),
      },
    });
  try {
    // Capacity 1 under a plan (the technician leaves the exclusion).
    const sam = await w.create('custom_technician', {
      name: 'Sam',
      skill: 'Electrical',
    });
    const orders = await Promise.all(
      [1, 2, 3].map((n) =>
        w.create('custom_work_order', {
          name: `Job ${n}`,
          skill: 'Electrical',
        }),
      ),
    );
    // A first booking elsewhere in the day creates the technician's diary row.
    await holdIn(
      w,
      'work_order',
      'technician',
      orders[0]!.recordId,
      sam.recordId,
      '14:00',
      '15:00',
    );
    const one = await raceTwo(
      w,
      admin,
      sam.recordId,
      () =>
        holdOp(
          'custom_work_order_technician_hold',
          'custom_work_order',
          orders[1]!.recordId,
          sam.recordId,
        ),
      () =>
        holdOp(
          'custom_work_order_technician_hold',
          'custom_work_order',
          orders[2]!.recordId,
          sam.recordId,
        ),
    );
    assert.equal(
      one.filter(won).length,
      1,
      `two sessions both took the only place of a planned technician: ${JSON.stringify(one).slice(0, 400)}`,
    );
    // Capacity 2, one place taken: the last place goes to one session only.
    const van = await w.create('custom_vehicle', {
      name: 'Van',
      capacity: '2',
    });
    const drops = await Promise.all(
      [1, 2, 3].map(() => w.create('custom_delivery', { name: 'Drop' })),
    );
    const first = await holdOp(
      'custom_delivery_vehicle_hold',
      'custom_delivery',
      drops[0]!.recordId,
      van.recordId,
    );
    assert.equal(first.outcome, 'succeeded');
    const two = await raceTwo(
      w,
      admin,
      van.recordId,
      () =>
        holdOp(
          'custom_delivery_vehicle_hold',
          'custom_delivery',
          drops[1]!.recordId,
          van.recordId,
        ),
      () =>
        holdOp(
          'custom_delivery_vehicle_hold',
          'custom_delivery',
          drops[2]!.recordId,
          van.recordId,
        ),
    );
    assert.equal(
      two.filter(won).length,
      1,
      `two sessions both took the last place of a capacity-2 vehicle: ${JSON.stringify(two).slice(0, 400)}`,
    );
    const { rows } = await admin.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM platform.booking_commitments c JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
        WHERE d.record_id=$1 AND c.state IN ('hold','confirmed','inUse')`,
      [van.recordId],
    );
    assert.equal(rows[0]!.n, 2);
  } finally {
    await admin.end();
    await w.close();
  }
});

test('an ordinary booking row (a class placement keeps its class binding) never overlaps a plan row of the same resource', async () => {
  const w = await fresh('allocation-ordinary-vs-plan');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const van = await w.create('custom_vehicle', {
      name: 'Van',
      capacity: '2',
    });
    const drop = await w.create('custom_delivery', { name: 'Drop' });
    const held = await holdOn(
      w,
      'delivery',
      'custom_delivery_vehicle_hold',
      drop.recordId,
      van.recordId,
      day,
      '09:00',
      '12:00',
    );
    // A placement-shaped row (parent set, no plan stamped): every writer passes
    // the same trigger, so a direct insert is refused like a class placement.
    await assert.rejects(
      admin.query(
        `INSERT INTO platform.booking_commitments (tenant_id,environment_id,owner_key,slot_id,resource_key,kind,assigned_unit_key,parent_id,
           fulfilment_mode,binding,calendar,entered_interval,agreed_interval,occupied_interval,quantity,unit,state,deadline,revision)
         SELECT tenant_id,environment_id,owner_key,slot_id,resource_key,kind,assigned_unit_key,booking_id,
           fulfilment_mode,binding-'resourcePlan',calendar,entered_interval,agreed_interval,occupied_interval,1,unit,'confirmed',deadline,1
           FROM platform.booking_commitments WHERE booking_id=$1`,
        [held.bookingId],
      ),
      (error: unknown) =>
        /booking\.noLongerAvailable/u.test(String(error)) ||
        /exclusion/u.test(String(error)),
      'an ordinary row was written over a plan row of the same vehicle',
    );
    // A class placement on a planned technician (it keeps its class binding,
    // no plan of its own) still meets the technician's calendar: the plan is
    // read from the resource, whatever binding made the row.
    const sam = await w.create('custom_technician', {
      name: 'Sam',
      skill: 'Electrical',
    });
    const job = await w.create('custom_work_order', {
      name: 'Job',
      skill: 'Electrical',
    });
    const parent = await holdIn(
      w,
      'work_order',
      'technician',
      job.recordId,
      sam.recordId,
      '09:00',
      '10:00',
    );
    // The other row guards (fixed unit, eligibility) are switched off inside
    // this rolled-back transaction, so only the plan trigger answers.
    const client = await admin.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'ALTER TABLE platform.booking_commitments DISABLE TRIGGER booking_check_eligibility, DISABLE TRIGGER booking_guard_fixed_unit',
      );
      await assert.rejects(
        client.query(
          `INSERT INTO platform.booking_commitments (tenant_id,environment_id,owner_key,slot_id,resource_key,kind,assigned_unit_key,parent_id,
           fulfilment_mode,binding,calendar,entered_interval,agreed_interval,occupied_interval,quantity,unit,state,deadline,revision)
         SELECT tenant_id,environment_id,owner_key,slot_id,resource_key,kind,assigned_unit_key,booking_id,
           fulfilment_mode,binding-'resourcePlan',calendar,entered_interval,
           tstzrange(lower(agreed_interval)-interval '6 hours',upper(agreed_interval)-interval '6 hours','[)'),
           tstzrange(lower(occupied_interval)-interval '6 hours',upper(occupied_interval)-interval '6 hours','[)'),
           1,unit,'confirmed',deadline,1
           FROM platform.booking_commitments WHERE booking_id=$1`,
          [parent.bookingId],
        ),
        /booking\.outsideWorkingCalendar/u,
        'a class placement booked a planned technician outside working hours',
      );
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  } finally {
    await admin.end();
    await w.close();
  }
});

test('find first available: the earliest start each technician can take, past bookings, days off and closed days', async () => {
  const w = await fresh('allocation-first-available');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const sam = await w.create('custom_technician', {
      name: 'Sam',
      skill: 'Electrical',
    });
    const kim = await w.create('custom_technician', {
      name: 'Kim',
      skill: 'Electrical',
    });
    const plumber = await w.create('custom_technician', {
      name: 'Pat',
      skill: 'Plumbing',
    });
    await w.create(
      'custom_time_off',
      { name: 'Leave', from: day, to: day },
      { technician: sam.recordId },
    );
    const busy = await w.create('custom_work_order', {
      name: 'Busy',
      skill: 'Electrical',
    });
    await holdIn(
      w,
      'work_order',
      'technician',
      busy.recordId,
      kim.recordId,
      '08:00',
      '12:00',
    );
    const job = await w.create('custom_work_order', {
      name: 'Job',
      skill: 'Electrical',
    });
    const { rows } = await admin.query<{ zone: string }>(
      `SELECT time_zone AS zone FROM platform.inventory_tenant_calendars LIMIT 1`,
    );
    const zone = rows[0]!.zone;
    const local = async (at: string | null) =>
      at === null
        ? null
        : (
            await admin.query<{ x: string }>(
              `SELECT to_char($1::timestamptz AT TIME ZONE $2,'YYYY-MM-DD"T"HH24:MI') AS x`,
              [at, zone],
            )
          ).rows[0]!.x;
    const bound = async (date: string) =>
      (
        await admin.query<{ x: string }>(
          `SELECT to_char(($1::timestamp AT TIME ZONE $2) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS x`,
          [`${date}T00:00`, zone],
        )
      ).rows[0]!.x;
    const result = await w.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      async (view) =>
        w.runtime.queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: `${NS}:query.custom_technician_availability`,
          arguments: {
            recordId: sam.recordId,
            [`${NS}:parameter.custom_technician_get_legal_entity_scope`]:
              COMPANY,
            availability: {
              from: await bound(day),
              until: await bound('2031-05-10'),
              among: [kim.recordId, plumber.recordId],
              work: {
                operationId: id('operation.custom_work_order_technician_hold'),
                recordId: job.recordId,
                companyId: COMPANY,
              },
              first: { seconds: 2 * 3600 },
            },
          },
        }),
    );
    assert.equal(result.outcome, 'exact', JSON.stringify(result).slice(0, 600));
    const value = Object.values(result.records[0]!.values).find(
      (v) => v && typeof v === 'object' && 'firstAvailable' in (v as object),
    ) as {
      firstAvailable: {
        resources: { recordId: string; start: string | null }[];
        first: { recordId: string; start: string } | null;
      };
    };
    assert.ok(value, 'no find-first-available answer on the availability read');
    const byId = new Map(
      value.firstAvailable.resources.map((r) => [
        r.recordId.toLowerCase(),
        r.start,
      ]),
    );
    // Pat lacks the skill: never offered.
    assert.equal(
      byId.has(plumber.recordId.toLowerCase()),
      false,
      'an ineligible technician was offered',
    );
    assert.equal(
      await local(byId.get(kim.recordId.toLowerCase()) ?? null),
      `${day}T12:00`,
      'Kim: the first working hour after the morning booking (never before opening)',
    );
    assert.equal(
      await local(byId.get(sam.recordId.toLowerCase()) ?? null),
      '2031-05-07T08:00',
      'Sam: the working day after his day off',
    );
    assert.equal(
      value.firstAvailable.first?.recordId.toLowerCase(),
      kim.recordId.toLowerCase(),
    );
    // The answer is what the writer accepts: Kim at 12:00-14:00 holds.
    const taken = await holdIn(
      w,
      'work_order',
      'technician',
      job.recordId,
      kim.recordId,
      '12:00',
      '14:00',
    );
    assert.equal(taken.state, 'hold');
  } finally {
    await admin.end();
    await w.close();
  }
});

test('Overbook is explicit-only: a role with every permission does not hold it until it is granted by name', async () => {
  const w = await fresh('allocation-overbook-explicit');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const overbook = id('permission.custom_delivery_vehicle_hold_overbook');
    const { tenantId, environmentId } = w.runtime.identity;
    // The staff role catalog: every "all" role leaves the Overbook permission out.
    const roles = await admin.query<{
      role_key: string;
      grants: [string, string][];
    }>(
      `SELECT role_key, grants FROM north_star_internal.staff_role_catalog($1,$2)`,
      [tenantId, environmentId],
    );
    const authored = JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Row;
    const allRoles = ((authored.staffRoles ?? []) as Row[])
      .filter((r) => r.applicationPermissions === 'all')
      .map((r) => String(r.roleKey));
    assert.ok(
      allRoles.length > 0,
      'the release declares no role with every permission',
    );
    for (const key of allRoles) {
      const role = roles.rows.find((r) => r.role_key === key);
      assert.ok(role, `role ${key} missing from the staff role catalog`);
      const granted = role.grants.map(([p]) => p);
      assert.ok(
        granted.some((p) => p.includes('custom_delivery')),
        `role ${key} holds no delivery permission at all`,
      );
      assert.equal(
        granted.includes(overbook),
        false,
        `a role with every permission (${key}) holds Overbook without being granted it by name`,
      );
    }
  } finally {
    await admin.end();
    await w.close();
  }
});

test('a person whose role lacks the Overbook permission is refused the Overbook action, and still holds within the capacity', async () => {
  const w = await fresh('allocation-overbook-refused');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const overbook = id('permission.custom_delivery_vehicle_hold_overbook');
    const { tenantId, environmentId } = w.runtime.identity;
    // A person whose role lacks the Overbook permission is refused it, and can
    // still hold within the capacity.
    const revoked = await admin.query(
      `UPDATE platform.current_policy_permission_grants AS g SET revoked_at=transaction_timestamp()
         FROM platform.current_policy_roles AS r
        WHERE (g.tenant_id,g.environment_id,g.role_id)=(r.tenant_id,r.environment_id,r.role_id)
          AND (g.tenant_id,g.environment_id,g.permission_id)=($1,$2,$3)
          AND r.role_key='local-demo-full-release' AND g.revoked_at IS NULL`,
      [tenantId, environmentId, overbook],
    );
    assert.equal(revoked.rowCount, 1);
    const van = await w.create('custom_vehicle', {
      name: 'Van',
      capacity: '1',
    });
    const a = await w.create('custom_delivery', { name: 'A' });
    const b = await w.create('custom_delivery', { name: 'B' });
    const asBuyer = async (local: string, recordId: string) =>
      w.invoke(
        local,
        {
          recordId,
          expectedRevision: (await w.read('custom_delivery', recordId))
            .revision,
          arguments: {
            resourceId: van.recordId,
            quantity: '1',
            interval: interval('09:00', '10:00'),
          },
        },
        { actor: 'buyer' },
      );
    assert.equal(
      (await asBuyer('custom_delivery_vehicle_hold', a.recordId)).outcome,
      'succeeded',
    );
    const refused = await settle(
      asBuyer('custom_delivery_vehicle_hold_overbook', b.recordId),
    );
    assert.ok(
      !won(refused),
      `a person without the Overbook permission overbooked the vehicle: ${JSON.stringify(refused).slice(0, 300)}`,
    );
    const { rows } = await admin.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM platform.booking_commitments c JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
        WHERE d.record_id=$1 AND c.state IN ('hold','confirmed','inUse')`,
      [van.recordId],
    );
    assert.equal(rows[0]!.n, 1);
  } finally {
    await admin.end();
    await w.close();
  }
});
