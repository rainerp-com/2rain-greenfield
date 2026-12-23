/**
 * UNIT-STOCK-1: the arrangement the custody suites share. Every step a person
 * takes goes through the runtime's own gateways; `admin` only reads.
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';

import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  COMPANY,
  NS,
  seededId,
  type AgentWorld,
} from '../agent/agent-world.js';
import { NAMES, openingStock } from '../agent/arrange.js';
import { statusValue } from './booking-rule-fixture.js';

/** The columns a copied row may carry: a generated one cannot be written. */
export const writableColumns = async (
  db: { query: pg.Pool['query'] },
  table: string,
) =>
  (
    await db.query<{ names: string }>(
      `SELECT string_agg(quote_ident(attname),',') AS names FROM pg_attribute
        WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`,
      [table],
    )
  ).rows[0]!.names;

export type Booking = { bookingId: string; revision: number; state: string };

export async function unitStockWorld(
  world: AgentWorld,
  admin: pg.Pool,
  /** UNIT-STOCK-2: the Visit's role, and what its Equipment is made with. */
  made: {
    readonly role: string;
    readonly values: Readonly<Record<string, ImmutableJsonValue>>;
  } = { role: 'rental', values: { status: statusValue('ready') } },
) {
  const item = seededId(NAMES.notebook);
  const zone = (
    await admin.query<{ time_zone: string }>(
      'SELECT time_zone FROM platform.inventory_tenant_calendars',
    )
  ).rows[0]!.time_zone;
  const storage = (
    await admin.query<{ plan: StorageTargetPayloadV1 }>(
      'SELECT north_star_internal.inventory_stock_plan(tenant_id,environment_id,release_id) AS plan FROM platform.active_release_pointers LIMIT 1',
    )
  ).rows[0]!.plan;
  /** Wall time in the business zone, as a person types it. */
  const local = (hours: number) => {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', {
        timeZone: zone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
        .formatToParts(new Date(Date.now() + hours * 3_600_000))
        .map((p) => [p.type, p.value]),
    );
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  };
  // Items and locations are the tenant's; a unit and its stock are a company's.
  const location = async (name: string) => {
    const recordId = randomUUID();
    await world.invoke('location_create', {
      recordId,
      values: {
        [`${NS}:field.location_code`]: `L-${recordId.slice(0, 8)}`,
        [`${NS}:field.location_name`]: name,
        [`${NS}:field.location_type`]: `${NS}:option.warehouse`,
      },
      relations: {},
    });
    return recordId;
  };
  const unitOf = async (from: string, out: string, of = item) =>
    (
      await world.create(
        'custom_equipment',
        { name: `U-${randomUUID().slice(0, 6)}`, ...made.values },
        {
          stock_item: of,
          available_at: from,
          out_at: out,
        },
      )
    ).recordId;

  const table = (local: string) =>
    'north_star_module.' +
    pg.escapeIdentifier(
      storage.entities.find((e) => e.entityId === `${NS}:entity.${local}`)!
        .physicalTableName,
    );
  const onHand = async (at: string, of = item) => {
    const movement = storage.entities.find((e) => e.factStorage)!;
    const c = movement.factStorage!.fieldColumns;
    const { rows } = await admin.query<{ n: string }>(
      `SELECT coalesce(sum(${pg.escapeIdentifier(c.quantityDelta!)}),0)::float8::text AS n FROM ${table('inventory_movement')}
      WHERE legal_entity_id=$1 AND ${pg.escapeIdentifier(c.itemId!)}=$2 AND ${pg.escapeIdentifier(c.locationId!)}=$3`,
      [COMPANY, of, at],
    );
    return Number(rows[0]!.n);
  };
  const transfers = async (booking: string) =>
    (
      await admin.query<{ phase: string; effect: string; location: string }>(
        `SELECT g.reviewed#>>'{custody,phase}' AS phase, m.effect, m.location_id::text AS location
         FROM platform.inventory_document_grants g JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
        WHERE g.consumed_at IS NOT NULL AND g.reviewed#>>'{custody,bookingId}'=$1 ORDER BY phase DESC, effect DESC`,
        [booking],
      )
    ).rows;
  const booked = async (booking: string) =>
    (
      await admin.query<{ state: string; revision: number }>(
        'SELECT state,revision FROM platform.booking_commitments WHERE booking_id=$1',
        [booking],
      )
    ).rows[0]!;

  /** What the review page shows for this press, read as the person's page
   * does. Null when it moves no stock. */
  const review = (visit: string, verb: 'start' | 'return', booking: string) =>
    world.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) =>
        world.runtime.operationGateway.previewUnitStock(
          view,
          `${NS}:operation.custom_visit_${made.role}_${verb}`,
          visit,
          booking,
          COMPANY,
        ),
    );

  /** A visit whose booking of `unit` is confirmed and covers this moment. */
  async function confirmedVisit(unit: string, hours = 6) {
    const visit = (await world.create('custom_visit', { name: 'Visit' }))
      .recordId;
    const press = async (
      verb: string,
      args: Record<string, ImmutableJsonValue>,
      options: { idempotencyKey?: string; unreviewed?: true } = {},
    ) => {
      const { unreviewed, ...sent } = options;
      // A press that cannot be reviewed is still sent: the executor refuses it.
      const reviewed =
        (verb === 'start' || verb === 'return') &&
        !unreviewed &&
        !('stockItem' in args)
          ? await review(visit, verb, String(args.bookingId)).catch(() => null)
          : null;
      return (
        await world.invoke(
          `custom_visit_${made.role}_${verb}`,
          {
            recordId: visit,
            expectedRevision: (await world.read('custom_visit', visit))
              .revision,
            arguments: { ...args, ...reviewed?.arguments },
          },
          sent,
        )
      ).capabilityResult as unknown as Booking;
    };
    const held = await press('hold', {
      resourceId: unit,
      quantity: '1',
      interval: { kind: 'now', end: local(hours) },
    });
    const confirmed = await press('confirm', {
      bookingId: held.bookingId,
      bookingRevision: held.revision,
    });
    const bookingId = held.bookingId;
    return {
      visit,
      bookingId,
      revision: confirmed.revision,
      press,
      handOver: (
        idempotencyKey = randomUUID(),
        revision = confirmed.revision,
      ) =>
        press(
          'start',
          { bookingId, bookingRevision: revision, reason: null },
          { idempotencyKey },
        ),
      giveBack: (revision: number, idempotencyKey = randomUUID()) =>
        press(
          'return',
          { bookingId, bookingRevision: revision, reason: null },
          { idempotencyKey },
        ),
    };
  }
  async function stockedUnit() {
    const from = await location('Yard');
    const out = await location('Out with customers');
    const unit = await unitOf(from, out);
    await openingStock(world, item, from, '1');
    return { from, out, unit };
  }
  const sides = async (s: { from: string; out: string }) => [
    await onHand(s.from),
    await onHand(s.out),
  ];

  return {
    booked,
    confirmedVisit,
    item,
    local,
    location,
    onHand,
    review,
    sides,
    stockedUnit,
    storage,
    table,
    transfers,
    unitOf,
  };
}
export type UnitStockWorld = Awaited<ReturnType<typeof unitStockWorld>>;
