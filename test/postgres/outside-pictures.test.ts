// postgres-suite: postgres-850 (estimate 60 s)
/**
 * OUTSIDE-1, the pictures (migration `outside_pictures`): which small copies
 * the staff worker makes and takes away, and what the login for people outside
 * gets of them. On made-up record types, two companies and two tenants.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import test, { after, before } from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { outsidePictureLooks } from '../../packages/postgres-provider/src/outside-pictures.js';
import {
  alike,
  BLUE,
  fields,
  GREEN,
  GREY,
  looked,
  photo,
  png,
  RED,
  SECRETS,
} from '../helpers/made-pictures.js';
import { outcomeOf, type Json } from '../helpers/outside-door-world.js';
import {
  lookedRound,
  picturesWorld,
  pictureShop,
  PICTURES,
  WITH,
  type Marked,
  type PicturesWorld,
} from '../helpers/outside-pictures-world.js';
import {
  columnOf,
  DONE,
  JOB,
  MACHINE,
  makeRecordTables,
  NAME,
  OPEN,
  PLACE,
  SITE,
  STAGE,
  storedType,
} from '../helpers/outside-visitor-world.js';
import { field } from '../helpers/role-reads-fixture.js';
import {
  type EphemeralPostgres,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

let database: Promise<EphemeralPostgres>;
let finish: () => void = () => undefined;
let finished: Promise<void> = Promise.resolve();
before(() => {
  database = new Promise((resolve, reject) => {
    finished = withEphemeralPostgres('outside-pictures', async (opened) => {
      const client = await opened.pool.connect();
      try {
        const all = await loadMigrations('db/migrations');
        const at = all.findIndex(({ name }) =>
          name.endsWith('_outside_visitor.sql'),
        );
        await runMigrations(client, all.slice(0, at));
        await makeRecordTables(client);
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
const pictureTest = (name: string, run: (w: PicturesWorld) => Promise<void>) =>
  test(name, async () => {
    const { pool, connection } = await database;
    const w = await picturesWorld(pool, connection);
    try {
      await run(w);
    } finally {
      // What stays open would be made again for every test that follows.
      for (const who of [w.ana, w.ben])
        for (const company of [w.west, w.east])
          await w.close(who, company).catch(() => undefined);
      await w.end();
    }
  });
const plain = (red: number) =>
  photo(80, 60, {
    points: fields(80, 60, [[red, 0, 0], GREEN, BLUE, GREY]),
  });
const marks = [{ field: PICTURES.machine.name, label: 'Site picture' }];
const place = (local: string) => field(`${PLACE}_${local}`);
const job = (w: PicturesWorld, stage: string) =>
  w.add(JOB, { [field(`${JOB}_name`)]: 'Roof', [STAGE]: stage });

pictureTest(
  'a visitor gets the small copy, upright and with nothing the phone wrote, and reads only that it is there',
  async (w) => {
    const door = await w.open();
    const id = await w.machine();
    const bare = await w.machine({ [NAME]: 'Pump' });
    const original = photo(1200, 900, { turn: 6 });
    await w.put('machine', id, original);
    // Until the worker has been there its place is empty.
    assert.equal(await w.small(door, id), null);
    const seen = async (one: string) =>
      ((await w.record(door, one, WITH.machines)) as Marked | null)?.pictures;
    assert.deepEqual(await seen(id), []);
    await w.make();
    const copy = (await w.small(door, id))!;
    for (const secret of Object.values(SECRETS)) {
      assert.ok(original.includes(secret), secret);
      assert.ok(!copy.includes(secret), `${secret} went along`);
    }
    const { width, height, at } = looked(copy);
    assert.deepEqual([width, height], [600, 800]);
    assert.ok(alike(at(0.25, 0.25), BLUE), 'it lies on its side');
    assert.ok(alike(at(0.75, 0.25), RED));
    // Of a record it says that, and nothing else of the picture.
    const answer = (await w.records(door, WITH.machines))!;
    assert.deepEqual(
      answer.records.map((one) => [one.id, (one as Marked).pictures]).sort(),
      [
        [id, marks],
        [bare, []],
      ].sort(),
    );
    assert.deepEqual(await seen(id), marks);
    assert.doesNotMatch(
      JSON.stringify(answer),
      /IMG_|workshop|image\/|[0-9a-f]{64}|nsm_|northstar/u,
    );
    // By a stage, and of a type that all companies share.
    const done = await job(w, DONE);
    const yard = await w.add(PLACE, {
      [place('name')]: 'Yard',
      [place('open_to_visitors')]: true,
    });
    await w.put('job', done, plain(1));
    await w.put(
      'place',
      yard,
      png({ width: 1, height: 1, rows: Buffer.from([0, 9, 9, 9]) }),
    );
    await w.make();
    assert.ok(await w.small(door, done, WITH.jobs, PICTURES.job.name));
    assert.ok(await w.small(door, yard, WITH.places, PICTURES.place.name));
    // One transaction that writes nothing is enough.
    const client = await w.visitor.connect();
    try {
      await client.query('BEGIN READ ONLY');
      assert.ok(
        await w.small(door, id, WITH.machines, PICTURES.machine.name, client),
      );
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  },
);

pictureTest(
  'whatever is not shown is answered with the same: nothing',
  async (w) => {
    const door = await w.open();
    const prepared = await w.prepare(w.ben, w.east);
    const id = await w.machine();
    const other = await w.machine({}, w.east);
    const hidden = await w.machine({ [SITE]: false });
    await w.put('machine', id, plain(1));
    await w.put('inside', id, plain(2));
    await w.put('machine', other, plain(3), { scope: w.east });
    await w.put('machine', hidden, plain(4));
    await w.make();
    assert.ok(await w.small(door, id));
    // Also if a copy were there that nobody should have made.
    await w.admin.query(
      `INSERT INTO platform.outside_pictures (tenant_id, environment_id, company_id, record_id, field_id, original, copy)
       SELECT v.tenant_id, v.environment_id, $1, v.record_id, v.field_id, v.digest, (SELECT copy FROM platform.outside_pictures WHERE record_id = $2)
         FROM platform.document_versions v WHERE v.record_id = ANY($3) AND (v.record_id <> $2 OR v.field_id = $4)`,
      [w.west, id, [id, hidden], PICTURES.inside.name],
    );
    const { machine, inside } = PICTURES;
    for (const [what, ...[of, record, view, wanted]] of [
      ['a field that no view shows', door, id, WITH.machines, inside.name],
      ['a view of that record without it', door, id, WITH.bare, machine.name],
      ['a field that is no picture', door, id, WITH.machines, NAME],
      ['its ID in the design', door, id, WITH.machines, machine.fieldId],
      ['a field nobody made', door, id, WITH.machines, 'none'],
      ['no field', door, id, WITH.machines, null],
      ['a record that is not shown', door, hidden, WITH.machines, machine.name],
      ['one of another company', door, other, WITH.machines, machine.name],
      ['a guessed record', door, randomUUID(), WITH.machines, machine.name],
      ['no record', door, null, WITH.machines, machine.name],
      ['a guessed door', randomUUID(), id, WITH.machines, machine.name],
      ['no door', null, id, WITH.machines, machine.name],
      ['a view nobody made', door, id, 'none', machine.name],
      ['no view', door, id, null, machine.name],
      ['a door nobody signed', prepared, other, WITH.machines, machine.name],
    ] as const)
      assert.equal(await w.small(of, record, view, wanted), null, what);
    // The view without it does not say that there is one.
    assert.ok(!('pictures' in (await w.record(door, id, WITH.bare))!));
    await w.close();
    assert.equal(await w.small(door, id), null);
  },
);

pictureTest(
  'a picture that changes goes out no more from that commit on, also before the new one is made',
  async (w) => {
    const door = await w.open();
    const id = await w.machine();
    const first = await w.put('machine', id, plain(10));
    await w.make();
    const old = (await w.small(door, id))!;
    // A second one beside it: nobody has said which one is meant.
    const second = await w.put('machine', id, plain(200));
    assert.equal(await w.small(door, id), null);
    await w.takeOff(first);
    assert.equal(await w.small(door, id), null, 'the old one still goes out');
    assert.deepEqual(
      ((await w.record(door, id, WITH.machines)) as Marked).pictures,
      [],
    );
    await w.make();
    const now = (await w.small(door, id))!;
    assert.ok(alike(looked(now).at(0.25, 0.25), [200, 0, 0]));
    assert.notDeepEqual(now, old);
    assert.equal((await w.kept()).length, 1, 'the old copy is still kept');
    // Taken off: gone at once, and its copy with the next look.
    await w.takeOff(second);
    assert.equal(await w.small(door, id), null);
    await w.make();
    assert.deepEqual(await w.kept(), []);
    // Its first picture comes back, and is made again.
    await w.takeOff(first, false);
    assert.equal(await w.small(door, id), null);
    await w.make();
    assert.deepEqual(await w.small(door, id), old);
  },
);

pictureTest(
  'a record that is archived, merged, not shown any more or out of its stage gives none, and its copy goes',
  async (w) => {
    const door = await w.open();
    const archived = await w.machine();
    const without = await w.machine();
    const done = await job(w, DONE);
    const never = await job(w, OPEN);
    await w.put('machine', archived, plain(1));
    await w.put('machine', without, plain(2));
    await w.put('job', done, plain(3));
    await w.put('job', never, plain(4));
    await w.make();
    const ofJob = (id: string) =>
      w.small(door, id, WITH.jobs, PICTURES.job.name);
    assert.ok(await w.small(door, archived));
    assert.ok(await w.small(door, without));
    assert.ok(await ofJob(done));
    // None is made of a record that no view shows.
    assert.equal((await w.kept()).length, 3);
    // As an archive leaves it, and a merge the record that goes.
    await w.change(MACHINE, archived, 'archived_at=now(), revision=revision+1');
    assert.equal(await w.small(door, archived), null);
    await w.change(MACHINE, without, `"${columnOf(MACHINE, SITE)}"=false`);
    assert.equal(await w.small(door, without), null);
    await w.change(JOB, done, `"${columnOf(JOB, STAGE)}"='${OPEN}'`);
    assert.equal(await ofJob(done), null);
    assert.equal((await w.kept()).length, 3);
    await w.make();
    assert.deepEqual(await w.kept(), []);
  },
);

pictureTest(
  'the company and the tenant are those of the door, never another’s',
  async (w) => {
    const { pool, connection } = await database;
    const other = await picturesWorld(pool, connection);
    try {
      const west = await w.open();
      const east = await w.open(w.ben, w.east);
      const theirs = await other.open();
      const ids = {
        west: await w.machine(),
        east: await w.machine({}, w.east),
        theirs: await other.machine(),
      };
      // The same picture in each, and the same company ID in another tenant.
      await w.put('machine', ids.west, plain(7));
      await w.put('machine', ids.east, plain(7), { scope: w.east });
      await other.put('machine', ids.theirs, plain(7));
      const twin = await other.machine({}, w.west);
      await other.put('machine', twin, plain(7), { scope: w.west });
      const yard = await w.add(PLACE, {
        [place('name')]: 'Yard',
        [place('open_to_visitors')]: true,
      });
      await w.put('place', yard, plain(8));
      await w.make();
      for (const [name, door] of Object.entries({ west, east, theirs }))
        for (const [of, id] of Object.entries({ ...ids, twin }))
          assert.equal(
            (await w.small(door, id)) !== null,
            of === name,
            `${name}: ${of}`,
          );
      // What all companies share is of both, and of no other tenant.
      assert.deepEqual(
        await Promise.all(
          [west, east, theirs].map(
            async (door) =>
              (await w.small(door, yard, WITH.places, PICTURES.place.name)) !==
              null,
          ),
        ),
        [true, true, false],
      );
      assert.equal((await w.kept()).length, 4);
      assert.equal((await other.kept()).length, 1);
      // A file of one company that stands on a record of the other goes out by
      // neither, and no copy is made of it.
      const strayed = await w.machine({}, w.east);
      await w.put('machine', strayed, plain(9), { scope: w.west });
      const alsoStrayed = await w.machine();
      await w.put('machine', alsoStrayed, plain(9), { scope: w.east });
      await w.make();
      assert.equal((await w.kept()).length, 4);
      const { rows } = await pool.query<{ digest: string }>(
        'SELECT digest FROM platform.document_versions WHERE record_id = $1',
        [strayed],
      );
      for (const id of [strayed, alsoStrayed])
        for (const [door, company] of [
          [west, w.west],
          [east, w.east],
        ] as const) {
          await pool.query(
            `INSERT INTO platform.outside_pictures (tenant_id, environment_id, company_id, record_id, field_id, original, copy)
             SELECT tenant_id, environment_id, $1, $2, field_id, $3, copy FROM platform.outside_pictures WHERE record_id = $4`,
            [company, id, rows[0]!.digest, ids.west],
          );
          assert.equal(
            await w.small(door, id),
            null,
            `${id === strayed ? 'strayed' : 'also strayed'} ${door === west ? 'west' : 'east'}`,
          );
        }
    } finally {
      await other.close();
      await other.end();
    }
  },
);

/** Runs `meanwhile` while a read stands at the table of the machines: the door
 * was asked, and neither record nor copy was read yet. */
async function duringARead<T>(
  w: PicturesWorld,
  read: () => Promise<T>,
  meanwhile: () => Promise<unknown>,
): Promise<T> {
  const holding = await w.admin.connect();
  try {
    await holding.query('BEGIN');
    await holding.query(
      `LOCK TABLE north_star_module."${storedType(MACHINE).physicalTableName}" IN ACCESS EXCLUSIVE MODE`,
    );
    const reading = read();
    for (let tries = 0; ; tries += 1) {
      const { rowCount } = await w.admin.query(
        "SELECT FROM pg_stat_activity WHERE wait_event_type='Lock' AND usename='north_star_visitor'",
      );
      if (rowCount) break;
      assert.ok(tries < 100, 'the read never came to the table');
      await pause(20);
    }
    await meanwhile();
    await holding.query('COMMIT');
    return await reading;
  } finally {
    await holding.query('ROLLBACK');
    holding.release();
  }
}

pictureTest(
  'a door that is closed while a picture is read gives none',
  async (w) => {
    const door = await w.open();
    const id = await w.machine();
    await w.put('machine', id, plain(1));
    await w.make();
    const client = await w.visitor.connect();
    const read = () =>
      w.small(door, id, WITH.machines, PICTURES.machine.name, client);
    try {
      await client.query("SET lock_timeout='20s'; SET statement_timeout='20s'");
      // The same wait, and nobody closes.
      assert.ok(await duringARead(w, read, async () => undefined));
      for (const level of ['REPEATABLE READ', 'SERIALIZABLE']) {
        await client.query(`BEGIN ISOLATION LEVEL ${level}`);
        assert.equal(
          await outcomeOf(read()),
          'outside.requiresReadCommitted',
          level,
        );
        await client.query('ROLLBACK');
      }
      assert.equal(
        (await duringARead(w, read, () => w.close())) === null,
        true,
        'given after the door was closed',
      );
    } finally {
      client.release(true);
    }
    // All of a closed door goes with the next look.
    assert.equal((await w.kept()).length, 1);
    await w.make();
    assert.deepEqual(await w.kept(), []);
  },
);

/** The shop with its view of machines without their picture, or with another
 * name for that field. */
const changed = (change: (of: Json) => void) => {
  const copy = structuredClone(pictureShop.design);
  change(copy);
  return copy;
};
const without = changed((of) => {
  const view = (of.outsideViews as Json[]).find(
    ({ viewId }) => viewId === WITH.machines,
  )!;
  view.parts = (view.parts as Json[]).filter(({ kind }) => kind !== 'picture');
});

pictureTest(
  'a design that shows less shows none at once, and what comes back or was never signed waits for a yes',
  async (w) => {
    const door = await w.open();
    const id = await w.machine();
    await w.put('machine', id, plain(1));
    await w.make();
    assert.ok(await w.small(door, id));
    // Dark until it is checked, and what was made is kept for that minute.
    await w.live(without);
    assert.equal(await w.small(door, id), null);
    await w.make();
    assert.equal((await w.kept()).length, 1);
    await w.worker();
    assert.ok(await w.record(door, id, WITH.machines));
    assert.equal(await w.small(door, id), null);
    await w.make();
    assert.deepEqual(await w.kept(), []);
    // It comes back: struck, so it waits.
    await w.live(pictureShop.design);
    await w.worker();
    await w.make();
    assert.equal(await w.small(door, id), null);
    assert.deepEqual(
      (await w.shown())!.door!.leftOut.map(({ label, why }) => [label, why]),
      [['Site picture', 'waits']],
    );
    assert.deepEqual(await w.kept(), []);
    const again = await w.open();
    await w.make();
    assert.ok(await w.small(again, id));
    // What a files field takes is part of what is signed.
    await w.live(
      changed((of) => {
        (of.documentCategories as Json[]).find(
          ({ fieldId }) => fieldId === PICTURES.machine.fieldId,
        )!.label = 'Anything';
      }),
    );
    await w.worker();
    assert.equal(await w.small(again, id), null);
  },
);

pictureTest(
  'a page signed before pictures could be signed shows none until a new yes',
  async (w) => {
    // As a worker of before noted it: without the files a field takes.
    const before = async () => {
      await w.admin.query(
        'ALTER TABLE platform.outside_notes DISABLE TRIGGER outside_notes_fixed',
      );
      try {
        await w.policy(
          `UPDATE platform.outside_notes n SET note = jsonb_set(note, '{everyone}', (SELECT jsonb_object_agg(i.key, i.value - 'files' - CASE i.value->>'kind' WHEN 'picture' THEN 'needs' ELSE '' END)
             FROM jsonb_each(note->'everyone') i)) WHERE (n.tenant_id, n.environment_id) = ($1, $2)`,
        );
      } finally {
        await w.admin.query(
          'ALTER TABLE platform.outside_notes ENABLE TRIGGER outside_notes_fixed',
        );
      }
    };
    await before();
    const door = await w.open();
    const id = await w.machine();
    await w.put('machine', id, plain(1));
    await w.make();
    const why = async () => [
      ...new Set((await w.shown())!.door!.leftOut.map((one) => one.why)),
    ];
    assert.deepEqual(await why(), ['later']);
    assert.ok(await w.record(door, id, WITH.machines));
    assert.equal(await w.small(door, id), null);
    assert.deepEqual(await w.kept(), []);
    // The next design is noted as today, and it still waits for the owner.
    await w.live(pictureShop.design);
    await w.worker();
    await w.make();
    assert.deepEqual(await why(), ['waits']);
    assert.equal(await w.small(door, id), null);
    const next = await w.open();
    await w.make();
    assert.ok(await w.small(next, id));
  },
);

pictureTest(
  'the owner reads that a picture goes out and sees the copy before the yes, and nobody outside does',
  async (w) => {
    const id = await w.machine();
    await w.put('machine', id, plain(1));
    // Nobody has asked for a door.
    await w.make();
    assert.deepEqual(await w.kept(), []);
    const door = await w.prepare();
    await w.make();
    assert.equal((await w.kept()).length, 1);
    assert.equal(await w.small(door, id), null);
    const { terms } = await w.desk.review(w.ana, w.west, door);
    const [said] = (terms as { targets: Record<string, string>[] }).targets;
    assert.match(
      said!.records!,
      /“With pictures” shows of Machines, where Show on the site says yes: [^;]*Site picture \(the picture, as a small copy without place and device\)/u,
    );
    assert.equal(
      said!.whatTheYesDoesNotCover,
      'what people and the company’s own code write, which picture stands on a record, the order of parts, the look, by which of the shown fields people order, narrow or search them, whether people may keep them in a basket, and the company’s name at the head of the page. A change of these is seen at once, without another yes',
    );
    await w.apply(await w.issue(w.ana, door));
    assert.ok(await w.small(door, id));
    // Who opened it may open files; that right gone, the door is suspended.
    await w.policy(
      "UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE (tenant_id,environment_id,permission_id)=($1,$2,'northstar.documents:permission.download')",
    );
    assert.deepEqual(
      [(await w.door(door)).state, (await w.door(door)).reason],
      ['suspended', 'right'],
    );
    assert.equal(await w.small(door, id), null);
  },
);

pictureTest(
  'a yes that is not given within the hour keeps no copies',
  async (w) => {
    const id = await w.machine();
    await w.put('machine', id, plain(1));
    const door = await w.prepare();
    await w.make();
    assert.equal((await w.kept()).length, 1);
    const guard = (does: string) =>
      w.admin.query(
        `ALTER TABLE platform.outside_doors ${does} TRIGGER outside_door_only_ends`,
      );
    await guard('DISABLE');
    try {
      await w.admin.query(
        "UPDATE platform.outside_doors SET prepared_at = prepared_at - interval '61 minutes' WHERE door_id = $1",
        [door],
      );
    } finally {
      await guard('ENABLE');
    }
    await w.make();
    assert.deepEqual(await w.kept(), []);
  },
);

pictureTest(
  'a hostile file gives a reason and no copy, and never holds up the others',
  async (w) => {
    const door = await w.open();
    const good = await w.machine();
    const bad = {
      large: png({
        width: 8_000,
        height: 4_000,
        depth: 1,
        color: 0,
        rows: Buffer.alloc(4_000 * 1_001),
      }),
      broken: Buffer.concat([
        Buffer.from([255, 216, 255, 224]),
        Buffer.from('a file that says it is a JPEG and is not'),
      ]),
      kind: png({
        width: 2,
        height: 1,
        interlaced: true,
        rows: Buffer.alloc(7),
      }),
    };
    assert.ok(bad.large.length < 10_000);
    const ids = new Map<string, string>();
    for (const [why, bytes] of Object.entries(bad)) {
      const id = await w.machine();
      ids.set(id, why);
      await w.put('machine', id, bytes);
    }
    await w.put('machine', good, plain(1));
    await w.make();
    assert.ok(await w.small(door, good));
    for (const { record, why } of await w.kept())
      assert.equal(why, ids.get(record) ?? null);
    assert.equal((await w.kept()).length, 4);
    for (const id of ids.keys()) {
      assert.equal(await w.small(door, id), null);
      assert.deepEqual(
        ((await w.record(door, id, WITH.machines)) as Marked).pictures,
        [],
      );
    }
    // It is not tried again.
    let tried = 0;
    const again = outsidePictureLooks(w.cleaner, async () => {
      tried += 1;
      return { why: 'kind' };
    });
    await lookedRound(w.admin, again);
    assert.equal(tried, 0);
  },
);

/** Looks until one finds something to do: each takes one field of one door. */
const toWork = async (look: ReturnType<typeof outsidePictureLooks>) => {
  for (let n = 0; n < 6; n += 1) {
    const one = await look();
    if (one.busy || one.broke !== undefined) return one;
  }
  return assert.fail('there was nothing to do');
};

pictureTest(
  'a worker that is killed in the middle leaves nothing, and the next one makes it',
  async (w) => {
    const door = await w.open();
    // What the tests before left is gone first.
    await w.make();
    const id = await w.machine();
    await w.put('machine', id, plain(1));
    const { rows: login } = await w.cleaner.query<{ pid: number }>(
      'SELECT pg_backend_pid() AS pid',
    );
    let state: string | undefined;
    const alter = `ALTER TABLE north_star_module."${storedType(MACHINE).physicalTableName}"`;
    const { broke } = await toWork(
      outsidePictureLooks(w.cleaner, async (bytes) => {
        assert.deepEqual(bytes, plain(1));
        // No transaction stands open while the points are worked on, so a change
        // of the design comes to the table of the records.
        state = (
          await w.admin.query<{ state: string }>(
            'SELECT state FROM pg_stat_activity WHERE pid=$1',
            [login[0]!.pid],
          )
        ).rows[0]!.state;
        await w.admin.query(
          `BEGIN; SET LOCAL lock_timeout = '50ms'; ${alter} ADD COLUMN made_later text; ${alter} DROP COLUMN made_later; COMMIT`,
        );
        throw new Error('killed');
      }),
    );
    assert.equal(broke, 'killed');
    assert.equal(state, 'idle');
    assert.deepEqual(await w.kept(), []);
    assert.equal(await w.small(door, id), null);
    // What is not to be shown any more when it is ready is not kept.
    const { busy } = await toWork(
      outsidePictureLooks(w.cleaner, async () => {
        await w.change(MACHINE, id, `"${columnOf(MACHINE, SITE)}"=false`);
        return { why: 'broken' };
      }),
    );
    assert.equal(busy, true);
    assert.deepEqual(await w.kept(), []);
    await w.change(MACHINE, id, `"${columnOf(MACHINE, SITE)}"=true`);
    await w.make();
    assert.ok(await w.small(door, id));
  },
);

pictureTest(
  'no login reads or writes the copies itself, and the worker can keep only what is due',
  async (w) => {
    const door = await w.open();
    const id = await w.machine();
    const hidden = await w.machine({ [SITE]: false });
    await w.put('machine', id, plain(1));
    await w.put('machine', hidden, plain(2));
    const { rows } = await w.admin.query<{ who: string }>(
      `SELECT DISTINCT a.grantee::regrole::text AS who FROM pg_class c, aclexplode(c.relacl) a
        WHERE c.oid = 'platform.outside_pictures'::regclass AND a.grantee <> c.relowner`,
    );
    assert.deepEqual(rows, []);
    const { rows: held } = await w.admin.query(
      `SELECT relrowsecurity, relforcerowsecurity, (SELECT count(*)::integer FROM pg_policy WHERE polrelid = c.oid) AS policies
         FROM pg_class c WHERE c.oid = 'platform.outside_pictures'::regclass`,
    );
    assert.deepEqual(held, [
      { relrowsecurity: true, relforcerowsecurity: true, policies: 0 },
    ]);
    const { rows: may } = await w.admin.query<{ one: string }>(
      `SELECT r.rolname || ' ' || p.proname AS one FROM pg_proc p CROSS JOIN pg_roles r
        WHERE p.pronamespace IN ('platform'::regnamespace, 'north_star_internal'::regnamespace) AND NOT r.rolsuper
          AND (p.proname LIKE 'outside\\_picture%' OR p.proname IN ('outside_which','outside_originals','outside_copies','outside_customers_in','customer_picture'))
          AND r.rolname LIKE 'north\\_star\\_%' AND has_function_privilege(r.oid, p.oid, 'EXECUTE') ORDER BY 1`,
    );
    assert.deepEqual(
      may.map(({ one }) => one),
      [
        'north_star_customer customer_picture',
        'north_star_outside_reader outside_which',
        'north_star_runtime outside_picture_preview',
        'north_star_visitor outside_picture',
        // It cannot sign in; it holds what the visitor's login holds (outside_visitor).
        'north_star_visitor_sessions customer_picture',
        'north_star_visitor_sessions outside_picture',
        'north_star_workflow_worker outside_picture_due',
        'north_star_workflow_worker outside_picture_gone',
        'north_star_workflow_worker outside_picture_keep',
      ],
    );
    // Only pictures of shown records are given, one at a time.
    const { rows: due } = await w.cleaner.query<Record<string, unknown>>(
      'SELECT * FROM platform.outside_picture_due($1,$2,NULL)',
      [door, PICTURES.machine.fieldId],
    );
    assert.deepEqual(
      due.map(({ record }) => record),
      [id],
    );
    const keep = async (
      copy: Buffer | null,
      why: string | null,
      other: Record<string, unknown> = {},
    ) => {
      const one = { ...due[0]!, ...other };
      return (
        await w.cleaner.query<{ kept: boolean }>(
          'SELECT platform.outside_picture_keep($1,$2,$3,$4,$5,$6) AS kept',
          [one.door, one.record, one.field, one.original, copy, why],
        )
      ).rows[0]!.kept;
    };
    // Only that very picture: this door, record, field and original.
    const east = await w.open(w.ben, w.east);
    const digest = async (record: string) =>
      (
        await w.admin.query<{ digest: string }>(
          'SELECT digest FROM platform.document_versions WHERE record_id=$1',
          [record],
        )
      ).rows[0]!.digest;
    for (const [what, other] of Object.entries({
      'the shown picture on another record': { record: hidden },
      'a record that is not shown': {
        record: hidden,
        original: await digest(hidden),
      },
      'a door of another company': { door: east },
      'a door that is not there': { door: randomUUID() },
      'another original': { original: await digest(hidden) },
      'another field': { field: PICTURES.inside.fieldId },
      'no record': { record: null },
      'no original': { original: null },
    }))
      assert.equal(await keep(null, 'kind', other), false, what);
    // Not the file itself, nor one with a note of a camera, nor nothing.
    for (const [copy, why] of [
      [plain(1), null],
      [Buffer.from('<svg/>'), null],
      [null, null],
      [null, 'because'],
    ] as const)
      assert.match(
        await outcomeOf(keep(copy, why)),
        /violates check constraint/u,
      );
    assert.deepEqual(await w.kept(), []);
    assert.equal(await w.small(door, id), null);
  },
);

/** What a look for missing pictures answers, asked as the worker asks it. */
interface Turn {
  readonly door: string;
  readonly on_field: string | null;
  readonly on_after: string | null;
  readonly next_door: string | null;
  readonly failed: string | null;
  readonly record: string | null;
}
const turnOf = async (
  w: PicturesWorld,
  door: string | null,
  wanted: string | null = null,
  after: string | null = null,
) =>
  (
    await w.cleaner.query<Turn>(
      'SELECT * FROM platform.outside_picture_due($1,$2,$3)',
      [door, wanted, after],
    )
  ).rows;

pictureTest(
  'whatever place is handed in, only pictures that a door shows are given',
  async (w) => {
    const { pool, connection } = await database;
    const other = await picturesWorld(pool, connection);
    try {
      const west = await w.open();
      const closed = await other.open();
      const shown = await w.machine();
      await w.put('machine', shown, plain(1));
      // Not shown, in a field nobody shows, and of a door that is closed.
      const hidden = await w.machine({ [SITE]: false });
      await w.put('machine', hidden, plain(2));
      await w.put('inside', shown, plain(3));
      const theirs = await other.machine();
      await other.put('machine', theirs, plain(4));
      await other.close();
      // Of a company without a door, and nobody signed this one.
      const east = await w.machine({}, w.east);
      await w.put('machine', east, plain(5), { scope: w.east });
      const given = new Set<string>();
      const before = (id: string) =>
        id.slice(0, -1) + (id.endsWith('0') ? '0' : '1');
      for (const door of [west, closed, randomUUID(), null])
        for (const wanted of [
          PICTURES.machine.fieldId,
          PICTURES.inside.fieldId,
          NAME,
          'zzz',
          '',
          null,
        ])
          for (const after of [
            ...[shown, hidden, theirs, east].map(before),
            '00000000-0000-0000-0000-000000000000',
            'ffffffff-ffff-ffff-ffff-ffffffffffff',
            null,
          ])
            for (const { door: of, record } of await turnOf(
              w,
              door,
              wanted,
              after,
            )) {
              assert.equal(of, west);
              if (record) given.add(record);
            }
      assert.deepEqual([...given], [shown], 'a picture no door shows is given');
      // And of the copies, only those go that nobody may see.
      await w.make();
      const [kept] = await w.kept();
      assert.equal(kept!.record, shown);
      for (const [tenant, company, after] of [
        [w.scope.tenantId, w.west, null],
        [w.scope.tenantId, w.west, shown],
        [other.scope.tenantId, other.west, shown],
        [null, null, null],
      ])
        await w.cleaner.query(
          'SELECT * FROM platform.outside_picture_gone($1,$2,$3,$4)',
          [tenant, w.scope.environmentId, company, after],
        );
      assert.deepEqual(await w.kept(), [kept]);
    } finally {
      await other.end();
    }
  },
);

/** Machines with a picture each, all at once. */
const manyMachines = async (
  w: PicturesWorld,
  count: number,
  company = w.west,
) => {
  const first = await w.machine({}, company);
  const link = await w.put('machine', first, plain(1), { scope: company });
  const table = `north_star_module."${storedType(MACHINE).physicalTableName}"`;
  await w.admin.query(
    `INSERT INTO ${table} (tenant_id, environment_id, legal_entity_id, record_id, "${columnOf(MACHINE, NAME)}", "${columnOf(MACHINE, SITE)}")
     SELECT tenant_id, environment_id, legal_entity_id, gen_random_uuid(), 'Digger', true FROM ${table}, generate_series(2, $2::integer) WHERE record_id = $1`,
    [first, count],
  );
  await w.admin.query(
    `INSERT INTO platform.document_versions (tenant_id, environment_id, link_id, version_id, upload_id, owner_scope, digest, entity_id,
       record_id, record_revision, field_id, category_id, retention_class, file_name, actor_id, release_id, scan_policy_version)
     SELECT v.tenant_id, v.environment_id, gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), v.owner_scope, v.digest, v.entity_id,
       m.record_id, 1, v.field_id, v.category_id, v.retention_class, v.file_name, v.actor_id, v.release_id, v.scan_policy_version
       FROM platform.document_versions v JOIN ${table} m ON (m.tenant_id, m.legal_entity_id) = (v.tenant_id, $2)
      WHERE v.link_id = $1 AND m.record_id <> v.record_id`,
    [link, company],
  );
};

pictureTest(
  'a look has a ceiling, a small door does not wait behind a big one, and every copy is come to',
  async (w) => {
    const big = await w.open();
    const small = await w.open(w.ben, w.east);
    await manyMachines(w, 1_200);
    const id = await w.machine({}, w.east);
    await w.put('machine', id, plain(2), { scope: w.east });
    // At most ten are handed over, and the door goes on after 500 files.
    const looks = await turnOf(w, big, PICTURES.machine.fieldId);
    assert.equal(looks.length, 10, 'pictures of one look');
    const { rows: at } = await w.admin.query<{ record: string }>(
      `SELECT record_id AS record FROM platform.document_versions WHERE (tenant_id, field_id) = ($1, $2) ORDER BY record_id OFFSET 499 LIMIT 1`,
      [w.scope.tenantId, PICTURES.machine.fieldId],
    );
    assert.equal(looks[0]!.on_after, at[0]!.record, 'files of one look');
    // The small one has its picture while the big one has hundreds to go: two
    // doors in turn, one field before this one and 1,201 files of all companies.
    const doors = new Set<string>();
    const look = outsidePictureLooks(w.cleaner, async () => ({ why: 'kind' }));
    for (let n = 0; n < 2 * 4; n += 1) await look();
    assert.ok((await w.kept()).length < 100);
    assert.ok((await w.kept()).some(({ record }) => record === id));
    for (let door: string | null = null, n = 0; n < 2; n += 1) {
      const [one]: Turn[] = await turnOf(w, door);
      doors.add(one!.door);
      door = one!.next_door;
    }
    assert.deepEqual([...doors].sort(), [big, small].sort());
    // All of them there, then the door closed: 500 at most go with each look.
    await w.admin.query(
      `INSERT INTO platform.outside_pictures (tenant_id, environment_id, company_id, record_id, field_id, original, why)
       SELECT tenant_id, environment_id, $2, record_id, field_id, digest, 'kind' FROM platform.document_versions
        WHERE (tenant_id, owner_scope) = ($1, $2::uuid::text) ON CONFLICT DO NOTHING`,
      [w.scope.tenantId, w.west],
    );
    await w.make();
    assert.equal((await w.kept()).length, 1_201);
    await w.close();
    const left = [(await w.kept()).length];
    const taker = outsidePictureLooks(w.cleaner, async () => ({ why: 'kind' }));
    while (left.at(-1)! > 1 && left.length < 12) {
      await taker();
      const now = (await w.kept()).length;
      if (now !== left.at(-1)) left.push(now);
    }
    assert.deepEqual(left, [1_201, 701, 201, 1], 'copies of one look');
  },
);

pictureTest(
  'a door that cannot be asked is told once by its number, wherever it stands, and the others have their pictures',
  async (w) => {
    const { pool, connection } = await database;
    const worlds = [
      w,
      await picturesWorld(pool, connection),
      await picturesWorld(pool, connection),
    ];
    // The plan of one door names a table that is not there.
    const table = async (door: string, from: string, to: string) => {
      const plans = 'ALTER TABLE platform.outside_plans';
      await pool.query(`${plans} DISABLE TRIGGER outside_plan_reads`);
      try {
        const { rowCount } = await pool.query(
          'UPDATE platform.outside_plans SET reads = replace(reads::text, $2, $3)::jsonb WHERE door_id = $1',
          [door, from, to],
        );
        assert.equal(rowCount, 1);
      } finally {
        await pool.query(`${plans} ENABLE TRIGGER outside_plan_reads`);
      }
    };
    const real = storedType(MACHINE).physicalTableName;
    try {
      const doors: { world: PicturesWorld; door: string }[] = [];
      for (const world of worlds)
        doors.push({ world, door: await world.open() });
      doors.sort((one, two) => (one.door < two.door ? -1 : 1));
      for (const [place, broken] of doors.entries()) {
        const what = ['first', 'in the middle', 'last'][place]!;
        // Each has a copy that must go and a picture that has none.
        const ids: string[] = [];
        for (const { world } of doors) {
          const gone = await world.machine();
          await world.put('machine', gone, plain(50 + place));
          await world.make();
          await world.change(
            MACHINE,
            gone,
            `"${columnOf(MACHINE, SITE)}"=false`,
          );
          const id = await world.machine();
          await world.put('machine', id, plain(100 + place));
          ids.push(id);
        }
        await table(broken.door, real, 'nsm_not_there');
        const told: unknown[] = [];
        const look = outsidePictureLooks(w.cleaner);
        // Three fields of three doors, twice.
        for (let n = 0; n < 18; n += 1) {
          const { failed, broke } = await look();
          assert.equal(broke, undefined, what);
          told.push(...failed);
        }
        // Once as pictures are looked for and once as copies are.
        const line = { door: broken.door, number: '42P01' };
        assert.deepEqual(told, [line, line], what);
        for (const [n, { world, door }] of doors.entries())
          assert.equal(
            (await world.small(door, ids[n]!).catch(() => null)) !== null,
            n !== place,
            `${what}: ${String(n)}`,
          );
        // The copy to go is gone but at the broken door, and only there is
        // none made; so each holds one more than the rounds before.
        assert.deepEqual(
          await Promise.all(
            doors.map(async ({ world }) => (await world.kept()).length),
          ),
          doors.map(() => place + 1),
          what,
        );
        // At its next turn it is asked again.
        await table(broken.door, 'nsm_not_there', real);
        await lookedRound(pool, look);
        for (const [n, { world, door }] of doors.entries())
          assert.ok(await world.small(door, ids[n]!), `${what}: again`);
      }
    } finally {
      for (const world of worlds.slice(1)) {
        await world.close();
        await world.end();
      }
    }
  },
);

pictureTest(
  'a look waits a second at most for a table that is being altered, and goes on when it is free',
  async (w) => {
    const door = await w.open();
    const id = await w.machine();
    await w.put('machine', id, plain(1));
    const look = outsidePictureLooks(w.cleaner);
    const holding = await w.admin.connect();
    try {
      await holding.query('BEGIN');
      await holding.query(
        `LOCK TABLE north_star_module."${storedType(MACHINE).physicalTableName}" IN ACCESS EXCLUSIVE MODE`,
      );
      const told: unknown[] = [];
      for (let n = 0; n < 6; n += 1) told.push(...(await look()).failed);
      assert.deepEqual(told, [{ door, number: '55P03' }]);
      assert.deepEqual(await w.kept(), []);
    } finally {
      await holding.query('ROLLBACK');
      holding.release();
    }
    await lookedRound(w.admin, look);
    assert.ok(await w.small(door, id));
  },
);
