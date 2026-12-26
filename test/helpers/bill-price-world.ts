/**
 * BILL-PRICE-1 on PostgreSQL: `withSupplierCredit`'s company, on the design in
 * which a supplier bill may say another price than its goods came in at.
 */
import assert from 'node:assert/strict';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { PEOPLE, valueOf } from './cost-home-world.js';
import { billPriceApplication } from './bill-price-design.js';
import {
  T,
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
  /** The slip of a new job for these goods, dated `at`, not confirmed yet. */
  const slipAt = async (item: string, quantity: string, at: Date) => {
    const job = await w.create(
      T.sale,
      { name: 'Job', currency: 'CAD' },
      { location: w.location, customer: supplier },
    );
    await w.create(
      T.sale + '_lines',
      {
        line_number: '1',
        description: 'Goods',
        ordered: quantity,
        unit_price: '1',
        amount: quantity,
      },
      { parent: job, product: item },
    );
    await w.move(T.sale, job, 'open');
    const drafted = await w.world.invoke(T.sale + '_lines_stock_draft_take', {
      recordId: job,
    });
    assert.equal(drafted.outcome, 'succeeded');
    const slip = drafted.readBack!.recordId;
    await dated(T.sale + '_lines_stock_slip', slip, 'taken_at', at);
    return { job, slip };
  };
  /** A slip's own day is set by its button; an earlier one is this file's to say. */
  const dated = (type: string, id: string, field: string, at: Date) =>
    w.pool.query(
      `UPDATE north_star_module.${physicalNameFor('table', `northstar.app:entity.${type}`)}
          SET ${physicalNameFor('column', `northstar.app:field.${type}_${field}`)}=$2 WHERE record_id=$1`,
      [id, at],
    );
  const takeAt = async (item: string, quantity: string, at: Date) => {
    const made = await slipAt(item, quantity, at);
    await w.confirm(made.slip, op.takeOut);
    return made;
  };
  /** A whole slip comes back, dated `at`. */
  const backAt = async (slip: string, at: Date) => {
    const drafted = await w.world.invoke(
      T.sale + '_lines_stock_draft_put_back',
      { recordId: slip },
    );
    assert.equal(drafted.outcome, 'succeeded');
    const back = drafted.readBack!.recordId;
    await dated(T.sale + '_lines_stock_return', back, 'returned_at', at);
    await w.confirm(back, op.putBack);
  };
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
    slipAt,
    takeAt,
    backAt,
  };
}
