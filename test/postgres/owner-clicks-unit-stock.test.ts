// postgres-suite: postgres-190 (estimate 480 s)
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
  clickBookingDesign,
  clickRecordDesign,
  openDecisionsFromCustomize,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import { SUPPLY_DESIGNS } from '../helpers/owner-clicks-purchase-designs.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';

// UNIT-STOCK-2, clicked by the owner alone from a blank company, under the
// honesty rules of owner-clicks-purchase.test.ts: the hosting company's two
// steps come first, the staff ERP, identity service and worker run as their
// own processes with their own database logins, every control is found by the
// words a person reads, every design is approved by the owner on Decisions,
// nothing is posted beside the browser, and the page's request log matches the
// ERP listener's one for one.
//
// The owner designs the request and the arrival that stock an item, and a
// booking that moves stock ("Bookings that move stock" on Customize: a record
// type that is booked, with its item, where it is kept and where it is when it
// is out, and the record type that books it). They keep stock accounting on,
// receive five at CAD 4, book one of them by name, hand it over after reading
// what will move, see it at its out place on "Stock by location" (four and
// one, five in all on "Stock by item" and "Inventory value"), and take it
// back. The company's books never move after the receipt.
const BOOKING = {
  name: 'Visit',
  booked: 'Tool',
  title: 'Tool and Visit: new record types and 6 more changes',
};
const UNIT = 'Pressure tester 1';
const [HOME, OUT] = ['North depot', 'Out with customers'];

/** Wall time in the business calendar, as the Start and End fields take it. */
const wallTime = (ms: number) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Edmonton',
    dateStyle: 'short',
    timeStyle: 'short',
  })
    .format(new Date(ms))
    .replace(' ', 'T');

/** "Stock by location": each place of the item, by its code, with what is on hand there. */
async function byLocation(o: OwnerClicks) {
  await o.sidebar('Stock by location');
  const table = await o.table();
  const column = (name: string) => {
    const at = table.columns.findIndex((c) => c.startsWith(name));
    assert.ok(at >= 0, name + ' not in ' + JSON.stringify(table.columns));
    return at;
  };
  const [item, place, hand] = ['Item', 'Location', 'On hand'].map(column);
  return Object.fromEntries(
    table.rows
      .filter((row) => row[item!] === 'Seal kit')
      .map((row) => [row[place!]!, row[hand!]!]),
  );
}

test('an owner alone books, hands over and takes back a unit that is in stock', async (t) => {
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
        clock.mark('sign-in and warehouse');

        const live = async (title: string, entry: string) => {
          await openDecisionsFromCustomize(o, title);
          await approveOnDecisions(page, title, true);
          await waitUntilLive(o, title, entry);
        };
        for (const design of SUPPLY_DESIGNS) {
          assert.equal(design.kind, 'record');
          await live(await clickRecordDesign(o, design), design.entry);
        }
        await live(await clickBookingDesign(o, BOOKING), 'Tool');
        assert.ok(await o.hasSidebarEntry('Visit'));
        await assertOwnApprovals(f.pool, realm, 3);
        clock.mark('designs');

        // The company keeps books and stock accounting.
        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const start = { 'Books start (YYYY-MM-DD)': '2020-01-01' };
        await companyTask(o, 'Set books start', start, start);
        await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
        const [receiving, chosen] = stockAccounting('Receive stock (Arrivals)');
        await companyTask(o, 'Set up stock accounting', receiving, chosen);
        clock.mark('company page');

        // Five in stock at CAD 4.
        await clickProductAndParties(o, [['S-01', 'Supplier A']]);
        await clickSupply(o, {
          request: 'Request 1',
          line: 'First request line',
          quantity: '5',
          rate: '7',
          amount: '35',
          arrival: 'First delivery',
          cost: '4',
        });
        await o.press('Receive stock');
        await o.press('Confirm Receive stock');
        assert.match(await o.text(), /Receive stock complete\./u);
        assert.deepEqual(await byLocation(o), { NORTH: '5' });
        const books = await booksOnScreen(o, 'Seal kit');
        const ledger = await netByRole(f);
        assert.deepEqual(ledger, {
          accrued_liability: '-2000',
          inventory_asset: '2000',
        });
        clock.mark('receive');

        // The place it is at when it is out, the unit, and who books it.
        await o.sidebar('Locations');
        await o.press('New');
        await o.fill('Code', 'OUT');
        await o.fill('Name', OUT);
        await o.fill('Type', 'Warehouse');
        await o.press('Save');
        await o.sidebar('Tool');
        await o.press('New');
        await o.fill('Name', UNIT);
        await o.fill('Stock item', 'Seal kit');
        await o.fill('Kept at', HOME);
        await o.fill('Out at', OUT);
        await o.press('Save');
        assert.equal(await o.heading(), 'Edit ' + UNIT);
        const open = async () => {
          await o.sidebar('Visit');
          await o.open('First visit');
        };
        await o.sidebar('Visit');
        await o.press('New');
        await o.fill('Name', 'First visit');
        await o.press('Save');
        await open();

        // Hours that have begun are refused in words, and nothing is held.
        const hold = async (from: number) => {
          await o.fill('Start', wallTime(from));
          await o.fill('End', wallTime(Date.now() + 3 * 3_600_000));
          await o.fill('Which Tool', UNIT);
          await o.press('Review Hold Tool');
          await o.press('Confirm Hold Tool');
        };
        await o.press('Hold Tool');
        await hold(Date.now() - 600_000);
        assert.match(await o.text(), /The start has already passed\./u);
        const from = Math.ceil(Date.now() / 60_000 + 0.5) * 60_000;
        await hold(from);
        assert.match(await o.text(), /Hold Tool: done/u);
        await o.press('Back to order');
        await o.press('Confirm Tool');
        await o.press('Review Confirm Tool');
        await o.press('Confirm Confirm Tool');
        assert.match(await o.text(), /Confirm Tool: done/u);
        // Booking alone moves nothing.
        assert.deepEqual(await byLocation(o), { NORTH: '5' });
        clock.mark('book');

        // Its hours begin; the review names the item and both places.
        await page.waitForTimeout(Math.max(0, from - Date.now()) + 1_000);
        await open();
        await o.press('Hand over Tool');
        await o.press('Review Hand over Tool');
        assert.match(
          await o.text(),
          new RegExp(`Stock: 1 EA of Seal kit moves from ${HOME} to ${OUT}\\.`),
        );
        assert.equal((await stockMovements(f)).length, 1, 'the review moved');
        await o.press('Confirm Hand over Tool');
        assert.match(await o.text(), /Hand over Tool: done/u);
        clock.mark('hand over');

        // Out: counted once, at its out place; nothing in the books moved.
        assert.deepEqual(await byLocation(o), { NORTH: '4', OUT: '1' });
        assert.deepEqual(
          await booksOnScreen(o, 'Seal kit'),
          books,
          'stock by item, inventory value or the trial balance moved',
        );
        assert.equal(books.stock?.['On hand'], '5');
        assert.equal(books.value?.['On hand'], '5');
        assert.deepEqual(await netByRole(f), ledger);
        clock.mark('out, on screen');

        await open();
        await o.press('Return Tool');
        await o.press('Review Return Tool');
        assert.match(
          await o.text(),
          new RegExp(`Stock: 1 EA of Seal kit moves from ${OUT} to ${HOME}\\.`),
        );
        await o.press('Confirm Return Tool');
        assert.match(await o.text(), /Return Tool: done/u);
        const back = await byLocation(o);
        assert.equal(back.NORTH, '5');
        assert.ok(['0', undefined].includes(back.OUT), JSON.stringify(back));
        assert.deepEqual(await booksOnScreen(o, 'Seal kit'), books);
        assert.deepEqual(await netByRole(f), ledger);
        clock.mark('take back');

        // Read only: the receipt and two moves of one, no value on a move,
        // and stock accounting says why there is none.
        const moves = await stockMovements(f);
        assert.deepEqual(moves.map((m) => m.quantity).sort(), [
          '-1',
          '-1',
          '1',
          '1',
          '5',
        ]);
        const outcomes = await f.pool.query<{ outcome: string; n: number }>(
          `SELECT disposition AS outcome, count(*)::int AS n
             FROM platform.stock_accounting_outcomes
            WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)
            GROUP BY 1 ORDER BY 1`,
          [realm.tenantId, realm.environmentId, f.company],
        );
        assert.deepEqual(
          outcomes.rows.find((row) => row.outcome === 'neutralTransfer'),
          { outcome: 'neutralTransfer', n: 2 },
        );
        o.assertClean('during the booking');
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
        '\nphases so far: ' +
        JSON.stringify(clock.seconds) +
        '\nlast clicked steps:\n' +
        (clicks?.trace() ?? []).join('\n');
    throw error;
  }
  t.diagnostic(JSON.stringify(clock.seconds));
  t.diagnostic('slowest steps: ' + JSON.stringify(clicks?.slowest()));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});
