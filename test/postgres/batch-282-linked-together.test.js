"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-631 (estimate 90 s)
/**
 * BATCH-282, INTERCO-REPORT-1 with INTERCO-BILL-1: an invoice of one of your own
 * companies to another and the bill made from it stand on receivable and on
 * payable. Put together they are taken out, once, as far as both sides have
 * them open: 314.00 is 0.00 and 0.00. A draft bill is no bill yet, so 314.00
 * stays owed. What cannot be read or proved reads "not taken out". A credit that
 * stands but is not on its paper yet lowers what is taken out just the same.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const own_company_bills_world_js_1 = require("../helpers/own-company-bills-world.js");
(0, node_test_1.default)('BATCH-282: linked papers of two own companies, put together', { timeout: 900_000 }, async (t) => (0, own_company_bills_world_js_1.withOwnBills)('linked-together', async (w) => {
    const customer = await w.supplier('Quayside');
    const supplier = await w.supplier('Harbour Repairs');
    await w.nameThem(w.shop, customer, null);
    await w.nameThem(w.rental, null, supplier);
    const year = (0, own_company_bills_world_js_1.today)().slice(0, 4);
    /** Receivable and payable: each company, between, and together. */
    const read = async () => {
        const answer = await w.as((view) => w.app.runtime.companiesTogether.read(view, {
            companies: [w.shop, w.rental],
            from: `${year}-01-01`,
            // Its end has not come yet, as with any report of a running year.
            through: `${year}-12-31`,
        }));
        strict_1.default.ok(answer.kind === 'together', JSON.stringify(answer));
        strict_1.default.ok(answer.balance.balanced, 'the sheet does not balance');
        const line = (code) => {
            const found = answer.balance.lines.find((one) => one.code === code);
            return found
                ? [...found.companies, found.between, found.together]
                : null;
        };
        return {
            receivable: line('1100'),
            payable: line('2000'),
            linked: answer.linked,
        };
    };
    const pair = { seller: w.shop, buyer: w.rental };
    const invoice = await w.invoiceTo(customer);
    w.drafted(await w.confirm(invoice.recordId, await w.review(invoice.recordId)));
    const bill = (await w.bills()).at(-1).id;
    await t.test('a draft bill: 314.00 stays owed', async () => {
        strict_1.default.deepEqual(await read(), {
            receivable: ['314.00', '0.00', '0.00', '314.00'],
            payable: null,
            linked: [
                {
                    ...pair,
                    owedToSeller: '314.00',
                    owedByBuyer: '0.00',
                    difference: '314.00',
                    taken: '0.00',
                },
            ],
        });
    });
    await w.issue(own_company_bills_world_js_1.BILL, bill, undefined, w.rental);
    const issued = {
        receivable: ['314.00', '0.00', '-314.00', '0.00'],
        payable: ['0.00', '314.00', '-314.00', '0.00'],
        linked: [
            {
                ...pair,
                owedToSeller: '314.00',
                owedByBuyer: '314.00',
                difference: null,
                taken: '314.00',
            },
        ],
    };
    await t.test('invoiced and billed: 0.00 and 0.00', async () => {
        strict_1.default.deepEqual(await read(), issued, 'an invoice and its bill stand twice');
    });
    await t.test('who may not open the bills: not taken out, never 0.00', async () => {
        await w.without(w.id('permission', `${own_company_bills_world_js_1.BILL}_read`), async () => strict_1.default.deepEqual(await read(), {
            receivable: ['314.00', '0.00', '0.00', '314.00'],
            payable: ['0.00', '314.00', '0.00', '314.00'],
            linked: [{ ...pair, taken: null, why: 'unread' }],
        }, 'papers that were not read were taken for nothing'));
        strict_1.default.deepEqual(await read(), issued);
    });
    await t.test('a credit of 14.00 on one side, then on both, and only then put on the papers: what a stranger owes stays', async () => {
        await w.invoiceTo(await w.supplier('A stranger'));
        const said = (to, by, difference, payable) => ({
            receivable: ['614.00', '0.00', '-300.00', '314.00'],
            payable: ['0.00', payable, '-300.00', difference ?? '0.00'],
            linked: [
                {
                    ...pair,
                    owedToSeller: to,
                    owedByBuyer: by,
                    difference,
                    taken: '300.00',
                },
            ],
        });
        const one = said('300.00', '314.00', '14.00', '314.00');
        const both = said('300.00', '300.00', null, '300.00');
        const loose = 'money of a stranger was taken out';
        const credit = await w.creditOf(customer, invoice, '14');
        strict_1.default.deepEqual(await read(), one, loose);
        const theirs = await w.paper(own_company_bills_world_js_1.BILL_CREDIT, w.rental, { supplier }, [
            { item: 'Parts sent back', amount: '14' },
        ]);
        strict_1.default.deepEqual(await read(), both, loose);
        await w.use(own_company_bills_world_js_1.CREDIT, credit.recordId, w.shop, '14', invoice.recordId);
        strict_1.default.deepEqual(await read(), both);
        await w.use(own_company_bills_world_js_1.BILL_CREDIT, theirs.recordId, w.rental, '14', bill);
        strict_1.default.deepEqual(await read(), both);
    });
}));
