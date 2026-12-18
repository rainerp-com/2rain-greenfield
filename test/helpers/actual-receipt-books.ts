import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { COMPANY } from '../agent/agent-world.js';
import { setClosedThroughAsOwner } from './ledger-closed-through-fixture.js';
import {
  type DebtLedger,
  operatorDesignatesCostOfSales,
  operatorDesignatesStockAccounts,
  operatorEnablesStockBooksRoute,
} from './from-blank-debts.js';

// No opening balance, supplied purchase or cost-of-sales account. The receipt
// must establish both its own book value and its own clearing entitlement.
//
// `selected`: the books were started and these accounts created by the
// signed-in owner (staff-books-start). Only the stock designation and route
// enablement below stay privileged fixture steps; without a selection the
// fixture still starts the books and creates the accounts itself.
export async function actualReceiptBooks(
  pool: Pool,
  scope: { t: string; e: string },
  selected?: { asset: string; clearing: string },
  // STOCK-ACCOUNT-SETUP-1: the signed-in holder of the stock setup
  // permission chooses the accounts and enables the route through the
  // released company task, so the fixture neither enrols nor enables.
  ownerSetup = false,
  debts?: DebtLedger,
) {
  const keys = [scope.t, scope.e, COMPANY];
  const { asset, clearing } = selected ?? {
    asset: randomUUID(),
    clearing: randomUUID(),
  };
  const expense = randomUUID();
  const scoped = async (
    work: (db: PoolClient) => Promise<void>,
    rollback = false,
  ) => {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      await db.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        keys.slice(0, 2),
      );
      await work(db);
      await db.query(rollback ? 'ROLLBACK' : 'COMMIT');
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  };
  const addAccount = (
    db: PoolClient,
    account: string,
    code: string,
    role: string,
  ) =>
    db.query(
      'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,true)',
      [COMPANY, account, code, 'northstar.ledger:role.' + role],
    );
  await scoped(async (db) => {
    if (!selected) {
      await db.query(
        'SELECT north_star_internal.ledger_provision_company($1)',
        [COMPANY],
      );
      await db.query(
        "SELECT north_star_internal.ledger_set_books_start($1,'2020-01-01')",
        [COMPANY],
      );
      await addAccount(db, asset, '1200', 'inventory_asset');
      await addAccount(db, clearing, '2100', 'accrued_liability');
    }
    // Without the owner's setup, the fixture stays the database operator.
    if (!ownerSetup)
      await operatorDesignatesStockAccounts(
        debts,
        db,
        COMPANY,
        asset,
        clearing,
      );
  });
  const enable = (op: string) =>
    scoped(async (db) => {
      await operatorEnablesStockBooksRoute(debts, db, COMPANY, op);
    });
  const enableIssue = async (op: string) => {
    await assert.rejects(
      enable(op),
      /stockAccounting\.unavailable/u,
      'issue enabled without cost of sales',
    );
    await scoped(async (db) => {
      await addAccount(db, expense, '5000', 'cost_of_sales');
      await operatorDesignatesCostOfSales(debts, db, COMPANY, expense);
    });
    await enable(op);
  };
  const reconcile = (db: PoolClient) =>
    db.query('SELECT * FROM north_star_internal.stock_books_reconcile($1)', [
      COMPANY,
    ]);
  type Source = { id: string; line: string };
  const check = async (
    receipt: Source,
    item: string,
    entity: string,
    issue?: Source,
    held = false,
  ) =>
    scoped(async (db) => {
      const journals = await db.query(
        `
        SELECT m.source_line_id AS line,g.reviewed->>'stockJournal' AS approved,
               e.currency_code AS currency,l.account_id AS account,l.side,l.amount::text
          FROM platform.ledger_entries e
          LEFT JOIN platform.ledger_lines l USING(tenant_id,environment_id,company_id,entry_id,currency_code)
          LEFT JOIN platform.stock_accounting_outcomes o ON
            (o.tenant_id,o.environment_id,o.company_id,o.transaction_id,o.entry_id) =
            (e.tenant_id,e.environment_id,e.company_id,e.record_id,e.entry_id) AND o.disposition='posted'
          LEFT JOIN platform.inventory_movement_facts m ON
            (m.tenant_id,m.environment_id,m.company_id,m.transaction_id) =
            (o.tenant_id,o.environment_id,o.company_id,o.transaction_id) AND o.movement_ids=ARRAY[m.movement_id]
          LEFT JOIN platform.inventory_document_grants g ON
            (g.tenant_id,g.environment_id,g.company_id,g.transaction_id) =
            (m.tenant_id,m.environment_id,m.company_id,m.transaction_id) AND g.consumed_at IS NOT NULL
         WHERE (e.tenant_id,e.environment_id,e.company_id)=($1,$2,$3)
         ORDER BY e.entry_number,l.line_number`,
        keys,
      );
      const leg = (
        line: string,
        account: string,
        side: string,
        amount: string,
      ) => ({ line, approved: 'true', currency: 'CAD', account, side, amount });
      assert.deepEqual(
        journals.rows,
        [
          leg(receipt.line, asset, 'D', '2000'),
          leg(receipt.line, clearing, 'C', '2000'),
          ...(issue
            ? [
                leg(issue.line, expense, 'D', '800'),
                leg(issue.line, asset, 'C', '800'),
              ]
            : []),
        ],
        'each confirmation must book exactly one balanced journal from its own frozen value',
      );
      const rights = await db.query(
        `
        SELECT r.movement_id,r.source_entity_id,r.source_record_id,r.source_line_id,
          r.item_id,r.base_unit_id,trim_scale(r.quantity)::text AS quantity,r.amount_minor::text,
          r.clearing_account_id,r.currency_code,
          (m.effect='receive' AND m.transaction_id=r.transaction_id AND o.entry_id=r.original_entry_id
            AND l.line_number=2 AND l.account_id=r.clearing_account_id AND l.role_id='northstar.ledger:role.accrued_liability'
            AND l.side='C' AND l.amount=r.amount_minor) AS matched
        FROM platform.stock_clearing_entitlements r
        LEFT JOIN platform.inventory_movement_facts m USING(tenant_id,environment_id,company_id,movement_id)
        LEFT JOIN platform.stock_accounting_outcomes o ON
          (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(r.tenant_id,r.environment_id,r.company_id,r.transaction_id)
        LEFT JOIN platform.ledger_lines l ON
          (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.line_number) =
          (r.tenant_id,r.environment_id,r.company_id,r.original_entry_id,r.original_line_number)
        WHERE (r.tenant_id,r.environment_id,r.company_id)=($1,$2,$3)`,
        keys,
      );
      const movement = rights.rows[0]?.movement_id;
      assert.deepEqual(
        rights.rows,
        [
          {
            movement_id: movement,
            source_entity_id: entity,
            source_record_id: receipt.id,
            source_line_id: receipt.line,
            item_id: item,
            base_unit_id: 'EA',
            quantity: '5',
            amount_minor: '2000',
            clearing_account_id: clearing,
            currency_code: 'CAD',
            matched: true,
          },
        ],
        'the receipt must open one clearing entitlement on its exact movement and credit',
      );
      const balance = issue ? '1200' : '2000';
      assert.deepEqual(
        (await reconcile(db)).rows,
        [
          {
            currency_code: 'CAD',
            fact_minor: held ? '1600' : balance,
            asset_minor: balance,
            held_minor: held ? '400' : '0',
            entitlement_minor: '2000',
            clearing_minor: '2000',
            first_movement: null,
            difference: '0',
          },
        ],
        'the actual receipt and subsequent issue did not reconcile',
      );
      if (!issue) {
        // Keep the monetary totals identical and change just one property
        // of the clearing entitlement at a time.
        await db.query(
          'ALTER TABLE platform.stock_clearing_entitlements DISABLE TRIGGER immutable',
        );
        await db.query('SAVEPOINT original_entitlement');
        const changed = await db.query(
          'UPDATE platform.stock_clearing_entitlements SET original_line_number=4 WHERE movement_id=$1',
          [movement],
        );
        assert.equal(changed.rowCount, 1);
        assert.equal(
          (await reconcile(db)).rows[0]?.first_movement,
          movement,
          'reconciliation missed a displaced receipt clearing line',
        );
        await db.query('ROLLBACK TO original_entitlement');
        const quantity = await db.query(
          `UPDATE platform.stock_clearing_entitlements SET quantity=6
            WHERE (tenant_id,environment_id,company_id,movement_id)=($1,$2,$3,$4)
              AND quantity=5 AND amount_minor=2000`,
          [...keys, movement],
        );
        assert.equal(quantity.rowCount, 1);
        assert.equal(
          (await reconcile(db)).rows[0]?.first_movement,
          movement,
          'reconciliation missed a changed receipt entitlement quantity',
        );
      }
    }, true);
  const close = () =>
    setClosedThroughAsOwner(
      pool,
      'UPDATE platform.ledger_companies SET closed_through=current_date+1 WHERE company_id=$1',
      [COMPANY],
    );
  const checkUnposted = async (source: Source, free: boolean) => {
    const result = await pool.query(
      `
      SELECT o.disposition,o.hold_reason,o.entry_id,o.known_minor::text
      FROM platform.inventory_movement_facts m
      JOIN platform.stock_accounting_outcomes o USING(tenant_id,environment_id,company_id,transaction_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.source_line_id)=($1,$2,$3,$4)`,
      [...keys, source.line],
    );
    assert.deepEqual(
      result.rows,
      [
        {
          disposition: free ? 'zeroValue' : 'held',
          hold_reason: free ? null : 'ledgerClosed',
          entry_id: null,
          known_minor: free ? '0' : '400',
        },
      ],
      free
        ? 'a zero receipt must not book money'
        : 'a closed ledger must hold the confirmed receipt amount',
    );
    if (!free) {
      await scoped(async (db) => {
        // Isolate each change in this rollback-only owner probe.
        // A balance check alone would subtract the same wrong cent twice.
        await db.query(
          'ALTER TABLE platform.inventory_cost_components DISABLE TRIGGER inventory_component_immutable',
        );
        await db.query('SAVEPOINT initial_amount');
        const price = await db.query(
          `UPDATE platform.inventory_cost_components k SET unit_cost='{"n":"5","d":"1"}'::jsonb
            FROM platform.inventory_movement_facts m
            WHERE (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.movement_id)
              AND (m.tenant_id,m.environment_id,m.company_id,m.source_line_id)=($1,$2,$3,$4)
            RETURNING m.movement_id,m.transaction_id`,
          [...keys, source.line],
        );
        assert.equal(price.rowCount, 1);
        assert.equal(
          (await reconcile(db)).rows[0]?.first_movement,
          price.rows[0]!.movement_id,
          'reconciliation missed a changed held price with unchanged cents',
        );
        await db.query('ROLLBACK TO initial_amount');
        await db.query(
          'ALTER TABLE platform.stock_accounting_outcomes DISABLE TRIGGER immutable',
        );
        const outcome = await db.query(
          `UPDATE platform.stock_accounting_outcomes SET known_minor=known_minor+1
            WHERE (tenant_id,environment_id,company_id,transaction_id)=($1,$2,$3,$4)`,
          [...keys, price.rows[0]!.transaction_id],
        );
        assert.equal(outcome.rowCount, 1);
        assert.equal(
          (await reconcile(db)).rows[0]?.first_movement,
          price.rows[0]!.movement_id,
          'reconciliation missed a changed held outcome',
        );
        await db.query('ROLLBACK TO initial_amount');
        const changed = await db.query(
          `UPDATE platform.inventory_cost_components k SET minor_delta=k.minor_delta+1
             FROM platform.inventory_movement_facts m
            WHERE (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.movement_id)
              AND (m.tenant_id,m.environment_id,m.company_id,m.source_line_id)=($1,$2,$3,$4)
            RETURNING m.movement_id,m.transaction_id`,
          [...keys, source.line],
        );
        assert.equal(changed.rowCount, 1);
        const damaged = changed.rows[0]!;
        assert.equal(
          (await reconcile(db)).rows[0]?.first_movement,
          damaged.movement_id,
          'reconciliation missed a changed held receipt component',
        );
        const refuseRelease = async (message: string) => {
          await assert.rejects(
            db.query(
              'SELECT north_star_internal.stock_release_hold($1,$2,(current_date+3)::timestamptz)',
              [COMPANY, damaged.transaction_id],
            ),
            /stockAccounting\.damagedReceipt/u,
            message,
          );
          // Clear the expected database error and undo this isolated change.
          await db.query('ROLLBACK TO initial_amount');
        };
        await refuseRelease(
          'release accepted a changed held receipt component',
        );

        // A real, larger posted receipt makes this a valid foreign key but
        // the held receipt must never reverse that journal.
        await db.query(
          'ALTER TABLE platform.stock_accounting_outcomes DISABLE TRIGGER immutable',
        );
        const mirror = await db.query(
          `UPDATE platform.stock_accounting_outcomes o SET mirror_of=r.transaction_id
             FROM platform.stock_clearing_entitlements r
            WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=($1,$2,$3,$4)
              AND (r.tenant_id,r.environment_id,r.company_id)=(o.tenant_id,o.environment_id,o.company_id)
              AND r.amount_minor=2000 AND r.currency_code='CAD'
              AND o.disposition='held' AND o.mirror_of IS NULL`,
          [...keys, damaged.transaction_id],
        );
        assert.equal(mirror.rowCount, 1);
        assert.equal(
          (await reconcile(db)).rows[0]?.first_movement,
          damaged.movement_id,
          'reconciliation missed a held receipt marked as a mirror',
        );
        await refuseRelease(
          'release accepted a held receipt marked as a mirror',
        );

        await db.query(
          'ALTER TABLE platform.inventory_movement_facts DISABLE TRIGGER inventory_fact_immutable',
        );
        const quantity = await db.query(
          `UPDATE platform.inventory_movement_facts SET quantity_delta=2
            WHERE (tenant_id,environment_id,company_id,movement_id)=($1,$2,$3,$4)
              AND effect='receive' AND quantity_delta=1`,
          [...keys, damaged.movement_id],
        );
        assert.equal(quantity.rowCount, 1);
        assert.equal(
          (await reconcile(db)).rows[0]?.first_movement,
          damaged.movement_id,
          'reconciliation missed a changed held movement quantity',
        );
        await refuseRelease(
          'release accepted a changed held movement quantity',
        );
      }, true);
    }
  };
  return { enable, enableIssue, check, close, checkUnposted };
}
