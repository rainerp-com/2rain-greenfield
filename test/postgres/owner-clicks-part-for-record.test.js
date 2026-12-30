"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-19 (estimate 809 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const owner_clicks_distribution_js_1 = require("../helpers/owner-clicks-distribution.js");
const owner_clicks_purchase_designs_js_1 = require("../helpers/owner-clicks-purchase-designs.js");
const owner_clicks_repair_js_1 = require("../helpers/owner-clicks-repair.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
// PART-FOR-JOB-1. An owner alone, by clicking, from a blank company: a job
// type whose lines take stock, an order type and its arrivals; then "Add to
// Jobs", with the box that lets an order be made for a job. Two jobs need the
// same part. From the first job's page "Order for this" opens the order's own
// form filled with what it is short of; the owner chooses the supplier and
// saves. The second job's part is added to that same draft. The parts arrive:
// each job says its part is here, a third job is refused them, the second
// job is cancelled and its part is free. The first job takes its part and
// its page shows the cost once. The names are examples; the hosting steps
// are those of owner-clicks-purchase.
(0, node_test_1.default)('an owner orders a part for a job by clicking and the job gets it', async (t) => {
    const clock = (0, from_blank_journey_js_1.phaseClock)();
    const debts = new from_blank_debts_js_1.DebtLedger();
    const requests = [];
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
            // Add to Jobs: its cost, and ordering what it is short of.
            const meaning = /What a line of Jobs is short of can be ordered for it on Source requests\..*While the Jobs record is Draft or Open, what a confirmed receipt brings in for such a line, at the place the line is taken from, is held for it.*(?:Cancel or Close|Close or Cancel) lets it go.*Nothing is ordered, received or billed by itself, and nobody gets a new right\./u;
            await (0, owner_clicks_designs_js_1.openBuilder)(o);
            await o.reveal('Add to Jobs');
            const form = () => o
                .form('Preview additions')
                .filter({ has: o.valued('previewLabel', 'Jobs') });
            await o.tick('Record the cost of taken stock on each record', form());
            await o.fill('Order what its lines are short of on', 'Source requests', form());
            await o.press('Preview additions');
            strict_1.default.match(await o.text(), meaning);
            const added = 'Order what a record is short of: added and 2 more changes';
            await (0, owner_clicks_designs_js_1.saveAndSend)(o, 'Order what a record is short of', added, /^Order what a record is short of: added/u);
            await goLive(added, undefined, [meaning]);
            await (0, owner_clicks_designs_js_1.assertOwnApprovals)(f.pool, realm, 4);
            clock.mark('designs and the addition');
            await o.sidebar('Companies');
            await o.open('DEFAULT');
            const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set books start', start, start);
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up chart', owner_clicks_journey_js_1.STARTER_CHART, owner_clicks_journey_js_1.STARTER_CHART);
            for (const [action, cost] of [
                ['Receive stock (Arrivals)', undefined],
                ['Take from stock (Jobs work lines slip)', '5000'],
            ])
                await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up stock accounting', ...(0, owner_clicks_journey_js_1.stockAccounting)(action, cost));
            await (0, owner_clicks_journey_js_1.clickProductAndParties)(o, [
                ['S-01', 'Supplier A'],
                ['C-01', 'Customer A'],
            ]);
            clock.mark('company page and contacts');
            const job = async (name, quantity) => {
                await o.sidebar('Jobs');
                await o.press('New');
                await o.fill('Name', name);
                await o.fill('Currency', 'CAD');
                await o.choose('Location', 'North', 'North depot');
                await o.choose('Customer', 'Customer', 'Customer A');
                await o.fill('Line 1 description', 'Seals of ' + name);
                await o.fill('Line 1 quantity', quantity);
                await o.fill('Line 1 charge', '45');
                await o.choose('Line 1 product', 'Seal', 'Seal kit');
                await o.press('Save draft');
                strict_1.default.equal(await o.heading(), name);
                const made = { id: o.record(), address: o.address() };
                await o.press('Open');
                await o.press('Confirm Open');
                return made;
            };
            const one = await job('Job 1', '3');
            const two = await job('Job 2', '2');
            // Order for Job 1: the form is filled, the owner adds the rest.
            await o.visit(one.address);
            strict_1.default.match(await o.text(), /Ordered for this record Line 1 · Seal kit: 3 EA still to order\./u);
            await o.press('Order for this');
            strict_1.default.match(await o.text(), /1 line is filled in for Job 1: what it still needs/u);
            await o.fill('Name', 'Order 1');
            await o.fill('Currency', 'CAD');
            await o.fill('Expected on', '2031-05-06');
            await o.choose('Supplier', 'Supplier', 'Supplier A');
            await o.fill('Line 1 unit rate', '2.5');
            await o.fill('Line 1 amount', '7.5');
            await o.press('Save draft');
            // GOING-OUT-1: a date years ahead is said once before it is saved.
            strict_1.default.match(await o.text(), /“Expected on” is 2031-05-06, \d+ days from today\. That is further away than a year\. .* Nothing was saved yet\./u);
            await o.press('Save draft');
            strict_1.default.equal(await o.heading(), 'Order 1');
            const order = o.address();
            strict_1.default.match(await o.text(), /What these lines are for Line 1 · Seal kit: for Job 1, line 1\. What arrives is held for it\./u);
            // Job 2 is added to the same draft.
            await o.visit(two.address);
            await o.press('Order 1');
            await o.fill('Line 2 unit rate', '2.5');
            await o.fill('Line 2 amount', '5');
            await o.press('Save draft');
            strict_1.default.match(await o.text(), /Line 1 · Seal kit: for Job 1, line 1\. What arrives is held for it\. Line 2 · Seal kit: for Job 2, line 1\. What arrives is held for it\./u);
            strict_1.default.deepEqual((await o.table('Entries')).rows.map((row) => row.slice(1, 4)), [
                ['Seal kit for Job 1', '3', 'EA'],
                ['Seal kit for Job 2', '2', 'EA'],
            ]);
            await o.press('Open');
            await o.press('Confirm Open');
            await o.visit(one.address);
            strict_1.default.deepEqual((await o.table('Ordered for this record')).rows, [
                [
                    'Line 1 · Seal kit',
                    'Order 1',
                    '3 EA',
                    '2031-05-06',
                    '0 EA',
                    'CAD 7.50',
                ],
            ]);
            strict_1.default.ok(!(await o.offers('Order for this')), 'what is ordered already is offered to be ordered again');
            clock.mark('one order for two jobs');
            // Both lines arrive on one truck.
            await o.sidebar('Arrivals');
            await o.press('New');
            await o.fill('Name', 'Truck 1');
            await o.fill('Currency', 'CAD');
            const day = new Date();
            day.setUTCDate(day.getUTCDate() - 1);
            await o.fill('Received at', day.toISOString().slice(0, 10) + 'T12:00');
            await o.choose('Location', 'North', 'North depot');
            await o.choose('Source', 'Order', 'Order 1');
            for (const [line, name, quantity] of [
                ['1', 'Job 1', '3'],
                ['2', 'Job 2', '2'],
            ]) {
                if (line === '2')
                    await o.press('Add line');
                await o.fill(`Line ${line} description`, 'For ' + name);
                await o.fill(`Line ${line} arrived`, quantity);
                await o.fill(`Line ${line} unit cost`, '2.5');
                await o.fill(`Line ${line} unit`, 'EA');
                await o.choose(`Line ${line} product`, 'Seal', 'Seal kit');
                await o.choose(`Line ${line} stock location`, 'North', 'North depot');
                await o.choose(`Line ${line} origin`, 'Seal kit for', (0, owner_clicks_js_1.lineOf)('Seal kit for ' + name));
            }
            await o.press('Save draft');
            const arrival = o.record();
            await o.press('Mark ready');
            await o.press('Confirm Mark ready');
            await o.press('Receive stock');
            await o.press('Confirm Receive stock');
            strict_1.default.match(await o.text(), /Receive stock complete\./u);
            const here = (quantity) => new RegExp(`Line 1 · Seal kit: ${quantity} EA here and held for this record\\. Nobody else can take it\\.`, 'u');
            await o.visit(one.address);
            strict_1.default.match(await o.text(), here('3'));
            await o.visit(two.address);
            strict_1.default.match(await o.text(), here('2'));
            // A third job may prepare a slip, but may not take what is held.
            const slipOf = async (address) => {
                await o.visit(address);
                await o.press('Take work lines from stock');
                await o.press('Review Take work lines from stock');
                await o.press('Confirm Take work lines from stock');
                await o.press('Back to order');
                await o.press('Open work lines slip');
                return o.record();
            };
            const three = await job('Job 3', '2');
            await slipOf(three.address);
            await o.press('Take from stock');
            const refused = await o.pressRefused('Confirm Take from stock');
            t.diagnostic('taking what is held: ' + refused);
            strict_1.default.match(refused, /There is not enough free stock for this: what is left is held for other records\. Nothing was changed\./u, 'the refusal does not say that the stock is held');
            const slipPage = o.address();
            clock.mark('received and held');
            // Job 2 lets its two go, by the Release the hold's own page has.
            await o.visit(two.address);
            await o.press('Let go: line 1, 2 EA');
            await o.press('Release');
            await o.press('Confirm Release');
            strict_1.default.match(await o.text(), /Release complete\./u);
            // Then it is cancelled: they are free, and the order says so.
            await o.visit(two.address);
            strict_1.default.doesNotMatch(await o.text(), /held for this record/u);
            await o.press('Cancel');
            await o.press('Confirm Cancel');
            await o.visit(order);
            strict_1.default.match(await o.text(), /Line 2 · Seal kit: for Job 2, line 1\. No longer needed there: the record is Cancelled\. What arrives is free stock\./u);
            const stock = await (0, owner_clicks_distribution_js_1.stockPage)(o, 'Stock by item');
            strict_1.default.equal(stock['On hand'], '5');
            void slipPage;
            // Job 1 takes its own; its page shows the cost once.
            const slip = await slipOf(one.address);
            await o.press('Take from stock');
            await o.press('Confirm Take from stock');
            strict_1.default.match(await o.text(), /Take from stock complete\./u);
            await o.visit(one.address);
            strict_1.default.doesNotMatch(await o.text(), /held for this record/u);
            strict_1.default.deepEqual((await o.tables()).find((table) => table.caption === 'Margin')?.rows, [['CAD', '0.00', '7.50', '0.00', '7.50', '-7.50']]);
            clock.mark('cancelled, taken and costed');
            // Both lines of one receipt are of one moment: no order among them.
            const moves = (await (0, owner_clicks_journey_js_1.stockMovements)(f)).toSorted((a, b) => Number(b.quantity) - Number(a.quantity));
            strict_1.default.deepEqual(moves, [
                { record: arrival, quantity: '3', value: '7.5' },
                { record: arrival, quantity: '2', value: '5' },
                { record: slip, quantity: '-3', value: '-7.5' },
            ]);
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
                accrued_liability: '-1250',
                cost_of_sales: '750',
                inventory_asset: '500',
            });
            o.assertClean('at the end');
            (0, owner_clicks_journey_js_1.assertBrowserOnly)(requests, o.takeRequests(), o.aborted());
            o.stop();
        }, {
            drafts: true,
            blank: true,
            deployed: true,
            debts,
            onErpRequest: ({ method, path }) => {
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
