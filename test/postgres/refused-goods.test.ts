// postgres-suite: postgres-910 (estimate 150 s)
/**
 * GOODS-ODD-1, refused goods on PostgreSQL. Ten lamps come at 9.00 and one is
 * broken. Borne by the supplier, nine are in stock at 9.00 and 81.00 is owed;
 * borne by the good ones, nine are in stock at 10.00 and 90.00 is owed. Every
 * expected cent is worked out here, never by the code.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { withRefusedGoods } from '../helpers/refused-goods-world.js';

test('GOODS-ODD-1: what is refused at arrival', async (t) => {
  await withRefusedGoods('refused-goods', async (w) => {
    const { operation: op, changed, told } = w;

    await t.test('borne by the good ones: 9 at 10.00', async () => {
      const item = await w.item('LAMP');
      let lot!: Awaited<ReturnType<typeof w.received>>;
      assert.deepEqual(
        await changed(async () => {
          lot = await w.received([
            { item, arrived: '10', price: '9', borne: '1' },
          ]);
        }),
        { accrued_liability: -9000, inventory_asset: 9000 },
      );
      assert.deepEqual(await w.kept(lot.lines[0]!), {
        good: '9',
        cost: '10',
      });
      assert.deepEqual(await told(item), ['9', 'CAD 90.00', 'CAD 10']);
      // Its bill: 90.00 for the nine, nothing left over.
      assert.deepEqual(await changed(() => w.billed(lot, '9', '10')), {
        accrued_liability: 9000,
        payable: -9000,
      });
      assert.equal(await w.agree('borne by the good ones'), '0');
    });

    await t.test('borne by the supplier: 9 at 9.00, 81.00 owed', async () => {
      const item = await w.item('LAMP-2');
      const lot = await w.received([
        { item, arrived: '10', price: '9', refused: '1' },
      ]);
      assert.deepEqual(await w.kept(lot.lines[0]!), {
        good: '9',
        cost: '9',
      });
      assert.deepEqual(await told(item), ['9', 'CAD 81.00', 'CAD 9']);
      // Ten cannot be billed: one of them never came into stock.
      await assert.rejects(
        w.billed(lot, '10', '9'),
        /only 9 EA of it is left to bill: 9 EA came in/u,
      );
      assert.deepEqual(await changed(() => w.billed(lot, '9', '9')), {
        accrued_liability: 8100,
        payable: -8100,
      });
      assert.equal(await w.agree('borne by the supplier'), '0');
    });

    await t.test('some of both on one line', async () => {
      // 10 at 9.00: 2 are not paid, 1 is; the 7 good ones cost 72.00.
      const item = await w.item('LAMP-4');
      const lot = await w.received([
        { item, arrived: '10', price: '9', refused: '2', borne: '1' },
      ]);
      assert.deepEqual(await w.movements(lot.receipt), [
        { line: lot.lines[0], quantity: '7', minor: '7200' },
      ]);
    });

    await t.test('nothing refused: as every arrival', async () => {
      const item = await w.item('LAMP-3');
      const lot = await w.received([{ item, arrived: '10', price: '9' }]);
      assert.deepEqual(await w.kept(lot.lines[0]!), {
        good: '10',
        cost: '9',
      });
      assert.deepEqual(await told(item), ['10', 'CAD 90.00', 'CAD 9']);
    });

    await t.test('thirds and sevenths keep the last cent', async () => {
      const item = await w.item('LAMP-7');
      const lot = await w.received([
        { item, arrived: '10', price: '9', borne: '3' },
      ]);
      assert.deepEqual(await w.movements(lot.receipt), [
        { line: lot.lines[0], quantity: '7', minor: '9000' },
      ]);
      // Three go to a job, four stay: 38.57 and 51.43.
      const job = await w.takeOut(item, '3');
      assert.equal(await w.onRecord(job), 3857);
      assert.equal((await told(item))[1], 'CAD 51.43');
      assert.equal(await w.agree('sevenths'), '0');
    });

    await t.test('half a cent rounds as the whole line does', async () => {
      // 3 x 3.335 = 10.005: 10.01, also spread over the 2.7 good ones.
      const item = await w.item('LAMP-H');
      const lot = await w.received([
        { item, arrived: '3', price: '3.335', borne: '0.3' },
      ]);
      assert.deepEqual(await w.movements(lot.receipt), [
        { line: lot.lines[0], quantity: '2.7', minor: '1001' },
      ]);
    });

    await t.test('lots go along, each with its own refused', async () => {
      await w.followNumbers();
      const item = await w.item('LAMP-L', 'batch');
      const lot = await w.received([
        {
          item,
          arrived: '4',
          price: '9',
          borne: '1',
          lot: 'A',
        },
        {
          item,
          arrived: '6',
          price: '9',
          refused: '2',
          lot: 'B',
        },
      ]);
      const by = new Map(
        (await w.movements(lot.receipt)).map((one) => [one.line, one]),
      );
      assert.deepEqual(
        lot.lines.map((id) => [by.get(id)?.quantity, by.get(id)?.minor]),
        [
          ['3', '3600'],
          ['4', '3600'],
        ],
      );
    });

    await t.test('a good one still goes back to the supplier', async () => {
      const item = await w.item('LAMP-B');
      const lot = await w.received([
        { item, arrived: '10', price: '9', borne: '3' },
      ]);
      const some = await w.draftReturn(lot, [{ quantity: '2' }]);
      // 2 of 7 of 90.00 are 25.71; the last five take exactly the rest.
      assert.deepEqual(await changed(() => w.confirm(some.id, op.sendBack)), {
        accrued_liability: 2571,
        inventory_asset: -2571,
      });
      const rest = await w.draftReturn(lot, [{ quantity: '5' }]);
      assert.deepEqual(await changed(() => w.confirm(rest.id, op.sendBack)), {
        accrued_liability: 6429,
        inventory_asset: -6429,
      });
      assert.deepEqual(await told(item), ['0', '0.00', null]);
      // More than the good ones never goes back.
      await assert.rejects(
        w.draftReturn(lot, [{ quantity: '1' }]),
        /PROGRESS_QUANTITY_EXCEEDED/u,
      );
      assert.equal(await w.agree('sent back'), '0');
    });

    await t.test('what cannot be is refused, in words', async () => {
      const item = await w.item('LAMP-X');
      const lot = await w.delivery(
        [{ item, arrived: '10', price: '9' }],
        undefined,
        false,
      );
      const says = (one: object) =>
        w.lineOf(
          lot.receipt,
          1,
          { item, arrived: '10', price: '9', ...one },
          lot.orderLines[0]!,
        );
      const bound = /fewer than what arrived/u;
      await assert.rejects(says({ refused: '10' }), bound);
      await assert.rejects(says({ borne: '11' }), bound);
      await assert.rejects(says({ refused: '6', borne: '4' }), bound);
      await assert.rejects(says({ borne: '-1' }), bound);
      await assert.rejects(says({ refused: '-1' }), bound);
      await assert.rejects(
        w.create(
          'custom_goods_receipts_lines',
          { line_number: '3', description: 'Goods', unit: 'EA' },
          {
            parent: lot.receipt,
            product: item,
            stock_location: w.location,
            origin: lot.orderLines[0]!,
          },
        ),
        /how many arrived and what one of them costs/u,
      );
      // The worked-out figures are nobody's to type.
      await assert.rejects(
        w.create(
          'custom_goods_receipts_lines',
          {
            line_number: '3',
            description: 'Goods',
            unit: 'EA',
            arrived: '10',
            price_of_one: '9',
            unit_cost: '1',
          },
          {
            parent: lot.receipt,
            product: item,
            stock_location: w.location,
            origin: lot.orderLines[0]!,
          },
        ),
      );
    });
  });
});
