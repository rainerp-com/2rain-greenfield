/**
 * BOOKING-EDGES-1 with UNIT-EXCHANGE-1: a record that books a unit, exchanges
 * it and returns it, pressed as its page presses it (`booking-edges-exchange*`).
 */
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
  /** Another way to make the record, or one that is there already. */
  made?: string,
) {
  const id =
    made ?? (await w.world.create(type, { name }, { loader: unit })).recordId;
  const press = async (
    verb: string,
    args: Record<string, ImmutableJsonValue>,
    other?: string,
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
    return (
      await w.world.invoke(operation, {
        recordId: id,
        expectedRevision: (await w.world.read(type, id)).revision,
        arguments: { ...args, ...reviewed?.arguments },
      })
    ).capabilityResult as unknown as Booked;
  };
  const until = new Date(Date.now() + 6 * 3_600_000)
    .toLocaleString('sv-SE', { timeZone: 'America/Edmonton' })
    .replace(' ', 'T');
  const held = await press('hold', {
    resourceId: unit,
    quantity: '1',
    interval: { kind: 'now', end: until },
  });
  const { bookingId } = held;
  let { revision } = await press('confirm', {
    bookingId,
    bookingRevision: held.revision,
  });
  const go = async (verb: string, other?: string) => {
    ({ revision } = await press(
      verb,
      {
        bookingId,
        bookingRevision: revision,
        reason: null,
        ...(other ? { replacementResourceId: other } : {}),
      },
      other,
    ));
  };
  return {
    id,
    handOver: () => go('start'),
    exchange: (other: string) => go('exchange', other),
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
/** The holds of a unit, with the source and the moment each began or ended. */
export async function holds(w: Edges, unit: string) {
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
           FROM platform.record_holds WHERE held_id=$1 ORDER BY taken_at, hold_id`,
        [unit],
      )
    ).rows;
  } finally {
    await admin.end();
  }
}
