// postgres-suite: postgres-850 (estimate 60 s)
/**
 * OUTSIDE-1, the lines (migration `outside_lines`): what a visitor reads of the
 * lines of a record and of the records it links to, on the visitor's own login,
 * with a made-up shop, two companies and two tenants.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import test, { after, before } from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import type { Json } from '../helpers/outside-door-world.js';
import {
  CHARGE,
  column,
  CURRENCY,
  DONE_WORK,
  HOURS,
  JOB,
  JOB_NAME,
  KIND,
  LINES,
  lineShop,
  linesWorld,
  MACHINE,
  makeLineTables,
  NAME,
  NONE,
  NUMBER,
  OF_JOB,
  OPEN,
  PLACE,
  PLACE_NAME,
  RATE,
  REMARK,
  SIZE,
  STAGE,
  table,
  TASK,
  USED,
  VIEW,
  WHAT,
  WHERE,
  words,
  type LinesWorld,
} from '../helpers/outside-lines-world.js';
import {
  type EphemeralPostgres,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

let database: Promise<EphemeralPostgres>;
let finish: () => void = () => undefined;
let finished: Promise<void> = Promise.resolve();
before(() => {
  database = new Promise((resolve, reject) => {
    finished = withEphemeralPostgres('outside-lines', async (opened) => {
      const client = await opened.pool.connect();
      try {
        const all = await loadMigrations('db/migrations');
        const at = all.findIndex(({ name }) =>
          name.endsWith('_outside_visitor.sql'),
        );
        await runMigrations(client, all.slice(0, at));
        await makeLineTables(client);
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

const linesTest = (name: string, run: (w: LinesWorld) => Promise<void>) =>
  test(name, async () => {
    const { pool, connection } = await database;
    const w = await linesWorld(pool, connection);
    try {
      await run(w);
    } finally {
      await w.end();
    }
  });
const REPAIR = 'northstar.app:option.custom_jobs_lines_kind_repair';
const LARGE = 'northstar.app:option.custom_machines_size_large';
const COST = 'northstar.app:field.item_standard_cost_cad';

type Rows = Json[];
/** The shop, but for what `change` does to a copy of it. */
const design = (change?: (of: Json) => void): Json => {
  const copy = structuredClone(lineShop.design);
  change?.(copy);
  return copy;
};
/** The page of the jobs alone, so that no other page needs a right they rest
 * on. */
const jobsOnly = (of: Json) => {
  of.outsidePages = (of.outsidePages as Rows).filter(
    ({ title }) => title === 'Our work',
  );
};
const viewOf = (of: Json) =>
  (of.outsideViews as Rows).find(({ title }) => title === DONE_WORK)!;
const linesOf = (of: Json) =>
  (viewOf(of).parts as Rows).find(({ kind }) => kind === 'lines')!;
const goesLive = async (w: LinesWorld, change?: (of: Json) => void) => {
  await w.live(design(change));
  await w.worker();
};
const leftOut = async (w: LinesWorld, why: string) =>
  (await w.shown())!
    .door!.leftOut.filter((one) => one.why === why)
    .map(({ label }) => label)
    .sort();

linesTest(
  'a record alone gives its lines by their number, and what it and they link to',
  async (w) => {
    const door = await w.open();
    const machine = await w.add(MACHINE, {
      [NAME]: 'Digger',
      [SIZE]: LARGE,
      [REMARK]: null,
    });
    const place = await w.add(PLACE, { [PLACE_NAME]: 'Yard' });
    const id = await w.job({ [OF_JOB]: machine, [CURRENCY]: 'USD' });
    const task = (n: number, what: string, more = {}) =>
      w.task(id, what, { [NUMBER]: n, ...more });
    const ids = [
      await task(3, 'Paint'),
      await task(1, 'Dig', {
        [USED]: machine,
        [WHERE]: place,
        [RATE]: '45.5',
        [CHARGE]: '9.9',
        [KIND]: REPAIR,
        [HOURS]: '7.25',
      }),
      await task(2, 'Posts', { [KIND]: 'northstar.app:option.unsigned' }),
    ];
    const seen = await w.one(door, id);
    assert.deepEqual(seen, {
      id,
      fields: [
        { kind: 'text', label: 'Machine · Name', value: 'Digger' },
        { kind: 'text', label: 'Name', value: 'Fence' },
        { kind: 'enum', label: 'Machine · Size', value: 'Large' },
        { kind: 'text', label: 'Machine · Remark', value: null },
      ],
      lines: {
        label: 'Tasks',
        more: false,
        lines: [
          {
            fields: [
              { kind: 'text', label: 'What', value: 'Dig' },
              { kind: 'text', label: 'Used machine · Name', value: 'Digger' },
              { kind: 'exactDecimal', label: 'Rate', value: '45.50' },
              // The currency stands on the record of the line.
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
          // Of a choice nobody signed only its place is told, not what it is.
          {
            fields: [
              { kind: 'text', label: 'What', value: 'Posts' },
              { label: 'Used machine · Name', notAvailable: true },
              { kind: 'exactDecimal', label: 'Rate', value: null },
              { kind: 'exactDecimal', label: 'Charge', value: null },
              { kind: 'enum', label: 'Kind' },
              { label: 'Place · Name', notAvailable: true },
            ],
          },
          {
            fields: [
              { kind: 'text', label: 'What', value: 'Paint' },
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
    // No ID of a line, of what is linked, nor of the design or a column.
    const told = JSON.stringify(seen);
    for (const one of [...ids, machine, place]) assert.ok(!told.includes(one));
    assert.doesNotMatch(told, /northstar|nsm_|7\.25/u);
    // A page of records has the linked fields, and no lines.
    const page = (await w.records(door, VIEW))!;
    assert.deepEqual(page, {
      more: false,
      records: [{ id, fields: seen!.fields }],
    });
    // Without a currency there it is no known amount.
    await w.set(JOB, id, `"${column(JOB, CURRENCY)}"=NULL`);
    assert.ok(!JSON.stringify(await w.one(door, id)).includes('9.9'));
  },
);

linesTest('a record that is not shown gives no lines', async (w) => {
  const door = await w.open();
  const open = await w.job({ [STAGE]: OPEN });
  const line = await w.task(open, 'Kept inside');
  assert.equal(await w.one(door, open), null);
  // Nor has a line an address of its own.
  assert.equal(await w.one(door, line), null);
  assert.equal(await w.one(door, randomUUID()), null);
  await w.set(JOB, open, `"${column(JOB, STAGE)}"='${lineStage()}'`);
  assert.deepEqual(await w.tasks(door, open), ['Kept inside']);
  await w.set(JOB, open, 'archived_at=now()');
  assert.equal(await w.one(door, open), null);
});
/** The stage the view shows. */
const lineStage = () =>
  String((viewOf(lineShop.design).stateIds as string[])[0]);

linesTest(
  'only the lines of that record, of that company and tenant, and none that was archived',
  async (w) => {
    const { pool, connection } = await database;
    const other = await linesWorld(pool, connection);
    try {
      const door = await w.open();
      const theirs = await other.open();
      const id = await w.job();
      const next = await w.job({ [JOB_NAME]: 'Roof' });
      await w.task(id, 'Ours');
      await w.task(next, 'Of another record');
      const gone = await w.task(id, 'Taken off');
      await w.set(TASK, gone, 'archived_at=now()');
      await w.task(id, 'Of another company', {}, { company: w.east });
      await w.task(id, 'Of another tenant', {}, { scope: other.scope });
      assert.deepEqual(await w.tasks(door, id), ['Ours']);
      assert.deepEqual(await w.tasks(door, next), ['Of another record']);
      assert.equal(await other.one(theirs, id), null);
      // No lines are said as none.
      const empty = await w.job();
      assert.deepEqual((await w.one(door, empty))!.lines, {
        label: 'Tasks',
        lines: [],
        more: false,
      });
    } finally {
      await other.end();
    }
  },
);

linesTest(
  'a linked record that may not be shown says the same, whatever the reason',
  async (w) => {
    const { pool, connection } = await database;
    const other = await linesWorld(pool, connection);
    try {
      const door = await w.open();
      const make = (values: Json, at = {}) =>
        w.add(MACHINE, { [NAME]: 'Hidden', ...values }, at);
      const archived = await make({});
      await w.set(MACHINE, archived, 'archived_at=now()');
      // A merge leaves the record that goes as its archive does.
      const merged = await make({});
      await w.set(MACHINE, merged, 'archived_at=now(), revision=revision+1');
      const [where, sizes] = ['Used machine · Name', 'Machine · Size'];
      for (const [why, machine] of [
        ['none', null],
        ['missing', randomUUID()],
        ['archived', archived],
        ['merged', merged],
        ['of another company', await make({}, { company: w.east })],
        ['of another tenant', await make({}, { scope: other.scope })],
        // The same company ID in another tenant does not join the two.
        ['of both', await make({}, { company: w.west, scope: other.scope })],
      ] as const) {
        const id = await w.job({ [OF_JOB]: machine });
        await w.task(id, 'Dig', { [USED]: machine });
        const seen = (await w.one(door, id))!;
        const [line] = seen.lines!.lines;
        assert.deepEqual(
          [
            ...seen.fields.filter(({ label }) => label !== 'Name'),
            ...line!.fields.filter(({ label }) => label === where),
          ],
          ['Machine · Name', sizes, 'Machine · Remark', where].map((label) => ({
            label,
            notAvailable: true,
          })),
          why,
        );
        const page = (await w.records(door, VIEW))!.records.find(
          (one) => one.id === id,
        );
        assert.equal(words(page!.fields as never)[sizes], NONE, why);
      }
      // One that is shown and holds nothing there is empty, not unavailable.
      const bare = await w.job({ [OF_JOB]: await make({}) });
      assert.deepEqual(words((await w.one(door, bare))!.fields), {
        'Machine · Name': 'Hidden',
        Name: 'Fence',
        'Machine · Size': null,
        'Machine · Remark': null,
      });
    } finally {
      await other.end();
    }
  },
);

for (const [where, local, id, label] of [
  ['a line', TASK, WHAT, 'What'],
  ['a linked record', MACHINE, NAME, 'Used machine · Name'],
] as const)
  linesTest(
    `a text on ${where} that looks like an internal ID is left out`,
    async (w) => {
      const door = await w.open();
      const machine = await w.add(MACHINE, { [NAME]: 'Digger' });
      const job = await w.job();
      const line = await w.task(job, 'Dig', { [USED]: machine });
      const at = local === TASK ? line : machine;
      const seen = async (text: string) => {
        await w.set(local, at, `"${column(local, id)}"='${text}'`);
        const { fields } = (await w.one(door, job))!.lines!.lines[0]!;
        return fields.find((one) => one.label === label);
      };
      // No value: only that something in this place was left out.
      for (const like of ['shop.north:gate', randomUUID(), machine])
        assert.deepEqual(await seen(like), { kind: 'text', label }, like);
      for (const text of ['shop north: gate', 'Gate 7'])
        assert.deepEqual(await seen(text), {
          kind: 'text',
          label,
          value: text,
        });
    },
  );

linesTest(
  'a kind that all companies share is shown by the pages of each',
  async (w) => {
    const place = await w.add(PLACE, { [PLACE_NAME]: 'Yard' });
    for (const [who, company] of [
      [w.ana, w.west],
      [w.ben, w.east],
    ] as const) {
      const door = await w.open(who, company);
      const id = await w.job({}, { company });
      await w.task(id, 'Dig', { [WHERE]: place }, { company });
      assert.deepEqual(await w.tasks(door, id, 'Place · Name'), ['Yard']);
      await w.set(PLACE, place, 'archived_at=now()');
      assert.deepEqual(await w.tasks(door, id, 'Place · Name'), [NONE]);
      await w.set(PLACE, place, 'archived_at=NULL');
    }
  },
);

linesTest(
  'at most a hundred lines, and that there are more is said without a number',
  async (w) => {
    const door = await w.open();
    const id = await w.job();
    const at = Date.now();
    for (let n = 100; n > 0; n -= 1)
      await w.task(id, `Task ${String(n)}`, { [NUMBER]: n });
    const lines = async () => (await w.one(door, id))!.lines!;
    const whole = await lines();
    assert.deepEqual([whole.lines.length, whole.more], [100, false]);
    assert.equal(words(whole.lines[0]!.fields).What, 'Task 1');
    await w.task(id, 'Task 101', { [NUMBER]: 101 });
    const cut = await lines();
    assert.deepEqual([cut.lines.length, cut.more], [100, true]);
    assert.equal(words(cut.lines[99]!.fields).What, 'Task 100');
    assert.doesNotMatch(JSON.stringify(cut), /101/u);
    assert.ok(Date.now() - at < 60_000);
  },
);

/** Runs `meanwhile` while a read stands at the table of these records. */
async function whileReading<T>(
  w: LinesWorld,
  local: string,
  read: () => Promise<T>,
  meanwhile: () => Promise<unknown>,
): Promise<T> {
  const holding = await w.admin.connect();
  try {
    await holding.query('BEGIN');
    await holding.query(
      `LOCK TABLE north_star_module."${table(local).physicalTableName}" IN ACCESS EXCLUSIVE MODE`,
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

linesTest(
  'pages that are closed, or a right that is lost, while lines are read give nothing',
  async (w) => {
    await goesLive(w, jobsOnly);
    const door = await w.open();
    const id = await w.job();
    await w.task(id, 'Dig');
    const client = await w.visitor.connect();
    try {
      await client.query("SET lock_timeout='20s'; SET statement_timeout='20s'");
      const read = (meanwhile: () => Promise<unknown>) =>
        whileReading(w, TASK, () => w.one(door, id, client), meanwhile);
      // The same wait, and nothing happens.
      assert.equal((await read(async () => undefined))!.lines!.lines.length, 1);
      assert.equal(await read(() => w.right(TASK, false)), null);
      // The next read has the page without the part.
      assert.deepEqual(Object.keys((await w.one(door, id))!), ['id', 'fields']);
      await w.right(TASK, true);
      assert.equal(await read(() => w.close()), null);
    } finally {
      client.release(true);
    }
  },
);

linesTest(
  'a right that whoever opened the pages loses takes off its part, and not the page',
  async (w) => {
    await goesLive(w, jobsOnly);
    const door = await w.open();
    const machine = await w.add(MACHINE, { [NAME]: 'Digger' });
    const place = await w.add(PLACE, { [PLACE_NAME]: 'Yard' });
    const id = await w.job({ [OF_JOB]: machine, [CURRENCY]: 'CAD' });
    await w.task(id, 'Dig', {
      [USED]: machine,
      [WHERE]: place,
      [RATE]: '45',
      [CHARGE]: '9',
    });
    const parts = async () => {
      const seen = (await w.one(door, id))!;
      return [
        ...seen.fields.map(({ label }) => label),
        ...(seen.lines?.lines ?? []).flatMap(({ fields }) =>
          fields.map(({ label }) => label),
        ),
      ];
    };
    const whole = await parts();
    assert.equal(whole.length, 10);
    const without = (gone: RegExp) => whole.filter((one) => !gone.test(one));
    for (const [local, gone, told] of [
      [
        MACHINE,
        /machine · /iu,
        [
          'Machine · Name',
          'Machine · Remark',
          'Machine · Size',
          'Used machine · Name',
        ],
      ],
      [PLACE, /^Place/u, ['Place · Name']],
      ['price_list', /^(?:Rate|Charge)$/u, ['Charge', 'Rate']],
      ['price_list_entry', /^(?:Rate|Charge)$/u, ['Charge', 'Rate']],
      ['price_list_assignment', /^(?:Rate|Charge)$/u, ['Charge', 'Rate']],
    ] as const) {
      await w.right(local, false);
      assert.equal((await w.door(door)).dark, null, local);
      assert.deepEqual(await parts(), without(gone), local);
      assert.deepEqual(await leftOut(w, 'right'), told, local);
      await w.right(local, true);
      assert.deepEqual(await parts(), whole, local);
      assert.deepEqual(await leftOut(w, 'right'), []);
    }
    // Of the lines all: also the fields of what they link to.
    await w.right(TASK, false);
    const seen = (await w.one(door, id))!;
    assert.deepEqual(Object.keys(seen), ['id', 'fields']);
    assert.equal(words(seen.fields)['Machine · Name'], 'Digger');
    assert.ok((await leftOut(w, 'right')).includes('Tasks'));
    await w.right(TASK, true);
    assert.deepEqual(await parts(), whole);
    // The record itself: the pages are closed, as before.
    await w.right(JOB, false);
    assert.equal((await w.door(door)).state, 'suspended');
  },
);

/** Beside being an owner this person gets a role in one company alone. */
const inCompany = (w: LinesWorld, local: string, company: string) =>
  w.policy(
    `WITH made AS (INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,gen_random_uuid(),$5) RETURNING role_id),
       held AS (INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
         SELECT $1,$2,gen_random_uuid(),$3,role_id,$4 FROM made)
     INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT $1,$2,role_id,'northstar.app:permission.'||$6||'_read','northstar.app:entity.'||$6 FROM made`,
    w.ana.principalId,
    company,
    `${local}-${company}`,
    local,
  );
linesTest(
  'a right in one company opens a part there alone, and nothing that all companies share',
  async (w) => {
    await goesLive(w, jobsOnly);
    const place = await w.add(PLACE, { [PLACE_NAME]: 'Yard' });
    const made = [];
    for (const company of [w.west, w.east]) {
      const door = await w.open(w.ana, company);
      const id = await w.job({}, { company });
      await w.task(id, 'Dig', { [WHERE]: place }, { company });
      made.push({ door, id });
    }
    const [west, east] = made;
    const seen = async ({ door, id }: { door: string; id: string }) =>
      (await w.one(door, id))!.lines?.lines.map(
        ({ fields }) => words(fields)['Place · Name'],
      );
    assert.deepEqual(
      [await seen(west!), await seen(east!)],
      [['Yard'], ['Yard']],
    );
    await w.right(TASK, false);
    await inCompany(w, TASK, w.east);
    assert.deepEqual(
      [await seen(west!), await seen(east!)],
      [undefined, ['Yard']],
    );
    // Staff with a role in one company do not open what all companies share.
    await w.right(PLACE, false);
    await inCompany(w, PLACE, w.east);
    assert.deepEqual(await seen(east!), [undefined]);
    assert.equal((await w.door(east!.door)).dark, null);
  },
);

linesTest(
  'a design shows less of the lines at once, and more only with a yes',
  async (w) => {
    const door = await w.open();
    const machine = await w.add(MACHINE, { [NAME]: 'Digger' });
    const id = await w.job({ [OF_JOB]: machine });
    await w.task(id, 'Dig', { [RATE]: '45', [USED]: machine });
    const labels = async () => {
      const seen = (await w.one(door, id))!;
      return {
        own: seen.fields.map(({ label }) => label),
        lines: seen.lines?.lines[0]!.fields.map(({ label }) => label),
      };
    };
    const whole = await labels();
    const without = (gone: string) =>
      whole.lines!.filter((label) => label !== gone);
    await goesLive(w, (of) => {
      const lines = linesOf(of);
      lines.parts = (lines.parts as Rows).filter(
        ({ fieldId }) => fieldId !== RATE,
      );
    });
    assert.deepEqual(await labels(), { ...whole, lines: without('Rate') });
    // It comes back and waits.
    await goesLive(w);
    assert.deepEqual(await labels(), { ...whole, lines: without('Rate') });
    assert.deepEqual(await leftOut(w, 'waits'), ['Rate']);
    // Another name of a linked field, and a choice more on a line.
    const named = (of: Json, id: string) =>
      (of.fields as Rows).find(({ fieldId }) => fieldId === id)!;
    await goesLive(w, (of) => {
      named(of, REMARK).label = 'Internal remark';
      const options = (named(of, KIND).fieldType as Json).options as Rows;
      options.push({
        ...options[0],
        optionId: 'northstar.app:option.custom_jobs_lines_kind_lost',
        label: 'Lost',
      });
    });
    assert.deepEqual(await labels(), {
      own: whole.own.filter((label) => label !== 'Machine · Remark'),
      lines: without('Rate').filter((label) => label !== 'Kind'),
    });
    // Another kind of lines, or none, and none come back by themselves.
    await goesLive(w, (of) => {
      const view = viewOf(of);
      view.parts = (view.parts as Rows).filter(({ kind }) => kind !== 'lines');
    });
    assert.equal((await labels()).lines, undefined);
    await goesLive(w);
    assert.equal((await labels()).lines, undefined);
    assert.ok((await leftOut(w, 'waits')).includes('Tasks'));
    const again = await w.open(w.ben);
    assert.equal((await w.one(again, id))!.lines!.lines.length, 1);
  },
);

linesTest(
  'pages that were signed without lines show none until a new yes',
  async (w) => {
    await goesLive(w, (of) => {
      const view = viewOf(of);
      view.parts = (view.parts as Rows).filter(({ kind }) => kind === 'field');
    });
    const door = await w.open();
    const id = await w.job();
    await w.task(id, 'Dig');
    await goesLive(w);
    assert.deepEqual(await w.one(door, id), {
      id,
      fields: [{ kind: 'text', label: 'Name', value: 'Fence' }],
    });
    const next = await w.open(w.ben);
    assert.deepEqual(await w.tasks(next, id), ['Dig']);
  },
);

linesTest(
  'a field of a line or of a linked record that once held a cost does not go out',
  async (w) => {
    const door = await w.open();
    const machine = await w.add(MACHINE, { [NAME]: 'Digger', [REMARK]: '20' });
    const id = await w.job({ [OF_JOB]: machine });
    await w.task(id, 'Dig', { [RATE]: '20' });
    const told = async (of: string) => JSON.stringify(await w.one(of, id));
    assert.match(await told(door), /"20\.00".*"20"/u);
    // A button of a design in between wrote the item's cost into both.
    await w.live(
      design((of) => {
        of.documentGenerations = [
          ...((of.documentGenerations as Rows | undefined) ?? []),
          {
            label: 'Take over the cost',
            target: {
              header: [RATE, REMARK].map((to) => ({ from: COST, to })),
            },
          },
        ];
      }),
    );
    await goesLive(w);
    // And a new yes does not bring them back.
    for (const next of [() => door, () => w.open(w.ben)]) {
      const of = await next();
      assert.doesNotMatch(await told(of), /"20(?:\.00)?"|Rate|Remark/u);
      assert.match(await told(of), /"Dig".*Digger/u);
      assert.deepEqual(await leftOut(w, 'cost'), ['Machine · Remark', 'Rate']);
    }
  },
);

linesTest(
  'an owner reads the lines and the linked records, and each amount once more',
  async (w) => {
    await goesLive(w, jobsOnly);
    const door = await w.prepare();
    const { terms } = await w.desk.review(w.ana, w.west, door);
    const [said] = (terms as { targets: Record<string, string>[] }).targets;
    assert.equal(
      said!.records,
      '“What we have done” shows of Jobs, in the stages Done: Name, from the linked record: Machine · Name, Machine · Remark, Machine · Size (Large, Small), ' +
        'and the lines of each record, “Tasks”, with Charge, Kind (Paint, Repair), Rate, What, from the linked record: Place · Name, Used machine · Name. ' +
        'A linked record is shown there also when it is not on the site itself',
    );
    assert.equal(said!.amountsThatGoOut, 'Charge in “Tasks”, Rate in “Tasks”');
    // What reads it, and by which rights, is of the plan and never of the yes.
    await w.apply(await w.issue(w.ana, door));
    const { rows } = await w.admin.query<{ asks: Json; needs: string }>(
      'SELECT p.asks, d.needs::text FROM platform.outside_plans p JOIN platform.outside_doors d USING (door_id) WHERE door_id=$1',
      [door],
    );
    assert.ok(Object.keys(rows[0]!.asks).includes(LINES));
    assert.doesNotMatch(rows[0]!.needs, /lines|machines|price/u);
    assert.deepEqual(
      (rows[0]!.asks as Record<string, unknown[]>)[`${LINES} field ${WHAT}`],
      undefined,
    );
  },
);

linesTest(
  'the lines of a customer’s page are signed like any other',
  async (w) => {
    const door = await w.open(w.ana, w.west, 'customer');
    const shown = (await w.shown(w.ana, w.west, 'customer'))!.door!;
    assert.deepEqual(shown.leftOut, []);
    assert.ok(
      Object.keys((await w.goesOut(door))!).some((item) =>
        item.includes(' lines '),
      ),
    );
  },
);
