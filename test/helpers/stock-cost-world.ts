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
  /** The journal line of the bill; needed when it charged more than one. */
  readonly charge?: string;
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
  p: Pick<Parts, 'scoped' | 'account'> & {
    /** A world that has a payable and an expense account of its own names both. */
    accounts: Parts['accounts'] & { freight?: string; owed?: string };
  },
) {
  const { pool, scope } = w;
  const accounts = {
    freight: randomUUID(),
    owed: randomUUID(),
    ...p.accounts,
  };
  const released = (
    await pool.query<{ id: string }>(
      'SELECT release_id AS id FROM platform.active_release_pointers LIMIT 1',
    )
  ).rows[0]!.id;
  await p.scoped(async (db) => {
    if (!p.accounts.freight)
      await p.account(db, accounts.freight, '5200', 'expense');
    if (!p.accounts.owed) await p.account(db, accounts.owed, '2000', 'payable');
  });
  const today = async (db: PoolClient) =>
    (
      await db.query<{ day: string }>(
        'SELECT north_star_internal.ledger_business_day($1,now())::text AS day',
        [COMPANY],
      )
    ).rows[0]!.day;
  /** The company's own business day, `offset` days from today. */
  const dayFrom = (offset: number) =>
    p.scoped(
      async (db) =>
        (
          await db.query<{ day: string }>(
            "SELECT north_star_internal.ledger_business_day($1,now()+$2*interval '1 day')::text AS day",
            [COMPANY, offset],
          )
        ).rows[0]!.day,
    );
  /** A moment inside that business day. */
  const moment = (day: string) =>
    p.scoped(async (db) =>
      (
        await db.query<{ at: Date }>(
          'SELECT north_star_internal.stock_cost_instant($1,$2) AS at',
          [COMPANY, day],
        )
      ).rows[0]!.at.toISOString(),
    );
  /**
   * An issued bill, all on the freight account: `cents` on one line, or one
   * line for each record it was for.
   */
  const bill = async (
    cents:
      number | readonly { cents: number; entity: string; record: string }[],
    day?: string,
  ) => {
    const id = randomUUID();
    const parts = typeof cents === 'number' ? [{ cents }] : cents;
    await p.scoped(async (db) => {
      const leg = (
        account: string,
        role: string,
        side: string,
        amount: number,
      ) => ({
        accountId: account,
        roleId: 'northstar.ledger:role.' + role,
        side,
        amount,
      });
      await db.query(
        `SELECT north_star_internal.ledger_write_entry($1,$2,'posting',$3,'CAD',$4,$5,NULL)`,
        [
          released,
          COMPANY,
          JSON.stringify({ civil: day ?? (await today(db)) }),
          JSON.stringify([
            ...parts.map((part) => ({
              ...leg(accounts.freight, 'expense', 'D', part.cents),
              ...('record' in part && {
                costObject: {
                  dimensionId: 'costObject',
                  entityId: part.entity,
                  recordId: part.record,
                },
              }),
            })),
            leg(
              accounts.owed,
              'payable',
              'C',
              parts.reduce((sum, part) => sum + part.cents, 0),
            ),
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
  const undoPlan = (record: string, addition: string) =>
    p.scoped(
      async (db) =>
        (
          await db.query<{ plan: CostPlan }>(
            'SELECT north_star_internal.stock_cost_undo_plan($1,$2,$3,$4) AS plan',
            [COMPANY, BILL_TYPE, record, addition],
          )
        ).rows[0]!.plan,
    );
  const undo = (record: string, addition: string) =>
    p.scoped(async (db) => {
      const { rows } = await db.query<{ plan: CostPlan }>(
        'SELECT north_star_internal.stock_cost_undo_plan($1,$2,$3,$4) AS plan',
        [COMPANY, BILL_TYPE, record, addition],
      );
      const { r } = (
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
      ).rows[0]!;
      return { ...r, plan: rows[0]!.plan };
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
  /** What each record carries of the freight account, in cents. */
  const freightOn = async (record: string) =>
    Number(
      (
        await pool.query<{ minor: string }>(
          `SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text AS minor
             FROM platform.ledger_lines l JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.company_id,s.set_id)=(l.tenant_id,l.company_id,l.dimension_set_id)
            WHERE l.account_id=$1 AND s.members @> jsonb_build_array(jsonb_build_object('recordId',$2::text))`,
          [accounts.freight, record],
        )
      ).rows[0]!.minor,
    );
  /** What each day changed in the stock account, in cents, days without change left out. */
  const stockByDay = async () =>
    (
      await pool.query<{ day: string; minor: string }>(
        `SELECT x.accounting_date::text AS day,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS minor
           FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,company_id,entry_id)
          WHERE l.account_id=$1 GROUP BY 1 HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)<>0 ORDER BY 1`,
        [accounts.asset],
      )
    ).rows.map((row) => [row.day, row.minor] as const);
  /** The lowest the stock account stood at the end of any day, in cents. */
  const lowestDay = async () =>
    Number(
      (
        await pool.query<{ low: string | null }>(
          `SELECT min(stands)::text AS low FROM (
             SELECT sum(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)) OVER (ORDER BY x.accounting_date) AS stands
               FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,company_id,entry_id)
              WHERE l.account_id=$1 GROUP BY x.accounting_date) d`,
          [accounts.asset],
        )
      ).rows[0]!.low ?? 0,
    );
  /** The lowest one item's own cents stood in the books at the end of any day: a journal counts from its own day. */
  const lowestOf = async (item: string) =>
    Number(
      (
        await pool.query<{ low: string | null }>(
          `SELECT min(stands)::text AS low FROM (SELECT sum(sum(minor)) OVER (ORDER BY day) AS stands FROM (
             SELECT x.accounting_date AS day,k.minor_delta AS minor FROM platform.inventory_movement_facts m
               JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
               JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
               LEFT JOIN platform.stock_accounting_releases r USING (tenant_id,environment_id,company_id,transaction_id)
               JOIN platform.ledger_entries x ON x.entry_id=coalesce(o.entry_id,r.entry_id) WHERE m.item_id=$1
             UNION ALL SELECT a.accounting_date,s.stocked_minor FROM platform.stock_cost_shares s
               JOIN platform.stock_cost_additions a USING (tenant_id,environment_id,company_id,addition_id) WHERE s.item_id=$1) d
           GROUP BY day) e`,
          [item],
        )
      ).rows[0]!.low ?? 0,
    );
  /** An ordinary credit note of a supplier: less owed, less expense, no goods. */
  const creditNote = (cents: number) =>
    p.scoped(async (db) => {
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
          JSON.stringify({ civil: await today(db) }),
          JSON.stringify([
            leg(accounts.owed, 'payable', 'D'),
            leg(accounts.freight, 'expense', 'C'),
          ]),
          JSON.stringify({
            sourceTypeId: 'northstar.app:entity.custom_credit',
            recordId: randomUUID(),
            sourceHeaderRevision: 1,
            sourceLineSetVersion: 1,
            ruleId: 'test:credit',
            ruleVersion: 1,
            reasonCode: 'openItem.issue',
          }),
        ],
      );
    });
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
    dayFrom,
    moment,
    freightOn,
    lowestDay,
    lowestOf,
    creditNote,
    undoPlan,
    stockByDay,
  };
}
