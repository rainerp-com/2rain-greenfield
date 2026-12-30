"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-587 (estimate 105 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const job_months_world_js_1 = require("../helpers/job-months-world.js");
const ledger_cost_object_fixture_js_1 = require("../helpers/ledger-cost-object-fixture.js");
const result_marks_world_js_1 = require("../helpers/result-marks-world.js");
// SHOP-RESULT-1A: a journal by hand is where a person CHOOSES a shop, so it is
// asked for as before; and the months of an invoice with their credit note.
(0, node_test_1.default)('a journal takes the shop of its line, else its own, and asks for it', { timeout: 1_200_000 }, async (t) => {
    await (0, result_marks_world_js_1.withResultMarks)('result-marks-journal', 'months', async (w) => {
        const accounts = async (owner) => {
            for (const [code, kind] of [
                ['1000', 'cash'],
                ['6000', 'expense'],
            ])
                await w.pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...w.scope, owner, code, `northstar.ledger:role.${kind}`]);
        };
        await t.test('line before journal, a job beside it, and the balance line free', async () => {
            const owner = await w.company();
            await accounts(owner);
            const North = await w.shop(owner, 'North');
            const South = await w.shop(owner, 'South');
            const J = await w.job(owner, 'Repair 17');
            const rent = await w.journal(owner, [
                ['6000', 'debit', '200', { [ledger_cost_object_fixture_js_1.UNIT_LINK]: J }],
                ['6000', 'debit', '100', { [result_marks_world_js_1.JOURNAL_LINE_SHOP]: South }],
                ['1000', 'credit', '300'],
            ], { [result_marks_world_js_1.JOURNAL_SHOP]: North });
            const review = await rent.post();
            strict_1.default.deepEqual(review.columns.slice(3), ['Cost object', 'Shop']);
            strict_1.default.deepEqual(review.rows.map((row) => row.slice(3)), [
                ['Repair 17', 'North'],
                ['Unassigned', 'South'],
                ['', ''],
            ], 'the review does not show the shop of each line');
            strict_1.default.deepEqual(await w.byShop(owner, { North, South }), { North: 20_000, South: 10_000 }, 'a line of the journal is on the wrong shop');
        });
        await t.test('a shop on a balance line, an archived one, one not to be read and one of another company are refused in words', async () => {
            const owner = await w.company();
            const other = await w.company();
            await accounts(owner);
            const North = await w.shop(owner, 'North');
            const draft = (own, cash = {}) => w.journal(owner, [
                ['6000', 'debit', '30', own],
                ['1000', 'credit', '30', cash],
            ]);
            const named = { [result_marks_world_js_1.JOURNAL_LINE_SHOP]: North };
            strict_1.default.match(await w.said((await draft({}, named)).post()), /its account is neither income nor cost/u, 'a mark on the cash line was not refused in words');
            const waits = await draft(named);
            const words = /archived, that you may not read, or that is not in this company/u;
            await w.setShopArchived(North, true);
            strict_1.default.match(await w.said(waits.post()), words, 'a chosen shop that is archived was taken');
            await w.setShopArchived(North, false);
            await w.withoutShopRead(async () => {
                strict_1.default.match(await w.said(waits.post()), words, 'a chosen shop this person may not read was taken');
            });
            const foreign = await w.shop(other, 'Elsewhere');
            // The link itself carries the company, so nobody can even save it.
            await strict_1.default.rejects(draft({ [result_marks_world_js_1.JOURNAL_LINE_SHOP]: foreign }));
            strict_1.default.deepEqual(await w.byShop(owner, { North }), {});
            await waits.post();
            strict_1.default.deepEqual(await w.byShop(owner, { North }), { North: 3_000 });
        });
        await t.test('a chosen shop goes together with a plain edit of it, and is tried again beside a full one', async () => {
            const owner = await w.company();
            await accounts(owner);
            const North = await w.shop(owner, 'North');
            const draft = () => w.journal(owner, [
                ['6000', 'debit', '10', { [result_marks_world_js_1.JOURNAL_LINE_SHOP]: North }],
                ['1000', 'credit', '10'],
            ]);
            const [first, second] = [await draft(), await draft()];
            const editor = await w.pool.connect();
            const beside = async (lock, work) => {
                await editor.query('BEGIN');
                await editor.query(`SELECT FROM ${w.table} WHERE record_id=$1 FOR ${lock}`, [North]);
                await work().finally(() => editor.query('ROLLBACK'));
            };
            try {
                await beside('NO KEY UPDATE', async () => {
                    strict_1.default.equal(await w.said(first.post()), 'admitted', 'a plain edit of the shop stopped a journal');
                });
                await beside('UPDATE', async () => {
                    await strict_1.default.rejects(second.post());
                });
            }
            finally {
                editor.release();
            }
            await second.post();
            strict_1.default.deepEqual(await w.byShop(owner, { North }), { North: 2_000 });
        });
        await t.test('months of income for North, and a credit note for the same shop only', async () => {
            const owner = await w.company();
            const North = await w.shop(owner, 'North');
            const South = await w.shop(owner, 'South');
            const J = await w.job(owner, 'Hire 12');
            const sold = await w.document('fee_note', owner, '2025-01-01', [{ amount: '900', from: '2025-01-01', months: 3 }], undefined, undefined, { [result_marks_world_js_1.BILL_SHOP]: North });
            await sold.issue('900');
            const credit = (shop) => w.document('credit_note', owner, '2025-01-01', [{ amount: '300' }], sold.recordId, undefined, shop ? { [result_marks_world_js_1.CREDIT_SHOP]: shop } : {});
            for (const wrong of [South, undefined])
                strict_1.default.match(await w.said((await credit(wrong)).issue('300')), /do not all name that same one/u, 'a credit for another shop was taken off the months of North');
            await (await credit(North)).issue('300');
            await w.runAll(owner, 3);
            strict_1.default.deepEqual(await w.byShop(owner, { North, South }), { North: -60_000 }, 'North does not hold 900.00 less the credit of 300.00');
            // One line with a job and a shop, one with the shop alone: two legs.
            const both = await w.document('fee_note', owner, '2025-04-01', [
                { amount: '30', from: '2025-04-01', months: 1, job: J },
                { amount: '60', from: '2025-04-01', months: 1 },
            ], undefined, undefined, { [result_marks_world_js_1.BILL_SHOP]: North });
            await both.issue('90');
            const month = await w.press(job_months_world_js_1.RUN, owner);
            strict_1.default.deepEqual(month.rows.map((row) => [
                row[0].replace(/ northstar\S*?(?=,|$)/u, ''),
                row[2],
            ]), [
                ['2400', ''],
                ['4000, for North', '6000'],
                ['4000, for Hire 12, for North', '3000'],
            ], 'a month does not keep a job and a shop together');
            strict_1.default.deepEqual(await w.byShop(owner, { North }), {
                North: -69_000,
            });
        });
    });
});
