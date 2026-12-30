// postgres-suite: postgres-35 (estimate 734 s)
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
  companyToday,
  ISSUE_COLUMNS,
  recordNamed,
  STARTER_CHART,
  stockAccounting,
  stockMovements,
} from '../helpers/owner-clicks-journey.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import {
  approveOnDecisions,
  assertOwnApprovals,
  clickRecordDesign,
  clickRoleDesign,
  openDecisionsFromCustomize,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import { SUPPLY_DESIGNS } from '../helpers/owner-clicks-purchase-designs.js';
import {
  clockedEntries,
  giveRole,
  inviteStaff,
  JOB_DESIGN,
  linkStaffRecord,
  TECHNICIAN,
} from '../helpers/owner-clicks-repair.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  enroll,
  launchStaffBrowser,
  ownerPageFor,
  passkeyDevice,
  secondComputer,
  signIn,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';
import {
  assertColumns,
  assertShownRows,
  TAKE_PREVIEW_COLUMNS,
} from '../helpers/staff-record-pages.js';

// OWNER-REPAIR-1. An owner alone, from a blank company, builds a repair job
// by clicking and runs it with one invited technician. The same three hosting
// steps come first as in owner-clicks-purchase (install, invitation, drafting
// of storage changes switched on), and the staff ERP, identity service and
// worker are the deployed processes. On Customize the owner designs: the job
// with its parts and labour lines, an approval to open it, clocked time, the
// cost of taken stock on the job, its customer invoice and the payment, in
// one design; the supply plan and priced receipt; and the technician's role.
// The owner approves each as the only person who may. Then the books, the
// stock accounts the owner chooses, products and contacts, ten parts
// received; the technician is invited, linked to their contact and given the
// role, and works at a second computer (their own browser and address).
//
// The technician asks to open the job; the owner approves it; the technician
// opens it, clocks in and clocks out with a note of what was done. The owner
// prepares the slip for the three parts, because the technician may not read
// the items on the job's lines and a task on unread lines is refused (review
// N1); the technician confirms the slip. The owner reads the parts' cost on the job, bills both lines
// (labour is a typed line amount: no rate prices the clocked time), and is
// paid. Money and quantities are read on the pages first, then in storage.
//
// SHARED-LISTS-2: the technician opens home, which opens in their company,
// and finds the job on the Jobs list themself. The role is held in one
// company and the customer is a contact every company shares, so the list
// says that name is not shown to them; the job's lines say so of the item.
//
// Not clicked: home, the invitation link, and the Staff and Decisions pages
// the owner opens to manage the technician.
// Both pages' request logs together match the ERP listener's one for one.
const STORY = 'Old seal was torn. Fitted three new ones and tested it dry.';

test('an owner alone builds a repair job by clicking and runs it with an invited technician', async (t) => {
  const clock = phaseClock();
  const debts = new DebtLedger();
  const requests: { method: string; path: string }[] = [];
  let recording = true;
  let clicks: OwnerClicks | undefined;
  let theirs: OwnerClicks | undefined;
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

        // Three record designs and the role, each approved alone and live.
        const goLive = async (title: string, entry?: string) => {
          await openDecisionsFromCustomize(o, title);
          await approveOnDecisions(page, title, true);
          await waitUntilLive(o, title, entry);
        };
        // Goods come in at a cost first; only then can a job take them at one.
        for (const design of SUPPLY_DESIGNS) {
          assert.ok(design.kind === 'record');
          await goLive(await clickRecordDesign(o, design), design.entry);
        }
        await goLive(await clickRecordDesign(o, JOB_DESIGN), 'Jobs');
        await goLive(await clickRoleDesign(o, TECHNICIAN));
        await assertOwnApprovals(f.pool, realm, 4);
        clock.mark('designs and role');

        // The company page. A design that goes live later leaves the stock
        // accounts on unless it changes the action (STOCK-BOOKS-CARRY-2).
        await o.sidebar('Locations');
        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const company = o.record();
        const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
        await companyTask(o, 'Set books start', start, start);
        await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
        const [receiving, receivingChosen] = stockAccounting(
          'Receive stock (Arrivals)',
        );
        await companyTask(o, 'Set up stock accounting', receiving, {
          ...receivingChosen,
          'Inventory account code': '1200 · Inventory · Inventory asset',
          'Goods received not billed account code':
            '2400 · Accrued liabilities · Goods received not billed',
        });
        const [taking, takingChosen] = stockAccounting(
          'Take from stock (Jobs work lines slip)',
          '5000',
        );
        await companyTask(o, 'Set up stock accounting', taking, {
          ...takingChosen,
          'Inventory account code':
            '1200 · Inventory · Inventory asset (already set)',
          'Cost of sales account code (only for an action that sells or issues stock)':
            '5000 · Cost of sales · Cost of sales',
        });

        // A part, a service, a supplier, a customer and the worker's contact.
        await clickProductAndParties(o, [
          ['S-01', 'Supplier A'],
          ['C-01', 'Customer A'],
          ['W-01', 'Terry Tech'],
        ]);
        await o.sidebar('Customers and suppliers');
        await o.open('Terry Tech');
        const contact = o.record();
        await o.taskWindow('Add role', { Role: 'Worker' });
        await o.sidebar('Items');
        await o.press('New');
        await o.fill('SKU', 'LABOUR');
        await o.fill('Name', 'Bench work');
        await o.fill('Base unit', 'HR');
        await o.fill('Inventory policy', 'Non-stocked');
        await o.press('Save');
        assert.equal(await o.heading(), 'Edit Bench work');

        // Ten parts received at CAD 2.50.
        const supply = await clickSupply(o, {
          request: 'Purchase 1',
          line: 'Ten pieces',
          quantity: '10',
          rate: '3',
          amount: '30',
          arrival: 'Delivery 1',
          cost: '2.5',
        });
        await o.press('Receive stock');
        await o.press('Confirm Receive stock');
        assert.match(await o.text(), /Receive stock complete\./u);
        clock.mark('company page, products and parts received');

        // The job: three parts and two hours of bench work at typed amounts.
        await o.sidebar('Jobs');
        await o.press('New');
        await o.fill('Name', 'Job 1');
        await o.fill('Currency', 'CAD');
        await o.choose('Location', 'North', 'North depot');
        await o.choose('Customer', 'Customer', 'Customer A');
        await o.fill('Line 1 description', 'Replace the seals');
        await o.fill('Line 1 quantity', '3');
        await o.fill('Line 1 charge', '45');
        await o.choose('Line 1 product', 'Seal', 'Seal kit');
        await o.press('Add line');
        await o.fill('Line 2 description', 'Bench work');
        await o.fill('Line 2 quantity', '2');
        await o.fill('Line 2 charge', '120');
        await o.choose('Line 2 product', 'Bench', 'Bench work');
        await o.press('Save draft');
        assert.equal(await o.heading(), 'Job 1');
        const job = o.record();
        const jobAddress = o.address();

        // The owner invites the technician, who enrols and signs in at their
        // own computer, is linked to their contact and given the role.
        const { token, staffId } = await inviteStaff(page, f, 'Terry Tech');
        o.assertClean('before the invitation was used');
        assertBrowserOnly(requests.splice(0), o.takeRequests(), o.aborted());
        recording = false;
        const context = await (await secondComputer(f)).newContext();
        const second = await context.newPage();
        second.setDefaultTimeout(15000);
        await passkeyDevice(context, second);
        await enroll(second, f, token);
        await signIn(second, f);
        await linkStaffRecord(page, staffId, contact);
        await giveRole(page, f, {
          staffId,
          person: 'Terry Tech',
          company,
          role: TECHNICIAN.name,
        });
        const w = (theirs = ownerClicks(
          second,
          realm.erpOrigin,
          realm.identityOrigin,
        ));
        requests.splice(0);
        recording = true;
        await w.watch();
        clock.mark('job, invitation and role');

        // Home opens in the technician's own company; Jobs is in the menu and
        // the job is on its list, its customer marked as not shown.
        await w.home();
        // No queue on home is theirs to open, and home says so.
        assert.match(await w.text(), /Nothing here for your role yet\./u);
        assert.ok(
          w.address().includes(company),
          'home did not open in the company of the role: ' + w.address(),
        );
        await w.sidebar('Jobs');
        const theirJobs = await w.text();
        t.diagnostic('technician jobs: ' + theirJobs);
        assert.match(theirJobs, /Location and Customer are not shown to you/u);
        assert.doesNotMatch(theirJobs, /Customer A/u);
        await w.open('Job 1');
        assert.equal(w.record(), job, 'the list opened another job');
        const jobPage = await w.text();
        t.diagnostic('technician job page: ' + jobPage);
        assert.match(jobPage, /Replace the seals/u);
        assert.match(jobPage, /not shown to you/u);
        assert.doesNotMatch(jobPage, /Customer A|Seal kit/u);

        // The technician asks to open the job. Asking opens nothing, and
        // their own request is not theirs to decide.
        await w.visit(jobAddress);
        assert.equal(await w.heading(), 'Job 1');
        await w.press('Open');
        assert.equal(await w.heading(), 'Open needs an approval');
        await w.press('Ask for approval');
        assert.equal(await w.heading(), 'Approval asked for');
        await w.press('Back to record');
        // OWNER-APPROVER-1 (batch 251): the page names the move and who asked.
        assert.match(
          await w.text(),
          /Approval requests Open Pending Requested by Terry Tech/u,
        );
        await w.press('Open');
        assert.equal(await w.heading(), 'Open is waiting for approval');
        await w.press('Back to record');
        await w.account('Record approvals');
        assert.match(
          await w.text(),
          /No requests are waiting for your decision\./u,
          'the technician was offered their own request to decide',
        );

        // Nothing leaves stock before the approval: the draft job offers no
        // Take, and no slip is on it (TAKE-OFFER-1; a direct request is
        // refused, see line-stock-offer and approval-composes).
        await o.home();
        await o.sidebar('Jobs');
        await o.open('Job 1');
        assert.ok(
          !(await o.offers('Take work lines from stock')),
          'the draft job offers to take parts',
        );
        assert.ok(
          !(await o.offers('Open work lines slip')),
          'a slip was prepared for a job nobody had approved',
        );

        // The owner decides it.
        await o.openWaiting();
        assert.match(
          await o.text(),
          /Open Pending Requested by Terry Tech .*Reason/u,
        );
        await o.approveWaiting('Customer agreed to the price');
        assert.match(await o.text(), /Decision recorded\./u);

        // Opened by the technician, on that approval.
        await w.visit(jobAddress);
        await w.press('Open');
        assert.equal((await w.preview()).title, 'Confirm Open');
        await w.press('Confirm Open');
        assert.match(await w.text(), /Job 1 Open Open complete\./u);
        for (const absent of ['Bill lines', 'Close', 'Cancel'])
          assert.ok(
            !(await w.offers(absent)),
            'the technician was offered ' + absent,
          );
        assert.doesNotMatch(
          await w.text(),
          /Profit and loss|Invoiced from this record|invoiced from/u,
          'the technician was shown the job’s profit',
        );

        // The technician holds the permission to take the parts, but may not
        // read the job's lines, so the task is refused before it starts.
        // Unwatched, because a refusal page answers.
        await w.visit(jobAddress);
        w.stop();
        recording = false;
        // Relative to the page, so it is also found inside a menu below.
        const blindTake = second
          .locator('button, a')
          .filter({ hasText: /^\s*Take work lines from stock\s*$/u });
        assert.ok(
          (await blindTake.count()) > 0,
          'the technician is not offered Take: ' + (await w.text()),
        );
        const menus = second.locator('main details').filter({ has: blindTake });
        for (let i = 0; i < (await menus.count()); i++)
          await menus.nth(i).locator('summary').first().click();
        await blindTake.filter({ visible: true }).first().click();
        await second.getByText('Task unavailable').waitFor();
        assert.equal(
          await second
            .getByRole('button', { name: /^(?:Review|Confirm)/u })
            .count(),
          0,
          'the technician could take lines they may not read',
        );
        await second.goto(jobAddress);
        await second.waitForLoadState('networkidle');
        recording = true;
        await w.watch();
        clock.mark('approval');

        // Clock in, and out with the short story of what was done.
        const doTask = async (
          who: OwnerClicks,
          label: string,
          note?: string,
        ) => {
          await who.press(label);
          if (note) await who.fill('Note', note);
          await who.press('Review ' + label);
          await who.press('Confirm ' + label);
          const done = await who.text();
          assert.match(done, new RegExp(label + ': done', 'u'));
          if (note)
            assert.ok(done.includes(note), 'the page lost the note: ' + done);
          await who.press('Back to order');
        };
        await doTask(w, 'Clock in as Terry Tech');
        assert.ok(!(await w.offers('Clock in as Terry Tech')));
        await doTask(w, 'Clock out as Terry Tech', STORY);
        // The job's Time list shows who, when and the note (TIME-NOTES-1).
        const listed = await w.text();
        assert.match(
          listed,
          /Time Who Day From To Hours Status Marks Note Terry Tech .* Closed/u,
          'the job does not show the technician’s time',
        );
        assert.ok(
          listed
            .slice(listed.indexOf('Hours Status Marks Note'))
            .includes(STORY),
          'the job does not show the note beside the time',
        );
        clock.mark('clocked time');

        // Three parts off stock, on a slip the owner prepares and the
        // technician confirms.
        await o.sidebar('Jobs');
        await o.open('Job 1');
        await doTask(o, 'Take work lines from stock');
        assert.deepEqual(
          await stockMovements(f),
          [{ record: supply.arrival, quantity: '10', value: '25' }],
          'the slip moved stock before it was confirmed',
        );
        await w.visit(jobAddress);
        await w.press('Open work lines slip');
        assert.equal(await w.heading(), 'Job 1/1');
        const slip = w.record();
        const slipAddress = new URL(w.address());
        await w.press('Take from stock');
        const take = await w.preview();
        assert.match(
          take.summary,
          /Debit cost of sales on the record these lines are taken for and credit inventory/u,
        );
        assertColumns(take.columns, TAKE_PREVIEW_COLUMNS);
        // Three of the ten received at CAD 2.50. The labour line, not a
        // stocked item, is not on the slip. The technician may not open the
        // item or the location, and the page says so.
        assertShownRows(
          take.rows,
          [
            [
              'a record you cannot open',
              'a record you cannot open',
              '3',
              'EA',
              'Job 1',
              'complete',
              'CAD -7.50',
              '0/1',
            ],
          ],
          'the slip did not show three parts at their received cost',
        );
        await w.press('Confirm Take from stock');
        assert.match(await w.text(), /Take from stock complete\./u);
        clock.mark('parts taken');

        // The owner reads the cost on the job itself.
        await o.sidebar('Jobs');
        await o.open('Job 1');
        const panels = await o.tables();
        t.diagnostic('job on screen: ' + JSON.stringify(panels));
        assert.deepEqual(
          panels.find((table) => table.caption === 'Posted to this record')
            ?.rows,
          [['CAD', '0.00', '7.50', '0.00', '7.50']],
          'the job does not show CAD 7.50 of parts as its cost',
        );
        assert.match(
          await o.text(),
          /Hours Status Marks Note Terry Tech .* Closed/u,
          'the owner does not see the technician’s time',
        );

        // Bill both lines, issue the invoice.
        await o.press('Bill lines');
        await o.press('Review Bill lines');
        await o.press('Confirm Bill lines');
        assert.match(await o.text(), /Bill lines: done/u);
        await o.sidebar('Customer bill');
        await o.openRow('Customer A', 'Draft');
        const invoice = o.record();
        await o.press('Edit');
        const today = companyToday();
        await o.fill('Document date', today);
        await o.press('Save draft');
        await o.press('Issue');
        const issued = await o.preview();
        assertColumns(issued.columns, ISSUE_COLUMNS);
        assert.deepEqual(
          [issued.summary, issued.rows],
          [
            'Total CAD 165.00. Account map 0.',
            [
              ['1100 Accounts receivable', 'receivable', '', '165.00', ''],
              ['4000 Revenue', 'revenue', '', '', '165.00'],
            ],
          ],
          'the invoice is not CAD 45 of parts and CAD 120 of bench work',
        );
        await o.press('Confirm Issue');
        assert.match(await o.text(), /Number CB-000001/u);
        // REPAIR-EDGES-1: the invoice links back to the job, and the job
        // shows what was invoiced beside its cost.
        assert.match(
          await o.text(),
          /Raised from Jobs: Job 1/u,
          'the invoice does not link back to its job',
        );
        await o.sidebar('Jobs');
        await o.open('Job 1');
        assert.deepEqual(
          (await o.tables()).find(
            (table) => table.caption === 'Invoiced from this record',
          )?.rows,
          [['CAD', '165.00', '0.00', '7.50']],
          'the job does not show its invoice beside its cost',
        );

        // The payment, issued and applied.
        await o.sidebar('Customer receipt');
        await o.press('New');
        await o.fill('Customer', 'Customer A');
        await o.fill('Name', 'Transfer');
        await o.fill('Currency', 'CAD');
        await o.fill('Document date', today);
        await o.fill('Amount', '165');
        await o.press('Save');
        await o.open('Transfer');
        const payment = o.record();
        await o.press('Issue');
        assert.deepEqual(
          (await o.preview()).rows,
          [
            ['1100 Accounts receivable', 'receivable', '', '', '165.00'],
            ['1050 Undeposited funds', 'undeposited funds', '', '165.00', ''],
          ],
          'the payment did not move CAD 165 from the receivable',
        );
        await o.press('Confirm Issue');
        assert.match(await o.text(), /Number RC-000001/u);
        await o.press('Show open balances');
        await o.fill(
          'Document',
          `Customer A · CAD 165.00 on ${today} · CB-000001 · CAD 165.00`,
        );
        await o.fill('Amount to apply (CAD)', '165');
        await o.press('Review payment');
        await o.press('Confirm payment application');
        assert.match(await o.text(), /Applied 165\.00 CAD Balance 0\.00 CAD/u);
        clock.mark('invoice and payment');

        // Stock and books on the product's own pages.
        const onScreen = await booksOnScreen(o, 'Seal kit');
        assert.equal(onScreen.stock?.['On hand'], '7', 'Stock by item');
        assert.deepEqual(
          onScreen.trial.map((table) => table.rows),
          [
            [
              ['CAD', '1050', 'Undeposited funds', 'asset', '165.00', '0.00'],
              ['CAD', '1200', 'Inventory', 'asset', '17.50', '0.00'],
              [
                'CAD',
                '2400',
                'Accrued liabilities',
                'liability',
                '0.00',
                '25.00',
              ],
              ['CAD', '4000', 'Revenue', 'income', '0.00', '165.00'],
              ['CAD', '5000', 'Cost of sales', 'expense', '7.50', '0.00'],
            ],
            [['CAD', '190.00', '190.00', '0.00', 'Balanced']],
          ],
          'the trial balance on the company page',
        );
        clock.mark('books and stock on screen');

        // The same in storage.
        assert.deepEqual(await stockMovements(f), [
          { record: supply.arrival, quantity: '10', value: '25' },
          { record: slip, quantity: '-3', value: '-7.5' },
        ]);
        assert.deepEqual(await netByRole(f), {
          accrued_liability: '-2500',
          cost_of_sales: '750',
          inventory_asset: '1750',
          receivable: '0',
          revenue: '-16500',
          undeposited_funds: '16500',
        });
        assert.deepEqual(
          [
            await clickedDocument(f, 'custom_customer_bill', invoice),
            await clickedDocument(f, 'custom_customer_receipt', payment),
          ],
          [
            { state: 'settled', number: 'CB-000001', balance: '0' },
            { state: 'settled', number: 'RC-000001', balance: '0' },
          ],
        );
        assert.deepEqual(
          (await clockedEntries(f)).map(({ person, entry }) => {
            const e = entry as Record<string, unknown>;
            return [
              person,
              e.record_id,
              e.worker_record_id,
              e.state,
              e.note,
              e.actor_principal_id === e.principal_id,
            ];
          }),
          [['Terry Tech', job, contact, 'closed', STORY, true]],
          'expected one closed entry, clocked by the technician themself',
        );
        assert.equal(
          await recordNamed(f, 'custom_jobs', 'custom_jobs_name', 'Job 1'),
          job,
        );
        o.assertClean('for the owner');
        w.assertClean('for the technician');
        assertBrowserOnly(
          requests,
          [...o.takeRequests(), ...w.takeRequests()],
          [...o.aborted(), ...w.aborted()],
        );
        o.stop();
        w.stop();
        recording = false;

        // The slips' own list has no menu entry, so it is opened by address.
        // It names the job: the company's own record, which the technician
        // may open.
        for (const [name, value] of [...slipAddress.searchParams]) {
          slipAddress.searchParams.delete(name);
          if (name === 'surface')
            slipAddress.searchParams.set(
              name,
              value.replace(/_detail$/u, '_list'),
            );
          else if (name !== 'record')
            slipAddress.searchParams.set(
              name.replace('_get_', '_list_'),
              value,
            );
        }
        await w.visit(slipAddress.href);
        const slips = await w.text();
        t.diagnostic('technician slips: ' + slips);
        assert.match(slips, /Job 1\/1/u);
        assert.match(
          slips,
          /Job 1(?!\/)/u,
          'the slip list does not name its job',
        );

        // Unwatched, because refusal pages answer: what the role forbids. The
        // menu leaves it out (CLOSED-WORDS-1), so it is opened by address.
        for (const forbidden of ['Customer bill', 'Customer receipt']) {
          await w.visit(jobAddress);
          assert.equal(
            await w.hasSidebarEntry(forbidden),
            false,
            'the menu names ' + forbidden,
          );
          const list = new URL('/', jobAddress);
          list.searchParams.set(
            'surface',
            `northstar.app:surface.custom_${forbidden.toLowerCase().replace(' ', '_')}_list`,
          );
          await w.visit(list.href);
          const refused = await w.text();
          t.diagnostic(forbidden + ' for the technician: ' + refused);
          assert.match(
            refused,
            /Access denied|You may not open [^.]+\. Ask who gives out roles here/u,
            'the technician was shown ' + forbidden + ': ' + refused,
          );
          assert.doesNotMatch(refused, /CB-0|RC-0|165|Transfer/u);
        }
      },
      {
        drafts: true,
        blank: true,
        deployed: true,
        clientAddresses: true,
        debts,
        onErpRequest: ({ method, path }) => {
          if (recording) requests.push({ method, path });
        },
      },
    );
  } catch (error) {
    t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
    t.diagnostic('staff worker: ' + (worker?.output().slice(-4000) ?? ''));
    if (error instanceof Error)
      error.message +=
        '\nphases so far: ' +
        JSON.stringify(clock.seconds) +
        '\nlast steps, owner:\n' +
        (clicks?.trace() ?? []).slice(-12).join('\n') +
        '\nlast steps, technician:\n' +
        (theirs?.trace() ?? []).slice(-12).join('\n');
    throw error;
  }
  t.diagnostic(JSON.stringify(clock.seconds));
  t.diagnostic('debts: ' + JSON.stringify(debts.counts()));
  t.diagnostic('slowest steps: ' + JSON.stringify(clicks?.slowest()));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});
