/** KIND-COUNT-1: a yard with machines of a kind, on a database; every step goes
 * through the operation its page presses. */
import assert from 'node:assert/strict';

import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { randomUUID } from 'node:crypto';

import { COMPANY } from '../agent/agent-world.js';
import { outcome } from './billing-drafts-world.js';
import { BY_KIND, SERVICE } from './kind-count-steps.js';
import {
  at,
  field,
  N,
  relation,
  words,
  type Json,
  type ProofWorld,
} from './proof-world.js';
import { KIND, PUMP, SLOT, UNIT, severalUnits } from './several-units.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from './stock-tracking-owner.js';
import { untilTheyWait } from './two-connections.js';

const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const verb = (name: string) => `${UNIT}_pump_kind_${name}`;
export const FROM = '2027-06-10T09:00';
export const TO = '2027-06-12T09:00';

export async function kindYard(
  w: ProofWorld,
  code = '',
  /** How many pieces, since when, and whether a line has stages. */
  {
    stocked = '3',
    since,
    stages = true,
    numbered = false,
  }: {
    stocked?: string;
    since?: string;
    stages?: boolean;
    /** Every machine is stock by its own number, or all of one lot. */
    numbered?: boolean | 'lot';
  } = {},
) {
  if (numbered) await followNumbers(w);
  const s = await severalUnits(w, stocked, since, code, numbered);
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
  const free = async (from = FROM, to = TO, of = kind, line?: string) => {
    const answer = await availability(of, from, to, line);
    return Number(answer.available);
  };
  const availability = async (
    of: string,
    from: string,
    to: string,
    /** The line that asks, where only some things suit it. */
    line?: string,
  ) => {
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
            ...(line && {
              work: {
                operationId: `${N}operation.${verb('hold')}`,
                recordId: line,
                companyId: COMPANY,
              },
            }),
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
    let answer: Json | undefined;
    const now = () => ({
      bookingId: claim!.bookingId,
      bookingRevision: claim!.revision,
    });
    const step = async (name: string, args: Json) => {
      const input = { ...(await w.onRecord(UNIT, line)), arguments: args };
      const said = await outcome(
        w.world.invoke(verb(name), input as never).then((done) => {
          answer = done.capabilityResult as Json;
          return done;
        }),
      );
      claim = (await live(line, BY_KIND)) as typeof claim;
      return said;
    };
    return {
      line,
      claim: () => claim,
      /** What the last press said beside its yes. */
      answer: () => answer,
      /** What stands in the database for it. */
      seen: () => live(line, BY_KIND),
      hold: (count: string, from = FROM, to = TO, of = kind) =>
        step('hold', {
          resourceId: of,
          quantity: count,
          interval: interval(from, to),
        }),
      confirm: () => step('confirm', now()),
      cancel: () => step('cancel', { ...now(), reason: null }),
      count: (now_: string) =>
        step('changecount', { ...now(), quantity: now_, reason: null }),
      dates: (from: string, to: string) =>
        step('changeinterval', { ...now(), interval: interval(from, to) }),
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
  const lineOf = async (
    customer: string,
    from = FROM,
    to = TO,
    shop?: string,
  ) => {
    const order = await s.order(await w.party(customer));
    const unit = await order.unit(from, to);
    if (shop) await w.edit(UNIT, unit.line, { shop });
    if (stages) await unit.move('agree');
    return { order, unit, asks: asks(unit.line) };
  };
  /** Other hours for what a line has by its name. */
  const moveNamed = async (line: string, from: string, to: string) => {
    const booked = (await live(line, SLOT))!;
    return w.tried(
      `${UNIT}_pump_change_interval`,
      await w.onRecord(UNIT, line, {
        bookingId: booked.bookingId,
        bookingRevision: booked.revision,
        interval: interval(from, to),
      }),
    );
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
  /** Pieces of the yard's machines taken out by a slip, or written off;
   * 'succeeded' or why not. */
  const slip = (pieces: string, number?: string, off = false) =>
    outcome(
      (async () => {
        const recordId = randomUUID();
        const at_ = new Date().toISOString();
        await w.world.create(
          'inventory_transaction',
          {
            actor_id: 'kind-count',
            recorded_at: at_,
            source_id: recordId,
            source_type: 'inventoryTransaction',
            state: `${N}option.inventory_transaction_state_draft`,
            effective_at: at_,
            reason_code: 'MOVE',
            reason_narrative: 'Lent out',
            type: `${N}option.inventory_transaction_type_${off ? 'adjustment' : 'transfer'}`,
          },
          {},
          recordId,
        );
        await w.world.create(
          'inventory_transaction_line',
          {
            from_location_id: s.depot,
            to_location_id: off ? null : s.out,
            item_id: s.item,
            line_number: '1',
            quantity: off ? `-${pieces}` : pieces,
            unit_id: 'EA',
            ...(number && { tracking_number: number }),
          },
          { transaction: recordId },
        );
        return w.world.invoke('inventory_transaction_post', {
          recordId,
          expectedRevision: await w.revision('inventory_transaction', recordId),
        });
      })(),
    );
  /** Days on which one machine is in service. */
  const service = (pump: string, from: string, to: string) =>
    w.create(SERVICE, { name: 'Service', from, to }, { machine: pump });
  /** The bookings that are short, as a page reads them. */
  const short = (of?: string) =>
    w.world.runtime.entry.run(manager, (view) =>
      w.app.runtime.kindShort(view, COMPANY, {
        entityId: `${N}entity.${KIND}`,
        ...(of && { recordId: of }),
      }),
    );
  /** What the page says before the yes when a thing is held by its name. */
  const namePage = (line: string, pump: string) =>
    reviewed(w, line, `${UNIT}_pump_hold`, {
      [`${N}input.${UNIT}_pump_hold_resource`]: pump,
      ...hoursOf(`${N}input.${UNIT}_pump_hold_when`),
    });
  /** While the right to see the bookings of lines is taken away. */
  const withoutBookings = async (work: () => Promise<void>) => {
    const set = (value: string) =>
      w.pool.query(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=${value} WHERE permission_id=$1`,
        [`${N}permission.${UNIT}_bookings`],
      );
    assert.ok((await set('clock_timestamp()')).rowCount);
    try {
      await work();
    } finally {
      await set('NULL');
    }
  };
  return {
    ...s,
    short,
    slip,
    service,
    namePage,
    withoutBookings,
    kind,
    belongs,
    free,
    availability,
    asks,
    live,
    lineOf,
    moveNamed,
    handOver,
  };
}

/** Somebody goods can be sold to. */
export async function customerOf(w: ProofWorld, name: string) {
  const party = await w.party(name);
  await w.press('party_role_create', {
    recordId: randomUUID(),
    values: {
      [field('party_role_kind')]: `${N}option.customer`,
      [field('party_role_status')]: `${N}option.active`,
    },
    relations: { [relation('party_role_party')]: party },
  });
  return party;
}
/** The company follows stock by number, as its owner switches it on. */
async function followNumbers(w: ProofWorld) {
  const { tenantId, environmentId } = w.app.runtime.identity;
  const scope = { tenantId, environmentId };
  await switchStockTracking(
    w.pool,
    scope,
    await seatStaffAccount(w.pool, scope, 'staff-owner'),
    COMPANY,
  );
}

/** The inputs of an interval as the page posts them. */
const hoursOf = (inputId: string, from = FROM, to = TO) => ({
  [`${inputId}:start`]: from,
  [`${inputId}:end`]: to,
});
/** A Task of a line, up to what stands before the yes; in words. */
async function reviewed(
  w: ProofWorld,
  line: string,
  task: string,
  inputs: Record<string, string>,
): Promise<string> {
  const url = w.urlOf(UNIT, line);
  const post = async (values: Record<string, string>) => {
    const answer = await fetch(url, {
      method: 'POST',
      redirect: 'manual',
      headers: { ...manager.headers, origin: url.origin },
      body: new URLSearchParams({
        compositionAction: `${N}action.${task}`,
        ...values,
      }),
    });
    return answer.text();
  };
  const taskToken = /name="taskToken" value="([^"]+)"/u.exec(
    await post({}),
  )?.[1];
  assert.ok(taskToken, 'the Task opens');
  const shown = words(
    await post({ taskToken, taskStage: 'prepare', ...inputs }),
  );
  assert.ok(shown, `what stands before the yes of ${task}`);
  return shown;
}
export const askPage = (
  w: ProofWorld,
  line: string,
  kind: string,
  count: string,
  from = FROM,
  to = TO,
) =>
  reviewed(w, line, verb('hold'), {
    ...hoursOf(`${N}input.${UNIT}_pump_kind_when`, from, to),
    [`${N}input.${UNIT}_pump_kind_which`]: kind,
    [`${N}input.${UNIT}_pump_kind_count`]: count,
  });
export const listPage = async (w: ProofWorld, type: string) => {
  const url = new URL('/', w.app.baseUrl);
  url.searchParams.set('surface', `${N}surface.${type}_list`);
  url.searchParams.set(
    `${N}parameter.${type}_list_legal_entity_scope`,
    COMPANY,
  );
  return words(await (await fetch(url, manager)).text());
};
/** Presses that all wait for one kind's row, let go together: PostgreSQL
 * sends them on one after the other. */
export async function atOnce(
  w: ProofWorld,
  kind: string,
  presses: readonly (() => Promise<string>)[],
  /** What somebody else does, and is done with, while they wait. */
  meanwhile?: () => Promise<void>,
): Promise<string[]> {
  const holder = await w.pool.connect();
  try {
    await holder.query('BEGIN');
    // Asked for once, so that the kind has its row to wait for.
    const { rowCount } = await holder.query(
      `SELECT FROM platform.booking_resources WHERE record_id=$1 AND kind='class' FOR UPDATE`,
      [kind],
    );
    assert.equal(rowCount, 1);
    const said = presses.map((press) => press());
    await untilTheyWait(w.pool, presses.length);
    await meanwhile?.();
    await holder.query('COMMIT');
    return await Promise.all(said);
  } finally {
    holder.release();
  }
}
export { PUMP };
