// postgres-suite: postgres-456 (estimate 41 s)
/**
 * OUTSIDE-1, E (migration `erasing_rules`): the list in which every record stands
 * seven nights before its day, what holds a record, "Do not erase", and the two
 * brakes. Nothing goes: the last test looks at every row before and after. The
 * moment of a night is the test's; all else goes through the product's logins.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';

import { erasingNight } from '../../packages/postgres-provider/src/erasing.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  daysFrom,
  DONE,
  entity,
  erasingShop,
  erasingWorld,
  EXTRA,
  field,
  JOB,
  laterShop,
  MACHINE,
  makeErasingTables,
  OPEN,
  outcomeOf,
  PAPER,
  PHONE,
  PHOTO,
  PLACE,
  RULES,
  STAGE,
  TASK,
  WANTED,
  WHAT,
  WHAT_ELSE,
  type ErasingWorld,
} from '../helpers/erasing-world.js';
import { relation } from '../helpers/role-reads-fixture.js';
import {
  type EphemeralPostgres,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

let database: Promise<EphemeralPostgres>;
let finish: () => void = () => undefined;
let finished: Promise<void> = Promise.resolve();
before(() => {
  database = new Promise((resolve, reject) => {
    finished = withEphemeralPostgres('erasing-nights', async (opened) => {
      const client = await opened.pool.connect();
      try {
        await runMigrations(client, await loadMigrations('db/migrations'));
        await makeErasingTables(client);
      } finally {
        client.release();
      }
      resolve(opened);
      await new Promise<void>((done) => {
        finish = done;
      });
    }).catch(reject);
  });
});
after(async () => {
  finish();
  await finished;
});

const AGO = (days: number) => daysFrom(new Date(), -days);
/** A moment after every yes of the test. */
const soon = () => new Date(Date.now() + 1000);
const nightTest = (name: string, run: (w: ErasingWorld) => Promise<void>) =>
  test(name, async () => {
    const { pool, connection } = await database;
    const w = await erasingWorld(pool, connection);
    try {
      await w.word(true);
      await w.settings('/var/empty/erasing-test');
      await w.goLive();
      await run(w);
    } finally {
      await w.end();
    }
  });
const seen = async (w: ErasingWorld, rule: string, item: string) => {
  const row = await w.row(rule, item);
  return row && [row.nights, row.ready];
};

nightTest(
  'a record stands seven nights on seven days, and would go in the eighth',
  async (w) => {
    const job = await w.doneJob(AGO(100));
    const later = await w.doneJob(daysFrom(new Date(), -25));
    const rule = await w.holds();
    const first = soon();
    const eighth = await w.nights(first, 7);
    assert.deepEqual(await seen(w, rule, job), [7, false]);
    // It comes due in the ordinary way: it stood there before its day.
    assert.deepEqual(await seen(w, rule, later), [7, false]);
    assert.equal(await w.night(eighth), 'ran');
    assert.deepEqual(await seen(w, rule, job), [8, true]);
    assert.deepEqual(await seen(w, rule, later), [8, true]);
  },
);

nightTest('seven runs in one day are one night', async (w) => {
  const job = await w.doneJob(AGO(100));
  const rule = await w.holds();
  const first = new Date(`${soon().toISOString().slice(0, 10)}T23:59:00Z`);
  assert.equal(await w.night(first), 'ran');
  for (let n = 1; n < 8; n += 1)
    assert.equal(
      await w.night(new Date(first.getTime() + n * 1000)),
      'already',
      'a second run of one day',
    );
  assert.deepEqual(await seen(w, rule, job), [1, false]);
});

nightTest(
  'a date set back makes the record due at once, and it stands seven nights',
  async (w) => {
    const job = await w.doneJob(AGO(200), { [WANTED]: '2099-01-01' });
    const rule = await w.holds(RULES.dates);
    let at = await w.nights(soon(), 3);
    assert.equal(await w.row(rule, job), undefined);
    await w.change(JOB, job, { [WANTED]: '2020-01-01' }, at);
    at = await w.nights(at, 1);
    assert.deepEqual(
      await seen(w, rule, job),
      [1, false],
      'set back, it stands its first night',
    );
    at = await w.nights(at, 6);
    assert.deepEqual(await seen(w, rule, job), [7, false]);
    // There and back between two nights: the values are the same, the history is not.
    await w.change(JOB, job, { [WANTED]: '2030-01-01' }, at);
    await w.change(JOB, job, { [WANTED]: '2020-01-01' }, at);
    at = await w.nights(at, 1);
    assert.deepEqual(
      await seen(w, rule, job),
      [1, false],
      'there and back between two nights',
    );
    // A change of something else is no change of what made it due.
    await w.change(JOB, job, { [PHONE]: '555 0199' }, at);
    at = await w.nights(at, 1);
    assert.deepEqual(await seen(w, rule, job), [2, false]);
    // A change the history knows nothing of is not trusted.
    await w.change(JOB, job, { [PHONE]: '555 0142' }, at, { quiet: true });
    await w.nights(at, 1);
    assert.deepEqual(await seen(w, rule, job), [1, false]);
  },
);

nightTest('a stage that is left and reached again begins anew', async (w) => {
  const job = await w.doneJob(AGO(100));
  const rule = await w.holds();
  let at = await w.nights(soon(), 5);
  await w.change(JOB, job, { [STAGE]: OPEN }, at);
  at = await w.nights(at, 1);
  assert.equal(await w.row(rule, job), undefined);
  // Back in it: thirty days from now, so it is not on the list yet.
  await w.change(JOB, job, { [STAGE]: DONE }, at);
  await w.nights(at, 1);
  assert.equal(await w.row(rule, job), undefined);
});

nightTest(
  '“Do not erase” counts at once, and seven days anew after',
  async (w) => {
    const job = await w.doneJob(AGO(100));
    const other = await w.doneJob(AGO(100));
    const rule = await w.holds();
    let at = await w.nights(soon(), 7);
    const { staff } = w;
    assert.equal(await outcomeOf(w.hold(staff, job)), 'erasing.unavailable');
    await w.clerk(staff, false);
    assert.equal(
      await outcomeOf(w.hold(staff, job)),
      'erasing.mayNotHold',
      'without the right to hold',
    );
    assert.equal((await w.listed(staff)).length, 0);
    await w.clerk(staff, true);
    assert.equal(await outcomeOf(w.hold(staff, job, ' ')), 'erasing.sayWhy');
    const hold = await w.hold(staff, job, 'The customer went to court');
    assert.deepEqual((await w.row(rule, job))!.waits, 'Do not erase');
    at = await w.nights(at, 1);
    assert.deepEqual(await seen(w, rule, job), [0, false], 'held in the night');
    assert.deepEqual(await seen(w, rule, other), [8, true]);
    assert.equal(await w.held(staff, job), 'Do not erase');
    const [row] = (await w.listed(staff)).filter(({ item }) => item === job);
    assert.deepEqual(
      [row!.waits, row!.why, row!.hold, row!.outside, row!.may_hold],
      ['Do not erase', 'The customer went to court', hold, false, true],
    );
    assert.equal(await outcomeOf(w.holdOff(staff, hold, '')), 'erasing.sayWhy');
    await w.holdOff(staff, hold);
    await w.nights(at, 1);
    assert.deepEqual(await seen(w, rule, job), [1, false]);
    // Another record of another type, and one of a company they do not see.
    const east = await w.doneJob(AGO(100), {}, w.east);
    assert.equal(await outcomeOf(w.hold(staff, east)), 'erasing.unavailable');
    assert.equal(await w.ofRecord(staff, east), null);
    // A whole type is the owner's.
    assert.equal(await outcomeOf(w.hold(staff, null)), 'erasing.ownerOnly');
    await w.hold(w.ben, null, 'An audit');
    assert.deepEqual((await w.row(rule, other))!.waits, 'Do not erase');
    assert.deepEqual(
      (await w.ofRecord(staff, other))!.holds.map(({ type }) => type),
      [true],
    );
  },
);

nightTest(
  'a hold taken off and put on by nobody else than who may',
  async (w) => {
    const job = await w.doneJob(AGO(100));
    const hold = await w.hold(w.ana, job);
    await w.clerk(w.staff, true, w.east);
    assert.equal(
      await outcomeOf(w.holdOff(w.staff, hold)),
      'erasing.mayNotHold',
    );
    await w.holdOff(w.ben, hold);
    assert.equal(
      await outcomeOf(w.holdOff(w.ben, hold)),
      'erasing.unavailable',
    );
    assert.equal(
      await outcomeOf(
        w.admin.query('DELETE FROM platform.erasing_holds WHERE hold_id=$1', [
          hold,
        ]),
      ),
      'erasing.onlyForward',
    );
  },
);

nightTest(
  'another company’s records are in no list of this rule',
  async (w) => {
    const west = await w.doneJob(AGO(100));
    const east = await w.doneJob(AGO(100), {}, w.east);
    const rule = await w.holds();
    await w.nights(soon(), 1);
    assert.ok(await w.row(rule, west));
    assert.equal(
      await w.row(rule, east),
      undefined,
      'a record of another company in the list',
    );
    // Who may press in the other company sees nothing of this one.
    await w.clerk(w.staff, true, w.east);
    // The right to press in this one, without reading its jobs, tells nothing.
    await w.clerk(w.staff, true, w.west, true);
    assert.deepEqual(await w.listed(w.staff), [], 'told to another company');
    const both = await w.holds(RULES.jobs, [w.west, w.east]);
    await w.nights(daysFrom(soon(), 1), 1);
    assert.deepEqual(
      (await w.listed(w.staff)).map(({ item }) => item),
      [east],
    );
    assert.ok(await w.row(both, west));
  },
);

nightTest(
  'what rests on a record, and what makes it wait, by the lines too',
  async (w) => {
    const plain = await w.doneJob(AGO(100));
    const billed = await w.doneJob(AGO(100));
    const booked = await w.doneJob(AGO(100));
    const asked = await w.doneJob(AGO(100));
    const inside = await w.doneJob(AGO(100));
    const line = await w.make(TASK, { [WHAT]: 'Paint' }, AGO(100), {
      parent: booked,
    });
    await w.engineRow('open_item_issued_numbers', {
      legal_entity_id: w.west,
      record_id: billed,
      number: 'B1',
    });
    await w.engineRow('inventory_movement_facts', { source_line_id: line });
    // An ID inside what a table keeps as a document counts as well.
    await w.engineRow('customer_statement_lines', {
      line: JSON.stringify({ of: { paper: inside } }),
    });
    await w.engineRow('record_move_approvals', {
      record_id: asked,
      status: 'PENDING',
    });
    const rule = await w.holds();
    await w.nights(soon(), 8);
    const all = await Promise.all(
      [plain, billed, booked, inside, asked].map((one) => w.row(rule, one)),
    );
    assert.deepEqual(
      all.map((one) => [one!.waits, one!.rests, one!.nights, one!.ready]),
      [
        [null, null, 8, true],
        // A ticked file of it could still go, so it is not left out.
        [null, 'a bill', 8, true],
        [null, 'a stock movement', 8, true],
        [null, 'a bill', 8, true],
        ['an approval waits', null, 0, false],
      ],
      'what rests on each record',
    );
    // A line of a line leads to the record as well, and to no other one.
    const deeper = await w.make(TASK, { [WHAT]: 'Primer' }, AGO(100), {
      parent: line,
    });
    const link = relation(`${TASK}_parent`);
    const { rows: found } = await w.admin.query<{ member: string }>(
      `SELECT m.member FROM platform.erasing_notes n, LATERAL north_star_internal.erasing_members(n.tenant_id, n.environment_id, $2,
          jsonb_build_object('one', n.stored->$1, 'two', n.stored->$1), $3) m WHERE n.tenant_id = $4 AND m.item = $5 LIMIT 3`,
      [
        entity(TASK),
        JSON.stringify({
          lines: [
            { entityId: 'one', relationId: link, of: entity(JOB) },
            { entityId: 'two', relationId: link, of: 'one' },
          ],
        }),
        [plain, booked],
        w.scope.tenantId,
        booked,
      ],
    );
    assert.deepEqual(
      found.map(({ member }) => member).sort(),
      [booked, line, deeper].sort(),
      'the lines of its lines',
    );
    assert.equal(await w.held(w.ana, plain), null);
    assert.equal(await w.held(w.ana, billed), 'a bill');
    assert.equal(await w.held(w.ana, booked), 'a stock movement');
    // Without a ticked file nothing of a billed record goes at all.
    const words = await w.holds(RULES.dates);
    await w.change(JOB, billed, { [WANTED]: '2020-01-01' }, AGO(1));
    await w.nights(daysFrom(soon(), 8), 8);
    assert.deepEqual((await w.row(words, billed))!.ready, false);
  },
);

nightTest(
  'a billed record: the ticked file is not held, the other one is',
  async (w) => {
    const job = await w.doneJob(AGO(100));
    const paper = await w.file(job, PAPER);
    const photo = await w.file(job, PHOTO);
    const rule = await w.holds();
    assert.deepEqual(
      [await w.held(w.ana, job, paper), await w.held(w.ana, job, photo)],
      [null, null],
    );
    await w.engineRow('open_item_issued_numbers', {
      legal_entity_id: w.west,
      record_id: job,
      number: 'C1',
    });
    assert.equal(await w.held(w.ana, job, paper), null);
    assert.match(
      (await w.held(w.ana, job, photo)) ??
        'the file without a tick is held by nothing',
      /invoice C1/u,
    );
    // A signature, a customer's answer and "Do not erase" hold the ticked one.
    await w.engineRow('contact_decisions', { version_id: paper });
    assert.equal(await w.held(w.ana, job, paper), 'a customer answered on it');
    const second = await w.doneJob(AGO(100));
    const other = await w.file(second, PAPER);
    await w.hold(w.ana, second);
    assert.equal(await w.held(w.ana, second, other), 'Do not erase');
    // A tick in a rule that does not hold is no tick.
    const third = await w.doneJob(AGO(100));
    const last = await w.file(third, PAPER);
    await w.engineRow('ledger_entries', { record_id: third });
    assert.equal(await w.held(w.ana, third, last), null);
    await w.stop(w.ana, rule);
    assert.equal(await w.held(w.ana, third, last), 'a booking in the books');
  },
);

nightTest(
  'the first brake: more than was said at the yes and a fifth, never under 20',
  async (w) => {
    // Nothing was due at the yes, so the limit is 20.
    const rule = await w.holds();
    assert.equal((await w.ruleRow(rule)).at_yes, 0);
    const jobs: string[] = [];
    for (let n = 0; n < 20; n += 1) jobs.push(await w.doneJob(AGO(100)));
    await w.nights(soon(), 8);
    assert.deepEqual(await seen(w, rule, jobs[0]!), [8, true]);
    assert.equal((await w.ruleRow(rule)).state, 'live');
    // One more than twenty in one night: it stops, and none of them would go.
    const again = await w.holds();
    await w.admin.query(
      `UPDATE platform.erasing_rules SET holds_now = holds_now WHERE rule_id=$1`,
      [again],
    );
    assert.equal((await w.ruleRow(again)).at_yes, 20);
    for (let n = 0; n < 5; n += 1) await w.doneJob(AGO(100));
    // 25 are more than 20 and a fifth (24).
    let at = daysFrom(soon(), 8);
    at = await w.nights(at, 7);
    assert.equal((await w.ruleRow(again)).state, 'live');
    assert.equal(await w.night(at), 'ran');
    const row = await w.ruleRow(again);
    assert.deepEqual(
      [row.state, row.stop_reason],
      ['stopped', 'many'],
      'more in one night than the yes said',
    );
    assert.match(row.stop_said!, /^25 records in one night, and 20 were said/u);
    assert.deepEqual(
      (await w.news())!.brakes.map(({ what }) => what),
      ['many'],
    );
    assert.deepEqual((await w.news(w.ben))!.brakes.length, 1);
  },
);

nightTest(
  'the second brake: a clock a year ahead, or one that went back, does nothing',
  async (w) => {
    const job = await w.doneJob(AGO(100));
    const rule = await w.holds();
    assert.equal(await w.night(soon()), 'ran');
    assert.equal(
      await w.night(daysFrom(new Date(), 365)),
      'clock',
      'a clock a year ahead',
    );
    assert.deepEqual(await seen(w, rule, job), [1, false]);
    // Every night waits until an owner looked, also with the right time.
    assert.equal(await w.night(daysFrom(new Date(), 1)), 'waits');
    assert.deepEqual(
      (await w.news())!.brakes.map(({ what }) => what),
      ['clock'],
    );
    assert.equal(await outcomeOf(w.ask(w.staff, 'look')), 'erasing.ownerOnly');
    await w.ask(w.ben, 'look');
    assert.deepEqual((await w.news())!.brakes, []);
    // And the days begin anew.
    assert.equal(await w.night(daysFrom(soon(), 1)), 'ran');
    assert.deepEqual(await seen(w, rule, job), [1, false]);
    assert.equal(await w.night(new Date()), 'already');
    assert.equal(await w.night(daysFrom(new Date(), -3)), 'clock');
  },
);

nightTest('a night more than two days after the last one waits', async (w) => {
  await w.doneJob(AGO(100));
  await w.holds();
  const at = await w.nights(soon(), 2);
  // The last one was yesterday, by this clock.
  assert.equal(await w.night(daysFrom(at, 1.01)), 'clock');
});

nightTest(
  'a table, or a column, that nobody answered for stops the night',
  async (w) => {
    const job = await w.doneJob(AGO(100));
    const rule = await w.holds();
    const at = await w.nights(soon(), 1);
    try {
      await w.admin.query('CREATE TABLE platform.kennel_visits (dog text)');
      assert.equal(await w.night(at), 'unanswered');
      assert.deepEqual(await seen(w, rule, job), [1, false]);
      assert.equal(
        await w.held(w.ana, job),
        'a table nobody has looked at yet',
      );
      assert.equal(
        await outcomeOf(w.prepare().then((id) => w.sign(w.ana, id))),
        'decision target unavailable',
      );
    } finally {
      await w.admin.query('DROP TABLE platform.kennel_visits');
    }
    // The same day, once it is answered.
    assert.equal(await w.night(at), 'ran');
    assert.deepEqual(await seen(w, rule, job), [2, false]);
    // A column of a record type that no design of this company ever named.
    const { rows } = await w.admin.query<{ name: string }>(
      `SELECT relname AS name FROM pg_class WHERE oid = (SELECT format('north_star_module.%I', stored #>> ARRAY[$1,'table'])::regclass
         FROM platform.erasing_notes WHERE (tenant_id, environment_id) = ($2, $3) ORDER BY fence DESC LIMIT 1)`,
      [entity(JOB), w.scope.tenantId, w.scope.environmentId],
    );
    const table = `north_star_module."${rows[0]!.name}"`;
    try {
      await w.admin.query(`ALTER TABLE ${table} ADD COLUMN stray text`);
      // Empty, it holds nothing of this company.
      assert.equal(await w.night(daysFrom(at, 1)), 'ran');
      await w.admin.query(`UPDATE ${table} SET stray='x' WHERE record_id=$1`, [
        job,
      ]);
      assert.equal(
        await w.night(daysFrom(at, 2)),
        'unanswered',
        'a filled column no design ever had',
      );
      assert.match((await w.shownRule())!.lastNight!.said!, /\.stray$/u);
    } finally {
      await w.admin.query(`ALTER TABLE ${table} DROP COLUMN stray`);
    }
  },
);

nightTest(
  'far more than usual is told, to owners and to who may press',
  async (w) => {
    await w.clerk(w.staff, true);
    await w.holds();
    const at = await w.nights(soon(), 1);
    for (let n = 0; n < 21; n += 1) await w.doneJob(AGO(100));
    await w.nights(at, 1);
    // How many counts the records of every company: that is for owners.
    for (const [who, number] of [
      [w.ana, 21],
      [w.ben, 21],
      [w.staff, null],
    ] as const) {
      const [last] = (await w.news(who))!.told;
      assert.deepEqual([last!.what, last!.number], ['many', number]);
    }
    // A brake is the owner's to look at.
    assert.deepEqual((await w.news(w.staff))!.brakes, []);
  },
);

nightTest(
  'the worker’s own login runs the night by the database’s clock, once',
  async (w) => {
    const job = await w.doneJob(AGO(100));
    const rule = await w.holds();
    const went = async () =>
      (await erasingNight(w.workerPool)).find(
        ({ environment }) => environment === w.scope.environmentId,
      )?.went;
    assert.equal(await went(), 'ran');
    assert.equal(await went(), 'already');
    assert.deepEqual(await seen(w, rule, job), [1, false]);
    assert.match(
      await outcomeOf(
        w.workerPool.query(
          'SELECT north_star_internal.erasing_night_at($1,$2,now())',
          [w.scope.tenantId, w.scope.environmentId],
        ),
      ),
      /permission denied/u,
    );
    // It tries the lock and never waits for one.
    const client = await w.admin.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `SELECT pg_advisory_xact_lock(hashtextextended('northstar.erasing:' || $1::uuid || ':' || $2::uuid, 0))`,
        [w.scope.tenantId, w.scope.environmentId],
      );
      assert.equal(await went(), 'busy');
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  },
);

nightTest('nothing at all is erased, also when all is due', async (w) => {
  const job = await w.doneJob(AGO(100));
  await w.make(TASK, { [WHAT]: 'Paint' }, AGO(100), { parent: job });
  await w.file(job, PAPER);
  /** Every row of every table but the rules' own, as one digest each. */
  const state = async () => {
    const { rows } = await w.admin.query<{ at: string }>(
      `SELECT format('%I.%I', n.nspname, c.relname) AS at FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE c.relkind='r' AND n.nspname IN ('platform','north_star_internal','north_star_module') AND c.relname NOT LIKE 'erasing\\_%' ORDER BY 1`,
    );
    const found: Record<string, string> = {};
    for (const { at } of rows)
      found[at] = (
        await w.admin.query<{ d: string }>(
          `SELECT count(*) || ' ' || coalesce(md5(string_agg(md5(x::text), '' ORDER BY md5(x::text))), '') AS d FROM ${at} x`,
        )
      ).rows[0]!.d;
    return found;
  };
  const rule = await w.holds();
  const before = await state();
  await w.nights(soon(), 10);
  assert.deepEqual(await seen(w, rule, job), [10, true]);
  assert.deepEqual(await state(), before);
  assert.equal(randomUUID().length, 36);
});

nightTest(
  'lines made after the yes are asked for what holds a record and what it waits for',
  async (w) => {
    const [plain, billed, hired] = [
      await w.doneJob(AGO(100)),
      await w.doneJob(AGO(100)),
      await w.doneJob(AGO(100)),
    ];
    const rule = await w.holds();
    await w.goLive(laterShop);
    const extra = (parent: string) =>
      w.make(EXTRA, { [WHAT_ELSE]: 'Gutter' }, AGO(1), { parent });
    await w.engineRow('inventory_movement_facts', {
      source_line_id: await extra(billed),
    });
    const owner_key = randomUUID();
    await w.engineRow('booking_owner_cursors', {
      owner_key,
      company_id: w.west,
      record_id: await extra(hired),
    });
    await w.engineRow('booking_commitments', { owner_key, state: 'inUse' });
    const said = async (of: string) =>
      Promise.all(
        [plain, billed, hired].map(async (one) => {
          const row = await w.row(of, one);
          return [row!.waits, row!.rests];
        }),
      );
    const expected = [
      [null, null],
      [null, 'a stock movement'],
      ['a booking or hire runs', null],
    ];
    let at = await w.nights(soon(), 1);
    assert.deepEqual(await said(rule), expected, 'lines made after the yes');
    // What goes stays what was signed; the page and the list say the same.
    assert.deepEqual(
      Object.keys((await w.ruleRow(rule)).holds_now!.parts as object).filter(
        (key) => key.includes(EXTRA),
      ),
      [],
    );
    assert.equal(await w.held(w.ana, billed), 'a stock movement');
    assert.equal(await w.held(w.ana, hired), 'a booking or hire runs');
    // And lines that were signed and left the design since: their rows are there.
    const again = await w.holds();
    await w.goLive(erasingShop);
    at = await w.nights(at, 1);
    assert.deepEqual(await said(again), expected, 'lines that left the design');
    assert.equal(await w.held(w.ana, billed), 'a stock movement');
    assert.ok(at);
  },
);

nightTest(
  'a request for a yes that was taken back holds nothing',
  async (w) => {
    const [asked, back] = [
      await w.doneJob(AGO(100)),
      await w.doneJob(AGO(100)),
    ];
    await w.engineRow('record_move_approvals', {
      record_id: asked,
      status: 'APPROVED',
    });
    await w.engineRow('record_move_approvals', {
      record_id: back,
      status: 'APPROVED',
      withdrawn_at: new Date().toISOString(),
    });
    const rule = await w.holds();
    await w.nights(soon(), 1);
    assert.deepEqual(
      [(await w.row(rule, asked))!.waits, (await w.row(rule, back))!.waits],
      ['an approval waits', null],
      'a request that was taken back',
    );
  },
);

nightTest('a paper that can still be paid online waits', async (w) => {
  const [closed, open] = [await w.doneJob(AGO(100)), await w.doneJob(AGO(100))];
  for (const [record_id, state] of [
    [closed, 'closed'],
    [open, 'waiting'],
  ] as const)
    await w.engineRow('pay_links', {
      company_id: w.west,
      record_id,
      amount: 100,
      state,
      settled_at: state === 'closed' ? new Date().toISOString() : null,
    });
  const rule = await w.holds();
  await w.nights(soon(), 1);
  assert.deepEqual(
    [(await w.row(rule, closed))!.waits, (await w.row(rule, open))!.waits],
    [null, 'a customer’s link is open'],
    'a page on which a customer can pay',
  );
});

nightTest(
  'a record waits while a job over many has not come to it',
  async (w) => {
    const [plain, next, met, over] = [
      await w.doneJob(AGO(100)),
      await w.doneJob(AGO(100)),
      await w.doneJob(AGO(100)),
      await w.doneJob(AGO(100)),
    ];
    const job = async (state: string, record_id: string, stands: string) => {
      const job_id = randomUUID();
      await w.engineRow('bulk_jobs', {
        job_id,
        company_id: w.west,
        description: '{}',
        state,
      });
      await w.engineRow('bulk_job_records', {
        job_id,
        ordinal: 1,
        record_id,
        state: stands,
      });
    };
    await job('paused', next, 'open');
    await job('running', met, 'done');
    await job('stopped', over, 'open');
    const rule = await w.holds();
    await w.nights(soon(), 1);
    const waits = async (one: string) => (await w.row(rule, one))!.waits;
    assert.deepEqual(
      [await waits(plain), await waits(next), await waits(met)],
      [null, 'a task is under way', null],
      'a job that has not come to it',
    );
    assert.equal(await waits(over), null, 'a stopped job comes to nothing');
  },
);

nightTest(
  'a record that the books are booked on, and one that has goods of ours, keep their values',
  async (w) => {
    const [plain, cost, holder] = [
      await w.doneJob(AGO(100)),
      await w.doneJob(AGO(100)),
      await w.doneJob(AGO(100)),
    ];
    const set_id = randomUUID();
    await w.engineRow('ledger_dimension_sets', {
      company_id: w.west,
      set_id,
      members: JSON.stringify([
        { dimensionId: 'costObject', entityId: entity(JOB), recordId: cost },
      ]),
    });
    await w.engineRow('ledger_lines', {
      company_id: w.west,
      dimension_set_id: set_id,
    });
    await w.engineRow('custody_positions', {
      legal_entity_id: w.west,
      holder_id: holder,
    });
    const rule = await w.holds();
    await w.nights(soon(), 1);
    const rests = async (one: string) => (await w.row(rule, one))!.rests;
    assert.deepEqual(
      [await rests(plain), await rests(cost), await rests(holder)],
      [null, 'a booking in the books', 'a stock movement'],
      'a record in a posted line of the books',
    );
    assert.equal(await w.held(w.ana, cost), 'a booking in the books');
  },
);

nightTest(
  'who may press is told of the rules of the types and companies they read, and of no other',
  async (w) => {
    // West alone, and jobs alone.
    await w.clerk(w.staff, true);
    await w.holds(RULES.machines, [w.west]);
    await w.holds(RULES.jobs, [w.east]);
    const told = async () =>
      (await w.news(w.staff))!.told.map(({ what, type, number }) => [
        what,
        type,
        number,
      ]);
    assert.deepEqual(await told(), [], 'a rule they may not know of');
    assert.equal((await w.news(w.ana))!.told.length, 4);
    await w.doneJob(AGO(100), {}, w.east);
    await w.holds(RULES.jobs, [w.west, w.east]);
    assert.deepEqual(await told(), [
      ['live', 'Jobs', null],
      ['confirm', 'Jobs', null],
    ]);
    assert.equal((await w.news(w.ana))!.told[0]!.number, 1);
    // The name of a place in the database is for owners.
    try {
      await w.admin.query('CREATE TABLE platform.kennel_visits (dog text)');
      assert.equal(await w.night(soon()), 'unanswered');
      const [clerk, owner] = [await w.news(w.staff), await w.news(w.ana)];
      assert.deepEqual(
        [clerk!.told[0]!.what, clerk!.told[0]!.said],
        ['unanswered', null],
      );
      assert.match(owner!.told[0]!.said!, /kennel_visits/u);
    } finally {
      await w.admin.query('DROP TABLE platform.kennel_visits');
    }
  },
);

nightTest(
  'of a record all companies share, each reads the reason of a company of theirs alone',
  async (w) => {
    const name = field(`${PLACE}_name`);
    const place = (called: string) =>
      w.make(PLACE, { [name]: called }, AGO(100));
    const [barn, shed, mill] = [
      await place('Barn'),
      await place('Shed'),
      await place('Mill'),
    ];
    await w.clerk(w.staff, true, w.west, false, [PLACE]);
    const hire = async (company: string, record: string) => {
      const [owner_key, resource_key] = [randomUUID(), randomUUID()];
      await w.engineRow('booking_owner_cursors', {
        owner_key,
        company_id: company,
      });
      await w.engineRow('booking_resources', {
        resource_key,
        record_id: record,
        company_id: null,
      });
      await w.engineRow('booking_commitments', {
        owner_key,
        resource_key,
        state: 'inUse',
      });
    };
    const bill = (company: string, record: string, number: string) =>
      w.engineRow('open_item_issued_numbers', {
        legal_entity_id: company,
        record_id: record,
        number,
      });
    await hire(w.east, barn);
    await bill(w.east, barn, 'E1');
    await hire(w.west, shed);
    await bill(w.west, shed, 'W1');
    await w.engineRow('record_move_approvals', {
      record_id: shed,
      legal_entity_id: w.east,
      status: 'PENDING',
    });
    await w.holds(RULES.places, []);
    await w.nights(soon(), 1);
    const read = async (who: typeof w.staff) => {
      const rows = await w.listed(who);
      return [barn, shed, mill].map((id) => {
        const row = rows.find(({ item }) => item === id)!;
        return [row.waits, row.rests];
      });
    };
    assert.deepEqual(
      await read(w.staff),
      [
        ['held by another company', 'held by another company'],
        // Of theirs they read their own reason, whatever waits in the other one.
        ['a booking or hire runs', 'a bill'],
        [null, null],
      ],
      'what is so in another company',
    );
    assert.deepEqual(await read(w.ana), [
      ['a booking or hire runs', 'a bill'],
      ['a booking or hire runs', 'a bill'],
      [null, null],
    ]);
    const held = (who: typeof w.staff, one: string) =>
      w.held(who, one, null, PLACE);
    assert.equal(await held(w.staff, barn), 'held by another company');
    assert.equal(await held(w.staff, shed), 'a booking or hire runs');
    assert.equal(await held(w.ana, barn), 'a booking or hire runs');
    // Pressed by an owner over all companies: whose it is, everybody may read.
    await w.hold(w.ana, mill, 'A quarrel', PLACE);
    assert.equal(await held(w.staff, mill), 'Do not erase');
  },
);

nightTest(
  'a line is held by its record, and every record of the list can be reached',
  async (w) => {
    const jobs: string[] = [];
    for (let n = 0; n < 5; n += 1) jobs.push(await w.doneJob(AGO(100 - n)));
    const line = await w.make(TASK, { [WHAT]: 'Paint' }, AGO(100), {
      parent: jobs[0]!,
    });
    for (const one of [line, null])
      assert.equal(
        await outcomeOf(w.hold(w.ana, one, 'A quarrel', TASK)),
        'erasing.holdTheRecord',
        'a hold on a line',
      );
    const shown = await w.ofRecord(w.ana, line, TASK);
    assert.deepEqual([shown!.line, shown!.mayHold], [true, false]);
    await w.holds();
    await w.make(MACHINE, { [field(`${MACHINE}_name`)]: 'Digger' }, AGO(100));
    await w.holds(RULES.machines);
    await w.nights(soon(), 1);
    const found: string[] = [];
    for (let skip = 0; ; skip += 2) {
      const rows = await w.listed(w.ana, null, {
        skip,
        most: 2,
        rule: RULES.jobs,
      });
      if (rows.length === 0) break;
      assert.ok(rows.length <= 2);
      found.push(...rows.map(({ item }) => item));
    }
    assert.deepEqual(found, jobs);
    assert.equal((await w.listed(w.ana)).length, 6);
  },
);

nightTest(
  'why it was pressed is told to who may press; a file is asked with its own record',
  async (w) => {
    const [job, other] = [await w.doneJob(AGO(100)), await w.doneJob(AGO(100))];
    const paper = await w.file(job, PAPER);
    await w.hold(w.ana, job, 'The customer went to court');
    await w.clerk(w.staff, false);
    const reasons = async () =>
      (await w.ofRecord(w.staff, job))!.holds.map(({ reason, by, hold }) => [
        reason,
        by,
        hold,
      ]);
    assert.deepEqual(await reasons(), [
      ['“Do not erase” was pressed', undefined, undefined],
    ]);
    assert.equal(
      await outcomeOf(w.held(w.ana, other, paper)),
      'erasing.unavailable',
    );
    assert.equal(await w.held(w.ana, job, paper), 'Do not erase');
    // A hold on the whole type is no button for who is no owner.
    await w.holds();
    await w.nights(soon(), 1);
    await w.clerk(w.staff, true);
    assert.equal((await reasons())[0]![0], 'The customer went to court');
    await w.hold(w.ana, null, 'An audit');
    const row = (await w.listed(w.staff)).find(({ item }) => item === other)!;
    assert.deepEqual(
      [row.waits, row.why, row.hold],
      ['Do not erase', 'An audit', null],
    );
    await w.word(false);
    assert.equal(await outcomeOf(w.held(w.ana, job)), 'erasing.notOpenedHere');
  },
);
