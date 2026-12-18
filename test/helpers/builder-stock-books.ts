import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setImmediate } from 'node:timers/promises';
import type { Pool, PoolClient } from 'pg';
import { COMPANY } from '../agent/agent-world.js';
import { publishedPostingRoles } from '../../packages/customization/src/published-posting-requirements.js';
import {
  type DebtLedger,
  operatorDesignatesCostOfSales,
  operatorDesignatesStockAccounts,
  operatorEnablesStockBooksRoute,
} from './from-blank-debts.js';

const assetRole = 'northstar.ledger:role.inventory_asset';
const clearingRole = 'northstar.ledger:role.accrued_liability';
const expenseRole = 'northstar.ledger:role.cost_of_sales';

// The stocked receipt is a supplied route in this fixture. Only the outgoing
// plan, its issue, the return and the billing records come from Customize.
export function withReceiptBooks(authored: Record<string, unknown>) {
  const operations = authored.operations;
  assert.ok(Array.isArray(operations));
  const receipt = operations.find(
    (op) => op.operationId === 'northstar.app:operation.goods_receipt_post',
  );
  assert.ok(receipt);
  return {
    ...authored,
    operations: operations.map((op) =>
      op === receipt
        ? {
            ...op,
            stockBinding: {
              bindingVersion: 'stockAccounting/v1',
              familyId: 'northstar.app:entity.goods_receipt',
              effect: 'receipt',
              assetRole,
              counterRole: clearingRole,
            },
          }
        : op,
    ),
  };
}

type Stage = 'receipt' | 'issue' | 'return';

export async function enrolBuilderBooks(
  pool: Pool,
  scope: string[],
  race: boolean,
  receiptEffect: 'receipt' | 'receive' = 'receipt',
  selected?: { asset: string; clearing: string; expense: string },
  // STOCK-ACCOUNT-SETUP-1: the signed-in holder of the stock setup
  // permission chooses the selected accounts by code and enables each
  // action on the company task. The first action it enables also enrols
  // the company and designates cost of sales; no operator step remains.
  ownerSetup?: (choice: {
    readonly operation: string;
    readonly inventory: string;
    readonly clearing: string;
    readonly cost: string;
  }) => Promise<void>,
  debts?: DebtLedger,
) {
  const { asset, clearing, expense } = selected ?? {
    asset: randomUUID(),
    clearing: randomUUID(),
    expense: randomUUID(),
  };
  // Setup and reconciliation run as the owner in their own scoped transaction.
  // Every movement and entry is made through the released operations.
  const scoped = async <T>(run: (db: PoolClient) => Promise<T>) => {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      await db.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        scope.slice(0, 2),
      );
      const result = await run(db);
      await db.query('COMMIT');
      return result;
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  };
  await scoped(async (db) => {
    // Existing account IDs come from the authenticated bookkeeping writes.
    // Only the legacy fixture without a selection creates accounts here.
    if (!selected) {
      for (const [account, role, code] of [
        [asset, assetRole, '1200'],
        [clearing, clearingRole, '2100'],
        [expense, expenseRole, '5000'],
      ])
        await db.query(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,true)',
          [COMPANY, account, code, role],
        );
    }
    if (ownerSetup) return;
    // Without the owner's setup, the fixture stays the database operator.
    await operatorDesignatesStockAccounts(debts, db, COMPANY, asset, clearing);
    await operatorDesignatesCostOfSales(debts, db, COMPANY, expense);
  });
  const codeOf = (db: PoolClient, account: string) =>
    db
      .query<{ code: string }>(
        `SELECT account_code AS code FROM platform.ledger_accounts
          WHERE (tenant_id,environment_id,company_id,account_id)=($1,$2,$3,$4)`,
        [scope[0], scope[1], COMPANY, account],
      )
      .then((r) => {
        assert.equal(r.rows.length, 1, 'no account ' + account);
        return r.rows[0]!.code;
      });
  // A cost of sales account is named only for an action that uses one; the
  // review refuses it on any other (STOCK-ACCOUNT-SETUP-1 review finding 5).
  const usesCost = (db: PoolClient, operation: string) =>
    db
      .query<{ operations: unknown[]; release: string }>(
        `SELECT p.release_id::text AS release, north_star_internal.ledger_release_projection(p.release_id,
           'northstar.compiler:projection-family.operation-catalog')->'operations' AS operations
           FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=($1,$2)`,
        [scope[0], scope[1]],
      )
      .then(({ rows }) => {
        const roles = publishedPostingRoles(
          { releaseId: rows[0]!.release, operations: rows[0]!.operations },
          operation,
        );
        assert.ok(!('kind' in roles), operation + ' is not a stock action');
        return roles.slots.some((s) => s.slot === 'costOfSales');
      });
  const enable = async (operation: string) =>
    ownerSetup
      ? ownerSetup({
          operation,
          ...(await scoped(async (db) => ({
            inventory: await codeOf(db, asset),
            clearing: await codeOf(db, clearing),
            cost: (await usesCost(db, operation))
              ? await codeOf(db, expense)
              : '',
          }))),
        })
      : scoped(async (db) => {
          await operatorEnablesStockBooksRoute(debts, db, COMPANY, operation);
        });
  const confirmReturn = async <T>(submit: () => Promise<T>) => {
    if (!race) return submit();
    // Commit the retirement only after the confirmer reaches the account
    // lock. Observe the actual wait, without inferring it from elapsed time.
    let pending: Promise<T> | undefined;
    let blocked = false;
    await scoped(async (db) => {
      await db.query(
        "SELECT north_star_internal.ledger_put_account($1,$2,'5000',$3,'5000',false)",
        [COMPANY, expense, expenseRole],
      );
      let finished = false;
      pending = submit();
      const done = () => {
        finished = true;
      };
      void pending.then(done, done);
      for (let i = 0; i < 10000 && !finished; i += 1) {
        const result = await db.query(
          'SELECT EXISTS(SELECT FROM pg_stat_activity WHERE pg_backend_pid()=ANY(pg_blocking_pids(pid))) AS blocked',
        );
        if (result.rows[0].blocked) {
          blocked = true;
          break;
        }
        await setImmediate();
      }
    });
    const result = await pending!;
    assert.ok(blocked, 'return never waited on account retirement');
    return result;
  };
  const expected = [
    { role: clearingRole, currency: 'CAD', net: '-2500' },
    { role: expenseRole, currency: 'CAD', net: '1500' },
    { role: assetRole, currency: 'CAD', net: '1000' },
  ];
  const original = new Map<
    string,
    { movement: string; transaction: string; entry: string }
  >();
  const legs: {
    entry: string;
    transaction: string;
    reason: string;
    account: string;
    side: string;
    amount: string;
  }[] = [];
  const check = async (
    stage: Stage,
    movement: string,
    batch?: { amount: string; balance: string; reverses?: string },
  ) =>
    scoped(async (db) => {
      const returned = stage === 'return',
        received = stage === 'receipt';
      const prior = returned
        ? original.get(batch?.reverses ?? 'issue')
        : undefined;
      if (returned) assert.ok(prior);
      if (returned && race) {
        const held = await db.query(
          `SELECT o.disposition, o.hold_reason, o.entry_id, o.known_minor::text AS minor,
                  o.mirror_of, (SELECT count(*)::int FROM platform.ledger_entries
                    WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3
                      AND source_type_id='northstar.stock:transaction') AS journals
           FROM platform.stock_accounting_outcomes o
           WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3 AND movement_ids=ARRAY[$4::uuid]`,
          [...scope, movement],
        );
        assert.deepEqual(
          held.rows,
          [
            {
              disposition: 'held',
              hold_reason: 'missingMap',
              entry_id: null,
              minor: '1500',
              mirror_of: prior!.transaction,
              journals: 2,
            },
          ],
          'retiring the account must hold the return without a journal',
        );
        const release = () =>
          db.query(
            `SELECT north_star_internal.stock_release_hold(company_id,transaction_id,effective_at) AS entry
             FROM platform.inventory_movement_facts
            WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3 AND movement_id=$4`,
            [...scope, movement],
          );
        await db.query('SAVEPOINT before_release');
        await assert.rejects(
          release,
          /ledger\.accountInactive/u,
          'release bypassed the inactive stock account',
        );
        await db.query('ROLLBACK TO SAVEPOINT before_release');
        await db.query(
          "SELECT north_star_internal.ledger_put_account($1,$2,'5000',$3,'5000',true)",
          [COMPANY, expense, expenseRole],
        );
        assert.ok((await release()).rows[0].entry);
        await db.query('SAVEPOINT after_release');
        await assert.rejects(release, /stockAccounting\.notHeld/u);
        await db.query('ROLLBACK TO SAVEPOINT after_release');
      }
      const amount = received ? '2500' : (batch?.amount ?? '1500');
      const minor = stage === 'issue' ? '-' + amount : amount;
      const facts = await db.query<{ tx: string; entry: string }>(
        `SELECT m.transaction_id AS tx,coalesce(o.entry_id,x.entry_id) AS entry
       FROM platform.inventory_movement_facts m
       JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
       JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
       LEFT JOIN platform.stock_accounting_releases x USING (tenant_id,environment_id,company_id,transaction_id)
       JOIN platform.stock_books_claims b USING (tenant_id,environment_id,company_id,transaction_id)
       WHERE m.tenant_id=$1 AND m.environment_id=$2 AND m.company_id=$3 AND m.movement_id=$4
         AND m.effect=$5 AND m.disposition='complete' AND k.currency='CAD' AND k.minor_scale=2 AND k.minor_delta=$6
         AND o.currency_code='CAD' AND o.disposition=$10 AND o.known_minor=k.minor_delta
         AND o.movement_ids=ARRAY[m.movement_id]
         AND m.reversal_of_movement_id IS NOT DISTINCT FROM $7::uuid
         AND o.mirror_of IS NOT DISTINCT FROM $8::uuid
         AND b.original_entry_id IS NOT DISTINCT FROM $9::uuid`,
        [
          ...scope,
          movement,
          received ? receiptEffect : stage,
          minor,
          prior?.movement ?? null,
          prior?.transaction ?? null,
          prior?.entry ?? null,
          returned && race ? 'held' : 'posted',
        ],
      );
      assert.equal(
        facts.rowCount,
        1,
        'missing confirmed accounting outcome for ' + stage,
      );
      const { tx, entry } = facts.rows[0]!;
      assert.ok(entry);
      original.set(batch ? movement : stage, {
        movement,
        transaction: tx,
        entry,
      });
      const reason = received
        ? 'stock.receipt'
        : returned
          ? race
            ? 'stock.release'
            : 'stock.shipmentMirror'
          : 'stock.shipment';

      const debit = stage === 'issue' ? expense : asset;
      const credit = received ? clearing : returned ? expense : asset;
      legs.push(
        { entry, transaction: tx, reason, account: credit, side: 'C', amount },
        { entry, transaction: tx, reason, account: debit, side: 'D', amount },
      );
      const journal = await db.query(
        `SELECT e.entry_id AS entry,e.record_id AS transaction,e.reason_code AS reason,l.account_id AS account,l.side,l.amount::text AS amount
       FROM platform.ledger_entries e LEFT JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
       WHERE e.tenant_id=$1 AND e.environment_id=$2 AND e.company_id=$3
         AND e.source_type_id='northstar.stock:transaction' AND e.currency_code='CAD'
       ORDER BY e.entry_number,l.side`,
        scope,
      );
      assert.deepEqual(
        journal.rows,
        legs,
        'expected one exact stock journal per confirmation',
      );
      const opening = original.get('receipt')!;
      const rights = await db.query(
        `SELECT r.movement_id,r.original_entry_id,r.amount_minor::text, r.clearing_account_id,
      x.reversal_movement_id
      FROM platform.stock_clearing_entitlements r
      FULL JOIN platform.stock_clearing_retirements x USING (tenant_id,environment_id,company_id,movement_id)
      WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3`,
        scope,
      );
      assert.deepEqual(
        rights.rows,
        [
          {
            movement_id: opening.movement,
            original_entry_id: opening.entry,
            amount_minor: '2500',
            clearing_account_id: clearing,
            reversal_movement_id: null,
          },
        ],
        'issue or return changed receipt clearing rights',
      );
      const balance = batch?.balance ?? (stage === 'issue' ? '1000' : '2500');
      const report = await db.query(
        'SELECT * FROM north_star_internal.stock_books_reconcile($1)',
        [COMPANY],
      );
      assert.deepEqual(
        report.rows,
        [
          {
            currency_code: 'CAD',
            fact_minor: balance,
            asset_minor: balance,
            held_minor: '0',
            entitlement_minor: '2500',
            clearing_minor: '2500',
            first_movement: null,
            difference: '0',
          },
        ],
        'confirmed ' + stage + ' did not reconcile to the stock books',
      );
      return returned && race ? undefined : entry;
    });
  return { check, expected, enable, confirmReturn };
}
