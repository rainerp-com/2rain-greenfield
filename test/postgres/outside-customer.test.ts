// postgres-suite: postgres-850 (estimate 60 s)
/**
 * OUTSIDE-1, the customer (migration `outside_customer`): what a customer's own
 * login may run, who sees whose records, and when that ends. On that login
 * itself, with a made-up shop, two companies and two tenants.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import test, { after, before } from 'node:test';

import pg from 'pg';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  LINES_NOBODY_TELLS,
  OTHERS_LINES_LEFT_OUT,
} from '../../packages/canonical-model/src/outside-view.js';
import { endOutsideSessions } from '../../packages/postgres-provider/src/outside-door.js';
import { LOGIN_RIGHTS } from '../helpers/login-rights.js';
import {
  ASKED,
  BY_CREW,
  column,
  CREW,
  CREW_NAME,
  crewDesign,
  customerShop,
  customerWorld,
  FOR,
  FOR_ALL,
  HOUSE,
  JOB,
  JOBS,
  KEEPER,
  MACHINES,
  makeCustomerTables,
  noListDesign,
  NONE,
  ON_SITE,
  OPEN,
  OWNER,
  PAID,
  PARENT,
  PLACE,
  PLACE_NAME,
  RATE,
  SITE,
  STAGE,
  table,
  TASK,
  USED,
  WHAT,
  WHERE,
  WITH,
  words,
  type CustomerWorld,
} from '../helpers/outside-customer-world.js';
import { outcomeOf, type Json } from '../helpers/outside-door-world.js';
import type { OneRecord } from '../helpers/outside-lines-world.js';
import {
  type EphemeralPostgres,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

let database: Promise<EphemeralPostgres>;
let finish: () => void = () => undefined;
let finished: Promise<void> = Promise.resolve();
before(() => {
  database = new Promise((resolve, reject) => {
    finished = withEphemeralPostgres('outside-customer', async (opened) => {
      const client = await opened.pool.connect();
      try {
        const all = await loadMigrations('db/migrations');
        const at = all.findIndex(({ name }) =>
          name.endsWith('_outside_visitor.sql'),
        );
        await runMigrations(client, all.slice(0, at));
        await makeCustomerTables(client);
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

const customerTest = (
  name: string,
  run: (w: CustomerWorld) => Promise<void>,
  design?: Json,
) =>
  test(name, async () => {
    const { pool, connection } = await database;
    const w = await customerWorld(pool, connection, design);
    try {
      await run(w);
    } finally {
      await w.end();
    }
  });
const twoWorlds = async (
  w: CustomerWorld,
  run: (other: CustomerWorld) => Promise<void>,
) => {
  const { pool, connection } = await database;
  const other = await customerWorld(pool, connection);
  try {
    await run(other);
  } finally {
    await other.end();
  }
};
/** Runs `meanwhile` while a read of a customer stands at this table. */
async function whileReading<T>(
  w: CustomerWorld,
  local: string,
  read: (on: pg.PoolClient) => Promise<T>,
  meanwhile: (holding: pg.PoolClient) => Promise<unknown>,
): Promise<T> {
  const client = await w.customer.connect();
  const holding = await w.admin.connect();
  try {
    await client.query("SET lock_timeout='20s'; SET statement_timeout='20s'");
    await holding.query('BEGIN');
    await holding.query(
      `LOCK TABLE north_star_module."${table(local).physicalTableName}" IN ACCESS EXCLUSIVE MODE`,
    );
    const reading = read(client);
    for (let tries = 0; ; tries += 1) {
      const { rowCount } = await w.admin.query(
        "SELECT FROM pg_stat_activity WHERE wait_event_type='Lock' AND usename='north_star_customer'",
      );
      if (rowCount) break;
      assert.ok(tries < 100, 'the read never came to the table');
      await pause(20);
    }
    await meanwhile(holding);
    await holding.query('COMMIT');
    return await reading;
  } finally {
    await holding.query('ROLLBACK');
    holding.release();
    client.release(true);
  }
}

customerTest(
  'a customer reads the records that name them, with their lines and what they link to',
  async (w) => {
    const door = await w.openFor();
    const [ana, ben] = [await w.house('Family A'), await w.house('Family B')];
    const a = await w.person(ana);
    const b = await w.person(ben);
    const mower = await w.machine('Mower', { [OWNER]: ana });
    const yard = await w.add(PLACE, { [PLACE_NAME]: 'Yard' });
    const fence = await w.job(ana, 'Fence', { [WITH]: mower });
    await w.task(fence, 'Dig', {
      [RATE]: '45.5',
      [USED]: mower,
      [WHERE]: yard,
      [ASKED]: ana,
    });
    const roof = await w.job(ben, 'Roof');
    await w.job(null, 'Nobody’s');
    await w.job(ana, 'Not done yet', { [STAGE]: OPEN });
    await w.job(ana, 'In a stage nobody signed', { [STAGE]: 'another' });
    assert.deepEqual(await w.theirOne(door, a.session, fence), {
      id: fence,
      fields: [
        { kind: 'text', label: 'Name', value: 'Fence' },
        { kind: 'text', label: 'Household · Name', value: 'Family A' },
        { kind: 'text', label: 'Machine · Name', value: 'Mower' },
      ],
      lines: {
        label: 'Tasks',
        more: false,
        lines: [
          {
            fields: [
              { kind: 'text', label: 'What', value: 'Dig' },
              { kind: 'exactDecimal', label: 'Rate', value: '45.50' },
              { kind: 'text', label: 'Used machine · Name', value: 'Mower' },
              { kind: 'text', label: 'Place · Name', value: 'Yard' },
              { kind: 'text', label: 'Asked by · Name', value: 'Family A' },
            ],
          },
        ],
      },
    });
    assert.deepEqual(await w.named(door, a.session), ['Fence']);
    assert.deepEqual(await w.named(door, b.session), ['Roof']);
    assert.equal(await w.theirOne(door, a.session, roof), null);
    assert.equal(await w.theirOne(door, b.session, fence), null);
    // Without a stage and without a yes: whose they are says all.
    await w.machine('Saw', { [OWNER]: ben, [SITE]: true });
    await w.machine('Kept only', { [KEEPER]: ana, [SITE]: true });
    await w.machine('Trailer', { [OWNER]: ana, [SITE]: true });
    await w.machine('Of nobody', { [SITE]: true });
    assert.deepEqual(await w.named(door, a.session, MACHINES), [
      'Mower',
      'Trailer',
    ]);
    assert.deepEqual(await w.named(door, b.session, MACHINES), ['Saw']);
    assert.deepEqual(await w.named(door, a.session, ON_SITE), ['Trailer']);
    // Signed in, and nothing there.
    const c = await w.person(await w.house('Family C'));
    assert.deepEqual(await w.theirs(door, c.session), {
      records: [],
      more: false,
    });
  },
);

customerTest(
  'at most 24 records at once, and the next from where it ended',
  async (w) => {
    const door = await w.openFor();
    const [ana, ben] = [await w.house('Family A'), await w.house('Family B')];
    const { session } = await w.person(ana);
    for (let n = 0; n < 40; n += 1) await w.job(n % 4 ? ana : ben, String(n));
    const first = (await w.theirs(door, session))!;
    assert.deepEqual([first.records.length, first.more], [24, true]);
    const second = (await w.theirs(door, session, JOBS, {
      after: first.records.at(-1)!.id,
    }))!;
    assert.deepEqual([second.records.length, second.more], [6, false]);
    const all = [...first.records, ...second.records].map(({ id }) => id);
    assert.equal(new Set(all).size, 30);
  },
);

customerTest(
  'whatever a customer may not see is answered with the same: nothing',
  async (w) => {
    const door = await w.openFor();
    const forAll = await w.open(w.ben);
    const prepared = await w.prepare(w.ben, w.east, 'customer');
    const house = await w.house('Family A');
    const { session } = await w.person(house);
    const id = await w.job(house);
    const shown = await w.machine('Trailer', { [OWNER]: house, [SITE]: true });
    assert.ok(await w.theirOne(door, session, id));
    for (const [what, asked, key, record, view = JOBS] of [
      ['a guessed record', door, session, randomUUID()],
      ['no record', door, session, null],
      ['a guessed key', door, randomBytes(32), id],
      ['no key', door, null, id],
      ['an empty key', door, Buffer.alloc(0), id],
      ['a guessed door', randomUUID(), session, id],
      ['no door', null, session, id],
      ['a door that nobody signed', prepared, session, id],
      ['a view nobody made', door, session, id, 'northstar.app:outside_view.x'],
      ['no view', door, session, id, null],
      ['the door for everyone', forAll, session, shown, FOR_ALL],
      ['its view by this door', door, session, shown, FOR_ALL],
      ['this view by its door', forAll, session, id],
    ] as const) {
      assert.equal(await w.theirOne(asked, key, record, view), null, what);
      if (asked !== door || key !== session || view !== JOBS)
        assert.equal(await w.theirs(asked, key, view), null, `${what}, a page`);
    }
    // And the visitor's functions give nothing of a door for customers.
    assert.equal(await w.records(door, JOBS), null);
    assert.equal(await w.record(door, id, JOBS), null);
    assert.equal(await w.record(door, shown, MACHINES), null);
    assert.ok(await w.record(forAll, shown, FOR_ALL));
    assert.equal(await w.close(w.ana, w.west, 'customer'), true);
    assert.equal(await w.theirOne(door, session, id), null);
  },
);

customerTest(
  'one person in two companies: each session at its own door alone',
  async (w) => {
    const west = await w.openFor();
    const east = await w.openFor(w.ben, w.east);
    // All companies share this kind, so it is the same record in both.
    const house = await w.house('Family A');
    const here = await w.person(house);
    const there = await w.person(house, { company: w.east });
    await w.job(house, 'West');
    await w.job(house, 'East', {}, { company: w.east });
    assert.deepEqual(await w.named(west, here.session), ['West']);
    assert.deepEqual(await w.named(east, there.session), ['East']);
    assert.equal(await w.theirs(west, there.session), null);
    assert.equal(await w.theirs(east, here.session), null);
  },
);

customerTest(
  'a linked record and a line of another company or tenant are never read',
  async (w) =>
    twoWorlds(w, async (other) => {
      const door = await w.openFor();
      const theirDoor = await other.openFor();
      const house = await w.house('Family A');
      const { session } = await w.person(house);
      const theirs = await other.person(await other.house('Family T'));
      const id = await w.job(house, 'Fence', {
        [WITH]: await w.machine(
          'East machine',
          { [OWNER]: house },
          { company: w.east },
        ),
      });
      await w.task(id, 'Of another company', {}, { company: w.east });
      await w.task(id, 'Of another tenant', {}, { scope: other.scope });
      // The same company and customer in another tenant do not join the two.
      await w.job(house, 'Twin', {}, { scope: other.scope });
      assert.deepEqual(await w.named(door, session), ['Fence']);
      const seen = (await w.theirOne(door, session, id))!;
      assert.equal(words(seen.fields)['Machine · Name'], NONE);
      assert.deepEqual(seen.lines!.lines, []);
      assert.equal(await w.theirs(theirDoor, session), null);
      assert.equal(await w.theirs(door, theirs.session), null);
      assert.equal(await other.theirOne(theirDoor, theirs.session, id), null);
    }),
);

customerTest(
  'where each company has customers of its own, a customer is of that company',
  async (w) => {
    const door = await w.openFor();
    const crew = await w.add(CREW, { [CREW_NAME]: 'Crew 7' });
    const { session, access } = await w.person(crew, { local: CREW });
    const id = await w.job(null, 'Fence', { [BY_CREW]: crew });
    assert.deepEqual(await w.named(door, session), ['Fence']);
    // Nobody is let in to one company for a customer of another.
    const strange = await w.add(
      CREW,
      { [CREW_NAME]: 'Crew 8' },
      { company: w.east },
    );
    const who = await w.account(strange, { local: CREW });
    assert.equal(
      await outcomeOf(w.letIn(who, strange, CREW)),
      'outside.notTheirCustomer',
    );
    // And one that went to another company is no customer here any more, also
    // where nothing wrote that down.
    await w.set(CREW, crew, `legal_entity_id='${w.east}'`);
    assert.equal(await w.access(access), null);
    assert.equal(await w.theirOne(door, session, id), null);
  },
  crewDesign(),
);

/** A machine with an owner and a keeper, as a linked record. */
const linkedMachines = async (w: CustomerWorld) => {
  const [a, b] = [await w.house('Family A'), await w.house('Family B')];
  const of = (name: string, owner: string | null, keeper: string | null) =>
    w.machine(name, { [OWNER]: owner, [KEEPER]: keeper });
  return {
    a,
    b,
    machines: [
      ['one names A', await of('A alone', a, null), 'A alone'],
      ['the other names A', await of('A keeps', null, a), 'A keeps'],
      ['both name A', await of('A twice', a, a), 'A twice'],
      ['one names B', await of('B alone', b, null), NONE],
      ['A owns and B keeps', await of('A and B', a, b), NONE],
      ['B owns and A keeps', await of('B and A', b, a), NONE],
      ['none is named', await of('Of nobody', null, null), NONE],
      ['no machine', null, NONE],
      ['one that is gone', randomUUID(), NONE],
    ] as const,
  };
};
for (const [where, label] of [
  ['a record', 'Machine · Name'],
  ['a line', 'Used machine · Name'],
] as const)
  customerTest(
    `from ${where}: a linked record of another customer is not available`,
    async (w) => {
      const door = await w.openFor();
      const { a, machines } = await linkedMachines(w);
      const { session } = await w.person(a);
      const inLine = where === 'a line';
      const parts = async (values: Record<string, unknown>) => {
        const id = await w.job(a, 'Fence', inLine ? {} : values);
        if (inLine) await w.task(id, 'Dig', values);
        const seen = (await w.theirOne(door, session, id))!;
        return inLine ? seen.lines!.lines[0]!.fields : seen.fields;
      };
      for (const [what, machine, told] of machines) {
        const seen = await parts({ [inLine ? USED : WITH]: machine });
        assert.equal(words(seen)[label], told, what);
        if (told === NONE)
          assert.deepEqual(
            seen.find((one) => one.label === label),
            { label, notAvailable: true },
            what,
          );
      }
      // One that is itself a customer must be this one. A line that names
      // another does not go out at all (below).
      if (inLine)
        for (const [asked, told] of [
          [a, 'Family A'],
          [null, NONE],
        ] as const)
          assert.equal(
            words(await parts({ [ASKED]: asked }))['Asked by · Name'],
            told,
          );
      else
        for (const [name, told] of [
          ['A twice', 'Family A'],
          ['A and B', NONE],
          ['A alone', NONE],
        ] as const) {
          const id = machines.find(([, , called]) => called === name)?.[1];
          const seen = (await w.theirs(door, session, MACHINES))!.records.find(
            ({ fields }) => words(fields).Name === name,
          );
          assert.ok(seen, name);
          assert.ok(id === undefined || seen.id === id);
          assert.equal(words(seen.fields)['Keeper · Name'], told, name);
        }
    },
  );

/** What a customer reads of the lines of one record. */
const linesOf = async (
  w: CustomerWorld,
  door: string,
  session: Buffer,
  id: string,
) => {
  const { lines, more } = (await w.theirOne(door, session, id))!.lines!;
  return [lines.map(({ fields }) => words(fields).What), more];
};

customerTest(
  'a line that names another customer is left out, and the customer reads that there are more',
  async (w) => {
    const door = await w.openFor();
    const [a, b] = [await w.house('Family A'), await w.house('Family B')];
    const { session } = await w.person(a);
    const job = async (...named: readonly (string | null)[][]) => {
      const id = await w.job(a);
      for (const [n, [asked, paid]] of named.entries())
        await w.task(id, `Task ${String(n)}`, { [ASKED]: asked, [PAID]: paid });
      return id;
    };
    const reads = (id: string) => linesOf(w, door, session, id);
    // Each link says it by itself, and an empty one takes nothing away.
    const theirs = [
      [a, null],
      [null, a],
      [a, a],
      [null, null],
    ];
    assert.deepEqual(await reads(await job(...theirs)), [
      ['Task 0', 'Task 1', 'Task 2', 'Task 3'],
      false,
    ]);
    const all = await job(...theirs, [b, null], [null, b], [a, b], [b, a]);
    assert.deepEqual(await reads(all), [
      ['Task 0', 'Task 1', 'Task 2', 'Task 3'],
      true,
    ]);
    // Of which nothing is left, and of which there is nothing.
    const none = await job([b, b]);
    assert.deepEqual(await reads(none), [[], true]);
    assert.deepEqual(await reads(await w.job(a)), [[], false]);
    // What is no line of this record here says nothing either.
    const quiet = await job([a, null]);
    await w.task(quiet, 'Gone', { [ASKED]: b });
    await w.admin.query(
      `UPDATE north_star_module."${table(TASK).physicalTableName}" SET archived_at=now() WHERE "${column(TASK, ASKED)}"=$1 AND "${column(TASK, PARENT)}"=$2`,
      [b, quiet],
    );
    await w.task(quiet, 'Of the east', { [ASKED]: b }, { company: w.east });
    assert.deepEqual(await reads(quiet), [['Task 0'], false]);
    // The one who is named reads it on a record of their own alone.
    const ben = await w.person(b);
    assert.equal(await w.theirOne(door, ben.session, all), null);
  },
);

customerTest(
  'a hundred lines and one that is left out: a hundred, and that there are more',
  async (w) => {
    const door = await w.openFor();
    const [a, b] = [await w.house('Family A'), await w.house('Family B')];
    const { session } = await w.person(a);
    const id = await w.job(a);
    const own = async (count: number) => {
      for (let n = 0; n < count; n += 1) await w.task(id, 'Dig');
    };
    await own(50);
    const other = await w.task(id, 'Of B', { [ASKED]: b });
    await own(50);
    const reads = async () => {
      const [lines, more] = await linesOf(w, door, session, id);
      return [new Set(lines as string[]), (lines as string[]).length, more];
    };
    assert.deepEqual(await reads(), [new Set(['Dig']), 100, true]);
    await w.set(TASK, other, `"${column(TASK, ASKED)}"=NULL`);
    assert.deepEqual(await reads(), [new Set(['Dig', 'Of B']), 100, true]);
    await w.set(TASK, other, 'archived_at=now()');
    assert.deepEqual(await reads(), [new Set(['Dig']), 100, false]);
  },
);

customerTest(
  'a line goes to another customer while the first one looks',
  async (w) => {
    const door = await w.openFor();
    const [a, b] = [await w.house('Family A'), await w.house('Family B')];
    const { session } = await w.person(a);
    const id = await w.job(a);
    const line = await w.task(id, 'Dig', { [ASKED]: a });
    const seen = (await whileReading(
      w,
      TASK,
      (on) => w.theirOne(door, session, id, JOBS, on),
      (holding) =>
        w.set(
          TASK,
          line,
          `"${column(TASK, ASKED)}"='${b}', "${column(TASK, WHAT)}"='Of B'`,
          holding,
        ),
    ))!;
    // As it was at one moment: theirs with its words, or left out.
    assert.doesNotMatch(JSON.stringify(seen), /Of B|Family B/u);
    assert.notEqual(seen.lines!.lines.length === 1, seen.lines!.more);
    assert.deepEqual(await linesOf(w, door, session, id), [[], true]);
  },
);

customerTest(
  'where no list says whom a line names, no line goes out, and the owner reads so',
  async (w) => {
    const door = await w.openFor();
    const a = await w.house('Family A');
    const { session } = await w.person(a);
    const id = await w.job(a);
    await w.task(id, 'Dig', { [ASKED]: a });
    await w.task(id, 'Of nobody');
    assert.deepEqual(await linesOf(w, door, session, id), [[], true]);
    assert.deepEqual(await linesOf(w, door, session, await w.job(a)), [
      [],
      false,
    ]);
    const next = await w.prepare(w.ana, w.west, 'customer');
    const { terms } = await w.desk.review(w.ana, w.west, next);
    const [said] = (terms as { targets: Record<string, string>[] }).targets;
    assert.ok(said!.records!.includes(`names them. ${LINES_NOBODY_TELLS}`));
    assert.ok(!said!.records!.includes(OTHERS_LINES_LEFT_OUT));
  },
  noListDesign(),
);

customerTest(
  'a line that is itself a customer goes to that customer alone',
  async (w) => {
    // As the note says it of a design whose customers are such lines.
    const door = await w.openFor();
    const a = await w.house('Family A');
    const id = await w.job(a);
    const mine = await w.task(id, 'Mine');
    await w.set(TASK, mine, `record_id='${a}'`);
    await w.task(id, 'Another');
    const client = await w.admin.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        [w.scope.tenantId, w.scope.environmentId],
      );
      const { rows } = await client.query<{
        whose: unknown;
        lines: { lines: OneRecord[]; more: boolean };
      }>(
        `WITH place AS (SELECT north_star_internal.outside_place(north_star_internal.outside_out(d), p.reads ||
              north_star_internal.outside_reads_beside(jsonb_set(n.note->'customer', ARRAY[l.key,'theirs'], '["itself"]'), platform.document_storage($1,$2)), $4)
              || north_star_internal.outside_place(north_star_internal.outside_out(d), p.reads, $4) - 'lines' AS v
            FROM platform.outside_doors d JOIN platform.outside_plans p USING (tenant_id,environment_id,door_id)
              JOIN platform.outside_notes n USING (tenant_id,environment_id), jsonb_each(n.note->'customer') l
           WHERE d.door_id=$6 AND l.value->>'kind'='lines')
         SELECT v#>'{lines,whose}' AS whose, north_star_internal.outside_read($1,$2,$3,v,NULL,$5,false,$7)#>'{records,0,lines}' AS lines FROM place`,
        [
          w.scope.tenantId,
          w.scope.environmentId,
          w.west,
          `view ${JOBS}`,
          id,
          door,
          a,
        ],
      );
      assert.deepEqual(rows[0]!.whose, ['record_id']);
      const { lines, more } = rows[0]!.lines;
      assert.deepEqual(
        [lines.map(({ fields }) => words(fields).What), more],
        [['Mine'], true],
      );
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  },
);

customerTest(
  'a record goes to another customer while the first one reads',
  async (w) => {
    const door = await w.openFor();
    const [a, b] = [await w.house('Family A'), await w.house('Family B')];
    const [ana, ben] = [await w.person(a), await w.person(b)];
    const id = await w.job(a, 'Fence');
    const seen = await whileReading(
      w,
      JOB,
      (on) => w.theirOne(door, ana.session, id, JOBS, on),
      (holding) =>
        w.set(
          JOB,
          id,
          `"${column(JOB, FOR)}"='${b}', "${column(JOB, 'northstar.app:field.custom_jobs_name')}"='Of B'`,
          holding,
        ),
    );
    // As it was at one moment while it was theirs, or nothing.
    assert.doesNotMatch(JSON.stringify(seen), /Of B|Family B/u);
    assert.equal(await w.theirOne(door, ana.session, id), null);
    assert.equal(
      words((await w.theirOne(door, ben.session, id))!.fields).Name,
      'Of B',
    );
  },
);

/** A customer with a job, signed in; by the door that is open, or a new one. */
const JOBS_OF_A = async (w: CustomerWorld, open?: string) => {
  const door = open ?? (await w.openFor());
  const house = await w.house('Family A');
  const who = await w.person(house);
  const id = await w.job(house, 'Fence');
  assert.ok(await w.theirOne(door, who.session, id));
  return {
    ...who,
    door,
    house,
    id,
    sees: async (session: Buffer | null = who.session) =>
      (await w.theirOne(door, session, id)) !== null,
  };
};

customerTest(
  'a customer that is archived or merged is out in that commit, and stays out',
  async (w) => {
    for (const how of ['archived_at=now()', 'archived_at=now(), revision=9']) {
      const a = await JOBS_OF_A(w);
      const other = await JOBS_OF_A(w, a.door);
      // Any other change of theirs ends nothing.
      await w.written(HOUSE, a.house, 'revision=revision+1');
      assert.ok(await a.sees());
      await w.written(HOUSE, a.house, how);
      assert.equal(await a.sees(), false);
      await w.written(HOUSE, a.house, 'archived_at=NULL');
      assert.equal(await a.sees(), false, 'it came back');
      assert.equal(await w.access(a.access), 'archived');
      assert.equal(await w.begin(a.credential), null);
      // Another customer notices nothing.
      assert.equal(await w.access(other.access), null);
      assert.ok(await other.sees());
      // Staff let them in anew, and the old key opens nothing.
      await w.letIn(a, a.house);
      assert.equal(await a.sees(), false, 'the old session');
      assert.ok(await a.sees(await w.begin(a.credential)));
    }
  },
);

customerTest(
  'nobody is let in for a customer that is being archived at that moment',
  async (w) => {
    const house = await w.house('Family A');
    const who = await w.account(house);
    const archiving = await w.admin.connect();
    try {
      await archiving.query('BEGIN');
      await w.set(HOUSE, house, 'archived_at=now()', archiving);
      const coming = outcomeOf(w.letIn(who, house));
      for (let tries = 0; ; tries += 1) {
        const { rowCount } = await w.admin.query(
          "SELECT FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%outside_accesses%'",
        );
        if (rowCount) break;
        assert.ok(tries < 100, 'it did not wait for the customer');
        await pause(20);
      }
      await archiving.query('COMMIT');
      assert.equal(await coming, 'outside.notTheirCustomer');
    } finally {
      await archiving.query('ROLLBACK');
      archiving.release();
    }
  },
);

customerTest(
  'a customer that is archived is out also where nothing wrote it down',
  async (w) => {
    const a = await JOBS_OF_A(w);
    await w.set(HOUSE, a.house, 'archived_at=now()');
    assert.equal(await w.access(a.access), null);
    assert.equal(await a.sees(), false);
  },
);

customerTest(
  'a contact that goes to another customer is out in that commit, and coming back gives nothing back',
  async (w) => {
    const a = await JOBS_OF_A(w);
    const b = await w.house('Family B');
    await w.job(b, 'Roof');
    const goes = (to: string) =>
      w.admin.query(
        'UPDATE platform.contact_accounts SET contact_id=$2 WHERE account_id=$1',
        [a.account, to],
      );
    await goes(b);
    assert.equal(await w.theirs(a.door, a.session), null);
    assert.equal(await w.access(a.access), 'moved');
    await goes(a.house);
    assert.equal(await a.sees(), false);
    // Also where nothing wrote it down.
    const again = await w.letIn(a, a.house);
    const session = await w.begin(a.credential);
    assert.ok(await a.sees(session));
    const trigger = (does: string) =>
      w.admin.query(
        `ALTER TABLE platform.contact_accounts ${does} TRIGGER outside_access_lapsed`,
      );
    await trigger('DISABLE');
    try {
      await goes(b);
    } finally {
      await trigger('ENABLE');
    }
    assert.equal(await w.access(again), null);
    assert.equal(await w.theirs(a.door, session), null);
  },
);

customerTest(
  'a link from a contact to its customer is followed in one place, and ends it the same way',
  async (w) => {
    // What a design will declare, played by the crew's own table: a contact is
    // a crew, and the household it belongs to stands in its name.
    const { rows } = await w.admin.query<{ body: string }>(
      "SELECT pg_get_functiondef('north_star_internal.outside_customer_now(jsonb,uuid,uuid,uuid,text,uuid,boolean)'::regprocedure) AS body",
    );
    const of = (local: string) =>
      `north_star_module."${table(local).physicalTableName}"`;
    const linked = `CREATE OR REPLACE FUNCTION north_star_internal.outside_customer_now(kept jsonb, t uuid, e uuid, company uuid, contact_type text, contact uuid, hold boolean)
      RETURNS uuid LANGUAGE sql VOLATILE AS $$ SELECT h.record_id FROM ${of(CREW)} c JOIN ${of(HOUSE)} h ON h.record_id::text=c."${column(CREW, CREW_NAME)}" AND h.archived_at IS NULL
        WHERE (c.tenant_id,c.environment_id,c.legal_entity_id,c.record_id)=(t,e,company,contact) AND c.archived_at IS NULL $$`;
    try {
      await w.admin.query(linked);
      const door = await w.openFor();
      const [a, b] = [await w.house('Family A'), await w.house('Family B')];
      await w.job(a, 'Fence');
      await w.job(b, 'Roof');
      const begin = async () => {
        const contact = await w.add(CREW, { [CREW_NAME]: a });
        const who = await w.account(contact, { local: CREW });
        assert.equal(
          await outcomeOf(w.letIn(who, b)),
          'outside.notTheirCustomer',
        );
        const access = await w.letIn(who, a);
        const session = await w.begin(who.credential);
        assert.deepEqual(await w.named(door, session), ['Fence']);
        return { contact, access, session };
      };
      const name = column(CREW, CREW_NAME);
      const moved = await begin();
      const stays = await begin();
      await w.written(CREW, moved.contact, `"${name}"='${b}'`);
      assert.equal(await w.access(moved.access), 'moved');
      assert.equal(await w.theirs(door, moved.session), null);
      await w.written(CREW, moved.contact, `"${name}"='${a}'`);
      assert.equal(await w.theirs(door, moved.session), null);
      // The contact is archived, and then a customer with a contact.
      const gone = await begin();
      await w.written(CREW, gone.contact, 'archived_at=now()');
      assert.equal(await w.access(gone.access), 'archived');
      assert.deepEqual(await w.named(door, stays.session), ['Fence']);
      await w.written(HOUSE, a, 'archived_at=now()');
      assert.equal(await w.access(stays.access), 'archived');
      assert.equal(await w.theirs(door, stays.session), null);
    } finally {
      await w.admin.query(rows[0]!.body);
    }
  },
);

customerTest('an access is taken back, and only ever ends', async (w) => {
  const a = await JOBS_OF_A(w);
  const ends = (sql: string) =>
    outcomeOf(
      w.admin.query(
        `UPDATE platform.outside_accesses SET ${sql} WHERE access_id=$1`,
        [a.access],
      ),
    );
  const b = await w.house('Family B');
  assert.equal(await ends(`customer_id='${b}'`), 'outside.onlyEnds');
  // One at a time for one account.
  assert.match(
    await outcomeOf(w.letIn(a, a.house)),
    /outside_accesses_one_live/u,
  );
  assert.equal(
    await ends(
      `ended_at=now(), end_reason='staff', ended_by='${w.ana.principalId}'`,
    ),
    'ok',
  );
  assert.equal(await a.sees(), false);
  assert.equal(await w.begin(a.credential), null);
  assert.equal(
    await ends('ended_at=NULL, end_reason=NULL, ended_by=NULL'),
    'outside.onlyEnds',
  );
  assert.equal(
    await outcomeOf(
      w.admin.query(
        'DELETE FROM platform.outside_accesses WHERE access_id=$1',
        [a.access],
      ),
    ),
    'outside.onlyEnds',
  );
  // Nor is one written down for a customer the contact does not belong to.
  assert.equal(await outcomeOf(w.letIn(a, b)), 'outside.notTheirCustomer');
  await w.set(HOUSE, a.house, 'archived_at=now()');
  assert.equal(
    await outcomeOf(w.letIn(a, a.house)),
    'outside.notTheirCustomer',
  );
});

customerTest('a session hangs on the passkey it was made with', async (w) => {
  const a = await JOBS_OF_A(w);
  const renew = () =>
    w.admin.query(
      'UPDATE platform.contact_accounts SET generation=generation+1 WHERE account_id=$1',
      [a.account],
    );
  // Taken back: the account has none.
  await renew();
  assert.equal(await a.sees(), false);
  assert.equal(await w.begin(a.credential), null);
  // Replaced by another.
  const next = await w.passkey(a.account);
  assert.equal(await a.sees(), false, 'the old session');
  assert.equal(await w.begin(a.credential), null, 'the old passkey');
  const session = await w.begin(next);
  assert.ok(await a.sees(session));
  await renew();
  assert.equal(await a.sees(session), false);
});

customerTest('a session ends when it is ended, and stays so', async (w) => {
  const a = await JOBS_OF_A(w);
  const other = await w.begin(a.credential);
  assert.notDeepEqual(other, a.session);
  assert.equal(other!.length, 32);
  // The key itself is nowhere.
  const { rowCount } = await w.admin.query(
    'SELECT FROM platform.outside_sessions s WHERE s.key_digest=$1',
    [a.session],
  );
  assert.equal(rowCount, 0);
  await w.one('platform.customer_session_end($1)', a.session);
  assert.equal(await a.sees(), false);
  assert.ok(await a.sees(other), 'the other device');
  assert.equal(
    await w.one('platform.customer_session_seen($1)', a.session),
    false,
  );
  assert.equal(
    await outcomeOf(w.session(a.session, 'ended_at=NULL')),
    'outside.onlyEnds',
  );
});

customerTest(
  'thirty days after the last visit a session has run out',
  async (w) => {
    const a = await JOBS_OF_A(w);
    // Time went by: as if it was made that much earlier.
    const guard = (does: string) =>
      w.admin.query(
        `ALTER TABLE platform.outside_sessions ${does} TRIGGER outside_session_only_ends`,
      );
    const ago = async (words: string) => {
      await guard('DISABLE');
      try {
        await w.session(a.session, `last_visit=now()-interval '${words}'`);
      } finally {
        await guard('ENABLE');
      }
    };
    const seen = () => w.one('platform.customer_session_seen($1)', a.session);
    const last = async () =>
      (
        await w.admin.query<{ hours: number }>(
          `SELECT extract(epoch FROM now()-max(last_visit))::integer/3600 AS hours FROM platform.outside_sessions s WHERE s.access_id=$1`,
          [a.access],
        )
      ).rows[0]!.hours;
    await ago('29 days 23 hours');
    // A read is a read: it lengthens nothing.
    assert.ok(await a.sees());
    assert.equal(await last(), 719);
    assert.equal(await seen(), true);
    assert.equal(await last(), 0);
    // At most once a day.
    await ago('23 hours');
    assert.equal(await seen(), true);
    assert.equal(await last(), 23);
    await ago('30 days');
    assert.equal(await a.sees(), false);
    assert.equal(await seen(), false);
    assert.equal(await last(), 720);
  },
);

customerTest(
  'a session, an access or a passkey of another restore number opens nothing',
  async (w) => {
    const a = await JOBS_OF_A(w);
    await w.admin.query(
      'UPDATE platform.contact_realms SET restore_generation=gen_random_uuid() WHERE (tenant_id,environment_id)=($1,$2)',
      [w.scope.tenantId, w.scope.environmentId],
    );
    assert.equal(await a.sees(), false);
    // The owner opens the pages again; whoever was let in before is not.
    const door = await w.openFor();
    const sees = async (session: Buffer | null) =>
      (await w.theirOne(door, session, a.id)) !== null;
    assert.equal(await sees(a.session), false);
    assert.equal(await w.begin(a.credential), null);
    // One anew under the new number is.
    const anew = await w.person(await w.house('Family B'));
    assert.deepEqual(await w.theirs(door, anew.session), {
      records: [],
      more: false,
    });
    // And of a session alone.
    await w.admin.query(
      'ALTER TABLE platform.outside_sessions DISABLE TRIGGER outside_session_only_ends',
    );
    try {
      await w.session(anew.session, 'restore_generation=gen_random_uuid()');
    } finally {
      await w.admin.query(
        'ALTER TABLE platform.outside_sessions ENABLE TRIGGER outside_session_only_ends',
      );
    }
    assert.equal(await w.theirs(door, anew.session), null);
  },
);

customerTest('what ends while a customer reads gives nothing', async (w) => {
  let a = await JOBS_OF_A(w);
  await w.task(a.id, 'Dig');
  const read = (meanwhile: () => Promise<unknown>) =>
    whileReading(
      w,
      TASK,
      (on) => w.theirOne(a.door, a.session, a.id, JOBS, on),
      meanwhile,
    );
  // The same wait, and nothing happens.
  assert.equal((await read(async () => undefined))!.lines!.lines.length, 1);
  for (const [what, meanwhile] of [
    [
      'the session',
      () => w.one('platform.customer_session_end($1)', a.session),
    ],
    ['the customer', () => w.written(HOUSE, a.house, 'archived_at=now()')],
    [
      'the passkey',
      () =>
        w.admin.query(
          'UPDATE platform.contact_accounts SET generation=generation+1 WHERE account_id=$1',
          [a.account],
        ),
    ],
    [
      'the access',
      () =>
        w.admin.query(
          "UPDATE platform.outside_accesses SET ended_at=now(), end_reason='staff', ended_by=$2 WHERE access_id=$1",
          [a.access, w.ana.principalId],
        ),
    ],
    ['the door', () => w.close(w.ana, w.west, 'customer')],
    [
      'whoever opened it',
      () =>
        w.policy(
          "UPDATE platform.staff_accounts SET status='inactive' WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)",
          w.ana.principalId,
        ),
    ],
  ] as const) {
    assert.equal(await read(meanwhile), null, what);
    if (what === 'whoever opened it') break;
    a = await JOBS_OF_A(w);
  }
  assert.equal((await w.door(a.door)).state, 'suspended');
});

customerTest(
  'a right that whoever opened the pages loses takes off its part, and not the page',
  async (w) => {
    const a = await JOBS_OF_A(w);
    const mower = await w.machine('Mower', { [KEEPER]: a.house });
    const id = await w.job(a.house, 'Gate', { [WITH]: mower });
    await w.task(id, 'Dig', { [ASKED]: a.house });
    const labels = async () => {
      const seen = (await w.theirOne(a.door, a.session, id))!;
      return [...seen.fields, ...(seen.lines?.lines[0]?.fields ?? [])].map(
        ({ label }) => label,
      );
    };
    const whole = await labels();
    assert.equal(whole.length, 8);
    // To say whose a machine or a line is, the list of the households is read:
    // whoever may not read it shows no machine and no lines either.
    await w.right(HOUSE, false);
    assert.deepEqual(await labels(), ['Name']);
    assert.equal((await w.theirOne(a.door, a.session, id))!.lines, undefined);
    await w.right(HOUSE, true);
    assert.deepEqual(await labels(), whole);
    await w.right(PLACE, false);
    assert.deepEqual(
      await labels(),
      whole.filter((one) => !/place/iu.test(one)),
    );
  },
);

customerTest(
  'a door for customers without a customer shows nothing, not everything',
  async (w) => {
    const door = await w.openFor();
    const house = await w.house('Family A');
    const { session } = await w.person(house);
    await w.machine('Trailer', { [OWNER]: house, [SITE]: true });
    await w.machine('Of others', { [SITE]: true });
    assert.deepEqual(await w.named(door, session, ON_SITE), ['Trailer']);
    const { rows } = await w.admin.query<{ place: Json }>(
      `SELECT north_star_internal.outside_place(north_star_internal.outside_out(d), p.reads, 'view '||$2) AS place
         FROM platform.outside_doors d JOIN platform.outside_plans p USING (tenant_id,environment_id,door_id) WHERE d.door_id=$1`,
      [door, ON_SITE],
    );
    const { customer, ...place } = rows[0]!.place;
    assert.ok(customer);
    const client = await w.admin.connect();
    const read = async (of: unknown, whose: string | null) => {
      const answer = await client.query<{ answer: unknown }>(
        'SELECT north_star_internal.outside_read($1,$2,$3,$4,NULL,NULL,false,$5) AS answer',
        [
          w.scope.tenantId,
          w.scope.environmentId,
          w.west,
          JSON.stringify(of),
          whose,
        ],
      );
      return answer.rows[0]!.answer;
    };
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        [w.scope.tenantId, w.scope.environmentId],
      );
      assert.ok(await read(rows[0]!.place, house));
      assert.equal(await read(rows[0]!.place, null), null, 'no customer');
      assert.equal(await read(place, house), null, 'no link says whose');
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
    // A plan that lost it.
    await w.admin.query(
      'ALTER TABLE platform.outside_plans DISABLE TRIGGER outside_plan_reads',
    );
    try {
      await w.admin.query(
        "UPDATE platform.outside_plans SET reads=reads #- ARRAY['view '||$2,'customer'] WHERE door_id=$1",
        [door, ON_SITE],
      );
    } finally {
      await w.admin.query(
        'ALTER TABLE platform.outside_plans ENABLE TRIGGER outside_plan_reads',
      );
    }
    assert.equal(await w.theirs(door, session, ON_SITE), null);
  },
);

customerTest(
  'where a visitor’s reads look nothing is said of customers',
  async (w) => {
    const door = await w.open();
    const { rows } = await w.admin.query<{ reads: Json }>(
      'SELECT reads FROM platform.outside_plans WHERE door_id=$1',
      [door],
    );
    assert.doesNotMatch(
      JSON.stringify(rows[0]!.reads),
      /customer|whose|ofLink/u,
    );
    // And with a customer it says nothing at all by a door for everyone.
    const { rows: read } = await w.admin.query<{ out: unknown }>(
      `SELECT north_star_internal.outside_read($1,$2,$3,reads->('view '||$4),NULL,NULL,false,$5) AS out
         FROM platform.outside_plans WHERE door_id=$6`,
      [
        w.scope.tenantId,
        w.scope.environmentId,
        w.west,
        FOR_ALL,
        randomUUID(),
        door,
      ],
    );
    assert.deepEqual(read, [{ out: null }]);
  },
);

customerTest(
  'a read of a customer writes nothing, and is refused where it would not see an end',
  async (w) => {
    const a = await JOBS_OF_A(w);
    const client = await w.customer.connect();
    try {
      for (const level of ['REPEATABLE READ', 'SERIALIZABLE']) {
        await client.query(`BEGIN ISOLATION LEVEL ${level}`);
        assert.equal(
          await outcomeOf(w.theirOne(a.door, a.session, a.id, JOBS, client)),
          'outside.requiresReadCommitted',
          level,
        );
        await client.query('ROLLBACK');
      }
      const { rows } = await client.query<{ set: string }>(
        "SELECT current_setting('default_transaction_read_only') AS set",
      );
      assert.equal(rows[0]!.set, 'on');
      await client.query('BEGIN READ ONLY');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$1,true)",
        [randomUUID()],
      );
      assert.ok(await w.theirOne(a.door, a.session, a.id, JOBS, client));
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
    // An error tells its number and no name.
    const name = column(HOUSE, 'northstar.app:field.custom_households_name');
    for (const [local, was] of [
      [HOUSE, 'archived_at'],
      [JOB, column(JOB, FOR)],
      [HOUSE, name],
    ] as const) {
      const at = `north_star_module."${table(local).physicalTableName}"`;
      await w.admin.query(`ALTER TABLE ${at} RENAME "${was}" TO gone`);
      try {
        assert.equal(
          await outcomeOf(w.theirOne(a.door, a.session, a.id)),
          'outside.failed 42703',
        );
      } finally {
        await w.admin.query(`ALTER TABLE ${at} RENAME gone TO "${was}"`);
      }
    }
  },
);

customerTest('an owner reads in plain words who sees what', async (w) => {
  const door = await w.prepare(w.ana, w.west, 'customer');
  const { terms } = await w.desk.review(w.ana, w.west, door);
  const [said] = (terms as { targets: Record<string, string>[] }).targets;
  assert.equal(said!.label, 'Show this company’s customers their own records');
  const linked =
    'Of a linked record that names a customer, or is one, these fields go only to that same customer; one of a kind that names no customer goes along as it is. Else it reads “not available”';
  assert.equal(
    said!.records,
    [
      '“Your jobs” shows of Jobs, to whom the link Households names, in the stages Done: Name, from the linked record: Household · Name, Machine · Name, ' +
        'and the lines of each record, “Tasks”, with Rate, What, from the linked record: Asked by · Name, Place · Name, Used machine · Name' +
        `. Each customer sees only the records whose link “Households” names them, with their lines. ${OTHERS_LINES_LEFT_OUT.slice(0, -1)}. ${linked}`,
      '“Your machines” shows of Machines, to whom the link Households names: Name, Size (Large, Small), from the linked record: Keeper · Name' +
        `. Each customer sees only the records whose link “Households” names them. ${linked}`,
      '“Your machines on the site” shows of Machines, to whom the link Households names, where Show on the site says yes: Name' +
        '. Each customer sees only the records whose link “Households” names them',
    ].join('; ') +
      '. A linked record is shown there also when it is not on the site itself',
  );
  // For everyone nothing is said of customers.
  const forAll = await w.prepare(w.ana, w.west);
  const all = await w.desk.review(w.ana, w.west, forAll);
  assert.doesNotMatch(JSON.stringify(all), /Each customer/u);
});

test('the login for customers may do what its closed list says and nothing else', async () => {
  const { pool } = await database;
  const { rows } = await pool.query<{ one: string }>(LOGIN_RIGHTS, [
    'north_star_customer',
  ]);
  const list = (
    await readFile('test/postgres/outside-customer-rights.txt', 'utf8')
  )
    .split('\n')
    .filter((line) => line && !line.startsWith('#'));
  assert.deepEqual(rows.map(({ one }) => one).sort(), [...list].sort());
  const { rows: role } = await pool.query(
    "SELECT rolconnlimit AS most, rolpassword AS password FROM pg_authid WHERE rolname='north_star_customer'",
  );
  assert.deepEqual(role, [{ most: 6, password: null }]);
  // Nobody at all may let somebody in or begin a session.
  const { rows: open } = await pool.query(
    `SELECT r.rolname, p.proname FROM pg_roles r, pg_proc p WHERE NOT r.rolsuper
        AND (p.proname LIKE 'customer\\_session\\_%' OR p.pronamespace='north_star_internal'::regnamespace AND p.proname ~ '^outside_(access|session|customer|window)')
        AND has_function_privilege(r.oid, p.oid, 'EXECUTE')
     UNION ALL SELECT r.rolname, c.relname FROM pg_roles r, pg_class c WHERE NOT r.rolsuper AND r.rolname !~ '^pg_'
        AND c.oid IN ('platform.outside_accesses'::regclass,'platform.outside_sessions'::regclass)
        AND (has_any_column_privilege(r.oid, c.oid, 'SELECT,INSERT,UPDATE') OR has_table_privilege(r.oid, c.oid, 'DELETE,TRUNCATE'))`,
  );
  assert.deepEqual(open, []);
  const { rows: forced } = await pool.query(
    "SELECT FROM pg_class WHERE oid IN ('platform.outside_accesses'::regclass,'platform.outside_sessions'::regclass) AND relrowsecurity AND relforcerowsecurity",
  );
  assert.equal(forced.length, 2);
});

test('nobody may run customer_session_start while it takes only a passkey’s ID: it proves nothing', async () => {
  const { pool } = await database;
  const client = await pool.connect();
  const mayRun = async () =>
    (
      await client.query<{ who: string }>(
        `SELECT r.rolname AS who FROM pg_proc p, pg_roles r
          WHERE (p.pronamespace,p.proname,p.pronargs)=('platform'::regnamespace,'customer_session_start',1)
            AND NOT r.rolsuper AND has_function_privilege(r.oid,p.oid,'EXECUTE')
         UNION SELECT coalesce(r.rolname,'everybody') FROM pg_proc p, aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
          LEFT JOIN pg_roles r ON r.oid=a.grantee
          WHERE (p.pronamespace,p.proname,p.pronargs)=('platform'::regnamespace,'customer_session_start',1) AND a.grantee<>p.proowner
          ORDER BY 1`,
      )
    ).rows.map(({ who }) => who);
  try {
    assert.deepEqual(
      await mayRun(),
      [],
      'The ID of a passkey is no secret, so whoever runs this signs in as any customer. Before anybody may, there must stand beside it a one-time proof that this passkey signed a challenge of this installation, and the function itself must demand and spend that proof in the same transaction.',
    );
    // And it would be seen.
    await client.query('BEGIN');
    await client.query(
      'GRANT EXECUTE ON FUNCTION platform.customer_session_start(text) TO north_star_runtime',
    );
    assert.ok((await mayRun()).includes('north_star_runtime'));
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});

/** How often the whole storage was read in this transaction so far. */
const storageReads = async (client: pg.PoolClient) =>
  Number(
    (
      await client.query<{ calls: string }>(
        "SELECT coalesce(sum(calls),0) AS calls FROM pg_stat_xact_user_functions WHERE funcname='document_storage'",
      )
    ).rows[0]!.calls,
  );

customerTest(
  'where customers are kept is worked out once in a transaction, and not at all where nobody was let in',
  async (w) => {
    const houses: string[] = [];
    const accesses: string[] = [];
    for (let n = 0; n < 5; n += 1) {
      const house = await w.house(`Family ${String(n)}`);
      houses.push(house);
      accesses.push((await w.person(house)).access);
    }
    const strange = await w.house('Family Z');
    await w.together(async (write, client) => {
      await client.query("SET LOCAL track_functions='all'");
      await write(HOUSE, strange, 'revision=revision+1');
      await client.query('SET CONSTRAINTS ALL IMMEDIATE');
      assert.equal(await storageReads(client), 0);
      await client.query('SET CONSTRAINTS ALL DEFERRED');
      for (const [n, house] of houses.entries())
        await write(
          HOUSE,
          house,
          n % 2 ? 'archived_at=now()' : 'revision=revision+1',
        );
      await client.query('SET CONSTRAINTS ALL IMMEDIATE');
      assert.equal(await storageReads(client), 1);
    });
    assert.deepEqual(await Promise.all(accesses.map(w.access)), [
      null,
      'archived',
      null,
      'archived',
      null,
    ]);
  },
);

customerTest(
  'a design that changes in the same transaction says anew where customers are kept',
  async (w) => {
    const [first, second] = [await w.house('First'), await w.house('Second')];
    const [stays, goes] = [await w.person(first), await w.person(second)];
    const releaseNow = () =>
      w.one<string>(
        `(SELECT release_id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=('${w.scope.tenantId}','${w.scope.environmentId}'))`,
      );
    const before = await releaseNow();
    // The next one keeps households in another table, where these two are not.
    const kept = structuredClone(customerShop.storage);
    (kept.entities as Json[]).find(
      ({ entityId }) => entityId === table(HOUSE).entityId,
    )!.physicalTableName = table(PLACE).physicalTableName;
    const next = await w.live(customerShop.design, { kept });
    const goesLive = (release: string, on: pg.Pool | pg.PoolClient = w.admin) =>
      on.query(
        'UPDATE platform.active_release_pointers SET release_id=$3 WHERE (tenant_id,environment_id)=($1,$2)',
        [w.scope.tenantId, w.scope.environmentId, release],
      );
    const unguarded = async (
      client: pg.PoolClient,
      work: () => Promise<unknown>,
    ) => {
      await client.query('SET LOCAL session_replication_role = replica');
      await work();
      await client.query('SET LOCAL session_replication_role = origin');
    };
    await w.together(async (write, client) => {
      await unguarded(client, () => goesLive(before, client));
      await write(HOUSE, first, 'revision=revision+1');
      await client.query('SET CONSTRAINTS ALL IMMEDIATE');
      await client.query('SET CONSTRAINTS ALL DEFERRED');
      await unguarded(client, () => goesLive(next, client));
      await write(HOUSE, second, 'revision=revision+1');
    });
    assert.equal(await w.access(stays.access), null);
    assert.equal(await w.access(goes.access), 'archived');
  },
);

customerTest(
  'signed in as a customer, everything else is refused',
  async (w) => {
    const a = await JOBS_OF_A(w);
    const door = await w.open(w.ben);
    const { rows: roles } = await w.admin.query<{ rolname: string }>(
      "SELECT rolname FROM pg_roles WHERE rolname LIKE 'north\\_star\\_%' AND rolname<>'north_star_customer' OR rolname='postgres'",
    );
    const client = await w.customer.connect();
    try {
      // It can change this itself, so nothing rests on it.
      await client.query('SET default_transaction_read_only=off');
      for (const sql of [
        ...roles.map(({ rolname }) => `SET ROLE "${rolname}"`),
        'SELECT pg_advisory_lock(1)',
        'SELECT pg_advisory_xact_lock(1)',
        `SELECT FROM north_star_module."${table(JOB).physicalTableName}"`,
        'SELECT FROM platform.outside_accesses',
        'SELECT FROM platform.outside_sessions',
        'SELECT FROM platform.outside_doors',
        'SELECT FROM platform.contact_accounts',
        `SELECT platform.outside_records('${door}','x',NULL)`,
        `SELECT platform.outside_record('${door}','x','${a.id}')`,
        `SELECT platform.customer_session_start('${a.credential}')`,
        "SELECT platform.customer_session_seen('x')",
        "SELECT platform.customer_session_end('x')",
        'SELECT platform.outside_sessions_end()',
        `SELECT north_star_internal.outside_window('${a.door}','x',NULL,NULL,'customer','x')`,
        `SELECT north_star_internal.outside_read('${w.scope.tenantId}','${w.scope.environmentId}','${w.west}','{}',NULL,NULL,true,NULL)`,
        'CREATE TEMP TABLE mine (a integer)',
        'SELECT lo_create(0)',
        "SET temp_file_limit='1GB'",
        'ALTER ROLE north_star_customer CONNECTION LIMIT 60',
        'CREATE TABLE platform.mine (a integer)',
      ])
        assert.match(
          await outcomeOf(client.query(sql)),
          /^(?:permission denied|must be|only roles)/u,
          sql,
        );
    } finally {
      client.release(true);
    }
    // Nor may a visitor ask what a customer may.
    assert.match(
      await outcomeOf(
        w.visitor.query(
          `SELECT platform.customer_record('${a.door}','x','${JOBS}','${a.id}')`,
        ),
      ),
      /^permission denied/u,
    );
  },
);

customerTest(
  'six connections, and the job ends those of customers that stand open too long',
  async () => {
    const { connection } = await database;
    const user = 'north_star_customer';
    const clients = Array.from({ length: 7 }, () => {
      const client = new pg.Client({ ...connection, user });
      client.on('error', () => undefined);
      return client;
    });
    const worker = new pg.Pool({
      ...connection,
      user: 'north_star_workflow_worker',
      max: 1,
    });
    try {
      const came = [];
      for (const client of clients)
        came.push(await outcomeOf(client.connect()));
      assert.deepEqual(came, [
        ...Array.from({ length: 6 }, () => 'ok'),
        `too many connections for role "${user}"`,
      ]);
      const [busy] = clients;
      await busy!.query('SET statement_timeout=0');
      const working = outcomeOf(busy!.query('SELECT pg_sleep(60)'));
      assert.equal(await endOutsideSessions(worker), 0);
      await pause(5_300);
      assert.equal(await endOutsideSessions(worker), 1);
      assert.notEqual(await working, 'ok');
    } finally {
      await worker.end();
      await Promise.all(
        clients.map((client) => client.end().catch(() => undefined)),
      );
    }
  },
);
