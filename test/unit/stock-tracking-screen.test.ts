/**
 * LOT-SERIAL-2: the owner's settings page for lot and serial numbers. Turning
 * it on is two steps, and the second shows the permanent sentence; somebody
 * who is not the owner sees the state and no button. (Who the owner is, is the
 * database's own answer: test/postgres/stock-tracking.test.ts.)
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  renderStockReasonYes,
  renderStockTrackingSettings,
  stockReasonSection,
} from '../../apps/web/src/customize-screen.js';
import { STOCK_REASON_SETTING } from '../../packages/canonical-model/src/stock-reason.js';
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

/** STOCK-REASON-1: beside it, whether the company asks why. */
const reasons = (
  owner: boolean,
  asks: boolean,
  refusal: string | null = null,
  between = false,
) => ({
  owner,
  between,
  companies: new Map([
    [
      COMPANY,
      {
        answer: asks ? ('told' as const) : ('nothing' as const),
        changes: owner
          ? [
              {
                answer: asks ? ('told' as const) : ('nothing' as const),
                by: 'Kim <Specimen>',
                at: '2026-12-31T10:20:30.000Z',
              },
            ]
          : null,
      },
    ],
  ]),
  refusal,
  words: STOCK_REASON_SETTING,
});

test('STOCK-REASON-1 settings: the first press changes nothing, the yes names the company', () => {
  const list = stockReasonSection(reasons(true, false), companies, null);
  assert.match(list, /name="stockReasonAsks" value="yes"/u);
  assert.doesNotMatch(list, /stockReasonYes/u);
  assert.match(list, /2026-12-31 10:20 UTC, Kim &lt;Specimen&gt;/u);
  for (const asks of [true, false]) {
    const { html } = renderStockReasonYes(
      reasons(true, !asks),
      companies.rows[0]!,
      asks ? 'told' : 'nothing',
      '',
    );
    assert.match(html, /name="stockReasonYes" value="yes"/u);
    assert.ok(
      html.includes(
        STOCK_REASON_SETTING.yes[asks ? 'told' : 'nothing'](
          'Foothills &lt;Ltd&gt;',
        ),
      ),
    );
  }
});

test('STOCK-REASON-1 settings: somebody else sees the state alone, and a refusal is no yes', () => {
  const other = stockReasonSection(reasons(false, true), companies, null);
  assert.match(other, /Asks why/u);
  assert.match(other, /Only the owner can change this/u);
  assert.doesNotMatch(other, /<form|data-stock-reason-history|Kim/u);
  const refused = stockReasonSection(
    reasons(true, false, 'Somebody is saving right now.'),
    companies,
    COMPANY,
  );
  assert.match(refused, /role="alert"/u);
  assert.doesNotMatch(refused, /data-stock-reason-changed/u);
  // A company that keeps no stock has no such setting.
  assert.equal(
    stockReasonSection(
      { ...reasons(true, false), companies: new Map() },
      companies,
      null,
    ),
    '',
  );
});
