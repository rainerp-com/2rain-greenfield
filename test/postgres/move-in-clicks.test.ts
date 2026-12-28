// postgres-suite: postgres-353 (estimate 330 s)
/**
 * MOVE-IN-1, by clicking, on the signed-in pages: a business that already runs
 * moves over. Customers owe 1,200.00 and 300.00, one supplier is owed 450.00,
 * ten of an item lie on the shelf at 12.50. Opening balances then stand at
 * -1,175.00 and the balance sheet balances. What came over is aged, paid and
 * credited like any other, a wrong one is taken back, and the average cost of
 * the item starts from what was there.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { draftSettlement } from '../../packages/customization/src/index.js';
import {
  applyTo,
  buy,
  money,
  issue,
  newItem,
  newParty,
  ownList,
  setUpCompany,
  stockOf,
  trialBalance,
  withThreeInOne,
  type Shop,
} from '../helpers/three-in-one.js';
import { countTask, openCount } from '../helpers/owner-clicks-count.js';
import { INVOICE, MOVE_IN_STEPS } from '../helpers/move-in-design.js';
import { companyToday } from '../helpers/owner-clicks-journey.js';
import { setStaffPart } from '../helpers/staff-parts.js';
import { entity } from '../helpers/three-in-one-setup.js';

const ITEM = 'Seal kit';
const CREDIT = {
  name: 'Credits given',
  draft: (authored: Record<string, unknown>) =>
    draftSettlement(authored, 'Credits given', {
      target: entity(INVOICE),
      applicationLabel: 'Credit given uses',
      prefix: 'CG',
      creditRole: 'northstar.ledger:role.revenue',
    } as never),
};

test(
  'a running business moves over: open bills and opening stock, by clicking',
  { timeout: 1_500_000 },
  async (t) => {
    await withThreeInOne(
      t,
      async (shop) => {
        const { f, o, page, mark } = shop;
        await setUpCompany(shop, ['sale']);
        await newItem(o, { sku: 'PART-AX19', name: ITEM });
        await newParty(o, 'C-01', 'Customer A');
        await newParty(o, 'C-02', 'Customer B');
        await newParty(o, 'S-01', 'Supplier A');
        mark('company, item and parties');

        await bringIn(shop, 'Customer invoices', '1500.00', [
          ['Customer A', 'INV-71', '2019-11-20', '2019-12-20', '1,200.00'],
          ['Customer B', 'INV-82', '2019-12-10', '2020-01-31', '300.00'],
        ]);
        assert.match(
          await o.text(),
          /On 2019-12-31, CAD 1,500\.00 is owed by customers in all, and the receivable account holds the same\./u,
        );
        if (process.env.MOVE_IN_SHOTS)
          await page.screenshot({
            path: `${process.env.MOVE_IN_SHOTS}/bills.png`,
            fullPage: true,
          });
        await bringIn(shop, 'Supplier bills', '450.00', [
          ['Supplier A', '1001', '2019-12-01', '2020-01-15', '450.00'],
        ]);
        mark('bills');

        await setStaffPart(f, 'open-kinds', 'openingStock');
        await countOpening(shop, '10');
        await openCount(o);
        await o.inDialog('Post');
        assert.match(
          await o.inDialog('Review Post'),
          /Seal kit, needs what one costs/u,
        );
        await o.inDialog('Edit inputs');
        await o.fill(
          'Line 1 · Seal kit · +10 EA · what one costs in CAD',
          '12.50',
        );
        const read = await o.inDialog('Review Post', 'Confirm Post');
        assert.match(
          read,
          /CAD 125\.00 comes into Inventory against 3900 Opening balance equity\. Booked on 2019-12-31, the day before your books start\./u,
        );
        if (process.env.MOVE_IN_SHOTS)
          await page.screenshot({
            path: `${process.env.MOVE_IN_SHOTS}/stock.png`,
            fullPage: true,
          });
        assert.match(await o.inDialog('Confirm Post'), /Post: done/u);
        assert.deepEqual(await stockOf(o, ITEM), {
          onHand: '10',
          owed: '0',
          value: 'CAD 125.00',
        });
        mark('opening stock');

        // The brief's own figure: -1,500.00 + 450.00 - 125.00.
        const books = async () =>
          Object.fromEntries(
            (await trialBalance(o)).map(([code, , debit, credit]) => [
              code,
              Number(debit || 0) - Number(credit || 0),
            ]),
          );
        const start = await books();
        assert.deepEqual(
          [start['1100'], start['1200'], start['2000'], start['3900']],
          [1500, 125, -450, -1175],
        );
        await o.sidebar('Companies');
        await o.open('DEFAULT');
        await o.open('Balance sheet');
        const sheet = await o.text();
        assert.match(sheet, /Opening balance equity/u);
        assert.match(sheet, /1,?175\.00/u);
        t.diagnostic('balance sheet: ' + sheet.slice(0, 1500));

        // Paid in part, credited in part, like any other.
        await money(o, 'Customer payments', {
          name: 'Payment 1',
          customer: 'Customer A',
          amount: '500.00',
        });
        await issue(o);
        await applyTo(o, 'INV-71 · CAD 1200.00', '500.00');
        await ownList(o, 'Credits given');
        await o.press('New');
        await o.fill('Name', 'Credit 1');
        await o.fill('Currency', 'CAD');
        await o.fill('Document date', companyToday());
        await o.choose('Customer', 'Customer', 'Customer A');
        await o.fill('Line 1 item', 'Allowance on the old invoice');
        await o.fill('Line 1 amount', '100');
        await o.press('Save draft');
        await issue(o);
        await applyTo(o, 'INV-71 · CAD 700.00', '100.00');
        await o.visit(`${f.realm.erpOrigin}/?openAccounts=receivable`);
        const owed = await o.text();
        t.diagnostic('who owes us: ' + owed.slice(0, 1200));
        assert.match(
          owed,
          /Customer A (?:0\.00 ){4}600\.00 .*Total CAD .*900\.00/u,
        );
        mark('paid and credited');

        // Something is paid on it: it is not taken back. The other one is.
        await ownList(o, 'Customer invoices');
        await o.openRow('Customer B', 'Open');
        await o.pressVoid('Entered by mistake');
        await o.press('Confirm Void');
        assert.match(await o.text(), /Void complete\./u);
        await bringIn(shop, 'Customer invoices', '', [
          ['Customer B', 'INV-82', '2019-12-10', '2020-01-31', '310.00'],
        ]);
        assert.equal((await books())['3900'], -1185);
        mark('taken back and entered again');

        // Undone while nothing followed, entered again, and then in use.
        await openCount(o);
        await o.inDialog('Reverse');
        await o.fill('Reason', 'Counted twice');
        await o.inDialog('Review Reverse', 'Confirm Reverse');
        assert.match(await o.inDialog('Confirm Reverse'), /Reverse: done/u);
        assert.equal((await books())['3900'], -1060);
        await countOpening(shop, '10');
        await openCount(o, 'CNT-000003');
        await o.inDialog('Post');
        await o.fill(
          'Line 1 · Seal kit · +10 EA · what one costs in CAD',
          '12.50',
        );
        await o.inDialog('Review Post', 'Confirm Post');
        assert.match(await o.inDialog('Confirm Post'), /Post: done/u);
        await buy(o, {
          name: 'Lot 1',
          item: ITEM,
          quantity: '10',
          cost: '13.5',
        });
        // 125.00 and 135.00 on twenty.
        assert.equal((await stockOf(o, ITEM)).value, 'CAD 260.00');
        await openCount(o, 'CNT-000003');
        await o.inDialog('Reverse');
        await o.fill('Reason', 'Too late');
        await o.inDialog('Review Reverse', 'Confirm Reverse');
        assert.match(
          await o.inDialog('Confirm Reverse'),
          /Seal kit moved after this opening stock was brought in, so it cannot be taken back/u,
        );
        await o.press('Back to order');
        assert.equal((await stockOf(o, ITEM)).value, 'CAD 260.00');
        mark('undone, entered again, in use');
      },
      { steps: [...MOVE_IN_STEPS, CREDIT] },
    );
  },
);

/** Paste, read and confirm the open bills of one list. */
async function bringIn(
  { o }: Shop,
  list: string,
  total: string,
  rows: readonly (readonly string[])[],
) {
  await ownList(o, list);
  await o.open('Open bills at the start day');
  assert.equal(await o.heading(), 'Open bills at the start day');
  assert.match(
    await o.text(),
    /tax inside an open one is not worked out here/iu,
  );
  // The page is the block “Records from a file” (IMPORT-BOOKS-1).
  const form = o.form('Check the rows');
  await o.fill('Currency of Amount left', 'CAD', form);
  if (total) await o.fill('Total of Amount left in your list', total, form);
  await o.fill(
    'Rows copied from a spreadsheet',
    rows.map((row) => row.join('\t')).join('\n'),
    form,
  );
  await o.press('Check the rows');
  const many = `${String(rows.length)} ${rows.length === 1 ? 'record' : 'records'}`;
  await o.press(
    `Bring in: ${String(rows.length)} ${rows.length === 1 ? 'row' : 'rows'} to Default legal entity`,
  );
  assert.match(await o.text(), new RegExp(`Added ${many}`, 'u'));
}

/** An opening count of the item, entered and reviewed. */
async function countOpening({ o }: Shop, quantity: string) {
  await o.sidebar('Stock counts');
  await o.press('New');
  await o.choose('Location', 'North', 'North depot', 'North depot NORTH');
  await o.fill('Narrative', 'What was there when the books started');
  await o.fill('Count type', 'Opening inventory');
  await o.choose('Line 1 product', 'Seal', ITEM, 'Seal kit PART-AX19 · EA');
  await o.fill('Line 1 physical count', quantity);
  await o.press('Save draft');
  assert.match(await countTask(o, 'Start counting'), /Start counting: done/u);
  assert.match(await countTask(o, 'Review'), /Review: done/u);
}
