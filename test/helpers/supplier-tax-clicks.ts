/**
 * SALES-TAX-T7A: what the owner clicks in `supplier-tax-clicks.test.ts`. Every
 * press is found by the words a person reads; what the database holds is only
 * read. The rates and the accounts of the taxes are entered as a fixture (the
 * page for them is SALES-TAX-T2's), and so are the order and the arrival.
 */
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import type { Page } from '@playwright/test';

import { COMPANY } from '../agent/agent-world.js';
import { T, type CreditWorld } from './supplier-credit-world.js';
import { supplierTaxes, TAX_A } from './supplier-tax-world.js';

const NS = 'northstar.app:';

export async function supplierTaxClicks(
  t: TestContext,
  page: Page,
  baseUrl: string,
  w: CreditWorld,
) {
  const said = async () =>
    (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
  const press = async (name: string | RegExp) => {
    await page
      .locator('main')
      .getByRole('button', { name, exact: typeof name === 'string' })
      .first()
      .click();
    await page.waitForLoadState('load');
  };
  const customize = () => page.goto(new URL('/?customize=', baseUrl).href);
  const goLive = async () => {
    await press('Approve');
    await press('Activate now');
    assert.match(await said(), /live/iu);
  };
  const record = (type: string, id: string) => {
    const url = new URL('/', baseUrl);
    url.searchParams.set('surface', `${NS}surface.${type}_detail`);
    url.searchParams.set('record', id);
    url.searchParams.set(
      `${NS}parameter.${type}_get_legal_entity_scope`,
      COMPANY,
    );
    return page.goto(url.href);
  };

  await t.test(
    'tax goes on supplier bills and their credits, with a limit the owner types',
    async () => {
      await customize();
      const form = page.locator('form[data-sales-tax-form]', {
        hasText: 'Sales tax on Supplier bills',
      });
      assert.match(
        await form.innerText(),
        /Turned on in the same change: Supplier credit\. A credit gives back the tax its bill was issued with/u,
      );
      const limit = form.getByLabel(/may differ from ours by at most/u);
      assert.equal(await limit.inputValue(), '', 'a limit was suggested');
      await limit.fill('2');
      await form.getByRole('button', { name: 'Preview change' }).click();
      await page.waitForLoadState('load');
      const review = await said();
      for (const sentence of [
        /“Supplier credit” takes back goods of these bills, so it is turned on in the same change/u,
        /only a tax claimed back in full can be on such a bill/u,
        /differs from the platform's by at most 2 cents/u,
      ])
        assert.match(review, sentence);
      await goLive();
    },
  );

  await t.test('the journal gets its two tax fields', async () => {
    await customize();
    const form = page.locator('form', { hasText: 'Tax on journal lines' });
    await form.getByRole('button', { name: 'Continue' }).click();
    await page.waitForLoadState('load');
    await press('Draft change');
    assert.match(await said(), /Tax is/u);
    await goLive();
  });

  const taxes = await supplierTaxes(w.pool, w.keys as [string, string, string]);
  await taxes.account('1300', [TAX_A]);
  await w.account('1000', 'cash');

  await t.test(
    'the bill prints 5.01: typed, read and issued as printed',
    async () => {
      const supplier = await w.supplier('ACME');
      const lot = await w.buy(supplier, await w.item('KIT'), [
        { quantity: '10', cost: '5' },
      ]);
      const bill = await w.draftBill(lot, [
        { quantity: '10', price: '5', amount: '50', code: 'ONLY-A' },
      ]);
      const type = async (printed: string) => {
        await record(T.bill, bill);
        await page.locator('main').getByText('Edit', { exact: true }).click();
        await page.getByLabel('Tax as printed').fill(printed);
        await press('Save draft');
        await record(T.bill, bill);
        await press('Issue');
      };
      await type('Tax A 5.03');
      assert.match(
        await said(),
        /“Tax A”: 5\.03 is typed as printed and our own figure is 5\.00\. They may differ by at most 0\.02\./u,
      );
      await type('Tax A 5.01');
      const review = await said();
      assert.match(
        review,
        /Tax A is CAD 5\.01 as printed; our own figure is 5\.00\./u,
      );
      assert.match(review, /55\.01/u);
      await press('Confirm Issue');
      assert.match(await said(), /Issue complete\./u);
      assert.deepEqual(await taxes.entries(bill), [
        ['issue', '1300 tax-a D 501', '2000 C 5501', '2100 D 5000'],
      ]);
      await w.agree('the clicked bill');
    },
  );

  await t.test('a payment of tax A is posted by hand', async () => {
    const url = new URL('/', baseUrl);
    url.searchParams.set('surface', `${NS}surface.bookkeeping_draft_form`);
    await page.goto(url.href);
    const line = async (
      n: number,
      account: string,
      side: string,
      amount: string,
    ) => {
      await page.getByLabel(`Line ${String(n)} account code`).fill(account);
      await page
        .getByLabel(`Line ${String(n)} side`)
        .selectOption({ label: side });
      await page.getByLabel(`Line ${String(n)} amount`).fill(amount);
    };
    await page.getByLabel(/^Currency/u).fill('CAD');
    await page.getByLabel('Date', { exact: true }).fill('2026-03-20');
    await line(1, '1300', 'Debit', '2');
    await line(2, '1000', 'Credit', '2');
    await press('Save draft');
    const post = async () => {
      await press('Mark ready');
      await press('Post');
      const confirm = page
        .locator('main')
        .getByRole('button', { name: 'Confirm Post', exact: true });
      if (await confirm.count()) await press('Confirm Post');
    };
    await post();
    assert.match(
      await said(),
      /is the account of a sales tax\. On that line fill in Tax and Tax is/u,
    );
    await page.goBack();
    await press('Reopen');
    await page.locator('main').getByText('Edit', { exact: true }).click();
    await page.getByLabel('Line 1 tax', { exact: true }).fill('Tax A');
    await page
      .getByLabel('Line 1 tax is', { exact: true })
      .selectOption({ label: 'Payment' });
    await press('Save draft');
    await post();
    const { rows } = await w.pool.query<{ row: string }>(
      `SELECT concat_ws(' ',l.qualifier,l.side,l.amount,h.tax_use) AS row FROM platform.ledger_hand_tax_lines h
         JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id,line_number)`,
    );
    assert.deepEqual(
      rows.map(({ row }) => row),
      ['tax-a D 200 payment'],
    );
  });
}
