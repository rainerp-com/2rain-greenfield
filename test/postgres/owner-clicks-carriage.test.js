"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-15 (estimate 841 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const owner_clicks_carriage_js_1 = require("../helpers/owner-clicks-carriage.js");
const owner_clicks_distribution_js_1 = require("../helpers/owner-clicks-distribution.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
const owner_clicks_purchase_designs_js_1 = require("../helpers/owner-clicks-purchase-designs.js");
// FREIGHT-COST-1, clicked by the owner alone from a blank company under
// OWNER-JOURNEYS-5's rules (the same two hosting debts; the page's request log
// against the ERP listener's, one for one). The owner designs an order, a
// request, an arrival and a carrier's bill whose costs can be added to stock.
// 4 at CAD 2.50 and 6 at CAD 3.25 arrive (29.50), 4 are shipped (11.80). The
// carrier bills 12.00, spread by value: 4.07 and 7.93; six tenths are still in
// stock (2.44 and 4.76), the rest is cost of sales. The value page and the
// trial balance show it; the next shipment carries its part; the first cost
// can then not be undone and its bill not voided; a second one is undone.
(0, node_test_1.default)('an owner alone adds a carrier’s bill to what the goods cost by clicking', async (t) => {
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
            for (const design of [
                ...owner_clicks_purchase_designs_js_1.SUPPLY_DESIGNS,
                owner_clicks_purchase_designs_js_1.SALE_DESIGNS[2],
                owner_clicks_carriage_js_1.COST_BILL_DESIGN,
            ]) {
                const title = 'kind' in design
                    ? await (0, owner_clicks_designs_js_1.clickRecordDesign)(o, design)
                    : await (0, owner_clicks_carriage_js_1.clickCostBillDesign)(o);
                await (0, owner_clicks_designs_js_1.openDecisionsFromCustomize)(o, title);
                await (0, owner_clicks_designs_js_1.approveOnDecisions)(page, title, true, design === owner_clicks_carriage_js_1.COST_BILL_DESIGN
                    ? [
                        /can move an amount an issued Carrier bill charged to an expense account into the cost of received goods\./u,
                        /Adds “Add Carrier bill costs to stock” .* as given by name only\./u,
                    ]
                    : []);
                await (0, owner_clicks_designs_js_1.waitUntilLive)(o, title, design.entry);
            }
            await (0, owner_clicks_designs_js_1.assertOwnApprovals)(f.pool, realm, 4);
            clock.mark('designs');
            await o.sidebar('Companies');
            await o.open('DEFAULT');
            const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set books start', start, start);
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up chart', owner_clicks_journey_js_1.STARTER_CHART, owner_clicks_journey_js_1.STARTER_CHART);
            for (const [action, cost] of [
                ['Receive stock (Arrivals)'],
                ['Take from stock (Dispatch orders entries slip)', '5000'],
            ]) {
                const [values, chosen] = (0, owner_clicks_journey_js_1.stockAccounting)(action, cost);
                await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up stock accounting', values, chosen);
            }
            await (0, owner_clicks_journey_js_1.clickProductAndParties)(o, [
                ['S-01', 'Supplier A'],
                ['C-01', 'Customer A'],
                ['F-01', 'Carrier A'],
            ]);
            for (const [lot, quantity, cost] of [
                ['1', '4', '2.5'],
                ['2', '6', '3.25'],
            ]) {
                await (0, owner_clicks_journey_js_1.clickSupply)(o, {
                    request: 'Purchase ' + lot,
                    line: 'Lot ' + lot,
                    quantity,
                    rate: '3',
                    amount: String(3 * Number(quantity)),
                    arrival: 'Delivery ' + lot,
                    cost,
                });
                await o.press('Receive stock');
                await o.press('Confirm Receive stock');
                strict_1.default.match(await o.text(), /Receive stock complete\./u);
            }
            await (0, owner_clicks_distribution_js_1.clickOrder)(o, {
                name: 'Order 1',
                quantity: '10',
                price: '5',
                total: '50',
                perSlip: '8',
            });
            const slip = (quantity, value) => [
                [
                    'Seal kit (PART-AX19)',
                    'North depot (NORTH)',
                    quantity,
                    'EA',
                    'Order 1',
                    'complete',
                    value,
                    '0/1',
                ],
            ];
            await (0, owner_clicks_distribution_js_1.shipNext)(o, 'Order 1', slip('4', 'CAD -11.80'), {
                box: 'Line 1 · Seal kit · 10 EA left to take, at most 8 per slip',
                quantity: '4',
            });
            clock.mark('received and shipped');
            const value = async () => {
                const row = await (0, owner_clicks_distribution_js_1.stockPage)(o, 'Inventory value');
                return [row['On hand'], row['Known value'], row['Average cost']];
            };
            const accounts = async () => {
                const { trial } = await (0, owner_clicks_journey_js_1.booksOnScreen)(o, 'Seal kit');
                return trial
                    .find((table) => table.caption === 'Account balances')
                    .rows.map((row) => [row[1], row[4], row[5]]);
            };
            strict_1.default.deepEqual(await value(), ['6', 'CAD 17.70', 'CAD 2.95']);
            const { rows } = await (0, owner_clicks_carriage_js_1.issueCostBill)(o, 'Carriage 1', '12');
            strict_1.default.deepEqual(rows.map((row) => [row[0], row.at(-2), row.at(-1)]), [
                ['6000 Operating expenses', '12.00', ''],
                ['2000 Accounts payable', '', '12.00'],
            ]);
            strict_1.default.deepEqual(await accounts(), [
                ['1200', '17.70', '0.00'],
                ['2000', '0.00', '12.00'],
                ['2400', '0.00', '29.50'],
                ['5000', '11.80', '0.00'],
                ['6000', '12.00', '0.00'],
            ]);
            clock.mark('the carrier billed');
            // The page: what the bill charged, the goods to tick, how to spread.
            const add = 'Add cost to stock';
            const openTask = async (bill, task) => {
                await o.sidebar('Carrier bill');
                await o.open(bill);
                await o.press(task);
            };
            const goods = async (name) => {
                const all = (await page.locator('[data-task-offers] label').allInnerTexts()).map((one) => one.trim());
                const found = all.filter((one) => one.includes(name));
                strict_1.default.equal(found.length, 1, `${name} in ${all.join(' | ')}`);
                return found[0];
            };
            await openTask('Carriage 1', add);
            strict_1.default.match(await o.text(), /This bill charged CAD 12\.00 to 6000 Operating expenses, of which CAD 12\.00 is not in stock yet\./u);
            const [lotOne, lotTwo] = [
                await goods('Delivery 1'),
                await goods('Delivery 2'),
            ];
            strict_1.default.match(lotOne, /^4 EA of Seal kit · Arrivals Delivery 1 · /u);
            // More than the bill charged is refused in words, and nothing is lost.
            await o.fill('Amount to add (for example 12.50)', '12.01');
            await o.tick(lotOne);
            await o.tick(lotTwo);
            await o.fill('Spread it', 'By value: a dearer line takes more');
            await o.press('Review ' + add);
            strict_1.default.match(await o.text(), /Only CAD 12\.00 of this charge is left to add\./u);
            await o.press('Edit inputs');
            await o.fill('Amount to add (for example 12.50)', '12');
            await o.press('Review ' + add);
            const reviewed = await o.text();
            strict_1.default.match(reviewed, /CAD 12\.00 moves out of 6000 Operating expenses on \d{4}-\d\d-\d\d: CAD 7\.20 into stock and CAD 4\.80 into cost of sales, for goods already gone\./u);
            for (const [name, cells] of [
                [
                    'Delivery 1',
                    ['10.00', '4.07', '14.07', '2.50', '3.5175', '2.44', '1.63'],
                ],
                [
                    'Delivery 2',
                    ['19.50', '7.93', '27.43', '3.25', '4.571667', '4.76', '3.17'],
                ],
            ]) {
                const from = reviewed.indexOf('Arrivals ' + name);
                strict_1.default.ok(from > 0, name + ' is not in the review');
                let at = from;
                for (const cell of cells) {
                    at = reviewed.indexOf(cell, at);
                    strict_1.default.ok(at > 0, `${name} does not show ${cell}: ${reviewed}`);
                }
            }
            await o.press('Confirm ' + add);
            strict_1.default.match(await o.text(), /Add cost to stock: done/u);
            clock.mark('spread and confirmed');
            strict_1.default.deepEqual(await value(), ['6', 'CAD 24.90', 'CAD 4.15']);
            const after = [
                ['1200', '24.90', '0.00'],
                ['2000', '0.00', '12.00'],
                ['2400', '0.00', '29.50'],
                ['5000', '16.60', '0.00'],
            ];
            strict_1.default.deepEqual(await accounts(), after);
            // A second bill goes in by quantity and comes out exactly.
            await (0, owner_clicks_carriage_js_1.issueCostBill)(o, 'Carriage 2', '1');
            await openTask('Carriage 2', add);
            await o.fill('Amount to add (for example 12.50)', '1');
            await o.tick(await goods('Delivery 2'));
            await o.fill('Spread it', 'By quantity: each unit takes the same');
            await o.press('Review ' + add);
            await o.press('Confirm ' + add);
            strict_1.default.match(await o.text(), /Add cost to stock: done/u);
            strict_1.default.deepEqual(await value(), ['6', 'CAD 25.50', 'CAD 4.25']);
            const undo = 'Undo cost added to stock';
            const undoOnly = async (bill) => {
                await openTask(bill, undo);
                const offered = (await page
                    .locator('select')
                    .filter({ hasText: 'journal entry' })
                    .locator('option')
                    .allInnerTexts()).slice(1);
                strict_1.default.equal(offered.length, 1, 'one cost of this bill is in stock');
                await o.fill('Added cost', offered[0].trim());
                await o.press('Review ' + undo);
                return o.text();
            };
            strict_1.default.match(await undoOnly('Carriage 2'), /CAD 0\.60 leaves stock and CAD 0\.40 leaves cost of sales again/u);
            await o.press('Confirm ' + undo);
            strict_1.default.match(await o.text(), /Undo cost added to stock: done/u);
            strict_1.default.deepEqual(await value(), ['6', 'CAD 24.90', 'CAD 4.15']);
            strict_1.default.deepEqual(await accounts(), [
                ...after.map((row) => row[0] === '2000' ? ['2000', '0.00', '13.00'] : row),
                ['6000', '1.00', '0.00'],
            ]);
            clock.mark('a second cost in and out');
            // The next shipment carries its part; then the first cost stays.
            await (0, owner_clicks_distribution_js_1.shipNext)(o, 'Order 1', slip('3', 'CAD -12.45'), {
                box: 'Line 1 · Seal kit · 6 EA left to take, at most 8 per slip',
                quantity: '3',
            });
            strict_1.default.match(await undoOnly('Carriage 1'), /Stock of these items left after this cost was added, and took its part of the cost with it\./u);
            await o.sidebar('Carrier bill');
            await o.open('Carriage 1');
            await o.pressVoid('Entered by mistake');
            await o.pressRefused('Confirm Void');
            strict_1.default.match(await o.heading(), /^Void: not done$/u);
            strict_1.default.match(await o.text(), /A cost of this bill was added to stock\. Undo that first, then void the bill\./u);
            await o.press('Back');
            strict_1.default.equal(await o.heading(), 'Carriage 1');
            strict_1.default.deepEqual(await value(), ['3', 'CAD 12.45', 'CAD 4.15']);
            clock.mark('what is refused');
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
                accrued_liability: '-2950',
                cost_of_sales: '2905',
                expense: '100',
                inventory_asset: '1245',
                payable: '-1300',
            });
            // The books agree with themselves, and the right is asked in the
            // database: the owner's own sign-in reads the page's facts, somebody
            // without the right reads and does nothing, and nobody writes without
            // the confirmation the page gives.
            const inDatabase = async (who, run) => {
                const db = await f.pool.connect();
                try {
                    await db.query('BEGIN');
                    await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [realm.tenantId, realm.environmentId, who]);
                    return await run(db);
                }
                finally {
                    await db.query('ROLLBACK');
                    db.release();
                }
            };
            const { rows: sources } = await f.pool.query(`SELECT p.release_id AS release,p.fence::text AS fence,a.source_record_id AS record,a.principal_id AS who
             FROM platform.active_release_pointers p JOIN platform.stock_cost_additions a USING (tenant_id,environment_id)
            WHERE a.undoes IS NULL ORDER BY a.recorded_at LIMIT 1`);
            const { release, fence, record, who } = sources[0];
            const operation = (act) => 'northstar.app:operation.custom_carrier_bill_stock_cost_' + act;
            const review = (person, act) => inDatabase(person, async (db) => {
                const { rows: read } = await db.query("SELECT platform.stock_cost_review($1,$2,$3,NULL)->>'act' AS act", [release, operation(act), record]);
                return read[0].act;
            });
            for (const act of ['add', 'undo']) {
                strict_1.default.equal(await review(who, act), act);
                await strict_1.default.rejects(review((0, node_crypto_1.randomUUID)(), act), /ledger\.unavailable/u, 'somebody without the right read the page');
                await strict_1.default.rejects(inDatabase(who, (db) => db.query(`SELECT platform.ledger_apply_stock_cost_${act}(gen_random_uuid(),$1,$2,$3,gen_random_uuid(),'UI','x',$4)`, [
                    release,
                    fence,
                    operation(act),
                    { recordId: record, expectedRevision: 1, arguments: {} },
                ])), /ledger\./u, 'an act without its confirmation went through');
            }
            // Who may undo but not read what items cost is told the bill's own
            // amount, and is offered no goods with a cost (COST-HIDDEN-1's rule).
            const figures = (withheld) => inDatabase(who, async (db) => {
                if (withheld)
                    strict_1.default.ok((await db.query('UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1 AND revoked_at IS NULL', [withheld])).rowCount);
                // Goods left since: only here is that looked past, to read the figures.
                await db.query("SET LOCAL session_replication_role='replica'");
                await db.query(`DELETE FROM platform.inventory_movement_facts m USING platform.stock_cost_shares s
                WHERE m.item_id=s.item_id AND m.effect='issue' AND m.effective_at>s.effective_at`);
                const { rows: read } = await db.query(`SELECT platform.stock_cost_review($1,$2,$3,jsonb_build_object('addition',(SELECT a.addition_id FROM platform.stock_cost_additions a
                  WHERE a.source_record_id=$3 AND a.undoes IS NULL)))->'plan' AS plan,
                platform.stock_cost_review($1,$4,$3,NULL)->'receipts' AS receipts`, [release, operation('undo'), record, operation('add')]);
                const { plan, receipts } = read[0];
                return [plan.amount, plan.stocked, receipts.length];
            });
            strict_1.default.deepEqual(await figures(null), ['1200', '720', 2]);
            strict_1.default.deepEqual(await figures('northstar.app:permission.custom_arrivals_read'), ['1200', undefined, 0], 'a cost was told to somebody who may not read what items cost');
            const [agreed] = await inDatabase(who, async (db) => (await db.query(`SELECT r.difference,r.first_movement AS wrong FROM platform.stock_accounting_companies c
                   CROSS JOIN LATERAL north_star_internal.stock_books_reconcile(c.company_id) r`)).rows);
            strict_1.default.deepEqual([agreed?.difference, agreed?.wrong], ['0', null]);
            o.assertClean('while a cost was added to stock');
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
    (0, from_blank_debts_js_1.assertDebts)(debts, {
        operatorInstallsTenantWithCompany: 1,
        operatorInvitesFirstOwner: 1,
    });
});
