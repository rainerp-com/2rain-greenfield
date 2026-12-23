/**
 * BOOKING-EDGES-1 with UNIT-EXCHANGE-1: a record that books a unit, exchanges
 * it and returns it, pressed as its page presses it (`booking-edges-exchange*`).
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';

import { COMPANY } from '../agent/agent-world.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { op, type edgesWorld } from './booking-edges-world.js';
import { manager } from './booking-slot-ui-world.js';

type Edges = Awaited<ReturnType<typeof edgesWorld>>;
interface Booked {
  readonly bookingId: string;
  readonly revision: number;
}

/** A record of `type` that books `unit` from now on, with the presses of its
 * page. `stocked`: its role moves stock, so each press is reviewed first. */
export async function booked(
  w: Edges,
  type: string,
  name: string,
  unit: string,
  stocked = false,
  links: Readonly<Record<string, string>> = {},
  /** Another way to make the record, or one that is there already. */
  existing?: string,
) {
  const id =
    existing ??
    (await w.world.create(type, { name }, { ...links, loader: unit })).recordId;
  /** The record the last press opened. */
  let made: string | null = null;
  const press = async (
    verb: string,
    args: Record<string, ImmutableJsonValue>,
    other?: string,
    idempotencyKey?: string,
  ) => {
    const operation = `${type}_loader_${verb}`;
    const reviewed =
      stocked && ['start', 'return', 'exchange'].includes(verb)
        ? await w.world.runtime.entry.run(manager, (view) =>
            w.world.runtime.operationGateway.previewUnitStock(
              view,
              op(operation),
              id,
              String(args.bookingId),
              COMPANY,
              ...(other ? ([other] as const) : []),
            ),
          )
        : null;
    const input = {
      recordId: id,
      expectedRevision: (await w.world.read(type, id)).revision,
      arguments: { ...args, ...reviewed?.arguments },
    };
    const send = () =>
      w.world.invoke(
        operation,
        input,
        ...(idempotencyKey ? ([{ idempotencyKey }] as const) : []),
      );
    const done = await send();
    // The same request again answers the same record.
    if (idempotencyKey) {
      const again = await send();
      if (again.opened?.recordId !== done.opened?.recordId)
        throw new Error('the same request answered another record');
    }
    made = done.opened?.recordId ?? null;
    return done.capabilityResult as unknown as Booked;
  };
  const until = new Date(Date.now() + 6 * 3_600_000)
    .toLocaleString('sv-SE', { timeZone: 'America/Edmonton' })
    .replace(' ', 'T');
  const book = async (resourceId: string) => {
    const held = await press('hold', {
      resourceId,
      quantity: '1',
      interval: { kind: 'now', end: until },
    });
    return press('confirm', {
      bookingId: held.bookingId,
      bookingRevision: held.revision,
    });
  };
  let { bookingId, revision } = await book(unit);
  const go = async (verb: string, other?: string, key?: string) => {
    ({ revision } = await press(
      verb,
      {
        bookingId,
        bookingRevision: revision,
        reason: null,
        ...(other ? { replacementResourceId: other } : {}),
      },
      other,
      key,
    ));
  };
  return {
    id,
    handOver: () => go('start'),
    exchange: (other: string) => go('exchange', other),
    /** Sent twice; the record it opened, or null. */
    exchangeTwice: async (other: string) => {
      await go('exchange', other, randomUUID());
      return made;
    },
    /** What the review says of the stage the other one takes over. */
    stage: (other: string) =>
      w.world.runtime.entry.run(manager, (view) =>
        w.world.runtime.operationGateway.previewExchangeStage(
          view,
          op(`${type}_loader_exchange`),
          id,
          bookingId,
          COMPANY,
          other,
        ),
      ),
    giveBack: () => go('return'),
    /** The same record books this one from now on, in a booking of its own. */
    bookAgain: async (other: string) => {
      ({ bookingId, revision } = await book(other));
    },
    bookingId: () => bookingId,
    cancel: () => go('cancel'),
    /** One of its own actions; the unit it says it moves, and how. */
    act: async (action: string) => {
      const reviewed = await w.review(type, id, action);
      const line = reviewed.review.moveLines![0]!;
      if (reviewed.grant) await w.confirm(type, action, reviewed);
      return [line.targetRecordId, line.outcome];
    },
  };
}
/** The code a press is refused with, or null. */
export const refused = async (run: Promise<unknown>) =>
  run.then(
    () => null,
    (error: unknown) => (error as { code?: string }).code ?? String(error),
  );
/** The holds of a unit, with the source and the moment each began or ended.
 * HAS-NOW-1: a unit a booking handed over has a row of its own that points to
 * that booking, beside what a step or an exchange took: `bookedOut`. */
export const holds = (w: Edges, unit: string) =>
  holdRows(w, unit, "source <> 'booking'");
/** The records whose bookings have the unit out now. */
export const bookedOut = async (w: Edges, unit: string) =>
  (await holdRows(w, unit, "source='booking' AND let_go_at IS NULL")).map(
    ({ holder }) => holder,
  );
async function holdRows(w: Edges, unit: string, which: string) {
  const admin = new pg.Pool({ connectionString: w.world.databaseUrl });
  try {
    return (
      await admin.query<{
        holder: string;
        source: string;
        from: string;
        until: string | null;
      }>(
        `SELECT holder_id::text AS holder, source, taken_at::text AS "from", let_go_at::text AS until
           FROM platform.record_holds WHERE held_id=$1 AND ${which} ORDER BY taken_at, hold_id`,
        [unit],
      )
    ).rows;
  } finally {
    await admin.end();
  }
}
