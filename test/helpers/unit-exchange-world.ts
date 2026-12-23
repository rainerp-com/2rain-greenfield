/**
 * UNIT-EXCHANGE-1: the unit-stock world whose Visit may also exchange its
 * booked unit, as `addBookingSlotTasks` with `exchange` writes it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before } from 'node:test';
import pg from 'pg';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  applySlotExchange,
  slotExchangeIds,
} from '../../packages/customization/src/booking-slot-exchange.js';
import {
  COMPANY,
  NS,
  withAgentWorlds,
  type AgentWorld,
} from '../agent/agent-world.js';
import { withReceiptBooks } from './builder-stock-books.js';
import { costedUnitStock } from './unit-stock-fixture.js';
import {
  unitStockWorld,
  type Booking,
  type UnitStockWorld,
} from './unit-stock-world.js';

export const RENTAL_SLOT = `${NS}:slot.custom_visit_rental`;
export const EXCHANGE = slotExchangeIds(RENTAL_SLOT);
export const exchangeRelease = () =>
  costedUnitStock((app) => {
    assert.equal(
      applySlotExchange(
        app as never,
        RENTAL_SLOT,
        { exchange: EXCHANGE },
        'Rental unit',
      ),
      null,
    );
    return withReceiptBooks(app);
  });

type Visit = Awaited<ReturnType<UnitStockWorld['confirmedVisit']>>;
export interface ExchangeWorld {
  readonly world: AgentWorld;
  readonly admin: pg.Pool;
  readonly u: UnitStockWorld;
  /** What the review page says an exchange to `other` moves, or null. */
  readonly review: (
    v: Visit,
    other: string,
    actor?: string,
  ) => ReturnType<
    AgentWorld['runtime']['operationGateway']['previewUnitStock']
  >;
  /** One confirmed exchange, reviewed first unless told otherwise. */
  readonly exchange: (
    v: Visit,
    other: string,
    revision: number,
    options?: {
      readonly key?: string;
      readonly actor?: 'manager' | 'buyer';
      readonly arguments?: Readonly<Record<string, ImmutableJsonValue>>;
      readonly reviewed?: Readonly<Record<string, string>> | null;
    },
  ) => Promise<Booking>;
}

/** Starts the world before the file's tests and closes it after them. */
export function exchangeWorld(label: string) {
  const made = exchangeRelease();
  const w = { made } as { made: typeof made } & {
    -readonly [K in keyof ExchangeWorld]: ExchangeWorld[K];
  };
  let finish!: () => void;
  let running!: Promise<unknown>;
  before(async () => {
    await new Promise<void>((ready, failed) => {
      running = withAgentWorlds(label, async (worlds) => {
        const world = await worlds.fresh(label, made.release);
        const admin = new pg.Pool({ connectionString: world.databaseUrl });
        try {
          const u = await unitStockWorld(world, admin);
          const review: ExchangeWorld['review'] = (
            v,
            other,
            actor = 'manager',
          ) =>
            world.runtime.entry.run(
              { headers: { cookie: `northstar-demo-actor=${actor}` } },
              (view) =>
                world.runtime.operationGateway.previewUnitStock(
                  view,
                  EXCHANGE.operationId,
                  v.visit,
                  v.bookingId,
                  COMPANY,
                  other,
                ),
            );
          const exchange: ExchangeWorld['exchange'] = async (
            v,
            other,
            revision,
            o = {},
          ) => {
            // A press that cannot be reviewed is still sent and refused.
            const reviewed =
              o.reviewed === undefined
                ? (await review(v, other).catch(() => null))?.arguments
                : o.reviewed;
            const done = await world.invoke(
              'custom_visit_rental_exchange',
              {
                recordId: v.visit,
                expectedRevision: (await world.read('custom_visit', v.visit))
                  .revision,
                arguments: {
                  bookingId: v.bookingId,
                  bookingRevision: revision,
                  replacementResourceId: other,
                  reason: null,
                  ...reviewed,
                  ...o.arguments,
                },
              },
              {
                idempotencyKey: o.key ?? randomUUID(),
                ...(o.actor && { actor: o.actor }),
              },
            );
            return done.capabilityResult as unknown as Booking;
          };
          Object.assign(w, { world, admin, u, review, exchange });
          ready();
          await new Promise<void>((done) => (finish = done));
        } finally {
          await admin.end();
          await (world as AgentWorld & { close(): Promise<void> }).close();
        }
      }).catch(failed);
    });
  });
  after(async () => {
    finish?.();
    await running;
  });
  return w;
}
