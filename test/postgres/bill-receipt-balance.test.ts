// postgres-suite: postgres-91 (estimate 120 s)
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { COMPANY } from '../agent/agent-world.js';
import { actualReceiptBooks } from '../helpers/actual-receipt-books.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { stockReceipts } from '../helpers/stock-books-fixture.js';

async function waitForBlock(
  db: PoolClient,
  check: string,
  values: number[],
  pending: Promise<unknown>,
  why: string,
) {
  let done = false;
  const finish = () => {
    done = true;
  };
  void pending.then(finish, finish);
  for (let i = 0; i < 10000 && !done; i++) {
    await db.query('SELECT pg_stat_clear_snapshot()');
    const row = (await db.query<{ pid: number }>(check, values)).rows[0];
    if (row) return row.pid;
    await setImmediate();
  }
  assert.fail(why);
}

test('a locked bill read waits for the earlier receipt reversal and sees its retirement', async () => {
  await withStockDocuments(
    false,
    async (w) => {
      const { pool, scope, master } = w;
      await actualReceiptBooks(pool, scope);
      const books = stockReceipts(w, await master('party'));
      const receipt = await books.receive(
        [
          { quantity: '2', unitCost: '4' },
          { quantity: '2', unitCost: '4' },
        ],
        COMPANY,
      );
      assert.equal(receipt.result.outcome, 'succeeded');
      const db = await pool.connect();
      const bill = await pool.connect();
      try {
        assert.deepEqual(
          (
            await db.query(
              `SELECT rolname FROM pg_roles
           WHERE rolname IN ('north_star_runtime','north_star_module_runtime')
             AND has_function_privilege(oid,'north_star_internal.bill_lock_receipts(uuid,text,uuid[])','EXECUTE')`,
            )
          ).rows,
          [],
          'a runtime role could call the private credit lock',
        );
        const credits = (
          await db.query<{
            movement_id: string;
            source_line_id: string;
            clearing_account_id: string;
          }>(
            'SELECT movement_id,source_line_id,clearing_account_id FROM platform.stock_clearing_entitlements WHERE source_record_id=$1 ORDER BY movement_id',
            [receipt.receipt],
          )
        ).rows;
        assert.equal(credits.length, 2);
        const ids = credits.map((r) => r.movement_id);
        const mirror = await books.reversal(
          receipt,
          credits.map((r) => ({
            orderLine: receipt.receiptLines.indexOf(r.source_line_id),
            movement: r.movement_id,
            quantity: '-2',
          })),
          COMPANY,
        );
        const start = async () => {
          await bill.query('BEGIN');
          return (
            await bill.query<{ pid: number }>(
              `SELECT pg_backend_pid() AS pid,set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)`,
              [scope.t, scope.e],
            )
          ).rows[0]!.pid;
        };
        const read = () =>
          bill.query(
            `SELECT movement_id,clearing_account_id,open_quantity::integer AS units,open_minor::text AS cents
 FROM north_star_internal.bill_lock_receipts($1,'CAD',$2)`,
            [COMPANY, [...ids].reverse()],
          );
        await start();
        assert.deepEqual(
          (await read()).rows,
          credits.map(({ movement_id, clearing_account_id }) => ({
            movement_id,
            clearing_account_id,
            units: 2,
            cents: '800',
          })),
          'the locked read lost the original clearing account or balance',
        );
        for (const id of ids) {
          await assert.rejects(
            db.query(
              'SELECT FROM platform.stock_clearing_entitlements WHERE movement_id=$1 FOR KEY SHARE NOWAIT',
              [id],
            ),
            { code: '55P03' },
            'the bill did not hold every receipt for update',
          );
        }
        await bill.query('ROLLBACK');
        // Observe lock order independently. With only the higher credit held,
        // a blocked reader must already own the lower one. Blocker identity
        // alone cannot distinguish which credit the reader requested first.
        const observer = await start();
        await db.query('BEGIN');
        await db.query(
          'SELECT FROM platform.stock_clearing_entitlements WHERE movement_id=$1 FOR UPDATE',
          [ids[1]],
        );
        const ordered = read();
        try {
          await waitForBlock(
            db,
            'SELECT $1::int AS pid WHERE pg_backend_pid()=ANY(pg_blocking_pids($1))',
            [observer],
            ordered,
            'the bill did not wait for the higher movement',
          );
          await assert.rejects(
            db.query(
              'SELECT FROM platform.stock_clearing_entitlements WHERE movement_id=$1 FOR KEY SHARE NOWAIT',
              [ids[0]],
            ),
            { code: '55P03' },
            'the bill had not locked the lower movement before waiting',
          );
        } finally {
          await db.query('ROLLBACK');
          await ordered.catch(() => undefined);
          await bill.query('ROLLBACK');
        }
        assert.equal((await ordered).rowCount, 2);
        await bill.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
        await assert.rejects(
          read(),
          /billClaim[.]freshReadRequired/u,
          'the bill accepted a stale transaction snapshot',
        );
        await bill.query('ROLLBACK');
        const reader = await start();
        // Stop the real mirror on the second credit after it has locked the first.
        // The bill asks in reverse order. It must wait on the mirror, not this barrier.
        await db.query('BEGIN');
        await db.query(
          'SELECT FROM platform.stock_clearing_entitlements WHERE movement_id=$1 FOR NO KEY UPDATE',
          [ids[1]],
        );
        const posting = books.submit(mirror);
        let incoming: ReturnType<typeof read> | undefined;
        try {
          const writer = await waitForBlock(
            db,
            'SELECT pid FROM pg_stat_activity WHERE pg_backend_pid()=ANY(pg_blocking_pids(pid))',
            [],
            posting,
            'the reversal did not reach its second credit',
          );
          incoming = read();
          await waitForBlock(
            db,
            `SELECT $1::int AS pid WHERE $2::int=ANY(pg_blocking_pids($1)) AND NOT pg_backend_pid()=ANY(pg_blocking_pids($1))`,
            [reader, writer],
            incoming,
            'the bill did not wait on the real reversal',
          );
        } finally {
          await db.query('ROLLBACK');
          await posting.catch(() => undefined);
          if (incoming) await incoming.catch(() => undefined);
        }
        const result = await posting;
        assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
        await assert.rejects(
          incoming!,
          /billClaim[.]entitlementUnavailable/u,
          'the waiting bill read a retired receipt',
        );
        assert.equal(
          (
            await db.query(
              'SELECT FROM platform.stock_clearing_retirements WHERE movement_id=ANY($1)',
              [ids],
            )
          ).rowCount,
          2,
        );
      } finally {
        await db.query('ROLLBACK').catch(() => undefined);
        await bill.query('ROLLBACK').catch(() => undefined);
        db.release();
        bill.release();
      }
    },
    false,
    'enrol',
  );
});
