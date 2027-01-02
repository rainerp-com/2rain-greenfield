// postgres-suite: postgres-625 (estimate 31 s)
/**
 * PARTS-2, slice 1: the two switches of 0306 (the date of a lot, the pick list) are
 * carried over into the rows of the parts, each change with its person and moment, and
 * go on under their own names.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

test('the date of a lot and the pick list are carried over', () =>
  withEphemeralPostgres('part-rows-carry', async ({ pool }) => {
    const all = await loadMigrations('db/migrations');
    const at = all.findIndex(({ name }) => name.endsWith('_part_rows.sql'));
    assert.ok(at > 0);
    const client = await pool.connect();
    try {
      await runMigrations(client, all.slice(0, at));
      const [shop, repair] = [randomUUID(), randomUUID()];
      const [candle, wick, rope] = [randomUUID(), randomUUID(), randomUUID()];
      const [noor, sam] = [randomUUID(), randomUUID()];
      const customers = [];
      for (const slug of ['first', 'second']) {
        const [t, e] = [randomUUID(), randomUUID()];
        await client.query(
          'INSERT INTO platform.tenants(id,slug) VALUES($1,$2)',
          [t, slug],
        );
        await client.query(
          "INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,'live')",
          [t, e],
        );
        customers.push({ t, e });
      }
      const [one, two] = customers as [
        { t: string; e: string },
        { t: string; e: string },
      ];
      let minute = 0;
      const turned = (
        { t, e }: { t: string; e: string },
        company: string,
        item: string | null,
        on: boolean,
        who = noor,
        part = item ? 'lotExpiry' : 'pickList',
      ) =>
        client.query(
          `INSERT INTO platform.stock_part_switches(tenant_id,environment_id,company_id,part,item_id,turned_on,principal_id,changed_at)
           VALUES($1,$2,$3,$4,$5,$6,$7,'2026-05-04T10:00:00.123456Z'::timestamptz+make_interval(mins=>$8))`,
          [...[t, e, company, part, item, on, who], (minute += 1)],
        );
      // On; off; on again; the list on, and off; another company; another customer.
      await turned(one, shop, candle, true);
      await turned(one, shop, wick, true);
      await turned(one, shop, wick, false, sam);
      await turned(one, shop, rope, true);
      await turned(one, shop, rope, false);
      await turned(one, shop, rope, true, sam);
      await turned(one, shop, null, true);
      await turned(one, repair, null, true);
      await turned(one, repair, null, false);
      await turned(two, shop, candle, false);
      await turned(two, shop, null, true, sam);
      await turned(one, shop, null, true, noor, 'correctionReason');
      await turned(one, shop, null, false, sam, 'correctionReason');
      await turned(two, shop, null, true, sam, 'correctionReason');
      const { rows: before } = await client.query<{ row: string }>(
        `SELECT concat_ws(' ',tenant_id,company_id,part,item_id,turned_on,principal_id,changed_at) AS row
           FROM platform.stock_part_switches ORDER BY change_no`,
      );
      // Only the two stock parts open on this path. A reason belongs to the
      // posting configuration. Its full history is compared separately below.
      const opened = (yes: boolean, allNames = false) =>
        client.query(
          `CREATE OR REPLACE FUNCTION north_star_internal.stock_part_open(named text) RETURNS boolean
             LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ SELECT ${String(yes)} AND (${String(allNames)} OR named IN ('lotExpiry','pickList')) $$`,
        );
      const on = async (
        { t, e }: { t: string; e: string },
        company: string,
      ) => {
        await client.query(
          "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
          [t, e],
        );
        const { rows } = await client.query<{ part: string; item: string }>(
          'SELECT part,item_id::text AS item FROM platform.stock_parts_on($1) ORDER BY 1,2',
          [company],
        );
        return rows.map(({ part, item }) => `${part} ${String(item)}`);
      };
      const everything = async () => [
        await on(one, shop),
        await on(one, repair),
        await on(two, shop),
        await on(two, repair),
      ];
      await opened(true);
      const was = await everything();
      assert.deepEqual(was, [
        [
          ...[candle, rope].toSorted().map((item) => `lotExpiry ${item}`),
          'pickList null',
        ],
        [],
        ['pickList null'],
        [],
      ]);

      await runMigrations(client, all);

      assert.deepEqual(await everything(), was, 'what is on is on');
      const { rows: after } = await client.query<{ row: string }>(
        `SELECT concat_ws(' ',tenant_id,company_id,CASE part WHEN 'northstar.stock:part.expiry' THEN 'lotExpiry' WHEN 'northstar.stock:part.pick_list' THEN 'pickList' WHEN 'northstar.stock:part.correction_reason' THEN 'correctionReason' END,
              thing_id,state='begun',principal_id,changed_at) AS row
           FROM platform.part_rows WHERE door='carried' ORDER BY change_no`,
      );
      assert.deepEqual(
        after,
        before,
        'every change, its person and its moment',
      );
      await opened(false);
      assert.deepEqual(
        await everything(),
        [[], [], [], []],
        'closed is closed',
      );

      // And on under the old names, by the owner alone.
      await opened(true);
      const set = (item: string | null, yes: boolean, named?: string) =>
        client
          .query('SELECT platform.stock_part_set($1,$2,$3,$4)', [
            shop,
            named ?? (item ? 'lotExpiry' : 'pickList'),
            item,
            yes,
          ])
          .then(
            () => 'done',
            (error: Error) => error.message,
          );
      await on(one, shop);
      assert.equal(await set(candle, false), 'stockLot.ownerOnly');
      await client.query(
        "SELECT set_config('north_star.principal_id',$1,false)",
        [noor],
      );
      await client.query(
        `CREATE OR REPLACE FUNCTION platform.stock_tracking_owner() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS 'SELECT true';
         CREATE OR REPLACE FUNCTION north_star_internal.tax_company_live(company uuid,lock_row boolean) RETURNS boolean LANGUAGE sql SET search_path=pg_catalog,pg_temp AS 'SELECT true'`,
      );
      const rows = async () =>
        Number(
          (await client.query('SELECT count(*) FROM platform.part_rows'))
            .rows[0].count,
        );
      const many = await rows();
      assert.equal(await set(candle, true), 'done');
      assert.equal(await rows(), many, 'the same again writes nothing');
      assert.equal(await set(candle, false), 'done');
      assert.equal(await set(wick, true), 'done');
      assert.equal(await set(null, false), 'done');
      assert.equal(await set(candle, true, 'pickList'), 'stockLot.partInvalid');
      assert.equal(await set(null, true, 'another'), 'stockLot.notOpen');
      assert.equal(
        await set(null, true, 'correctionReason'),
        'stockLot.notOpen',
      );
      // Even a mistaken opening of every name must not let the stock setter
      // write to another part's history. Exercise the inner check separately.
      await opened(true, true);
      assert.equal(await set(null, true, 'another'), 'stockLot.partInvalid');
      assert.equal(
        await set(null, true, 'correctionReason'),
        'stockLot.partInvalid',
      );
      await opened(true);
      assert.deepEqual(
        await on(one, shop),
        [wick, rope].toSorted().map((item) => `lotExpiry ${item}`),
      );
      assert.deepEqual((await everything()).slice(1), was.slice(1));
      // Every table of ours has its answer for the day a record is erased.
      const { rows: unanswered } = await client.query(
        "SELECT x FROM north_star_internal.erasing_unanswered() x WHERE x ~ 'part'",
      );
      assert.deepEqual(unanswered, []);
    } finally {
      client.release(true);
    }
  }));

test('what is under way, for one company', () =>
  withEphemeralPostgres('under-way-company', async ({ pool }) => {
    const [t, e, TIDEWATER, HARBOUR] = [
      randomUUID(),
      randomUUID(),
      randomUUID(),
      randomUUID(),
    ];
    const client = await pool.connect();
    try {
      await runMigrations(client, await loadMigrations('db/migrations'));
      await client.query('BEGIN');
      await client.query("SET LOCAL session_replication_role='replica'");
      const clock = (company: string | null) =>
        client.query(
          `INSERT INTO platform.time_entry_heads(tenant_id,environment_id,entry_id,revision,state,principal_id,block_id,entity_id,record_id,company_id,started_at)
             VALUES($1,$2,gen_random_uuid(),1,'open',gen_random_uuid(),'made.up:clock','made.up:thing',gen_random_uuid(),$3,now())`,
          [t, e, company],
        );
      await clock(TIDEWATER);
      await clock(TIDEWATER);
      await clock(HARBOUR);
      await clock(null);
      const booked = async (
        owner: string | null,
        thing: string | null,
        state: string,
      ) => {
        const { rows } = await client.query<{ o: string; r: string }>(
          `WITH o AS (INSERT INTO platform.booking_owner_cursors(tenant_id,environment_id,entity_id,company_id,record_id)
                 VALUES($1,$2,'made.up:loan',$3,gen_random_uuid()) RETURNING owner_key),
               r AS (INSERT INTO platform.booking_resources(tenant_id,environment_id,entity_id,company_id,record_id,kind,unit,quantity_scale)
                 VALUES($1,$2,'made.up:stand',$4,gen_random_uuid(),'pool','each',0) RETURNING resource_key)
             SELECT o.owner_key AS o,r.resource_key AS r FROM o,r`,
          [t, e, owner, thing],
        );
        await client.query(
          `INSERT INTO platform.booking_commitments(tenant_id,environment_id,owner_key,slot_id,resource_key,kind,fulfilment_mode,out_quantity,binding,calendar,
                 entered_interval,agreed_interval,occupied_interval,quantity,unit,state,deadline,revision)
               SELECT $1,$2,$3,'made.up:slot',$4,'pool','tracked',CASE WHEN $5='inUse' THEN 1 END,'{}','{}','{}',x.i,x.i,1,'each',$5,now()+interval '1 day',1
                 FROM (SELECT ('['||(now()-interval '1 day')||','||(now()+interval '1 day')||')')::platform.booking_interval AS i) x`,
          [t, e, rows[0]!.o, rows[0]!.r, state],
        );
      };
      await booked(HARBOUR, null, 'inUse');
      await booked(null, HARBOUR, 'confirmed');
      await booked(TIDEWATER, HARBOUR, 'confirmed');
      const under = async (...more: (string | null)[]) =>
        (
          await client.query<{ one: string }>(
            `SELECT concat_ws(' ',sort,many) AS one FROM north_star_internal.under_way($1,$2${more.length ? ',$3' : ''}) ORDER BY 1`,
            [t, e, ...more],
          )
        ).rows.map(({ one }) => one);
      assert.deepEqual(await under(), ['clock 4', 'held 2', 'out 1']);
      assert.deepEqual(await under(null), await under());
      // What is of no company alone may be of this one.
      assert.deepEqual(await under(TIDEWATER), ['clock 3', 'held 1']);
      assert.deepEqual(await under(HARBOUR), ['clock 2', 'held 1', 'out 1']);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  }));
