// postgres-suite: postgres-611 (estimate 60 s)
/**
 * OUTSIDE-1, a guest's basket (migration `outside_guest`): what somebody without
 * a sign-in keeps, who can read and change it, when it is gone, and what the
 * login behind it may do; and the same from `staff site` over HTTPS. Hosts,
 * companies and record types are made up.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test, { after, before } from 'node:test';

import { sitePool, siteReader } from '../../apps/api/src/site-main.js';
import { registerOutsideGuestSweep } from '../../apps/api/src/staff-sweeps.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  emptyOutsideGuests,
  endOutsideSessions,
} from '../../packages/postgres-provider/src/outside-door.js';
import { LOGIN_RIGHTS } from '../helpers/login-rights.js';
import {
  guestUrl,
  guestWorld,
  linesOf,
  type GuestWorld,
} from '../helpers/outside-guest-world.js';
import { makeLineTables, OF_JOB } from '../helpers/outside-lines-world.js';
import {
  addressOf,
  DUE_VIEW,
  EAST,
  FIND,
  FIND_VIEW,
  siteShop,
  startedSite,
  WEST,
} from '../helpers/outside-site-world.js';
import { viewIdOf } from '../helpers/outside-fixture.js';
import {
  columnOf,
  MACHINE,
  NAME,
  PRICE,
} from '../helpers/outside-visitor-world.js';
import {
  type EphemeralPostgres,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

let database: Promise<EphemeralPostgres>;
let finish: () => void = () => undefined;
let finished: Promise<void> = Promise.resolve();
before(() => {
  database = new Promise((resolve, reject) => {
    finished = withEphemeralPostgres('outside-guest', async (opened) => {
      const client = await opened.pool.connect();
      try {
        const all = await loadMigrations('db/migrations');
        const at = all.findIndex(({ name }) =>
          name.endsWith('_outside_visitor.sql'),
        );
        await runMigrations(client, all.slice(0, at));
        await makeLineTables(client, siteShop);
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
const guestTest = (name: string, run: (w: GuestWorld) => Promise<void>) =>
  test(name, async () => {
    const { pool, connection } = await database;
    const w = await guestWorld(pool, connection);
    try {
      await run(w);
    } finally {
      for (const [who, company] of [
        [w.ana, w.west],
        [w.ben, w.east],
      ] as const)
        await w.close(who, company).catch(() => false);
      await w.end();
    }
  });
const { design } = siteShop;
/** All that the installer finds of guests of this world. */
const rowsOf = async (w: GuestWorld) =>
  (
    await w.admin.query<{
      key: boolean;
      emptied: boolean;
      lines: number | null;
    }>(
      `SELECT g.key_digest IS NOT NULL AS key, g.emptied_at IS NOT NULL AS emptied, jsonb_array_length(b.lines) AS lines
         FROM platform.outside_guests g LEFT JOIN platform.outside_begun b USING (tenant_id,environment_id,guest_id)
        WHERE g.tenant_id=$1 ORDER BY g.begun_at`,
      [w.scope.tenantId],
    )
  ).rows;

guestTest(
  'what somebody keeps is there tomorrow, is empty after thirty days, and the worker takes it away',
  async (w) => {
    await w.open();
    const digger = await w.machine();
    const saw = await w.machine({ [NAME]: 'Saw' });
    const key = await w.came(digger);
    assert.equal(await w.keep(key, saw), 'kept');
    const all = [
      [digger, 1, 'Digger'],
      [saw, 1, 'Saw'],
    ];
    assert.deepEqual(linesOf(await w.kept(key)), all);
    const seen = await w.kept(key);
    assert.ok(seen?.state === 'open' && seen.guest && !seen.again);
    assert.equal(seen.days, 30);
    // Each use begins the thirty days anew.
    for (let time = 0; time < 2; time += 1) {
      await w.lastUsed(key, '29 days 23 hours');
      assert.deepEqual(linesOf(await w.kept(key)), all);
    }
    assert.equal(await emptyOutsideGuests(w.admin), 0);
    // Over, whether or not the worker came by.
    await w.lastUsed(key, '30 days');
    const over = await w.kept(key);
    assert.ok(over?.state === 'open' && !over.guest && !over.again);
    assert.deepEqual(over.lines, []);
    assert.equal(await w.keep(key, saw), 'nobody');
    assert.deepEqual(await rowsOf(w), [
      { key: true, emptied: false, lines: 2 },
    ]);
    const young = await w.came(saw);
    assert.equal(await registerOutsideGuestSweep(w.admin).poll(), 1);
    assert.deepEqual(await rowsOf(w), [
      { key: false, emptied: true, lines: null },
      { key: true, emptied: false, lines: 1 },
    ]);
    assert.deepEqual(linesOf(await w.kept(young)), [[saw, 1, 'Saw']]);
    // The bare row, dates alone, goes after ninety.
    const age = (days: number) =>
      w.admin.query(
        `UPDATE platform.outside_guests SET last_visit=clock_timestamp()-make_interval(days => $2)
          WHERE tenant_id=$1 AND key_digest IS NULL`,
        [w.scope.tenantId, days],
      );
    await age(89);
    assert.equal(await emptyOutsideGuests(w.admin), 0);
    await age(90);
    assert.equal(await emptyOutsideGuests(w.admin), 1);
    assert.equal((await rowsOf(w)).length, 1);
  },
);

guestTest(
  'nobody reads, fills or empties the basket of another guest, nor with a key that somebody made up',
  async (w) => {
    await w.open();
    const digger = await w.machine();
    const saw = await w.machine({ [NAME]: 'Saw' });
    const [a, b] = [await w.came(digger), await w.came(saw)];
    assert.equal(await w.keep(b, saw, 3), 'kept');
    assert.deepEqual(linesOf(await w.kept(a)), [[digger, 1, 'Digger']]);
    // The line of the other is none of this one's.
    assert.equal(await w.keep(a, saw, 7), 'gone');
    await w.empty(a);
    assert.deepEqual(linesOf(await w.kept(a)), []);
    assert.deepEqual(linesOf(await w.kept(b)), [[saw, 3, 'Saw']]);
    for (const made of [
      randomBytes(32),
      b.subarray(0, 31),
      Buffer.alloc(0),
      Buffer.from(
        (
          await w.admin.query<{ key: Buffer }>(
            'SELECT key_digest AS key FROM platform.outside_guests WHERE key_digest=sha256($1)',
            [b],
          )
        ).rows[0]!.key,
      ),
    ]) {
      const none = await w.kept(made);
      assert.ok(none?.state === 'open' && !none.guest);
      assert.deepEqual(none.lines, []);
      assert.equal(await w.keep(made, digger), 'nobody');
      await w.empty(made);
    }
    assert.equal(await w.begin(digger, { key: Buffer.alloc(31) }), 'gone');
    assert.deepEqual(linesOf(await w.kept(b)), [[saw, 3, 'Saw']]);
  },
);

guestTest(
  'a key is good at the site of its own company alone, and a record of another company is kept nowhere',
  async (w) => {
    await w.open();
    await w.open(w.ben, w.east);
    const digger = await w.machine();
    const theirs = await w.machine({ [NAME]: 'Pump' }, w.east);
    const key = await w.came(digger);
    const there = await w.kept(key, EAST);
    assert.ok(there?.state === 'open' && !there.guest);
    assert.equal(there.name, 'Eastern Pumps');
    assert.deepEqual(there.lines, []);
    assert.equal(await w.keep(key, theirs, null, { host: EAST }), 'nobody');
    await w.empty(key, EAST);
    assert.equal(await w.keep(key, theirs), 'gone');
    assert.equal(await w.begin(theirs), 'gone');
    assert.deepEqual(linesOf(await w.kept(key)), [[digger, 1, 'Digger']]);
    assert.equal(await w.kept(key, 'nobody.harbour.test'), null);
    assert.equal(
      await w.begin(digger, { host: 'nobody.harbour.test' }),
      'none',
    );
  },
);

guestTest(
  'after a backup was put back every basket is ended, the visitor reads so, and the worker empties it',
  async (w) => {
    await w.open();
    const digger = await w.machine();
    const key = await w.came(digger);
    const old = w.number;
    const now = await w.restored();
    // Closed, until an owner opens it again.
    assert.deepEqual(await w.kept(key, WEST, now), {
      state: 'none',
      language: 'en',
    });
    await w.open();
    const seen = await w.kept(key, WEST, now);
    assert.ok(seen?.state === 'open' && !seen.guest && seen.again);
    assert.deepEqual(seen.lines, []);
    assert.equal(await w.keep(key, digger, null, { of: now }), 'nobody');
    // A process that still knows the old number is told nothing.
    assert.equal(await w.kept(key, WEST, old), null);
    assert.equal(await w.keep(key, digger, null, { of: old }), 'none');
    assert.equal(await w.begin(digger, { of: old }), 'none');
    assert.equal(await emptyOutsideGuests(w.admin), 1);
    assert.deepEqual(await rowsOf(w), [
      { key: false, emptied: true, lines: null },
    ]);
  },
);

guestTest(
  'only a record that is shown now, by a view that offers it, is kept, and without the installer’s word none is',
  async (w) => {
    const digger = await w.machine();
    assert.equal(await w.begin(digger), 'none');
    await w.open();
    const site = await w.site();
    assert.deepEqual(
      site?.state === 'open' && site.baskets,
      [DUE_VIEW, FIND_VIEW].sort(),
    );
    const hidden = await w.machine({
      'northstar.app:field.custom_machines_show_on_the_site': false,
    });
    for (const [record, view] of [
      [hidden, FIND_VIEW],
      [randomUUID(), FIND_VIEW],
      [null, FIND_VIEW],
      // Shown, and not offered; and a view that nobody has.
      [digger, viewIdOf(design, 'What we rent')],
      [digger, DUE_VIEW],
      [digger, 'nobody'],
    ] as const)
      assert.equal(await w.begin(record, { view }), 'gone', view);
    assert.deepEqual(await rowsOf(w), []);
    const job = await w.job({ [OF_JOB]: digger });
    const key = await w.came(digger);
    assert.equal(await w.keep(key, job, null, { view: DUE_VIEW }), 'kept');
    const both = await w.kept(key);
    assert.deepEqual(
      both?.state === 'open' && both.lines.map(({ alone }) => alone),
      [false, true],
    );
    // Not shown any more: the line says only that it is there, and can go.
    await w.change(MACHINE, digger, 'archived_at=now()');
    const [line] = linesOf(await w.kept(key))!;
    assert.deepEqual(line, [digger, 1, null]);
    assert.doesNotMatch(JSON.stringify(await w.kept(key)), /Digger/u);
    assert.equal(await w.keep(key, digger, 0), 'kept');
    assert.equal(linesOf(await w.kept(key))!.length, 1);
    // Without its own word: nothing is offered, kept or shown.
    await w.basketWord(false);
    const off = await w.site();
    assert.ok(off?.state === 'open' && off.baskets === undefined);
    assert.equal(await w.begin(job, { view: DUE_VIEW }), 'gone');
    assert.deepEqual(linesOf(await w.kept(key)), [[job, 1, null]]);
    // Closed: it tells nothing, and forgetting works all the same.
    await w.close(w.ana);
    assert.deepEqual(await w.kept(key), { state: 'none', language: 'en' });
    assert.equal(await w.keep(key, job, null, { view: DUE_VIEW }), 'none');
    await w.empty(key);
    assert.deepEqual(await rowsOf(w), [
      { key: false, emptied: true, lines: null },
    ]);
  },
);

guestTest(
  'a second press finds what the first one did, two at once both count, and fifty lines are the most',
  async (w) => {
    await w.open();
    const digger = await w.machine();
    const key = await w.came(digger);
    assert.equal(await w.keep(key, digger, 4), 'kept');
    for (let time = 0; time < 2; time += 1)
      assert.equal(await w.keep(key, digger), 'kept');
    assert.deepEqual(linesOf(await w.kept(key)), [[digger, 4, 'Digger']]);
    for (const many of [-1, 1_000])
      assert.equal(await w.keep(key, digger, many), 'gone');
    const more = [];
    for (let n = 0; n < 50; n += 1)
      more.push(await w.machine({ [NAME]: `Saw ${String(n)}` }));
    assert.deepEqual(
      await Promise.all([w.keep(key, more[0]!), w.keep(key, more[1]!)]),
      ['kept', 'kept'],
    );
    assert.equal(linesOf(await w.kept(key))!.length, 3);
    for (const one of more.slice(2, 49))
      assert.equal(await w.keep(key, one), 'kept');
    assert.equal(await w.keep(key, more[49]!), 'full');
    assert.equal(await w.keep(key, more[48]!), 'kept');
    const began = performance.now();
    assert.equal(linesOf(await w.kept(key))!.length, 50);
    const took = performance.now() - began;
    assert.ok(took < 1_500, `${String(took)} ms for fifty lines`);
    assert.equal(await w.keep(key, digger, 0), 'kept');
    assert.equal(await w.keep(key, digger, 0), 'kept');
    assert.equal(await w.keep(key, more[49]!), 'kept');
  },
);

guestTest(
  'a price that changed after it was kept is shown as it is now',
  async (w) => {
    await w.open();
    const digger = await w.machine({ [PRICE]: '120.50' });
    const key = await w.came(digger);
    const price = async () => {
      const kept = await w.kept(key);
      assert.ok(kept?.state === 'open' && kept.lines.length === 1);
      const said = kept.lines[0]!.fields!.map(({ value }) => String(value));
      return said.filter((value) => /^\d+(?:\.\d+)?$/u.test(value)).map(Number);
    };
    assert.deepEqual(await price(), [120.5]);
    await w.change(MACHINE, digger, `"${columnOf(MACHINE, PRICE)}"=99`);
    assert.deepEqual(await price(), [99]);
  },
);

/** One question of this guest that is done and not committed yet, and another
 * that comes in the middle of it; what the second one says. */
async function inTheMiddle<T>(
  w: GuestWorld,
  [call, values]: readonly [string, readonly unknown[]],
  second: () => Promise<T>,
): Promise<T> {
  const first = await w.guest.connect();
  try {
    await first.query('BEGIN');
    await first.query(`SELECT platform.${call}`, [...values]);
    const said = second();
    // Whatever it says is awaited below, also when the wait here fails.
    said.catch(() => undefined);
    const end = performance.now() + 900;
    for (let waits = false; !waits;) {
      assert.ok(performance.now() < end, 'the second one does not wait');
      const { rows } = await w.admin.query<{ waits: boolean }>(
        `SELECT EXISTS (SELECT FROM pg_stat_activity WHERE datname=current_database()
            AND usename='north_star_guest' AND wait_event_type='Lock') AS waits`,
      );
      waits = rows[0]!.waits;
    }
    await first.query('COMMIT');
    return await said;
  } finally {
    first.release(true);
  }
}
const keepCall = (w: GuestWorld, key: Buffer, record: string) =>
  [
    'guest_keep($1,$2,$3,$4,$5)',
    [WEST, w.number, key, FIND_VIEW, record],
  ] as const;

guestTest(
  'a press that comes while another of the same guest is not finished waits for it, and both count',
  async (w) => {
    await w.open();
    const key = await w.came(await w.machine());
    const [saw, pump] = [
      await w.machine({ [NAME]: 'Saw' }),
      await w.machine({ [NAME]: 'Pump' }),
    ];
    assert.equal(
      await inTheMiddle(w, keepCall(w, key, saw), () => w.keep(key, pump)),
      'kept',
    );
    assert.deepEqual(
      linesOf(await w.kept(key))!.map(([, , name]) => name),
      ['Digger', 'Saw', 'Pump'],
    );
  },
);

guestTest(
  'to be forgotten while a press is under way empties what that press kept, and a press after it finds nobody',
  async (w) => {
    await w.open();
    const digger = await w.machine();
    const saw = await w.machine({ [NAME]: 'Saw' });
    const nothing = { key: false, emptied: true, lines: null };
    const one = await w.came(digger);
    await inTheMiddle(w, keepCall(w, one, saw), () => w.empty(one));
    assert.deepEqual(await rowsOf(w), [nothing]);
    assert.equal(await w.keep(one, saw), 'nobody');
    const other = await w.came(digger);
    assert.equal(
      await inTheMiddle(w, ['guest_empty($1,$2)', [WEST, other]], () =>
        w.keep(other, saw),
      ),
      'nobody',
    );
    assert.deepEqual(await rowsOf(w), [nothing, nothing]);
  },
);

guestTest(
  'a company gets two thousand new guests a day, also of two who come at once, and the oldest baskets go when they take too much',
  async (w) => {
    await w.open();
    const digger = await w.machine();
    await w.admin.query(
      `INSERT INTO platform.outside_guests(tenant_id,environment_id,company_id,key_digest,restore_generation,begun_at)
       SELECT $1,$2,$3,sha256(uuid_send(gen_random_uuid())),$4,clock_timestamp()-interval '23 hours' FROM generate_series(1,1998)`,
      [w.scope.tenantId, w.scope.environmentId, w.west, w.number],
    );
    const old = await w.came(digger);
    // The last place of the day: one takes it and has not finished yet.
    const first = await w.guest.connect();
    try {
      await first.query('BEGIN');
      const { rows } = await first.query<{ said: string }>(
        'SELECT platform.guest_begin($1,$2,$3,$4,$5) AS said',
        [WEST, w.number, randomBytes(32), FIND_VIEW, digger],
      );
      assert.equal(rows[0]!.said, 'kept');
      const second = w.begin(digger);
      await new Promise((done) => setTimeout(done, 300));
      await first.query('COMMIT');
      assert.equal(await second, 'many');
    } finally {
      first.release();
    }
    assert.equal(await w.keep(old, digger, 2), 'kept');
    await w.admin.query(
      "UPDATE platform.outside_guests SET begun_at=begun_at-interval '2 hours' WHERE tenant_id=$1",
      [w.scope.tenantId],
    );
    const young = await w.came(digger);
    await w.lastUsed(old, '1 day');
    const sizes = await w.admin.query<{ bytes: number }>(
      'SELECT max(bytes) AS bytes FROM platform.outside_begun WHERE tenant_id=$1',
      [w.scope.tenantId],
    );
    // Room for two of three.
    await w.admin.query('SELECT platform.outside_guests_empty(500,$1)', [
      2 * sizes.rows[0]!.bytes,
    ]);
    assert.equal((await rowsOf(w)).filter(({ lines }) => lines).length, 2);
    assert.deepEqual(linesOf(await w.kept(old)), []);
    assert.equal(linesOf(await w.kept(young))!.length, 1);
  },
);

guestTest(
  'a guest is nobody of the company: its number stands in no other table, and says of a person what a number of nobody says',
  async (w) => {
    await w.open();
    const key = await w.came(await w.machine());
    const {
      rows: [guest],
    } = await w.admin.query<{ id: string }>(
      'SELECT guest_id AS id FROM platform.outside_guests WHERE key_digest=sha256($1)',
      [key],
    );
    const { rows: columns } = await w.admin.query<{ at: string; sql: string }>(
      `SELECT format('%I.%I',n.nspname,c.relname) AS at,
              format('SELECT count(*)::int AS n FROM %I.%I WHERE %s',n.nspname,c.relname,string_agg(format('%I=$1',a.attname),' OR ')) AS sql
         FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid
        WHERE c.relkind='r' AND n.nspname IN ('platform','north_star_internal') AND a.attnum>0 AND NOT a.attisdropped AND a.atttypid='uuid'::regtype
        GROUP BY 1,n.nspname,c.relname ORDER BY 1`,
    );
    assert.ok(columns.length > 100);
    const found: string[] = [];
    for (const { at, sql } of columns)
      if ((await w.admin.query<{ n: number }>(sql, [guest!.id])).rows[0]!.n)
        found.push(at);
    assert.deepEqual(found, [
      'platform.outside_begun',
      'platform.outside_guests',
    ]);
    // Each function that is told a person, by the name of what it is told: the
    // guest gets the very answer of somebody who is nobody.
    const { rows: calls } = await w.admin.query<{ name: string; sql: string }>(
      `SELECT p.oid::regprocedure::text AS name, format('SELECT to_jsonb(x) AS answer FROM %s(%s) x', p.oid::regproc, string_agg(
          CASE WHEN a.type='uuid'::regtype AND a.name IN ('t','tenant','target_tenant_id','p_tenant_id') THEN '$1'
               WHEN a.type='uuid'::regtype AND a.name IN ('e','environment','target_environment_id','p_environment_id') THEN '$2'
               WHEN a.type='uuid'::regtype AND a.name ~ '(^p$|principal|person|holder)' THEN '$3'
               WHEN a.type='uuid'::regtype AND a.name IN ('c','company') THEN '$4'
               ELSE 'NULL::'||format_type(a.type,NULL) END, ',' ORDER BY a.n)) AS sql
         FROM pg_proc p CROSS JOIN LATERAL (SELECT u.n, u.type, p.proargnames[u.n] AS name FROM unnest(p.proargtypes::oid[]) WITH ORDINALITY u(type,n)) a
        WHERE p.pronamespace IN ('platform'::regnamespace,'north_star_internal'::regnamespace) AND p.prokind='f'
          AND p.prorettype NOT IN ('trigger'::regtype,'event_trigger'::regtype)
        GROUP BY p.oid HAVING bool_or(a.type='uuid'::regtype AND a.name ~ '(^p$|principal|person|holder)') ORDER BY 1`,
    );
    assert.ok(calls.length > 20, String(calls.length));
    const nobody = randomUUID();
    const client = await w.admin.connect();
    const different: string[] = [];
    let answered = 0;
    try {
      for (const { name, sql } of calls) {
        const answers: string[] = [];
        for (const who of [guest!.id, nobody]) {
          await client.query('BEGIN');
          await client.query(
            `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
                    set_config('north_star.principal_id',$3,true),set_config('statement_timeout','5s',true)`,
            [w.scope.tenantId, w.scope.environmentId, who],
          );
          const given = [w.scope.tenantId, w.scope.environmentId, who, w.west];
          const used = [...sql.matchAll(/\$(\d)/gu)].map(([, n]) => Number(n));
          const order = [...new Set(used)].sort();
          const numbered = sql.replaceAll(
            /\$(\d)/gu,
            (_, n: string) => `$${String(order.indexOf(Number(n)) + 1)}::uuid`,
          );
          const answer = await client
            .query(
              numbered,
              order.map((n) => given[n - 1]),
            )
            .then(
              ({ rows }) => {
                answered += 1;
                return JSON.stringify(rows);
              },
              (error: Error) => error.message,
            );
          answers.push(answer.replaceAll(who, 'who'));
          await client.query('ROLLBACK');
        }
        if (answers[0] !== answers[1]) different.push(name);
      }
    } finally {
      client.release();
    }
    assert.ok(answered > 20, String(answered));
    assert.deepEqual(different, []);
  },
);

test('the login of guests may do what its closed list says and nothing else, and nobody else may keep or read a basket', async () => {
  const { pool } = await database;
  const { rows } = await pool.query<{ one: string }>(LOGIN_RIGHTS, [
    'north_star_guest',
  ]);
  const list = (
    await readFile('test/postgres/outside-guest-rights.txt', 'utf8')
  )
    .split('\n')
    .filter((line) => line && !line.startsWith('#'));
  assert.deepEqual(rows.map(({ one }) => one).sort(), [...list].sort());
  const { rows: role } = await pool.query(
    `SELECT rolconnlimit AS most, rolpassword AS password, rolsuper OR rolinherit OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication AS power,
            (SELECT count(*)::int FROM pg_auth_members m WHERE m.member=a.oid) AS groups,
            (SELECT count(*)::int FROM pg_shdepend d WHERE d.refobjid=a.oid AND d.deptype='o') AS owns
       FROM pg_authid a WHERE rolname='north_star_guest'`,
  );
  assert.deepEqual(role, [
    { most: 4, password: null, power: false, groups: 0, owns: 0 },
  ]);
  const { rows: open } = await pool.query(
    `SELECT r.rolname||' '||p.proname AS one FROM pg_roles r, pg_proc p WHERE NOT r.rolsuper
        AND (p.pronamespace='platform'::regnamespace AND (p.proname LIKE 'guest\\_%' OR p.proname='outside_guests_empty')
          OR p.pronamespace='north_star_internal'::regnamespace AND p.proname IN ('outside_guest_days','outside_plan_takes','outside_basket_place','outside_site_told','outside_guest_of','outside_keepable'))
        AND has_function_privilege(r.oid, p.oid, 'EXECUTE')
     UNION ALL SELECT r.rolname||' '||c.relname FROM pg_roles r, pg_class c WHERE NOT r.rolsuper AND r.rolname !~ '^pg_'
        AND c.oid IN ('platform.outside_guests'::regclass,'platform.outside_begun'::regclass)
        AND (has_any_column_privilege(r.oid, c.oid, 'SELECT,INSERT,UPDATE') OR has_table_privilege(r.oid, c.oid, 'DELETE,TRUNCATE')) ORDER BY 1`,
  );
  assert.deepEqual(
    open.map(({ one }: { one: string }) => one),
    [
      'north_star_guest guest_begin',
      'north_star_guest guest_empty',
      'north_star_guest guest_keep',
      'north_star_guest guest_kept',
      // It ends the sessions of that login by being in it (outside_visitor).
      'north_star_visitor_sessions guest_begin',
      'north_star_visitor_sessions guest_empty',
      'north_star_visitor_sessions guest_keep',
      'north_star_visitor_sessions guest_kept',
      'north_star_workflow_worker outside_guests_empty',
    ],
  );
  const { rows: forced } = await pool.query(
    "SELECT FROM pg_class WHERE oid IN ('platform.outside_guests'::regclass,'platform.outside_begun'::regclass) AND relrowsecurity AND relforcerowsecurity",
  );
  assert.equal(forced.length, 2);
});

guestTest(
  'the worker ends sessions of the login of guests that stand open too long',
  async (w) => {
    const client = await w.guest.connect();
    const ended = new Promise((done) => client.once('error', done));
    await client.query('BEGIN');
    await client.query("SET idle_in_transaction_session_timeout='5min'");
    await new Promise((done) => setTimeout(done, 10_500));
    assert.equal(await endOutsideSessions(w.admin), 1);
    await ended;
    client.release(true);
  },
);

guestTest(
  'the site keeps a basket by a key that stands in a cookie alone, only for a press on this very host',
  async (w) => {
    const { connection } = await database;
    await w.open();
    const digger = await w.machine();
    const site = await startedSite(connection, w.number, {
      settings: { SITE_GUEST_DATABASE_URL: guestUrl(connection) },
    });
    try {
      const at = `/${addressOf(design, FIND)}`;
      const page = await site.get(at);
      assert.match(page.text, /<a href="\/b\/">Basket<\/a>/u);
      assert.equal(page.headers['referrer-policy'], 'same-origin');
      const what = /name="what" value="([^"]+)"/u.exec(page.text)![1]!;
      const nobodys = await site.get('/b/');
      assert.match(nobodys.text, /Your basket is empty\./u);
      assert.equal(nobodys.headers['set-cookie'], undefined);
      // Another host of the same domain is one site for a browser; it names
      // itself. So does a page that hides where it comes from.
      for (const headers of [
        { origin: 'https://other.harbour.test', 'sec-fetch-site': 'same-site' },
        { origin: 'https://other.harbour.test' },
        { origin: 'null', 'sec-fetch-site': 'cross-site' },
        { 'sec-fetch-site': 'same-site' },
      ])
        for (const [path, form] of [
          ['/b/keep', { what }],
          ['/b/forget', {}],
        ] as const)
          assert.equal((await site.get(path, headers, form)).status, 404);
      assert.deepEqual(await rowsOf(w), []);
      // An address of a record is none of a press, and nothing else is read.
      const jobs = await w.job();
      const other = await site.get(`/${addressOf(design, 'When it is due')}`);
      const record = /href="\/r\/([^"]+)"/u.exec(other.text)![1]!;
      assert.ok(jobs);
      for (const form of [
        { what: record },
        { what: '' },
        {},
        { what, many: '1000' },
      ])
        assert.equal(
          (await site.get('/b/keep', {}, form as Record<string, string>))
            .status,
          404,
        );

      const kept = await site.get('/b/keep', {}, { what });
      assert.deepEqual([kept.status, kept.headers.location], [303, '/b/']);
      const [set] = kept.headers['set-cookie']!;
      assert.match(
        set!,
        /^__Host-basket=[\w-]{43}; Path=\/; Secure; HttpOnly; SameSite=Lax$/u,
      );
      const cookie = set!.split(';')[0]!;
      const key = Buffer.from(cookie.split('=')[1]!, 'base64url');
      assert.deepEqual(linesOf(await w.kept(key)), [[digger, 1, 'Digger']]);
      const basket = await site.get('/b/', { cookie });
      assert.equal(basket.status, 200);
      assert.match(basket.text, /<h3>Digger<\/h3>/u);
      assert.match(basket.text, /stays for 30 days/u);
      assert.match(basket.text, /Empty and forget me/u);
      assert.equal(basket.headers['cache-control'], 'no-store');
      assert.equal(
        basket.headers['set-cookie']![0],
        `${set!}; Max-Age=2592000`,
      );
      for (const said of [basket.text, page.text]) {
        assert.ok(!said.includes(cookie.split('=')[1]!));
        assert.ok(!said.includes(digger));
      }
      // Every other page is the same with a key and without.
      for (const path of [at, '/', `/r/${record}`, '/not-this-one'])
        assert.deepEqual(
          await site.get(path, { cookie }),
          await site.get(path),
          path,
        );
      await site.get('/b/keep', { cookie }, { what, many: '5' });
      assert.match((await site.get('/b/', { cookie })).text, /value="5"/u);

      const gone = await site.get('/b/forget', { cookie }, {});
      assert.match(gone.text, /we have forgotten it/u);
      assert.match(
        gone.headers['set-cookie']![0]!,
        /^__Host-basket=; .*Max-Age=0$/u,
      );
      assert.deepEqual(await rowsOf(w), [
        { key: false, emptied: true, lines: null },
      ]);
      const after = await site.get('/b/', { cookie });
      assert.match(after.text, /Your basket is empty\./u);
      assert.match(after.headers['set-cookie']![0]!, /Max-Age=0$/u);
    } finally {
      await site.stop();
    }
    // Without the login of guests nothing is offered and nothing kept.
    const bare = await startedSite(connection, w.number);
    try {
      const page = await bare.get(`/${addressOf(design, FIND)}`);
      assert.match(page.text, /Digger/u);
      assert.doesNotMatch(page.text, /Basket|\/b\//u);
      assert.equal((await bare.get('/b/')).status, 404);
    } finally {
      await bare.stop();
    }
  },
);

guestTest(
  'a press that the database refuses says that nothing was kept and holds the same press again',
  async (w) => {
    const { connection, pool } = await database;
    await w.open();
    const digger = await w.machine();
    const site = await startedSite(connection, w.number, {
      settings: { SITE_GUEST_DATABASE_URL: guestUrl(connection) },
    });
    const write = process.stderr.write.bind(process.stderr);
    const said: string[] = [];
    process.stderr.write = ((text: string) => {
      said.push(text);
      return true;
    }) as typeof process.stderr.write;
    try {
      const { text } = await site.get(`/${addressOf(design, FIND)}`);
      const what = /name="what" value="([^"]+)"/u.exec(text)![1]!;
      const [set] = (await site.get('/b/keep', {}, { what })).headers[
        'set-cookie'
      ]!;
      const cookie = set!.split(';')[0]!;
      const holding = await pool.connect();
      try {
        await holding.query('BEGIN');
        await holding.query('LOCK TABLE platform.outside_begun');
        const [change, forget, others] = await Promise.all([
          site.get('/b/keep', { cookie }, { what, many: '7' }),
          site.get('/b/forget', { cookie }, {}),
          site.get(`/${addressOf(design, FIND)}`),
        ]);
        assert.equal(others.status, 200);
        for (const one of [change, forget]) {
          assert.equal(one.status, 503);
          assert.match(one.text, /Nothing was kept or changed\./u);
          assert.equal(one.headers['set-cookie'], undefined);
          assert.equal(one.headers['cache-control'], 'no-store');
        }
        assert.match(change.text, /name="many" value="7"/u);
        assert.ok(change.text.includes(what));
        assert.match(forget.text, /action="\/b\/forget"/u);
      } finally {
        await holding.query('ROLLBACK');
        holding.release();
      }
      const key = Buffer.from(cookie.split('=')[1]!, 'base64url');
      assert.deepEqual(linesOf(await w.kept(key)), [[digger, 1, 'Digger']]);
      assert.match(said.join(''), /SITE_READ_FAILED \{"code":"\w{5}"\}/u);
      assert.ok(!said.join('').includes(cookie.split('=')[1]!));
    } finally {
      process.stderr.write = write;
      await site.stop();
    }
  },
);

guestTest(
  'the visitor’s login still writes nothing, and reads no basket',
  async (w) => {
    const { connection } = await database;
    await w.open();
    const pool = sitePool({ ...connection, user: 'north_star_visitor' });
    try {
      const reader = siteReader(
        pool,
        {
          origin: new URL(`https://${WEST}`),
          restoreNumber: w.number,
          proxies: new Set(),
        },
        () => 2_000,
      );
      assert.equal((await reader.site())?.state, 'open');
      for (const call of [
        'guest_kept($1,$2,$3)',
        'guest_begin($1,$2,$3,NULL,NULL)',
        'guest_keep($1,$2,$3,NULL,NULL)',
      ])
        await assert.rejects(
          pool.query(`SELECT platform.${call}`, [
            WEST,
            w.number,
            randomBytes(32),
          ]),
          { code: '42501' },
        );
    } finally {
      await pool.end();
    }
  },
);
