// postgres-suite: postgres-191 (estimate 330 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { netByRole, phaseClock } from '../helpers/from-blank-journey.js';
import {
  assertBrowserOnly,
  booksOnScreen,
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
  clickRecordDesign,
  clickTogether,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';
import {
  assertColumns,
  assertShownRows,
  RECEIVE_PREVIEW_COLUMNS,
} from '../helpers/staff-record-pages.js';
import { SUPPLY_DESIGNS } from '../helpers/owner-clicks-purchase-designs.js';

// STAFF-PUBLISH-SET-1. In one Chromium page, on the deployed staff ERP,
// identity and worker processes, the owner of a blank company clicks two
// designs: a request with a supply plan, and an arrival built on it while
// neither is live. Both are ticked on Customize, read whole, sent as one
// review and approved once; both are then live and used together: a request
// is opened and an arrival against it received into stock, at its own price.
// Every request the page sends is matched one for one with the listener's.
test('an owner sends two designs, the second built on the first, as one review and uses both', async (t) => {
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

        // The request is designed and saved; the arrival is designed on it
        // while neither is live; both are ticked and sent as one review.
        const [request, arrivals] = SUPPLY_DESIGNS;
        assert.ok(request?.kind === 'record' && arrivals?.kind === 'record');
        await clickRecordDesign(o, request, {});
        await clickRecordDesign(o, arrivals, { on: request.name });
        clock.mark('two designs saved');
        const sentAt = Date.now();
        const title = await clickTogether(o, [request, arrivals]);
        clock.mark('ready for a decision');
        await openDecisionsFromCustomize(o, title);
        await approveOnDecisions(page, title, true, [
          request.title,
          arrivals.title,
        ]);
        await waitUntilLive(o, title, request.entry);
        assert.ok(
          await o.hasSidebarEntry(arrivals.entry),
          'only one of the two designs is live',
        );
        t.diagnostic(
          'one review of two designs, from Review together to both live: ' +
            ((Date.now() - sentAt) / 1000).toFixed(1) +
            ' s',
        );
        // Read only: one approval, the owner's own, for both.
        await assertOwnApprovals(f.pool, realm, 1);
        clock.mark('both live');

        // The company page: books start, chart, one cash account, stock books.
        await o.sidebar('Companies');
        await o.open('DEFAULT');
        assert.equal(await o.heading(), 'Default legal entity');
        const start = { 'Books start (YYYY-MM-DD)': '2020-01-01' };
        await companyTask(o, 'Set books start', start, start);
        await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
        const retire = {
          'Account code': '1010',
          'Kind (a core role name, such as cash)': 'cash',
          Name: 'Bank',
          'Active (yes or no)': 'no',
          'Current name (empty for a new code)': 'Bank',
          'Currently active (yes or no; empty for a new code)': 'yes',
        };
        await companyTask(o, 'Put account', retire, retire);
        const [receiving, chosen] = stockAccounting('Receive stock (Arrivals)');
        await companyTask(o, 'Set up stock accounting', receiving, {
          ...chosen,
          'Inventory account code': '1200 · Inventory · Inventory asset',
          'Goods received not billed account code':
            '2400 · Accrued liabilities · Goods received not billed',
          'Cost of sales account code (only for an action that sells or issues stock)':
            'Not used by this action',
        });
        clock.mark('company page');

        // A product and a supplier; a request for 5 at CAD 7, opened; an
        // arrival of 5 at CAD 4 against it, marked ready, then received.
        await clickProductAndParties(o, [['S-01', 'Supplier A']]);
        const { arrival } = await clickSupply(o, {
          request: 'Request 1',
          line: 'First request line',
          quantity: '5',
          rate: '7',
          amount: '35',
          arrival: 'First delivery',
          cost: '4',
        });
        await o.press('Receive stock');
        const receipt = await o.preview();
        assert.equal(receipt.title, 'Confirm Receive stock');
        assert.match(
          receipt.summary,
          /Debit inventory and credit the accrued liability/u,
        );
        assertColumns(receipt.columns, RECEIVE_PREVIEW_COLUMNS);
        // Five units at the arrival's CAD 4, not the request's CAD 7.
        assertShownRows(
          receipt.rows,
          [
            [
              'Seal kit (PART-AX19)',
              'North depot (NORTH)',
              '5',
              'EA',
              'Request 1',
              'CAD 4',
              'complete',
              'CAD 20.00',
              '0/1',
            ],
          ],
          'the receipt page did not show five units at the actual price',
        );
        assert.deepEqual(
          await stockMovements(f),
          [],
          'the preview moved stock',
        );
        await o.press('Confirm Receive stock');
        assert.match(await o.text(), /Receive stock complete\./u);
        assert.deepEqual(
          await netByRole(f),
          { accrued_liability: '-2000', inventory_asset: '2000' },
          'the receipt did not book CAD 20 of stock against received-not-billed',
        );
        clock.mark('receive');

        assert.deepEqual(
          await stockMovements(f),
          [{ record: arrival, quantity: '5', value: '20' }],
          'expected one receipt of 5 worth CAD 20',
        );
        const books = await booksOnScreen(o, 'Seal kit');
        assert.equal(books.stock?.['On hand'], '5', 'Stock by item');
        o.assertClean('while two designs were sent together');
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
