// postgres-suite: postgres-268 (estimate 200 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { netByRole, phaseClock } from '../helpers/from-blank-journey.js';
import { DebtLedger } from '../helpers/from-blank-debts.js';
import {
  assertBrowserOnly,
  clickFirstLocation,
  clickProductAndParties,
} from '../helpers/owner-clicks-journey.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import {
  approveOnDecisions,
  clickRecordDesign,
  openDecisionsFromCustomize,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import { MONEY_FORMAT } from '../helpers/owner-clicks-purchase-designs.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';

// BILL-LINES-STAGE-1, clicked by the owner alone from a blank company: on
// Customize the owner ticks "Open" and "Closed" under "Billed in these
// stages", saves, approves and sees it live. Then a draft order says that it
// is not billed yet, an open one is billed, and an order cancelled with a line
// not billed says before Confirm what is not billed and afterwards that
// nothing more is. The hosting steps are those of owner-clicks-sale.
const ORDERS = {
  name: 'Orders',
  title: 'Orders and Order bill: new record types and 13 more changes',
  header: { type: 'Party', name: 'Customer' },
  lines: 'Entries',
  value: 'Requested',
  valueType: 'Decimal (up to 20 whole digits and 9 decimal places)',
  columns: [['Charge', MONEY_FORMAT]],
  line: { type: 'Item', name: 'Product' },
  stock: 'Plan outgoing stock · Take on confirmation',
  invoice: {
    name: 'Order bill',
    amount: 'Charge',
    prefix: 'OB',
    stages: ['Open', 'Closed'],
  },
} as const;
const BILLED_IN = 'bill it once it is Open or Closed. Press “Open” first.';

test(
  'an owner chooses the stages an order is billed in, and a cancelled order is not billed',
  { timeout: 900_000 },
  async (t) => {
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
          requests.splice(0);
          await o.watch();
          await clickFirstLocation(o);
          const title = await clickRecordDesign(o, ORDERS);
          await openDecisionsFromCustomize(o, title);
          // The approver reads the stages before the passkey.
          await approveOnDecisions(page, title, true, [
            /“Bill lines” on “Orders” \(when it is “Open” and “Closed”\)/u,
          ]);
          await waitUntilLive(o, title, 'Orders');
          clock.mark('design');
          await clickProductAndParties(o, [['C-01', 'Customer A']]);

          const order = async (name: string, charge: string) => {
            await o.sidebar('Orders');
            await o.press('New');
            await o.fill('Name', name);
            await o.fill('Currency', 'CAD');
            await o.choose('Location', 'North', 'North depot');
            await o.choose('Customer', 'Customer', 'Customer A');
            await o.fill('Line 1 description', 'Pieces');
            await o.fill('Line 1 requested', '2');
            await o.fill('Line 1 charge', charge);
            await o.choose('Line 1 product', 'Seal', 'Seal kit');
            await o.press('Save draft');
            assert.equal(await o.heading(), name);
            assert.ok(
              (await o.text()).includes(`This Orders is Draft; ${BILLED_IN}`),
              'a draft order does not say when it is billed',
            );
            await o.press('Open');
            await o.press('Confirm Open');
            assert.doesNotMatch(await o.text(), /bill it once|billed/u);
          };
          await order('Order 1', '20');
          await o.press('Bill lines');
          await o.press('Review Bill lines');
          assert.doesNotMatch(await o.text(), /bill it once/u);
          await o.press('Confirm Bill lines');
          assert.match(await o.text(), /Bill lines: done/u);

          await order('Order 2', '45');
          await o.press('Cancel');
          assert.match(
            await o.text(),
            /Not billed yet: CAD 45\.00 before tax\. After this “Bill lines” bills nothing more for this record\. Press “Bill lines” and issue the invoice first if something is still owed\. You can still confirm\./u,
            'cancelling does not say what is not billed yet',
          );
          await o.press('Confirm Cancel');
          assert.match(
            await o.text(),
            /This Orders is Cancelled: nothing more is billed\. To bill what is still owed, type an invoice for its customer by hand\./u,
            'the page of a cancelled order does not say it',
          );
          await o.press('Bill lines');
          await o.press('Review Bill lines');
          assert.match(
            await o.text(),
            /is Cancelled: nothing more is billed\./u,
          );
          await o.sidebar('Order bill');
          // One bill in all: Order 1's. The cancelled order made none.
          assert.match(await o.text(), /\b1 matching record\b/u);
          await o.openRow('Customer A', 'Draft');
          assert.match(await o.text(), /20\.00 CAD/u);
          assert.deepEqual(await netByRole(f), {});
          clock.mark('orders');
          o.assertClean('during the orders');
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
      t.diagnostic('staff worker: ' + (worker?.output() ?? ''));
      if (error instanceof Error)
        error.message +=
          '\nlast clicked steps:\n' + (clicks?.trace() ?? []).join('\n');
      throw error;
    }
    t.diagnostic(JSON.stringify(clock.seconds));
    t.diagnostic('slowest steps: ' + JSON.stringify(clicks?.slowest()));
  },
);
