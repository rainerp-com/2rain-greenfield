// postgres-suite: postgres-206 (estimate 1000 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { netByRole, phaseClock } from '../helpers/from-blank-journey.js';
import {
  confirmCustomerAccess,
  customerSigner,
  launchCustomerBrowser,
  type CustomerSigner,
} from '../helpers/customer-signer.js';
import type { CustomerSigning } from '../helpers/customer-signing-services.js';
import {
  assertBrowserOnly,
  clickedDocument,
  clickFirstLocation,
  clickProductAndParties,
  clickSupply,
  companyTask,
  companyToday,
  STARTER_CHART,
  stockAccounting,
  stockMovements,
} from '../helpers/owner-clicks-journey.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import {
  AGREEMENT,
  VISIT_DESIGNS,
  VISIT_HOLD,
} from '../helpers/owner-clicks-contract.js';
import {
  chooseCredit,
  clickCreditUseDesign,
  clickMoney,
  confirmIssue,
  HOLD_DESIGN,
  legs,
  REFUND_DESIGN,
  trialBalance,
} from '../helpers/owner-clicks-deposit.js';
import {
  approveOnDecisions,
  assertOwnApprovals,
  clickFormDesign,
  clickRecordDesign,
  clickSettlementDesign,
  openDecisionsFromCustomize,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import { SUPPLY_DESIGNS } from '../helpers/owner-clicks-purchase-designs.js';
import { chargesOf } from '../helpers/owner-clicks-rental-reads.js';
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

// BOOKED-STAGES-1, the whole journey, in ONE company, by the owner alone and
// one customer. From a blank company, through the deployed staff ERP,
// identity, worker, customer, scanner and sealer processes, the owner clicks
// eight designs, each sent, approved and live on the pages: the one form
// (stages with a named approver, amounts, stock, a document to sign), its two
// price rules, the customer receipt, the held deposit, the refund and the two
// that put a unit in stock. Then one visit from quote to final bill. The
// customer reads and signs in a second browser that reaches no staff page.
//
// Every refusal is read on a page: nothing can be booked or contracted on a
// quote; what was approved is changed only by going back to Quote, and an
// edit begun before the approval is refused; Contract is refused before the
// signature; and Close is refused while the tool is booked.
//
// By a fixture and not by a person: the hosting company's two steps; the
// passkeys (a virtual device in each browser); a stand-in behind the virus
// scanner's socket. No clock is moved: the booking starts two minutes ahead
// and the test waits. The owner goes on at a second computer with a spare
// passkey, because one address may send 30 sign-in and decision requests in
// 15 minutes. Tools and visits are a test case only (rule 17).
const [UNIT, HOME, OUT] = [
  'Pressure tester 1',
  'North depot',
  'Out with customers',
];
const [VISIT, CUSTOMER] = ['Visit 1', 'Customer A'];
const STOCK_ACCOUNTS = [
  ['1200', 'Inventory', '4.00', '0.00'],
  ['2400', 'Accrued liabilities', '0.00', '4.00'],
] as const;

/** Wall time in the business calendar, `minutes` from now. */
const wall = (minutes: number) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Edmonton',
    dateStyle: 'short',
    timeStyle: 'short',
  })
    .format(new Date(Date.now() + minutes * 60_000))
    .replace(' ', 'T');

/** A refused page is answered 422 and nothing else is wrong in the browser. */
const assertRefusals = (o: OwnerClicks, count: number, who: string) =>
  assert.deepEqual(
    o
      .problems()
      .map((problem) => problem.replace(/: https:.*$/u, ''))
      .sort(),
    Array.from({ length: count }, () => [
      'answered 422 (Document)',
      'answered 422 (document)',
      'console error: Failed to load resource: the server responded with a status of 422 (Unprocessable Entity)',
    ])
      .flat()
      .sort(),
    'the browser reported other problems for ' + who,
  );

test('an owner alone takes one booked record from quote to signed contract, hand-over, return, bill and deposit given back', async (t) => {
  const clock = phaseClock();
  const debts = new DebtLedger();
  const requests: { method: string; path: string }[] = [];
  let recording = true;
  const pages: Record<string, OwnerClicks> = {};
  let worker: StaffWorkerProcess | undefined;
  let customer: CustomerSigner | undefined;
  let signing: CustomerSigning | undefined;
  try {
    await withStaffBrowser(
      async (f) => {
        const { realm, pool } = f;
        assert.ok(f.signing);
        const hosted = (signing = f.signing);
        worker = startStaffWorkerProcess(f);
        const browser = await launchStaffBrowser(f);
        f.review!.onClose(() => browser.close());
        let { page } = await ownerPageFor(browser, f);
        let o = (pages.owner = ownerClicks(
          page,
          realm.erpOrigin,
          realm.identityOrigin,
        ));
        requests.splice(0);
        await o.watch();
        await clickFirstLocation(o);
        clock.mark('sign-in and warehouse');

        // ---- Eight designs, all live before anything is signed.
        const goLive = async (title: string, entry: string) => {
          await openDecisionsFromCustomize(o, title);
          await approveOnDecisions(page, title, true);
          await waitUntilLive(o, title, entry);
          clock.mark(title);
        };
        for (const design of VISIT_DESIGNS)
          await goLive(
            design.kind === 'form'
              ? await clickFormDesign(o, design)
              : await clickSettlementDesign(o, design),
            design.entry,
          );
        await page.goto(realm.identityOrigin + '/account');
        await page
          .getByRole('button', { name: 'Enroll a spare passkey' })
          .click();
        const spare = (
          await page.getByLabel('Enrollment link').inputValue()
        ).split('#invite=')[1];
        assert.ok(spare, 'Manage sign-in handed over no enrolment link');
        recording = false;
        const office = await (
          await secondComputer(f, '127.0.0.5')
        ).newContext();
        page = await office.newPage();
        page.setDefaultTimeout(15000);
        await passkeyDevice(office, page);
        await enroll(page, f, spare);
        await signIn(page, f);
        await page.waitForLoadState('networkidle');
        recording = true;
        o = pages.office = ownerClicks(
          page,
          realm.erpOrigin,
          realm.identityOrigin,
        );
        await o.watch();
        for (const design of [{ ...HOLD_DESIGN, ...VISIT_HOLD }, REFUND_DESIGN])
          await goLive(await clickCreditUseDesign(o, design), design.entry);
        for (const design of SUPPLY_DESIGNS) {
          assert.ok(design.kind === 'record');
          await goLive(await clickRecordDesign(o, design), design.entry);
        }
        await assertOwnApprovals(pool, realm, 8);

        // ---- The books, stock accounts last; one unit bought into stock.
        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const start = { 'Books start (YYYY-MM-DD)': '2020-01-01' };
        await companyTask(o, 'Set books start', start, start);
        await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
        // A refund needs one cash account: the unused one is switched off.
        const unused = {
          'Account code': '1000',
          'Kind (a core role name, such as cash)': 'cash',
          Name: 'Cash on hand',
          'Active (yes or no)': 'no',
          'Current name (empty for a new code)': 'Cash on hand',
          'Currently active (yes or no; empty for a new code)': 'yes',
        };
        await companyTask(o, 'Put account', unused, unused);
        const [receiving, chosen] = stockAccounting('Receive stock (Arrivals)');
        await companyTask(o, 'Set up stock accounting', receiving, chosen);
        await clickProductAndParties(o, [
          ['S-01', 'Supplier A'],
          ['C-01', CUSTOMER],
        ]);
        await clickSupply(o, {
          request: 'Request 1',
          line: 'First request line',
          quantity: '1',
          rate: '4',
          amount: '4',
          arrival: 'First delivery',
          cost: '4',
          receivedDaysAgo: 5,
        });
        await o.press('Receive stock');
        await o.press('Confirm Receive stock');
        assert.match(await o.text(), /Receive stock complete\./u);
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
        clock.mark('books and one unit in stock');

        // ---- The quote, with its amounts and its two prices.
        const visitOn = async (clicks: OwnerClicks) => {
          await clicks.home();
          await clicks.sidebar('Visit');
          await clicks.open(VISIT);
        };
        const open = () => visitOn(o);
        const stands = async (stage: string) =>
          assert.match(
            await o.text(),
            new RegExp(`${VISIT} is ${stage}\\.`, 'u'),
            'the record is not ' + stage,
          );
        /** The page of this stage has none of these buttons. */
        const withheld = async (stage: string, names: readonly string[]) => {
          await open();
          await stands(stage);
          for (const name of names)
            assert.ok(!(await o.offers(name)), `${stage} offers ${name}`);
        };
        await o.sidebar('Visit');
        await o.press('New');
        await o.fill('Name', VISIT);
        await o.fill('Currency', 'CAD');
        await o.fill('Customer', CUSTOMER);
        await o.fill('Starts at', wall(-10));
        await o.fill('Ends at', wall(2 * 24 * 60));
        await o.fill('Agreed price', '40.00');
        await o.fill('Deposit', '300.00');
        await o.press('Save');
        await open();
        const visit = o.record();
        await o.press('Show prices');
        for (const [rule, words, price] of [
          ['Daily rate', 'per day', '45'],
          ['Delivery fee', 'once, at the start', '25.00'],
        ] as const) {
          await o.fill(`${rule} ${words} (CAD)`, price);
          await o.fill(`${rule} applies from`, '2026-01-01');
          await o.press(`Review ${rule} price`);
          await o.press('Confirm price');
        }
        const BOOKING = ['Hold Tool', 'Confirm Tool', 'Hand over Tool'];
        await withheld('Quote', [...BOOKING, 'Contract', 'Close']);

        // ---- Approve: a named role nobody holds, so the sole owner decides,
        // and the page says that nobody else checked it.
        const approve = async (reason: string) => {
          await open();
          await o.press('Approve');
          assert.equal(
            await o.heading(),
            'Approve needs an approval',
            'an approval given before still counts',
          );
          await o.press('Ask for approval');
          assert.equal(await o.heading(), 'Approval asked for');
          await o.press('Back to record');
          await o.account('Record approvals');
          await o.fill('Reason', reason);
          await o.press('Approve');
          assert.match(await o.text(), /Decision recorded\./u);
          await open();
          await o.press('Approve');
          assert.equal((await o.preview()).title, 'Confirm Approve');
          await o.press('Confirm Approve');
          assert.match(
            await o.text(),
            /Approved by the person who asked; nobody else checked it\./u,
          );
        };
        // An edit begun on the quote in another tab, saved once approved.
        const other = await page.context().newPage();
        other.setDefaultTimeout(15000);
        const tab = (pages.tab = ownerClicks(
          other,
          realm.erpOrigin,
          realm.identityOrigin,
        ));
        await tab.watch();
        await visitOn(tab);
        await tab.press('Edit');
        await tab.fill('Agreed price', '10.00');
        await approve('Alone here; price checked');
        await tab.press('Save');
        assert.match(
          await tab.text(),
          /Operation refused/u,
          'the approved amounts were edited',
        );
        await withheld('Approved', [...BOOKING, 'Close', 'Edit']);
        assert.match(await o.text(), /Agreed price 40\.00 CAD/u);

        // ---- The price was wrong: back to Quote, changed, approved again.
        await o.press('Revise');
        await o.press('Confirm Revise');
        await withheld('Quote', ['Contract']);
        await o.press('Edit');
        await o.fill('Agreed price', '45.00');
        await o.press('Save');
        await approve('New price checked');
        await withheld('Approved', ['Edit']);
        assert.match(await o.text(), /Agreed price 45\.00 CAD/u);
        clock.mark('quoted and approved');

        // ---- Contract is refused before the signature, in words.
        const WAITS =
          /Contract waits for the customer's signature on this version\./u;
        await o.press('Contract');
        await o.press('Confirm Contract');
        assert.match(await o.text(), WAITS, 'contracted with no signature');
        await stands('Approved');

        // ---- The document, the customer's passkey and the invitation.
        // Opened afresh: a reload of the refused page would send it again.
        await open();
        await o.reveal('Files');
        await o.generate();
        assert.equal(hosted.inspected.length, 1, 'the PDF was not inspected');
        await o.reload();
        await o.press('Enroll contact');
        const enrollment = await confirmCustomerAccess(
          page,
          'Attended enrollment link',
        );
        const customerBrowser = await launchCustomerBrowser(hosted);
        f.review!.onClose(() => customerBrowser.close());
        customer = await customerSigner(customerBrowser, hosted);
        await customer.enroll(enrollment.link);
        await open();
        await o.press(`Send for signature · ${AGREEMENT.title} ${VISIT}.pdf`);
        const invitation = await confirmCustomerAccess(
          page,
          'Customer invitation',
        );
        assert.ok(
          invitation.terms.some((term) => term.includes(CUSTOMER)),
          'the owner was not shown who is asked',
        );
        await customer.open(invitation.link, 'Send for signature');
        const read = await customer.read();
        assert.equal(read.sha256, hosted.inspected[0]);
        assert.deepEqual(
          { title: read.title, text: read.text },
          AGREEMENT.consent,
        );
        const done = await customer.sign(CUSTOMER);
        assert.match(
          done.signed,
          /^Signed v1 on \S+ · receipt R-[0-9a-f]{8}$/u,
        );
        clock.mark('document sent and signed');

        // ---- Contract works now, and nothing that was signed is edited.
        await open();
        assert.match(await o.text(), /Signed v1 by Customer A, /u);
        await o.press('Contract');
        await o.press('Confirm Contract');
        assert.match(await o.text(), /Contract complete\./u);
        assertRefusals(o, 1, 'the owner, up to Contract');
        await withheld('Contracted', ['Edit', 'Revise', 'Hand over Tool']);
        assert.match(await o.text(), /Agreed price 45\.00 CAD/u);
        clock.mark('contracted');

        // ---- The deposit comes in and is held for the visit.
        const money = await clickMoney(
          o,
          'Customer receipt',
          'Money received',
          '300',
        );
        await o.press('Issue');
        await confirmIssue(o);
        const credit = 'Money received · RC-000001';
        const hold = await clickMoney(
          o,
          'Held money',
          'Held for the visit',
          '300',
          VISIT,
        );
        await chooseCredit(o, page, credit);
        await confirmIssue(o);
        const RECEIVED = ['1050', 'Undeposited funds', '300.00', '0.00'];
        assert.deepEqual(await trialBalance(o), [
          RECEIVED,
          ...STOCK_ACCOUNTS,
          ['2500', 'Other current liabilities', '0.00', '300.00'],
        ]);
        await open();
        assert.match(
          await o.text(),
          /CAD 300\.00 still held for this record and owed back\./u,
        );
        clock.mark('deposit held');

        // ---- Booked, out and back; stock follows, its value does not move.
        const task = async (
          label: string,
          fields: readonly (readonly [string, string])[] = [],
        ) => {
          await open();
          await o.press(label);
          for (const [name, value] of fields) await o.fill(name, value);
          await o.press('Review ' + label);
          const review = await o.text();
          await o.press('Confirm ' + label);
          assert.match(await o.text(), new RegExp(label + ': done', 'u'));
          return review;
        };
        const places = async () => {
          await o.sidebar('Stock by location');
          return Object.fromEntries(
            (await o.table()).rows.map((row) => [row[2]!, row[3]!]),
          );
        };
        const opens = wall(2);
        await task('Hold Tool', [
          ['Start', opens],
          ['End', wall(2 * 24 * 60)],
          ['Which Tool', UNIT],
        ]);
        await task('Confirm Tool');
        await open();
        await o.press('Close');
        await o.press('Confirm Close');
        assert.match(
          await o.text(),
          /Close cannot go ahead while this record has an open booking: Tool \(confirmed\)\./u,
          'closed while the tool was booked',
        );
        while (wall(0) < opens)
          await new Promise((resolve) => setTimeout(resolve, 1000));
        assert.match(
          await task('Hand over Tool'),
          new RegExp(`1 EA of Seal kit moves from ${HOME} to ${OUT}\\.`, 'u'),
        );
        assert.deepEqual(await places(), { NORTH: '0', OUT: '1' });
        assert.match(
          await task('Return Tool'),
          new RegExp(`1 EA of Seal kit moves from ${OUT} to ${HOME}\\.`, 'u'),
        );
        assert.deepEqual(
          await places(),
          { NORTH: '1', OUT: '0' },
          'the unit is not back in stock',
        );
        clock.mark('booked, out and back');

        // ---- The time out and the fee, once.
        await open();
        await o.press('Generate charges');
        await o.press('Review Generate charges');
        assert.deepEqual(
          (await o.table()).rows.map((row) => [row[0], row[3]]),
          [
            ['Daily rate', 'CAD 45.00'],
            ['Delivery fee', 'CAD 25.00'],
          ],
        );
        await o.press('Confirm Generate charges');
        assert.match(await o.text(), /Generate charges: done/u);
        assert.match(
          await task('Generate charges'),
          /Nothing new to charge\./u,
          'the same time was billed twice',
        );
        const billed = await chargesOf(f, visit);
        assert.deepEqual(
          billed.map(({ plan, cents }) => [plan, cents]),
          [
            ['Daily rate', '4500'],
            ['Delivery fee', '2500'],
          ],
          'the same time was billed twice',
        );
        await o.home();
        await o.sidebar('Rental invoice');
        await o.openRow(CUSTOMER, 'Draft');
        const invoice = o.record();
        await o.press('Edit');
        await o.fill('Document date', companyToday());
        await o.press('Save draft');
        await o.press('Issue');
        assert.deepEqual(legs(await confirmIssue(o)), [
          ['1100 Accounts receivable', '70.00', ''],
          ['4000 Revenue', '', '70.00'],
        ]);
        clock.mark('billed');

        // ---- The deposit: released, its hold voided, CAD 70.00 of it pays
        // the invoice, and the rest goes back.
        await o.sidebar('Customer receipt');
        await o.open('Money received');
        await o.press('Show held amounts');
        await o.press('Release');
        await o.press('Confirm release of an applied amount');
        await o.sidebar('Held money');
        await o.open('Held for the visit');
        await o.press('Void');
        await o.press('Confirm Void');
        assert.match(await o.text(), /Void complete\./u);
        await o.sidebar('Customer receipt');
        await o.open('Money received');
        await o.press('Show open balances');
        await o.fill('Document', 'RI-000001 · CAD 70.00');
        await o.fill('Amount to apply (CAD)', '70.00');
        await o.press('Review payment');
        await o.press('Confirm payment application');
        assert.match(await o.text(), /Applied 70\.00 CAD Balance 230\.00 CAD/u);
        const refund = await clickMoney(
          o,
          'Customer refund',
          'Deposit returned',
          '230.00',
        );
        await chooseCredit(o, page, credit);
        assert.deepEqual(legs(await confirmIssue(o)), [
          ['1010 Bank', '', '230.00'],
          ['1100 Accounts receivable', '230.00', ''],
        ]);
        await open();
        assert.match(
          await o.text(),
          /Nothing is held for this record now\./u,
          'the visit still shows a deposit',
        );
        await o.press('Close');
        await o.press('Confirm Close');
        assert.match(await o.text(), /Close complete\./u);
        clock.mark('deposit used and given back, closed');

        // ---- The books on the page (it says "Balanced"), then storage.
        assert.deepEqual(
          await trialBalance(o),
          [
            ['1010', 'Bank', '0.00', '230.00'],
            RECEIVED,
            ...STOCK_ACCOUNTS,
            ['4000', 'Revenue', '0.00', '70.00'],
          ],
          'the deposit is still on the books',
        );
        assert.deepEqual(await netByRole(f), {
          accrued_liability: '-400',
          cash: '-23000',
          inventory_asset: '400',
          other_current_liability: '0',
          receivable: '0',
          revenue: '-7000',
          undeposited_funds: '30000',
        });
        const settled = (number: string) => ({
          state: 'settled',
          number,
          balance: '0',
        });
        assert.deepEqual(
          [
            await clickedDocument(f, 'custom_rental_invoice', invoice),
            await clickedDocument(f, 'custom_customer_receipt', money),
            await clickedDocument(f, 'custom_customer_refund', refund),
            await clickedDocument(f, 'custom_held_money', hold),
          ],
          [
            settled('RI-000001'),
            settled('RC-000001'),
            settled('RF-000001'),
            { state: 'void', number: 'HM-000001', balance: '0' },
          ],
        );
        assert.deepEqual(
          (await stockMovements(f)).map((m) => m.quantity).sort(),
          ['-1', '-1', '1', '1', '1'],
        );
        const { rows: signatures } = await pool.query(
          `SELECT o.kind, s.record_id::text AS record, o.digest
             FROM platform.signature_outcomes o
             JOIN platform.signature_obligations s USING (tenant_id,environment_id,company_id,obligation_id)
            WHERE o.tenant_id=$1 AND o.environment_id=$2`,
          [realm.tenantId, realm.environmentId],
        );
        assert.deepEqual(signatures, [
          { kind: 'signed', record: visit, digest: read.sha256 },
        ]);
        const { rows: size } = await pool.query<{ mb: number }>(
          `SELECT ((SELECT sum(pg_database_size(oid)) FROM pg_database)
             + (SELECT sum(size) FROM pg_ls_waldir()))::bigint / 1048576 AS mb`,
        );
        t.diagnostic('databases and write-ahead log, MB: ' + size[0]!.mb);

        // Two refusals for the owner (Contract unsigned, Close while booked),
        // one in the other tab (the late edit), none anywhere else.
        pages.owner!.assertClean('during the designs');
        assertRefusals(o, 2, 'the owner');
        assertRefusals(tab, 1, 'the other tab');
        assert.deepEqual(customer.problems, []);
        const all = Object.values(pages);
        assertBrowserOnly(
          requests,
          all.flatMap((clicks) => clicks.takeRequests()),
          all.flatMap((clicks) => clicks.aborted()),
        );
        assertBrowserOnly(
          hosted.requests,
          customer.takeRequests(),
          [],
          'customer origin',
        );
        for (const clicks of all) clicks.stop();
      },
      {
        drafts: true,
        blank: true,
        deployed: true,
        clientAddresses: true,
        debts,
        // The owner's own rights send the document (DOC-GRANTS-1).
        signing: [],
        onErpRequest: ({ method, path }) => {
          if (recording) requests.push({ method, path });
        },
      },
    );
  } catch (error) {
    t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
    t.diagnostic('staff worker: ' + (worker?.output().slice(-4000) ?? ''));
    // The kind of page only: an address can carry a one-time link.
    t.diagnostic(
      'customer at /' +
        (customer ? new URL(customer.page.url()).pathname.split('/')[1]! : ''),
    );
    t.diagnostic('services: ' + String(signing?.output()).slice(-4000));
    if (error instanceof Error)
      error.message += Object.entries(pages)
        .map(
          ([who, clicks]) =>
            `\nlast steps, ${who}:\n` + clicks.trace().slice(-12).join('\n'),
        )
        .join('');
    throw error;
  }
  t.diagnostic(JSON.stringify(clock.seconds));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});
