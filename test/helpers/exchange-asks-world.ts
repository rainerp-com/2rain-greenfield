/** EXCHANGE-ASKS-1: the design of `exchange-asks-steps.ts` on a database: the
 * presses as the page makes them, read first, and the page itself. */
import { randomUUID } from 'node:crypto';

import { RecordFollowsReview } from '../../packages/runtime/src/record-follows.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { pageOf } from './booking-edges-world.js';
import {
  ASKS_STEPS,
  CHECK,
  HIRE,
  PUMP,
  SIZE,
  SWAP,
  TRIP,
} from './exchange-asks-steps.js';
import { later } from './proof-hire-price.js';
import { stocked } from './proof-hire-stock.js';
import { ZONE } from './proof-names.js';
import {
  N,
  entity,
  withProofWorld,
  type Json,
  type ProofWorld,
} from './proof-world.js';
import type { Step } from './three-in-one-setup.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
export const EXCHANGE = `${N}operation.${HIRE}_pump_exchange`;
export const TASK = 'pump_exchange';
/** The wall clock of the company at an instant, to the minute. */
export const wall = (instant: number) =>
  new Date(instant)
    .toLocaleString('sv-SE', { timeZone: ZONE })
    .replace(' ', 'T')
    .slice(0, 16);

/** Reads the records of a type that link to one, as they are stored. */
export function linkedRecords(w: Pick<ProofWorld, 'pool'>) {
  const tables = new Map<string, string>();
  return async (type: string, id: string) => {
    if (!tables.size) {
      const { rows } = await w.pool.query<{ entity: string; name: string }>(
        `SELECT DISTINCT e->>'entityId' AS entity, e->>'physicalTableName' AS name
           FROM platform.active_release_pointers p,
             jsonb_array_elements(north_star_internal.booking_projection(p.tenant_id, p.environment_id, p.release_id, 'storageTargetPayload')->'entities') e`,
      );
      for (const { entity: of, name } of rows) tables.set(of, name);
    }
    const { rows } = await w.pool.query<{ row: Record<string, unknown> }>(
      `SELECT to_jsonb(f) AS row FROM north_star_module."${tables.get(entity(type))!}" f
        WHERE f.archived_at IS NULL AND EXISTS
          (SELECT FROM jsonb_each_text(to_jsonb(f)) c WHERE c.value = $1 AND c.key <> 'record_id')`,
      [id],
    );
    return rows.map(({ row }) => ({
      recordId: String(row.record_id),
      cells: Object.values(row).map(String),
    }));
  };
}

export async function asksWorld(w: ProofWorld) {
  const { runtime } = w.app;
  const small = await w.create(SIZE, { name: 'Small' });
  const large = await w.create(SIZE, { name: 'Large' });
  const y = await stocked(w, {
    since: new Date(Date.now() - 86_400_000).toISOString(),
  });
  const pump = (name: string, size?: string) =>
    w.create(
      PUMP,
      { name },
      {
        stock_item: y.item,
        kept_at: y.depot,
        out_at: y.out,
        ...(size ? { size } : {}),
      },
    );
  const pumps = {
    s1: await pump('S-1', small),
    s2: await pump('S-2', small),
    s3: await pump('S-3', small),
    s4: await pump('S-4', small),
    big: await pump('L-1', large),
    none: await pump('N-1'),
  };
  const alder = await w.party('Alder');
  /** One press of the exchange as its page makes it. */
  const pressed = async (
    hire: Awaited<ReturnType<typeof y.hire>>,
    other: string,
    reason: string | null,
    given: {
      readonly channel?: 'UI' | 'API' | 'AGENT';
      readonly key?: string;
      /** The yes is given to what was read. */
      readonly read?: boolean;
      readonly input?: Json;
      /** Only read, as before a yes that is never given. */
      readonly only?: boolean;
    } = {},
  ) =>
    w.clock(Date.now()).then(() =>
      runtime.entry.run(MANAGER, async (view) => {
        const { operationGateway, operationMediation } = runtime;
        const moves = given.input
          ? null
          : await operationGateway.previewUnitStock(
              view,
              EXCHANGE,
              hire.id,
              hire.booking()!.bookingId,
              COMPANY,
              other,
            );
        const input = (given.input ??
          (await w.onRecord(HIRE, hire.id, {
            ...hire.now(),
            replacementResourceId: other,
            reason,
            ...moves?.arguments,
          }))) as never;
        const request = () => ({
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: EXCHANGE,
          input,
          confirmationGrant: operationMediation.issueOrdinaryGrant(
            view,
            EXCHANGE,
            input,
          ),
          idempotencyKey: given.key ?? randomUUID(),
        });
        const by = (follows?: string) =>
          operationMediation.issueInvocation(
            view,
            given.channel ?? 'UI',
            COMPANY,
            undefined,
            follows,
          );
        const follows =
          given.read === false
            ? null
            : await operationGateway.previewFollows(view, request(), by());
        if (given.only)
          return { done: null as never, input, read: follows?.sentences ?? [] };
        const done = await operationGateway.invoke(
          view,
          request(),
          by(follows?.digest),
        );
        return { done, input, read: follows?.sentences ?? [] };
      }),
    );
  const list = linkedRecords(w);
  const DAY_CELL = /^\d{4}-\d\d-\d\d$/u;
  /** The swaps of a hire, each with its stage, reason, pumps and trips. */
  const swaps = async (hire: string) =>
    Promise.all(
      (await list(SWAP, hire)).map(async ({ recordId, cells }) => ({
        id: recordId,
        state: await w.state(SWAP, recordId),
        cells,
        day: cells.find((cell) => DAY_CELL.test(cell)),
        trips: await Promise.all(
          (await list(TRIP, recordId)).map(async (ride) => ({
            id: ride.recordId,
            words: `${ride.cells.find((cell) => cell.includes('direction_'))!.split('direction_')[1]!} ${await w.state(TRIP, ride.recordId)} ${String(ride.cells.find((cell) => DAY_CELL.test(cell)))}`,
          })),
        ),
      })),
    );
  const checks = (hire: string) => list(CHECK, hire);
  /** A hire that began half an hour ago, booked in time; now it is now. A
   * unit is booked so once: its diary never goes back. */
  const agreed = async (unit: string) => {
    const from = Math.floor(Date.now() / 60_000) * 60_000 - 30 * 60_000;
    const hire = await y.hire(alder, wall(from), later(wall(from), 10));
    await hire.move('agree');
    await w.clock(from - 60_000);
    await hire.hold(unit);
    await hire.confirm();
    await w.clock(Date.now());
    return hire;
  };
  return {
    ...y,
    pumps,
    agreed,
    pressed,
    swaps,
    checks,
    page: (hire: string) => pageOf(w.world as never, HIRE, hire),
  };
}
export type AsksWorld = Awaited<ReturnType<typeof asksWorld>>;
export { RecordFollowsReview };
export const withAsks = (
  slug: string,
  run: (w: ProofWorld, a: AsksWorld) => Promise<void>,
  steps: readonly Step[] = ASKS_STEPS,
) => withProofWorld(slug, steps, async (w) => run(w, await asksWorld(w)));
