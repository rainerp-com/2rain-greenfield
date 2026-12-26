/**
 * BILL-PRICE-1 on PostgreSQL: `withSupplierCredit`'s company, on the design in
 * which a supplier bill may say another price than its goods came in at.
 */
import assert from 'node:assert/strict';
import { PEOPLE, valueOf } from './cost-home-world.js';
import { billPriceApplication } from './bill-price-design.js';
import {
  withSupplierCredit,
  type CreditWorld,
} from './supplier-credit-world.js';

export async function withBillPrice(
  slug: string,
  run: (world: BillPriceWorld) => Promise<void>,
  application = billPriceApplication(),
) {
  await withSupplierCredit(
    slug,
    async (w) => {
      await w.setup!.enableIssue(w.operation.takeOut);
      await w.setup!.enable(w.operation.putBack);
      await w.account('5100', 'purchase_price_variance');
      await run(await onTop(w));
    },
    true,
    application,
  );
}

export type BillPriceWorld = Awaited<ReturnType<typeof onTop>>;
type Bought = Awaited<ReturnType<CreditWorld['buy']>>;

async function onTop(w: CreditWorld) {
  const { operation: op } = w;
  const supplier = await w.supplier('ACME');
  /** What these steps changed, account by account, in cents, debit above zero. */
  const changed = async (run: () => Promise<unknown>) => {
    const before: Record<string, string> = await w.balances();
    await run();
    const after: Record<string, string> = await w.balances();
    return Object.fromEntries(
      [...new Set([...Object.keys(before), ...Object.keys(after)])]
        .map(
          (k) => [k, Number(after[k] ?? 0) - Number(before[k] ?? 0)] as const,
        )
        .filter(([, cents]) => cents !== 0)
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    );
  };
  /** On hand, worth and average, as the page "Inventory value" says it. */
  const told = async (item: string) => {
    const value = await valueOf(w.runtime, PEOPLE.MANAGER, item);
    assert.ok(typeof value === 'object', String(value));
    return [value.on_hand, value.inventory_value, value.average_cost];
  };
  const lot = (item: string, quantity: string, cost: string, at?: Date) =>
    w.buy(supplier, item, [{ quantity, cost }], at);
  /** A draft bill of one line: `quantity` at `price`, its amount worked out here. */
  const drafted = (
    bought: Bought,
    quantity: string,
    price: string,
    header: Parameters<CreditWorld['draftBill']>[2] = {},
  ) =>
    w.draftBill(
      bought,
      [
        {
          quantity,
          price,
          amount: String(
            Math.round(Number(quantity) * Number(price) * 100) / 100,
          ),
        },
      ],
      header,
    );
  const billed = async (bought: Bought, quantity: string, price: string) => {
    const bill = await drafted(bought, quantity, price);
    const review = await w.confirm(bill, op.issueBill);
    return { bill, review };
  };
  /** Cost of sales one record carries, in cents. */
  const onRecord = async (record: string) =>
    Number(
      (
        await w.pool.query<{ minor: string }>(
          `SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text AS minor
             FROM platform.ledger_lines l JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.company_id,s.set_id)=(l.tenant_id,l.company_id,l.dimension_set_id)
            WHERE l.role_id='northstar.ledger:role.cost_of_sales' AND s.members @> jsonb_build_array(jsonb_build_object('recordId',$1::text))`,
          [record],
        )
      ).rows[0]!.minor,
    );
  /** The journal entries of one record, counted. */
  const entriesOf = async (record: string) =>
    Number(
      (
        await w.pool.query<{ n: string }>(
          'SELECT count(*)::text AS n FROM platform.ledger_entries WHERE record_id=$1',
          [record],
        )
      ).rows[0]!.n,
    );
  return {
    ...w,
    supplierId: supplier,
    changed,
    told,
    lot,
    drafted,
    billed,
    onRecord,
    entriesOf,
  };
}
