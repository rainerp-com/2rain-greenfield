"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-739 (estimate 240 s)
/**
 * TAX-IN-COST-1: tax a company does not claim back is part of what the goods
 * cost. 10 parts came in at 12.00; the bill has tax A of 5 %, claimed back, and
 * tax B of 7 %, not: a part costs 12.84. Every document is made as Customize
 * makes it and confirmed as its page confirms it; every expected cent is worked
 * out here, never by the code.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const supplier_credit_world_js_1 = require("../helpers/supplier-credit-world.js");
const tax_in_cost_world_js_1 = require("../helpers/tax-in-cost-world.js");
(0, node_test_1.default)('TAX-IN-COST-1: tax not claimed back follows the goods', async (t) => {
    await (0, tax_in_cost_world_js_1.withTaxInCost)('tax-in-cost', async (w) => {
        const { operation: op, changed, told, taxed } = w;
        await t.test('A. all 10 still here: a part costs 12.84', async () => {
            const item = await w.item('TAXA');
            const lot = await w.lot(item, '10', '12');
            const bill = await taxed(lot, '10', '12', '120', 'A-AND-B');
            let said = '';
            strict_1.default.deepEqual(await changed(async () => {
                said = (await w.confirm(bill, op.issueBill)).summary;
            }), {
                accrued_liability: 12000,
                inventory_asset: 840,
                payable: -13440,
                tax_recoverable: 600,
            });
            strict_1.default.match(said, /CAD 8\.40 of tax is not claimed back and is part of what the goods cost\..*TAXA: CAD 8\.40 goes to the goods still in stock\./u);
            strict_1.default.equal(await w.entriesOf(bill), 1, 'not one entry');
            strict_1.default.deepEqual(await told(item), ['10', 'CAD 128.40', 'CAD 12.84']);
            strict_1.default.deepEqual(await w.settled(bill), ['12000 0 840']);
            strict_1.default.equal(await w.agree('A'), '0');
        });
        await t.test('B. 4 gone before the bill: 3.36 on their job', async () => {
            const item = await w.item('TAXB');
            const lot = await w.lot(item, '10', '12');
            const job = await w.takeOut(item, '4');
            const bill = await taxed(lot, '10', '12', '120', 'A-AND-B');
            let said = '';
            strict_1.default.deepEqual(await changed(async () => {
                said = (await w.confirm(bill, op.issueBill)).summary;
            }), {
                accrued_liability: 12000,
                cost_of_sales: 336,
                inventory_asset: 504,
                payable: -13440,
                tax_recoverable: 600,
            });
            strict_1.default.match(said, /TAXB: CAD 5\.04 goes to the goods still in stock, CAD 3\.36 goes to cost of sales, for goods already gone \(CAD 3\.36 on [^)]+\)\./u);
            strict_1.default.equal(await w.onRecord(job), 4800 + 336);
            strict_1.default.deepEqual(await told(item), ['6', 'CAD 77.04', 'CAD 12.84']);
            strict_1.default.equal(await w.agree('B'), '0');
        });
        await t.test('C. tax B claimed by half: 4.20 each way', async () => {
            const item = await w.item('TAXC');
            const lot = await w.lot(item, '10', '12');
            const bill = await taxed(lot, '10', '12', '120', 'A-AND-HALF');
            strict_1.default.deepEqual(await changed(() => w.confirm(bill, op.issueBill)), {
                accrued_liability: 12000,
                inventory_asset: 420,
                payable: -13440,
                tax_recoverable: 1020,
            });
            strict_1.default.deepEqual(await told(item), ['10', 'CAD 124.20', 'CAD 12.42']);
            await w.agree('C');
        });
        await t.test('claimed in full, the goods keep their cost', async () => {
            const item = await w.item('TAXFULL');
            const lot = await w.lot(item, '10', '12');
            const bill = await taxed(lot, '10', '12', '120', 'JUST-A');
            let said = '';
            strict_1.default.deepEqual(await changed(async () => {
                said = (await w.confirm(bill, op.issueBill)).summary;
            }), { accrued_liability: 12000, payable: -12600, tax_recoverable: 600 });
            strict_1.default.doesNotMatch(said, /not claimed back/u);
            strict_1.default.deepEqual(await w.facts(bill), []);
            strict_1.default.deepEqual(await told(item), ['10', 'CAD 120.00', 'CAD 12']);
        });
        await t.test('F1. billed at 13.00: 10.00 and 9.10', async () => {
            const item = await w.item('TAXPRICE');
            const lot = await w.lot(item, '10', '12');
            const bill = await taxed(lot, '10', '13', '130', 'A-AND-B');
            let said = '';
            strict_1.default.deepEqual(await changed(async () => {
                said = (await w.confirm(bill, op.issueBill)).summary;
            }), {
                accrued_liability: 12000,
                inventory_asset: 1910,
                payable: -14560,
                tax_recoverable: 650,
            });
            strict_1.default.match(said, /received at CAD 12\.00 each, billed at CAD 13\.00\. With CAD 9\.10 of tax not claimed back the difference is CAD 19\.10 more: CAD 19\.10 goes to the goods still in stock\./u);
            strict_1.default.deepEqual(await w.facts(bill), ['1910 1910'], 'not one fact');
            strict_1.default.deepEqual(await w.settled(bill), ['12000 1000 910']);
            strict_1.default.deepEqual(await told(item), ['10', 'CAD 139.10', 'CAD 13.91']);
            await w.agree('F1');
        });
        await t.test('F2. a part billed, then the rest', async () => {
            const item = await w.item('TAXPART');
            const lot = await w.lot(item, '10', '12');
            const six = await taxed(lot, '6', '12', '72', 'A-AND-B');
            strict_1.default.deepEqual(await changed(() => w.confirm(six, op.issueBill)), {
                accrued_liability: 7200,
                inventory_asset: 504,
                payable: -8064,
                tax_recoverable: 360,
            });
            await w.agree('six billed');
            const four = await taxed(lot, '4', '12', '48', 'A-AND-B');
            strict_1.default.deepEqual(await changed(() => w.confirm(four, op.issueBill)), {
                accrued_liability: 4800,
                inventory_asset: 336,
                payable: -5376,
                tax_recoverable: 240,
            });
            strict_1.default.deepEqual(await told(item), ['10', 'CAD 128.40', 'CAD 12.84']);
            strict_1.default.equal(await w.agree('F2'), '0');
            // Each bill gives back the tax it bore.
            for (const [quantity, amount, tax, all] of [
                ['6', '72', 360, 8064],
                ['4', '48', 240, 5376],
            ]) {
                const sent = await w.back(lot, quantity);
                strict_1.default.deepEqual(await changed(async () => w.confirm(await w.credit(sent, quantity, amount), op.issueCredit)), {
                    accrued_liability: -(all - tax),
                    payable: all,
                    tax_recoverable: -tax,
                });
            }
            strict_1.default.deepEqual(await told(item), ['0', '0.00', null]);
            strict_1.default.equal(await w.agree('both credited'), '0');
        });
        await t.test('F3. two lines with different taxes', async () => {
            const [one, two] = [await w.item('TAXONE'), await w.item('TAXTWO')];
            const [a, b] = [
                await w.lot(one, '10', '12'),
                await w.lot(two, '5', '10'),
            ];
            const bill = await w.billOf([
                { of: a, quantity: '10', price: '12', code: 'A-AND-B' },
                { of: b, quantity: '5', price: '10', code: 'JUST-A' },
            ]);
            strict_1.default.deepEqual(await changed(() => w.confirm(bill, op.issueBill)), {
                accrued_liability: 17000,
                inventory_asset: 840,
                payable: -18690,
                tax_recoverable: 850,
            });
            strict_1.default.deepEqual(await told(one), ['10', 'CAD 128.40', 'CAD 12.84']);
            strict_1.default.deepEqual(await told(two), ['5', 'CAD 50.00', 'CAD 10']);
            await w.agree('F3');
        });
        await t.test('F4. the paper says 8.41', async () => {
            const item = await w.item('TAXPRINT');
            const lot = await w.lot(item, '10', '12');
            const bill = await taxed(lot, '10', '12', '120', 'A-AND-B', 'Tax B 8.41');
            strict_1.default.deepEqual(await changed(() => w.confirm(bill, op.issueBill)), {
                accrued_liability: 12000,
                inventory_asset: 841,
                payable: -13441,
                tax_recoverable: 600,
            });
            const sent = await w.back(lot, '10');
            strict_1.default.deepEqual(await changed(async () => w.confirm(await w.credit(sent, '10', '120'), op.issueCredit)), {
                accrued_liability: -12841,
                payable: 13441,
                tax_recoverable: -600,
            }, 'the printed cent stayed behind');
            strict_1.default.equal(await w.agree('F4'), '0');
        });
        await t.test('three lines of 3.33: 0.24, 0.23 and 0.23', async () => {
            const items = await Promise.all(['CENT1', 'CENT2', 'CENT3'].map((name) => w.item(name)));
            const lots = [];
            for (const item of items)
                lots.push(await w.lot(item, '1', '3.33'));
            const bill = await w.billOf(lots.map((of) => ({
                of,
                quantity: '1',
                price: '3.33',
                code: 'JUST-B',
            })));
            strict_1.default.deepEqual(await changed(() => w.confirm(bill, op.issueBill)), {
                accrued_liability: 999,
                inventory_asset: 70,
                payable: -1069,
            });
            strict_1.default.deepEqual((await w.facts(bill)).sort(), ['23 23', '23 23', '24 24'], 'the shares are not the tax of the bill');
            await w.agree('cents');
        });
        await t.test('a cheaper price and the tax cancel out', async () => {
            const item = await w.item('TAXCANCEL');
            const lot = await w.lot(item, '10', '10.7');
            const bill = await taxed(lot, '10', '10', '100', 'JUST-B');
            strict_1.default.deepEqual(await changed(() => w.confirm(bill, op.issueBill)), {
                accrued_liability: 10700,
                payable: -10700,
            });
            strict_1.default.deepEqual(await w.facts(bill), []);
            strict_1.default.deepEqual(await w.settled(bill), ['10700 -700 700']);
            await w.agree('cancelled');
            await w.voidIt(supplier_credit_world_js_1.T.bill, bill);
            strict_1.default.equal(await w.agree('and its void'), '0');
        });
        await t.test('G. sent back and credited: the tax leaves too', async () => {
            const item = await w.item('TAXBACK');
            const lot = await w.lot(item, '10', '12');
            const bill = await taxed(lot, '10', '12', '120', 'A-AND-B');
            await w.confirm(bill, op.issueBill);
            let sent;
            strict_1.default.deepEqual(await changed(async () => {
                sent = await w.back(lot, '4');
            }), { accrued_liability: 5136, inventory_asset: -5136 });
            strict_1.default.deepEqual(await told(item), ['6', 'CAD 77.04', 'CAD 12.84']);
            let credit = '';
            const legs = {
                accrued_liability: -5136,
                payable: 5376,
                tax_recoverable: -240,
            };
            strict_1.default.deepEqual(await changed(async () => {
                credit = await w.credit(sent, '4', '48');
                await w.confirm(credit, op.issueCredit);
            }), legs, 'not both parts of the tax came back');
            strict_1.default.equal(await w.agree('credited'), '0');
            strict_1.default.deepEqual(await changed(() => w.voidIt(supplier_credit_world_js_1.T.credit, credit)), Object.fromEntries(Object.entries(legs).map(([k, v]) => [k, -v])));
            await w.confirm(await w.credit(sent, '4', '48'), op.issueCredit);
            const rest = await w.back(lot, '6');
            await w.confirm(await w.credit(rest, '6', '72'), op.issueCredit);
            strict_1.default.deepEqual(await told(item), ['0', '0.00', null]);
            strict_1.default.equal(await w.agree('all of it'), '0');
            strict_1.default.equal((await w.balances()).purchase_price_variance, undefined);
        });
        await t.test('the goods are locked for tax alone, at Issue and at the void', async () => {
            const item = await w.item('LOCKED');
            const lot = await w.lot(item, '10', '12');
            const bill = await taxed(lot, '10', '12', '120', 'A-AND-B');
            const seen = await w.review(bill, op.issueBill);
            /** `act` runs while somebody holds the item, as every take does. */
            const behind = async (what, act) => {
                const db = await w.pool.connect();
                let done;
                try {
                    await db.query('BEGIN');
                    await db.query(`SELECT FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', 'northstar.app:entity.item')} WHERE record_id=$1 FOR UPDATE`, [item]);
                    let over = false;
                    done = act().finally(() => (over = true));
                    done.catch(() => undefined);
                    for (;;) {
                        strict_1.default.ok(!over, `the ${what} did not wait`);
                        const { rows } = await w.pool.query('SELECT count(*)::int AS n FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid))>0');
                        if (rows[0].n > 0)
                            break;
                        await new Promise((next) => setTimeout(next, 25));
                    }
                }
                finally {
                    await db.query('ROLLBACK');
                    db.release();
                }
                await done;
            };
            await behind('Issue', () => w.post(seen, op.issueBill));
            strict_1.default.deepEqual(await told(item), ['10', 'CAD 128.40', 'CAD 12.84']);
            await behind('void', () => w.voidIt(supplier_credit_world_js_1.T.bill, bill));
            strict_1.default.deepEqual(await told(item), ['10', 'CAD 120.00', 'CAD 12']);
            strict_1.default.equal(await w.agree('locked'), '0');
        });
        await t.test('G. the void is the exact mirror, once', async () => {
            const item = await w.item('TAXVOID');
            const lot = await w.lot(item, '10', '12');
            const job = await w.takeOut(item, '4');
            const bill = await taxed(lot, '10', '12', '120', 'A-AND-B');
            const legs = await changed(() => w.confirm(bill, op.issueBill));
            strict_1.default.deepEqual(await changed(() => w.voidIt(supplier_credit_world_js_1.T.bill, bill)), Object.fromEntries(Object.entries(legs).map(([k, v]) => [k, -v])));
            strict_1.default.equal(await w.onRecord(job), 4800);
            strict_1.default.deepEqual(await told(item), ['6', 'CAD 72.00', 'CAD 12']);
            strict_1.default.equal(await w.agree('void'), '0');
            // Billed again; then goods leave with their part, and the void waits.
            const again = await taxed(lot, '10', '12', '120', 'A-AND-B');
            await w.confirm(again, op.issueBill);
            await w.takeOut(item, '1');
            await strict_1.default.rejects(w.voidIt(supplier_credit_world_js_1.T.bill, again), /took their part of the difference in price, or of the tax that is not claimed back, with them/u);
        });
        // Last: a return that went through would wait for its credit ever after.
        await t.test('a return line of two bills with tax is refused', async () => {
            const lot = await w.lot(await w.item('TWOBILLS'), '10', '12');
            for (const [quantity, amount] of [
                ['6', '72'],
                ['4', '48'],
            ])
                await w.confirm(await taxed(lot, quantity, '12', amount, 'A-AND-B'), op.issueBill);
            const before = await w.balances();
            const eight = await w.draftReturn(lot, [{ quantity: '8' }]);
            await strict_1.default.rejects(w.confirm(eight.id, op.sendBack), /Send back at most 6 on this line, and the rest on another return after it\./u);
            strict_1.default.deepEqual(await w.balances(), before);
        });
    });
});
