"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.supplierTaxClicks = supplierTaxClicks;
/**
 * SALES-TAX-T7A: what the owner clicks in `supplier-tax-clicks.test.ts`. Every
 * press is found by the words a person reads; what the database holds is only
 * read. The rates and the accounts of the taxes are entered as a fixture (the
 * page for them is SALES-TAX-T2's), and so are the order and the arrival.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const agent_world_js_1 = require("../agent/agent-world.js");
const owner_clicks_js_1 = require("./owner-clicks.js");
const supplier_credit_world_js_1 = require("./supplier-credit-world.js");
const supplier_tax_world_js_1 = require("./supplier-tax-world.js");
const NS = 'northstar.app:';
async function supplierTaxClicks(t, page, baseUrl, w) {
    const o = (0, owner_clicks_js_1.ownerClicks)(page, baseUrl);
    /** A button of the change, by its words, when the page that has it is there. */
    const step = (name) => page.locator('main').getByRole('button', { name, exact: true }).first();
    const customize = () => page.goto(new URL('/?customize=', baseUrl).href);
    const goLive = async () => {
        await step('Approve').click();
        await step('Activate now').click();
        await page.getByText('The change is live').first().waitFor();
    };
    const surface = (name, parameters = {}) => o.visit(`${baseUrl}/?${new URLSearchParams({ surface: `${NS}surface.${name}`, ...parameters }).toString()}`);
    await t.test('tax goes on supplier bills and their credits, with a limit the owner types', async () => {
        await customize();
        const form = page.locator('form[data-sales-tax-form]', {
            hasText: 'Sales tax on Supplier bills',
        });
        strict_1.default.match(await form.innerText(), /Turned on in the same change: Supplier credit\. A credit gives back the tax its bill was issued with/u);
        const limit = form.getByLabel(/may differ from ours by at most/u);
        strict_1.default.equal(await limit.inputValue(), '', 'a limit was suggested');
        await limit.fill('2');
        await form.getByRole('button', { name: 'Preview change' }).click();
        await step('Approve').waitFor();
        const review = await o.text();
        for (const sentence of [
            /“Supplier credit” takes back goods of these bills, so it is turned on in the same change/u,
            /only a tax claimed back in full can be on such a bill/u,
            /differs from the platform's by at most 2 cents/u,
        ])
            strict_1.default.match(review, sentence);
        await goLive();
    });
    await t.test('the journal gets its two tax fields', async () => {
        await customize();
        const form = page.locator('form', { hasText: 'Tax on journal lines' });
        await form.getByRole('button', { name: 'Continue' }).click();
        await step('Draft change').click();
        await step('Approve').waitFor();
        strict_1.default.match(await o.text(), /Tax is/u);
        await goLive();
    });
    const taxes = await (0, supplier_tax_world_js_1.supplierTaxes)(w.pool, w.keys);
    await taxes.account('1300', [supplier_tax_world_js_1.TAX_A]);
    await w.account('1000', 'cash');
    await t.test('the bill prints 5.01: typed, read and issued as printed', async () => {
        const supplier = await w.supplier('ACME');
        const lot = await w.buy(supplier, await w.item('KIT'), [
            { quantity: '10', cost: '5' },
        ]);
        const bill = await w.draftBill(lot, [
            { quantity: '10', price: '5', amount: '50', code: 'ONLY-A' },
        ]);
        const type = async (printed) => {
            await surface(`${supplier_credit_world_js_1.T.bill}_detail`, {
                record: bill,
                [`${NS}parameter.${supplier_credit_world_js_1.T.bill}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
            });
            await o.press('Edit');
            await o.fill('Tax as printed', printed);
            await o.press('Save draft');
            await o.press('Issue');
        };
        await type('Tax A 5.03');
        strict_1.default.match(await o.text(), /“Tax A”: 5\.03 is typed as printed and our own figure is 5\.00\. They may differ by at most 0\.02\./u);
        await type('Tax A 5.01');
        const review = await o.text();
        strict_1.default.match(review, /Tax A is CAD 5\.01 as printed; our own figure is 5\.00\./u);
        strict_1.default.match(review, /55\.01/u);
        await o.press('Confirm Issue');
        strict_1.default.match(await o.text(), /Issue complete\./u);
        strict_1.default.deepEqual(await taxes.entries(bill), [
            ['issue', '1300 tax-a D 501', '2000 C 5501', '2100 D 5000'],
        ]);
        await w.agree('the clicked bill');
    });
    await t.test('a payment of tax A is posted by hand', async () => {
        await surface('bookkeeping_draft_list');
        await o.press('New');
        await o.fill('Currency (CAD, USD, EUR)', 'CAD');
        await o.fill('Date', '2026-03-20');
        await page.locator('main').getByText('Add line', { exact: true }).click();
        for (const [i, account, side] of [
            [1, '1300', 'Debit'],
            [2, '1000', 'Credit'],
        ]) {
            await o.fill(`Line ${String(i)} account code`, account);
            await o.fill(`Line ${String(i)} side`, side);
            await o.fill(`Line ${String(i)} amount`, '2');
        }
        await o.press('Save draft');
        const journal = o.address();
        const post = async () => {
            await o.press('Mark ready');
            await o.press('Post');
            await o.press('Confirm Post');
            return o.text();
        };
        strict_1.default.match(await post(), /Not posted.*is the account of a sales tax\. On that line fill in Tax and Tax is/u);
        await o.visit(journal);
        await o.press('Reopen');
        await o.press('Edit');
        await o.fill('Line 1 tax', 'Tax A');
        await o.fill('Line 1 tax is', 'Payment');
        await o.press('Save draft');
        strict_1.default.match(await post(), /Post complete\./u);
        const { rows } = await w.pool.query(`SELECT concat_ws(' ',l.qualifier,l.side,l.amount,h.tax_use) AS row FROM platform.ledger_hand_tax_lines h
         JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id,line_number)`);
        strict_1.default.deepEqual(rows.map(({ row }) => row), ['tax-a D 200 payment']);
    });
}
