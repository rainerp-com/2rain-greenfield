"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-38 (estimate 717 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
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
// BUILDER-EXISTING-1. An owner alone makes a record type without clocked
// time, stock cost or an invoice, and works with it: Job 1 takes two parts,
// Job 2 waits. Then, on Customize, under "Add to Jobs", the owner
// ticks all of it in one design, approves it as the only person who may, and
// it goes live. Nothing stored on the two jobs changed. Then the old Job 2
// and a new Job 3 are both clocked on, take parts whose cost is on the job,
// and are billed; the old one is paid. The hosting steps and the disclosed
// limits are those of owner-clicks-repair; the owner's own Staff ID is copied
// from the Staff page.
/**
 * Every stored value of the jobs and their lines, the stock and the books. A
 * release check leaves its own records behind, archived; a job is never
 * archived here, so one that were would be missing.
 */
async function storedJobs(f) {
    const all = {
        movements: await (0, owner_clicks_journey_js_1.stockMovements)(f),
        ledger: await (0, from_blank_journey_js_1.netByRole)(f),
    };
    for (const type of ['custom_jobs', 'custom_jobs_lines'])
        all[type] = (await f.pool.query(`SELECT to_jsonb(t) AS row
           FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', 'northstar.app:entity.' + type)} t
          WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL
          ORDER BY record_id`, [f.realm.tenantId, f.realm.environmentId])).rows.map(({ row }) => row);
    return all;
}
(0, node_test_1.default)('an owner adds clocked time, stock cost and an invoice to a record type already in use', async (t) => {
    const clock = (0, from_blank_journey_js_1.phaseClock)();
    const debts = new from_blank_debts_js_1.DebtLedger();
    const requests = [];
    let recording = true;
    let clicks;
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
            const goLive = async (title, entry, says) => {
                await (0, owner_clicks_designs_js_1.openDecisionsFromCustomize)(o, title);
                await (0, owner_clicks_designs_js_1.approveOnDecisions)(page, title, true, says);
                await (0, owner_clicks_designs_js_1.waitUntilLive)(o, title, entry);
            };
            // Goods come in at a cost first; only then can a job take them at one.
            for (const design of owner_clicks_purchase_designs_js_1.SUPPLY_DESIGNS) {
                strict_1.default.ok(design.kind === 'record');
                await goLive(await (0, owner_clicks_designs_js_1.clickRecordDesign)(o, design), design.entry);
            }
            await goLive(await (0, owner_clicks_designs_js_1.clickRecordDesign)(o, owner_clicks_repair_js_1.JOB_PLAIN), 'Jobs');
            clock.mark('three designs, no box ticked');
            // Accounts for the receipt and for the take. Later only the take is
            // confirmed again: "Record the cost" changes how it works, and the
            // receipt stays enabled (STOCK-BOOKS-CARRY-2).
            const stockAccounts = async (again) => {
                await o.sidebar('Companies');
                await o.open('DEFAULT');
                if (!again) {
                    const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
                    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set books start', start, start);
                    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up chart', owner_clicks_journey_js_1.STARTER_CHART, owner_clicks_journey_js_1.STARTER_CHART);
                    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up stock accounting', ...(0, owner_clicks_journey_js_1.stockAccounting)('Receive stock (Arrivals)'));
                }
                await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up stock accounting', ...(0, owner_clicks_journey_js_1.stockAccounting)('Take from stock (Jobs work lines slip)', '5000'));
            };
            await stockAccounts(false);
            await (0, owner_clicks_journey_js_1.clickProductAndParties)(o, [
                ['S-01', 'Supplier A'],
                ['C-01', 'Customer A'],
                ['W-01', 'Pilot owner'],
            ]);
            const { arrival } = await (0, owner_clicks_journey_js_1.clickSupply)(o, {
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
            clock.mark('accounts, products and ten parts');
            const job = async (name, quantity, charge) => {
                await o.sidebar('Jobs');
                await o.press('New');
                await o.fill('Name', name);
                await o.fill('Currency', 'CAD');
                await o.choose('Location', 'North', 'North depot');
                await o.choose('Customer', 'Customer', 'Customer A');
                await o.fill('Line 1 description', 'Seals');
                await o.fill('Line 1 quantity', quantity);
                await o.fill('Line 1 charge', charge);
                await o.choose('Line 1 product', 'Seal', 'Seal kit');
                await o.press('Save draft');
                strict_1.default.equal(await o.heading(), name);
                const made = { id: o.record(), address: o.address() };
                await o.press('Open');
                await o.press('Confirm Open');
                strict_1.default.match(await o.text(), / Open Open complete\./u);
                return made;
            };
            const doTask = async (label, note) => {
                await o.press(label);
                if (note)
                    await o.fill('Note', note);
                await o.press('Review ' + label);
                await o.press('Confirm ' + label);
                strict_1.default.match(await o.text(), new RegExp(label + ': done', 'u'));
                await o.press('Back to order');
            };
            /** Every remaining part of the job on one slip, confirmed. */
            const take = async (address) => {
                await o.visit(address);
                await doTask('Take work lines from stock');
                await o.press('Open work lines slip');
                const slip = o.record();
                await o.press('Take from stock');
                const { summary, rows } = await o.preview();
                await o.press('Confirm Take from stock');
                strict_1.default.match(await o.text(), /Take from stock complete\./u);
                return { slip, summary, rows };
            };
            const margin = async (address) => {
                await o.visit(address);
                const panels = await o.tables();
                t.diagnostic('job on screen: ' + JSON.stringify(panels));
                return panels.find((table) => table.caption === 'Posted to this record')?.rows;
            };
            // Before: a job with parts taken, and one still waiting.
            const first = await job('Job 1', '2', '20');
            const early = await take(first.address);
            strict_1.default.doesNotMatch(early.summary, /on the record these lines/u);
            const second = await job('Job 2', '3', '45');
            await o.visit(second.address);
            for (const absent of ['Bill lines', 'Clock in as Pilot owner'])
                strict_1.default.ok(!(await o.offers(absent)), absent + ' was there before');
            strict_1.default.equal(await margin(second.address), undefined);
            clock.mark('two jobs before');
            // Add to Jobs, on the Builder.
            const before = await storedJobs(f);
            // The approver reads what the author was told about older records.
            await goLive(await (0, owner_clicks_designs_js_1.clickAdditions)(o, owner_clicks_repair_js_1.JOB_ADDITIONS), 'Customer bill', [
                /From now on, when stock accounting is on, each confirmed "[^"]+" slip records its cost of sales on its "Jobs"/u,
                /expenses and income to Jobs, selected on each line\./u,
                /Lines on records of “Jobs” that exist already can be billed with this too, at their full amount\. The system does not know what was billed another way before/u,
                /Where a company has stock accounting switched on for “[^”]+” on “[^”]+”, it stops when this goes live, until the accounts are confirmed again\./u,
            ]);
            strict_1.default.deepEqual(await storedJobs(f), before, 'going live changed what an existing record had stored');
            await (0, owner_clicks_designs_js_1.assertOwnApprovals)(f.pool, realm, 4);
            await (0, owner_clicks_designs_js_1.openBuilder)(o);
            await o.reveal('Add to Jobs');
            strict_1.default.match(await o.text(), /Jobs already has clocked time and the cost of taken stock and returns of part of a slip and billing of its lines\./u);
            // What is left to add is what nobody chose: ordering for its lines.
            const left = o
                .form('Preview additions')
                .filter({ has: o.valued('previewLabel', 'Jobs') });
            strict_1.default.equal(await left.count(), 1);
            strict_1.default.match(await left.innerText(), /Order what its lines are short of on/u);
            strict_1.default.equal(await left
                .locator('input:not([type="hidden"]), details, select')
                .count(), 1, 'a box was offered a second time');
            clock.mark('added to Jobs and live');
            // The accounts again, and the owner's sign-in linked to a contact.
            await stockAccounts(true);
            await o.sidebar('Customers and suppliers');
            await o.open('Pilot owner');
            const contact = o.record();
            await o.taskWindow('Add role', { Role: 'Worker' });
            o.assertClean('before the Staff page');
            (0, owner_clicks_journey_js_1.assertBrowserOnly)(requests.splice(0), o.takeRequests(), o.aborted());
            recording = false;
            await page.goto(realm.identityOrigin + '/staff');
            const staffId = /Staff ID ([0-9a-f-]{36})/u.exec(await page.locator('body').innerText())?.[1];
            strict_1.default.ok(staffId, 'the Staff page does not show the owner’s Staff ID');
            await (0, owner_clicks_repair_js_1.linkStaffRecord)(page, staffId, contact);
            await o.home();
            o.takeRequests();
            requests.splice(0);
            recording = true;
            clock.mark('accounts again and contact');
            // The old job and a new one do the same.
            const third = await job('Job 3', '1', '15');
            const slips = [];
            let invoice = '';
            // The old job's invoice, issued and paid.
            const invoiced = async () => {
                await o.sidebar('Customer bill');
                await o.openRow('Customer A', 'Draft');
                invoice = o.record();
                const today = (0, owner_clicks_journey_js_1.companyToday)();
                await o.press('Edit');
                await o.fill('Document date', today);
                await o.press('Save draft');
                await o.press('Issue');
                strict_1.default.match((await o.preview()).summary, /Total CAD 45\.00\./u);
                await o.press('Confirm Issue');
                strict_1.default.match(await o.text(), /Number CB-000001/u);
                await o.sidebar('Customer receipt');
                await o.press('New');
                await o.fill('Customer', 'Customer A');
                await o.fill('Name', 'Transfer');
                await o.fill('Currency', 'CAD');
                await o.fill('Document date', today);
                await o.fill('Amount', '45');
                await o.press('Save');
                await o.open('Transfer');
                await o.press('Issue');
                await o.press('Confirm Issue');
                await o.press('Show open balances');
                await o.fill('Document', `Customer A · CAD 45.00 on ${today} · CB-000001 · CAD 45.00`);
                await o.fill('Amount to apply (CAD)', '45');
                await o.press('Review payment');
                await o.press('Confirm payment application');
                strict_1.default.match(await o.text(), /Applied 45\.00 CAD Balance 0\.00 CAD/u);
            };
            for (const [made, quantity, cost] of [
                [second, '3', '7.50'],
                [third, '1', '2.50'],
            ]) {
                await o.visit(made.address);
                await doTask('Clock in as Pilot owner');
                await doTask('Clock out as Pilot owner', 'Fitted');
                strict_1.default.match(await o.text(), /Hours Status Marks Note Pilot owner .* Closed/u, 'the job does not show the time');
                const taken = await take(made.address);
                slips.push(taken.slip);
                strict_1.default.match(taken.summary, /Debit cost of sales on the record these lines are taken for and credit inventory/u);
                strict_1.default.equal(taken.rows[0]?.[2], quantity);
                strict_1.default.deepEqual(await margin(made.address), [['CAD', '0.00', cost, '0.00', cost]], 'the job does not show its parts’ cost');
                await o.press('Bill lines');
                await o.press('Review Bill lines');
                await o.press('Confirm Bill lines');
                strict_1.default.match(await o.text(), /Bill lines: done/u);
                if (made === second)
                    await invoiced();
            }
            // Job 1's parts were taken before: its page collects no cost.
            strict_1.default.doesNotMatch(JSON.stringify((await margin(first.address)) ?? []), /5\.00/u, 'a slip confirmed before the change was counted afterwards');
            clock.mark('old and new job: time, parts, billed; one paid');
            // The same in storage.
            strict_1.default.deepEqual(await (0, owner_clicks_journey_js_1.stockMovements)(f), [
                { record: arrival, quantity: '10', value: '25' },
                { record: early.slip, quantity: '-2', value: '-5' },
                { record: slips[0], quantity: '-3', value: '-7.5' },
                { record: slips[1], quantity: '-1', value: '-2.5' },
            ]);
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
                accrued_liability: '-2500',
                cost_of_sales: '1500',
                inventory_asset: '1000',
                receivable: '0',
                revenue: '-4500',
                undeposited_funds: '4500',
            });
            strict_1.default.deepEqual(await (0, owner_clicks_journey_js_1.clickedDocument)(f, 'custom_customer_bill', invoice), { state: 'settled', number: 'CB-000001', balance: '0' });
            strict_1.default.deepEqual((await (0, owner_clicks_repair_js_1.clockedEntries)(f))
                .map(({ entry }) => entry)
                .map((e) => [e.record_id, e.worker_record_id, e.state])
                .sort(), [
                [second.id, contact, 'closed'],
                [third.id, contact, 'closed'],
            ].sort());
            o.assertClean('at the end');
            (0, owner_clicks_journey_js_1.assertBrowserOnly)(requests, o.takeRequests(), o.aborted());
            o.stop();
        }, {
            drafts: true,
            blank: true,
            deployed: true,
            debts,
            onErpRequest: ({ method, path }) => {
                if (recording)
                    requests.push({ method, path });
            },
        });
    }
    catch (error) {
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
    (0, from_blank_debts_js_1.assertDebts)(debts, {
        operatorInstallsTenantWithCompany: 1,
        operatorInvitesFirstOwner: 1,
    });
});
