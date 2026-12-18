import assert from 'node:assert/strict';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { assertBooksTaskDone, staffBooksForm } from './staff-books-form.js';
import { grantStockSetupForTest } from './stock-setup-fixture.js';

export const STOCK_SETUP_ACTION =
  'northstar.app:action.bookkeeping_stock_setup';

/**
 * STOCK-ACCOUNT-SETUP-1: the signed-in owner chooses the stock accounts by
 * code and enables one released stock action on the company record page's
 * "Set up stock accounting" task, then sends the same confirm form again and
 * receives the same receipt. The owner's `stock_setup` grant comes from the
 * clearly named test fixture until the owner-seat packet supplies it.
 */
export async function staffStockSetup(
  f: BrowserStaffFixture,
  handle: string,
  principal: string,
) {
  await grantStockSetupForTest(f.pool, f.realm, principal, f.company);
  const form = staffBooksForm(f, handle);
  return async (choice: {
    readonly operation: string;
    readonly inventory: string;
    readonly clearing: string;
    readonly cost?: string;
  }) => {
    const sent = await form.run(f.company, STOCK_SETUP_ACTION, {
      operation: choice.operation,
      inventory: choice.inventory,
      clearing: choice.clearing,
      cost: choice.cost ?? '',
      permanent: 'yes',
    });
    const receipt = assertBooksTaskDone(
      sent.confirmed.html,
      STOCK_SETUP_ACTION,
    );
    const again = await form.resend(f.company, sent.confirmed, sent.confirm);
    assert.ok(
      assertBooksTaskDone(again.html, 'retry of stock setup') === receipt,
      'the stock setup retry returned another receipt',
    );
  };
}
