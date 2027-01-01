// postgres-suite: postgres-744 (estimate 210 s)
/**
 * BILL-FIRST-1 on PostgreSQL: a supplier's bill compared with its arrival alone,
 * for goods that came without an order. The arrival's own supplier, item, unit,
 * currency and price stand in for the order's; such goods go back alone too.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billFirstDesign,
  D,
  id,
  looseArrivals,
  looseBills,
  looseReturns,
} from '../helpers/bill-first-design.js';
import {
  ago,
  dayOf,
  instantOf,
  withBillFirst,
} from '../helpers/bill-first-world.js';
import { countedByAnOrder } from '../helpers/bill-first-planted.js';
import { changed } from '../helpers/part-for-record-designs.js';

test('BILL-FIRST-1: goods without an order, billed and sent back', async (t) => {
  const design = changed(
    looseReturns(looseBills(looseArrivals(billFirstDesign()))),
    {
      kind: 'declareStockCosts',
      entity: id('entity', D.bill),
      billPrice: true,
    },
  );
  await withBillFirst('bill-first-arrival-alone', design, async (w) => {
    const receive = id('operation', `${D.arrival}_action_receive_stock`);
    const issue = id('operation', `${D.bill}_action_issue`);
    const sendBack = id('operation', `${D.sent}_action_move_goods`);
    const credit = id('operation', `${D.credit}_action_issue`);
    await w.books.enable(receive);
    await w.books.enable(sendBack);
    await w.account('5100', 'purchase_price_variance');
    const came = ago(4);
    const today = dayOf();

    /** 10 at 12.00, received without an order. */
    const arrived = async (sku: string, supplier: string | null) => {
      const item = await w.item(sku);
      const arrival = await w.create(
        D.arrival,
        { name: sku, currency: 'CAD', received_at: instantOf(came) },
        {
          location: w.location,
          paper: await w.paper(item),
          ...(supplier && { supplier }),
        },
      );
      const line = await w.create(
        `${D.arrival}_lines`,
        {
          line_number: '1',
          description: 'Reeds',
          received: '10',
          unit: 'EA',
          unit_cost: '12',
          amount: '120',
        },
        { parent: arrival, product: item, stock_location: w.location },
      );
      await w.move(D.arrival, arrival, 'mark_ready');
      await w.confirm(arrival, receive);
      return { item, arrival, line };
    };
    type Arrived = Awaited<ReturnType<typeof arrived>>;
    const billed = async (
      of: Arrived,
      { quantity = '10', price = '12', amount = '120', unit = 'EA' } = {},
      supplier = w.supplierId,
    ) => {
      const bill = await w.create(
        D.bill,
        { name: 'Bill', currency: 'CAD', document_date: today },
        { supplier },
      );
      await w.create(
        `${D.bill}_lines`,
        { line_number: '1', billed: quantity, unit, price, amount },
        { parent: bill, delivery: of.line, product: of.item },
      );
      return bill;
    };
    /** What these steps wrote in the journal. */
    const wrote = async (run: () => Promise<unknown>) => {
      const before = (await w.journal()).length;
      await run();
      return (await w.journal()).slice(before);
    };
    const refused = async (bill: string, why = /stockLineExpense/u) =>
      assert.deepEqual(
        await wrote(() => assert.rejects(w.confirm(bill, issue), why)),
        [],
        'something was posted',
      );

    await t.test('the bill clears what the arrival owed', async () => {
      const of = await arrived('REED', w.supplierId);
      const bill = await billed(of);
      assert.deepEqual(await wrote(() => w.confirm(bill, issue)), [
        `${today}: accrued_liability 12000, payable -12000`,
      ]);
      await w.agree('billed');
      // Billed once only, and again after its void.
      await refused(await billed(of), /for 10 EA has it already/u);
      assert.deepEqual(await wrote(() => w.voidIt(D.bill, bill)), [
        `${today}: payable 12000, accrued_liability -12000`,
      ]);
      await w.confirm(await billed(of), issue);
      await w.agree('billed again');
    });

    await t.test('at another price, and in two parts', async () => {
      const of = await arrived('PRICE', w.supplierId);
      const part = await billed(of, {
        quantity: '6',
        price: '13',
        amount: '78',
      });
      assert.deepEqual(await wrote(() => w.confirm(part, issue)), [
        `${today}: accrued_liability 7200, inventory_asset 600, payable -7800`,
      ]);
      const rest = await billed(of, { quantity: '4', amount: '48' });
      assert.deepEqual(await wrote(() => w.confirm(rest, issue)), [
        `${today}: accrued_liability 4800, payable -4800`,
      ]);
      await w.agree('two parts');
    });

    await t.test('another supplier, none, or another unit', async () => {
      const of = await arrived('WHOSE', w.supplierId);
      await refused(await billed(of, {}, await w.supplier('OTHER')));
      await refused(await billed(of, { unit: 'BX' }));
      await refused(await billed(await arrived('NOBODY', null)));
      await w.confirm(await billed(of), issue);
    });

    await t.test('an arrival that an order counts is not alone', async () => {
      const of = await arrived('HIDDEN', w.supplierId);
      await countedByAnOrder(w, of);
      await refused(await billed(of));
    });

    /** Goods of one arrival sent back. */
    const sent = async (of: Arrived, quantity: string) => {
      const back = await w.create(
        D.sent,
        { name: 'Back', sent_back_at: instantOf(new Date()) },
        { arrival: of.arrival },
      );
      const line = await w.create(
        `${D.sent}_lines`,
        { line_number: '1', description: 'Broken', quantity, unit: 'EA' },
        { parent: back, arrival_line: of.line },
      );
      await w.move(D.sent, back, 'mark_ready');
      return { back, line };
    };

    await t.test('2 of 10 go back before the bill, never 9 more', async () => {
      const of = await arrived('BACK', w.supplierId);
      const { back } = await sent(of, '2');
      assert.deepEqual(await wrote(() => w.confirm(back, sendBack)), [
        `${today}: accrued_liability 2400, inventory_asset -2400`,
      ]);
      const more = await sent(of, '9');
      assert.deepEqual(
        await wrote(() =>
          assert.rejects(w.confirm(more.back, sendBack), /\b8\b/u),
        ),
        [],
      );
      await w.confirm(await billed(of, { quantity: '8', amount: '96' }), issue);
      await w.agree('sent back before the bill');
    });

    await t.test('2 of 10 go back after it, and are credited', async () => {
      const of = await arrived('CREDIT', w.supplierId);
      await w.confirm(await billed(of), issue);
      const { back, line } = await sent(of, '2');
      await w.confirm(back, sendBack);
      const owed = await w.agree('sent back after the bill');
      assert.equal(owed, '2400', '24.00 is expected as a credit');
      const note = await w.create(
        D.credit,
        { name: 'Credit', currency: 'CAD', document_date: today },
        { supplier: w.supplierId, goods_sent_back: back },
      );
      await w.create(
        `${D.credit}_lines`,
        { line_number: '1', quantity: '2', amount: '24' },
        { parent: note, line_sent_back: line },
      );
      assert.deepEqual(await wrote(() => w.confirm(note, credit)), [
        `${today}: payable 2400, accrued_liability -2400`,
      ]);
      assert.equal(await w.agree('credited'), '0');
    });
  });
});
