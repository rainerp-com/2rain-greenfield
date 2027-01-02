// postgres-suite: postgres-674 (estimate 108 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import { actualReceiptBooks } from '../helpers/actual-receipt-books.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { withStagedBill } from '../helpers/stage-receipt-bill.js';
import { stockReceipts } from '../helpers/stock-books-fixture.js';

test('a receipt reversal refuses a live bill even with zero cents consumed', async () => {
  await withStockDocuments(
    false,
    async (w) => {
      const { pool, scope, master } = w;
      await actualReceiptBooks(pool, scope);
      const books = stockReceipts(w, await master('party'));
      const keys = [scope.t, scope.e];
      const db = await pool.connect();
      try {
        await db.query(
          "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
          keys,
        );
        const movements = async (id: string) =>
          (
            await db.query<{ movement_id: string }>(
              'SELECT movement_id FROM platform.inventory_movement_facts WHERE source_record_id=$1',
              [id],
            )
          ).rows;
        const reconcile = async () =>
          (
            await db.query(
              'SELECT * FROM north_star_internal.stock_books_reconcile($1)',
              [COMPANY],
            )
          ).rows;
        const outcome = async (id: string) =>
          (
            await db.query(
              `SELECT o.transaction_id FROM platform.stock_accounting_outcomes o
     JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
     WHERE m.source_record_id=$1`,
              [id],
            )
          ).rows;
        const received = await books.receive(
          [{ quantity: '2', unitCost: '4' }],
          COMPANY,
        );
        assert.equal(received.result.outcome, 'succeeded');
        const [source] = await movements(received.receipt);
        const mirror = await books.reversal(
          received,
          [
            {
              orderLine: 0,
              movement: source!.movement_id,
              quantity: '-2',
            },
          ],
          COMPANY,
        );
        const before = await reconcile();
        const state = async () =>
          (
            await db.query(
              `SELECT (SELECT count(*) FROM platform.stock_clearing_retirements WHERE movement_id=$1) AS retired,
                    (SELECT count(*) FROM platform.bill_clearing_settlements WHERE movement_id=$1) AS billed,
                    (SELECT count(*) FROM platform.ledger_entries WHERE tenant_id=$2 AND environment_id=$3) AS journals`,
              [source!.movement_id, ...keys],
            )
          ).rows;
        const balances = await state();
        await withStagedBill(db, () => books.submit(mirror));
        assert.deepEqual(
          await movements(mirror.recordId),
          [],
          'refusal left a stock movement',
        );
        assert.deepEqual(
          await outcome(mirror.recordId),
          [],
          'refusal left a posting outcome',
        );
        assert.deepEqual(
          await state(),
          balances,
          'refusal left a retirement, settlement or journal',
        );
        assert.deepEqual(
          await reconcile(),
          before,
          'refusal changed the books',
        );
        const posted = await books.submit(mirror);
        assert.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
        assert.equal(
          (await state())[0].retired,
          '1',
          'the unbilled receipt could not be reversed',
        );
        assert.deepEqual(
          (await reconcile()).map((r) => [
            r.asset_minor,
            r.clearing_minor,
            r.difference,
          ]),
          [['0', '0', '0']],
          'the successful retry did not balance',
        );
      } finally {
        db.release();
      }
    },
    false,
    'enrol',
  );
});
