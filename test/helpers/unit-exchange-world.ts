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
  applySlotCorrections,
  slotCorrectionsMember,
} from '../../packages/customization/src/booking-slot-corrections.js';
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
import { enrolBuilderBooks, withReceiptBooks } from './builder-stock-books.js';
import type { Authored } from './open-item-fixture.js';
import { costedUnitStock } from './unit-stock-fixture.js';
import {
  unitStockWorld,
  type Booking,
  type UnitStockWorld,
} from './unit-stock-world.js';

export const RENTAL_SLOT = `${NS}:slot.custom_visit_rental`;
export const EXCHANGE = slotExchangeIds(RENTAL_SLOT);
export const VISIT_MOVE = (verb: 'begin' | 'cancel') =>
  `custom_visit_action_${verb}`;
/** Its rental role also lets a hand-over or return be put right
 * (HIRE-CORRECT-1). */
export const exchangeRelease = (corrections = false) =>
  costedUnitStock((app) => {
    // Cancel cancels the visit, so no booking may follow it.
    const cancel = (app.stateMachines as Authored[])
      .flatMap((machine) => machine.transitions as Authored[])
      .find((t) => t.transitionId === `${NS}:transition.custom_visit_cancel`)!;
    cancel.meaning = 'cancels';
    assert.equal(
      applySlotExchange(
        app as never,
        RENTAL_SLOT,
        { exchange: EXCHANGE },
        'Rental unit',
      ),
      null,
    );
    if (corrections) {
      const { choices } = slotCorrectionsMember(RENTAL_SLOT, true);
      assert.equal(
        applySlotCorrections(app as never, RENTAL_SLOT, choices, 'Rental unit'),
        null,
      );
    }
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

/** The company keeps its stock in the books, from before its first movement. */
async function keepBooks(
  admin: pg.Pool,
  { take, back }: ReturnType<typeof exchangeRelease>,
) {
  const { rows } = await admin.query<{ t: string; e: string }>(
    'SELECT tenant_id::text AS t,environment_id::text AS e FROM platform.active_release_pointers',
  );
  const { t, e } = rows[0]!;
  const client = await admin.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
      [t, e],
    );
    await client.query(
      'SELECT north_star_internal.ledger_provision_company($1)',
      [COMPANY],
    );
    await client.query(
      "SELECT north_star_internal.ledger_set_books_start($1,'2020-01-01')",
      [COMPANY],
    );
    await client.query('COMMIT');
  } finally {
    client.release();
  }
  const books = await enrolBuilderBooks(admin, [t, e, COMPANY], false);
  await books.enable(take.operation.operationId);
  await books.enable(back.operation.operationId);
}

/** Starts the world before the file's tests and closes it after them. */
export function exchangeWorld(
  label: string,
  options: { readonly books?: true; readonly corrections?: true } = {},
) {
  const made = exchangeRelease(options.corrections);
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
          if (options.books) await keepBooks(admin, made);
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
