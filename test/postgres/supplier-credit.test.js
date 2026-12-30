"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-288 (estimate 370 s)
/**
 * SUPPLIER-CREDIT-1 on PostgreSQL: goods a supplier already billed go back and
 * wait for a credit; the credit clears them in parts, to the cent, on Price
 * difference; voiding, taking in again, and every refusal in words. Each case
 * buys goods of its own, so none depends on another.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const supplier_credit_world_js_1 = require("../helpers/supplier-credit-world.js");
(0, node_test_1.default)('SUPPLIER-CREDIT-1: a supplier credits goods it had billed', async (t) => {
    await (0, supplier_credit_world_js_1.withSupplierCredit)('supplier-credit', async (w) => {
        const { operation: op } = w;
        let items = 0;
        const supplier = await w.supplier('ACME');
        /** Bought, billed whole. */
        const billed = async (quantity, cost, amount, from = supplier) => {
            const lot = await w.buy(from, await w.item(`KIT-${String(++items)}`), [
                { quantity, cost },
            ]);
            const bill = await w.draftBill(lot, [{ quantity, price: cost, amount }]);
            await w.confirm(bill, op.issueBill);
            return { lot, bill };
        };
        const back = async (lot, quantity) => {
            const sent = await w.draftReturn(lot, [{ quantity }]);
            const review = await w.confirm(sent.id, op.sendBack);
            return { ...sent, line: sent.lines[0], review };
        };
        const credit = (sent, quantity, amount, from = supplier) => w.draftCredit(from, sent, [{ line: sent.line, quantity, amount }]);
        /** What changed on the accounts while `run` ran, in cents. */
        const moved = async (run) => {
            const before = await w.balances();
            await run();
            const after = await w.balances();
            return Object.fromEntries([...new Set([...Object.keys(before), ...Object.keys(after)])]
                .map((k) => [k, Number(after[k] ?? 0) - Number(before[k] ?? 0)])
                .filter(([, v]) => v !== 0));
        };
        const waits = async (sent) => (await w.pool.query(`SELECT trim_scale(d.quantity-coalesce(sum(u.quantity),0))::text AS units,(d.amount_minor-coalesce(sum(u.clearing_minor),0))::text AS cents
             FROM platform.stock_return_credits_due d JOIN platform.inventory_movement_facts m USING(tenant_id,environment_id,company_id,movement_id)
             LEFT JOIN platform.stock_return_credit_uses u USING(tenant_id,environment_id,company_id,movement_id)
            WHERE m.source_record_id=$1 GROUP BY d.quantity,d.amount_minor`, [sent.id])).rows[0];
        await t.test('no Price difference account: refused, and told how', async () => {
            const { lot } = await billed('2', '5', '10');
            const sent = await back(lot, '1');
            const id = await credit(sent, '1', '5');
            await strict_1.default.rejects(w.review(id, op.issueCredit), /no Price difference account yet.*Put account/u);
            await w.account('5100', 'purchase_price_variance');
            await w.review(id, op.issueCredit);
        });
        await t.test('18.00 for 4 of 10 at 5.00: the owner’s example', async () => {
            const { lot } = await billed('10', '5', '50');
            const change = await moved(async () => {
                const sent = await back(lot, '4');
                strict_1.default.match(sent.review.summary, /Send back 4 of 10 at the cost they were received at, CAD 20\.00\..*wait as "Returned, credit expected".*In stock after this: .*: 6, worth CAD 30\.00, on average CAD 5 each\./u);
                strict_1.default.deepEqual(await waits(sent), { units: '4', cents: '2000' });
                await w.agree('after the return');
                const said = await w.confirm(await credit(sent, '4', '18'), op.issueCredit);
                strict_1.default.match(said.summary, /Credits 4 of 4 sent back, booked at CAD 20\.00\. The supplier credits CAD 2\.00 less; that goes to Price difference\./u);
                strict_1.default.deepEqual(await waits(sent), { units: '0', cents: '0' });
            });
            strict_1.default.deepEqual(change, {
                inventory_asset: -2000,
                payable: 1800,
                purchase_price_variance: 200,
            }, 'the difference was booked elsewhere');
            await w.agree('after the credit');
        });
        await t.test('credited above cost: the difference is an income', async () => {
            const { lot } = await billed('4', '5', '20');
            const sent = await back(lot, '4');
            strict_1.default.deepEqual(await moved(async () => {
                const said = await w.confirm(await credit(sent, '4', '22'), op.issueCredit);
                // The credits of the cases before are named, so none is doubled.
                strict_1.default.match(said.summary, /credits CAD 2\.00 more/u);
                strict_1.default.match(said.summary, /This supplier also has credits that are not used up yet: .*CAD 18\.00/u);
            }), {
                accrued_liability: -2000,
                payable: 2200,
                purchase_price_variance: -200,
            });
            await w.agree('above cost');
        });
        await t.test('in three parts of 3.3333, and again after voids: no cent is lost', async () => {
            const { lot } = await billed('3', '3.3333', '10');
            const sent = await back(lot, '3');
            const cleared = async (id, voided = false) => (await moved(() => voided ? w.voidIt(supplier_credit_world_js_1.T.credit, id) : w.confirm(id, op.issueCredit))).accrued_liability;
            const ids = [];
            const cents = [];
            for (let i = 0; i < 3; i++) {
                const id = await credit(sent, '1', '3');
                ids.push(id);
                cents.push(await cleared(id));
            }
            strict_1.default.deepEqual(cents, [-333, -334, -333]);
            strict_1.default.deepEqual(await waits(sent), { units: '0', cents: '0' });
            // The first and the middle are voided; each gives back its own cents.
            strict_1.default.equal(await cleared(ids[0], true), 333);
            strict_1.default.equal(await cleared(ids[1], true), 334);
            strict_1.default.deepEqual(await waits(sent), { units: '2', cents: '667' });
            await w.agree('after two voids');
            // Two thirds of 10.00 are due with the first again: 6.67 less 3.33.
            strict_1.default.equal(await cleared(await credit(sent, '1', '3')), -334, 'the cents of a voided credit were lost');
            strict_1.default.equal(await cleared(await credit(sent, '1', '3')), -333);
            strict_1.default.deepEqual(await waits(sent), { units: '0', cents: '0' });
            await w.agree('credited again');
        });
        await t.test('a void is the exact mirror and the goods wait again', async () => {
            const { lot } = await billed('10', '5', '50');
            const sent = await back(lot, '4');
            const id = await credit(sent, '4', '18');
            strict_1.default.deepEqual(await moved(async () => {
                await w.confirm(id, op.issueCredit);
                await w.voidIt(supplier_credit_world_js_1.T.credit, id);
            }), {});
            strict_1.default.deepEqual(await waits(sent), { units: '4', cents: '2000' });
            await w.agree('after the void');
            await strict_1.default.rejects(w.voidIt(supplier_credit_world_js_1.T.credit, id));
            await w.confirm(await credit(sent, '4', '20'), op.issueCredit);
            strict_1.default.deepEqual(await waits(sent), { units: '0', cents: '0' });
        });
        await t.test('never more than went back, never twice', async () => {
            const { lot } = await billed('10', '5', '50');
            const sent = await back(lot, '4');
            await strict_1.default.rejects(w.review(await credit(sent, '5', '25'), op.issueCredit), /Only 4 of one return line still waits for a credit, and this credit takes 5/u, 'more was credited than went back');
            await w.confirm(await credit(sent, '3', '15'), op.issueCredit);
            await strict_1.default.rejects(w.review(await credit(sent, '2', '10'), op.issueCredit), /Only 1 of one return line still waits/u);
            await w.confirm(await credit(sent, '1', '5'), op.issueCredit);
            await strict_1.default.rejects(w.review(await credit(sent, '1', '5'), op.issueCredit), /credited or back in stock already/u);
            const twice = await w.draftCredit(supplier, sent, [
                { line: sent.line, quantity: '1', amount: '5' },
                { line: sent.line, quantity: '1', amount: '5' },
            ]);
            await strict_1.default.rejects(w.review(twice, op.issueCredit), /on this credit twice/u, 'one return line was credited twice on one credit');
        });
        await t.test('what does not fit the return is refused in words', async () => {
            const { lot } = await billed('10', '5', '50');
            const sent = await back(lot, '4');
            const other = await back((await billed('2', '5', '10')).lot, '1');
            const line = { line: sent.line, quantity: '1', amount: '5' };
            const stranger = await w.supplier('OTHER');
            const yesterday = (0, supplier_credit_world_js_1.dayOf)(new Date(Date.now() - 86_400_000));
            const cases = [
                [
                    'another supplier',
                    credit(sent, '1', '5', stranger),
                    /billed by another supplier/u,
                ],
                [
                    'another currency',
                    w.draftCredit(supplier, sent, [line], (0, supplier_credit_world_js_1.dayOf)(), 'USD'),
                    /billed in another currency/u,
                ],
                [
                    'before the goods went back',
                    w.draftCredit(supplier, sent, [line], yesterday),
                    /dated before the goods went back/u,
                ],
                [
                    'a line of another return',
                    w.draftCredit(supplier, sent, [{ ...line, line: other.line }]),
                    /line of another return/u,
                ],
                ['no quantity', credit(sent, '0', '5'), /no quantity/u],
                ['no amount', credit(sent, '1', '0'), /no amount/u],
            ];
            for (const [what, id, words] of cases)
                await strict_1.default.rejects(w.review(await id, op.issueCredit), words, what);
            const ready = await w.draftReturn(lot, [{ quantity: '1' }]);
            await strict_1.default.rejects(w.review(await credit({ id: ready.id, line: ready.lines[0] }, '1', '5'), op.issueCredit), /No credit is waiting/u, 'goods that have not gone back');
            strict_1.default.deepEqual(await waits(sent), { units: '4', cents: '2000' });
        });
        await t.test('goods not billed when they went back have no credit', async () => {
            const lot = await w.buy(supplier, await w.item('KIT-OPEN'), [
                { quantity: '2', cost: '1.335' },
            ]);
            const sent = await back(lot, '1');
            strict_1.default.match(sent.review.summary, /bill to come covers only what stays/u);
            strict_1.default.equal(await waits(sent), undefined);
            await strict_1.default.rejects(w.review(await credit(sent, '1', '1.33'), op.issueCredit), /No credit is waiting/u);
            // The rest is billed at quantity x price: 1.34.
            await w.confirm(await w.draftBill(lot, [
                { quantity: '1', price: '1.335', amount: '1.34' },
            ]), op.issueBill);
            await w.agree('billed the rest');
        });
        await t.test('a bill whose goods are gone stays; back in stock again it can be voided', async () => {
            const { lot, bill } = await billed('10', '5', '50');
            const sent = await back(lot, '4');
            const again = await w.draftAgain(sent, lot, '4');
            await strict_1.default.rejects(w.voidIt(supplier_credit_world_js_1.T.bill, bill), /Goods of this bill went back to the supplier, so the bill stays.*Only when all of them are taken in again/u, 'a bill was voided under a return');
            // BATCH-258: what the sentence says is so. A credit does not free the
            // bill, and with it entered the goods cannot come in until it is void.
            const entered = await credit(sent, '4', '20');
            await w.confirm(entered, op.issueCredit);
            await strict_1.default.rejects(w.voidIt(supplier_credit_world_js_1.T.bill, bill), /if a credit is entered for them already, void that credit first/u, 'a credit freed the bill');
            await strict_1.default.rejects(w.confirm(again, op.takeBack));
            await w.voidIt(supplier_credit_world_js_1.T.credit, entered);
            const said = await w.confirm(again, op.takeBack);
            strict_1.default.match(said.summary, /Take in again 4 of 4 at the cents they went back at, CAD 20\.00/u);
            strict_1.default.deepEqual(await waits(sent), { units: '0', cents: '0' });
            await w.agree('taken in again');
            await w.voidIt(supplier_credit_world_js_1.T.bill, bill);
            await w.agree('bill voided after all came back');
        });
        await t.test('goods come in again only as far as no credit took them', async () => {
            const { lot } = await billed('10', '5', '50');
            const sent = await back(lot, '4');
            await w.confirm(await credit(sent, '3', '15'), op.issueCredit);
            await strict_1.default.rejects(w.review(await w.draftAgain(sent, lot, '2'), op.takeBack), /Only 1 of this line is still waiting for the supplier's credit, not 2/u);
            strict_1.default.deepEqual(await moved(async () => w.confirm(await w.draftAgain(sent, lot, '1'), op.takeBack)), { accrued_liability: -500, inventory_asset: 500 });
            strict_1.default.deepEqual(await waits(sent), { units: '0', cents: '0' });
            await w.agree('one came in again');
            const open = await w.buy(supplier, await w.item('KIT-NB'), [
                { quantity: '2', cost: '5' },
            ]);
            const unbilled = await back(open, '1');
            await strict_1.default.rejects(w.review(await w.draftAgain(unbilled, open, '1'), op.takeBack), /new arrival|credited or back in stock already/u);
        });
        await t.test('the order opens again by what went back, and closes by what came in', async () => {
            const { lot } = await billed('10', '5', '50');
            const left = async () => (await w.pool.query(`SELECT trim_scale(10-sum(quantity))::text AS left FROM platform.progress_allocations WHERE source_line_id=$1`, [lot.orderLines[0]])).rows[0].left;
            strict_1.default.equal(await left(), '0');
            const sent = await back(lot, '4');
            strict_1.default.equal(await left(), '4');
            await w.confirm(await w.draftAgain(sent, lot, '1'), op.takeBack);
            strict_1.default.equal(await left(), '3');
            const wrong = (await billed('2', '5', '10')).lot;
            const mixed = await w.draftReturn(wrong, [
                { quantity: '1', orderLine: lot.orderLines[0] },
            ]);
            await strict_1.default.rejects(w.confirm(mixed.id, op.sendBack), /another order line than its goods arrived for/u);
        });
        await t.test('at the same moment: two credits, a return and a void', async () => {
            const { lot } = await billed('10', '5', '50');
            const sent = await back(lot, '4');
            const ids = [
                await credit(sent, '4', '20'),
                await credit(sent, '4', '20'),
            ];
            const reviews = await Promise.all(ids.map((id) => w.review(id, op.issueCredit)));
            const both = await Promise.allSettled(reviews.map((r) => w.post(r, op.issueCredit)));
            strict_1.default.deepEqual(both.map((r) => r.status).sort(), [
                'fulfilled',
                'rejected',
            ]);
            strict_1.default.deepEqual(await waits(sent), { units: '0', cents: '0' });
            await w.agree('two credits at once');
            const next = await billed('10', '5', '50');
            const more = await w.draftReturn(next.lot, [{ quantity: '4' }]);
            const ret = await w.review(more.id, op.sendBack);
            const race = await Promise.allSettled([
                w.post(ret, op.sendBack),
                w.voidIt(supplier_credit_world_js_1.T.bill, next.bill),
            ]);
            strict_1.default.deepEqual(race.map((r) => r.status).sort(), [
                'fulfilled',
                'rejected',
            ]);
            await w.agree('a return and a void at once');
        });
        await t.test('billed while the return was looked at: review again', async () => {
            const lot = await w.buy(supplier, await w.item('KIT-RACE'), [
                { quantity: '10', cost: '5' },
            ]);
            const sent = await w.draftReturn(lot, [{ quantity: '4' }]);
            const looked = await w.review(sent.id, op.sendBack);
            strict_1.default.match(looked.review.summary, /has not billed these goods/u);
            await w.confirm(await w.draftBill(lot, [
                { quantity: '10', price: '5', amount: '50' },
            ]), op.issueBill);
            await strict_1.default.rejects(w.post(looked, op.sendBack), /[Rr]eview/u);
            strict_1.default.match((await w.confirm(sent.id, op.sendBack)).summary, /has billed these goods/u);
            await w.agree('billed in between');
        });
    });
});
