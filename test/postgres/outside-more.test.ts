// postgres-suite: postgres-197 (estimate 40 s)
/**
 * OUTSIDE-1, looking further (migration `outside_more`): more records, in an
 * order, narrowed and searched, by the visitor's own login. Only a value that
 * goes out orders, narrows or is found, so nothing of the answer tells what a
 * left-out value holds. Record types and companies are made up.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';

import { writeSiteHost } from '../../apps/api/src/site-host.js';
import type { PageAnswer } from '../../apps/api/src/site-pages.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import type { Json } from '../helpers/outside-door-world.js';
import { JOB_NAME, OF_JOB } from '../helpers/outside-lines-world.js';
import {
  ESTIMATE,
  HOUR,
  makeMoreTables,
  MIXED_LABELS,
  MIXED_VIEW,
  moreShop,
  moreWorld,
  ORDERED,
  PAGE_TITLE,
  sizeOf,
  withView,
  Z,
  ZIBBET,
  zibbetColumn,
  ZIBBETS,
  type MoreSeen,
  type MoreWorld,
} from '../helpers/outside-more-world.js';
import { addressOf, EAST, WEST } from '../helpers/outside-site-world.js';
import { NAME, VIEWS } from '../helpers/outside-visitor-world.js';
import {
  type EphemeralPostgres,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

let database: Promise<EphemeralPostgres>;
let finish: () => void = () => undefined;
let finished: Promise<void> = Promise.resolve();
before(() => {
  database = new Promise((resolve, reject) => {
    finished = withEphemeralPostgres('outside-more', async (opened) => {
      const client = await opened.pool.connect();
      try {
        const all = await loadMigrations('db/migrations');
        const at = all.findIndex(({ name }) =>
          name.endsWith('_outside_visitor.sql'),
        );
        await runMigrations(client, all.slice(0, at));
        await makeMoreTables(client);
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
const moreTest = (name: string, run: (w: MoreWorld) => Promise<void>) =>
  test(name, async () => {
    const { pool, connection } = await database;
    const w = await moreWorld(pool, connection);
    try {
      await run(w);
    } finally {
      await w.end();
    }
  });

type One = MoreSeen['records'][number];
const LABELS: Record<(typeof ORDERED)[number], string> = {
  name: 'Name',
  note: 'Note',
  count: 'Count',
  weight: 'Weight',
  rent: 'Rent',
  deposit: 'Deposit',
  since: 'Since',
  length: 'Length',
  due: 'Due back',
};
/** What people read of a value, or null where it is empty or left out. */
const told = (one: One, label: string) => {
  const { value = null, local } = one.fields.find((f) => f.label === label)!;
  return local ?? (value as string | null);
};
const LIKE_ID = 'shop.north:gate';
/** Forty that differ in all they can be ordered by, with twins, empty values
 * and values that do not go out. */
const forty = async (w: MoreWorld) => {
  const hidden: string[] = [];
  for (let n = 0; n < 40; n += 1) {
    const at = (n * 7) % 40;
    const out = n % 5 === 0;
    const id = await w.zibbet({
      [Z.name]: `Z${String(at % 13).padStart(2, '0')}`,
      [Z.note]: out
        ? `${LIKE_ID}${String(at)}`
        : at % 4
          ? `N${String(at % 9)}`
          : null,
      [Z.count]: at % 6 ? at % 8 : null,
      [Z.weight]: at % 7 ? String((at % 9) - 3.25) : null,
      [Z.rent]: at % 3 ? String((at % 11) * 10) : null,
      [Z.deposit]: at % 9 ? String((at % 12) + 5) : null,
      [Z.currency]: out ? 'q7x' : 'CAD',
      [Z.since]: at % 5 ? `2026-0${String((at % 8) + 1)}-11` : null,
      [Z.length]: at % 8 ? String((at % 10) + 0.5) : null,
      [Z.due]: at % 11 ? `2026-07-${String((at % 20) + 10)}T06:00:00Z` : null,
      [HOUR]:
        at % 11 && !out ? `2026-07-${String((at % 20) + 10)} 08:00:00` : null,
    });
    if (out) hidden.push(id);
  }
  await w.zibbet({ [Z.name]: 'A00 not shown', [Z.shown]: false });
  await w.zibbet({ [Z.name]: 'A00 of the east' }, w.east);
  return hidden;
};

moreTest(
  'every record is shown once, page after page, in the order of a shown field of every kind, up and down',
  async (w) => {
    const door = await w.open();
    await forty(w);
    for (const one of ORDERED)
      for (const direction of ['ascending', 'descending'] as const) {
        await w.live(
          withView((view) => ({
            ...view,
            order: { fieldId: Z[one], direction },
          })),
        );
        await w.worker();
        const what = `${one} ${direction}`;
        const seen = await w.walked(door);
        assert.equal(seen.length, 40, what);
        assert.equal(new Set(seen.map(({ id }) => id)).size, 40, what);
        const number = !['name', 'note', 'since', 'due'].includes(one);
        const down = direction === 'descending' ? -1 : 1;
        const compared = (a: One, b: One) => {
          const [x, y] = [a, b].map((r) => told(r, LABELS[one])) as [
            string | null,
            string | null,
          ];
          // Empty and left out stand together at the end, whichever way it goes,
          // and twins by the number of their record.
          if (x === null || y === null || x === y)
            return x === y ? (a.id < b.id ? -1 : 1) : x === null ? 1 : -1;
          return (number ? Number(x) - Number(y) : x < y ? -1 : 1) * down;
        };
        assert.deepEqual(
          seen.map(({ id }) => id),
          [...seen].sort(compared).map(({ id }) => id),
          what,
        );
        assert.ok(new Set(seen.map((r) => told(r, LABELS[one]))).size > 5);
      }
  },
);

moreTest(
  'the order of the records leaves the fields of a record in the order of the design, those of a linked record among them',
  async (w) => {
    const door = await w.open();
    for (const [name, estimate] of [
      ['Fence', 3],
      ['Gate', 1],
      ['Roof', 2],
    ] as const) {
      const machine = await w.machine({ [NAME]: `For ${name}` });
      await w.job({
        [JOB_NAME]: name,
        [ESTIMATE]: estimate,
        [OF_JOB]: machine,
      });
    }
    for (const [direction, names] of [
      [null, null],
      ['ascending', ['Gate', 'Roof', 'Fence']],
      ['descending', ['Fence', 'Roof', 'Gate']],
    ] as const) {
      await w.live(
        withView(
          (view) => ({
            ...view,
            ...(direction && { order: { fieldId: ESTIMATE, direction } }),
          }),
          MIXED_VIEW,
        ),
      );
      await w.worker();
      const { records } = (await w.page(door, null, null, MIXED_VIEW))!;
      assert.equal(records.length, 3);
      for (const { fields } of records) {
        assert.deepEqual(
          fields.map(({ label }) => label),
          MIXED_LABELS,
          String(direction),
        );
        assert.equal(fields[0]!.value, `For ${String(fields[1]!.value)}`);
      }
      if (names)
        assert.deepEqual(
          records.map(({ fields }) => fields[1]!.value),
          names,
        );
    }
  },
);

moreTest(
  'what a left-out value holds changes nothing of any answer: no order, no number, no next page and no find',
  async (w) => {
    const door = await w.open();
    const hidden = await forty(w);
    const set = async (values: Json) => {
      for (const id of hidden)
        await w.set(
          ZIBBET,
          id,
          Object.entries(values)
            .map(([key, value]) => `"${zibbetColumn(key)}"=${String(value)}`)
            .join(', '),
        );
    };
    /** All that somebody can see of it. */
    const all = async () => {
      const seen: unknown[] = [];
      for (const asked of [
        null,
        { search: 'gate' },
        { search: 'zz' },
        { search: 'aa' },
        { by: { Size: 'Large' } },
        { by: { Size: 'Huge' } },
        { by: { Ready: 'no' } },
      ])
        for (let after: string | null = null; ;) {
          const page: MoreSeen = (await w.page(door, asked, after))!;
          seen.push([asked, page]);
          if (!page.more) break;
          after = page.records.at(-1)!.id;
        }
      return JSON.stringify(seen);
    };
    // A release of later took one more choice, and was rolled back.
    const later = "'northstar.app:option.custom_zibbets_size_of_later'";
    const { pool } = await database;
    const { rows } = await pool.query<{ name: string }>(
      `SELECT conname AS name FROM pg_constraint WHERE contype='c' AND conrelid=(SELECT oid FROM pg_class WHERE relname=$1)`,
      [w.zibbetTable],
    );
    for (const { name } of rows)
      await pool.query(
        `ALTER TABLE north_star_module."${w.zibbetTable}" DROP CONSTRAINT "${name}"`,
      );
    for (const one of ['note', 'deposit', 'due'] as const) {
      await w.live(
        withView((view) => ({
          ...view,
          order: { fieldId: Z[one], direction: 'ascending' },
        })),
      );
      await w.worker();
      const first = {
        [Z.note]: "'aa.aa:aa'",
        [Z.deposit]: '1',
        [Z.due]: "'2020-01-01T00:00:00Z'",
        [Z.size]: later,
      };
      await set(first);
      const before = await all();
      await set({
        [Z.note]: "'zz.zz:zz'",
        [Z.deposit]: '999',
        [Z.due]: "'2030-01-01T00:00:00Z'",
        [Z.secret]: "'gate'",
      });
      assert.equal(await all(), before, one);
      assert.doesNotMatch(before, /of_later|aa\.aa|"changed"/u);
    }
    // And it is no comparison of nothing with nothing: where they go out they
    // stand elsewhere and are found.
    const was = await all();
    await set({
      [Z.note]: "'aa gate'",
      [Z.currency]: "'CAD'",
      [HOUR]: "'2020-01-01 08:00:00'",
      [Z.size]: `'${sizeOf('huge')}'`,
    });
    assert.notEqual(await all(), was);
    assert.equal((await w.page(door, { search: 'gate' }))!.records.length, 8);
    assert.equal(
      (await w.page(door, { by: { Size: 'Huge' } }))!.records.length,
      8,
    );
  },
);

moreTest(
  'a search finds each word in the shown texts of a record and nowhere else',
  async (w) => {
    const door = await w.open();
    const add = (name: string, more: Json = {}) =>
      w.zibbet({ [Z.name]: name, ...more });
    await add('Anvil', { [Z.note]: 'Heavy, 50% iron' });
    await add('Bellows', { [Z.note]: null, [Z.secret]: 'anvil' });
    await add('Clamp_x', { [Z.note]: LIKE_ID });
    await add('Drill', { [Z.size]: sizeOf('large'), [Z.count]: 77 });
    await add('ÉTAU', { [Z.note]: 'Heavy' });
    await add('Anvil inside', { [Z.shown]: false });
    await w.zibbet({ [Z.name]: 'Anvil of the east' }, w.east);
    const found = (search: string) => w.named(door, { search });
    for (const [search, names] of [
      ['anvil', ['Anvil']],
      ['NVI', ['Anvil']],
      ['heavy', ['Anvil', 'ÉTAU']],
      // Each word, in whichever text it stands.
      ['iron  anvil', ['Anvil']],
      ['iron drill', []],
      ['étau', ['ÉTAU']],
      // A letter is a letter.
      ['%', ['Anvil']],
      ['_', ['Clamp_x']],
      ["'", []],
      ['\\', []],
      // A text like an ID is left out, a field that is not shown is not asked,
      // and a choice or a number is no text.
      ['gate', []],
      ['north', []],
      ['77', []],
      ['large', []],
      // Nothing asked.
      ['   ', ['Anvil', 'Bellows', 'Clamp_x', 'Drill', 'ÉTAU']],
      // No more than five words, and eighty letters.
      ['a n v i l nowhere', ['Anvil']],
      [`${'l'.padEnd(79)} nowhere`, ['Anvil', 'Bellows', 'Clamp_x', 'Drill']],
    ] as const)
      assert.deepEqual(await found(search), names, JSON.stringify(search));
  },
);

moreTest(
  'a choice narrows by the words that go out, a yes or a no by what was said, and an empty one is neither',
  async (w) => {
    const door = await w.open();
    for (const [name, size, ready] of [
      ['A', 'small', true],
      ['B', 'large', false],
      ['C', 'large', null],
      ['D', null, true],
    ] as const)
      await w.zibbet({
        [Z.name]: name,
        [Z.size]: size && sizeOf(size),
        [Z.ready]: ready,
      });
    const by = (chosen: Record<string, string>) =>
      w.named(door, { by: chosen });
    assert.deepEqual(await by({ Size: 'Large' }), ['B', 'C']);
    assert.deepEqual(await by({ Ready: 'yes' }), ['A', 'D']);
    assert.deepEqual(await by({ Ready: 'no' }), ['B']);
    assert.deepEqual(await by({ Size: 'Large', Ready: 'no' }), ['B']);
    assert.deepEqual(
      await w.named(door, { search: 'b', by: { Size: 'Large' } }),
      ['B'],
    );
    // By no code, no word that nobody signed and no other word for a yes.
    for (const wrong of [sizeOf('large'), 'large', '', 'Later'])
      assert.deepEqual(await by({ Size: wrong }), [], wrong);
    assert.deepEqual(await by({ Ready: 'Yes' }), []);
    // A field that the view does not let people choose by is not looked at.
    const all = ['A', 'B', 'C', 'D'];
    for (const other of ['Name', 'On show', 'Secret', Z.size])
      assert.deepEqual(await by({ [other]: 'A' }), all, other);
    // Whatever else is asked is nothing.
    const { visitor } = w;
    for (const odd of [
      '[]',
      '"x"',
      '{"by":[1]}',
      '{"by":"x","search":null}',
      '7',
    ])
      assert.equal(
        (
          await visitor.query<{ answer: MoreSeen }>(
            'SELECT platform.outside_records($1,$2,NULL,$3::jsonb) AS answer',
            [door, ZIBBETS, odd],
          )
        ).rows[0]!.answer.records.length,
        4,
        odd,
      );
  },
);

moreTest(
  'a page goes on from where its record stands now, and begins again when that record is not shown any more',
  async (w) => {
    const door = await w.open();
    const ids: string[] = [];
    for (let n = 0; n < 30; n += 1)
      ids.push(await w.zibbet({ [Z.name]: `Z${String(n + 10)}` }));
    const first = (await w.named(door))!;
    const last = ids[23]!;
    assert.deepEqual(await w.named(door, null, last), [
      'Z34',
      'Z35',
      'Z36',
      'Z37',
      'Z38',
      'Z39',
    ]);
    // It has another name now, and so another place.
    const call = (id: string, name: string) =>
      w.set(ZIBBET, id, `"${zibbetColumn(Z.name)}"='${name}'`);
    await call(last, 'Z38b');
    assert.deepEqual(await w.named(door, null, last), ['Z39']);
    await call(last, 'Z33');
    // One that no longer fits what was asked still has its place.
    assert.deepEqual(await w.named(door, { search: 'z39' }, last), ['Z39']);
    const east = await w.zibbet({ [Z.name]: 'Z00' }, w.east);
    const elsewhere = await w.machine({ [NAME]: 'Z00' });
    const inside = await w.zibbet({ [Z.name]: 'Z00', [Z.shown]: false });
    const begins = async (id: string, what: string) => {
      const seen = (await w.page(door, null, id))!;
      assert.equal(seen.changed, true, what);
      return seen;
    };
    // One answer, whatever the reason.
    const never = await begins(randomUUID(), 'one that never was');
    assert.deepEqual(
      never.records.map((one) => told(one, 'Name')),
      first,
    );
    for (const [what, id] of Object.entries({
      'one of another company': east,
      'one of another view': elsewhere,
      'one that is not shown': inside,
    }))
      assert.deepEqual(await begins(id, what), never, what);
    // Taken off between two pages.
    await w.set(ZIBBET, last, 'archived_at=now()');
    assert.equal((await begins(last, 'archived')).records.length, 24);
    // The first page, and one that goes on, say nothing of it.
    for (const id of [null, ids[0]!])
      assert.ok(!('changed' in (await w.page(door, null, id))!));
  },
);

moreTest(
  'a field that does not go out orders nothing, finds nothing and is not offered; another order needs no yes',
  async (w) => {
    const door = await w.open();
    const { pool } = await database;
    await pool.query('DELETE FROM platform.outside_sites');
    await writeSiteHost(pool, w.scope, w.west, WEST);
    const ids: string[] = [];
    for (const [name, note, size] of [
      ['A', 'three', 'small'],
      ['B', 'one', 'large'],
      ['C', 'two', 'small'],
    ] as const)
      ids.push(
        await w.zibbet({
          [Z.name]: name,
          [Z.note]: note,
          [Z.size]: sizeOf(size),
        }),
      );
    const byId = [...ids].sort().map((id) => 'ABC'[ids.indexOf(id)]);
    const offered = async () => {
      const { rows } = await w.visitor.query<{ page: PageAnswer }>(
        'SELECT platform.outside_page($1,$2) AS page',
        [WEST, addressOf(moreShop.design, PAGE_TITLE)],
      );
      const part = rows[0]!.page.parts.find(
        (one) => one.kind === 'records' && one.view === ZIBBETS,
      )!;
      return part.kind === 'records' && [part.narrow, part.search];
    };
    const size = {
      name: 'Size',
      label: 'Size',
      words: ['Huge', 'Large', 'Small'],
    };
    const ready = { name: 'Ready', label: 'Ready' };
    assert.deepEqual(await offered(), [[size, ready], true]);
    const order = { fieldId: Z.note, direction: 'descending' };
    // Seen as soon as the design was checked, without another yes.
    await w.live(withView((view) => ({ ...view, order })));
    await w.worker();
    assert.deepEqual(await w.named(door), ['C', 'A', 'B']);
    // The note and the size wait for a yes: they are called something else.
    const waits = withView((view) => ({ ...view, order }));
    for (const one of waits.fields as Json[])
      if (one.fieldId === Z.note || one.fieldId === Z.size)
        one.label = `${String(one.label)} of it`;
    await w.live(waits);
    await w.worker();
    const seen = (await w.page(door))!;
    assert.deepEqual(
      seen.records[0]!.fields.map(({ label }) => label).filter((label) =>
        /Note|Size/u.test(label),
      ),
      [],
    );
    assert.deepEqual(await w.named(door), byId);
    assert.deepEqual(await w.named(door, { search: 'two' }), []);
    for (const name of ['Size', 'Size of it'])
      assert.deepEqual(await w.named(door, { by: { [name]: 'Large' } }), byId);
    assert.deepEqual(await offered(), [[ready], true]);
    // After the yes to it all of it is there.
    await w.open();
    assert.deepEqual(await offered(), [
      [{ ...size, name: 'Size of it', label: 'Size of it' }, ready],
      true,
    ]);
    // A view that says nothing of it offers nothing, and is not searched.
    await w.live(
      withView((view) =>
        Object.fromEntries(
          Object.entries(view).filter(
            ([key]) => !['order', 'narrowBy', 'search'].includes(key),
          ),
        ),
      ),
    );
    await w.worker();
    const again = await w.open();
    assert.deepEqual(await offered(), [undefined, undefined]);
    assert.deepEqual(
      await w.named(again, { search: 'one', by: { Ready: 'yes' } }),
      byId,
    );
  },
);

moreTest(
  'two fields of one name are chosen apart, and nothing of another company comes by any question',
  async (w) => {
    const { pool } = await database;
    const twins = structuredClone(moreShop.design);
    for (const one of twins.fields as Json[])
      if (one.fieldId === Z.ready) one.label = 'Size';
    await w.live(twins);
    await w.worker();
    const [west, east] = [await w.open(), await w.open(w.ben, w.east)];
    await pool.query('DELETE FROM platform.outside_sites');
    await writeSiteHost(pool, w.scope, w.east, EAST);
    await w.zibbet({
      [Z.name]: 'A',
      [Z.size]: sizeOf('large'),
      [Z.ready]: false,
    });
    await w.zibbet({
      [Z.name]: 'B',
      [Z.size]: sizeOf('small'),
      [Z.ready]: true,
    });
    await w.zibbet(
      { [Z.name]: 'E', [Z.size]: sizeOf('large'), [Z.ready]: true },
      w.east,
    );
    assert.deepEqual(await w.named(west, { by: { Size: 'Large' } }), ['A']);
    assert.deepEqual(await w.named(west, { by: { 'Size (2)': 'yes' } }), ['B']);
    for (const asked of [
      null,
      { search: 'e' },
      { by: { Size: 'Large' } },
      { by: { 'Size (2)': 'yes' } },
    ])
      assert.deepEqual(
        await w.named(east, asked),
        ['E'],
        JSON.stringify(asked),
      );
    assert.deepEqual(await w.named(west, { search: 'e' }), []);
    // By the view of another record type it is asked of that one alone.
    const machine = (await w.page(
      west,
      { search: 'a' },
      null,
      VIEWS.machines,
    ))!;
    assert.deepEqual(machine, { records: [], more: false });
  },
);
