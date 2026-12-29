// postgres-suite: postgres-855 (estimate 60 s)
/**
 * OUTSIDE-1, the visitor (migration `outside_visitor`): what the login for
 * people outside may run, and what it reads through an open door. On that login
 * itself, with a made-up shop, two companies and two tenants.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import test, { after, before } from 'node:test';

import pg from 'pg';

import { digest } from '../../apps/api/src/staff-protocol.js';
import { outsideDoorWords } from '../../apps/web/src/outside-door.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  endOutsideSessions,
  outsideCounts,
  type OutsideDoorShown,
} from '../../packages/postgres-provider/src/outside-door.js';
import { outcomeOf, wider, without } from '../helpers/outside-door-world.js';
import {
  columnOf,
  DONE,
  JOB,
  MACHINE,
  makeRecordTables,
  NAME,
  OPEN,
  PLACE,
  PRICE,
  REMARK,
  said,
  SITE,
  SIZE,
  STAGE,
  storedType,
  VIEWS,
  visitorShop,
  visitorWorld,
  type VisitorWorld,
} from '../helpers/outside-visitor-world.js';
import { entity, field } from '../helpers/role-reads-fixture.js';
import {
  type EphemeralPostgres,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

let database: Promise<EphemeralPostgres>;
let finish: () => void = () => undefined;
let finished: Promise<void> = Promise.resolve();
before(() => {
  database = new Promise((resolve, reject) => {
    finished = withEphemeralPostgres('outside-visitor', async (opened) => {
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

const visitorTest = (name: string, run: (w: VisitorWorld) => Promise<void>) =>
  test(name, async () => {
    const { pool, connection } = await database;
    const w = await visitorWorld(pool, connection);
    try {
      await run(w);
    } finally {
      await w.end();
    }
  });
const LARGE = 'northstar.app:option.custom_machines_size_large';
const placeField = (local: string) => field(`${PLACE}_${local}`);
const job = (w: VisitorWorld, name: string, stage: string, company = w.west) =>
  w.add(JOB, { [field(`${JOB}_name`)]: name, [STAGE]: stage }, company);

visitorTest(
  'a visitor reads the signed fields of the records that are shown, as they are now',
  async (w) => {
    const door = await w.open();
    const id = await w.machine({
      [PRICE]: '120.50',
      [SIZE]: LARGE,
      [REMARK]: 'nobody signed this',
    });
    const empty = await w.machine({ [NAME]: 'Pump' });
    await w.machine({ [NAME]: 'Not shown', [SITE]: false });
    await w.machine({ [NAME]: 'Never said', [SITE]: null });
    const seen = (await w.records(door))!;
    assert.deepEqual(seen, {
      more: false,
      records: [
        {
          id,
          fields: [
            { kind: 'text', label: 'Name', value: 'Digger' },
            { kind: 'exactDecimal', label: 'Sell price', value: '120.50' },
            { kind: 'enum', label: 'Size', value: 'Large' },
          ],
        },
        {
          id: empty,
          fields: [
            { kind: 'text', label: 'Name', value: 'Pump' },
            { kind: 'exactDecimal', label: 'Sell price', value: null },
            { kind: 'enum', label: 'Size', value: null },
          ],
        },
      ].sort((a, b) => (a.id < b.id ? -1 : 1)),
    });
    assert.deepEqual(
      await w.record(door, id),
      seen.records.find((one) => one.id === id),
    );
    // What staff write is there at the next read, without another yes.
    await w.change(MACHINE, id, `"${columnOf(MACHINE, PRICE)}"=99`);
    assert.deepEqual(said(await w.record(door, id)), [
      ['Name', 'Digger'],
      ['Sell price', '99.00'],
      ['Size', 'Large'],
    ]);
    // In the order of the view; an amount says its currency.
    const place = await w.add(PLACE, {
      [placeField('name')]: 'Yard',
      [placeField('open_to_visitors')]: true,
      [placeField('rent')]: '10',
      [placeField('since')]: '2026-02-01',
      [placeField('deposit')]: '7',
      [placeField('currency')]: 'USD',
    });
    assert.deepEqual((await w.record(door, place, VIEWS.places))!.fields, [
      { kind: 'date', label: 'Since', value: '2026-02-01' },
      { kind: 'text', label: 'Name', value: 'Yard' },
      { kind: 'exactDecimal', label: 'Rent', value: '10.00', unit: 'CAD' },
      { kind: 'boolean', label: 'Open to visitors', value: true },
      { kind: 'exactDecimal', label: 'Deposit', value: '7.00', unit: 'USD' },
      { kind: 'quantity', label: 'Floor space', value: null, unit: 'm2' },
      { kind: 'text', label: 'Kept for', value: null },
    ]);
    // An amount whose currency the record does not say is no known amount.
    await w.change(
      PLACE,
      place,
      `"${columnOf(PLACE, placeField('currency'))}"=NULL`,
    );
    assert.ok(
      !said(await w.record(door, place, VIEWS.places))!.some(
        ([label]) => label === 'Deposit',
      ),
    );
  },
);

visitorTest(
  'a quantity goes out with the name of its unit, and no ID where a name is meant',
  async (w) => {
    const door = await w.open();
    const [space, kept] = ['floor_space', 'kept_for'].map(placeField);
    const id = await w.add(PLACE, {
      [placeField('name')]: 'Yard',
      [placeField('open_to_visitors')]: true,
      [space!]: '120.5',
      [kept!]: 'The fair',
    });
    const shown = async () =>
      (await w.record(door, id, VIEWS.places))!.fields.filter(({ label }) =>
        ['Floor space', 'Kept for'].includes(label),
      );
    const floor = {
      kind: 'quantity',
      label: 'Floor space',
      value: '120.5',
      unit: 'm2',
    };
    assert.deepEqual(await shown(), [
      floor,
      { kind: 'text', label: 'Kept for', value: 'The fair' },
    ]);
    // The program keeps an ID in a text here and there.
    for (const ours of [
      randomUUID(),
      randomUUID().toUpperCase(),
      LARGE,
      entity(PLACE),
    ]) {
      await w.change(PLACE, id, `"${columnOf(PLACE, kept!)}"='${ours}'`);
      assert.deepEqual(await shown(), [floor], ours);
    }
    // What only looks like one is a text as any other.
    for (const words of ['Note: ask Ana', 'Mon.-Fri.: 8-17', 'a:b']) {
      await w.change(PLACE, id, `"${columnOf(PLACE, kept!)}"='${words}'`);
      assert.equal((await shown())[1]?.value, words);
    }
    // Another name for the unit is no small thing: it waits for a yes.
    const rename = (unitLabel?: string) => async () => {
      const copy = structuredClone(visitorShop.design);
      const one = (copy.logicalFields as Record<string, unknown>[]).find(
        ({ fieldId }) => fieldId === space,
      )!;
      if (unitLabel) one.unitLabel = unitLabel;
      else delete one.unitLabel;
      await w.live(copy);
      await w.worker();
    };
    await rename('M2')();
    assert.ok(!(await shown()).some(({ label }) => label === 'Floor space'));
    // One without a name is left out, also with a yes.
    await rename()();
    const again = await w.open();
    assert.ok(
      !JSON.stringify(await w.record(again, id, VIEWS.places)).includes(
        'Floor space',
      ),
    );
  },
);

visitorTest(
  'a record that leaves its stage, loses its yes, is archived or merged is gone at the next read',
  async (w) => {
    const door = await w.open();
    const gone = async (id: string, view: string, name: string) => {
      assert.equal(await w.record(door, id, view), null, name);
      assert.ok(!(await w.names(door, view))!.includes(name), name);
    };
    const done = await job(w, 'Roof', DONE);
    const open = await job(w, 'Wall', OPEN);
    assert.deepEqual(await w.names(door, VIEWS.jobs), ['Roof']);
    assert.ok(await w.record(door, done, VIEWS.jobs));
    await gone(open, VIEWS.jobs, 'Wall');
    await w.change(JOB, done, `"${columnOf(JOB, STAGE)}"='${OPEN}'`);
    await gone(done, VIEWS.jobs, 'Roof');
    // A stage nobody knows.
    await w.change(JOB, done, `"${columnOf(JOB, STAGE)}"='another'`);
    await gone(done, VIEWS.jobs, 'Roof');

    const yes = await w.machine({ [NAME]: 'Saw' });
    // A merge leaves the record that goes archived, as its archive does.
    const merged = await w.machine({ [NAME]: 'Drill' });
    assert.deepEqual(await w.names(door), ['Drill', 'Saw']);
    await w.change(MACHINE, yes, `"${columnOf(MACHINE, SITE)}"=false`);
    await gone(yes, VIEWS.machines, 'Saw');
    await w.change(MACHINE, merged, 'archived_at=now(), revision=revision+1');
    await gone(merged, VIEWS.machines, 'Drill');
    // The door is open all the while.
    assert.deepEqual(await w.names(door), []);
  },
);

visitorTest('a choice nobody signed is left out, not told', async (w) => {
  const door = await w.open();
  const id = await w.machine({
    [SIZE]: 'northstar.app:option.custom_machines_size_huge',
  });
  const seen = await w.record(door, id);
  assert.deepEqual(said(seen), [
    ['Name', 'Digger'],
    ['Sell price', null],
  ]);
  assert.doesNotMatch(JSON.stringify(seen), /huge|northstar|nsm_/u);
});

visitorTest(
  'the company and the tenant are those of the door, never another’s',
  async (w) => {
    const { pool, connection } = await database;
    const other = await visitorWorld(pool, connection);
    try {
      const west = await w.open();
      const east = await w.open(w.ben, w.east);
      const theirs = await other.open();
      const ids = {
        west: await w.machine({ [NAME]: 'West' }),
        east: await w.machine({ [NAME]: 'East' }, w.east),
        theirs: await other.machine({ [NAME]: 'Theirs' }),
      };
      // The same company ID in another tenant does not join the two.
      await other.machine({ [NAME]: 'Twin' }, w.west);
      for (const [door, name] of [
        [west, 'West'],
        [east, 'East'],
        [theirs, 'Theirs'],
      ] as const) {
        assert.deepEqual(await w.names(door), [name]);
        for (const [of, id] of Object.entries(ids))
          assert.equal(
            (await w.record(door, id)) !== null,
            of === name.toLowerCase(),
            `${name}: ${of}`,
          );
      }
      // What all companies share is of both, and of no other tenant.
      await w.add(PLACE, {
        [placeField('name')]: 'Yard',
        [placeField('open_to_visitors')]: true,
      });
      assert.deepEqual(
        await Promise.all(
          [west, east, theirs].map((door) => w.names(door, VIEWS.places)),
        ),
        [['Yard'], ['Yard'], []],
      );
    } finally {
      await other.end();
    }
  },
);

visitorTest(
  'the rights of a holder are those in the company of the door, also for what all companies share',
  async (w) => {
    await w.add(PLACE, {
      [placeField('name')]: 'Yard',
      [placeField('open_to_visitors')]: true,
    });
    // An owner everywhere, whose right to places comes from one role in the
    // west; in the east they have another role, and it does not say so.
    const roleIn = (company: string, key: string, kinds: readonly string[]) =>
      w.policy(
        `WITH made AS (INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
             VALUES ($1,$2,gen_random_uuid(),$5) RETURNING role_id),
           held AS (INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
             SELECT $1,$2,gen_random_uuid(),$3,role_id,$4 FROM made)
         INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT $1,$2,role_id,'northstar.app:permission.'||k||'_read','northstar.app:entity.'||k FROM made, unnest($6::text[]) k`,
        w.ana.principalId,
        company,
        key,
        kinds,
      );
    await roleIn(w.west, 'west-places', [PLACE]);
    await roleIn(w.east, 'east-machines', [MACHINE]);
    const west = await w.open();
    const east = await w.open(w.ana, w.east);
    const shown = (door: string) => w.names(door, VIEWS.places);
    assert.deepEqual(
      [await shown(west), await shown(east)],
      [['Yard'], ['Yard']],
    );
    await w.policy(
      `UPDATE platform.current_policy_permission_grants g SET revoked_at=now() FROM platform.current_policy_roles r
        WHERE (g.tenant_id,g.environment_id,g.permission_id)=($1,$2,$3)
          AND r.role_id=g.role_id AND r.role_key='staff-owner'`,
      `northstar.app:permission.${PLACE}_read`,
    );
    // What is missing in the east closes the door of the east and no other.
    assert.deepEqual([await shown(west), await shown(east)], [['Yard'], null]);
    assert.equal((await w.door(west)).state, 'live');
    const closed = await w.door(east);
    assert.deepEqual([closed.state, closed.reason], ['suspended', 'company']);
    const counted = async (company: string) =>
      (
        await w.ask<{ views: { label: string; records: number }[] } | null>(
          w.ana,
          'counts',
          company,
          'everyone',
        )
      )?.views.find(({ label }) => label === 'Where we are')?.records;
    assert.deepEqual(
      [await counted(w.west), await counted(w.east)],
      [1, undefined],
    );
    assert.equal(await outcomeOf(w.prepare(w.ana, w.east)), 'outside.notHeld');
  },
);

visitorTest(
  'whatever is not shown is answered with the same: nothing',
  async (w) => {
    const door = await w.open();
    const customers = await w.open(w.ben, w.west, 'customer');
    const prepared = await w.prepare(w.ben, w.east);
    const id = await w.machine();
    const hidden = await w.machine({ [SITE]: false });
    const other = await w.machine({}, w.east);
    const ofJob = await job(w, 'Roof', DONE);
    assert.ok(await w.record(door, id));
    for (const [what, ...asked] of [
      ['a guessed record', door, randomUUID()],
      ['a record that is not shown', door, hidden],
      ['one of another company', door, other],
      ['one of another view', door, ofJob],
      ['no record', door, null],
      ['a guessed door', randomUUID(), id],
      ['no door', null, id],
      ['a door that nobody signed', prepared, other],
      ['a view nobody made', door, id, 'northstar.app:outside_view.none'],
      ['no view', door, id, null],
      ['the door for customers', customers, id],
      ['a view for customers by their door', customers, ofJob, VIEWS.customers],
      ['a view for customers by this door', door, ofJob, VIEWS.customers],
    ] as const) {
      const [of, record, view = VIEWS.machines] = asked;
      assert.equal(await w.record(of, record, view), null, what);
      if (of !== door || view !== VIEWS.machines)
        assert.equal(await w.records(of, view), null, `${what}, as a page`);
    }
    assert.equal(await w.close(), true);
    assert.equal(await w.record(door, id), null);
    assert.equal(await w.records(door), null);
  },
);

visitorTest(
  'a door that is not open gives nothing, also while its plan still stands',
  async (w) => {
    const door = await w.open();
    const id = await w.machine();
    assert.ok(await w.record(door, id));
    // As if whatever empties the plan had not run.
    const guard = (does: string) =>
      w.admin.query(
        `ALTER TABLE platform.outside_doors ${does} TRIGGER outside_door_only_ends`,
      );
    await guard('DISABLE');
    try {
      await w.admin.query(
        "UPDATE platform.outside_doors SET state='suspended', stopped_at=now(), stop_reason='seat' WHERE door_id=$1",
        [door],
      );
    } finally {
      await guard('ENABLE');
    }
    assert.notEqual((await w.door(door)).shown, null);
    assert.equal(await w.record(door, id), null);
    assert.equal(await w.records(door), null);
  },
);

visitorTest(
  'at most 24 records at once, and the next from where it ended',
  async (w) => {
    const door = await w.open();
    for (let n = 0; n < 50; n += 1)
      await w.machine({ [NAME]: String(n), [SITE]: n % 25 > 0 });
    const seen: string[] = [];
    let from: string | null = null;
    const sizes: [number, boolean][] = [];
    do {
      const page: Awaited<ReturnType<typeof w.records>> = await w.records(
        door,
        VIEWS.machines,
        from,
      );
      sizes.push([page!.records.length, page!.more]);
      seen.push(...page!.records.map(({ id }) => id));
      from = page!.more ? seen.at(-1)! : null;
    } while (from);
    assert.deepEqual(sizes, [
      [24, true],
      [24, false],
    ]);
    assert.equal(new Set(seen).size, 48);
    assert.deepEqual(seen, [...seen].sort());
  },
);

visitorTest(
  'a new design is dark until it is checked, and shows less at once and not more',
  async (w) => {
    const door = await w.open();
    const id = await w.machine({ [PRICE]: '5', [SIZE]: LARGE });
    const next = async (change?: (of: Record<string, unknown>) => void) => {
      const copy = structuredClone(visitorShop.design);
      change?.(copy);
      await w.live(copy);
      assert.equal(await w.record(door, id), null, 'before it is checked');
      await w.worker();
      return (await w.record(door, id))?.fields.map(({ label }) => label);
    };
    assert.deepEqual(await next(without(PRICE)), ['Name', 'Size']);
    // It comes back and waits; and a choice that is added makes its field wait.
    assert.deepEqual(await next(wider), ['Name']);
    // The whole view goes.
    assert.equal(
      await next((of) => {
        of.outsidePages = (of.outsidePages as { title: string }[]).filter(
          ({ title }) => title !== 'Our machines',
        );
      }),
      undefined,
    );
    assert.equal(await w.records(door), null);
    assert.deepEqual(await w.names(door, VIEWS.places), []);
  },
);

visitorTest(
  'who opened it loses a right between two reads: the second gives nothing',
  async (w) => {
    const door = await w.open();
    const id = await w.machine();
    assert.ok(await w.record(door, id));
    // Also where nothing wrote the loss down.
    const trigger = (does: string) =>
      w.admin.query(
        `ALTER TABLE platform.current_policy_permission_grants ${does} TRIGGER outside_suspend_lapsed`,
      );
    await trigger('DISABLE');
    try {
      await w.policy(
        "UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE (tenant_id,environment_id,permission_id)=($1,$2,'northstar.app:permission.custom_machines_read')",
      );
    } finally {
      await trigger('ENABLE');
    }
    assert.equal((await w.door(door)).state, 'live');
    assert.equal(await w.record(door, id), null);
    assert.equal(await w.records(door), null);
  },
);

/** Runs `meanwhile` while a read of the machines stands at their table: the
 * door was asked, and the records were not read yet. */
async function duringARead<T>(
  w: VisitorWorld,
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

visitorTest('a door that is closed during a read gives nothing', async (w) => {
  const door = await w.open();
  const id = await w.machine();
  const client = await w.visitor.connect();
  try {
    await client.query("SET lock_timeout='20s'; SET statement_timeout='20s'");
    // The same wait, and nobody closes.
    assert.ok(
      await duringARead(
        w,
        () => w.record(door, id, VIEWS.machines, client),
        async () => undefined,
      ),
    );
    assert.equal(
      await duringARead(
        w,
        () => w.record(door, id, VIEWS.machines, client),
        () => w.close(),
      ),
      null,
    );
  } finally {
    client.release(true);
  }
});

visitorTest(
  'a read that would not see a door being closed is refused',
  async (w) => {
    const door = await w.open();
    const id = await w.machine();
    const client = await w.visitor.connect();
    try {
      for (const level of ['REPEATABLE READ', 'SERIALIZABLE']) {
        await client.query(`BEGIN ISOLATION LEVEL ${level}`);
        assert.equal(
          await outcomeOf(w.record(door, id, VIEWS.machines, client)),
          'outside.requiresReadCommitted',
          level,
        );
        await client.query('ROLLBACK');
      }
      // One that writes nothing needs no right to write.
      await client.query('BEGIN READ ONLY');
      assert.ok(await w.record(door, id, VIEWS.machines, client));
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  },
);

visitorTest(
  'nothing of the door stays on the connection, and what stands there is not looked at',
  async (w) => {
    const door = await w.open();
    const id = await w.machine();
    const client = await w.visitor.connect();
    const held = async () =>
      (
        await client.query<{ held: string[] }>(
          "SELECT ARRAY[coalesce(current_setting('north_star.tenant_id',true),''),coalesce(current_setting('north_star.environment_id',true),''),current_setting('TimeZone'),current_setting('search_path')] AS held",
        )
      ).rows[0]!.held;
    try {
      const before = await held();
      assert.deepEqual(before.slice(0, 2), ['', '']);
      await client.query('BEGIN');
      assert.ok(await w.record(door, id, VIEWS.machines, client));
      assert.deepEqual(await held(), before);
      await client.query('COMMIT');
      assert.deepEqual(await held(), before);
      const [tenant, environment] = [randomUUID(), randomUUID()];
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
        [tenant, environment],
      );
      assert.ok(await w.record(door, id, VIEWS.machines, client));
      assert.deepEqual((await held()).slice(0, 2), [tenant, environment]);
    } finally {
      client.release(true);
    }
  },
);

visitorTest(
  'the reader is held by its own policy, and its errors tell no value',
  async (w) => {
    const door = await w.open();
    const id = await w.machine();
    const table = `north_star_module."${storedType(MACHINE).physicalTableName}"`;
    const reader = await w.admin.connect();
    try {
      await reader.query('BEGIN');
      await reader.query('SET LOCAL ROLE north_star_outside_reader');
      const sees = async (tenant: string, environment: string) => {
        await reader.query(
          "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
          [tenant, environment],
        );
        return (
          await reader.query<{ record_id: string }>(
            `SELECT record_id FROM ${table}`,
          )
        ).rows.map((row) => row.record_id);
      };
      assert.deepEqual(await sees('', ''), []);
      assert.deepEqual(await sees(randomUUID(), w.scope.environmentId), []);
      assert.deepEqual(await sees(w.scope.tenantId, w.scope.environmentId), [
        id,
      ]);
      assert.match(
        await outcomeOf(reader.query(`UPDATE ${table} SET revision=2`)),
        /^permission denied/u,
      );
    } finally {
      await reader.query('ROLLBACK');
      reader.release();
    }
    const column = columnOf(MACHINE, PRICE);
    await w.admin.query(`ALTER TABLE ${table} RENAME "${column}" TO gone`);
    try {
      assert.equal(await outcomeOf(w.record(door, id)), 'outside.failed 42703');
    } finally {
      await w.admin.query(`ALTER TABLE ${table} RENAME gone TO "${column}"`);
    }
  },
);

visitorTest(
  'an owner sees how many records go out, by the same condition as the reader',
  async (w) => {
    await w.machine();
    await w.machine({ [NAME]: 'Pump' });
    await w.machine({ [SITE]: false });
    await w.machine({}, w.east);
    await job(w, 'Roof', DONE);
    await job(w, 'Wall', OPEN);
    type Counts = {
      open: boolean;
      views: { label: string; records: number }[];
    } | null;
    const counts = (who = w.ana, company = w.west, audience = 'everyone') =>
      w.ask<Counts>(who, 'counts', company, audience);
    const flat = (views: { label: string; records: number }[]) =>
      Object.fromEntries(views.map(({ label, records }) => [label, records]));
    const now = { 'What we rent': 2, 'Where we are': 0, 'Work we did': 1 };
    const before = (await counts())!;
    assert.deepEqual([before.open, flat(before.views)], [false, now]);
    const door = await w.prepare();
    // Beside the terms on Decisions, on the login of that page.
    const identity = new pg.Pool({
      ...(await database).connection,
      user: 'north_star_identity',
      max: 1,
    });
    const beside = async (
      id: string,
      { tenant = w.scope.tenantId, who = w.ana, company = w.west } = {},
    ) => {
      const client = await identity.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
          [tenant, w.scope.environmentId],
        );
        const { rows } = await client.query<{
          views: { label: string; records: number }[] | null;
        }>('SELECT platform.outside_door_counted($1,$2,$3,$4,$5) AS views', [
          w.scope.tenantId,
          w.scope.environmentId,
          digest(who.handle),
          company,
          id,
        ]);
        return rows[0]!.views && flat(rows[0]!.views);
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    };
    try {
      assert.deepEqual(await beside(door), now);
      // Only the person whose door it is, by their session, as for the terms.
      assert.equal(await beside(door, { who: w.ben }), null, 'another owner');
      assert.equal(await beside(door, { who: w.staff }), null, 'no owner');
      assert.equal(await beside(door, { company: w.east }), null, 'east');
      const east = await w.prepare(w.ana, w.east);
      assert.equal(await beside(east), null, 'the door of another company');
      assert.ok(await beside(east, { company: w.east }));
      assert.equal(
        await outcomeOf(beside(door, { who: { ...w.ana, handle: 'none' } })),
        'decision account unavailable',
      );
      await w.word(false);
      assert.equal(await beside(door), null, 'without the word');
      await w.word(true);
      assert.equal(
        await outcomeOf(beside(door, { tenant: randomUUID() })),
        'ok',
      );
      assert.equal(await beside(door, { tenant: randomUUID() }), null);
      // No part of what is signed: it changes, and the yes stands.
      const proof = await w.issue(w.ana, door);
      await w.machine({ [NAME]: 'Saw' });
      await w.apply(proof);
      assert.equal(await beside(door), null, 'it is signed');
    } finally {
      await identity.end();
    }
    const open = (await counts())!;
    assert.equal(open.open, true);
    assert.equal(flat(open.views)['What we rent'], 3);
    assert.equal((await w.records(door))!.records.length, 3);
    // Only for an owner, and none for customers yet.
    assert.equal(await counts(w.staff), null);
    assert.equal(await counts(w.ana, w.west, 'customer'), null);
    assert.equal(flat((await counts(w.ana, w.east))!.views)['What we rent'], 1);
  },
);

visitorTest(
  'a count that cannot be had is left out: the button and the terms are there',
  async (w) => {
    await w.open();
    await w.machine();
    const waiting = await w.prepare();
    const look = async () => {
      const shown = await w.ask<OutsideDoorShown>(w.ana, 'shown', w.west);
      const counts = await outsideCounts(
        w.runtime,
        w.ana.context,
        w.west,
        'everyone',
      );
      const { said: words, buttons } = outsideDoorWords(
        shown,
        'everyone',
        undefined,
        counts,
      );
      const { terms, counted } = await w.desk.identity.reviewInWords(
        {
          kind: 'openOutside',
          outcome: 'open',
          company: w.west,
          targets: [waiting],
        },
        w.ana.handle,
      );
      return {
        words: words.join(' '),
        buttons: buttons.map(({ label }) => label),
        terms,
        counted,
      };
    };
    const free = await look();
    assert.match(free.words, /Records that go out now: .*“What we rent” 1/u);
    assert.match(String(free.counted), /“What we rent” 1/u);
    const holding = await w.admin.connect();
    try {
      await holding.query('BEGIN');
      await holding.query(
        `LOCK TABLE north_star_module."${storedType(MACHINE).physicalTableName}" IN ACCESS EXCLUSIVE MODE`,
      );
      // It is held until both have answered.
      const held = await look();
      assert.deepEqual(held.buttons, ['Close now']);
      assert.deepEqual(held.terms, free.terms);
      assert.match(held.words, /^These pages are open/u);
      assert.match(held.words, /How many records go out is not known now\./u);
      assert.match(
        String(held.counted),
        /^How many records go out with this yes is not known now\./u,
      );
      assert.doesNotMatch(
        `${held.words} ${String(held.counted)}`,
        /What we rent|\b0\b/u,
      );
    } finally {
      await holding.query('ROLLBACK');
      holding.release();
    }
    assert.deepEqual(await look(), free);
  },
);

/** One line for each right a login really has, by whatever way it came. */
const RIGHTS = `
  SELECT 'role ' || r.rolname AS one FROM pg_roles r WHERE r.rolname <> $1 AND pg_has_role($1, r.oid, 'MEMBER')
  UNION ALL SELECT 'power ' || v.p FROM pg_roles r CROSS JOIN LATERAL (VALUES ('super', rolsuper), ('inherit', rolinherit), ('bypassrls', rolbypassrls),
    ('createrole', rolcreaterole), ('createdb', rolcreatedb), ('replication', rolreplication)) v(p, has) WHERE r.rolname = $1 AND v.has
  UNION ALL SELECT 'database ' || p FROM unnest(ARRAY['CREATE','CONNECT','TEMPORARY']) p WHERE has_database_privilege($1, current_database(), p)
  UNION ALL SELECT 'schema ' || n.nspname || ' ' || p FROM pg_namespace n CROSS JOIN unnest(ARRAY['CREATE','USAGE']) p
    WHERE has_schema_privilege($1, n.oid, p)
  UNION ALL SELECT DISTINCT 'relation ' || c.oid::regclass || ' ' || p FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
    WHERE c.relkind IN ('r','p','v','m','f') AND (p <> 'SELECT' OR n.nspname NOT IN ('pg_catalog','information_schema'))
      AND CASE WHEN p IN ('DELETE','TRUNCATE','TRIGGER') THEN has_table_privilege($1, c.oid, p)
        ELSE has_table_privilege($1, c.oid, p) OR has_any_column_privilege($1, c.oid, p) END
  UNION ALL SELECT 'sequence ' || c.oid::regclass || ' ' || p FROM pg_class c CROSS JOIN unnest(ARRAY['USAGE','SELECT','UPDATE']) p
    WHERE c.relkind = 'S' AND has_sequence_privilege($1, c.oid, p)
  UNION ALL SELECT 'language ' || l.lanname FROM pg_language l WHERE has_language_privilege($1, l.oid, 'USAGE')
  UNION ALL SELECT 'tablespace ' || t.spcname FROM pg_tablespace t WHERE has_tablespace_privilege($1, t.oid, 'CREATE')
  UNION ALL SELECT 'setting ' || a.parname FROM pg_parameter_acl a WHERE has_parameter_privilege($1, a.parname, 'SET, ALTER SYSTEM')
  -- Of PostgreSQL's own, those that can do more than work something out.
  UNION ALL SELECT DISTINCT 'function ' || CASE WHEN n.nspname = 'pg_catalog' THEN p.proname ELSE p.oid::regprocedure::text END
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE has_schema_privilege($1, n.oid, 'USAGE') AND has_function_privilege($1, p.oid, 'EXECUTE') AND (n.nspname <> 'pg_catalog' OR p.provolatile = 'v')
      AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
  ORDER BY 1`;

test('the login for visitors may do what the closed list says and nothing else', async () => {
  const { pool } = await database;
  const { rows } = await pool.query<{ one: string }>(RIGHTS, [
    'north_star_visitor',
  ]);
  const list = (
    await readFile('test/postgres/outside-visitor-rights.txt', 'utf8')
  )
    .split('\n')
    .filter((line) => line && !line.startsWith('#'));
  assert.deepEqual(rows.map(({ one }) => one).sort(), [...list].sort());
  const { rows: role } = await pool.query<{
    most: number;
    password: string | null;
  }>(
    "SELECT rolconnlimit AS most, rolpassword AS password FROM pg_authid WHERE rolname='north_star_visitor'",
  );
  assert.deepEqual(role, [{ most: 6, password: null }]);
});

visitorTest('signed in as a visitor, everything else is refused', async (w) => {
  const door = await w.open();
  const { rows: roles } = await w.admin.query<{ rolname: string }>(
    "SELECT rolname FROM pg_roles WHERE rolname LIKE 'north\\_star\\_%' AND rolname<>'north_star_visitor' OR rolname='postgres'",
  );
  const { rows: locks } = await w.admin.query<{ call: string }>(
    `SELECT p.proname || '(' || CASE p.pronargs WHEN 0 THEN '' WHEN 1 THEN '1' ELSE '1,2' END || ')' AS call
       FROM pg_proc p WHERE p.pronamespace='pg_catalog'::regnamespace AND p.proname LIKE '%advisory%'`,
  );
  assert.ok(roles.length > 12 && locks.length === 21);
  for (const sql of [
    ...roles.map(({ rolname }) => `SET ROLE "${rolname}"`),
    ...locks.map(({ call }) => `SELECT ${call}`),
    `SELECT FROM north_star_module."${storedType(MACHINE).physicalTableName}"`,
    'DO $$ BEGIN LOCK TABLE platform.outside_doors IN ACCESS SHARE MODE; END $$',
    'SELECT FROM platform.outside_doors',
    'SELECT FROM platform.outside_plans',
    'SELECT FROM platform.tenants',
    'SELECT platform.staff_observed_time()',
    `SELECT platform.outside_door_shown('${w.west}','everyone')`,
    `SELECT platform.outside_door_counts('${w.west}','everyone')`,
    `SELECT platform.outside_door_close('${w.west}','everyone')`,
    `SELECT platform.outside_door_counted('${w.scope.tenantId}','${w.scope.environmentId}','x','${w.west}','${door}')`,
    'SELECT platform.outside_sessions_end()',
    `SELECT north_star_internal.outside_window('${door}','x',null,null)`,
    `SELECT north_star_internal.outside_read('${w.scope.tenantId}','${w.scope.environmentId}','${w.west}','{}',null,null,true)`,
    'CREATE TEMP TABLE mine (a integer)',
    'CREATE TEMP SEQUENCE mine',
    'CREATE TEMP VIEW mine AS SELECT 1',
    'SELECT 1 AS a INTO TEMP mine',
    'SELECT lo_creat(-1)',
    'SELECT lo_create(0)',
    "SELECT lo_from_bytea(0,'x')",
    "SELECT lo_put(1,0,'x')",
    "SELECT lowrite(0,'x')",
    'SELECT lo_truncate(0,0)',
    'SELECT lo_truncate64(0,0)',
    'SELECT lo_unlink(1)',
    "SELECT lo_import('/dev/null')",
    "SET temp_file_limit='1GB'",
    'ALTER ROLE north_star_visitor SET temp_file_limit=-1',
    'CREATE TABLE public.mine (a integer)',
    'CREATE TABLE platform.mine (a integer)',
    'CREATE SCHEMA mine',
    'CREATE ROLE mine',
    'ALTER ROLE north_star_visitor CONNECTION LIMIT 60',
    'ALTER ROLE north_star_visitor SUPERUSER',
  ])
    assert.match(
      await outcomeOf(w.visitor.query(sql)),
      /^(?:permission denied|must be|only roles)/u,
      sql,
    );
});

test('each login may take only the locks it needs', async () => {
  const { pool } = await database;
  const { rows } = await pool.query<{ one: string }>(
    `SELECT r.rolname || ' ' || p.oid::regprocedure AS one FROM pg_proc p CROSS JOIN pg_roles r
      WHERE p.pronamespace='pg_catalog'::regnamespace AND p.proname LIKE '%advisory%' AND NOT r.rolsuper
        AND has_function_privilege(r.oid, p.oid, 'EXECUTE') ORDER BY 1`,
  );
  const list = (await readFile('test/postgres/lock-rights.txt', 'utf8'))
    .split('\n')
    .filter((line) => line && !line.startsWith('#'));
  assert.deepEqual(rows.map(({ one }) => one).sort(), [...list].sort());
});

/** Of the logins and roles that are no superuser: who may make a temporary
 * table here, or make or change a large object. */
const MAKERS = `
  SELECT r.rolname || ' TEMPORARY' AS one FROM pg_roles r WHERE NOT r.rolsuper AND has_database_privilege(r.oid, current_database(), 'TEMPORARY')
  UNION ALL SELECT r.rolname || ' ' || p.oid::regprocedure FROM pg_roles r CROSS JOIN pg_proc p
    WHERE NOT r.rolsuper AND p.pronamespace = 'pg_catalog'::regnamespace AND p.proname ~ '^lo_(creat|from|import|put|trunc|unlink)|^lowrite$'
      AND has_function_privilege(r.oid, p.oid, 'EXECUTE') ORDER BY 1`;

test('no login makes temporary tables or large objects, and a copy that was put back ends the same', async () => {
  const { pool, connection } = await database;
  const makers = async (on: pg.Pool | pg.PoolClient = pool) =>
    (await on.query<{ one: string }>(MAKERS)).rows.map(({ one }) => one);
  assert.deepEqual(await makers(), []);
  const client = await pool.connect();
  try {
    // A database that was made anew has what PostgreSQL gives everybody.
    await client.query('GRANT TEMPORARY ON DATABASE postgres TO PUBLIC');
    assert.ok((await makers(client)).length > 12);
    const { applied } = await runMigrations(
      client,
      await loadMigrations('db/migrations'),
    );
    assert.deepEqual(applied, []);
    assert.deepEqual(await makers(client), []);
    // Whatever the database is called.
    const name = 'Ana"s shop; 100%I';
    const { rows } = await client.query<{ made: string }>(
      "SELECT pg_get_functiondef('north_star_internal.database_rights()'::regprocedure) AS made",
    );
    await client.query(`CREATE DATABASE ${pg.escapeIdentifier(name)}`);
    const there = new pg.Pool({ ...connection, database: name, max: 1 });
    try {
      assert.ok((await makers(there)).some((one) => /TEMPORARY$/u.test(one)));
      await there.query('CREATE SCHEMA north_star_internal');
      await there.query(rows[0]!.made);
      await there.query('SELECT north_star_internal.database_rights()');
      assert.ok(!(await makers(there)).some((one) => /TEMPORARY$/u.test(one)));
      // Who sets the program up keeps it.
      await there.query('CREATE TEMP TABLE mine (a integer)');
    } finally {
      await there.end();
      await client.query(`DROP DATABASE ${pg.escapeIdentifier(name)}`);
    }
  } finally {
    client.release();
  }
});

visitorTest('what a visitor asks fills no more than its limit', async (w) => {
  const { rows } = await w.visitor.query<{ most: string }>(
    "SELECT current_setting('temp_file_limit') AS most",
  );
  assert.deepEqual(rows, [{ most: '64MB' }]);
  const client = await w.visitor.connect();
  try {
    await client.query("SET statement_timeout='60s'");
    assert.match(
      await outcomeOf(
        client.query(
          "SELECT count(*) FROM (SELECT repeat('x',500)||n AS v FROM generate_series(1,400000) n ORDER BY v OFFSET 1) one",
        ),
      ),
      /^temporary file size exceeds temp_file_limit/u,
    );
  } finally {
    client.release(true);
  }
});

visitorTest('six connections, and not one more', async () => {
  const { connection } = await database;
  const clients = Array.from(
    { length: 7 },
    () => new pg.Client({ ...connection, user: 'north_star_visitor' }),
  );
  const came: string[] = [];
  try {
    for (const client of clients) came.push(await outcomeOf(client.connect()));
  } finally {
    await Promise.all(
      clients.map((client) => client.end().catch(() => undefined)),
    );
  }
  assert.deepEqual(came, [
    ...Array.from({ length: 6 }, () => 'ok'),
    'too many connections for role "north_star_visitor"',
  ]);
});

visitorTest(
  'the job ends sessions of visitors that stand open too long, and no other',
  async (w) => {
    const { connection } = await database;
    const worker = new pg.Pool({
      ...connection,
      user: 'north_star_workflow_worker',
      max: 1,
    });
    const session = async (user: string) => {
      const client = new pg.Client({ ...connection, user });
      client.on('error', () => undefined);
      await client.connect();
      const { rows } = await client.query<{ pid: number }>(
        "SELECT pg_backend_pid() AS pid, set_config('statement_timeout','0',false), set_config('idle_in_transaction_session_timeout','0',false)",
      );
      return { client, pid: rows[0]!.pid };
    };
    const alive = async (pid: number) =>
      (await w.admin.query('SELECT FROM pg_stat_activity WHERE pid=$1', [pid]))
        .rowCount === 1;
    const sessions = {
      idle: await session('north_star_visitor'),
      waits: await session('north_star_visitor'),
      busy: await session('north_star_visitor'),
      staff: await session('north_star_runtime'),
    };
    const { idle, waits, busy, staff } = sessions;
    try {
      for (const { client } of [waits, staff]) {
        await client.query('BEGIN');
        await client.query('SELECT 1');
      }
      const working = outcomeOf(busy.client.query('SELECT pg_sleep(60)'));
      assert.equal(await endOutsideSessions(worker), 0);
      await pause(5_300);
      assert.equal(await endOutsideSessions(worker), 1);
      assert.notEqual(await working, 'ok');
      await pause(5_000);
      assert.equal(await endOutsideSessions(worker), 1);
      await pause(200);
      assert.deepEqual(
        await Promise.all(
          [idle, waits, busy, staff].map(({ pid }) => alive(pid)),
        ),
        [true, false, false, true],
      );
      // The five minutes, with the function's own words and a shorter time.
      const { rows } = await w.admin.query<{ body: string }>(
        "SELECT prosrc AS body FROM pg_proc WHERE proname='outside_sessions_end'",
      );
      const sooner = rows[0]!.body.replace("'5 minutes'", "'5 seconds'");
      assert.notEqual(sooner, rows[0]!.body);
      const { rows: ended } = await w.admin.query<{ count: number }>(
        sooner.replace('::integer', '::integer AS count'),
      );
      // The pool of this test holds none that long.
      assert.equal(ended[0]!.count, 1);
      await pause(200);
      assert.deepEqual(
        [await alive(idle.pid), await alive(staff.pid)],
        [false, true],
      );
      // Its owner may end the sessions of visitors and of nobody else.
      const owner = await w.admin.connect();
      try {
        await owner.query('SET ROLE north_star_visitor_sessions');
        assert.match(
          await outcomeOf(
            owner.query('SELECT pg_terminate_backend($1)', [staff.pid]),
          ),
          /^permission denied/u,
        );
      } finally {
        await owner.query('RESET ROLE');
        owner.release();
      }
      assert.match(
        await outcomeOf(
          worker.query('SELECT pg_terminate_backend($1)', [staff.pid]),
        ),
        /^permission denied/u,
      );
    } finally {
      await Promise.all(
        Object.values(sessions).map(({ client }) =>
          client.end().catch(() => undefined),
        ),
      );
      await worker.end();
    }
  },
);

test('each record table that stood before has the reader’s right and policy, and no other', async () => {
  const { pool } = await database;
  const { rows } = await pool.query<{
    name: string;
    policy: string;
    may: string;
  }>(
    `SELECT c.relname AS name, p.polname AS policy,
        (SELECT string_agg(a.privilege_type, ',') FROM aclexplode(c.relacl) a WHERE a.grantee='north_star_outside_reader'::regrole) AS may
       FROM pg_class c JOIN pg_policy p ON p.polrelid=c.oid WHERE c.relnamespace='north_star_module'::regnamespace AND c.relkind='r'
        AND p.polroles = ARRAY['north_star_outside_reader'::regrole::oid] AND p.polcmd='r' ORDER BY 1`,
  );
  // The name the storage step looks for.
  const { createHash } = await import('node:crypto');
  assert.deepEqual(
    rows,
    [MACHINE, JOB, PLACE]
      .map((local) => {
        assert.equal(storedType(local).entityId, entity(local));
        const name = storedType(local).physicalTableName;
        const digest = createHash('sha256')
          .update(`${name}\0OUTSIDE_READER_SELECT`)
          .digest('hex');
        return { name, policy: `nsm_p_${digest.slice(0, 32)}`, may: 'SELECT' };
      })
      .sort((a, b) => (a.name < b.name ? -1 : 1)),
  );
});
