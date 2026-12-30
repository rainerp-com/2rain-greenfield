// postgres-suite: postgres-146 (estimate 480 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { phaseClock } from '../helpers/from-blank-journey.js';
import {
  assertBrowserOnly,
  booksOnScreen,
  clickFirstLocation,
  clickProductAndParties,
  clickSupply,
  companyTask,
  STARTER_CHART,
  stockAccounting,
} from '../helpers/owner-clicks-journey.js';
import {
  countedLines,
  countTask,
  enterCounts,
  openCount,
  startBlindCount,
  stockRows,
} from '../helpers/owner-clicks-count.js';
import {
  approveOnDecisions,
  clickRecordDesign,
  openDecisionsFromCustomize,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import { setStaffPart } from '../helpers/staff-parts.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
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

// COUNT-BOOKS-1: an owner alone, by clicking, from a blank company that keeps
// its stock in the books. Seven at 2.67 arrive, the shelf holds six, and two
// of a product nobody received lie beside them. Without a Stock differences
// account Post says so; the owner adds it, reads the amounts, says what one
// of the found pieces costs, and posts. Then one is scrapped, and the count is
// reversed. After each step the stock page and the ledger say the same.
test('an owner alone counts stock into the books, scraps one and takes the count back, by clicking', async (t) => {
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
        for (const design of SUPPLY_DESIGNS) {
          if (design.kind !== 'record') continue;
          const title = await clickRecordDesign(o, design);
          await openDecisionsFromCustomize(o, title);
          await approveOnDecisions(page, title, true);
          await waitUntilLive(o, title, design.entry);
        }
        clock.mark('designs');

        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
        await companyTask(o, 'Set books start', start, start);
        await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
        const [values, chosen] = stockAccounting('Receive stock (Arrivals)');
        await companyTask(o, 'Set up stock accounting', values, chosen);
        await clickProductAndParties(o, [['S-01', 'Supplier A']]);
        await o.sidebar('Items');
        await o.press('New');
        await o.fill('SKU', 'PART-HS20');
        await o.fill('Name', 'Hose clamp');
        await o.fill('Base unit', 'EA');
        await o.fill('Inventory policy', 'Stocked');
        await o.press('Save');
        await clickSupply(o, {
          request: 'Purchase 1',
          line: 'Lot 1',
          quantity: '7',
          rate: '3',
          amount: '21',
          arrival: 'Delivery 1',
          cost: '2.67',
        });
        await o.press('Receive stock');
        await o.press('Confirm Receive stock');
        assert.match(await o.text(), /Receive stock complete\./u);
        clock.mark('company and stock');

        /** The two stock pages and the ledger's own accounts. */
        const shows = async (
          when: string,
          values: readonly (readonly string[])[],
          inventory: string,
          differences: string,
        ) => {
          assert.deepEqual(await stockRows(o, 'Inventory value'), values, when);
          const { trial } = await booksOnScreen(o, 'Seal kit');
          /** Debit less credit, as the trial balance shows it. */
          const net = (code: string) => {
            const row = trial
              .find((table) => table.caption === 'Account balances')!
              .rows.find((cells) => cells[1] === code);
            return !row || row[5] === '0.00'
              ? (row?.[4] ?? '0.00')
              : '-' + row[5]!;
          };
          assert.equal(net('1200'), inventory, when + ': Inventory');
          assert.equal(net('5200'), differences, when + ': Stock differences');
        };

        await startBlindCount(o);
        const count = 'CNT-000001';
        // Made before the count and never received: on the page with nothing.
        const clamp = ['Hose clamp', '0', '—', '0.00', '0'];
        await openCount(o, count);
        assert.deepEqual(
          await countedLines(o),
          [['Seal kit', '—', '—', '—']],
          'a blind count shows what is expected',
        );
        await enterCounts(o, { 'Seal kit': '6' });
        assert.match(await countTask(o, 'Review'), /Review: done/u);
        await openCount(o, count);
        assert.deepEqual(await countedLines(o), [['Seal kit', '7', '6', '-1']]);
        // Closed until the installer opens it, by name and with a ruling.
        await o.inDialog('Post');
        assert.match(
          await o.inDialog('Review Post'),
          /is not open here yet\. Nothing was changed\. The owner can ask whoever set this system up to open it\./u,
        );
        await o.press('Back to order');
        await setStaffPart(f, 'open-kinds', 'stockDifferences');
        await o.inDialog('Post');
        assert.match(
          await o.inDialog('Review Post'),
          /has no account for stock differences yet, so nothing was posted and stock did not change\. Use “Add or change an account \(put account\)”/u,
        );
        await o.press('Back to order');
        await shows(
          'after the refusal',
          [clamp, ['Seal kit', '7', 'CAD 2.67', 'CAD 18.69', '0']],
          '18.69',
          '0.00',
        );

        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const account = {
          'Account code': '5200',
          'Kind (a core role name, such as cash)': 'stock_differences',
          Name: 'Stock differences',
          'Active (yes or no)': 'yes',
        };
        await companyTask(o, 'Put account', account, account);
        await openCount(o, count);
        const read = await o.inDialog('Post', 'Confirm Post');
        assert.match(
          read,
          /CAD 2\.67 goes from Inventory to 5200 Stock differences\./u,
        );
        assert.match(read, /Seal kit.*-1 EA.*CAD -2\.67/su);
        assert.match(await o.inDialog('Confirm Post'), /Post: done/u);
        await openCount(o, count);
        assert.match(
          await o.text(),
          /Its difference was booked on \d{4}-\d{2}-\d{2} as journal entry \d+; counted on \d{4}-\d{2}-\d{2}\..*Seal kit: -1, CAD -2\.67\./su,
        );
        await shows(
          'after the count',
          [clamp, ['Seal kit', '6', 'CAD 2.67', 'CAD 16.02', '0']],
          '16.02',
          '2.67',
        );
        clock.mark('counted');

        // Damage, on a stock document with a reason.
        await o.sidebar('Inventory transactions');
        await o.press('New');
        await o.fill('Reason', 'Damaged');
        await o.fill('Narrative', 'Fell off the shelf');
        await o.choose(
          'Line 1 product',
          'Seal',
          'Seal kit',
          'Seal kit PART-AX19 · EA',
        );
        await o.choose(
          'Line 1 from location',
          'North',
          'North depot',
          'North depot NORTH',
        );
        await o.fill('Line 1 quantity', '-1');
        await o.press('Save draft');
        const scrap = await o.inDialog('Post', 'Confirm Post');
        assert.match(
          scrap,
          /CAD 2\.67 goes from Inventory to 5200 Stock differences\./u,
        );
        assert.match(await o.inDialog('Confirm Post'), /Post: done/u);
        await shows(
          'after the damage',
          [clamp, ['Seal kit', '5', 'CAD 2.67', 'CAD 13.35', '0']],
          '13.35',
          '5.34',
        );
        clock.mark('damaged');

        // Two of a product nobody received: a cost is asked for, then booked.
        await o.sidebar('Stock counts');
        await o.press('New');
        await o.choose('Location', 'North', 'North depot', 'North depot NORTH');
        await o.fill('Narrative', 'Found behind the rack');
        await o.fill('Count type', 'Opening inventory');
        await o.choose(
          'Line 1 product',
          'Hose',
          'Hose clamp',
          'Hose clamp PART-HS20 · EA',
        );
        await o.fill('Line 1 physical count', '2');
        await o.press('Save draft');
        assert.match(
          await countTask(o, 'Start counting'),
          /Start counting: done/u,
        );
        assert.match(await countTask(o, 'Review'), /Review: done/u);
        const found = 'CNT-000002';
        await openCount(o, found);
        await o.inDialog('Post');
        assert.match(
          await o.inDialog('Review Post'),
          /Hose clamp, was found and has no known cost\. This waits until somebody gives it a cost/u,
        );
        await o.inDialog('Edit inputs');
        await o.fill(
          'Line 1 · Hose clamp · +2 EA found, no known cost · what one costs in CAD',
          '3.25',
        );
        assert.match(
          await o.inDialog('Review Post', 'Confirm Post'),
          /CAD 6\.50 goes from 5200 Stock differences to Inventory\./u,
        );
        assert.match(await o.inDialog('Confirm Post'), /Post: done/u);
        await openCount(o, found);
        assert.match(
          await o.text(),
          /The cost of CAD 3\.25 each was stated by/u,
        );
        await shows(
          'after the find',
          [
            ['Hose clamp', '2', 'CAD 3.25', 'CAD 6.50', '0'],
            ['Seal kit', '5', 'CAD 2.67', 'CAD 13.35', '0'],
          ],
          '19.85',
          '-1.16',
        );
        clock.mark('found');

        await openCount(o, count);
        await o.inDialog('Reverse');
        await o.fill('Reason', 'Counted in the wrong bay');
        await o.inDialog('Review Reverse', 'Confirm Reverse');
        assert.match(await o.inDialog('Confirm Reverse'), /Reverse: done/u);
        await shows(
          'after the reversal',
          [
            ['Hose clamp', '2', 'CAD 3.25', 'CAD 6.50', '0'],
            ['Seal kit', '6', 'CAD 2.67', 'CAD 16.02', '0'],
          ],
          '22.52',
          '-3.83',
        );
        clock.mark('reversed');
        o.assertClean('while stock was counted');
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
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});
