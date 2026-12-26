/** KIND-COUNT-1: a yard with machines of a kind, on a database; every step goes
 * through the operation its page presses. */
import assert from 'node:assert/strict';

import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { BY_KIND } from './kind-count-steps.js';
import { at, N, type Json, type ProofWorld } from './proof-world.js';
import { KIND, PUMP, SLOT, UNIT, severalUnits } from './several-units.js';

const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const verb = (name: string) => `${UNIT}_pump_kind_${name}`;
export const FROM = '2027-06-10T09:00';
export const TO = '2027-06-12T09:00';

export async function kindYard(w: ProofWorld, code = '') {
  const s = await severalUnits(w, '3', undefined, code);
  const kind = await w.create(KIND, { name: `Small${code}` });
  const belongs = async (how: 'add' | 'remove', of: string, pump: string) =>
    w.tried(verb(how), {
      ...(await w.onRecord(KIND, of)),
      arguments: { resourceId: pump, reason: 'Our count', asNow: true },
    });
  for (const pump of s.pumps)
    assert.equal(await belongs('add', kind, pump), 'succeeded');
  const interval = (from: string, to: string) => ({
    kind: 'time',
    start: from,
    end: to,
  });
  /** How many are free, by the read behind the page. */
  const free = async (from = FROM, to = TO, of = kind) => {
    const answer = await availability(of, from, to);
    return Number(answer.available);
  };
  const availability = async (of: string, from: string, to: string) => {
    const queryId = `${N}query.${KIND}_availability`;
    const found = await w.world.runtime.entry.run(manager, (view) =>
      w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
          [`${N}parameter.${KIND}_get_legal_entity_scope`]: COMPANY,
          recordId: of,
          availability: {
            from: new Date(at(from)).toISOString(),
            until: new Date(at(to)).toISOString(),
          },
        },
      } as never),
    );
    const value = Object.values(found.records[0]!.values).find(
      (one) => typeof one === 'object' && one !== null && 'resources' in one,
    ) as { resources: { available: string; conflict: boolean }[] };
    return value.resources[0]!;
  };
  /** A line that asks for some of a kind. */
  const asks = (line: string) => {
    let claim: { bookingId: string; revision: number } | undefined;
    const now = () => ({
      bookingId: claim!.bookingId,
      bookingRevision: claim!.revision,
    });
    const step = async (name: string, args: Json) => {
      const said = await w.tried(verb(name), {
        ...(await w.onRecord(UNIT, line)),
        arguments: args,
      });
      claim = (await live(line, BY_KIND)) as typeof claim;
      return said;
    };
    return {
      line,
      claim: () => claim,
      hold: (count: string, from = FROM, to = TO, of = kind) =>
        step('hold', {
          resourceId: of,
          quantity: count,
          interval: interval(from, to),
        }),
      confirm: () => step('confirm', now()),
      cancel: () => step('cancel', { ...now(), reason: null }),
      choose: (pump: string, into?: string) =>
        step('choose', {
          ...now(),
          resourceId: pump,
          ...(into && { intoRecordId: into }),
          reason: null,
        }),
    };
  };
  /** The live booking of a line in one role, as the database has it. */
  const live = async (line: string, slot: string) => {
    const { rows } = await w.pool.query(
      `SELECT f.booking_id AS "bookingId", f.revision, f.state, f.quantity::int AS quantity
         FROM platform.booking_commitments f JOIN platform.booking_owner_cursors o USING (owner_key)
        WHERE o.record_id=$1 AND f.slot_id=$2 AND f.state IN ('hold','confirmed','inUse')`,
      [line, slot],
    );
    assert.ok(rows.length <= 1);
    return rows[0] as
      | {
          bookingId: string;
          revision: number;
          state: string;
          quantity: number;
        }
      | undefined;
  };
  /** An agreed line of a new order of this customer. */
  const lineOf = async (customer: string, from = FROM, to = TO) => {
    const order = await s.order(await w.party(customer));
    const unit = await order.unit(from, to);
    await unit.move('agree');
    return { order, unit, asks: asks(unit.line) };
  };
  /** Hand over or Return of what a line has by its name, with its stock. */
  const handOver = async (line: string, step: 'start' | 'return') => {
    const booked = (await live(line, SLOT))!;
    const moves = await w.world.runtime.entry.run(manager, (view) =>
      w.world.runtime.operationGateway.previewUnitStock(
        view,
        `${N}operation.${UNIT}_pump_${step}`,
        line,
        booked.bookingId,
        COMPANY,
      ),
    );
    return w.press(
      `${UNIT}_pump_${step}`,
      await w.onRecord(UNIT, line, {
        bookingId: booked.bookingId,
        bookingRevision: booked.revision,
        reason: null,
        ...moves?.arguments,
      }),
    );
  };
  return {
    ...s,
    kind,
    belongs,
    free,
    availability,
    asks,
    live,
    lineOf,
    handOver,
  };
}
export { PUMP };
