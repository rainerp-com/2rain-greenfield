// postgres-suite: postgres-896 (estimate 150 s)
/**
 * COUNT-SPEED-1: posting a stock document asks and writes for all its lines
 * together. What is held here is not a time, which a busy machine decides, but
 * how many statements are sent under the stock locks: as many for twelve lines
 * as for three, for every kind of document. And that together loses nothing:
 * the same stock twice in one document, a line that is refused, two documents
 * over the same items at one moment, a second press.
 */
import {
  asMany,
  movementFacts,
  oneLineMore,
  oneLineTwice,
  sent,
} from '../helpers/posting-statements.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { fulfillmentTable } from '../../packages/postgres-provider/src/fulfillment.js';
import { countBooks, type Step } from '../helpers/count-books-world.js';
import { countOrder } from '../helpers/count-order-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { partReturns } from '../helpers/part-return-world.js';
import { togetherDesign } from '../helpers/batch-288-design.js';
import { countOwn } from '../helpers/count-own-world.js';
import { madeCostWorld } from '../helpers/made-cost-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test('COUNT-SPEED-1 outside the books', { timeout: 600_000 }, async (t) =>
  withStockDocuments('part', async (w) => {
    const p = await partReturns(w, false);
    const c = await countBooks(w, p);
    const o = countOrder(w.pool, w.f.storage, c, w.location);
    const items = async (count: number) => {
      const made: string[] = [];
      for (let k = 0; k < count; k += 1) made.push(await p.newItem());
      return made;
    };
    const table = (local: string) =>
      fulfillmentTable(
        w.f.storage.entities.find(({ entityId }) =>
          entityId.endsWith(`:entity.${local}`),
        )!,
      );
    /** Everything a posting may write, as it stands. */
    const standing = async () =>
      (
        await w.pool.query<{ rows: string }>(
          `SELECT md5(string_agg(x, '|' ORDER BY x)) AS rows FROM (
             ${[
               'inventory_movement',
               'inventory_transaction',
               'inventory_transaction_line',
               'posted_stock_balance',
               'stock_count',
               'stock_count_line',
             ]
               .map(
                 (local) =>
                   `SELECT to_jsonb(r)::text AS x FROM ${table(local)} r`,
               )
               .join(' UNION ALL ')}) y`,
        )
      ).rows[0]!.rows;
    const posting = async (step: Step) => {
      const shown = await c.preview(step);
      return sent(async () => {
        const done = await c.confirm(step, shown);
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      });
    };

    await t.test(
      'as many statements for twelve lines as for three',
      async () => {
        const stocked = async (count: number) => {
          const list = await items(count);
          const adjusted = await posting(
            await c.adjustment(
              list.map((item) => ({ item, quantity: '20' })),
              'FOUND',
            ),
          );
          const counted = await posting(
            await c.reviewed(
              // Most lines of a count find what the ledger says.
              list.map((item, k) => ({ item, physical: k % 3 ? '20' : '19' })),
            ),
          );
          assert.deepEqual(
            await Promise.all(list.map((item) => o.onHand(item))),
            list.map((_, k) => (k % 3 ? '20' : '19')),
          );
          return { adjusted, counted };
        };
        // The first posting of a process also reads what is kept afterwards.
        await stocked(1);
        const few = await stocked(3);
        const many = await stocked(12);
        asMany(few.adjusted, many.adjusted, 'a stock adjustment');
        asMany(few.counted, many.counted, 'a count');
      },
    );

    await t.test('one item twice in one document, out and in', async () => {
      const [item] = await items(1);
      await o.adjust(item!, '5');
      const step = await c.adjustment(
        [
          { item: item!, quantity: '-3' },
          { item: item!, quantity: '7' },
        ],
        'FOUND',
      );
      assert.equal((await o.outcome(step)).code, 'posted');
      assert.equal(await o.onHand(item!), '9');
    });

    await t.test('the second of three lines is refused, whole', async () => {
      const list = await items(3);
      for (const item of list) await o.adjust(item, '2');
      const step = await c.adjustment(
        list.map((item, k) => ({ item, quantity: k === 1 ? '-3' : '-1' })),
      );
      const before = await standing();
      await assert.rejects(
        c.confirm(step, null),
        (error: { code?: string; details?: { itemId?: string } }) => {
          assert.equal(error.code, 'INVENTORY_STOCK_NEGATIVE');
          assert.equal(error.details?.itemId, list[1]);
          return true;
        },
      );
      assert.equal(await standing(), before, 'nothing was written');
    });

    await t.test(
      'two documents, the same items the other way round',
      async () => {
        const list = await items(6);
        for (const item of list) await o.adjust(item, '10');
        const one = await c.adjustment(
          list.map((item) => ({ item, quantity: '-4' })),
        );
        const other = await c.adjustment(
          list.toReversed().map((item) => ({ item, quantity: '-5' })),
        );
        const done = await Promise.all([
          c.confirm(one, null),
          c.confirm(other, null),
        ]);
        assert.deepEqual(
          done.map(({ outcome }) => outcome),
          ['succeeded', 'succeeded'],
        );
        for (const item of list) assert.equal(await o.onHand(item), '1');
      },
    );

    await t.test('Post pressed twice', async () => {
      const list = await items(3);
      for (const item of list) await o.adjust(item, '20');
      const step = await c.reviewed(
        list.map((item) => ({ item, physical: '18' })),
      );
      const shown = await c.preview(step);
      const key = randomUUID();
      const both = await Promise.all([
        c.confirm(step, shown, key),
        c.confirm(step, shown, key),
      ]);
      for (const { outcome } of both) assert.equal(outcome, 'succeeded');
      for (const item of list) assert.equal(await o.onHand(item), '18');
    });
  }),
);

test('COUNT-SPEED-1 in the books', { timeout: 900_000 }, async (t) =>
  withEphemeralPostgres(
    'count-speed-books',
    async ({ connection, pool }) => {
      const w = await madeCostWorld(
        'count-speed-books',
        connection,
        pool,
        togetherDesign(),
      );
      t.after(() => w.runtime.close());
      const { c } = await countOwn(w, pool);
      let made = 0;
      const stocked = async (quantity: string, cost: string) => {
        const item = await w.item(`SPEED-${String((made += 1))}`);
        await w.shelf([[item, quantity, cost]]);
        return item;
      };

      await t.test('as many for twelve lines as for three', async () => {
        const counted = async (count: number) => {
          const list: string[] = [];
          for (let k = 0; k < count; k += 1)
            list.push(await stocked('7', '2.5'));
          const step = await c.reviewed(
            list.map((item) => ({ item, physical: '6' })),
          );
          const shown = await c.preview(step);
          return sent(async () => {
            const done = await c.confirm(step, shown);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          });
        };
        // The first posting of a process also reads what is kept afterwards.
        await counted(1);
        asMany(await counted(3), await counted(12), 'a count in the books');
        await w.nothingApart();
      });

      await t.test(
        'the check reads its columns beside the posting',
        async () => {
          const item = await stocked('7', '2.5');
          const other = await stocked('4', '1.5');
          // One line with a difference, and one that moves nothing and has no fact.
          const step = await c.reviewed([
            { item, physical: '6' },
            { item: other, physical: '4' },
          ]);
          await c.post(step);
          assert.deepEqual(await c.entry(step.recordId), [
            'stock.difference D stock_differences 250',
            'stock.difference C inventory_asset 250',
          ]);
          const { rows } = await pool.query<{ tab: string; moved: unknown }>(
            `SELECT p.movement_table::text AS tab, p.moved
             FROM platform.inventory_legacy_posts p
             JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
            WHERE m.source_record_id = $1`,
            [step.recordId],
          );
          const movement = w.storage.entities.find(({ entityId }) =>
            entityId.endsWith(':entity.inventory_movement'),
          )!;
          const column = (local: string) =>
            movement.columns.find(({ canonicalFieldId }) =>
              canonicalFieldId.endsWith(`:field.inventory_movement_${local}`),
            )!.physicalName;
          assert.deepEqual(rows, [
            {
              tab: movement.physicalTableName,
              moved: {
                [movement.physicalTableName]: {
                  quantity: column('quantity_delta'),
                  item: column('item_id'),
                  unit: column('unit_id'),
                  location: column('location_id'),
                },
              },
            },
          ]);
        },
      );

      await t.test(
        'a confirmed line without a movement is refused',
        async () => {
          const item = await stocked('7', '2.5');
          const step = await c.reviewed([{ item, physical: '6' }]);
          const shown = await c.preview(step);
          await oneLineMore(
            () => c.confirm(step, shown),
            'a count',
            () => movementFacts(pool),
          );
          // And as it was confirmed, it posts.
          assert.equal((await c.confirm(step, shown)).outcome, 'succeeded');
        },
      );

      await t.test(
        'a line moved twice beside one without a movement is refused',
        async () => {
          const item = await stocked('7', '2.5');
          const step = await c.adjustment([
            { item, quantity: '-1' },
            { item, quantity: '-1' },
          ]);
          const shown = await c.preview(step);
          await oneLineTwice(
            pool,
            () => c.confirm(step, shown),
            'an adjustment',
          );
          assert.equal((await c.confirm(step, shown)).outcome, 'succeeded');
        },
      );

      await t.test(
        'one item twice, out of the books, with cents that do not divide',
        async () => {
          // 3 pieces that cost 10.00 together, of which 1 and 1 are scrapped.
          const item = await stocked('1', '3.34');
          await w.shelf([[item, '2', '3.33']]);
          const step = await c.adjustment([
            { item, quantity: '-1' },
            { item, quantity: '-1' },
          ]);
          await c.post(step);
          const { rows } = await pool.query<{ left: string; gone: string }>(
            `SELECT sum(k.minor_delta)::text AS left,
                    (-sum(k.minor_delta) FILTER (WHERE m.source_record_id = $2))::text AS gone
               FROM platform.inventory_movement_facts m
               JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
              WHERE m.item_id = $1`,
            [item, step.recordId],
          );
          const { left, gone } = rows[0]!;
          assert.ok(['666', '667'].includes(gone), gone);
          assert.equal(Number(left) + Number(gone), 1000);
          // The journal says the same cents, on both sides.
          const booked = { D: 0, C: 0 };
          for (const line of await c.entry(step.recordId)) {
            const [, side, , amount] = line.split(' ');
            booked[side as 'D' | 'C'] += Number(amount);
          }
          assert.deepEqual(booked, { D: Number(gone), C: Number(gone) });
          await w.nothingApart();
        },
      );

      await t.test('a release that names no movement table', async () => {
        const db = await pool.connect();
        try {
          await db.query('BEGIN');
          const { rows } = await db.query<{ grant: string }>(
            `SELECT grant_id::text AS grant,
                    set_config('north_star.tenant_id', tenant_id::text, true),
                    set_config('north_star.environment_id', environment_id::text, true)
               FROM platform.inventory_legacy_posts LIMIT 1`,
          );
          const { rows: yes } = await db.query<{ id: string }>(
            `INSERT INTO platform.inventory_legacy_grants
               SELECT (jsonb_populate_record(g, jsonb_build_object(
                 'grant_id', gen_random_uuid(), 'release_id', gen_random_uuid()))).*
                 FROM platform.inventory_legacy_grants g WHERE g.grant_id = $1
             RETURNING grant_id::text AS id`,
            [rows[0]!.grant],
          );
          await assert.rejects(
            db.query(
              `INSERT INTO platform.inventory_legacy_posts
                 SELECT (jsonb_populate_record(p, jsonb_build_object('grant_id', $2::uuid,
                   'transaction_id', gen_random_uuid(), 'invocation_id', gen_random_uuid()))).*
                   FROM platform.inventory_legacy_posts p WHERE p.grant_id = $1`,
              [rows[0]!.grant, yes[0]!.id],
            ),
            /stockAccounting\.incomplete/u,
            'a posting for a release that names no movement table was let through',
          );
        } finally {
          await db.query('ROLLBACK');
          db.release();
        }
      });

      await t.test('nobody states the columns: the database does', async () => {
        const db = await pool.connect();
        try {
          await db.query('BEGIN');
          const { rows: was } = await db.query<{ grant: string; own: unknown }>(
            'SELECT grant_id::text AS grant, moved AS own FROM platform.inventory_legacy_posts LIMIT 1',
          );
          assert.ok(was[0]!.own);
          // As every posting does: the company whose release is read.
          await db.query(
            `SELECT set_config('north_star.tenant_id', tenant_id::text, true),
                    set_config('north_star.environment_id', environment_id::text, true)
               FROM platform.inventory_legacy_posts WHERE grant_id = $1`,
            [was[0]!.grant],
          );
          // The yes first, by itself: the database reads the release from it.
          const { rows: yes } = await db.query<{ id: string }>(
            `INSERT INTO platform.inventory_legacy_grants
               SELECT (jsonb_populate_record(g, jsonb_build_object('grant_id', gen_random_uuid()))).*
                 FROM platform.inventory_legacy_grants g WHERE g.grant_id = $1
             RETURNING grant_id::text AS id`,
            [was[0]!.grant],
          );
          const { rows } = await db.query<{ kept: unknown }>(
            `INSERT INTO platform.inventory_legacy_posts
               SELECT (jsonb_populate_record(p, jsonb_build_object('grant_id', $2::uuid,
                 'transaction_id', gen_random_uuid(), 'invocation_id', gen_random_uuid(),
                 'moved', '{"another":{"quantity":"another"}}'::jsonb))).*
                 FROM platform.inventory_legacy_posts p WHERE p.grant_id = $1
             RETURNING moved AS kept`,
            [was[0]!.grant, yes[0]!.id],
          );
          assert.deepEqual(rows[0]!.kept, was[0]!.own);
        } finally {
          await db.query('ROLLBACK');
          db.release();
        }
      });

      await t.test('no login writes those columns', async () => {
        for (const tab of [
          'inventory_legacy_posts',
          'stock_accounting_obligations',
        ])
          for (const login of [
            'north_star_runtime',
            'north_star_module_runtime',
          ])
            for (const right of ['INSERT', 'UPDATE', 'DELETE'])
              assert.equal(
                (
                  await pool.query<{ may: boolean }>(
                    `SELECT has_table_privilege($1, 'platform.' || $2, $3)
                         OR has_any_column_privilege($1, 'platform.' || $2, 'UPDATE') AS may`,
                    [login, tab, right],
                  )
                ).rows[0]!.may,
                false,
                `${login} ${right} ${tab}`,
              );
      });
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);
