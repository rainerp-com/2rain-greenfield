// postgres-suite: postgres-11 (estimate 886 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { netByRole, phaseClock } from '../helpers/from-blank-journey.js';
import {
  assertBrowserOnly,
  booksOnScreen,
  clickedDocument,
  clickFirstLocation,
  clickProductAndParties,
  clickSupply,
  companyTask,
  STARTER_CHART,
  stockAccounting,
  stockMovements,
} from '../helpers/owner-clicks-journey.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import {
  approveOnDecisions,
  assertOwnApprovals,
  openDecisionsFromCustomize,
  clickBillDesign,
  clickRecordDesign,
  clickSettlementDesign,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import {
  billTaken,
  clickMoney,
  clickOrder,
  clickRefundDesign,
  issueRefund,
  minuteAfter,
  owedOnOrder,
  prepareSlip,
  pressBillTaken,
  REFUND_DESIGN,
  shipNext,
  stockPage,
} from '../helpers/owner-clicks-distribution.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';
import { SALE_DESIGNS } from '../helpers/owner-clicks-purchase-designs.js';

// OWNER-DISTRIBUTION-1: an order for more than is on hand, clicked by the
// owner alone from a blank company, under OWNER-JOURNEYS-5's rules (the same
// two hosting debts; the page's request log against the ERP listener's, one
// for one). One item arrives in two lots of different cost; an order for 10
// ships the 7 that are there; the stock page shows the 3 still owed; more
// arrives at a third cost and the rest ships; nothing past the order can be
// prepared; each shipment is billed; the first is paid, comes back at the
// cost it left at (not the average of that day) and is refunded from the
// customer's own payment. After every movement the Inventory value page
// shows quantity and cost, the order page shows ordered, taken, put back and
// still owed, and at the end it equals the ledger's inventory account and the
// stored movements. BILL-TAKEN-1: each bill is drafted by the order's "Bill
// what was taken", for what its slip took times the price per unit; pressed
// again it finds nothing new, before and after the return.
test('an owner alone ships an order in parts, bills it and takes some back by clicking', async (t) => {
  const clock = phaseClock();
  const debts = new DebtLedger();
  const requests: { method: string; path: string }[] = [];
  let clicks: OwnerClicks | undefined;
  let worker: StaffWorkerProcess | undefined;
  try {
    await withStaffBrowser(
      async (f) => {
        const { realm } = f;
        worker = startStaffWorkerProcess(f);
        const browser = await launchStaffBrowser(f);
        f.review!.onClose(() => browser.close());
        const { page } = await ownerPageFor(browser, f);
        const o = (clicks = ownerClicks(
          page,
          realm.erpOrigin,
          realm.identityOrigin,
        ));
        // Everything from the first click on is the owner's browser.
        requests.splice(0);
        await o.watch();
        await clickFirstLocation(o);
        clock.mark('sign-in and warehouse');

        // BILL-TAKEN-1: this order's invoice names its price per unit.
        const designs = SALE_DESIGNS.map((design) =>
          design.kind === 'record' && design.invoice
            ? { ...design, invoice: { ...design.invoice, price: 'Quote' } }
            : design,
        );
        for (const design of [...designs, REFUND_DESIGN]) {
          const title = !('kind' in design)
            ? await clickRefundDesign(o)
            : design.kind === 'record'
              ? await clickRecordDesign(o, design)
              : design.kind === 'bill'
                ? await clickBillDesign(o, design)
                : await clickSettlementDesign(o, design);
          await openDecisionsFromCustomize(o, title);
          await approveOnDecisions(page, title, true);
          await waitUntilLive(o, title, design.entry);
        }
        await assertOwnApprovals(f.pool, realm, 5);
        clock.mark('designs');

        // Stock accounting for each of the three stock actions, and one cash
        // account: the starter chart has two and the refund needs one.
        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
        await companyTask(o, 'Set books start', start, start);
        await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
        for (const [action, cost] of [
          ['Receive stock (Arrivals)'],
          ['Take from stock (Dispatch orders entries slip)', '5000'],
          ['Put back in stock (Dispatch orders entries return)', '5000'],
        ] as const) {
          const [values, chosen] = stockAccounting(action, cost);
          await companyTask(o, 'Set up stock accounting', values, chosen);
        }
        const unused = {
          'Account code': '1000',
          'Kind (a core role name, such as cash)': 'cash',
          Name: 'Cash on hand',
          'Active (yes or no)': 'no',
          'Current name (empty for a new code)': 'Cash on hand',
          'Currently active (yes or no; empty for a new code)': 'yes',
        };
        await companyTask(o, 'Put account', unused, unused);
        clock.mark('company page');

        await clickProductAndParties(o, [
          ['S-01', 'Supplier A'],
          ['C-01', 'Customer A'],
        ]);
        const receive = async (
          lot: string,
          quantity: string,
          cost: string,
          receivedAt?: () => Promise<string>,
        ) => {
          const { arrival } = await clickSupply(o, {
            request: 'Purchase ' + lot,
            line: 'Lot ' + lot,
            quantity,
            rate: '3',
            amount: String(3 * Number(quantity)),
            arrival: 'Delivery ' + lot,
            cost,
            ...(receivedAt && { receivedAt }),
          });
          await o.press('Receive stock');
          assert.equal((await o.preview()).title, 'Confirm Receive stock');
          await o.press('Confirm Receive stock');
          assert.match(await o.text(), /Receive stock complete\./u);
          return arrival;
        };
        // What the owner reads on the two stock pages after each movement.
        const shows = async (
          expected: {
            onHand: string;
            owed: string;
            value: string;
            average: string;
          },
          when: string,
        ) => {
          const stock = await stockPage(o, 'Stock by item');
          const value = await stockPage(o, 'Inventory value');
          assert.deepEqual(
            {
              onHand: stock['On hand'],
              owed: stock.Committed,
              valued: value['On hand'],
              value: value['Known value'],
              average: value['Average cost'],
              unvalued: value['Unvalued quantity'],
            },
            { ...expected, valued: expected.onHand, unvalued: '0' },
            'the stock pages ' + when,
          );
        };
        const first = await receive('1', '4', '2.5');
        const second = await receive('2', '3', '3.25');
        await shows(
          {
            onHand: '7',
            owed: '0',
            value: 'CAD 19.75',
            average: 'CAD 2.821429',
          },
          'after two lots of different cost',
        );
        clock.mark('two lots');

        // 10 ordered, 7 there: the owner types 7 on the Take page, below the
        // order's own limit of 8 (TAKE-QUANTITY-1); 9 is refused, not cut.
        await clickOrder(o, {
          name: 'Order 1',
          quantity: '10',
          price: '5',
          total: '50',
          perSlip: '8',
        });
        const shown = (quantity: string, value: string) => [
          [
            'Seal kit (PART-AX19)',
            'North depot (NORTH)',
            quantity,
            'EA',
            'Order 1',
            'complete',
            value,
            '0/1',
          ],
        ];
        const owes = async (cells: readonly string[], when: string) =>
          assert.deepEqual(
            await owedOnOrder(o, 'Order 1'),
            [['Line 1 · Seal kit', 'EA', ...cells]],
            'the order page ' + when,
          );
        await owes(['10', '0', '0', '10', '0', '0'], 'before anything shipped');
        const part = await shipNext(o, 'Order 1', shown('7', 'CAD -19.75'), {
          box: 'Line 1 · Seal kit · 10 EA left to take, at most 8 per slip',
          refused: ['9', /At most 8 per slip, not 9\./u],
          quantity: '7',
        });
        await owes(['10', '7', '0', '3', '0', '7'], 'after the first shipment');
        await shows(
          { onHand: '0', owed: '3', value: '0.00', average: '—' },
          'after the first shipment, with 3 still owed',
        );
        const billOne = await billTaken(o, 'Order 1', {
          line: '7 EA · Order 1/1',
          amount: '35.00',
        });
        const billRows = (amount: string) => [
          ['1100 Accounts receivable', 'receivable', '', amount, ''],
          ['4000 Revenue', 'revenue', '', '', amount],
        ];
        assert.deepEqual(billOne.rows, billRows('35.00'));
        const nothingNew = async (when: string) =>
          assert.match(
            await pressBillTaken(o, 'Order 1'),
            /Nothing new to bill on Order 1\./u,
            'the order was billed again ' + when,
          );
        await nothingNew('for the same slip');
        clock.mark('first shipment and bill');

        // More arrives after that shipment, at a third cost; the rest ships.
        const shippedAt = Date.now();
        const third = await receive('3', '5', '3.1', () =>
          minuteAfter(shippedAt),
        );
        const rest = await shipNext(o, 'Order 1', shown('3', 'CAD -9.30'));
        await shows(
          { onHand: '2', owed: '0', value: 'CAD 6.20', average: 'CAD 3.1' },
          'after the rest shipped',
        );
        await owes(['10', '10', '0', '0', '7', '3'], 'after the rest shipped');
        assert.match(
          await prepareSlip(o, 'Order 1'),
          /Nothing was taken from stock No slip was prepared\. Check that every line has an item, a place and a quantity that is still to take\./u,
          'a slip was prepared for more than was ordered',
        );
        const billTwo = await billTaken(o, 'Order 1', {
          line: '3 EA · Order 1/2',
          amount: '15.00',
        });
        assert.deepEqual(billTwo.rows, billRows('15.00'));
        clock.mark('second shipment and bill');

        // The customer pays the first bill.
        const payment = await clickMoney(
          o,
          'Customer receipt',
          'Transfer 1',
          '35',
        );
        await o.press('Issue');
        await o.press('Confirm Issue');
        await o.press('Show open balances');
        await o.fill('Document', 'CB-000001 · CAD 35.00');
        await o.fill('Amount to apply (CAD)', '35');
        await o.press('Review payment');
        await o.press('Confirm payment application');
        assert.match(await o.text(), /Applied 35\.00 CAD Balance 0\.00 CAD/u);
        clock.mark('payment');

        // The first shipment comes back: CAD 19.75, what it left at.
        await o.sidebar('Dispatch orders');
        await o.open('Order 1');
        await o.openRow('Order 1/1');
        assert.equal(o.record(), part);
        // RETURN-PART-2: the page asks how many came back, and whether they
        // are sent again.
        await o.press('Put back');
        await o.fill('Line 1 · Seal kit · 7 EA still out', '7');
        await o.fill('Send them again?', 'Yes, they are still owed');
        await o.press('Review Put back');
        await o.press('Confirm Put back');
        assert.match(await o.text(), /Put back: done/u);
        await o.press('Back to order');
        await o.openRow(' return ', 'Ready');
        const back = o.record();
        await o.press('Put back in stock');
        assert.deepEqual(
          (await o.preview()).rows,
          // What comes back, of what was shipped.
          shown('7', 'CAD 19.75').map((row) => row.toSpliced(2, 0, '7')),
          'the return did not come back at the cost it left at',
        );
        await o.press('Confirm Put back in stock');
        assert.match(await o.text(), /Put back in stock complete\./u);
        await shows(
          {
            onHand: '9',
            owed: '7',
            value: 'CAD 25.95',
            average: 'CAD 2.883333',
          },
          'after the return',
        );
        await nothingNew('after a return');
        assert.match(
          await o.text(),
          /7 EA taken on Order 1\/1 is billed on CB-000001, but 7 of it came back\. Void CB-000001\./u,
          'the bill of returned goods is not named',
        );
        await owes(['10', '10', '7', '7', '10', '0'], 'after the return');
        // The customer wants no replacement: closing drops what is owed.
        await o.sidebar('Dispatch orders');
        await o.open('Order 1');
        await o.press('Close');
        await o.press('Confirm Close');
        assert.equal((await stockPage(o, 'Stock by item')).Committed, '0');
        clock.mark('return');

        // The payment is released, the bill voided and the money paid back.
        await o.sidebar('Customer receipt');
        await o.open('Transfer 1');
        await o.press('Show applied amounts');
        await o.press('Release');
        await o.press('Confirm release of an applied amount');
        await o.sidebar('Customer bill');
        await o.openRow('CB-000001');
        await o.pressVoid('Entered by mistake', 'bill');
        await o.press('Confirm Void');
        assert.match(await o.text(), /Void complete\./u);
        const refund = await clickMoney(o, 'Customer refund', 'Refund 1', '35');
        assert.deepEqual(
          (await issueRefund(o, page, 'Transfer 1 · RC-000001')).rows,
          [
            ['1010 Bank', 'cash', '', '', '35.00'],
            ['1100 Accounts receivable', 'receivable', '', '35.00', ''],
          ],
        );
        clock.mark('refund');

        // The books and the stock on the product's pages, then as stored.
        const onScreen = await booksOnScreen(o, 'Seal kit');
        const accounts = onScreen.trial.find(
          (table) => table.caption === 'Account balances',
        )!.rows;
        assert.deepEqual(
          accounts.map((row) => row.slice(1)),
          [
            ['1010', 'Bank', 'asset', '0.00', '35.00'],
            ['1050', 'Undeposited funds', 'asset', '35.00', '0.00'],
            ['1100', 'Accounts receivable', 'asset', '15.00', '0.00'],
            ['1200', 'Inventory', 'asset', '25.95', '0.00'],
            ['2400', 'Accrued liabilities', 'liability', '0.00', '35.25'],
            ['4000', 'Revenue', 'income', '0.00', '15.00'],
            ['5000', 'Cost of sales', 'expense', '9.30', '0.00'],
          ],
          'the trial balance on the company page',
        );
        const inventory = accounts.find((row) => row[1] === '1200')!;
        assert.equal(
          onScreen.value?.['Known value'],
          'CAD ' + inventory[4],
          'the inventory value page and the ledger disagree',
        );
        clock.mark('books and stock on screen');

        assert.deepEqual(
          await stockMovements(f),
          [
            { record: first, quantity: '4', value: '10' },
            { record: second, quantity: '3', value: '9.75' },
            { record: part, quantity: '-7', value: '-19.75' },
            { record: third, quantity: '5', value: '15.5' },
            { record: rest, quantity: '-3', value: '-9.3' },
            { record: back, quantity: '7', value: '19.75' },
          ],
          'expected three receipts, two shipments and one return at its own cost',
        );
        assert.deepEqual(await netByRole(f), {
          accrued_liability: '-3525',
          cash: '-3500',
          cost_of_sales: '930',
          inventory_asset: '2595',
          receivable: '1500',
          revenue: '-1500',
          undeposited_funds: '3500',
        });
        assert.deepEqual(
          [
            await clickedDocument(f, 'custom_customer_bill', billOne.record),
            await clickedDocument(f, 'custom_customer_bill', billTwo.record),
            await clickedDocument(f, 'custom_customer_receipt', payment),
            await clickedDocument(f, 'custom_customer_refund', refund),
          ],
          [
            { state: 'void', number: 'CB-000001', balance: '0' },
            { state: 'open', number: 'CB-000002', balance: '15' },
            { state: 'settled', number: 'RC-000001', balance: '0' },
            { state: 'settled', number: 'RF-000001', balance: '0' },
          ],
        );
        o.assertClean('while the order was shipped in parts');
        assertBrowserOnly(requests, o.takeRequests(), o.aborted());
        o.stop();
      },
      {
        drafts: true,
        blank: true,
        deployed: true,
        debts,
        onErpRequest: ({ method, path }) => {
          requests.push({ method, path });
        },
      },
    );
  } catch (error) {
    // Ruling 8b: where a failed journey was, for a run no one can repeat.
    t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
    t.diagnostic('last clicked steps:');
    for (const line of clicks?.trace() ?? []) t.diagnostic(line);
    t.diagnostic('staff worker: ' + (worker?.output() ?? ''));
    if (error instanceof Error)
      error.message +=
        '\nphases so far: ' +
        JSON.stringify(clock.seconds) +
        '\nlast clicked steps:\n' +
        (clicks?.trace() ?? []).join('\n');
    throw error;
  }
  t.diagnostic(JSON.stringify(clock.seconds));
  t.diagnostic('debts: ' + JSON.stringify(debts.counts()));
  // BATCH-250B (review R5): the slowest page loads, for the record.
  t.diagnostic('slowest steps: ' + JSON.stringify(clicks?.slowest()));
  // OWNER-JOURNEYS-5: only the hosting company's two steps remain. The
  // draft writer the test hosted (fixtureHostsStaffDraftWriter), the posted
  // designs, the reviewer's stored id and the design chosen by stored id are
  // gone; any of them returning fails here.
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});
