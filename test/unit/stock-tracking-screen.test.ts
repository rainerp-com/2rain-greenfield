/**
 * LOT-SERIAL-2: the owner's settings page for lot and serial numbers. Turning
 * it on is two steps, and the second shows the permanent sentence; somebody
 * who is not the owner sees the state and no button. (Who the owner is, is the
 * database's own answer: test/postgres/stock-tracking.test.ts.)
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { renderStockTrackingSettings } from '../../apps/web/src/customize-screen.js';
import { STOCK_TRACKING_SETTING } from '../../packages/domain/src/inventory/contracts.js';

const COMPANY = '74000000-0000-4000-8000-000000000001';
const companies = {
  kind: 'company' as const,
  search: '',
  rows: [{ id: COMPANY, name: 'Foothills <Ltd>', detail: 'FH', state: null }],
  more: false,
};
const page = (
  owner: boolean,
  on: boolean,
  chosen: string | null = null,
  turnedOn = false,
) =>
  renderStockTrackingSettings(
    {
      owner,
      enabledAt: new Map(on ? [[COMPANY, '2026-12-22T10:00:00.000Z']] : []),
      refusal: null,
      words: STOCK_TRACKING_SETTING,
    },
    companies,
    '',
    chosen,
    turnedOn,
  ).html;

test('LOT-SERIAL-2 settings: choosing a company turns nothing on by itself', () => {
  const list = page(true, false);
  assert.match(list, /name="stockTrackingCompany"/u);
  assert.doesNotMatch(list, /stockTrackingConfirmation/u);
  assert.match(list, /already has stock history stays Not tracked/u);
  const confirm = page(true, false, COMPANY);
  assert.match(confirm, /name="stockTrackingConfirmation"[^>]*required/u);
  assert.equal(confirm.includes(STOCK_TRACKING_SETTING.confirmation), true);
  assert.match(confirm, /Turn on for Foothills &lt;Ltd&gt;, for good/u);
});

test('LOT-SERIAL-2 settings: only the owner is offered the button, and an open company none', () => {
  for (const html of [page(false, false), page(false, false, COMPANY)]) {
    assert.doesNotMatch(html, /stockTrackingCompany"/u);
    assert.match(html, /Only the owner can turn this on/u);
  }
  const on = page(true, true, COMPANY, true);
  assert.match(on, /On since 2026-12-22/u);
  assert.match(on, /data-stock-tracking-on/u);
  assert.doesNotMatch(on, /name="stockTrackingCompany"/u);
});
