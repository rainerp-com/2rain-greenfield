/**
 * NARROW-SCREENS-1: the running application the phone walk opens. One fresh
 * tenant on `narrowScreensRelease`, one person linked to a worker so they can
 * clock in, a unit held and confirmed for a visit so it can be handed over,
 * and one record waiting at each end of that. Everything else the walk needs
 * it does itself, on the screen.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

import pg from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { composedApplicationSeed } from '../../packages/domain/src/app/seed.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import { statusValue } from './booking-rule-fixture.js';
import { narrowScreensRelease } from './narrow-screens-fixture.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';

export const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

/** What the walk buys, receives and then takes from stock (demo seed). */
export const WALK_GOODS = {
  vendor: 'Cascade Fastener Works',
  sku: 'FST-0120',
  item: 'Hex bolt — M8 × 40 mm',
  location: 'Calgary warehouse',
} as const;

export interface NarrowScreensWorld {
  readonly baseUrl: string;
  readonly world: ReturnType<typeof worldOver>;
  readonly admin: pg.Pool;
  /** A visit whose unit is confirmed and due out, and its two errands. */
  readonly visit: string;
  readonly delivery: string;
  readonly pickup: string;
  readonly unit: string;
  /** A record with two lines of the item the walk receives, to take parts for. */
  readonly repair: string;
  /** The page of one record, in its company. */
  detail(local: string, recordId: string): string;
  list(local: string): string;
}

export async function withNarrowScreensWorld(
  run: (w: NarrowScreensWorld) => Promise<void>,
): Promise<void> {
  await withEphemeralPostgres(
    'narrow-screens',
    async ({ connection }) => {
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      const app = await startComposedApplication({
        databaseUrl,
        port: 0,
        seedProfile: 'distributor',
        tenantSlug: 'narrow-screens',
        compiledApplication: narrowScreensRelease(),
      });
      const admin = new pg.Pool({ connectionString: databaseUrl, max: 2 });
      admin.on('error', () => undefined);
      try {
        const world = worldOver(
          app.runtime,
          String(connection.database),
          databaseUrl,
          'narrow-screens',
        );
        await linkWorker(world, admin);
        const unit = await world.create('custom_equipment', {
          name: 'Unit 12',
          status: statusValue('ready'),
          zone: 'East',
        });
        const visit = await world.create('custom_visit', { name: 'Visit 41' });
        const book = async (
          verb: string,
          args: Record<string, ImmutableJsonValue>,
        ) =>
          (
            await world.invoke(`custom_visit_rental_${verb}`, {
              recordId: visit.recordId,
              expectedRevision: (
                await world.read('custom_visit', visit.recordId)
              ).revision,
              arguments: args,
            })
          ).capabilityResult as { bookingId: string; revision: number };
        const start = new Date(Date.now() - 3_600_000);
        const wall = (at: Date) => at.toISOString().slice(0, 16);
        const held = await book('hold', {
          resourceId: unit.recordId,
          quantity: '1',
          interval: {
            kind: 'time',
            start: wall(start),
            end: wall(new Date(start.getTime() + 48 * 3_600_000)),
          },
        });
        await book('confirm', {
          bookingId: held.bookingId,
          bookingRevision: held.revision,
        });
        const errand = (local: string, name: string) =>
          world.create(local, { name }, { visit: visit.recordId });
        const delivery = await errand('custom_delivery', 'Delivery 41');
        const pickup = await errand('custom_pickup', 'Pickup 41');
        const repair = await repairOrder(world);
        const query = (surface: string) =>
          `${app.baseUrl}/?surface=${encodeURIComponent(`${NS}:surface.${surface}`)}`;
        await run({
          baseUrl: app.baseUrl,
          world,
          admin,
          unit: unit.recordId,
          visit: visit.recordId,
          delivery: delivery.recordId,
          pickup: pickup.recordId,
          repair,
          detail: (local, recordId) =>
            `${query(`${local}_detail`)}&record=${recordId}&${encodeURIComponent(`${NS}:parameter.${local}_get_legal_entity_scope`)}=${COMPANY}`,
          list: (local) => query(`${local}_list`),
        });
      } finally {
        await admin.end();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

/** A repair order whose lines come from where the walk receives its goods. */
async function repairOrder(
  world: ReturnType<typeof worldOver>,
): Promise<string> {
  // The demo seed is already in the tenant (startComposedApplication seeds it).
  const seeded = (value: string) => {
    const record = composedApplicationSeed('distributor').find((candidate) =>
      Object.values(candidate.values as Record<string, unknown>).includes(
        value,
      ),
    );
    assert.ok(record, `${value} is not in the demo seed`);
    return record.recordId;
  };
  const item = seeded(WALK_GOODS.sku);
  const location = seeded(WALK_GOODS.location);
  const order = await world.create(
    'custom_repair_order',
    { name: 'RP-4' },
    { take_from: location },
  );
  for (const [index, qty] of ['2', '1.5'].entries())
    await world.create(
      'custom_repair_order_lines',
      {
        line_number: String(index + 1),
        description: index ? 'Spare fixings for the frame' : 'Fixings',
        qty,
        price: '85',
      },
      { parent: order.recordId, item },
    );
  return order.recordId;
}

/** The demo manager as a staff account linked to a Worker party. */
async function linkWorker(
  world: ReturnType<typeof worldOver>,
  admin: pg.Pool,
): Promise<void> {
  const scope = await world.runtime.entry.run(MANAGER, async (view) => ({
    tenant: view.tenantId,
    environment: view.environmentId,
    principal: view.principalId,
  }));
  const worker = randomUUID();
  const party = await world.invoke('party_create', {
    recordId: worker,
    values: {
      [`${NS}:field.party_name`]: 'Ana Ruiz',
      [`${NS}:field.party_number`]: 'W-1',
    },
    relations: {},
  });
  assert.equal(party.outcome, 'succeeded');
  const role = await world.invoke('party_role_create', {
    recordId: randomUUID(),
    values: {
      [`${NS}:field.party_role_kind`]: `${NS}:option.worker`,
      [`${NS}:field.party_role_status`]: `${NS}:option.active`,
    },
    relations: { [`${NS}:relation.party_role_party`]: worker },
  });
  assert.equal(role.outcome, 'succeeded');
  await admin.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,'Ana Ruiz','attended','active') ON CONFLICT DO NOTHING`,
    [scope.tenant, scope.environment, scope.principal, randomBytes(32)],
  );
  await admin.query(
    `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
     VALUES($1,$2,$3,$4,$5,$3)`,
    [
      scope.tenant,
      scope.environment,
      scope.principal,
      `${NS}:entity.party`,
      worker,
    ],
  );
}
