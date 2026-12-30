// postgres-suite: postgres-787 (estimate 90 s)
/**
 * OUTSIDE-1, the customer with pictures and lines (migration
 * `outside_customer`): one view that shows a customer everything at once, the
 * pictures of their own records, and which of them get a small copy. On the
 * customers' and the worker's own logins, with a made-up shop.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import test, { after, before } from 'node:test';

import pg from 'pg';

import { TOTAL_COUNTS_ALL } from '../../packages/canonical-model/src/outside-view.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  ASKED,
  FOR,
  HOUSE,
  JOB,
  JOBS,
  KEEPER,
  MACHINE,
  NAME,
  NONE,
  OPEN,
  OWNER,
  PLACE,
  PLACE_NAME,
  RATE,
  STAGE,
  TASK,
  USED,
  WHERE,
  WITH,
  words,
} from '../helpers/outside-customer-world.js';
import { outcomeOf, type Json } from '../helpers/outside-door-world.js';
import type { OneRecord } from '../helpers/outside-lines-world.js';
import { fields, photo } from '../helpers/made-pictures.js';
import {
  type EphemeralPostgres,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  HOURS_BILLED,
  JOB_AT,
  MACHINE_AT,
  MACHINE_PICTURES,
  makeWholeTables,
  OF_MACHINE,
  RESULT,
  WHOLE,
  wholeColumn,
  wholeDesign,
  wholeTable,
  wholeWorld,
  type WholeWorld,
} from '../helpers/outside-whole-world.js';

let database: Promise<EphemeralPostgres>;
let finish: () => void = () => undefined;
let finished: Promise<void> = Promise.resolve();
before(() => {
  database = new Promise((resolve, reject) => {
    finished = withEphemeralPostgres('outside-whole', async (opened) => {
      const client = await opened.pool.connect();
      try {
        const all = await loadMigrations('db/migrations');
        const at = all.findIndex(({ name }) =>
          name.endsWith('_outside_visitor.sql'),
        );
        await runMigrations(client, all.slice(0, at));
        await makeWholeTables(client);
        await runMigrations(client, all);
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
const wholeTest = (name: string, run: (w: WholeWorld) => Promise<void>) =>
  test(name, async () => {
    const { pool, connection } = await database;
    const w = await wholeWorld(pool, connection);
    try {
      await run(w);
    } finally {
      // What stays open would be made again for every test that follows.
      for (const who of [w.ana, w.ben])
        for (const company of [w.west, w.east])
          await w.close(who, company, 'customer').catch(() => undefined);
      await w.end();
    }
  });

const dots = (red: number) =>
  photo(80, 60, {
    points: fields(80, 60, [
      [red, 0, 0],
      [0, 200, 0],
      [0, 0, 200],
      [90, 90, 90],
    ]),
  });
const link = (local: string, id: string, to: string | null) =>
  `"${wholeColumn(local, id)}"=${to ? `'${to}'` : 'NULL'}`;
const MARKS = [{ field: RESULT.name, label: 'Result' }];
interface Whole extends OneRecord {
  readonly pictures?: readonly unknown[];
}
const seenBy = async (
  w: WholeWorld,
  door: string,
  session: Buffer,
  id: string,
) => (await w.theirOne(door, session, id, WHOLE)) as Whole | null;
/** The records of which a copy, or why there is none, is kept. */
const copied = async (w: WholeWorld) =>
  (await w.kept()).map(({ record }) => record).sort();
const ended = (w: WholeWorld, access: string) =>
  w.admin.query(
    "UPDATE platform.outside_accesses SET ended_at=now(), end_reason='staff', ended_by=$2 WHERE access_id=$1",
    [access, w.ana.principalId],
  );

wholeTest(
  'one view gives a customer everything at once, and an owner reads all of it',
  async (w) => {
    const { terms } = await w.desk.review(
      w.ana,
      w.west,
      await w.prepare(w.ana, w.west, 'customer'),
    );
    const [said] = (terms as { targets: Record<string, string>[] }).targets;
    const theirs =
      'Of a linked record that names a customer, or is one, these fields go only to that same customer; one of a kind that names no customer goes along as it is. Else it reads “not available”';
    assert.equal(
      said!.records,
      '“All of yours” shows of Jobs, to whom the link Households names, in the stages Done: Site, Hours billed, Name, Result (the picture, as a small copy without place and device), ' +
        'from the linked record: Household · Name, Machine · Stands at, Machine · Name, ' +
        'and the lines of each record, “Tasks”, with Rate, What, from the linked record: Place · Name, Used machine · Name. ' +
        'Each customer sees only the records whose link “Households” names them, with their lines. ' +
        'A line that names another customer is left out, and the customer reads that there are more lines. ' +
        `${TOTAL_COUNTS_ALL} ${theirs}. ` +
        '“Site” is an address. The customer can read it. ' +
        '“Machine · Stands at” is an address. The customer can read it; ' +
        '“Pictures of your machines” shows of Machines, to whom the link Households names: Name, Site picture (the picture, as a small copy without place and device). ' +
        'Each customer sees only the records whose link “Households” names them. ' +
        'A linked record is shown there also when it is not on the site itself',
    );
    assert.match(
      said!.whatTheYesDoesNotCover!,
      /which picture stands on a record/u,
    );
    const door = await w.openFor();
    const [a, b] = [await w.house('Family A'), await w.house('Family B')];
    const [ann, bob] = [await w.person(a), await w.person(b)];
    const machine = await w.machine('Digger', {
      [OWNER]: a,
      [MACHINE_AT]: 'Yard 3, Northtown',
    });
    const other = await w.machine('Of B', { [OWNER]: b, [KEEPER]: a });
    const yard = await w.add(PLACE, { [PLACE_NAME]: 'Yard' });
    const id = await w.job(a, 'Fence', {
      [JOB_AT]: '1 Test Street, Northtown',
      [HOURS_BILLED]: '7.5',
      [WITH]: machine,
    });
    await w.task(id, 'Dig', {
      [RATE]: '45.5',
      [USED]: machine,
      [WHERE]: yard,
      [ASKED]: a,
    });
    await w.task(id, 'For the other', { [ASKED]: b });
    await w.task(id, 'Posts', { [USED]: other });
    await w.put('job', id, dots(1));
    await w.make();
    assert.deepEqual(
      (await w.shown(w.ana, w.west, 'customer'))!.door!.leftOut,
      [],
    );
    const own = [
      { kind: 'text', label: 'Name', value: 'Fence' },
      { kind: 'text', label: 'Site', value: '1 Test Street, Northtown' },
      { kind: 'exactDecimal', label: 'Hours billed', value: '7.50' },
      { kind: 'text', label: 'Household · Name', value: 'Family A' },
      { kind: 'text', label: 'Machine · Name', value: 'Digger' },
      {
        kind: 'text',
        label: 'Machine · Stands at',
        value: 'Yard 3, Northtown',
      },
    ];
    const seen = await seenBy(w, door, ann.session, id);
    assert.deepEqual(seen, {
      id,
      fields: own,
      pictures: MARKS,
      lines: {
        label: 'Tasks',
        // One names another customer.
        more: true,
        lines: [
          {
            fields: [
              { kind: 'text', label: 'What', value: 'Dig' },
              { kind: 'exactDecimal', label: 'Rate', value: '45.50' },
              { kind: 'text', label: 'Used machine · Name', value: 'Digger' },
              { kind: 'text', label: 'Place · Name', value: 'Yard' },
            ],
          },
          {
            fields: [
              { kind: 'text', label: 'What', value: 'Posts' },
              { kind: 'exactDecimal', label: 'Rate', value: null },
              { label: 'Used machine · Name', notAvailable: true },
              { label: 'Place · Name', notAvailable: true },
            ],
          },
        ],
      },
    });
    for (const one of [a, b, machine, other, yard])
      assert.ok(!JSON.stringify(seen).includes(one));
    assert.deepEqual(await w.theirs(door, ann.session, WHOLE), {
      more: false,
      records: [{ id, fields: own, pictures: MARKS }],
    });
    assert.ok(await w.theirPicture(door, ann.session, id));
    assert.deepEqual(await w.theirs(door, bob.session, WHOLE), {
      more: false,
      records: [],
    });
    assert.equal(await seenBy(w, door, bob.session, id), null);
    assert.equal(await w.theirPicture(door, bob.session, id), null);
  },
);

wholeTest(
  'a customer gets the pictures of their own records, and for whatever else the same: nothing',
  async (w) => {
    const door = await w.openFor();
    const [a, b] = [await w.house('Family A'), await w.house('Family B')];
    const [ann, bob] = [await w.person(a), await w.person(b)];
    const inEast = await w.person(a, { company: w.east });
    const [hers, his, nobodys, notYet, archived] = [
      await w.job(a),
      await w.job(b),
      await w.job(null),
      await w.job(a, 'Later', { [STAGE]: OPEN }),
      await w.job(a),
    ];
    const elsewhere = await w.job(a, 'East', {}, { company: w.east });
    const [ofB, ofNobody] = [
      await w.machine('Of B', { [OWNER]: b, [KEEPER]: a }),
      await w.machine('Of nobody', { [KEEPER]: a }),
    ];
    await w.set(JOB, hers, link(JOB, WITH, ofB));
    const line = await w.task(hers, 'Dig', { [USED]: ofB });
    let red = 0;
    for (const id of [hers, his, nobodys, notYet, archived])
      await w.put('job', id, dots((red += 20)));
    await w.put('job', elsewhere, dots(200), { scope: w.east });
    for (const id of [ofB, ofNobody]) await w.put('machine', id, dots(210));
    await w.make();
    await w.set(JOB, archived, 'archived_at=now()');
    // Also if a copy were there that nobody should have made.
    await w.admin.query(
      `INSERT INTO platform.outside_pictures (tenant_id, environment_id, company_id, record_id, field_id, original, copy)
       SELECT v.tenant_id, v.environment_id, $1, v.record_id, v.field_id, v.digest, (SELECT copy FROM platform.outside_pictures WHERE record_id = $2)
         FROM platform.document_versions v WHERE v.record_id = ANY($3) ON CONFLICT DO NOTHING`,
      [w.west, hers, [nobodys, notYet, archived, elsewhere, ofB, ofNobody]],
    );
    const copy = await w.theirPicture(door, ann.session, hers);
    assert.ok(copy);
    assert.ok(await w.theirPicture(door, bob.session, his));
    const forAll = await w.open(w.ben);
    const [mark, ofMachine] = [RESULT.name, OF_MACHINE.name];
    for (const [what, ...[at, key, id, view, wanted]] of [
      ['another customer’s record', door, ann.session, his, WHOLE, mark],
      ['their own, asked by another', door, bob.session, hers, WHOLE, mark],
      ['a record that names nobody', door, ann.session, nobodys, WHOLE, mark],
      ['one that is not shown yet', door, ann.session, notYet, WHOLE, mark],
      ['an archived one', door, ann.session, archived, WHOLE, mark],
      ['one of another company', door, ann.session, elsewhere, WHOLE, mark],
      ['a linked record', door, ann.session, ofB, WHOLE, ofMachine],
      [
        'a linked record, by its field here',
        door,
        ann.session,
        ofB,
        WHOLE,
        mark,
      ],
      [
        'by the view of its type',
        door,
        ann.session,
        ofB,
        MACHINE_PICTURES,
        ofMachine,
      ],
      [
        'one that names nobody there',
        door,
        ann.session,
        ofNobody,
        MACHINE_PICTURES,
        ofMachine,
      ],
      ['a line', door, ann.session, line, WHOLE, mark],
      ['a view of it without a picture', door, ann.session, hers, JOBS, mark],
      ['the field of another type', door, ann.session, hers, WHOLE, ofMachine],
      ['the ID of the field', door, ann.session, hers, WHOLE, RESULT.fieldId],
      ['no field', door, ann.session, hers, WHOLE, null],
      ['no view', door, ann.session, hers, null, mark],
      ['no record', door, ann.session, null, WHOLE, mark],
      ['a guessed record', door, ann.session, randomUUID(), WHOLE, mark],
      ['no door', null, ann.session, hers, WHOLE, mark],
      ['the door for everyone', forAll, ann.session, hers, WHOLE, mark],
      ['no session', door, null, hers, WHOLE, mark],
      ['a guessed session', door, randomBytes(32), hers, WHOLE, mark],
      ['a session in another company', door, inEast.session, hers, WHOLE, mark],
    ] as const)
      assert.equal(await w.theirPicture(at, key, id, view, wanted), null, what);
    // Of the machine of B its owner sees the picture, by the view of machines.
    assert.ok(
      await w.theirPicture(door, bob.session, ofB, MACHINE_PICTURES, ofMachine),
    );
    // A visitor gets none by the customers' door, and may not ask as one.
    assert.equal(await w.small(door, hers, WHOLE, mark), null);
    assert.match(
      await outcomeOf(
        w.theirPicture(door, ann.session, hers, WHOLE, mark, w.visitor),
      ),
      /permission denied/u,
    );
    // It writes nothing, and is refused where it would not see an end.
    const client = await w.customer.connect();
    try {
      await client.query('BEGIN READ ONLY');
      assert.deepEqual(
        await w.theirPicture(door, ann.session, hers, WHOLE, mark, client),
        copy,
      );
      await client.query('ROLLBACK');
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
      assert.equal(
        await outcomeOf(
          w.theirPicture(door, ann.session, hers, WHOLE, mark, client),
        ),
        'outside.requiresReadCommitted',
      );
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  },
);

wholeTest(
  'only the records of a customer for whom somebody is let in here get a copy, and it goes when nobody is any more',
  async (w) => {
    const [a, b, c] = [
      await w.house('Family A'),
      await w.house('Family B'),
      await w.house('Family C'),
    ];
    const jobs = [
      await w.job(a),
      await w.job(b),
      await w.job(c),
      await w.job(null),
    ];
    const [hers, his, inEast, nobodys] = jobs as [
      string,
      string,
      string,
      string,
    ];
    const machine = await w.machine('Digger', { [OWNER]: a });
    const kept = await w.machine('Mower', { [KEEPER]: a });
    for (const [n, id] of jobs.entries()) await w.put('job', id, dots(n * 30));
    for (const [n, id] of [machine, kept].entries())
      await w.put('machine', id, dots(150 + n * 30));
    let ann = await w.person(a);
    const cid = await w.person(c, { company: w.east });
    // For an hour after it was written down an owner sees the copies already.
    await w.prepare(w.ana, w.west, 'customer');
    await w.make();
    const inWest = 'a copy of a record nobody is let in for';
    assert.deepEqual(await copied(w), [hers, machine].sort(), inWest);
    const door = await w.openFor();
    await w.make();
    assert.deepEqual(await copied(w), [hers, machine].sort());
    /** What the worker is handed: the originals of the pictures without one. */
    const handed = async (fieldId: string) =>
      (
        await w.cleaner.query<{ record: string | null }>(
          'SELECT record FROM platform.outside_picture_due($1,$2,NULL)',
          [door, fieldId],
        )
      ).rows.flatMap(({ record }) => record ?? []);
    await w.admin.query('DELETE FROM platform.outside_pictures');
    assert.deepEqual(await handed(RESULT.fieldId), [hers]);
    assert.deepEqual(await handed(OF_MACHINE.fieldId), [machine]);
    // Nor does it keep one that is handed back of anybody else's.
    const keep = async (record: string) =>
      (
        await w.cleaner.query<{ kept: boolean }>(
          `SELECT platform.outside_picture_keep($1,$2,$3,$4,NULL,'kind') AS kept`,
          [
            door,
            record,
            RESULT.fieldId,
            await w.one<string>(
              '(SELECT digest FROM platform.document_versions WHERE record_id=$1)',
              record,
            ),
          ],
        )
      ).rows[0]!.kept;
    for (const id of [his, inEast, nobodys])
      assert.equal(await keep(id), false);
    await w.make();
    assert.ok(await w.theirPicture(door, ann.session, hers));
    assert.equal(cid.company, w.east);
    // Somebody is let in for B: theirs is made now.
    const bob = await w.person(b);
    assert.equal(await w.theirPicture(door, bob.session, his), null);
    await w.make();
    assert.ok(await w.theirPicture(door, bob.session, his));
    // Nobody is there for A any more: none at once, and the copies go. For who
    // is let in anew they are made again.
    await ended(w, ann.access);
    assert.equal(await w.theirPicture(door, ann.session, hers), null);
    await w.make();
    assert.deepEqual(
      await copied(w),
      [his],
      'a copy stays when nobody is left',
    );
    ann = await w.again(a, ann);
    await w.make();
    assert.ok(await w.theirPicture(door, ann.session, hers));
    // An access ends by itself with the customer.
    await w.written(HOUSE, b, 'archived_at=now()');
    await w.make();
    assert.deepEqual(await copied(w), [hers, machine].sort());
    // An access of another restore number is none.
    await w.admin.query(
      'UPDATE platform.contact_realms SET restore_generation=gen_random_uuid() WHERE (tenant_id,environment_id)=($1,$2)',
      [w.scope.tenantId, w.scope.environmentId],
    );
    assert.deepEqual(
      await w.one(
        '(SELECT north_star_internal.outside_customers_in(d,$2) FROM platform.outside_doors d WHERE d.door_id=$1)',
        door,
        wholeTable(HOUSE).entityId,
      ),
      [],
      'an access of another restore number counts',
    );
  },
);

wholeTest(
  'whatever place is handed in, the clean-up login reads no original of a customer nobody let in',
  async (w) => {
    const [a, b] = [await w.house('Family A'), await w.house('Family B')];
    await w.person(a);
    await w.person(b, { company: w.east });
    const [hers, his, nobodys] = [
      await w.job(a),
      await w.job(b),
      await w.job(null),
    ];
    const machines = [
      await w.machine('Of A', { [OWNER]: a }),
      await w.machine('Of B', { [OWNER]: b }),
      await w.machine('Kept by A', { [OWNER]: b, [KEEPER]: a }),
    ];
    const inEast = await w.job(a, 'East', {}, { company: w.east });
    for (const [n, id] of [hers, his, nobodys].entries())
      await w.put('job', id, dots(n * 30));
    for (const [n, id] of machines.entries())
      await w.put('machine', id, dots(100 + n * 30));
    await w.put('job', inEast, dots(220), { scope: w.east });
    const doors = [
      await w.openFor(),
      await w.openFor(w.ben, w.east),
      randomUUID(),
      null,
    ];
    const all = [hers, his, nobodys, inEast, ...machines];
    const { rows: digests } = await w.admin.query<{ digest: string }>(
      'SELECT DISTINCT digest FROM platform.document_versions WHERE record_id=ANY($1)',
      [all],
    );
    const least = '00000000-0000-0000-0000-000000000000';
    const [given, kept] = [new Set<string>(), new Set<string>()];
    for (const door of doors)
      for (const field of [
        RESULT.fieldId,
        OF_MACHINE.fieldId,
        JOB_AT,
        'none',
        null,
      ]) {
        for (const after of [null, least, ...all]) {
          const { rows } = await w.cleaner.query<{
            record: string | null;
            failed: string | null;
          }>(
            'SELECT record, failed FROM platform.outside_picture_due($1,$2,$3)',
            [door, field, after],
          );
          for (const { record, failed } of rows) {
            assert.equal(failed, null);
            if (record) given.add(record);
          }
        }
        for (const record of all)
          for (const { digest } of digests) {
            const { rows } = await w.cleaner.query<{ kept: boolean }>(
              "SELECT platform.outside_picture_keep($1,$2,$3,$4,NULL,'kind') AS kept",
              [door, record, field, digest],
            );
            if (rows[0]!.kept) kept.add(record);
          }
        await w.admin.query('DELETE FROM platform.outside_pictures');
      }
    // A is let in at the one company, and B at the other, which has none of B.
    const theirs = [hers, machines[0]!].sort();
    assert.deepEqual([...given].sort(), theirs, 'an original nobody may see');
    assert.deepEqual([...kept].sort(), theirs, 'a copy nobody may see');
  },
);

wholeTest(
  'a record that goes to another customer, a file that is taken off and two in one field give none at once',
  async (w) => {
    const door = await w.openFor();
    const [a, b] = [await w.house('Family A'), await w.house('Family B')];
    const [ann, bob] = [await w.person(a), await w.person(b)];
    const id = await w.job(a);
    const first = await w.put('job', id, dots(10));
    await w.make();
    const [by, to] = [
      () => w.theirPicture(door, ann.session, id),
      () => w.theirPicture(door, bob.session, id),
    ];
    const old = await by();
    assert.ok(old);
    await w.set(JOB, id, link(JOB, FOR, b));
    assert.equal(await by(), null);
    // It is the same picture of the same record, so there is a copy already.
    assert.deepEqual(await to(), old);
    await w.set(JOB, id, link(JOB, FOR, null));
    assert.deepEqual([await by(), await to()], [null, null]);
    await w.set(JOB, id, link(JOB, FOR, a));
    const second = await w.put('job', id, dots(200));
    assert.equal(await by(), null, 'nobody has said which of two is meant');
    const seen = async () => (await seenBy(w, door, ann.session, id))!.pictures;
    assert.deepEqual(await seen(), []);
    await w.takeOff(first);
    assert.equal(await by(), null, 'the old one still goes out');
    await w.make();
    const now = await by();
    assert.ok(now);
    assert.notDeepEqual(now, old);
    assert.deepEqual(await seen(), MARKS);
    await w.takeOff(second);
    assert.equal(await by(), null);
    assert.deepEqual(await seen(), []);
    await w.make();
    assert.deepEqual(await copied(w), []);
  },
);

/** Runs `meanwhile` while a customer's question stands before the copies. */
async function whileAsking(
  w: WholeWorld,
  ask: (on: pg.PoolClient) => Promise<Buffer | null>,
  meanwhile: () => Promise<unknown>,
) {
  const client = await w.customer.connect();
  const holding = await w.admin.connect();
  try {
    await client.query("SET lock_timeout='20s'; SET statement_timeout='20s'");
    await holding.query('BEGIN');
    await holding.query(
      'LOCK TABLE platform.outside_pictures IN ACCESS EXCLUSIVE MODE',
    );
    const asking = ask(client);
    for (let tries = 0; ; tries += 1) {
      const { rowCount } = await w.admin.query(
        "SELECT FROM pg_stat_activity WHERE wait_event_type='Lock' AND usename='north_star_customer'",
      );
      if (rowCount) break;
      assert.ok(tries < 100, 'the question never came to the copies');
      await pause(20);
    }
    await meanwhile();
    await holding.query('COMMIT');
    return await asking;
  } finally {
    await holding.query('ROLLBACK');
    holding.release();
    client.release(true);
  }
}

wholeTest(
  'what ends or moves while a customer looks at a picture gives none',
  async (w) => {
    let door = await w.openFor();
    const [a, b] = [await w.house('Family A'), await w.house('Family B')];
    const id = await w.job(a);
    await w.put('job', id, dots(10));
    let ann = await w.person(a);
    await w.make();
    const asked = (meanwhile: () => Promise<unknown>) =>
      whileAsking(
        w,
        (on) => w.theirPicture(door, ann.session, id, WHOLE, RESULT.name, on),
        meanwhile,
      );
    // The same wait, and nothing happens.
    assert.ok(await asked(async () => undefined));
    for (const [what, meanwhile] of [
      [
        'the session',
        () => w.one('platform.customer_session_end($1)', ann.session),
      ],
      ['the access', () => ended(w, ann.access)],
      ['the record', () => w.set(JOB, id, link(JOB, FOR, b))],
      ['the name on the record', () => w.set(JOB, id, link(JOB, FOR, null))],
      ['the door', () => w.close(w.ana, w.west, 'customer')],
    ] as const) {
      assert.equal(await asked(meanwhile), null, what);
      await w.set(JOB, id, link(JOB, FOR, a));
      const session = await w.begin(ann.credential);
      ann = session ? { ...ann, session } : await w.again(a, ann);
      door = await w.openFor();
      assert.ok(await asked(async () => undefined), `after ${what}`);
    }
  },
);

/** The conditions of a function that says which records a view shows. */
const conditionOf = (source: string) => {
  const from = source.indexOf('  found_rows := ');
  assert.ok(from > 0);
  return source.slice(from, source.indexOf(' END;\n', from));
};
wholeTest(
  'the worker finds the records of a view by the condition of the reader',
  async (w) => {
    const { rows } = await w.admin.query<{ name: string; source: string }>(
      "SELECT proname AS name, prosrc AS source FROM pg_proc WHERE proname IN ('outside_read','outside_which') ORDER BY 1",
    );
    assert.deepEqual(
      rows.map(({ name }) => name),
      ['outside_read', 'outside_which'],
    );
    const [read, which] = rows.map(({ source }) => source) as [string, string];
    // One difference: the worker asks for several customers at once. Whoever
    // changes one of them changes the other.
    const several = "format(' AND r.%I = ANY($7)', place #>> '{customer,by}')";
    assert.ok(which.includes(several));
    assert.equal(
      conditionOf(which).replace(several, several.replace('ANY($7)', '$7')),
      conditionOf(read),
      'the worker and the reader ask different conditions',
    );
    const guard = (source: string) =>
      source.slice(
        source.indexOf('  IF t IS NULL'),
        source.indexOf(' THEN RETURN'),
      );
    assert.equal(guard(which), guard(read));
    // And they answer the same, for every way to say which records are shown.
    const [a, b] = [await w.house('Family A'), await w.house('Family B')];
    const yes = `"${wholeColumn(MACHINE, 'northstar.app:field.custom_machines_show_on_the_site')}"`;
    const ids: Record<string, string> = {};
    for (const [name, owner, sql, where] of [
      ['of A', a, 'revision=2', undefined],
      ['of A with a yes', a, `${yes}=true`, undefined],
      ['of A, archived', a, `archived_at=now(), ${yes}=true`, undefined],
      ['of A in another company', a, `${yes}=true`, { company: w.east }],
      ['of B with a yes', b, `${yes}=true`, undefined],
      ['of nobody', null, `${yes}=true`, undefined],
    ] as const) {
      ids[name] = await w.machine(name, { [OWNER]: owner }, where);
      await w.set(MACHINE, ids[name], sql);
    }
    const all = Object.values(ids);
    const place = {
      table: wholeTable(MACHINE).physicalTableName,
      id: 'record_id',
      archived: 'archived_at',
      company: 'legal_entity_id',
      only: null,
      state: null,
      stages: [],
      fields: [],
    };
    const only = yes.slice(1, -1);
    const customer = { by: wholeColumn(MACHINE, OWNER) };
    const state = wholeColumn(MACHINE, NAME);
    const { tenantId, environmentId } = w.scope;
    for (const [what, of, whose, found] of [
      ['a yes', { ...place, only }, null, 3],
      ['a stage', { ...place, state, stages: ['of A', 'of nobody'] }, null, 2],
      ['a customer', { ...place, customer }, a, 2],
      ['a customer and a yes', { ...place, only, customer }, a, 1],
      [
        'a customer and a stage',
        { ...place, state, stages: ['of A'], customer },
        a,
        1,
      ],
      ['no company', { ...place, company: null, customer }, a, 3],
      ['nothing', place, null, 0],
      ['a customer nobody named', { ...place, customer }, null, 0],
      ['a customer that is not asked for', { ...place, only }, a, 0],
    ] as const) {
      const { rows: answer } = await w.admin.query<{
        read: { records: { id: string }[] } | null;
        which: string[];
      }>(
        `SELECT north_star_internal.outside_read($1::uuid,$2::uuid,$3,$4,NULL,NULL,false,$5) AS read,
            north_star_internal.outside_which($1::uuid,$2::uuid,$3,$4,$6,CASE WHEN $5::uuid IS NOT NULL THEN ARRAY[$5::uuid] END) AS which
           FROM (SELECT set_config('north_star.tenant_id',$1::text,true), set_config('north_star.environment_id',$2::text,true) OFFSET 0) at
          WHERE at IS NOT NULL`,
        [tenantId, environmentId, w.west, JSON.stringify(of), whose, all],
      );
      const ofRead = (answer[0]!.read?.records ?? []).map(({ id }) => id);
      assert.deepEqual([...answer[0]!.which].sort(), ofRead.sort(), what);
      assert.equal(ofRead.length, found, what);
    }
  },
);

test('no two functions for people outside have one name', async () => {
  const { pool } = await database;
  const { rows } = await pool.query<{ name: string; many: number }>(
    `SELECT p.pronamespace::regnamespace || '.' || p.proname AS name, count(*)::integer AS many FROM pg_proc p
      WHERE p.pronamespace IN ('platform'::regnamespace, 'north_star_internal'::regnamespace) AND p.proname ~ '^(outside|customer)_'
      GROUP BY 1 ORDER BY 1`,
  );
  assert.ok(rows.length > 60, String(rows.length));
  assert.deepEqual(
    rows.filter(({ many }) => many > 1),
    [],
  );
});

wholeTest(
  'a right that is lost takes off its part alone, but the right to files the pages, and each part is signed by itself',
  async (w) => {
    const door = await w.openFor();
    const a = await w.house('Family A');
    const { session } = await w.person(a);
    const machine = await w.machine('Digger', { [OWNER]: a });
    const id = await w.job(a, 'Fence', {
      [WITH]: machine,
      [JOB_AT]: '1 Test Street',
      [HOURS_BILLED]: '2',
    });
    await w.task(id, 'Dig', { [USED]: machine });
    await w.put('job', id, dots(1));
    await w.make();
    const labels = async () => {
      const seen = await seenBy(w, door, session, id);
      return (
        seen && [
          ...seen.fields.map(({ label }) => label),
          ...(seen.pictures?.length ? ['Result'] : []),
          ...(seen.lines ? ['Tasks'] : []),
        ]
      );
    };
    const picture = async () =>
      (await w.theirPicture(door, session, id)) !== null;
    const whole = (await labels())!;
    assert.equal(whole.length, 8);
    for (const [local, less] of [
      [TASK, ['Tasks']],
      // The list that says whose a machine or a line is, and who the customer.
      [
        HOUSE,
        ['Household · Name', 'Machine · Name', 'Machine · Stands at', 'Tasks'],
      ],
    ] as const) {
      await w.right(local, false);
      assert.deepEqual(
        await labels(),
        whole.filter((one) => !(less as readonly string[]).includes(one)),
      );
      assert.equal(await picture(), true);
      await w.right(local, true);
    }
    const goesLive = async (change?: (of: Json) => void) => {
      await w.live(wholeDesign(change));
      await w.worker();
      await w.make();
    };
    const named = (section: string, fieldId: string) => (of: Json) => {
      const one = (of[section] as Json[]).find((f) => f.fieldId === fieldId)!;
      one.label = `${String(one.label)} now`;
    };
    for (const [gone, change] of [
      ['Site', named('fields', JOB_AT)],
      ['Hours billed', named('fields', HOURS_BILLED)],
      ['Result', named('documentFields', RESULT.fieldId)],
    ] as const) {
      await goesLive(change);
      assert.deepEqual(
        await labels(),
        whole.filter((one) => one !== gone),
      );
      assert.equal(await picture(), gone !== 'Result');
    }
    await goesLive();
    assert.deepEqual(await labels(), whole);
    assert.equal(await picture(), true);
    await w.policy(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=CASE WHEN $3 THEN NULL ELSE now() END
        WHERE (tenant_id,environment_id)=($1,$2) AND permission_id='northstar.documents:permission.view'`,
      false,
    );
    assert.deepEqual([await labels(), await picture()], [null, false]);
    assert.equal((await w.door(door)).state, 'suspended');
  },
);

wholeTest(
  'what stays off for a missing right is said before the yes to the pages for customers, and no number of records',
  async (w) => {
    const door = await w.prepare(w.ana, w.west, 'customer');
    const read = async () => {
      const { off, counted, terms } = await w.desk.identity.reviewInWords(
        {
          kind: 'openOutside',
          outcome: 'open',
          company: w.west,
          targets: [door],
        },
        w.ana.handle,
      );
      return { off, counted, terms };
    };
    const whole = await read();
    assert.deepEqual([whole.off, whole.counted], [undefined, undefined]);
    await w.right(PLACE, false);
    const less = await read();
    assert.equal(
      less.off,
      'Stays off with this yes, for you may not read it now: Place · Name in “Tasks”. It is shown when you may. This is not part of what you sign.',
    );
    assert.equal(less.counted, undefined);
    assert.deepEqual(less.terms, whole.terms);
  },
);

wholeTest(
  'a page of 24 with marks and linked records, and a hundred lines beside a picture, one visit and six at once',
  async (w) => {
    const door = await w.openFor();
    const [a, b] = [await w.house('Family A'), await w.house('Family B')];
    const { session } = await w.person(a);
    const machine = await w.machine('Digger', { [OWNER]: a });
    const picture = dots(5);
    const ids: string[] = [];
    for (let n = 0; n < 25; n += 1) {
      const id = await w.job(a, `Job ${String(n)}`, { [WITH]: machine });
      ids.push(id);
      if (n % 2 === 0) await w.put('job', id, picture);
      await w.job(b, 'Of B', { [WITH]: machine });
    }
    const id = ids[0]!;
    for (let n = 0; n < 100; n += 1)
      await w.task(id, `Task ${String(n)}`, { [USED]: machine });
    await w.task(id, 'For the other', { [ASKED]: b });
    await w.make();
    await w.admin.query('ANALYZE');
    const page = (await w.theirs(door, session, WHOLE))!;
    assert.deepEqual([page.records.length, page.more], [24, true]);
    for (const one of page.records as Whole[]) {
      assert.deepEqual(
        one.pictures,
        ids.indexOf(one.id) % 2 === 0 ? MARKS : [],
      );
      assert.equal(words(one.fields)['Machine · Name'], 'Digger');
    }
    const { lines } = (await seenBy(w, door, session, id))!;
    assert.deepEqual([lines!.lines.length, lines!.more], [100, true]);
    assert.equal(words(lines!.lines[99]!.fields)['Place · Name'], NONE);
    const { connection } = await database;
    const six = new pg.Pool({
      ...connection,
      user: 'north_star_customer',
      max: 4,
    });
    const pools = [w.customer, six];
    const times: Record<string, string> = {};
    try {
      for (const [what, ask] of Object.entries({
        page: (on: pg.Pool) => w.theirs(door, session, WHOLE, { on }),
        record: (on: pg.Pool) => w.theirOne(door, session, id, WHOLE, on),
        picture: (on: pg.Pool) =>
          w.theirPicture(door, session, id, WHOLE, RESULT.name, on),
      }))
        for (const together of [1, 6]) {
          const all: number[] = [];
          for (let n = 0; n < 10; n += 1) {
            const round = await Promise.all(
              Array.from({ length: together }, async (_, k) => {
                const from = performance.now();
                assert.ok(await ask(pools[k < 2 ? 0 : 1]!));
                return performance.now() - from;
              }),
            );
            // The first makes the connections.
            if (n) all.push(...round);
          }
          all.sort((x, y) => x - y);
          times[`${what}, ${String(together)} at once`] =
            `${all[all.length >> 1]!.toFixed(0)}, ${all.at(-1)!.toFixed(0)}`;
          assert.ok(all[all.length >> 1]! < 1_000, what);
        }
    } finally {
      await six.end();
    }
    console.log(`half under and longest, ms: ${JSON.stringify(times)}`);
  },
);
