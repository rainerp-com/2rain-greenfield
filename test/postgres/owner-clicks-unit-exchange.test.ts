// postgres-suite: postgres-259 (estimate 420 s)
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

// UNIT-EXCHANGE-1, clicked by the owner alone from a blank company, under the
// honesty rules of owner-clicks-purchase.test.ts (own processes, own logins,
// controls found by their words, the owner approves on Decisions, the page's
// request log matches the listener's one for one).
//
// The owner designs a booking that moves stock and ticks that the booked one
// can be exchanged. Five are received at CAD 4. The first tester goes out on a
// visit, breaks down, and the owner exchanges it: another visit has the third
// one, which is refused with its reason before any confirmation; the second one
// is free, the page says what comes back and what goes out, and one
// confirmation does both. The visit goes on, its return brings the second one
// back, and the company's books never move after the receipt.
const BOOKING = {
  name: 'Visit',
  booked: 'Tool',
  title: 'Tool and Visit: new record types and 7 more changes',
  exchange: true as const,
};
const [ONE, TWO, THREE] = [1, 2, 3].map(
  (n) => `Pressure tester ${String(n)}`,
) as [string, string, string];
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

test('an owner alone exchanges a unit that broke down during a visit, and the visit goes on', async (t) => {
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
          receivedDaysAgo: 5,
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

        // The place it is at when it is out, the units, and who books them.
        await o.sidebar('Locations');
        await o.press('New');
        await o.fill('Code', 'OUT');
        await o.fill('Name', OUT);
        await o.fill('Type', 'Warehouse');
        await o.press('Save');
        for (const unit of [ONE, TWO, THREE]) {
          await o.sidebar('Tool');
          await o.press('New');
          await o.fill('Name', unit);
          await o.fill('Stock item', 'Seal kit');
          await o.fill('Kept at', HOME);
          await o.fill('Out at', OUT);
          await o.press('Save');
        }
        const open = async (visit: string) => {
          await o.sidebar('Visit');
          await o.open(visit);
        };
        const hold = async (visit: string, unit: string, from: number) => {
          await o.sidebar('Visit');
          await o.press('New');
          await o.fill('Name', visit);
          await o.press('Save');
          await open(visit);
          await o.press('Hold Tool');
          await o.fill('Start', wallTime(from));
          await o.fill('End', wallTime(from + 3 * 3_600_000));
          await o.fill('Which Tool', unit);
          await o.press('Review Hold Tool');
          await o.press('Confirm Hold Tool');
          assert.match(await o.text(), /Hold Tool: done/u);
          await o.press('Back to order');
          await o.press('Confirm Tool');
          await o.press('Review Confirm Tool');
          await o.press('Confirm Confirm Tool');
          assert.match(await o.text(), /Confirm Tool: done/u);
        };
        // Somebody else has the third one from an hour after the start.
        await hold('Second visit', THREE, Date.now() + 3_600_000);
        const from = Math.ceil(Date.now() / 60_000 + 0.7) * 60_000;
        await hold('First visit', ONE, from);
        clock.mark('book');

        await page.waitForTimeout(Math.max(0, from - Date.now()) + 1_000);
        await open('First visit');
        await o.press('Hand over Tool');
        await o.press('Review Hand over Tool');
        await o.press('Confirm Hand over Tool');
        assert.match(await o.text(), /Hand over Tool: done/u);
        assert.deepEqual(await byLocation(o), { NORTH: '4', OUT: '1' });
        clock.mark('hand over');

        // It breaks down. The third one is taken later: said before any yes.
        await open('First visit');
        await o.press('Exchange Tool');
        await o.fill('Which other Tool', THREE);
        await o.press('Review Exchange Tool');
        assert.match(
          await o.text(),
          new RegExp(
            `${THREE} is not free for the rest of this booking, until [0-9: -]+: it is taken from [0-9: -]+ by another booking\\. Choose another one\\.`,
            'u',
          ),
        );
        await o.press('Edit inputs');
        await o.fill('Which other Tool', TWO);
        await o.fill('Note', 'It leaks');
        await o.press('Review Exchange Tool');
        const review = await o.text();
        for (const said of [
          `${ONE} comes back and ${TWO} goes out. The booking goes on until`,
          'The hours, the price and this record do not change. Time is billed as one stretch.',
          `Comes back to stock: 1 EA of Seal kit moves from ${OUT} to ${HOME}.`,
          `Leaves stock: 1 EA of Seal kit moves from ${HOME} to ${OUT}.`,
        ])
          assert.ok(review.includes(said), said + ' is not in: ' + review);
        assert.equal((await stockMovements(f)).length, 3, 'the review moved');
        await o.press('Confirm Exchange Tool');
        assert.match(await o.text(), /Exchange Tool: done/u);
        clock.mark('exchange');

        // One is out as before, but another one; nothing in the books moved.
        assert.deepEqual(await byLocation(o), { NORTH: '4', OUT: '1' });
        assert.deepEqual((await o.table('Held by bookings')).rows, [
          ['Seal kit', HOME, '4', '1', '0', '3', THREE],
          ['Seal kit', OUT, '1', '1', '0', '0', TWO + ' (out)'],
        ]);
        assert.deepEqual(await booksOnScreen(o, 'Seal kit'), books);
        assert.deepEqual(await netByRole(f), ledger);
        clock.mark('out, on screen');

        // Both pages say which units the visit had, and when.
        await open('First visit');
        assert.match(
          await o.text(),
          new RegExp(
            `Tool was exchanged: ${ONE} from [0-9: -]+ to [0-9: -]+, then ${TWO} since [0-9: -]+\\.`,
            'u',
          ),
        );
        for (const [unit, when] of [
          [ONE, 'from [0-9: -]+ to [0-9: -]+'],
          [TWO, 'since [0-9: -]+'],
        ] as const) {
          await o.sidebar('Tool');
          await o.open(unit);
          assert.match(
            await o.text(),
            new RegExp(
              `Out on bookings that were exchanged: First visit ${when}\\.`,
              'u',
            ),
          );
        }
        clock.mark('both pages');

        await open('First visit');
        await o.press('Return Tool');
        await o.press('Review Return Tool');
        assert.ok((await o.text()).includes(TWO), 'the return names the other');
        await o.press('Confirm Return Tool');
        assert.match(await o.text(), /Return Tool: done/u);
        const back = await byLocation(o);
        assert.equal(back.NORTH, '5');
        assert.ok(['0', undefined].includes(back.OUT), JSON.stringify(back));
        assert.deepEqual(await booksOnScreen(o, 'Seal kit'), books);
        assert.deepEqual(await netByRole(f), ledger);
        clock.mark('take back');

        // Read only: the receipt, and four moves of one each way.
        assert.deepEqual(
          (await stockMovements(f)).map((m) => Number(m.quantity)).sort(),
          [-1, -1, -1, -1, 1, 1, 1, 1, 5],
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
