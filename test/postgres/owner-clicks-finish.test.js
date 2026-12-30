"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-4 (estimate 1054 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const owner_clicks_carriage_js_1 = require("../helpers/owner-clicks-carriage.js");
const owner_clicks_purchase_designs_js_1 = require("../helpers/owner-clicks-purchase-designs.js");
const owner_clicks_repair_js_1 = require("../helpers/owner-clicks-repair.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_parts_js_1 = require("../helpers/staff-parts.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
// MAKE-STOCK-1. An owner alone, by clicking, from a blank company: a job type
// whose lines take stock, a supply order and its arrivals, a carrier's bill
// whose costs can be added to stock; then "Add to Jobs", what it makes goes
// into stock. A job makes one frame out of 4 seal kits at CAD 2.50. The owner
// takes the kits, presses Finish, reads "1 Frame into North depot at CAD
// 10.00", confirms, and takes it out of stock again. The names are examples.
(0, node_test_1.default)('an owner finishes a frame into stock at what its job cost, by clicking', async (t) => {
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
            // Before a cost can be added to stock, the page says what is missing.
            await (0, owner_clicks_designs_js_1.openBuilder)(o);
            await o.reveal('Add to Jobs');
            strict_1.default.match(await o.text(), /What it makes goes into stock: not possible yet\. Let the costs of a supplier bill be added to stock first/u);
            await goLive(await (0, owner_clicks_carriage_js_1.clickCostBillDesign)(o), owner_clicks_carriage_js_1.COST_BILL_DESIGN.entry);
            // BATCH-267: money and stock are opened one by one where people sign
            // in. Until then the form says so and offers nothing.
            await (0, owner_clicks_designs_js_1.openBuilder)(o);
            await o.reveal('Add to Jobs');
            strict_1.default.match(await o.text(), /What it makes goes into stock: not possible yet\. It decides about stock, so it is not open here yet\. The owner can ask whoever set this system up to open it\./u);
            strict_1.default.equal(await o.form('Preview finished goods').count(), 0);
            await (0, staff_parts_js_1.setStaffPart)(f, 'open-kinds', 'finishedGoods');
            await (0, owner_clicks_designs_js_1.openBuilder)(o);
            await o.reveal('Add to Jobs');
            const form = () => o
                .form('Preview finished goods')
                .filter({ has: o.valued('previewLabel', 'Jobs') });
            await o.fill('Record of finished goods', 'Finished goods', form());
            await o.fill('Record of goods taken out again', 'Finish undone', form());
            await o.press('Preview finished goods');
            strict_1.default.match(await o.text(), /Jobs gets the button Finish\..*They cost what the record cost: the parts taken from stock for it, less what was put back, and the supplier bills whose lines name it\. Nothing else counts yet, so hours of your own staff are not in it\..*Jobs gains an optional link, Makes, and an optional number, How many\./u);
            const added = await (0, owner_clicks_designs_js_1.saveAndSend)(o, 'Finished goods', 'Finished goods and Finish undone: new record types and 17 more changes');
            // Closed while it waits: nobody is shown it to approve.
            const shown = async () => (await f.pool.query(`SELECT north_star_internal.staff_release_terms($1,$2,p.preparation_id,'customize') IS NOT NULL AS shown
                 FROM platform.release_activation_preparations p
                WHERE p.staff_review_patch_id IS NOT NULL ORDER BY p.created_at DESC LIMIT 1`, [realm.tenantId, realm.environmentId])).rows[0].shown;
            strict_1.default.equal(await shown(), true);
            await (0, staff_parts_js_1.setStaffPart)(f, 'close-kinds', 'finishedGoods');
            strict_1.default.equal(await shown(), false, 'a prepared change is shown after the part was closed');
            await (0, owner_clicks_designs_js_1.openBuilder)(o);
            strict_1.default.match(await o.text(), /This kind of change was closed again while it waited, so nobody can approve it/u);
            await (0, staff_parts_js_1.setStaffPart)(f, 'open-kinds', 'finishedGoods');
            await (0, owner_clicks_designs_js_1.openBuilder)(o);
            await goLive(added, 'Finished goods', [
                /to put what one "Jobs" made into stock at what it cost/u,
                /It asks for two rights: this one, and "Add Carrier bill costs to stock"/u,
                /to take all goods of one "Finished goods" out of stock again: the exact mirror of its entry/u,
            ]);
            await (0, owner_clicks_designs_js_1.assertOwnApprovals)(f.pool, realm, 5);
            clock.mark('designs and the addition');
            await o.sidebar('Companies');
            await o.open('DEFAULT');
            const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set books start', start, start);
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up chart', owner_clicks_journey_js_1.STARTER_CHART, owner_clicks_journey_js_1.STARTER_CHART);
            for (const [action, cost] of [
                ['Receive stock (Arrivals)', undefined],
                ['Take from stock (Jobs work lines slip)', '5000'],
                ['Put into stock (Finished goods)', undefined],
                ['Take out of stock again (Finish undone)', undefined],
            ])
                await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up stock accounting', ...(0, owner_clicks_journey_js_1.stockAccounting)(action, cost));
            await (0, owner_clicks_journey_js_1.clickProductAndParties)(o, [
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
            await (0, owner_clicks_journey_js_1.clickSupply)(o, {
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
            strict_1.default.match(await o.text(), /Receive stock complete\./u);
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
            strict_1.default.match(await o.text(), /Take from stock complete\./u);
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
                accrued_liability: '-1000',
                cost_of_sales: '1000',
                inventory_asset: '0',
            });
            await o.visit(job);
            strict_1.default.match(await o.text(), /0 of 1 finished and in stock\. CAD 10\.00 of cost stands on this record and is in no finished goods yet\./u);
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
            strict_1.default.match(await o.text(), /1 Frame \(FRAME\) into North depot \(NORTH\) at CAD 10\.00\. Job 1 holds CAD 10\.00 of cost\./u);
            await o.press('Confirm Put into stock');
            strict_1.default.match(await o.text(), /Put into stock complete\./u);
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
                accrued_liability: '-1000',
                cost_of_sales: '0',
                inventory_asset: '1000',
            });
            await o.visit(job);
            strict_1.default.match(await o.text(), /1 of 1 finished and in stock\./u);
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
            strict_1.default.match(await o.text(), /1 taken out of stock again, with the CAD 10\.00 they went in at\./u);
            await o.press('Confirm Take out of stock again');
            strict_1.default.match(await o.text(), /Take out of stock again complete\./u);
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
                accrued_liability: '-1000',
                cost_of_sales: '1000',
                inventory_asset: '0',
            });
            clock.mark('undone');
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
