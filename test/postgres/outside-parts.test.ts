// postgres-suite: postgres-215 (estimate 60 s)
/**
 * OUTSIDE-1, the pictures and the lines together (migrations `outside_lines`
 * and `outside_pictures`): one view with fields, a picture, lines and linked
 * records at once, read on the visitor's own login. The shop is made up.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import type { Json } from '../helpers/outside-door-world.js';
import {
  CHARGE,
  CURRENCY,
  HOURS,
  JOB_NAME,
  KIND,
  makeLineTables,
  NONE,
  NUMBER,
  OF_JOB,
  PLACE_NAME,
  RATE,
  USED,
  VIEW,
  WHERE,
  words,
  type OneRecord,
} from '../helpers/outside-lines-world.js';
import {
  ALL_OF_IT,
  ALL_VIEW,
  JOB_AT,
  MACHINE_AT,
  partColumn,
  partShop,
  partsWorld,
  partTable,
  RESULT,
  type PartsWorld,
} from '../helpers/outside-parts-world.js';
import { photo } from '../helpers/made-pictures.js';
import {
  JOB,
  MACHINE,
  NAME,
  PLACE,
  SIZE,
} from '../helpers/outside-visitor-world.js';
import {
  type EphemeralPostgres,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { TASK } from '../helpers/role-reads-fixture.js';

let database: Promise<EphemeralPostgres>;
let finish: () => void = () => undefined;
let finished: Promise<void> = Promise.resolve();
before(() => {
  database = new Promise((resolve, reject) => {
    finished = withEphemeralPostgres('outside-parts', async (opened) => {
      const client = await opened.pool.connect();
      try {
        const all = await loadMigrations('db/migrations');
        const at = all.findIndex(({ name }) =>
          name.endsWith('_outside_visitor.sql'),
        );
        await runMigrations(client, all.slice(0, at));
        await makeLineTables(client, partShop);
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
const partsTest = (name: string, run: (w: PartsWorld) => Promise<void>) =>
  test(name, async () => {
    const { pool, connection } = await database;
    const w = await partsWorld(pool, connection);
    try {
      await run(w);
    } finally {
      for (const who of [w.ana, w.ben]) await w.close(who).catch(() => false);
      await w.end();
    }
  });

type Rows = Json[];
/** The page with everything alone, so that no other page needs a right. */
const alone = (change?: (of: Json) => void): Json => {
  const of = structuredClone(partShop.design);
  of.outsidePages = (of.outsidePages as Rows).filter(
    ({ title }) => title === 'Everything we did',
  );
  change?.(of);
  return of;
};
const goesLive = async (w: PartsWorld, change?: (of: Json) => void) => {
  await w.live(alone(change));
  await w.worker();
};
const viewOf = (of: Json) =>
  (of.outsideViews as Rows).find(({ title }) => title === ALL_OF_IT)!;
const picture = photo(80, 60);
const MARKS = [{ field: RESULT.name, label: 'Result' }];
const LARGE = 'northstar.app:option.custom_machines_size_large';
const REPAIR = 'northstar.app:option.custom_jobs_lines_kind_repair';

interface Whole extends OneRecord {
  readonly pictures?: readonly unknown[];
}
/** One job with a machine, a picture and two tasks. */
const made = async (w: PartsWorld) => {
  const machine = await w.add(MACHINE, {
    [NAME]: 'Digger',
    [SIZE]: LARGE,
    [MACHINE_AT]: 'Yard 3, Northtown',
  });
  const place = await w.add(PLACE, { [PLACE_NAME]: 'Yard' });
  const id = await w.job({
    [OF_JOB]: machine,
    [CURRENCY]: 'USD',
    [JOB_AT]: '1 Test Street, Northtown',
  });
  await w.task(id, 'Dig', {
    [USED]: machine,
    [WHERE]: place,
    [RATE]: '45.5',
    [CHARGE]: '9.9',
    [KIND]: REPAIR,
    [HOURS]: '7.25',
  });
  await w.task(id, 'Posts');
  await w.put('job', id, picture);
  return { machine, place, id };
};
const seenBy = async (w: PartsWorld, door: string, id: string) =>
  (await w.one(door, id, undefined, ALL_VIEW)) as Whole | null;
const smallOf = (w: PartsWorld, door: string, id: string) =>
  w.small(door, id, ALL_VIEW, RESULT.name);
const leftOut = async (w: PartsWorld, why: string) =>
  (await w.shown())!
    .door!.leftOut.filter((one) => one.why === why)
    .map(({ label }) => label)
    .sort();
/** A right to files, or one of the application. */
const filesRight = (w: PartsWorld, held: boolean) =>
  w.policy(
    `UPDATE platform.current_policy_permission_grants SET revoked_at=CASE WHEN $3 THEN NULL ELSE now() END
      WHERE (tenant_id,environment_id)=($1,$2) AND permission_id='northstar.documents:permission.view'`,
    held,
  );

partsTest(
  'one view gives its fields, a picture, lines and what both link to, and an owner reads all of it',
  async (w) => {
    await goesLive(w);
    const { terms } = await w.desk.review(w.ana, w.west, await w.prepare());
    const [said] = (terms as { targets: Record<string, string>[] }).targets;
    assert.equal(
      said!.records,
      '“All of it” shows of Jobs, in the stages Done: Site, Name, Result (the picture, as a small copy without place and device), ' +
        'from the linked record: Machine · Stands at, Machine · Name, Machine · Size (Large, Small), ' +
        'and the lines of each record, “Tasks”, with Charge, Kind (Paint, Repair), Rate, What, from the linked record: Place · Name, Used machine · Name. ' +
        '“Site” is an address. Everybody who opens the page can read it. ' +
        '“Machine · Stands at” is an address. Everybody who opens the page can read it. ' +
        'A linked record is shown there also when it is not on the site itself',
    );
    assert.match(
      said!.whatTheYesDoesNotCover!,
      /which picture stands on a record/u,
    );
    const door = await w.open();
    const { id, machine, place } = await made(w);
    await w.make();
    assert.deepEqual((await w.shown())!.door!.leftOut, []);
    const seen = (await seenBy(w, door, id))!;
    const fields = [
      { kind: 'text', label: 'Name', value: 'Fence' },
      { kind: 'text', label: 'Site', value: '1 Test Street, Northtown' },
      { kind: 'text', label: 'Machine · Name', value: 'Digger' },
      { kind: 'enum', label: 'Machine · Size', value: 'Large' },
      {
        kind: 'text',
        label: 'Machine · Stands at',
        value: 'Yard 3, Northtown',
      },
    ];
    assert.deepEqual(seen, {
      id,
      fields,
      pictures: MARKS,
      lines: {
        label: 'Tasks',
        more: false,
        lines: [
          {
            fields: [
              { kind: 'text', label: 'What', value: 'Dig' },
              { kind: 'text', label: 'Used machine · Name', value: 'Digger' },
              { kind: 'exactDecimal', label: 'Rate', value: '45.50' },
              {
                kind: 'exactDecimal',
                label: 'Charge',
                value: '9.90',
                unit: 'USD',
              },
              { kind: 'enum', label: 'Kind', value: 'Repair' },
              { kind: 'text', label: 'Place · Name', value: 'Yard' },
            ],
          },
          {
            fields: [
              { kind: 'text', label: 'What', value: 'Posts' },
              { label: 'Used machine · Name', notAvailable: true },
              { kind: 'exactDecimal', label: 'Rate', value: null },
              { kind: 'exactDecimal', label: 'Charge', value: null },
              { kind: 'enum', label: 'Kind', value: null },
              { label: 'Place · Name', notAvailable: true },
            ],
          },
        ],
      },
    });
    for (const one of [machine, place])
      assert.ok(!JSON.stringify(seen).includes(one));
    assert.deepEqual(await w.records(door, ALL_VIEW), {
      more: false,
      records: [{ id, fields, pictures: MARKS }],
    });
    assert.ok(await smallOf(w, door, id));
    // By a view of the same record that shows no picture there is none.
    await w.live(partShop.design);
    await w.worker();
    const again = await w.open(w.ben);
    assert.ok(await smallOf(w, again, id));
    assert.ok(!('pictures' in (await w.one(again, id))!));
    assert.equal(await w.small(again, id, VIEW, RESULT.name), null);
  },
);

partsTest(
  'a picture is read without the lines and the linked records of its view',
  async (w) => {
    await goesLive(w);
    const door = await w.open();
    const { id } = await made(w);
    await w.make();
    const holding = await w.admin.connect();
    try {
      await holding.query('BEGIN');
      for (const local of [TASK, MACHINE, PLACE])
        await holding.query(
          `LOCK TABLE north_star_module."${partTable(local).physicalTableName}" IN ACCESS EXCLUSIVE MODE`,
        );
      // The record itself would wait for them, and is given up.
      assert.ok(await smallOf(w, door, id));
      await assert.rejects(seenBy(w, door, id), /outside\.failed 55P03/u);
    } finally {
      await holding.query('ROLLBACK');
      holding.release();
    }
  },
);

partsTest(
  'the right to files takes the page off, a right of the lines or of a link that part alone',
  async (w) => {
    await goesLive(w);
    const door = await w.open();
    const { id } = await made(w);
    await w.make();
    const whole = (await seenBy(w, door, id))!;
    for (const [local, less] of [
      [TASK, { lines: undefined, own: whole.fields.length }],
      [MACHINE, { lines: whole.lines!.lines[0]!.fields.length - 1, own: 2 }],
      [
        'price_list',
        {
          lines: whole.lines!.lines[0]!.fields.length - 2,
          own: whole.fields.length,
        },
      ],
    ] as const) {
      await w.right(local, false);
      const seen = (await seenBy(w, door, id))!;
      assert.deepEqual(
        {
          lines: seen.lines?.lines[0]!.fields.length,
          own: seen.fields.length,
        },
        less,
        local,
      );
      // The picture stays, on the record and by its own question.
      assert.deepEqual(seen.pictures, MARKS, local);
      assert.ok(await smallOf(w, door, id), local);
      assert.ok((await leftOut(w, 'right')).length > 0, local);
      await w.right(local, true);
      assert.deepEqual(await seenBy(w, door, id), whole, local);
    }
    await filesRight(w, false);
    const { state, reason } = await w.door(door);
    assert.deepEqual([state, reason], ['suspended', 'right']);
    assert.equal(await seenBy(w, door, id), null);
    assert.equal(await smallOf(w, door, id), null);
    // And it does not open again by itself.
    await filesRight(w, true);
    assert.equal(await seenBy(w, door, id), null);
  },
);

partsTest(
  'each part has a digest of its own: one that changes waits, and the others stay',
  async (w) => {
    await goesLive(w);
    const door = await w.open();
    const { id } = await made(w);
    await w.make();
    const whole = (await seenBy(w, door, id))!;
    const parts = (one: Whole) => [
      ...one.fields.map(({ label }) => label),
      ...(one.pictures ?? []).map(() => 'Result'),
      ...(one.lines?.lines[0]!.fields ?? []).map(({ label }) => label),
    ];
    const named = (section: string, fieldId: string) => (of: Json) => {
      const one = (of[section] as Rows).find((f) => f.fieldId === fieldId)!;
      one.label = `${String(one.label)} now`;
    };
    for (const [gone, change] of [
      ['Site', named('fields', JOB_AT)],
      ['Machine · Stands at', named('fields', MACHINE_AT)],
      ['Result', named('documentFields', RESULT.fieldId)],
      ['Rate', named('fields', RATE)],
      ['Place · Name', named('fields', PLACE_NAME)],
    ] as const) {
      await goesLive(w, change);
      await w.make();
      assert.deepEqual(
        parts((await seenBy(w, door, id))!),
        parts(whole).filter((label) => label !== gone),
        gone,
      );
      assert.equal((await leftOut(w, 'waits')).length, 1, gone);
      assert.equal((await smallOf(w, door, id)) === null, gone === 'Result');
      // As it was signed, it goes out again.
      await goesLive(w);
      await w.make();
      assert.deepEqual(await seenBy(w, door, id), whole, gone);
    }
    // The lines dropped are struck, and the picture beside them stays.
    await goesLive(w, (of) => {
      const view = viewOf(of);
      view.parts = (view.parts as Rows).filter(({ kind }) => kind !== 'lines');
    });
    await goesLive(w);
    const { lines, ...rest } = whole;
    assert.ok(lines);
    assert.deepEqual(await seenBy(w, door, id), rest);
    assert.ok(await smallOf(w, door, id));
  },
);

partsTest(
  'an address that looks like an internal ID is left out, as every text is',
  async (w) => {
    await goesLive(w);
    const door = await w.open();
    const { id, machine } = await made(w);
    await w.set(JOB, id, `"${partColumn(JOB, JOB_AT)}"='shop.north:gate'`);
    await w.set(
      MACHINE,
      machine,
      `"${partColumn(MACHINE, MACHINE_AT)}"='${randomUUID()}'`,
    );
    assert.deepEqual(
      (await seenBy(w, door, id))!.fields
        .filter((one) => 'value' in one)
        .map(({ label }) => label),
      ['Name', 'Machine · Name', 'Machine · Size'],
    );
  },
);

partsTest(
  'what stays off because the signer lacks a right is said before the yes, and is not signed',
  async (w) => {
    await goesLive(w);
    const door = await w.prepare();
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
    assert.equal(whole.off, undefined);
    await w.right('price_list', false);
    const less = await read();
    assert.equal(
      less.off,
      'Stays off with this yes, for you may not read it now: Charge in “Tasks”, Rate in “Tasks”. It is shown when you may. This is not part of what you sign.',
    );
    assert.deepEqual(less.terms, whole.terms);
    assert.equal(less.counted, whole.counted);
    // Of lines that stay off, not each of their fields.
    await w.right(TASK, false);
    assert.match(String((await read()).off), /: Tasks in “All of it”\. It/u);
    await w.right(TASK, true);
    // Also while the records cannot be counted.
    const holding = await w.admin.connect();
    try {
      await holding.query('BEGIN');
      await holding.query(
        `LOCK TABLE north_star_module."${partTable(JOB).physicalTableName}" IN ACCESS EXCLUSIVE MODE`,
      );
      const held = await read();
      assert.match(String(held.counted), /is not known now/u);
      assert.equal(held.off, less.off);
    } finally {
      await holding.query('ROLLBACK');
      holding.release();
    }
    // And after the yes it is as was said.
    await w.apply(await w.issue(w.ana, door));
    assert.deepEqual(await leftOut(w, 'right'), ['Charge', 'Rate']);
    await w.right('price_list', true);
    assert.deepEqual(await leftOut(w, 'right'), []);
  },
);

partsTest(
  'one visit asks each right once, however many parts rest on it',
  async (w) => {
    await goesLive(w);
    const door = await w.open();
    const client = await w.admin.connect();
    try {
      await client.query("BEGIN; SET LOCAL track_functions='all'");
      const { rows } = await client.query<{
        parts: number;
        rights: number;
        asked: number;
      }>(
        `WITH x AS (SELECT north_star_internal.outside_out(d) AS goes, p.asks FROM platform.outside_doors d JOIN platform.outside_plans p USING (door_id) WHERE door_id=$1)
       SELECT (SELECT count(*)::integer FROM x, jsonb_object_keys(x.goes)) AS parts,
         (SELECT count(DISTINCT n)::integer FROM x, jsonb_each(x.asks) i, jsonb_array_elements(i.value) n) AS rights, 0 AS asked`,
        [door],
      );
      const { rows: calls } = await client.query<{ asked: number }>(
        "SELECT calls::integer AS asked FROM pg_stat_xact_user_functions WHERE funcname='outside_held'",
      );
      assert.ok(rows[0]!.parts > 15);
      assert.ok(rows[0]!.rights > 3);
      assert.equal(calls[0]!.asked, rows[0]!.rights);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  },
);

partsTest(
  'a page of 24 with marks and linked records, and a hundred lines beside a picture',
  async (w) => {
    await goesLive(w);
    const door = await w.open();
    const { id, machine } = await made(w);
    for (let n = 3; n <= 100; n += 1)
      await w.task(id, `Task ${String(n)}`, { [NUMBER]: n, [USED]: machine });
    const others: string[] = [];
    for (let n = 1; n < 25; n += 1) {
      const next = await w.job({
        [JOB_NAME]: `Job ${String(n)}`,
        [OF_JOB]: machine,
      });
      if (n % 2) await w.put('job', next, picture);
      others.push(next);
    }
    await w.make();
    const page = (await w.records(door, ALL_VIEW)) as unknown as {
      records: Whole[];
      more: boolean;
    };
    assert.deepEqual([page.records.length, page.more], [24, true]);
    for (const one of page.records) {
      const at = others.indexOf(one.id);
      assert.deepEqual(one.pictures, at % 2 === 1 ? [] : MARKS);
      assert.equal(words(one.fields)['Machine · Name'], 'Digger');
      assert.equal(one.lines, undefined);
    }
    const { lines, pictures } = (await seenBy(w, door, id))!;
    assert.deepEqual([lines!.lines.length, lines!.more], [100, false]);
    assert.deepEqual(pictures, MARKS);
    assert.equal(
      words(lines!.lines[99]!.fields)['Used machine · Name'],
      'Digger',
    );
    assert.equal(words(lines!.lines[1]!.fields)['Place · Name'], NONE);
    const timed = async (read: () => Promise<unknown>) => {
      const all: number[] = [];
      for (let n = 0; n < 9; n += 1) {
        const from = performance.now();
        assert.ok(await read());
        all.push(performance.now() - from);
      }
      return Math.round(all.sort((a, b) => a - b)[4]!);
    };
    const times = {
      page: await timed(() => w.records(door, ALL_VIEW)),
      record: await timed(() => seenBy(w, door, id)),
      picture: await timed(() => smallOf(w, door, id)),
    };
    console.log(`half under, ms: ${JSON.stringify(times)}`);
    assert.ok(Object.values(times).every((ms) => ms < 1_000));
  },
);
