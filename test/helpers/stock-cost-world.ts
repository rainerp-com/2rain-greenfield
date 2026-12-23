import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { COMPANY } from '../agent/agent-world.js';
import type { withStockDocuments } from './document-stock-world.js';
import type { partReturns } from './part-return-world.js';

type World = Parameters<Parameters<typeof withStockDocuments>[1]>[0];
type Parts = Awaited<ReturnType<typeof partReturns>>;
export const BILL_TYPE = 'northstar.app:entity.custom_bill';

export interface CostArgs {
  readonly amount: string;
  readonly split: 'value' | 'quantity' | 'typed';
  readonly receipts: string;
  readonly account?: string;
}
export interface CostPlan {
  readonly digest: string;
  readonly date: string;
  readonly stocked: string;
  readonly lines: readonly {
    readonly movement: string;
    readonly cost: string;
    readonly quantity: string;
    readonly share: string;
    readonly stocked: string;
  }[];
  readonly gone: readonly {
    readonly record: string | null;
    readonly amount: string;
  }[];
}

/**
 * FREIGHT-COST-1: bills charged to an expense account, and their cost added to
 * received lines, straight on the ledger's own functions: the arithmetic and
 * the locks, without a page. The bill is one journal entry as an owner-built
 * supplier bill posts it.
 */
export async function stockCosts(
  w: Pick<World, 'pool' | 'scope'>,
  p: Pick<Parts, 'accounts' | 'scoped' | 'account'>,
) {
  const { pool, scope } = w;
  const accounts = {
    ...p.accounts,
    freight: randomUUID(),
    owed: randomUUID(),
  };
  const released = (
    await pool.query<{ id: string }>(
      'SELECT release_id AS id FROM platform.active_release_pointers LIMIT 1',
    )
  ).rows[0]!.id;
  await p.scoped(async (db) => {
    await p.account(db, accounts.freight, '5200', 'expense');
    await p.account(db, accounts.owed, '2000', 'payable');
  });
  const today = async (db: PoolClient) =>
    (
      await db.query<{ day: string }>(
        'SELECT north_star_internal.ledger_business_day($1,now())::text AS day',
        [COMPANY],
      )
    ).rows[0]!.day;
  /** An issued bill of `cents`, all on the freight account. */
  const bill = async (cents: number, day?: string) => {
    const id = randomUUID();
    await p.scoped(async (db) => {
      const leg = (account: string, role: string, side: string) => ({
        accountId: account,
        roleId: 'northstar.ledger:role.' + role,
        side,
        amount: cents,
      });
      await db.query(
        `SELECT north_star_internal.ledger_write_entry($1,$2,'posting',$3,'CAD',$4,$5,NULL)`,
        [
          released,
          COMPANY,
          JSON.stringify({ civil: day ?? (await today(db)) }),
          JSON.stringify([
            leg(accounts.freight, 'expense', 'D'),
            leg(accounts.owed, 'payable', 'C'),
          ]),
          JSON.stringify({
            sourceTypeId: BILL_TYPE,
            recordId: id,
            sourceHeaderRevision: 1,
            sourceLineSetVersion: 1,
            ruleId: 'test:bill',
            ruleVersion: 1,
            reasonCode: 'openItem.issue',
          }),
        ],
      );
    });
    return id;
  };
  const voidBill = (id: string, held?: PoolClient) => {
    const run = async (db: PoolClient) => {
      const { rows } = await db.query<{ entry: string; day: string }>(
        "SELECT entry_id AS entry,accounting_date::text AS day FROM platform.ledger_entries WHERE record_id=$1 AND reason_code='openItem.issue'",
        [id],
      );
      await db.query(
        `SELECT north_star_internal.ledger_write_entry($1,$2,'posting',$3,'CAD',NULL,$4,$5)`,
        [
          released,
          COMPANY,
          JSON.stringify({ civil: rows[0]!.day }),
          JSON.stringify({
            sourceTypeId: BILL_TYPE,
            recordId: id,
            sourceHeaderRevision: 2,
            sourceLineSetVersion: 1,
            ruleId: 'test:bill',
            ruleVersion: 1,
            reasonCode: 'openItem.void',
          }),
          rows[0]!.entry,
        ],
      );
    };
    return held ? run(held) : p.scoped(run);
  };
  const plan = (record: string, args: CostArgs, db?: PoolClient) => {
    const read = async (client: PoolClient) =>
      (
        await client.query<{ plan: CostPlan }>(
          'SELECT north_star_internal.stock_cost_plan($1,$2,$3,$4,$5) AS plan',
          [released, COMPANY, BILL_TYPE, record, JSON.stringify(args)],
        )
      ).rows[0]!.plan;
    return db ? read(db) : p.scoped(read);
  };
  const write = async (
    db: PoolClient,
    record: string,
    args: CostArgs,
    digest: string,
  ) =>
    (
      await db.query<{ r: { id: string; entry: string } }>(
        'SELECT north_star_internal.stock_cost_add($1,$2,$3,$4,$5,$6,$7,$8) AS r',
        [
          released,
          'test:operation.add',
          COMPANY,
          BILL_TYPE,
          record,
          JSON.stringify(args),
          digest,
          randomUUID(),
        ],
      )
    ).rows[0]!.r;
  const add = async (record: string, args: CostArgs) => {
    const reviewed = await plan(record, args);
    return {
      plan: reviewed,
      ...(await p.scoped((db) => write(db, record, args, reviewed.digest))),
    };
  };
  const undo = (record: string, addition: string) =>
    p.scoped(async (db) => {
      const { rows } = await db.query<{ plan: CostPlan }>(
        'SELECT north_star_internal.stock_cost_undo_plan($1,$2,$3,$4) AS plan',
        [COMPANY, BILL_TYPE, record, addition],
      );
      return (
        await db.query<{ r: { id: string; entry: string } }>(
          'SELECT north_star_internal.stock_cost_undo($1,$2,$3,$4,$5,$6,$7,$8) AS r',
          [
            released,
            'test:operation.undo',
            COMPANY,
            BILL_TYPE,
            record,
            addition,
            rows[0]!.plan.digest,
            randomUUID(),
          ],
        )
      ).rows[0]!.r;
    });
  /** The received lines of one item, oldest first. */
  const received = async (item: string) =>
    (
      await pool.query<{ id: string }>(
        `SELECT movement_id AS id FROM platform.inventory_movement_facts
          WHERE item_id=$1 AND effect='receipt' AND reversal_of_movement_id IS NULL ORDER BY effective_at,recorded_at,source_line_id`,
        [item],
      )
    ).rows.map((r) => r.id);
  /** Every account's balance in cents, debits positive, from the lines. */
  const balances = async () => {
    const { rows } = await pool.query<{ account: string; minor: string }>(
      `SELECT account_id AS account,sum(CASE side WHEN 'D' THEN amount ELSE -amount END)::text AS minor
         FROM platform.ledger_lines WHERE (tenant_id,company_id)=($1,$2) GROUP BY 1`,
      [scope.t, COMPANY],
    );
    const of = (id: string) =>
      Number(rows.find((r) => r.account === id)?.minor ?? 0);
    assert.equal(
      rows.reduce((sum, r) => sum + Number(r.minor), 0),
      0,
      'the trial balance does not balance',
    );
    return {
      stock: of(accounts.asset),
      sales: of(accounts.cost),
      clearing: of(accounts.clearing),
      freight: of(accounts.freight),
      owed: of(accounts.owed),
    };
  };
  return {
    accounts,
    released,
    bill,
    voidBill,
    plan,
    write,
    add,
    undo,
    received,
    balances,
  };
}
