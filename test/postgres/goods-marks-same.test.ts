// postgres-suite: postgres-561 (estimate 180 s)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Pool, PoolClient } from 'pg';
import { COMPANY } from '../agent/agent-world.js';
import {
  goodsMarksDesign,
  goodsMarksWorld,
} from '../helpers/goods-marks-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { withSupplierCredit } from '../helpers/supplier-credit-world.js';
import { supplierTaxShop } from '../helpers/supplier-tax-world.js';

const inner = 'north_star_internal.';
/** One function as an earlier migration left it. */
function before(file: string, name: string, ending = 'END $$;') {
  const sql = readFileSync(`db/migrations/${file}.sql`, 'utf8');
  const at = new RegExp(
    `CREATE (?:OR REPLACE )?FUNCTION ${name.replaceAll('.', '\\.')}\\(`,
    'u',
  ).exec(sql);
  assert.ok(at, `${name} is not in ${file}`);
  const end = sql.indexOf(ending, at.index);
  assert.ok(end > at.index);
  return sql
    .slice(at.index, end + ending.length)
    .replace(/^CREATE FUNCTION/u, 'CREATE OR REPLACE FUNCTION');
}
/** Every function migration 0326 states again that plans or books, each from the
 * text it replaced, and the goods' marks not worked out at all. */
const EARLIER = [
  'DROP TRIGGER stock_marks_fixed ON platform.stock_accounting_obligations',
  before('0202_stock_issue_cost_object', inner + 'stock_books_write'),
  before('0309_opening_stock', inner + 'stock_book_difference'),
  before('0261_stock_cost_additions', inner + 'stock_cost_plan'),
  before('0288_stock_finish', inner + 'stock_finish_lines', '\n$$;'),
  before('0288_stock_finish', inner + 'stock_finish_plan'),
  before('0317_supplier_tax', inner + 'open_item_post_credit_plan'),
  before('0325_result_marks', inner + 'ledger_mark_copied', 'false END $$;'),
  before('0325_result_marks', inner + 'ledger_mark_derived'),
];

/** The same question under the functions of today and, in the same database,
 * under those of before; nothing of either stays. */
async function same(
  pool: Pool,
  person: readonly string[],
  what: string,
  ask: (client: PoolClient) => Promise<unknown>,
) {
  const answer = async (statements: readonly string[]) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        person.slice(0, 3),
      );
      for (const statement of statements) await client.query(statement);
      return await ask(client);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  };
  const now = await answer([]);
  assert.match(JSON.stringify(now), /[0-9a-f]{64}/u, `${what}: no digest`);
  assert.deepEqual(now, await answer(EARLIER), `${what} has other bytes`);
}
const booked = async (client: PoolClient, transaction: string) =>
  (
    await client.query(
      `SELECT x.inputs_digest,l.line_number,l.side,l.amount,l.role_id,s.members
         FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
         LEFT JOIN platform.ledger_dimension_sets s ON s.set_id=l.dimension_set_id
        WHERE x.record_id=$1 ORDER BY x.entry_number DESC,l.line_number LIMIT 4`,
      [transaction],
    )
  ).rows;

// SHOP-RESULT-2: a company that names no kind plans and books its goods to the
// byte as before, digests included.
test(
  'without a kind goods are planned and booked with the same bytes',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'goods-marks-same',
      async ({ connection, pool }) => {
        const w = await goodsMarksWorld(
          'goods-marks-same',
          connection,
          pool,
          goodsMarksDesign(true),
        );
        try {
          const person = await w.runtime.entry.run(w.manager, (view) =>
            Promise.resolve([
              view.tenantId,
              view.environmentId,
              view.principalId,
              view.release.releaseId,
            ]),
          );
          const transactionOf = async (document: string) =>
            (
              await pool.query<{ id: string }>(
                'SELECT DISTINCT transaction_id AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1',
                [document],
              )
            ).rows[0]!.id;
          // A place and a job name a shop; the company keeps no result by it.
          const north = await w.shelfOf('NORTH', w.names.North);
          const [bar, kit, held, frame] = [
            await w.item('BAR'),
            await w.item('KIT'),
            await w.item('HELD'),
            await w.item('FRAME'),
          ];
          const truck = await w.shelfAt(north, [
            [bar, '10', '12.34'],
            [kit, '3', '7.01'],
            [held, '3', '3.33'],
          ]);

          await w.accountActive('5000', false);
          const slip = await w.takeFrom(
            await w.jobFor('Held', w.names.South, [[held, '2']]),
            [north],
          );
          await w.accountActive('5000', true);
          const waits = await transactionOf(slip);
          await t.test('goods taken, booked when released', () =>
            same(pool, person, 'a take', async (client) => {
              await client.query(
                `SELECT ${inner}stock_release_hold($1,$2,date_trunc('day',clock_timestamp())+interval '1 day')`,
                [COMPANY, waits],
              );
              return booked(client, waits);
            }),
          );
          await w.release(slip);

          const { recordId: job } = await w.making('Job', frame, '1', [
            [bar, '4'],
            [kit, '1'],
          ]);
          await w.takeFrom(job, [north, north]);
          const bill = await w.outsideBill(null, '10.01');
          const { rows } = await pool.query<{ id: string }>(
            'SELECT movement_id AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1 AND item_id=$2',
            [truck, bar],
          );
          await t.test('a later cost of goods partly gone', () =>
            same(
              pool,
              person,
              'a later cost',
              async (client) =>
                (
                  await client.query(
                    `SELECT ${inner}stock_cost_plan($1,$2,'northstar.app:entity.custom_outside_bill',$3,$4) AS plan`,
                    [
                      person[3],
                      COMPANY,
                      bill,
                      JSON.stringify({
                        amount: '10.01',
                        split: 'quantity',
                        receipts: rows[0]!.id,
                      }),
                    ],
                  )
                ).rows,
            ),
          );
          await t.test('a job finished into stock', () =>
            same(
              pool,
              person,
              'a finish',
              async (client) =>
                (
                  await client.query(
                    `SELECT ${inner}stock_finish_plan($1,$2,$3,$4,$5,1,NULL,(now()+interval '1 day')::date) AS plan`,
                    [person[3], w.IDS.finish, COMPANY, job, frame],
                  )
                ).rows,
            ),
          );

          const c = await w.counts();
          const count = await c.reviewed([{ item: kit, physical: '1' }], {
            location: north,
          });
          await c.post(count);
          const counted = await transactionOf(count.recordId);
          const again = async (client: PoolClient, transaction: string) => {
            // Its first booking is taken away, as if it were not made yet.
            await client.query('SET LOCAL session_replication_role=replica');
            for (const table of [
              'stock_accounting_outcomes',
              'stock_accounting_obligations',
              'stock_books_claims',
            ])
              await client.query(
                `DELETE FROM platform.${table} WHERE transaction_id=$1`,
                [transaction],
              );
            await client.query(
              'DELETE FROM platform.inventory_cost_components WHERE movement_id IN (SELECT movement_id FROM platform.inventory_movement_facts WHERE transaction_id=$1)',
              [transaction],
            );
            await client.query(
              'UPDATE platform.ledger_entries SET record_id=gen_random_uuid() WHERE record_id=$1',
              [transaction],
            );
            await client.query('SET LOCAL session_replication_role=origin');
            await client.query(
              `SELECT ${inner}stock_book_difference(g,$1,true) FROM platform.inventory_legacy_grants g JOIN platform.inventory_legacy_posts p USING (grant_id) WHERE p.transaction_id=$1`,
              [transaction],
            );
            return booked(client, transaction);
          };
          await t.test('a counted difference', () =>
            same(pool, person, 'a count', (client) => again(client, counted)),
          );
          const back = await c.reversal(count.recordId, north);
          await c.post(back);
          const undone = await transactionOf(back.recordId);
          await t.test('and its undo', () =>
            same(pool, person, 'the undo of a count', (client) =>
              again(client, undone),
            ),
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'without a kind a supplier credit for goods is planned with the same bytes',
  { timeout: 900_000 },
  async () => {
    await withSupplierCredit('goods-marks-same-credit', async (w) => {
      const { op, bought, draft, back, credit } = await supplierTaxShop(w);
      const lot = await bought('10', '5');
      await w.confirm(
        await draft(lot, '10', '5', '50', undefined),
        op.issueBill,
      );
      const given = await credit(await back(lot, '4'), '4', '18');
      const { rows } = await w.pool.query<{ release: string; who: string }>(
        `SELECT p.release_id AS release,(SELECT principal_id FROM platform.inventory_document_grants LIMIT 1) AS who FROM platform.active_release_pointers p`,
      );
      await same(
        w.pool,
        [...w.keys.slice(0, 2), rows[0]!.who],
        'a credit',
        async (client) =>
          (
            await client.query(
              'SELECT platform.open_item_post_preview($1,$2,$3,$4) AS plan',
              [rows[0]!.release, op.issueCredit, given, COMPANY],
            )
          ).rows,
      );
    });
  },
);
