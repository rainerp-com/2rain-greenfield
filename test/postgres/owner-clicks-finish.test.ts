// postgres-suite: postgres-322 (estimate 620 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { runStaffKindsCommand } from '../../apps/api/src/staff-open-kinds.js';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { netByRole, phaseClock } from '../helpers/from-blank-journey.js';
import {
  assertBrowserOnly,
  clickFirstLocation,
  clickProductAndParties,
  clickSupply,
  companyTask,
  STARTER_CHART,
  stockAccounting,
} from '../helpers/owner-clicks-journey.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import {
  approveOnDecisions,
  assertOwnApprovals,
  clickRecordDesign,
  openBuilder,
  openDecisionsFromCustomize,
  saveAndSend,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import {
  clickCostBillDesign,
  COST_BILL_DESIGN,
} from '../helpers/owner-clicks-carriage.js';
import { SUPPLY_DESIGNS } from '../helpers/owner-clicks-purchase-designs.js';
import { JOB_PLAIN } from '../helpers/owner-clicks-repair.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';

// MAKE-STOCK-1. An owner alone, by clicking, from a blank company: a job type
// whose lines take stock, a supply order and its arrivals, a carrier's bill
// whose costs can be added to stock; then "Add to Jobs", what it makes goes
// into stock. A job makes one frame out of 4 seal kits at CAD 2.50. The owner
// takes the kits, presses Finish, reads "1 Frame into North depot at CAD
// 10.00", confirms, and takes it out of stock again. The names are examples.
test('an owner finishes a frame into stock at what its job cost, by clicking', async (t) => {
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

        const goLive = async (
          title: string,
          entry?: string,
          says?: readonly RegExp[],
        ) => {
          await openDecisionsFromCustomize(o, title);
          await approveOnDecisions(page, title, true, says);
          await waitUntilLive(o, title, entry);
        };
        await goLive(await clickRecordDesign(o, JOB_PLAIN), 'Jobs');
        for (const design of SUPPLY_DESIGNS) {
          assert.ok(design.kind === 'record');
          await goLive(await clickRecordDesign(o, design), design.entry);
        }
        // Before a cost can be added to stock, the page says what is missing.
        await openBuilder(o);
        await o.reveal('Add to Jobs');
        assert.match(
          await o.text(),
          /What it makes goes into stock: not possible yet\. Let the costs of a supplier bill be added to stock first/u,
        );
        await goLive(await clickCostBillDesign(o), COST_BILL_DESIGN.entry);

        // BATCH-267: money and stock are opened one by one where people sign
        // in. Until then the form says so and offers nothing.
        await openBuilder(o);
        await o.reveal('Add to Jobs');
        assert.match(
          await o.text(),
          /What it makes goes into stock: not possible yet\. It posts to stock and to the books, so it is not open here yet\. The owner can ask whoever set this system up to open it\./u,
        );
        assert.equal(await o.form('Preview finished goods').count(), 0);
        const installer = (mode: 'open-kinds' | 'close-kinds') =>
          runStaffKindsCommand(
            mode,
            realm,
            [
              '--ruling',
              'test ruling: the owner opens finished goods',
              'finishedGoods',
            ],
            () => Promise.resolve(f.review!.databaseUrl('postgres')),
            () => undefined,
          );
        await installer('open-kinds');

        await openBuilder(o);
        await o.reveal('Add to Jobs');
        const form = () =>
          o
            .form('Preview finished goods')
            .filter({ has: o.valued('previewLabel', 'Jobs') });
        await o.fill('Record of finished goods', 'Finished goods', form());
        await o.fill(
          'Record of goods taken out again',
          'Finish undone',
          form(),
        );
        await o.press('Preview finished goods');
        assert.match(
          await o.text(),
          /Jobs gets the button Finish\..*They cost what the record cost: the parts taken from stock for it, less what was put back, and the supplier bills whose lines name it\. Nothing else counts\..*Jobs gains an optional link, Makes, and an optional number, How many\./u,
        );
        const added = await saveAndSend(
          o,
          'Finished goods',
          'Finished goods and Finish undone: new record types and 17 more changes',
        );
        // Closed while it waits: nobody is shown it to approve.
        const shown = async () =>
          (
            await f.pool.query<{ shown: boolean }>(
              `SELECT north_star_internal.staff_release_terms($1,$2,p.preparation_id,'customize') IS NOT NULL AS shown
                 FROM platform.release_activation_preparations p
                WHERE p.staff_review_patch_id IS NOT NULL ORDER BY p.created_at DESC LIMIT 1`,
              [realm.tenantId, realm.environmentId],
            )
          ).rows[0]!.shown;
        assert.equal(await shown(), true);
        await installer('close-kinds');
        assert.equal(
          await shown(),
          false,
          'a prepared change is shown after the part was closed',
        );
        await installer('open-kinds');
        await goLive(added, 'Finished goods', [
          /to put what one "Jobs" made into stock at what it cost/u,
          /It asks for two rights: this one, and "Add Carrier bill costs to stock"/u,
          /to take all goods of one "Finished goods" out of stock again: the exact mirror of its entry/u,
        ]);
        await assertOwnApprovals(f.pool, realm, 5);
        clock.mark('designs and the addition');

        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
        await companyTask(o, 'Set books start', start, start);
        await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
        for (const [action, cost] of [
          ['Receive stock (Arrivals)', undefined],
          ['Take from stock (Jobs work lines slip)', '5000'],
          ['Put into stock (Finished goods)', undefined],
          ['Take out of stock again (Finish undone)', undefined],
        ] as const)
          await companyTask(
            o,
            'Set up stock accounting',
            ...stockAccounting(action, cost),
          );
        await clickProductAndParties(o, [
          ['S-01', 'Supplier A'],
          ['C-01', 'Customer A'],
        ]);
        await o.sidebar('Items');
        await o.press('New');
        await o.fill('SKU', 'FRAME');
        await o.fill('Name', 'Frame');
        await o.fill('Base unit', 'EA');
        await o.fill('Inventory policy', 'Stocked');
        await o.press('Save');
        await clickSupply(o, {
          request: 'Purchase 1',
          line: 'Lot 1',
          quantity: '4',
          rate: '2.5',
          amount: '10',
          arrival: 'Delivery 1',
          cost: '2.5',
        });
        await o.press('Receive stock');
        await o.press('Confirm Receive stock');
        assert.match(await o.text(), /Receive stock complete\./u);
        clock.mark('company page, contacts and parts');

        await o.sidebar('Jobs');
        await o.press('New');
        await o.fill('Name', 'Job 1');
        await o.fill('Currency', 'CAD');
        await o.choose('Location', 'North', 'North depot');
        await o.choose('Customer', 'Customer', 'Customer A');
        await o.choose('Makes', 'Fra', 'Frame');
        await o.fill('How many', '1');
        await o.fill('Line 1 description', 'Seals');
        await o.fill('Line 1 quantity', '4');
        await o.fill('Line 1 charge', '45');
        await o.choose('Line 1 product', 'Seal', 'Seal kit');
        await o.press('Save draft');
        const job = o.address();
        await o.press('Open');
        await o.press('Confirm Open');
        await o.visit(job);
        await o.press('Take work lines from stock');
        await o.press('Review Take work lines from stock');
        await o.press('Confirm Take work lines from stock');
        await o.press('Back to order');
        await o.press('Open work lines slip');
        await o.press('Take from stock');
        await o.press('Confirm Take from stock');
        assert.match(await o.text(), /Take from stock complete\./u);
        assert.deepEqual(await netByRole(f), {
          accrued_liability: '-1000',
          cost_of_sales: '1000',
          inventory_asset: '0',
        });
        await o.visit(job);
        assert.match(
          await o.text(),
          /0 of 1 finished and in stock\. CAD 10\.00 of cost stands on this record and is in no finished goods yet\./u,
        );
        clock.mark('the job took its parts');

        await o.press('Finish');
        await o.press('Review Finish');
        await o.press('Confirm Finish');
        await o.sidebar('Finished goods');
        await o.openRow('Job 1');
        const finish = o.address();
        await o.press('Mark ready');
        await o.press('Confirm Mark ready');
        await o.press('Put into stock');
        assert.match(
          await o.text(),
          /1 Frame \(FRAME\) into North depot \(NORTH\) at CAD 10\.00\. Job 1 holds CAD 10\.00 of cost\./u,
        );
        await o.press('Confirm Put into stock');
        assert.match(await o.text(), /Put into stock complete\./u);
        assert.deepEqual(await netByRole(f), {
          accrued_liability: '-1000',
          cost_of_sales: '0',
          inventory_asset: '1000',
        });
        await o.visit(job);
        assert.match(await o.text(), /1 of 1 finished and in stock\./u);
        clock.mark('finished');

        await o.visit(finish);
        await o.press('Take out of stock again');
        await o.press('Review Take out of stock again');
        await o.press('Confirm Take out of stock again');
        await o.sidebar('Finish undone');
        await o.openRow('Job 1');
        await o.press('Mark ready');
        await o.press('Confirm Mark ready');
        await o.press('Take out of stock again');
        assert.match(
          await o.text(),
          /1 taken out of stock again, with the CAD 10\.00 they went in at\./u,
        );
        await o.press('Confirm Take out of stock again');
        assert.match(await o.text(), /Take out of stock again complete\./u);
        assert.deepEqual(await netByRole(f), {
          accrued_liability: '-1000',
          cost_of_sales: '1000',
          inventory_asset: '0',
        });
        clock.mark('undone');
        o.assertClean('at the end');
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
    t.diagnostic('staff worker: ' + (worker?.output().slice(-4000) ?? ''));
    if (error instanceof Error)
      error.message +=
        '\nphases so far: ' +
        JSON.stringify(clock.seconds) +
        '\nlast steps:\n' +
        (clicks?.trace() ?? []).slice(-14).join('\n');
    throw error;
  }
  t.diagnostic(JSON.stringify(clock.seconds));
  t.diagnostic('slowest steps: ' + JSON.stringify(clicks?.slowest()));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});
