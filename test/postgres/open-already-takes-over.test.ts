// postgres-suite: postgres-298 (estimate 200 s)
/**
 * BATCH-262, GREEN-TAG-1 with SERVICE-DUE-1: a step would open a job for a
 * unit whose last job is still open. No second job is made, and the open one
 * has the unit from the moment the check lets it go: a unit in repair is never
 * without the record that says so. Where another record has the unit too, it
 * stays with that one, and the page says so before the yes.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import pg from 'pg';

import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { holds } from '../helpers/booking-edges-exchange.js';
import { edgesRelease } from '../helpers/booking-edges-world.js';
import {
  CHECK_TYPES,
  composeSecondStop,
  opening,
} from '../helpers/returned-unit-setup.js';
import { returnedUnitWorld } from '../helpers/returned-unit-world.js';
import { TYPES } from '../helpers/three-in-one-setup.js';

const entity = (type: string) => `${NS}:entity.${type}`;
/** A unit is looked at once a year; closing a job on it is that look. */
const YEARLY = [
  ...(
    [
      [TYPES.unit, 'Last looked at'],
      [TYPES.job, 'Looked at on'],
    ] as const
  ).map(([type, label]) => ({
    kind: 'addField',
    entity: entity(type),
    field: { label, type: 'date', required: false },
  })),
  {
    kind: 'declareDue',
    entity: entity(TYPES.unit),
    followUp: `${NS}:relation.${TYPES.job}_fleet_unit`,
    label: 'Yearly look',
    every: '365',
    unit: 'day',
    soonDays: '30',
    doneStates: [`${NS}:state.${TYPES.job}_closed`],
    doneDay: `${NS}:field.${TYPES.job}_looked_at_on`,
    startDay: `${NS}:field.${TYPES.unit}_last_looked_at`,
  },
] as unknown as CustomizationPatch[];

/** And a check a person makes by hand, whose one action takes the unit out of
 * booking by its own step and opens a job. */
function company() {
  const composed = composeSecondStop();
  const more = [
    ...YEARLY,
    {
      kind: 'extendLifecycle',
      entity: entity(CHECK_TYPES.check),
      states: [],
      transitions: [{ label: 'Failed', from: 'New', to: 'Not usable' }],
    },
    {
      kind: 'addLinkedStep',
      entity: entity(CHECK_TYPES.check),
      action: 'Failed',
      link: `${NS}:relation.${CHECK_TYPES.check}_fleet_unit`,
      operation: `${NS}:operation.${TYPES.unit}_action_send_to_repair`,
    },
  ] as unknown as CustomizationPatch[];
  const applied = applyCustomizationPatches(composed.base, [
    ...composed.changes.map((change) => change.patch),
    ...more,
  ]);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const opens = opening({
    from: CHECK_TYPES.check,
    action: 'Failed',
    opens: TYPES.job,
    copies: {
      Name: 'Name',
      Customer: 'Customer',
      Currency: 'Currency',
      Location: 'Location',
      'Fleet unit': 'Fleet unit',
    },
  }).draft(applied.authored as never);
  return edgesRelease(
    [...more, opens as unknown as CustomizationPatch],
    undefined,
    undefined,
    composed,
  );
}

let opened: ReturnType<typeof returnedUnitWorld> | undefined;
const shared = () =>
  (opened ??= returnedUnitWorld('open-already-takes-over', company()));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});

/** A returned unit in its check, and a job on it that was open before. */
async function openBefore(code: string) {
  const w = await shared();
  const make = await w.setting(code);
  const kind = await w.kind(`Kind ${code}`, [['Brakes hold', true]]);
  const unit = (await make.unit(`Loader ${code}`, { kind })).recordId;
  const name = `Rental ${code}`;
  const { rental, booking } = await w.rentOut(make, unit, name);
  const job = (await make.job(`Job ${code}`, unit)).recordId;
  const { opened: check } = await w.press(rental, 'return', booking);
  assert.ok(check);
  return {
    w,
    make,
    unit,
    job,
    check,
    links: {
      fleet_unit: unit,
      rental_order: rental,
      customer: make.customer,
      location: make.place,
    },
    has: async () =>
      (await holds(w, unit)).filter((row) => !row.until).map((r) => r.holder),
    jobs: async () =>
      (await w.world.list(`${NS}:query.${TYPES.job}_list`)).length,
    byHand: () =>
      w.move(TYPES.unit, unit, 'back_in_service').then(
        () => null,
        (error: unknown) => (error as Error).message,
      ),
  };
}

test('a job that is open already has the unit from the moment the check lets it go, and no second one is made', async () => {
  const one = await openBefore('A1');
  const { w, unit, job, check } = one;
  assert.deepEqual(await one.has(), [check]);
  const before = await one.jobs();
  assert.deepEqual(await w.warnings(w.CHECK, check, 'hand_to_the_workshop'), [
    'It opens no other Jobs record: Jobs Job A1 is open already.',
    'That Jobs record then has Fleet units Loader A1, and this record no longer has it.',
  ]);
  const result = await w.move(w.CHECK, check, 'hand_to_the_workshop');
  assert.equal(result.opened?.recordId, job, 'the step names the open job');
  assert.equal(await one.jobs(), before, 'a second job was made');
  assert.deepEqual(
    await one.has(),
    [job],
    'a unit in repair is held by nobody',
  );
  const [was, is] = (await holds(w, unit)).slice(-2);
  assert.equal(was!.until, is!.from, 'the unit was nobody’s for a moment');
  assert.match((await one.byHand()) ?? 'freed', /Jobs Job A1 still holds it/u);
  // Its own work ends it, as with a job the step had opened.
  await w.move(TYPES.job, job, 'open');
  await w.move(TYPES.job, job, 'give_up');
  assert.deepEqual(await one.has(), []);
  assert.equal(await one.byHand(), null);
});

test('where another record has the unit too, the open job does not take it, and the page says who has it', async () => {
  const one = await openBefore('A2');
  const { w, check } = one;
  const second = (
    await w.world.create(
      w.CHECK,
      { name: 'Second check A2', currency: 'CAD' },
      one.links,
    )
  ).recordId;
  await w.confirm(
    w.CHECK,
    'start_check',
    await w.review(w.CHECK, second, 'start_check'),
  );
  assert.deepEqual((await one.has()).sort(), [check, second].sort());
  const [, said] = await w.warnings(w.CHECK, check, 'hand_to_the_workshop');
  assert.match(
    said ?? '',
    /^This record no longer has Fleet units Loader A2, and the Jobs record that is open already does not take it\..*Second check A2/u,
  );
  await w.move(w.CHECK, check, 'hand_to_the_workshop');
  assert.deepEqual(
    await one.has(),
    [second],
    'the open job took a unit another record has',
  );
});

/** A free unit, a job on it that is open already, and a check made by hand. */
async function byHandCheck(code: string) {
  const w = await shared();
  const make = await w.setting(code);
  const kind = await w.kind(`Kind ${code}`, [['Brakes hold', true]]);
  const unit = (await make.unit(`Loader ${code}`, { kind })).recordId;
  const start = Date.now() + 40 * 24 * 3_600_000;
  const day = (offset: number) =>
    `${new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Edmonton', dateStyle: 'short' }).format(new Date(start + offset * 24 * 3_600_000))}T08:00`;
  const rental = await w.agreedRental(make, `Rental ${code}`, day(0), day(1));
  const check = async (name: string) =>
    (
      await w.world.create(
        w.CHECK,
        { name, currency: 'CAD' },
        {
          fleet_unit: unit,
          rental_order: rental,
          customer: make.customer,
          location: make.place,
        },
      )
    ).recordId;
  return {
    w,
    unit,
    check,
    job: (await make.job(`Job ${code}`, unit)).recordId,
    has: async () =>
      (await holds(w, unit))
        .filter((row) => !row.until)
        .map((r) => r.holder)
        .sort(),
    says: (id: string) => w.warnings(w.CHECK, id, 'failed'),
    fails: async (id: string) =>
      w.confirm(w.CHECK, 'failed', await w.review(w.CHECK, id, 'failed')),
  };
}

test('a check whose own step puts the unit into repair gives it to the job that is open already', async () => {
  const { w, unit, job, check, has, says, fails } = await byHandCheck('B1');
  const failed = await check('Check B1');
  assert.deepEqual(await says(failed), [
    'It opens no other Jobs record: Jobs Job B1 is open already.',
    'That Jobs record then has Fleet units Loader B1, and this record no longer has it.',
  ]);
  const result = await fails(failed);
  assert.equal(result.opened?.recordId, job);
  assert.equal(await w.state(TYPES.unit, unit), 'in_repair');
  assert.deepEqual(
    await has(),
    [job],
    'a finished check keeps the unit, and the open job has nothing',
  );
  await w.move(TYPES.job, job, 'open');
  await w.move(TYPES.job, job, 'give_up');
  assert.deepEqual(await has(), []);
  await w.move(TYPES.unit, unit, 'back_in_service');
});

test('where the open job has the unit by its own step only the check lets go; where a third record has it the check keeps it and says so', async () => {
  const one = await byHandCheck('B2');
  await one.w.confirm(
    TYPES.job,
    'open_with_the_unit_in',
    await one.w.review(TYPES.job, one.job, 'open_with_the_unit_in'),
  );
  const failed = await one.check('Check B2');
  await one.fails(failed);
  assert.deepEqual(
    await one.has(),
    [one.job],
    'the job lost the unit it had, or the finished check keeps it',
  );
  const two = await byHandCheck('B3');
  const third = await two.check('Third B3');
  await two.w.confirm(
    two.w.CHECK,
    'start_check',
    await two.w.review(two.w.CHECK, third, 'start_check'),
  );
  const last = await two.check('Check B3');
  assert.match(
    (await two.says(last))[1] ?? '',
    /^This record then has Fleet units Loader B3, and the Jobs record that is open already does not take it\..*Third B3/u,
  );
  await two.fails(last);
  assert.deepEqual(await two.has(), [last, third].sort());
});

test('a step that opens a job waits for the key of a due job before it holds any row, as the button does', async () => {
  const { w, unit, check, fails } = await byHandCheck('B4');
  const failed = await check('Check B4');
  const admin = new pg.Pool({ connectionString: w.world.databaseUrl });
  const other = await admin.connect();
  try {
    const { rows } = await admin.query<{ text: string }>(
      `SELECT concat_ws('|', 'northstar.due:' || r.tenant_id, r.environment_id, $3::text, $2::text, $1::text) AS text
         FROM platform.record_creation_occurrences r WHERE r.record_id=$1::uuid LIMIT 1`,
      [unit, `${NS}:relation.${TYPES.job}_fleet_unit`, COMPANY],
    );
    assert.equal(rows.length, 1, 'the unit has no scope');
    await other.query('BEGIN');
    await other.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
      rows[0]!.text,
    ]);
    const pressed = fails(failed);
    let waits = 0;
    for (let i = 0; i < 100 && !waits; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      waits = (
        await admin.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM pg_locks l JOIN pg_stat_activity a USING (pid)
            WHERE NOT l.granted AND l.locktype='advisory' AND a.datname=current_database()`,
        )
      ).rows[0]!.n;
    }
    assert.equal(waits, 1, 'the step did not wait for the key');
    // Whoever holds the key can take the rows: nobody waits in a ring.
    const { rows: tables } = await admin.query<{ name: string }>(
      `SELECT DISTINCT table_name AS name FROM information_schema.columns
        WHERE table_schema='north_star_module' AND column_name='record_id'`,
    );
    let free = 0;
    for (const { name } of tables) {
      const found = await other.query(
        `SELECT 1 FROM north_star_module."${name}" WHERE record_id=ANY($1::uuid[]) FOR UPDATE NOWAIT`,
        [[unit, failed]],
      );
      free += found.rowCount ?? 0;
    }
    await other.query('ROLLBACK');
    await pressed;
    assert.equal(free, 2, 'the step held a row while it waited for the key');
  } finally {
    await other.query('ROLLBACK').catch(() => undefined);
    other.release();
    await admin.end();
  }
});
