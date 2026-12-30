"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-656 (estimate 300 s)
/**
 * BATCH-276: how often a hire is billed (RHYTHM-CUSTOMER-1) beside an exchange
 * that asks for a reason (EXCHANGE-ASKS-1) and beside a credit that lowers the
 * account of each line (CREDIT-LINE-ACCOUNT-1). 90.00 a day, 330.00 a week,
 * 840.00 for 28 days: 1 June to 1 August is 2,010.00. Hires are a test case
 * only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const batch_276_rhythm_steps_js_1 = require("../helpers/batch-276-rhythm-steps.js");
const credit_frees_world_js_1 = require("../helpers/credit-frees-world.js");
const proof_hire_price_js_1 = require("../helpers/proof-hire-price.js");
const proof_hire_designs_js_1 = require("../helpers/proof-hire-designs.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const rhythm_hires_js_1 = require("../helpers/rhythm-hires.js");
const [START, END] = ['2027-06-01T00:00', '2027-08-01T00:00'];
const CREDIT = 'custom_hire_credit';
const company = async (w) => {
    await w.books();
    await (0, rhythm_hires_js_1.historyOnTheClock)(w);
    await w.clock('2027-05-01T09:00');
    return (0, proof_hire_price_js_1.hires)(w);
};
(0, node_test_1.default)('exchanged for a reason and exchanged back, a hire is billed as its customer says: 2,010.00', { timeout: 1_200_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('batch-276-exchange-rhythm', batch_276_rhythm_steps_js_1.REASON_STEPS, async (w) => {
        const h = await company(w);
        await h.priced(rhythm_hires_js_1.HIRE, await w.party('Prices'), proof_hire_designs_js_1.STANDARD);
        const run = async (name, rhythm, bills, exchanged) => {
            await w.clock('2027-05-01T09:00');
            const who = await w.party(name);
            await (0, rhythm_hires_js_1.says)(w, 'party', who, rhythm);
            await w.clock('2027-05-20T09:00');
            const first = await h.pump(`${name} 1`);
            const second = await h.pump(`${name} 2`);
            const one = await h.hire(rhythm_hires_js_1.HIRE, who, START, END, first);
            await one.book();
            await one.out();
            if (exchanged) {
                await one.exchange('2027-06-10T09:00', second);
                await one.exchange('2027-06-20T09:00', first);
            }
            for (const [moment, stand] of bills) {
                if (moment === END)
                    await one.back(END);
                else
                    await w.clock(moment);
                await h.billed(one, stand, `${name} at ${moment}`);
                if (moment !== END)
                    await one.issue(moment.slice(0, 10));
            }
            await h.billed(one, bills.at(-1)[1], 'nothing more to bill');
            return one;
        };
        for (const [name, rhythm, bills] of [
            [
                'Cedar',
                { days: 28 },
                [
                    ['2027-06-29T00:00', ['840.00']],
                    ['2027-07-27T00:00', ['840.00', '840.00']],
                    [END, ['840.00', '840.00', '330.00']],
                ],
            ],
            [
                'Birch',
                { day: 31 },
                [
                    ['2027-07-01T00:00', ['1020.00']],
                    [END, ['1020.00', '990.00']],
                ],
            ],
        ])
            for (const exchanged of [false, true])
                await t.test(`${name}, ${exchanged ? 'exchanged and back' : 'one pump all along'}: ${bills.at(-1)[1].join(' + ')} = 2,010.00`, async () => {
                    const one = await run(`${name}${exchanged ? ' two' : ' one'}`, rhythm, bills, exchanged);
                    const amounts = (await one.amounts()).map(Number);
                    strict_1.default.equal(amounts.reduce((sum, amount) => sum + amount, 0), 2010);
                });
    });
});
(0, node_test_1.default)('one line of a hire bill on two accounts credited whole, billed again in another rhythm: each account to the cent', { timeout: 1_200_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('batch-276-credit-rhythm', batch_276_rhythm_steps_js_1.TWO_ACCOUNT_STEPS, async (w) => {
        const h = await company(w);
        const cedar = await w.party('Cedar');
        await (0, rhythm_hires_js_1.says)(w, 'party', cedar, { days: 28 });
        await h.priced(rhythm_hires_js_1.HIRE, cedar, proof_hire_designs_js_1.STANDARD);
        const holder = await h.hire(rhythm_hires_js_1.HIRE, cedar, '2026-05-01T09:00', '2026-05-02T09:00');
        await w.publish(rhythm_hires_js_1.HIRE.local, holder.id, 'Delivery', { price: '120.55' });
        const { issued } = (0, credit_frees_world_js_1.answering)(w.app.runtime, CREDIT);
        /** What stands on each account of the books, credits less debits. */
        const books = async () => Object.fromEntries((await w.pool.query(`SELECT a.account_code AS code,
                        sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END)::text AS cents
                   FROM platform.ledger_lines l
                   JOIN platform.ledger_accounts a
                     USING (tenant_id,environment_id,company_id,account_id)
                  GROUP BY 1 HAVING sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END) <> 0
                  ORDER BY 1`)).rows.map(({ code, cents }) => [code, cents]));
        const stands = async (one, expected) => {
            strict_1.default.equal(await one.generate(), 'succeeded');
            strict_1.default.deepEqual((await one.amounts()).sort(), [...expected].sort());
        };
        await w.clock('2027-05-20T09:00');
        const one = await h.hire(rhythm_hires_js_1.HIRE, cedar, START, END);
        await one.book();
        await one.out();
        await w.clock('2027-06-29T00:00');
        await stands(one, ['120.55', '840.00']);
        await one.issue('2027-06-28');
        await t.test('billed: 840.00 on 4000 and 120.55 on 4500', async () => {
            strict_1.default.deepEqual(await books(), {
                '1100': '-96055',
                '4000': '84000',
                '4500': '12055',
            });
        });
        await t.test('the time credited whole: 4000 is empty, 4500 stays', async () => {
            await w.clock('2027-06-30T09:00');
            const time = (await w.charges(one.id)).find((c) => c.cents === '84000');
            const id = await w.create(CREDIT, { name: 'Wrong', currency: 'CAD', document_date: '2027-06-30' }, { customer: cedar, invoice: time.invoice });
            await w.create(`${CREDIT}_lines`, { line_number: '1', amount: '840' }, { parent: id, invoice_line: time.line });
            await issued(id, 'bill');
            strict_1.default.deepEqual(await books(), {
                '1100': '-12055',
                '4500': '12055',
            });
        });
        await t.test('billed again by the month: 1,020.00 and 990.00 on 4000, 120.55 on 4500', async () => {
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, one.id, { day: 31 });
            await w.clock('2027-07-01T00:00');
            await stands(one, ['120.55', '1020.00']);
            await one.issue('2027-06-30');
            strict_1.default.deepEqual(await books(), {
                '1100': '-114055',
                '4000': '102000',
                '4500': '12055',
            });
            await one.back(END);
            await stands(one, ['120.55', '1020.00', '990.00']);
            await one.issue('2027-07-31');
            await stands(one, ['120.55', '1020.00', '990.00']);
            strict_1.default.deepEqual(await books(), {
                '1100': '-213055',
                '4000': '201000',
                '4500': '12055',
            });
        });
    });
});
