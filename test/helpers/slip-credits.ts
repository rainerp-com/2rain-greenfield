/**
 * RETURN-CREDIT-1: orders of 10 at 5.00 billed by slip, the first bill for 7
 * and the second for the rest, and what is done with them in a test.
 */
import assert from 'node:assert/strict';

import {
  returnCreditInitial,
  type returnCreditBench,
} from './return-credit-world.js';
import { BILL, CREDIT, CREDIT_LINE, ORDER } from './staff-held-money.js';

export const slipCreditInitial = (
  paid = false,
  last: Parameters<typeof returnCreditInitial>[4] = [],
) =>
  returnCreditInitial(
    {
      columns: [
        { label: 'Charge', format: 'money' },
        { label: 'Unit price', format: 'money' },
      ],
      invoice: {
        label: 'Customer bill',
        amountLabel: 'Charge',
        priceLabel: 'Unit price',
        prefix: 'CB',
      },
    },
    false,
    [],
    paid,
    last,
  );

export async function slipCredits(
  w: Awaited<ReturnType<typeof returnCreditBench>>,
  sku: string,
) {
  const { b } = w;
  const kit = await w.item(sku, '500');
  const uses = new Map<string, string>();
  const used = async () => (await b.applied(CREDIT_LINE)).map((u) => u.id);
  /** Issued, and what of the invoice it was used on is remembered. */
  const issued = async (id: string) => {
    const before = await used();
    const { number } = await b.issue(CREDIT, id);
    uses.set(
      id,
      (await used()).find((one) => !before.includes(one))!,
    );
    return { id, number: number! };
  };
  const voided = async ({ id }: { id: string }) => {
    await w.release(
      id,
      (await used()).filter((one) => one !== uses.get(id)),
    );
    await w.voided(CREDIT, id);
  };
  type Bill = { readonly id: string; readonly lines: readonly string[] };
  const given = async (
    bill: Bill,
    amount: string,
    quantity: string | null = null,
  ) => {
    const id = await w.credit(bill, [[bill.lines[0]!, amount]]);
    if (quantity !== null) await w.changeCredit(id, { quantity, amount });
    return issued(id);
  };
  /** 10 ordered at 5.00: 7 (`start`) on slip 1 and CB-1, 3 (`rest`) on slip 2
   * and CB-2. */
  const sold = async (name: string, rest = '3', start = '7') => {
    const order = await w.order(name, [
      kit,
      '10',
      { charge: '50', unit_price: '5' },
    ]);
    const line = order.lines[0]!;
    const take = (quantity: string) =>
      w.ship(order.id, { quantities: [{ lineId: line, quantity }] });
    const slips = [await take(start)];
    const bills = [await w.billed(order.id)];
    slips.push(await take(rest));
    bills.push(await w.billed(order.id));
    const [first, second] = await Promise.all(
      bills.map(async (bill) => ({
        ...bill,
        number: (await b.header(BILL, bill.id)).number!,
      })),
    );
    return {
      id: order.id,
      take,
      first: first!,
      second: second!,
      back: (slip: 0 | 1, quantity: string) =>
        w.back(order.id, slips[slip]!, [[line, quantity]]),
      owed: async () => [
        (await b.header(BILL, first!.id)).balance,
        (await b.header(BILL, second!.id)).balance,
      ],
    };
  };
  type Sold = Awaited<ReturnType<typeof sold>>;
  const page = async (order: Sold) => {
    const [offer] = await w.offers({
      entityId: `northstar.app:entity.${ORDER}`,
      recordId: order.id,
    });
    assert.ok(offer, 'the page says nothing');
    return offer.notes.join('\n');
  };
  const summary = async (order: Sold) => {
    const shown = await w.preview(order.id);
    assert.equal(shown?.kind, 'preview', JSON.stringify(shown));
    return (shown as { summary: string }).summary;
  };
  /** The open drafts for the bills of this order, of no other. */
  const draftsOf = async (order: Sold) =>
    (await w.credits()).filter(
      (c) =>
        c.state === 'draft' &&
        [order.first.id, order.second.id].includes(c.invoice),
    );
  /** The one draft the button makes, checked, reviewed and issued. */
  const credited = async (
    order: Sold,
    bill: Bill,
    quantity: string,
    amount: string,
    review?: string,
  ) => {
    await w.done(w.draftCredit(order.id));
    const drafts = await draftsOf(order);
    assert.deepEqual(
      drafts.map((c) => [
        c.invoice,
        ...c.lines.map((l) => [l.quantity, l.amount]),
      ]),
      [[bill.id, [quantity, amount]]],
    );
    const shown = (await w.review(drafts[0]!.id)).review.summary;
    if (review !== undefined)
      assert.ok(
        shown.includes(review),
        `the review of a draft that is too low does not say so: ${shown}`,
      );
    else assert.doesNotMatch(shown, /cannot be credited on/u);
    return issued(drafts[0]!.id);
  };
  const press = async (order: Sold) => {
    let said = '';
    await assert.rejects(w.billed(order.id, false), (error: Error) => {
      said = error.message;
      return true;
    });
    return said;
  };

  return {
    issued,
    voided,
    given,
    sold,
    page,
    summary,
    credited,
    draftsOf,
    press,
    used,
    uses,
  };
}
