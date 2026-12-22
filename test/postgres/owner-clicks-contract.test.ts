// postgres-suite: postgres-254 (estimate 690 s)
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
  AGREEMENT,
  assertRefusals,
  BOOKING,
  CUSTOMER,
  VISIT,
  VISIT_DESIGN,
  visitClicks,
  wall,
} from '../helpers/owner-clicks-contract.js';
import { trialBalance } from '../helpers/owner-clicks-deposit.js';
import {
  approveOnDecisions,
  assertOwnApprovals,
  clickFormDesign,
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

// BOOKED-STAGES-1, the first of two journeys: from a blank company to a
// signed contract, the tool out and back, by the owner alone and one customer.
// Through the deployed staff ERP, identity, worker, customer, scanner and
// sealer processes the owner clicks three designs, each sent, approved and
// live on the pages: the one form (stages with a named approver, amounts,
// stock, a document to sign) and the two that put a unit in stock. The
// customer reads and signs in a second browser that reaches no staff page.
// The money of the same record is owner-clicks-contract-money.test.ts.
//
// Every refusal is read on a page: nothing can be booked or contracted on a
// quote; what was approved is changed only by going back to Quote, and an
// edit begun before the approval is refused; Contract is refused before the
// signature; and Close is refused while the tool is booked.
//
// By a fixture and not by a person: the hosting company's two steps; the
// passkeys (a virtual device in each browser); a stand-in behind the virus
// scanner's socket. No clock is moved: the booking starts two minutes ahead
// and the test waits. Tools and visits are a test case only (rule 17).
const [UNIT, HOME, OUT] = [
  'Pressure tester 1',
  'North depot',
  'Out with customers',
];

const STOCK_ACCOUNTS = [
  ['1200', 'Inventory', '4.00', '0.00'],
  ['2400', 'Accrued liabilities', '0.00', '4.00'],
];

test('an owner alone takes one booked record from quote to signed contract, hand-over and return', async (t) => {
  const clock = phaseClock();
  const debts = new DebtLedger();
  const requests: { method: string; path: string }[] = [];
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
        const { page } = await ownerPageFor(browser, f);
        const o = (pages.owner = ownerClicks(
          page,
          realm.erpOrigin,
          realm.identityOrigin,
        ));
        requests.splice(0);
        await o.watch();
        await clickFirstLocation(o);
        clock.mark('sign-in and warehouse');

        // ---- Three designs, all live before anything is signed.
        const goLive = async (title: string, entry: string) => {
          await openDecisionsFromCustomize(o, title);
          await approveOnDecisions(page, title, true);
          await waitUntilLive(o, title, entry);
          clock.mark(title);
        };
        await goLive(
          await clickFormDesign(o, VISIT_DESIGN),
          VISIT_DESIGN.entry,
        );
        for (const design of SUPPLY_DESIGNS) {
          assert.ok(design.kind === 'record');
          await goLive(await clickRecordDesign(o, design), design.entry);
        }
        await assertOwnApprovals(pool, realm, 3);

        // ---- The books, stock accounts last; one unit bought into stock.
        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const start = { 'Books start (YYYY-MM-DD)': '2020-01-01' };
        await companyTask(o, 'Set books start', start, start);
        await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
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

        const { approve, open, stands, task, visitOn, withheld } =
          visitClicks(o);
        // ---- The quote, with its amounts.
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
        await withheld('Quote', [...BOOKING, 'Contract', 'Close']);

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

        // ---- Booked, out and back; stock follows, its value does not move.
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

        await withheld('Contracted', ['Edit', 'Revise']);
        await o.press('Close');
        await o.press('Confirm Close');
        assert.match(await o.text(), /Close complete\./u);

        // ---- The books on the page (it says "Balanced"), then storage: the
        // tool went out and came back, and its value did not move.
        assert.deepEqual(await trialBalance(o), STOCK_ACCOUNTS);
        assert.deepEqual(await netByRole(f), {
          accrued_liability: '-400',
          inventory_asset: '400',
        });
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
        debts,
        // The owner's own rights send the document (DOC-GRANTS-1).
        signing: [],
        onErpRequest: ({ method, path }) => {
          requests.push({ method, path });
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
