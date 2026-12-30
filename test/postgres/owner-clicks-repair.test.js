"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-35 (estimate 734 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const owner_clicks_purchase_designs_js_1 = require("../helpers/owner-clicks-purchase-designs.js");
const owner_clicks_repair_js_1 = require("../helpers/owner-clicks-repair.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
const staff_record_pages_js_1 = require("../helpers/staff-record-pages.js");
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
(0, node_test_1.default)('an owner alone builds a repair job by clicking and runs it with an invited technician', async (t) => {
    const clock = (0, from_blank_journey_js_1.phaseClock)();
    const debts = new from_blank_debts_js_1.DebtLedger();
    const requests = [];
    let recording = true;
    let clicks;
    let theirs;
    let worker;
    try {
        await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
            const { realm } = f;
            worker = (0, staff_worker_process_js_1.startStaffWorkerProcess)(f);
            const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
            f.review.onClose(() => browser.close());
            const { page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const o = (clicks = (0, owner_clicks_js_1.ownerClicks)(page, realm.erpOrigin, realm.identityOrigin));
            requests.splice(0);
            await o.watch();
            await (0, owner_clicks_journey_js_1.clickFirstLocation)(o);
            clock.mark('sign-in and warehouse');
            // Three record designs and the role, each approved alone and live.
            const goLive = async (title, entry) => {
                await (0, owner_clicks_designs_js_1.openDecisionsFromCustomize)(o, title);
                await (0, owner_clicks_designs_js_1.approveOnDecisions)(page, title, true);
                await (0, owner_clicks_designs_js_1.waitUntilLive)(o, title, entry);
            };
            // Goods come in at a cost first; only then can a job take them at one.
            for (const design of owner_clicks_purchase_designs_js_1.SUPPLY_DESIGNS) {
                strict_1.default.ok(design.kind === 'record');
                await goLive(await (0, owner_clicks_designs_js_1.clickRecordDesign)(o, design), design.entry);
            }
            await goLive(await (0, owner_clicks_designs_js_1.clickRecordDesign)(o, owner_clicks_repair_js_1.JOB_DESIGN), 'Jobs');
            await goLive(await (0, owner_clicks_designs_js_1.clickRoleDesign)(o, owner_clicks_repair_js_1.TECHNICIAN));
            await (0, owner_clicks_designs_js_1.assertOwnApprovals)(f.pool, realm, 4);
            clock.mark('designs and role');
            // The company page. A design that goes live later leaves the stock
            // accounts on unless it changes the action (STOCK-BOOKS-CARRY-2).
            await o.sidebar('Locations');
            await o.sidebar('Companies');
            await o.open('DEFAULT');
            const company = o.record();
            const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set books start', start, start);
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up chart', owner_clicks_journey_js_1.STARTER_CHART, owner_clicks_journey_js_1.STARTER_CHART);
            const [receiving, receivingChosen] = (0, owner_clicks_journey_js_1.stockAccounting)('Receive stock (Arrivals)');
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up stock accounting', receiving, {
                ...receivingChosen,
                'Inventory account code': '1200 · Inventory · Inventory asset',
                'Goods received not billed account code': '2400 · Accrued liabilities · Goods received not billed',
            });
            const [taking, takingChosen] = (0, owner_clicks_journey_js_1.stockAccounting)('Take from stock (Jobs work lines slip)', '5000');
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up stock accounting', taking, {
                ...takingChosen,
                'Inventory account code': '1200 · Inventory · Inventory asset (already set)',
                'Cost of sales account code (only for an action that sells or issues stock)': '5000 · Cost of sales · Cost of sales',
            });
            // A part, a service, a supplier, a customer and the worker's contact.
            await (0, owner_clicks_journey_js_1.clickProductAndParties)(o, [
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
            strict_1.default.equal(await o.heading(), 'Edit Bench work');
            // Ten parts received at CAD 2.50.
            const supply = await (0, owner_clicks_journey_js_1.clickSupply)(o, {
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
            strict_1.default.match(await o.text(), /Receive stock complete\./u);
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
            strict_1.default.equal(await o.heading(), 'Job 1');
            const job = o.record();
            const jobAddress = o.address();
            // The owner invites the technician, who enrols and signs in at their
            // own computer, is linked to their contact and given the role.
            const { token, staffId } = await (0, owner_clicks_repair_js_1.inviteStaff)(page, f, 'Terry Tech');
            o.assertClean('before the invitation was used');
            (0, owner_clicks_journey_js_1.assertBrowserOnly)(requests.splice(0), o.takeRequests(), o.aborted());
            recording = false;
            const context = await (await (0, staff_browser_sign_in_js_1.secondComputer)(f)).newContext();
            const second = await context.newPage();
            second.setDefaultTimeout(15000);
            await (0, staff_browser_sign_in_js_1.passkeyDevice)(context, second);
            await (0, staff_browser_sign_in_js_1.enroll)(second, f, token);
            await (0, staff_browser_sign_in_js_1.signIn)(second, f);
            await (0, owner_clicks_repair_js_1.linkStaffRecord)(page, staffId, contact);
            await (0, owner_clicks_repair_js_1.giveRole)(page, f, {
                staffId,
                person: 'Terry Tech',
                company,
                role: owner_clicks_repair_js_1.TECHNICIAN.name,
            });
            const w = (theirs = (0, owner_clicks_js_1.ownerClicks)(second, realm.erpOrigin, realm.identityOrigin));
            requests.splice(0);
            recording = true;
            await w.watch();
            clock.mark('job, invitation and role');
            // Home opens in the technician's own company; Jobs is in the menu and
            // the job is on its list, its customer marked as not shown.
            await w.home();
            // No queue on home is theirs to open, and home says so.
            strict_1.default.match(await w.text(), /Nothing here for your role yet\./u);
            strict_1.default.ok(w.address().includes(company), 'home did not open in the company of the role: ' + w.address());
            await w.sidebar('Jobs');
            const theirJobs = await w.text();
            t.diagnostic('technician jobs: ' + theirJobs);
            strict_1.default.match(theirJobs, /Location and Customer are not shown to you/u);
            strict_1.default.doesNotMatch(theirJobs, /Customer A/u);
            await w.open('Job 1');
            strict_1.default.equal(w.record(), job, 'the list opened another job');
            const jobPage = await w.text();
            t.diagnostic('technician job page: ' + jobPage);
            strict_1.default.match(jobPage, /Replace the seals/u);
            strict_1.default.match(jobPage, /not shown to you/u);
            strict_1.default.doesNotMatch(jobPage, /Customer A|Seal kit/u);
            // The technician asks to open the job. Asking opens nothing, and
            // their own request is not theirs to decide.
            await w.visit(jobAddress);
            strict_1.default.equal(await w.heading(), 'Job 1');
            await w.press('Open');
            strict_1.default.equal(await w.heading(), 'Open needs an approval');
            await w.press('Ask for approval');
            strict_1.default.equal(await w.heading(), 'Approval asked for');
            await w.press('Back to record');
            // OWNER-APPROVER-1 (batch 251): the page names the move and who asked.
            strict_1.default.match(await w.text(), /Approval requests Open Pending Requested by Terry Tech/u);
            await w.press('Open');
            strict_1.default.equal(await w.heading(), 'Open is waiting for approval');
            await w.press('Back to record');
            await w.account('Record approvals');
            strict_1.default.match(await w.text(), /No requests are waiting for your decision\./u, 'the technician was offered their own request to decide');
            // Nothing leaves stock before the approval: the draft job offers no
            // Take, and no slip is on it (TAKE-OFFER-1; a direct request is
            // refused, see line-stock-offer and approval-composes).
            await o.home();
            await o.sidebar('Jobs');
            await o.open('Job 1');
            strict_1.default.ok(!(await o.offers('Take work lines from stock')), 'the draft job offers to take parts');
            strict_1.default.ok(!(await o.offers('Open work lines slip')), 'a slip was prepared for a job nobody had approved');
            // The owner decides it.
            await o.openWaiting();
            strict_1.default.match(await o.text(), /Open Pending Requested by Terry Tech .*Reason/u);
            await o.approveWaiting('Customer agreed to the price');
            strict_1.default.match(await o.text(), /Decision recorded\./u);
            // Opened by the technician, on that approval.
            await w.visit(jobAddress);
            await w.press('Open');
            strict_1.default.equal((await w.preview()).title, 'Confirm Open');
            await w.press('Confirm Open');
            strict_1.default.match(await w.text(), /Job 1 Open Open complete\./u);
            for (const absent of ['Bill lines', 'Close', 'Cancel'])
                strict_1.default.ok(!(await w.offers(absent)), 'the technician was offered ' + absent);
            strict_1.default.doesNotMatch(await w.text(), /Profit and loss|Invoiced from this record|invoiced from/u, 'the technician was shown the job’s profit');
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
            strict_1.default.ok((await blindTake.count()) > 0, 'the technician is not offered Take: ' + (await w.text()));
            const menus = second.locator('main details').filter({ has: blindTake });
            for (let i = 0; i < (await menus.count()); i++)
                await menus.nth(i).locator('summary').first().click();
            await blindTake.filter({ visible: true }).first().click();
            await second.getByText('Task unavailable').waitFor();
            strict_1.default.equal(await second
                .getByRole('button', { name: /^(?:Review|Confirm)/u })
                .count(), 0, 'the technician could take lines they may not read');
            await second.goto(jobAddress);
            await second.waitForLoadState('networkidle');
            recording = true;
            await w.watch();
            clock.mark('approval');
            // Clock in, and out with the short story of what was done.
            const doTask = async (who, label, note) => {
                await who.press(label);
                if (note)
                    await who.fill('Note', note);
                await who.press('Review ' + label);
                await who.press('Confirm ' + label);
                const done = await who.text();
                strict_1.default.match(done, new RegExp(label + ': done', 'u'));
                if (note)
                    strict_1.default.ok(done.includes(note), 'the page lost the note: ' + done);
                await who.press('Back to order');
            };
            await doTask(w, 'Clock in as Terry Tech');
            strict_1.default.ok(!(await w.offers('Clock in as Terry Tech')));
            await doTask(w, 'Clock out as Terry Tech', STORY);
            // The job's Time list shows who, when and the note (TIME-NOTES-1).
            const listed = await w.text();
            strict_1.default.match(listed, /Time Who Day From To Hours Status Marks Note Terry Tech .* Closed/u, 'the job does not show the technician’s time');
            strict_1.default.ok(listed
                .slice(listed.indexOf('Hours Status Marks Note'))
                .includes(STORY), 'the job does not show the note beside the time');
            clock.mark('clocked time');
            // Three parts off stock, on a slip the owner prepares and the
            // technician confirms.
            await o.sidebar('Jobs');
            await o.open('Job 1');
            await doTask(o, 'Take work lines from stock');
            strict_1.default.deepEqual(await (0, owner_clicks_journey_js_1.stockMovements)(f), [{ record: supply.arrival, quantity: '10', value: '25' }], 'the slip moved stock before it was confirmed');
            await w.visit(jobAddress);
            await w.press('Open work lines slip');
            strict_1.default.equal(await w.heading(), 'Job 1/1');
            const slip = w.record();
            const slipAddress = new URL(w.address());
            await w.press('Take from stock');
            const take = await w.preview();
            strict_1.default.match(take.summary, /Debit cost of sales on the record these lines are taken for and credit inventory/u);
            (0, staff_record_pages_js_1.assertColumns)(take.columns, staff_record_pages_js_1.TAKE_PREVIEW_COLUMNS);
            // Three of the ten received at CAD 2.50. The labour line, not a
            // stocked item, is not on the slip. The technician may not open the
            // item or the location, and the page says so.
            (0, staff_record_pages_js_1.assertShownRows)(take.rows, [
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
            ], 'the slip did not show three parts at their received cost');
            await w.press('Confirm Take from stock');
            strict_1.default.match(await w.text(), /Take from stock complete\./u);
            clock.mark('parts taken');
            // The owner reads the cost on the job itself.
            await o.sidebar('Jobs');
            await o.open('Job 1');
            const panels = await o.tables();
            t.diagnostic('job on screen: ' + JSON.stringify(panels));
            strict_1.default.deepEqual(panels.find((table) => table.caption === 'Posted to this record')
                ?.rows, [['CAD', '0.00', '7.50', '0.00', '7.50']], 'the job does not show CAD 7.50 of parts as its cost');
            strict_1.default.match(await o.text(), /Hours Status Marks Note Terry Tech .* Closed/u, 'the owner does not see the technician’s time');
            // Bill both lines, issue the invoice.
            await o.press('Bill lines');
            await o.press('Review Bill lines');
            await o.press('Confirm Bill lines');
            strict_1.default.match(await o.text(), /Bill lines: done/u);
            await o.sidebar('Customer bill');
            await o.openRow('Customer A', 'Draft');
            const invoice = o.record();
            await o.press('Edit');
            const today = (0, owner_clicks_journey_js_1.companyToday)();
            await o.fill('Document date', today);
            await o.press('Save draft');
            await o.press('Issue');
            const issued = await o.preview();
            (0, staff_record_pages_js_1.assertColumns)(issued.columns, owner_clicks_journey_js_1.ISSUE_COLUMNS);
            strict_1.default.deepEqual([issued.summary, issued.rows], [
                'Total CAD 165.00. Account map 0.',
                [
                    ['1100 Accounts receivable', 'receivable', '', '165.00', ''],
                    ['4000 Revenue', 'revenue', '', '', '165.00'],
                ],
            ], 'the invoice is not CAD 45 of parts and CAD 120 of bench work');
            await o.press('Confirm Issue');
            strict_1.default.match(await o.text(), /Number CB-000001/u);
            // REPAIR-EDGES-1: the invoice links back to the job, and the job
            // shows what was invoiced beside its cost.
            strict_1.default.match(await o.text(), /Raised from Jobs: Job 1/u, 'the invoice does not link back to its job');
            await o.sidebar('Jobs');
            await o.open('Job 1');
            strict_1.default.deepEqual((await o.tables()).find((table) => table.caption === 'Invoiced from this record')?.rows, [['CAD', '165.00', '0.00', '7.50']], 'the job does not show its invoice beside its cost');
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
            strict_1.default.deepEqual((await o.preview()).rows, [
                ['1100 Accounts receivable', 'receivable', '', '', '165.00'],
                ['1050 Undeposited funds', 'undeposited funds', '', '165.00', ''],
            ], 'the payment did not move CAD 165 from the receivable');
            await o.press('Confirm Issue');
            strict_1.default.match(await o.text(), /Number RC-000001/u);
            await o.press('Show open balances');
            await o.fill('Document', `Customer A · CAD 165.00 on ${today} · CB-000001 · CAD 165.00`);
            await o.fill('Amount to apply (CAD)', '165');
            await o.press('Review payment');
            await o.press('Confirm payment application');
            strict_1.default.match(await o.text(), /Applied 165\.00 CAD Balance 0\.00 CAD/u);
            clock.mark('invoice and payment');
            // Stock and books on the product's own pages.
            const onScreen = await (0, owner_clicks_journey_js_1.booksOnScreen)(o, 'Seal kit');
            strict_1.default.equal(onScreen.stock?.['On hand'], '7', 'Stock by item');
            strict_1.default.deepEqual(onScreen.trial.map((table) => table.rows), [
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
            ], 'the trial balance on the company page');
            clock.mark('books and stock on screen');
            // The same in storage.
            strict_1.default.deepEqual(await (0, owner_clicks_journey_js_1.stockMovements)(f), [
                { record: supply.arrival, quantity: '10', value: '25' },
                { record: slip, quantity: '-3', value: '-7.5' },
            ]);
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
                accrued_liability: '-2500',
                cost_of_sales: '750',
                inventory_asset: '1750',
                receivable: '0',
                revenue: '-16500',
                undeposited_funds: '16500',
            });
            strict_1.default.deepEqual([
                await (0, owner_clicks_journey_js_1.clickedDocument)(f, 'custom_customer_bill', invoice),
                await (0, owner_clicks_journey_js_1.clickedDocument)(f, 'custom_customer_receipt', payment),
            ], [
                { state: 'settled', number: 'CB-000001', balance: '0' },
                { state: 'settled', number: 'RC-000001', balance: '0' },
            ]);
            strict_1.default.deepEqual((await (0, owner_clicks_repair_js_1.clockedEntries)(f)).map(({ person, entry }) => {
                const e = entry;
                return [
                    person,
                    e.record_id,
                    e.worker_record_id,
                    e.state,
                    e.note,
                    e.actor_principal_id === e.principal_id,
                ];
            }), [['Terry Tech', job, contact, 'closed', STORY, true]], 'expected one closed entry, clocked by the technician themself');
            strict_1.default.equal(await (0, owner_clicks_journey_js_1.recordNamed)(f, 'custom_jobs', 'custom_jobs_name', 'Job 1'), job);
            o.assertClean('for the owner');
            w.assertClean('for the technician');
            (0, owner_clicks_journey_js_1.assertBrowserOnly)(requests, [...o.takeRequests(), ...w.takeRequests()], [...o.aborted(), ...w.aborted()]);
            o.stop();
            w.stop();
            recording = false;
            // The slips' own list has no menu entry, so it is opened by address.
            // It names the job: the company's own record, which the technician
            // may open.
            for (const [name, value] of [...slipAddress.searchParams]) {
                slipAddress.searchParams.delete(name);
                if (name === 'surface')
                    slipAddress.searchParams.set(name, value.replace(/_detail$/u, '_list'));
                else if (name !== 'record')
                    slipAddress.searchParams.set(name.replace('_get_', '_list_'), value);
            }
            await w.visit(slipAddress.href);
            const slips = await w.text();
            t.diagnostic('technician slips: ' + slips);
            strict_1.default.match(slips, /Job 1\/1/u);
            strict_1.default.match(slips, /Job 1(?!\/)/u, 'the slip list does not name its job');
            // Unwatched, because refusal pages answer: what the role forbids. The
            // menu leaves it out (CLOSED-WORDS-1), so it is opened by address.
            for (const forbidden of ['Customer bill', 'Customer receipt']) {
                await w.visit(jobAddress);
                strict_1.default.equal(await w.hasSidebarEntry(forbidden), false, 'the menu names ' + forbidden);
                const list = new URL('/', jobAddress);
                list.searchParams.set('surface', `northstar.app:surface.custom_${forbidden.toLowerCase().replace(' ', '_')}_list`);
                await w.visit(list.href);
                const refused = await w.text();
                t.diagnostic(forbidden + ' for the technician: ' + refused);
                strict_1.default.match(refused, /Access denied|You may not open [^.]+\. Ask who gives out roles here/u, 'the technician was shown ' + forbidden + ': ' + refused);
                strict_1.default.doesNotMatch(refused, /CB-0|RC-0|165|Transfer/u);
            }
        }, {
            drafts: true,
            blank: true,
            deployed: true,
            clientAddresses: true,
            debts,
            onErpRequest: ({ method, path }) => {
                if (recording)
                    requests.push({ method, path });
            },
        });
    }
    catch (error) {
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
    (0, from_blank_debts_js_1.assertDebts)(debts, {
        operatorInstallsTenantWithCompany: 1,
        operatorInvitesFirstOwner: 1,
    });
});
