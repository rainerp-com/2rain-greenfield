// postgres-suite: postgres-624 (estimate 280 s)
/**
 * STAGE-BILLS-1 on PostgreSQL, the rent of a hire: 270.00 that was issued before
 * a total was agreed stops the total by its number; the daily run prepares no
 * rent beside a total; a job that is done after the order was closed frees what
 * waited for it; and "Close" against "Generate charges" bills everything once.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import pg from 'pg';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { at, lostWorld, type LostWorld } from '../helpers/lost-unit-world.js';
import { voided } from '../helpers/let-go.js';
import { preparing } from '../helpers/prepared-bills.js';
import {
  amounts,
  billExtras,
  CLOSE,
  hired,
  known,
  press,
  unbooked,
} from '../helpers/stage-bills-hire-days.js';
import { EXTRAS, HIRE, is, RENT_STEPS } from '../helpers/stage-bills-hire.js';
import { entity, TYPES } from '../helpers/three-in-one-setup.js';

let opened: Promise<LostWorld> | undefined;
const world = () =>
  (opened ??= lostWorld('stage-bills-rent', {
    steps: RENT_STEPS,
    bare: true,
    daily: true,
    day: '90.00',
  }));
after(async () => {
  await (await opened)?.admin.end();
});

/** The column a field or a link of a type is stored in. */
const column = (name: string) =>
  pg.escapeIdentifier(
    physicalNameFor(
      'column',
      `northstar.app:${name}${name.startsWith('relation.') ? '/target-record-id' : ''}`,
    ),
  );

test('270.00 of rent issued before 200.00 was agreed: refused by its number', async () => {
  const w = await world();
  const before = await known(w);
  const { hire, back } = await hired(w, 'Rent before', [
    'The whole hire',
    '200',
    'ordinary',
  ]);
  await back();
  await w.generate(hire);
  const [rent] = await w.bills(before);
  await w.date(rent!.id);
  await w.post(TYPES.invoice, rent!.id);
  // FIXTURE: an order without an approval is changed on its own page; here the
  // line is marked in its table.
  const kind = column(`field.${EXTRAS}_kind`);
  const marked = await w.admin.query(
    `UPDATE ${await w.table(EXTRAS)} SET ${kind}=$1
      WHERE ${kind}=$2 AND ${column(`relation.${EXTRAS}_parent`)}=$3`,
    [is('agreed_total'), is('ordinary'), hire],
  );
  assert.equal(marked.rowCount, 1);
  const reviewed = await w.review(CLOSE, hire);
  assert.equal(reviewed.grant ?? null, null);
  assert.match(
    w.said(reviewed),
    /a part of that is billed on \S+ already\. Void \S+ first/u,
  );
  await voided(w.world, TYPES.invoice, rent!.id);
  const now = await known(w);
  await press(w, CLOSE, hire);
  assert.deepEqual(await amounts(w, now), [['200.00']]);
});

test('the daily run prepares no rent beside an agreed total', async () => {
  const w = await world();
  const before = await known(w);
  const agreed = await hired(w, 'Daily agreed', [
    'The whole hire',
    '200',
    'agreed_total',
  ]);
  const plain = await hired(w, 'Daily plain', ['Delivery', '45']);
  await agreed.back();
  await plain.back();
  const { hostname, port, pathname, username, password } = new URL(
    w.world.databaseUrl,
  );
  const pool = new pg.Pool({
    host: hostname,
    port: Number(port),
    database: pathname.slice(1),
    user: decodeURIComponent(username),
    password: decodeURIComponent(password),
  });
  const p = await preparing({
    app: { runtime: w.world.runtime },
    pool,
  } as never);
  try {
    const { scheduleId } = await p.setUp(await p.owner(), HIRE);
    await p.run(scheduleId);
    // The same run made the draft of the other one: 270.00 of rent.
    assert.deepEqual(
      (await p.standing(plain.hire)).map(({ cents, run }) => [cents, run]),
      [['27000', true]],
    );
    assert.deepEqual(await p.standing(agreed.hire), []);
    assert.deepEqual(await amounts(w, before), [['270.00']]);
  } finally {
    await p.close();
    await pool.end();
  }
});

test('the linked job is done after the order was closed: then it is billed', async () => {
  const w = await world();
  const before = await known(w);
  const hire = await unbooked(
    w,
    'Cleaned later',
    ['Cleaning', '80', 'after_the_job'],
    ['Delivery', '45'],
  );
  // FIXTURE: the link is set in its table, as an order still in Quote does it.
  const { recordId: job } = await w.world.create(
    TYPES.job,
    { name: 'Clean it', currency: 'CAD' },
    { customer: w.make.customer, location: w.make.kept },
  );
  await w.admin.query(
    `UPDATE ${await w.table(HIRE)} SET ${column(`relation.${HIRE}_cleaning_job`)}=$1 WHERE record_id=$2`,
    [job, hire],
  );
  assert.match(
    await press(w, CLOSE, hire),
    /Cleaning on Cleaned later \(CAD 80\.00\) waits: .*it waits for is “Closed”/u,
  );
  assert.deepEqual(await amounts(w, before), [['45.00']]);
  const step = async (action: string) =>
    w.world.invoke(`${TYPES.job}_action_${action}`, {
      recordId: job,
      expectedRevision: await w.revision(TYPES.job, job),
    });
  await step('open');
  await step('close');
  await billExtras(w, hire);
  assert.deepEqual(await amounts(w, before), [['80.00', '45.00']]);
});

test('several units: billed when none is planned or out any more', async () => {
  const w = await world();
  const state = async (kind: string, company: string | null, hires: string[]) =>
    (
      await w.scoped('SELECT platform.bookings_of_records($1,$2,$3) AS now', [
        hires,
        hires.map(() => kind),
        hires.map(() => company),
      ])
    ).rows[0]!.now as string;
  const now = (...hires: string[]) => state(entity(HIRE), w.company, hires);
  const out = await hired(w, 'Still out');
  const home = await hired(w, 'Home');
  const planned = await unbooked(w, 'Planned');
  const unit = await w.unit('Pump planned', null);
  const none = await unbooked(w, 'Nothing');
  await w.book(planned, unit, at(3), at(5));
  await home.back();
  const all = [out.hire, home.hire, planned] as const;
  // The same number is asked for as a different company's, or a line's.
  // The physical hire has already been returned. Neither other owner was.
  const returns = async (kind: string, company: string | null, hold: boolean) =>
    (
      await w.scoped(
        'SELECT things, back FROM platform.billing_things_back($1,$2,$3,$4,$5)',
        [[home.hire], [kind], [company], [home.hire], hold],
      )
    ).rows;
  assert.deepEqual(await returns(entity(HIRE), w.company, true), [
    { things: 1, back: 1 },
  ]);
  const otherCompany = '20000000-0000-4000-8000-000000000008';
  assert.notEqual(otherCompany, w.company);
  assert.deepEqual(
    await returns(entity(HIRE), otherCompany, true),
    [],
    'a return ended a charge in another company',
  );
  assert.deepEqual(
    await returns(entity(EXTRAS), w.company, false),
    [],
    'a return ended a charge on another type',
  );
  assert.deepEqual(
    await returns(entity(HIRE), null, false),
    [],
    'a shared record borrowed a company return',
  );
  assert.equal(
    await state(entity(HIRE), otherCompany, [out.hire]),
    'none',
    'another company held a bill open',
  );
  assert.equal(
    await state(entity(EXTRAS), w.company, [out.hire]),
    'none',
    'another type held a bill open',
  );
  assert.equal(
    await state(entity(HIRE), null, [out.hire]),
    'none',
    'a shared record borrowed a booking',
  );
  assert.equal(await now(none), 'none');
  assert.equal(await now(home.hire), 'over');
  assert.equal(await now(...all), 'open');
  const booking = await w.booking(planned);
  await w.press(planned, 'cancel', {
    bookingId: booking.id,
    bookingRevision: booking.revision,
    reason: 'Called off',
  });
  assert.equal(await now(...all), 'open', 'one of three is still out');
  await out.back();
  assert.equal(await now(...all), 'over');
});

test('“Close” against “Generate charges” and “Bill extras”: billed once', async () => {
  const w = await world();
  const outcome = async (run: Promise<unknown>) => {
    try {
      await run;
      return 'done';
    } catch (error) {
      const said: string[] = [];
      for (let one = error; one; one = (one as Error).cause)
        said.push(`${String((one as { code?: string }).code)} ${String(one)}`);
      assert.doesNotMatch(said.join('\n'), /40P01|deadlock/iu);
      return said.join('\n');
    }
  };
  for (const total of [false, true])
    for (let round = 0; round < 6; round += 1) {
      const before = await known(w);
      const { hire, back } = await hired(
        w,
        `Race ${String(total)} ${String(round)}`,
        ['Delivery', '45', 'extra'],
        ...(total ? [['The whole hire', '200', 'agreed_total'] as const] : []),
      );
      await back();
      const reviewed = await w.review(CLOSE, hire);
      assert.ok(reviewed.grant, w.said(reviewed));
      const runs = [
        () => w.confirm(CLOSE, reviewed),
        () => (round % 3 === 2 ? billExtras(w, hire) : w.generate(hire)),
      ];
      if (round % 2) runs.reverse();
      const first = outcome(runs[0]!());
      await new Promise((resolve) => setTimeout(resolve, round * 10));
      const results = await Promise.all([first, outcome(runs[1]!())]);
      const { values } = await w.world.read(HIRE, hire);
      if (JSON.stringify(values).includes(`state.${HIRE}_agreed`))
        await press(w, CLOSE, hire);
      assert.deepEqual(
        (await amounts(w, before)).flat().sort(),
        total ? ['200.00', '45.00'] : ['270.00', '45.00'],
        results.join('\n---\n'),
      );
    }
});
