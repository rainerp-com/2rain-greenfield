/**
 * MONEY-TO-BANK-1: the clicks of money in the configured company, with both
 * cash accounts of the starter chart in use, so a person has to say which one
 * money leaves or enters.
 */
import assert from 'node:assert/strict';
import type { Page } from '@playwright/test';

import { calledAct } from './books-act-press.js';
import { companyToday, reviewAct, sayYes } from './owner-clicks-journey.js';
import type { OwnerClicks } from './owner-clicks.js';
import { issue, ownList } from './three-in-one.js';

export const BANK = '1010 Bank';
export const CASH_ON_HAND = '1000 Cash on hand';

/** The page after Issue asks for the account; pick one, then the review. */
export async function pickAccount(o: OwnerClicks, page: Page, account: string) {
  assert.match(
    await o.text(),
    /This company has more than one cash account\./u,
    'the money moved without asking which account',
  );
  assert.deepEqual(
    (await page.locator('.choice-list label').allInnerTexts()).map((one) =>
      one.trim(),
    ),
    [CASH_ON_HAND, BANK],
  );
  assert.equal(
    await page.locator('.choice-list input:checked').count(),
    0,
    'an account was chosen for the person',
  );
  await page.getByLabel(account, { exact: true }).check();
  await o.press('Review');
  const { rows } = await o.preview();
  await o.press('Confirm Issue');
  assert.match(await o.text(), /Issue complete\./u);
  return rows.map((row) => [row[0], row.at(-2), row.at(-1)]);
}

async function openCompany(o: OwnerClicks) {
  await o.sidebar('Companies');
  await o.open('DEFAULT');
}

/** The deposit form: what it says waits, and each payment it offers. */
export async function depositPage(o: OwnerClicks, page: Page) {
  await openCompany(o);
  await o.press(calledAct('depositReceipts'));
  await o.heading();
  return {
    says: (
      await page.locator('[data-step-ask] .form-field__hint').innerText()
    ).trim(),
    offers: (
      await page
        .locator('[data-step-ticks] input[type=checkbox]')
        .evaluateAll((boxes) =>
          boxes.map((box) => box.getAttribute('aria-label') ?? ''),
        )
    ).map((one) => one.trim()),
  };
}

/** Tick, choose the account, type the slip's total and review. */
export async function reviewDepositOf(
  o: OwnerClicks,
  payments: readonly string[],
  total: string,
) {
  for (const payment of payments) await o.tick(payment);
  return reviewAct(
    o,
    'Deposit receipts',
    {
      'Deposit date (YYYY-MM-DD)': companyToday(),
      'Bank account code': BANK,
      'Deposit total you expect': total,
    },
    true,
  );
}

/** The same, confirmed. */
export async function depositPayments(
  o: OwnerClicks,
  payments: readonly string[],
  total: string,
) {
  const reviewed = await reviewDepositOf(o, payments, total);
  assert.match(await sayYes(o, 'Deposit receipts'), /Done: /u);
  return reviewed;
}

/** Undo the one deposit that starts with `entry`, from the list offered. */
export async function voidDeposit(o: OwnerClicks, page: Page) {
  await openCompany(o);
  await o.press(calledAct('voidDeposit'));
  await o.heading();
  const offered = (
    await page
      .locator('select')
      .filter({ hasText: 'Entry' })
      .locator('option')
      .allInnerTexts()
  ).slice(1);
  assert.equal(offered.length, 1, 'one deposit can be undone');
  const reviewed = await reviewAct(
    o,
    'Void deposit',
    {
      'Deposit journal entry number': offered[0]!.trim(),
      'Void date (YYYY-MM-DD, on or after the deposit)': companyToday(),
      Reason: 'Wrong slip',
    },
    true,
  );
  assert.match(await sayYes(o, 'Void deposit'), /Done: /u);
  return reviewed;
}

/** Use a payment on one more bill; the page then shows all of it in use. */
export async function applyMore(
  o: OwnerClicks,
  document: string,
  amount: string,
  appliedInAll: string,
) {
  await o.press('Show open balances');
  await o.fill('Document', document);
  await o.fill('Amount to apply (CAD)', amount);
  await o.press('Review payment');
  await o.press('Confirm payment application');
  assert.ok((await o.text()).includes(`Applied ${appliedInAll} CAD`));
}

/** A one-line customer invoice for Customer A, issued. */
export async function invoice(o: OwnerClicks, name: string, amount: string) {
  await ownList(o, 'Customer invoices');
  await o.press('New');
  await o.fill('Name', name);
  await o.fill('Currency', 'CAD');
  await o.fill('Document date', companyToday());
  await o.choose('Customer', 'Customer', 'Customer A');
  await o.fill('Line 1 item', 'Service');
  await o.fill('Line 1 amount', amount);
  await o.press('Save draft');
  await issue(o);
}
