// postgres-suite: postgres-817 (estimate 60 s)
/**
 * COUNT-SPEED-1: posting a stock document asks and writes for all its lines
 * together. What is held here is not a time, which a busy machine decides, but
 * how many statements are sent under the stock locks: as many for twelve lines
 * as for three, for every kind of document. And that together loses nothing:
 * the same stock twice in one document, a line that is refused, two documents
 * over the same items at one moment, a second press.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import { fulfillmentTable } from '../../packages/postgres-provider/src/fulfillment.js';
import { COMPANY } from '../agent/agent-world.js';
import { countBooks, type Step } from '../helpers/count-books-world.js';
import { countOrder } from '../helpers/count-order-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { partReturns } from '../helpers/part-return-world.js';
import { stockReceipts } from '../helpers/stock-books-fixture.js';

/** One key for each stock is taken one by one, in their order: that stays. */
const STOCK_KEY = /pg_advisory_xact_lock\(\$1::integer, \$2::integer\)/u;

/** What this process sends while somebody listens. Set before the first
 * connection: the program keeps a client's `query` as it is then. */
let listening: string[] | null = null;
/** What the program states of a confirmed document, changed on its way. */
let restate: ((review: { lines: Record<string, object> }) => void) | null =
  null;
const proto = pg.Client.prototype as unknown as {
  query: (...given: unknown[]) => unknown;
};
const real = proto.query;
proto.query = function (this: unknown, ...given) {
  const [first] = given;
  const text =
    typeof first === 'string'
      ? first
      : (first as { text?: string } | undefined)?.text;
  if (text !== undefined && !STOCK_KEY.test(text)) listening?.push(text);
  if (restate && text?.includes('platform.stock_attest_legacy(')) {
    const values = [...(given[1] as unknown[])];
    const review = JSON.parse(String(values.at(-1))) as Parameters<
      typeof restate
    >[0];
    restate(review);
    values[values.length - 1] = JSON.stringify(review);
    return real.call(this, first, values, ...given.slice(2));
  }
  return real.apply(this, given);
};
async function sent(run: () => Promise<unknown>): Promise<string[]> {
  const texts: string[] = [];
  listening = texts;
  try {
    await run();
  } finally {
    listening = null;
  }
  assert.ok(
    texts.some((text) => /^\s*INSERT INTO "north_star_module"/u.test(text)),
    'the posting itself was heard',
  );
  return texts;
}

/** The same statements for few lines as for many: names what grew. */
function asMany(few: readonly string[], many: readonly string[], of: string) {
  const count = (texts: readonly string[]) => {
    const seen = new Map<string, number>();
    for (const text of texts) seen.set(text, (seen.get(text) ?? 0) + 1);
    return seen;
  };
  const before = count(few);
  const grown = [...count(many)].flatMap(([text, times]) =>
    times > (before.get(text) ?? 0) + 1
      ? [`${String(before.get(text) ?? 0)} -> ${String(times)}: ${text}`]
      : [],
  );
  assert.deepEqual(grown, [], `${of}: a statement for each line`);
}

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

test('COUNT-SPEED-1 in the books', { timeout: 600_000 }, async (t) =>
  withStockDocuments(
    'part',
    async (w) => {
      const p = await partReturns(w, true);
      const c = await countBooks(w, p);
      await c.account();
      const { rows: parties } = await w.pool.query<{ id: string }>(
        `SELECT record_id::text AS id FROM ${fulfillmentTable(
          w.f.storage.entities.find(({ entityId }) =>
            entityId.endsWith(':entity.party'),
          )!,
        )} LIMIT 1`,
      );
      const supplier = parties[0]!.id;
      const received = async (count: number) => {
        const item = await p.newItem();
        const receipts = stockReceipts({ ...w, item }, supplier);
        // Thirds of a cent, so that a share that is off would show.
        const drafted = await receipts.draft(
          Array.from({ length: count }, (_, k) => ({
            quantity: '3',
            unitCost: `${String(k + 1)}.3333`,
          })),
          COMPANY,
        );
        const posted = await sent(async () => {
          const done = await receipts.submit(drafted.input);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        });
        return { item, posted };
      };
      const counted = async (list: readonly string[], physical: string) => {
        const step = await c.reviewed(list.map((item) => ({ item, physical })));
        const shown = await c.preview(step);
        const posted = await sent(async () => {
          const done = await c.confirm(step, shown);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        });
        return { step, posted };
      };

      await t.test('as many for twelve lines as for three', async () => {
        await received(1);
        const few = await received(3);
        const many = await received(12);
        asMany(few.posted, many.posted, 'a receipt');
        const list = async (count: number) => {
          const made: string[] = [];
          for (let k = 0; k < count; k += 1) {
            const item = await p.newItem();
            await p.receive(item, [['7', '2.67']]);
            made.push(item);
          }
          return made;
        };
        await counted(await list(1), '6');
        asMany(
          (await counted(await list(3), '6')).posted,
          (await counted(await list(12), '6')).posted,
          'a count in the books',
        );
        await p.agrees('after the counts');
      });

      await t.test(
        'the check reads its columns beside the posting',
        async () => {
          const item = await p.newItem();
          await p.receive(item, [['7', '2.67']]);
          const other = await p.newItem();
          await p.receive(other, [['4', '1.01']]);
          // One line with a difference, and one that moves nothing and has no fact.
          const step = await c.reviewed([
            { item, physical: '6' },
            { item: other, physical: '4' },
          ]);
          await c.post(step);
          assert.deepEqual(await c.entry(step.recordId), [
            'stock.difference D stock_differences 267',
            'stock.difference C inventory_asset 267',
          ]);
          const { rows } = await w.pool.query<{ tab: string; moved: unknown }>(
            `SELECT p.movement_table::text AS tab, p.moved
             FROM platform.inventory_legacy_posts p
             JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
            WHERE m.source_record_id = $1`,
            [step.recordId],
          );
          const movement = w.f.storage.entities.find(({ entityId }) =>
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
          const item = await p.newItem();
          await p.receive(item, [['7', '2.67']]);
          const step = await c.reviewed([{ item, physical: '6' }]);
          const shown = await c.preview(step);
          const facts = async () =>
            (
              await w.pool.query<{ n: string }>(
                'SELECT count(*)::text AS n FROM platform.inventory_movement_facts',
              )
            ).rows[0]!.n;
          const before = await facts();
          const oneMore = async (run: () => Promise<unknown>, what: string) => {
            restate = ({ lines }) => {
              lines['999'] = Object.values(lines)[0]!;
            };
            try {
              await assert.rejects(
                run(),
                /INVENTORY_STOCK_ACCOUNTING_INCOMPLETE/u,
                `${what} was posted`,
              );
            } finally {
              restate = null;
            }
            assert.equal(await facts(), before, what);
          };
          await oneMore(() => c.confirm(step, shown), 'a count');
          const receipts = stockReceipts({ ...w, item }, supplier);
          const drafted = await receipts.draft(
            [{ quantity: '3', unitCost: '1.01' }],
            COMPANY,
          );
          await oneMore(async () => {
            const done = await receipts.submit(drafted.input);
            assert.equal(done.outcome, 'succeeded');
          }, 'a receipt');
          // And as it was confirmed, it posts.
          assert.equal((await c.confirm(step, shown)).outcome, 'succeeded');
        },
      );

      await t.test('nobody states the columns: the database does', async () => {
        const db = await w.pool.connect();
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
                  await w.pool.query<{ may: boolean }>(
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
    true,
    'enrol',
  ),
);
