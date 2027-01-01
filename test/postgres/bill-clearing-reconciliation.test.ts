// postgres-suite: postgres-386 (estimate 90 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import { actualReceiptBooks } from '../helpers/actual-receipt-books.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { stockReceipts } from '../helpers/stock-books-fixture.js';

// BILL-CLEARING-RECONCILE-1. Real receipts and a real full reversal are booked
// through the stock adapter. No bill writer exists yet, so every settlement
// here is staged by direct insert inside a rolled-back transaction, and the
// read must report it as unposted, never as balanced relief.
test('every receipt clearing account reconciles against its journal lines', async () => {
  await withStockDocuments(
    false,
    async (w) => {
      const { pool, scope, master } = w;
      const books = await actualReceiptBooks(pool, scope);
      const receipts = stockReceipts(w, await master('party'));
      const db = await pool.connect();
      try {
        await db.query(
          "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
          [scope.t, scope.e],
        );
        const clearing = (
          await db.query<{ clearing_account: string }>(
            'SELECT clearing_account FROM platform.stock_accounting_companies WHERE company_id=$1',
            [COMPANY],
          )
        ).rows[0]!.clearing_account;
        const reconcile = async (company: string = COMPANY) =>
          (
            await db.query(
              'SELECT * FROM north_star_internal.bill_clearing_reconcile($1)',
              [company],
            )
          ).rows;
        const unmatched = async (company: string = COMPANY) =>
          (
            await db.query(
              `SELECT problem,entry_id,line_number,movement_id,settlement_id,amount_minor::text
               FROM north_star_internal.bill_clearing_unmatched($1)
               ORDER BY problem,amount_minor,settlement_id`,
              [company],
            )
          ).rows;
        // Independent of the function: the account's credit-positive balance.
        const journal = async () =>
          (
            await db.query<{ net: string | null }>(
              `SELECT sum(CASE side WHEN 'C' THEN amount ELSE -amount END)::text AS net
               FROM platform.ledger_lines WHERE (tenant_id,environment_id,company_id,account_id)=($1,$2,$3,$4)`,
              [scope.t, scope.e, COMPANY, clearing],
            )
          ).rows[0]!.net;
        const row = (values: Record<string, string | null>) => ({
          account_id: clearing,
          currency_code: 'CAD',
          ledger_minor: '0',
          opening_minor: '0',
          receipt_minor: '0',
          reversal_minor: '0',
          billed_minor: '0',
          netted_minor: '0',
          unexplained_minor: '0',
          entitlement_minor: '0',
          retired_minor: '0',
          held_minor: '0',
          settled_minor: '0',
          unbilled_minor: '0',
          expected_minor: '0',
          credit_expected_minor: '0',
          difference: '0',
          unmatched_count: '0',
          first_unmatched: null,
          ...values,
        });
        const rollback = async (work: () => Promise<void>) => {
          await db.query('BEGIN');
          try {
            await work();
          } finally {
            await db.query('ROLLBACK');
          }
        };

        // Private: invoker rights, read-only, no runtime execution.
        assert.deepEqual(
          (
            await db.query(
              `SELECT p.proname,p.prosecdef,p.provolatile,
                 has_function_privilege('north_star_runtime',p.oid,'EXECUTE') AS runtime,
                 has_function_privilege('north_star_module_runtime',p.oid,'EXECUTE') AS module
               FROM pg_proc p WHERE p.pronamespace='north_star_internal'::regnamespace
                 AND p.proname IN ('bill_clearing_line_links','bill_clearing_reconcile','bill_clearing_unmatched') ORDER BY p.proname`,
            )
          ).rows,
          ['line_links', 'reconcile', 'unmatched'].map((name) => ({
            proname: 'bill_clearing_' + name,
            prosecdef: false,
            provolatile: 's',
            runtime: false,
            module: false,
          })),
          'the reconciliation gained authority',
        );

        // Opening state after enrolment: the designated account is listed at
        // zero even with no currency, no line and no entitlement.
        assert.deepEqual(
          await reconcile(),
          [row({ currency_code: null })],
          'an idle clearing account was dropped',
        );

        const one = await receipts.receive(
          [{ quantity: '2', unitCost: '4' }],
          COMPANY,
        );
        assert.equal(one.result.outcome, 'succeeded');
        const two = await receipts.receive(
          [
            { quantity: '1', unitCost: '5' },
            { quantity: '2', unitCost: '5' },
          ],
          COMPANY,
        );
        assert.equal(two.result.outcome, 'succeeded');
        const moved = async (record: string) =>
          (
            await db.query<{
              movement_id: string;
              original_entry_id: string;
              original_line_number: number;
              amount_minor: string;
            }>(
              `SELECT movement_id,original_entry_id,original_line_number,amount_minor::text
               FROM platform.stock_clearing_entitlements WHERE source_record_id=$1
               ORDER BY original_line_number`,
              [record],
            )
          ).rows;
        const [a] = await moved(one.receipt);
        const lines = await moved(two.receipt);
        const b1 = lines.find((l) => l.amount_minor === '500');
        const b2 = lines.find((l) => l.amount_minor === '1000');
        assert.ok(a && b1 && b2 && lines.length === 2);
        assert.equal(a.amount_minor, '800');
        assert.equal(await journal(), '2300');
        const received = row({
          ledger_minor: '2300',
          receipt_minor: '2300',
          entitlement_minor: '2300',
          unbilled_minor: '2300',
          expected_minor: '2300',
        });
        assert.deepEqual(
          await reconcile(),
          [received],
          'the receipt credits did not reconcile',
        );
        assert.deepEqual(await unmatched(), []);

        const mirror = await receipts.reversal(
          one,
          [{ orderLine: 0, movement: a.movement_id, quantity: '-2' }],
          COMPANY,
        );
        assert.equal((await receipts.submit(mirror)).outcome, 'succeeded');
        assert.equal(await journal(), '1500');
        const reversed = row({
          ledger_minor: '1500',
          receipt_minor: '2300',
          reversal_minor: '-800',
          entitlement_minor: '2300',
          retired_minor: '800',
          unbilled_minor: '1500',
          expected_minor: '1500',
        });
        assert.deepEqual(
          await reconcile(),
          [reversed],
          'the full receipt reversal did not net its credit',
        );
        assert.deepEqual(await unmatched(), []);

        // Staged bills cannot commit (0174 bill_claim_posted). Partial, full
        // and void settlements show as unposted and as a difference.
        await rollback(async () => {
          const claim = async (voiding = false) => {
            const id = randomUUID();
            await db.query(
              `INSERT INTO platform.bill_clearing_claims
                (tenant_id,environment_id,company_id,claim_id,entity_id,record_id,reason_code,
                 grant_id,release_id,original_entry_id,inputs_digest)
               SELECT $1,$2,$3,$4,'test.bill',$5,$6,gen_random_uuid(),release_id,$7,repeat('0',64)
               FROM platform.stock_accounting_companies WHERE company_id=$3`,
              [
                scope.t,
                scope.e,
                COMPANY,
                id,
                voiding ? billRecord : randomUUID(),
                voiding ? 'openItem.void' : 'openItem.issue',
                voiding ? randomUUID() : null,
              ],
            );
            return id;
          };
          const billRecord = randomUUID();
          const settle = async (
            claimId: string,
            movement: string,
            line: string,
            units: string,
            cents: number,
            reverse: string | null = null,
          ) => {
            const id = randomUUID();
            await db.query(
              `INSERT INTO platform.bill_clearing_settlements
                (tenant_id,environment_id,company_id,claim_id,settlement_id,movement_id,bill_line_id,
                 currency_code,quantity,clearing_minor,line_cost_minor,price_variance_minor,
                 tax_variance_minor,reversal_of)
               VALUES ($1,$2,$3,$4,$5,$6,$7,'CAD',$8,$9,$9,0,0,$10)`,
              [
                scope.t,
                scope.e,
                COMPANY,
                claimId,
                id,
                movement,
                line,
                units,
                cents,
                reverse,
              ],
            );
            return id;
          };
          const issue = randomUUID();
          await db.query(
            `INSERT INTO platform.bill_clearing_claims
              (tenant_id,environment_id,company_id,claim_id,entity_id,record_id,reason_code,
               grant_id,release_id,inputs_digest)
             SELECT $1,$2,$3,$4,'test.bill',$5,'openItem.issue',gen_random_uuid(),release_id,repeat('0',64)
             FROM platform.stock_accounting_companies WHERE company_id=$3`,
            [scope.t, scope.e, COMPANY, issue, billRecord],
          );
          const partialLine = randomUUID();
          const partial = await settle(
            issue,
            b2.movement_id,
            partialLine,
            '1',
            500,
          );
          assert.deepEqual(
            await reconcile(),
            [
              {
                ...reversed,
                settled_minor: '500',
                unbilled_minor: '1000',
                expected_minor: '1000',
                difference: '500',
                unmatched_count: '1',
                first_unmatched: 'unpostedSettlement:' + partial,
              },
            ],
            'a staged partial bill reconciled without a journal',
          );
          const full = await settle(
            issue,
            b1.movement_id,
            randomUUID(),
            '1',
            500,
          );
          const rest = await settle(
            issue,
            b2.movement_id,
            randomUUID(),
            '1',
            500,
          );
          const settledAll = await reconcile();
          assert.deepEqual(
            settledAll,
            [
              {
                ...reversed,
                settled_minor: '1500',
                unbilled_minor: '0',
                expected_minor: '0',
                difference: '1500',
                unmatched_count: '3',
                first_unmatched: settledAll[0].first_unmatched,
              },
            ],
            'a staged full bill reconciled without a journal',
          );
          assert.deepEqual(
            (await unmatched()).map((p) => [
              p.problem,
              p.settlement_id,
              p.amount_minor,
            ]),
            [partial, full, rest]
              .map((id) => ['unpostedSettlement', id, '-500'])
              .sort((x, y) => (x[1]! < y[1]! ? -1 : 1)),
            'an unposted settlement was dropped',
          );
          // A void negates the stored split. The net settles 1000 again.
          const voiding = await claim(true);
          await settle(
            voiding,
            b2.movement_id,
            partialLine,
            '-1',
            -500,
            partial,
          );
          const voided = await reconcile();
          assert.deepEqual(
            [
              voided[0].settled_minor,
              voided[0].unbilled_minor,
              voided[0].difference,
              voided[0].unmatched_count,
            ],
            ['1000', '500', '1000', '4'],
            'a staged void did not net its original or was dropped',
          );
          // The schema itself refuses a second split of one bill line.
          await db.query('SAVEPOINT duplicate');
          await assert.rejects(
            settle(issue, b1.movement_id, partialLine, '1', 1),
            /bill_clearing_settlements/u,
            'a bill line settled twice',
          );
          await db.query('ROLLBACK TO SAVEPOINT duplicate');
        });
        assert.deepEqual(await reconcile(), [reversed]);

        // Damage controls inside a rollback, with triggers off as owner.
        const damaged = async (
          sql: string,
          params: unknown[],
          check: (rows: Record<string, unknown>[]) => void,
        ) =>
          rollback(async () => {
            await db.query('SET LOCAL session_replication_role = replica');
            await db.query(sql, params);
            check(await reconcile());
          });
        const receiptLine = [scope.t, scope.e, b2.original_entry_id];
        await damaged(
          `UPDATE platform.ledger_lines SET amount=amount+1
           WHERE (tenant_id,environment_id,entry_id,line_number)=($1,$2,$3,$4)`,
          [...receiptLine, b2.original_line_number],
          (rows) => {
            assert.deepEqual(
              rows,
              [
                {
                  ...reversed,
                  ledger_minor: '1501',
                  receipt_minor: '1300',
                  unexplained_minor: '1001',
                  difference: '1',
                  unmatched_count: '2',
                  first_unmatched: 'missingReceiptLine:' + b2.movement_id,
                },
              ],
              'a changed receipt credit kept its link',
            );
          },
        );
        await damaged(
          `DELETE FROM platform.ledger_lines
           WHERE (tenant_id,environment_id,entry_id,line_number)=($1,$2,$3,$4)`,
          [...receiptLine, b1.original_line_number],
          (rows) => {
            assert.deepEqual(
              rows,
              [
                {
                  ...reversed,
                  ledger_minor: '1000',
                  receipt_minor: '1800',
                  difference: '-500',
                  unmatched_count: '1',
                  first_unmatched: 'missingReceiptLine:' + b1.movement_id,
                },
              ],
              'a missing receipt credit was dropped',
            );
          },
        );
        // A duplicate credit for one entitlement is unexplained, not absorbed.
        await damaged(
          `INSERT INTO platform.ledger_lines
             (tenant_id,environment_id,entry_id,line_number,company_id,account_id,role_id,
              qualifier,side,currency_code,amount)
           SELECT tenant_id,environment_id,entry_id,99,company_id,account_id,role_id,
              qualifier,side,currency_code,amount
           FROM platform.ledger_lines
           WHERE (tenant_id,environment_id,entry_id,line_number)=($1,$2,$3,$4)`,
          [...receiptLine, b1.original_line_number],
          (rows) => {
            assert.deepEqual(
              rows,
              [
                {
                  ...reversed,
                  ledger_minor: '2000',
                  unexplained_minor: '500',
                  difference: '500',
                  unmatched_count: '1',
                  first_unmatched: 'unexplainedLine:' + b2.original_entry_id,
                },
              ],
              'a duplicate receipt credit was absorbed',
            );
          },
        );
        // A reversal debit that no longer mirrors the entitlement.
        const retired = (
          await db.query<{ entry: string }>(
            'SELECT reversal_entry_id AS entry FROM platform.stock_clearing_retirements WHERE movement_id=$1',
            [a.movement_id],
          )
        ).rows[0]!.entry;
        await damaged(
          `UPDATE platform.ledger_lines SET amount=amount-1
           WHERE (tenant_id,environment_id,entry_id,line_number)=($1,$2,$3,$4)`,
          [scope.t, scope.e, retired, a.original_line_number],
          (rows) => {
            assert.deepEqual(
              rows,
              [
                {
                  ...reversed,
                  ledger_minor: '1501',
                  reversal_minor: '0',
                  unexplained_minor: '-799',
                  difference: '1',
                  unmatched_count: '2',
                  first_unmatched: 'missingReversalLine:' + a.movement_id,
                },
              ],
              'a changed reversal debit kept its link',
            );
          },
        );
        // The schema refuses a second entitlement for one journal line, even
        // for a movement that has none.
        const spare = (
          await db.query<{ id: string }>(
            'SELECT reversal_movement_id AS id FROM platform.stock_clearing_retirements WHERE movement_id=$1',
            [a.movement_id],
          )
        ).rows[0]!.id;
        await rollback(async () => {
          await assert.rejects(
            db.query(
              `INSERT INTO platform.stock_clearing_entitlements
                 SELECT tenant_id,environment_id,company_id,$2,transaction_id,original_entry_id,
                   original_line_number,clearing_account_id,currency_code,amount_minor,quantity,item_id,
                   base_unit_id,source_entity_id,source_record_id,source_line_id
                 FROM platform.stock_clearing_entitlements WHERE movement_id=$1`,
              [b1.movement_id, spare],
            ),
            /duplicate key value violates unique constraint "stock_clearing_entitlements_tenant_id_environment_id_origin_key"/u,
            'one journal line backed two entitlements',
          );
        });

        // Cross-scope: another enrolled company, another environment and an
        // unknown company never contribute rows.
        await rollback(async () => {
          const other = randomUUID();
          const [asset, credit] = [randomUUID(), randomUUID()];
          await db.query(
            'SELECT north_star_internal.ledger_provision_company($1)',
            [other],
          );
          await db.query(
            "SELECT north_star_internal.ledger_set_books_start($1,'2020-01-01')",
            [other],
          );
          for (const [id, code, role] of [
            [asset, '1200', 'inventory_asset'],
            [credit, '2100', 'accrued_liability'],
          ] as const)
            await db.query(
              'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,true)',
              [other, id, code, 'northstar.ledger:role.' + role],
            );
          // The fixture has no second stock legal entity, so designate the
          // other company's accounts directly as owner inside this rollback.
          await db.query(
            'INSERT INTO platform.ledger_origin_accounts VALUES ($1,$2,$3,$4),($1,$2,$3,$5)',
            [scope.t, scope.e, other, asset, credit],
          );
          await db.query(
            `INSERT INTO platform.stock_accounting_companies
               SELECT tenant_id,environment_id,$1::uuid,$2::uuid,$3::uuid,release_id
               FROM platform.stock_accounting_companies WHERE company_id=$4`,
            [other, asset, credit, COMPANY],
          );
          assert.deepEqual(
            await reconcile(),
            [reversed],
            'another company leaked into the reconciliation',
          );
          assert.deepEqual(
            await reconcile(other),
            [{ ...row({ currency_code: null }), account_id: credit }],
            'the other company lost its own idle clearing account',
          );
        });
        assert.deepEqual(await reconcile(randomUUID()), []);
        await rollback(async () => {
          await db.query(
            "SELECT set_config('north_star.environment_id',$1,true)",
            [randomUUID()],
          );
          assert.deepEqual(
            await reconcile(),
            [],
            'another environment read this company',
          );
        });

        // A reversal on a closed day retires the credit at once and holds its
        // journal. The credit stays on the books and is reported as held.
        await books.close();
        const late = await receipts.reversal(
          two,
          [
            { orderLine: 0, movement: b1.movement_id, quantity: '-1' },
            { orderLine: 1, movement: b2.movement_id, quantity: '-2' },
          ],
          COMPANY,
        );
        const held = await receipts.submit(late);
        assert.equal(held.outcome, 'succeeded', JSON.stringify(held));
        assert.equal(await journal(), '1500');
        assert.deepEqual(
          await reconcile(),
          [
            {
              ...reversed,
              held_minor: '1500',
              unbilled_minor: '0',
            },
          ],
          'a held reversal was booked or dropped',
        );
        assert.deepEqual(await unmatched(), []);
      } finally {
        db.release();
      }
    },
    false,
    'enrol',
  );
});
