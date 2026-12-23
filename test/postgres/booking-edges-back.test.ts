// postgres-suite: postgres-232 (estimate 200 s)
/**
 * BOOKING-EDGES-1: a return and a repair that pass the unit on to a check
 * have it no longer, although an undo may follow; the undo takes the unit
 * again, and only while nobody else has it. And a step that takes a unit is
 * refused when the unit is not where the step starts.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import pg from 'pg';

import {
  edgesRelease,
  edgesWorld,
  op,
  withLinkChange,
} from '../helpers/booking-edges-world.js';
import { TYPES } from '../helpers/three-in-one-setup.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';

const NS = 'northstar.app';
const entity = (type: string) => `${NS}:entity.${type}`;
const step = (
  type: string,
  action: string,
  link: string,
  move: string,
  /** The owner's word: after it the record still has the unit. */
  keeps?: 'keeps',
) => ({
  kind: 'addLinkedStep',
  entity: entity(type),
  action,
  link: `${NS}:relation.${type}_${link}`,
  operation: op(`${TYPES.unit}_action_${move}`),
  ...(keeps ? { keeps: true } : {}),
});
const CHANGES = [
  {
    kind: 'extendLifecycle',
    entity: entity(TYPES.unit),
    states: [
      { label: 'Being prepared', role: 'inProgress' },
      { label: 'Out', role: 'inProgress' },
      { label: 'Awaiting check', role: 'attention' },
    ],
    transitions: [
      { label: 'Prepare', from: 'Available', to: 'Being prepared' },
      { label: 'Hand out', from: 'Being prepared', to: 'Out' },
      { label: 'Hand out at once', from: 'Available', to: 'Out' },
      { label: 'Take to check', from: 'Out', to: 'Awaiting check' },
      { label: 'Out again', from: 'Awaiting check', to: 'Out' },
      { label: 'Send to check', from: 'In repair', to: 'Awaiting check' },
      { label: 'Repair again', from: 'Awaiting check', to: 'In repair' },
      { label: 'Checked', from: 'Awaiting check', to: 'Available' },
    ],
  },
  {
    kind: 'addLink',
    entity: entity(TYPES.rental),
    label: 'Unit out',
    target: entity(TYPES.unit),
    required: false,
  },
  {
    kind: 'extendLifecycle',
    entity: entity(TYPES.rental),
    states: [
      { label: 'Prepared', role: 'inProgress' },
      { label: 'On hire', role: 'inProgress' },
    ],
    transitions: [
      { label: 'Prepare unit', from: 'Agreed', to: 'Prepared' },
      { label: 'Start hire', from: 'Prepared', to: 'On hire' },
      { label: 'End hire', from: 'On hire', to: 'Closed' },
      { label: 'Undo return', from: 'Closed', to: 'On hire' },
    ],
  },
  step(TYPES.rental, 'Prepare unit', 'unit_out', 'prepare'),
  step(TYPES.rental, 'Start hire', 'unit_out', 'hand_out', 'keeps'),
  step(TYPES.rental, 'End hire', 'unit_out', 'take_to_check'),
  step(TYPES.rental, 'Undo return', 'unit_out', 'out_again', 'keeps'),
  {
    kind: 'extendLifecycle',
    entity: entity(TYPES.job),
    states: [],
    transitions: [
      { label: 'Return unit for check', from: 'Unit in repair', to: 'Closed' },
      { label: 'Check failed again', from: 'Closed', to: 'Unit in repair' },
    ],
  },
  step(TYPES.job, 'Return unit for check', 'fleet_unit', 'send_to_check'),
  step(TYPES.job, 'Check failed again', 'fleet_unit', 'repair_again', 'keeps'),
] as unknown as CustomizationPatch[];
const SET_UNIT = `${TYPES.rental}_set_unit_out`;

let opened: ReturnType<typeof edgesWorld> | undefined;
const shared = () =>
  (opened ??= edgesWorld(
    'booking-edges-back',
    edgesRelease(
      CHANGES,
      ['in_repair', 'being_prepared', 'out', 'awaiting_check'],
      withLinkChange(TYPES.rental, 'unit_out'),
    ),
  ));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});
type Edges = Awaited<ReturnType<typeof edgesWorld>>;
const refusal = (run: Promise<unknown>) =>
  run.then(
    () => null,
    (error: unknown) => error as Error & { code?: string },
  );
const at = (days: number) =>
  `${new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)}T09:00`;

async function press(
  w: Edges,
  type: string,
  id: string,
  action: string,
  outcome: string,
  why: string,
) {
  const reviewed = await w.review(type, id, action);
  const line = reviewed.review.moveLines?.[0];
  assert.equal(line?.outcome, outcome, why);
  await w.confirm(type, action, reviewed);
}
/** The review says it cannot be done, and pressing it all the same does not. */
async function refused(
  w: Edges,
  type: string,
  id: string,
  action: string,
  why: string,
) {
  const before = await w.state(type, id);
  const reviewed = await w.review(type, id, action);
  assert.equal(reviewed.review.moveLines?.[0]?.outcome, 'wrongState', why);
  assert.equal(reviewed.grant, undefined, why);
  assert.notEqual(
    await refusal(
      w.confirm(type, action, {
        ...reviewed,
        input: {
          recordId: id,
          expectedRevision: (await w.world.read(type, id)).revision,
        },
      }),
    ),
    null,
    why,
  );
  assert.equal(await w.state(type, id), before, why);
  return reviewed.review.moveLines![0]!;
}
async function prepared(w: Edges, code: string) {
  const make = await w.setting(code);
  const unit = (await make.unit(`Loader ${code}`)).recordId;
  const rental = await w.agreedRental(make, `Rental ${code}`, at(1), at(3), {
    unit_out: unit,
  });
  await press(w, TYPES.rental, rental, 'prepare_unit', 'move', 'prepared');
  assert.equal(await w.state(TYPES.unit, unit), 'being_prepared');
  return { make, unit, rental };
}
async function onHire(w: Edges, code: string) {
  const one = await prepared(w, code);
  await press(w, TYPES.rental, one.rental, 'start_hire', 'move', 'handed out');
  assert.equal(await w.state(TYPES.unit, one.unit), 'out');
  return one;
}
async function freedByHand(w: Edges, unit: string, by: string, why: string) {
  const error = await refusal(w.move(TYPES.unit, unit, by));
  assert.equal(error, null, `${why}: ${String(error)}`);
  assert.equal(await w.state(TYPES.unit, unit), 'available');
}

test('a rental whose return can be undone holds its unit only until the return', async () => {
  const w = await shared();
  const { make, unit, rental } = await onHire(w, 'B1');
  await press(w, TYPES.rental, rental, 'end_hire', 'move', 'could not end');
  assert.equal(await w.state(TYPES.unit, unit), 'awaiting_check');
  // Undone while the unit waits for its check: the rental holds it again.
  await press(w, TYPES.rental, rental, 'undo_return', 'move', 'not undone');
  assert.equal(await w.state(TYPES.rental, rental), 'on_hire');
  assert.equal(await w.state(TYPES.unit, unit), 'out');
  await w.move(TYPES.unit, unit, 'take_to_check');
  assert.equal(
    (await refusal(w.move(TYPES.unit, unit, 'checked')))?.code,
    'MODULE_RECORD_STILL_HELD',
    'the rental is on hire again and does not hold its unit',
  );
  await press(w, TYPES.rental, rental, 'end_hire', 'alreadyMoved', 'no end');
  await freedByHand(
    w,
    unit,
    'checked',
    'a finished rental still holds its unit',
  );
  // Checked and free: the undo starts from the check, so it takes nothing.
  await refused(
    w,
    TYPES.rental,
    rental,
    'undo_return',
    'the rental went back on hire without its unit',
  );
  // Out on another rental: it is not taken a second time.
  const next = await w.agreedRental(make, 'Rental B1 next', at(5), at(6), {
    unit_out: unit,
  });
  await press(w, TYPES.rental, next, 'prepare_unit', 'move', 'not prepared');
  await press(w, TYPES.rental, next, 'start_hire', 'move', 'not started');
  const line = await refused(
    w,
    TYPES.rental,
    rental,
    'undo_return',
    'two rentals had one unit on hire',
  );
  assert.deepEqual(line.heldBy, [
    { entityId: entity(TYPES.rental), recordId: next },
  ]);
  assert.equal(await w.state(TYPES.unit, unit), 'out');
});

test('an undo reviewed while the unit was free is not used once another record has it', async () => {
  const w = await shared();
  const { make, unit, rental } = await onHire(w, 'B2');
  await press(w, TYPES.rental, rental, 'end_hire', 'move', 'could not end');
  const early = await w.review(TYPES.rental, rental, 'undo_return');
  assert.equal(early.review.moveLines?.[0]?.outcome, 'move');
  await w.move(TYPES.unit, unit, 'checked');
  const next = await w.agreedRental(make, 'Rental B2 next', at(5), at(6), {
    unit_out: unit,
  });
  await press(w, TYPES.rental, next, 'prepare_unit', 'move', 'not prepared');
  await press(w, TYPES.rental, next, 'start_hire', 'move', 'not started');
  assert.equal(
    (await refusal(w.confirm(TYPES.rental, 'undo_return', early)))?.code,
    'MODULE_LINKED_STEP_REFUSED',
  );
  assert.equal(await w.state(TYPES.rental, rental), 'closed');
});

test('a job whose check can fail again holds its unit only while it repairs, and a job closed by hand holds none', async () => {
  const w = await shared();
  const make = await w.setting('B3');
  const unit = (await make.unit('Loader B3')).recordId;
  const job = async (name: string) => {
    const { recordId } = await make.job(name, unit);
    await w.move(TYPES.job, recordId, 'open');
    return recordId;
  };
  // Never had the unit: closed by hand while it is free.
  await w.move(TYPES.job, await job('Job B3 by hand'), 'close');
  const a = await job('Job B3');
  const take = (id: string) =>
    press(w, TYPES.job, id, 'take_unit_in', 'move', 'not taken in');
  await take(a);
  await press(w, TYPES.job, a, 'return_unit_for_check', 'move', 'no return');
  assert.equal(await w.state(TYPES.job, a), 'closed');
  assert.equal(await w.state(TYPES.unit, unit), 'awaiting_check');
  await press(w, TYPES.job, a, 'check_failed_again', 'move', 'not reopened');
  assert.equal(await w.state(TYPES.unit, unit), 'in_repair');
  assert.equal(
    (await refusal(w.move(TYPES.unit, unit, 'back_in_service')))?.code,
    'MODULE_RECORD_STILL_HELD',
  );
  await press(w, TYPES.job, a, 'return_unit_for_check', 'move', 'no return');
  await freedByHand(w, unit, 'checked', 'a finished job still holds its unit');
  // A later job is alone with it: two closed ones do not keep it back.
  const later = await job('Job B3 later');
  await take(later);
  await press(
    w,
    TYPES.job,
    later,
    'return_unit_to_service',
    'move',
    'a closed job kept the unit in repair',
  );
  assert.equal(await w.state(TYPES.unit, unit), 'available');
});

test('a prepared rental whose unit was changed does not go on hire without it', async () => {
  const w = await shared();
  const { make, unit, rental } = await prepared(w, 'B4');
  const second = (await make.unit('Loader B4 second')).recordId;
  await w.relink(SET_UNIT, TYPES.rental, rental, second);
  const line = await refused(
    w,
    TYPES.rental,
    rental,
    'start_hire',
    'the rental went on hire with a unit that stayed available',
  );
  assert.equal(line.heldBy, undefined);
  assert.equal(await w.state(TYPES.unit, second), 'available');
  // Nobody holds the first one any more; the second is prepared by hand.
  await w.move(TYPES.unit, second, 'prepare');
  await press(w, TYPES.rental, rental, 'start_hire', 'move', 'not started');
  assert.equal(await w.state(TYPES.unit, second), 'out');
  assert.equal(await w.state(TYPES.unit, unit), 'being_prepared');
});

test('an exchange inside the booking moves the hold to the other unit at its instant; the link stays, and nobody else may say so', async () => {
  const w = await shared();
  const make = await w.setting('B5');
  const [first, second] = [
    (await make.unit('Loader B5')).recordId,
    (await make.unit('Loader B5 second')).recordId,
  ];
  const rental = await w.agreedRental(make, 'Rental B5', at(1), at(3), {
    unit_out: first,
  });
  // This company's rentals do not go on hire with an open booking of their
  // own, so another one books, and its booking is made this rental's below.
  const booker = await w.agreedRental(make, 'Rental B5 booker', at(1), at(3));
  const { bookingId } = await w.book(booker, first, at(1), at(3));
  const other = await w.agreedRental(make, 'Rental B5 other', at(8), at(9));
  await w.book(other, second, at(8), at(9));
  await press(w, TYPES.rental, rental, 'prepare_unit', 'move', 'not prepared');
  await press(w, TYPES.rental, rental, 'start_hire', 'move', 'not started');

  const who = await w.world.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    (view) =>
      Promise.resolve({
        release: view.release.releaseId,
        tenant_id: view.tenantId,
        environment_id: view.environmentId,
        principal_id: view.principalId,
      }),
  );
  const link = `${NS}:relation.${TYPES.rental}_unit_out`;
  const client = new pg.Client({ connectionString: w.world.databaseUrl });
  await client.connect();
  try {
    await client.query('BEGIN');
    // No screen of this branch exchanges a unit: the engine's own last event
    // is planted as its `swap` leaves it, and gone again with the ROLLBACK.
    const instant = '2026-01-02T03:04:05.000Z';
    await client.query('SET LOCAL session_replication_role = replica');
    await client.query(
      'UPDATE platform.booking_owner_cursors SET record_id=$1 WHERE record_id=$2',
      [rental, booker],
    );
    await client.query(
      `WITH next AS (
         UPDATE platform.booking_commitments f
            SET state='inUse', out_quantity=f.quantity, revision=f.revision+1,
                resource_key=d.resource_key, assigned_unit_key=d.resource_key
           FROM platform.booking_commitments was, platform.booking_resources d
          WHERE f.booking_id=$1 AND was.booking_id=$1 AND d.record_id=$2
          RETURNING f.*, was.resource_key AS was_key)
       INSERT INTO platform.booking_history (tenant_id,environment_id,booking_id,revision,owner_key,cursor_value,
           before_fact,after_fact,operation,effective_at,recorded_at,receipt_id)
       SELECT tenant_id,environment_id,booking_id,revision,owner_key,1000000,
              jsonb_build_object('state','inUse','resource_key',was_key),to_jsonb(next),'swap',$3,now(),gen_random_uuid() FROM next`,
      [bookingId, second, instant],
    );
    await client.query('SET LOCAL session_replication_role = origin');
    for (const [name, value] of Object.entries({
      tenant_id: who.tenant_id,
      environment_id: who.environment_id,
      principal_id: who.principal_id,
      creation_action: op('exchange'),
    }))
      await client.query('SELECT set_config($1,$2,true)', [
        `north_star.${name}`,
        value,
      ]);
    await client.query('SET LOCAL ROLE north_star_runtime');
    const exchange = async (holder: string, unit: string, when: string) => {
      await client.query('SAVEPOINT exchange');
      const error = await refusal(
        client.query(
          'SELECT platform.record_hold_write($1,$2,$3,$4,$5,$6,$7,$8,$9)',
          [
            who.release,
            'exchanged',
            entity(TYPES.rental),
            holder,
            link,
            op('exchange'),
            bookingId,
            unit,
            when,
          ],
        ),
      );
      if (error) await client.query('ROLLBACK TO SAVEPOINT exchange');
      return error?.message ?? null;
    };
    const holders = async (unit: string) =>
      (
        await client.query<{ holds: { holders: { recordId: string }[] } }>(
          'SELECT north_star_internal.record_holds_of($1,$2,$3,$4,$5,$6,$7) AS holds',
          [
            who.release,
            entity(TYPES.unit),
            unit,
            [link],
            ['in_repair', 'being_prepared', 'out', 'awaiting_check'].map(
              (state) => `${NS}:state.${TYPES.unit}_${state}`,
            ),
            null,
            null,
          ],
        )
      ).rows[0]!.holds.holders.map((one) => one.recordId);
    assert.deepEqual(await holders(first), [rental]);
    const why = 'a unit was written as held that the booking does not name';
    assert.equal(
      await exchange(rental, first, instant),
      'recordHold.noExchange',
      why,
    );
    assert.equal(
      await exchange(rental, second, '2026-01-02T03:04:06.000Z'),
      'recordHold.noExchange',
      why,
    );
    // Somebody else's booking: that record has nothing, and gets nothing.
    assert.equal(await exchange(other, second, instant), null);
    assert.deepEqual(await holders(second), []);

    assert.equal(await exchange(rental, second, instant), null);
    assert.deepEqual(await holders(first), []);
    assert.deepEqual(await holders(second), [rental]);
    await client.query('RESET ROLE');
    const { rows } = await client.query<{ held: string; ends: boolean }>(
      `SELECT held_id::text AS held, (CASE WHEN let_go_at IS NULL THEN taken_at ELSE let_go_at END)=$2 AS ends
         FROM platform.record_holds WHERE holder_id=$1 ORDER BY let_go_at NULLS LAST, taken_at`,
      [rental, instant],
    );
    assert.deepEqual(
      rows.filter((row) => row.ends),
      [
        { held: first, ends: true },
        { held: second, ends: true },
      ],
    );
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await client.end();
  }
});
