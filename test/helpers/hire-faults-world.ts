/**
 * HIRE-FAULTS-2: pumps in stock, hired out in the week that has just passed,
 * so that the agreed hours are over by the real clock. Stock is put right at
 * the moment a person does it, never at one to come.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  draftSlotCorrections,
  slotCorrectionsTargets,
} from '../../packages/customization/src/booking-slot-corrections.js';
import {
  draftSlotPause,
  slotPauseTargets,
} from '../../packages/customization/src/booking-slot-pause.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { put } from './hire-corrections.js';
import { pauseSteps } from './pause-steps.js';
import { later } from './proof-hire-price.js';
import {
  deliveredHandsOver,
  HIRE,
  JOB,
  SLOT,
  stocked,
  STOCK_STEPS,
} from './proof-hire-stock.js';
import { at, N, type Json, type ProofWorld } from './proof-world.js';
import type { Step } from './three-in-one-setup.js';

export const FAULT_STEPS: readonly Step[] = [
  ...STOCK_STEPS,
  {
    name: 'A hand-over or a return can be corrected',
    draft: (authored) =>
      draftSlotCorrections(slotCorrectionsTargets(authored), {
        action: 'allowCorrections',
        slotId: SLOT,
      }),
  },
  {
    name: 'Down time of the pump on a hire',
    draft: (authored) =>
      draftSlotPause(slotPauseTargets(authored), {
        action: 'recordDownTime',
        slotId: SLOT,
      }),
  },
  deliveredHandsOver,
];

const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const ROLE = `${HIRE}_pump`;
export const iso = (civil: string) => new Date(at(civil)).toISOString();

export async function lateHires(w: ProofWorld) {
  const today = later(new Date().toISOString().slice(0, 10) + 'T09:00', 0);
  /** Day 1 was five days ago; today is day 6. */
  const d = (n: number, time = '09:00') =>
    later(today, n - 6).slice(0, 11) + time;
  /** The page of a hire, posted to as a browser does. */
  const page = (id: string) => ({
    post: async (values: Record<string, string>) => {
      const url = w.urlOf(HIRE, id);
      const answer = await fetch(url, {
        method: 'POST',
        redirect: 'manual',
        headers: { ...manager.headers, origin: url.origin },
        body: new URLSearchParams(values),
      });
      return { status: answer.status, html: await answer.text() };
    },
  });
  const neverHappened = async (id: string) => {
    const said = await (
      await put(page(id) as never, 'never', undefined, ROLE)
    ).press();
    assert.match(said, /data-task-result|: done/u, said.slice(-700));
  };
  const bookingOf = async (id: string) => {
    const { rows } = await w.pool.query<{
      id: string;
      revision: number;
      state: string;
    }>(
      `SELECT f.booking_id AS id, f.revision::int, f.state FROM platform.booking_commitments f
         JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE o.record_id=$1`,
      [id],
    );
    return rows[0]!;
  };
  /** What a page read now would press with. */
  const read = async (id: string) => {
    const now = await bookingOf(id);
    return { bookingId: now.id, bookingRevision: now.revision };
  };
  const sweep = () => w.pool.query('SELECT platform.booking_sweep_due(128)');
  let set = 0;
  /** Three pumps of its own; a hire agreed for days 1 to `to`. */
  const pumps = async () => {
    set += 1;
    const y = await stocked(w, {
      code: `-F${String(set)}`,
      since: iso(d(0, '06:00')),
    });
    const booked = async (
      customer: string,
      pump: string,
      from = d(1),
      to = d(4),
    ) => {
      await w.clock(d(0, '07:00'));
      const one = await y.booked(customer, pump, from, to);
      await w.clock(Date.now());
      return one;
    };
    return { ...y, booked, bookedNow: y.booked };
  };
  type One = Awaited<ReturnType<Awaited<ReturnType<typeof pumps>>['booked']>>;
  const press = (
    one: One,
    civil: string,
    given: { readonly bookingId: string; readonly bookingRevision: number },
  ) =>
    one.step('start', {
      ...given,
      effectiveAt: iso(civil),
      reason: 'It did leave',
    });
  /** The same press sent twice, as a browser that lost the answer does. */
  const pressTwice = async (
    one: One,
    civil: string,
    given: Awaited<ReturnType<typeof read>>,
  ) => {
    const operation = `${ROLE}_start`;
    const moves = await w.world.runtime.entry.run(manager, (view) =>
      w.world.runtime.operationGateway.previewUnitStock(
        view,
        `${N}operation.${operation}`,
        one.id,
        given.bookingId,
        COMPANY,
      ),
    );
    const input = await w.onRecord(HIRE, one.id, {
      ...given,
      effectiveAt: iso(civil),
      reason: 'It did leave',
      ...moves?.arguments,
    });
    const idempotencyKey = randomUUID();
    const send = async () => {
      const done = await w.world.invoke(operation, input as never, {
        idempotencyKey,
      });
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      return done.capabilityResult;
    };
    return [await send(), await send()];
  };
  const pauses = pauseSteps(w as never, { local: HIRE, tools: 'Pump' });
  /** Handed over, taken back; still with the page as it was read then. */
  const takenBack = async (one: One, civil = d(1)) => {
    await one.out(iso(civil));
    await neverHappened(one.id);
    return read(one.id);
  };
  const back = async (one: One, civil: string) =>
    one.step('return', {
      ...(await read(one.id)),
      effectiveAt: iso(civil),
      reason: 'Written down later',
    });
  const DELIVERED = `${N}operation.${JOB}_action_delivered`;
  /** What a job's Delivered says before the yes, with the time it really was. */
  const delivery = async (hire: string, civil: string) => {
    const job = await w.create(JOB, { name: `Deliver ${civil}` }, { hire });
    const { entry, operationGateway, operationMediation } = w.world.runtime;
    return entry.run(manager, (view) =>
      operationGateway.prepareMoveReview(
        view,
        operationMediation.issueInvocation(view, 'UI'),
        DELIVERED,
        job,
        COMPANY,
        undefined,
        undefined,
        { at: iso(civil), reason: 'Written down later' },
      ),
    );
  };
  const delivered = async (hire: string, civil: string) => {
    const prepared = await delivery(hire, civil);
    const { entry, operationGateway, operationMediation } = w.world.runtime;
    assert.ok(prepared.grant, JSON.stringify(prepared.review));
    const done = await entry.run(manager, (view) =>
      operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: DELIVERED,
          input: prepared.input ?? null,
          idempotencyKey: randomUUID(),
          confirmationGrant: prepared.grant!,
        },
        operationMediation.issueInvocation(view, 'UI'),
      ),
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  const billed = async (one: One, expected: readonly string[]) => {
    assert.equal(await one.generate(), 'succeeded');
    assert.deepEqual(await w.amounts(one.id), expected);
  };
  return {
    d,
    pumps,
    press,
    pressTwice,
    pauses,
    takenBack,
    back,
    delivered,
    delivery,
    billed,
    read,
    sweep,
    bookingOf,
    page,
    neverHappened,
  };
}
export type { Json };
