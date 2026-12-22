/**
 * BILL-AT-CAP-1, "Ready to bill", pure: what a press may do with the amount a
 * person saw, one request for one record of one page, and what the page says.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  pressKey,
  pressRefusal,
  type ReadyRow,
} from '../../apps/web/src/ready-to-bill.js';
import { renderReadyPage } from '../../apps/web/src/surface-runtime.js';
import type {
  ChargeSoFar,
  DueNow,
} from '../../packages/canonical-model/src/billing-running-charge.js';

const charge = (unbilled: string, due: Partial<DueNow> = {}): ChargeSoFar => ({
  status: 'charge',
  total: unbilled,
  billed: '0.00',
  unbilled,
  currency: 'CAD',
  asOf: '2026-05-19T19:00:00.000Z',
  nothingDueYet: false,
  atEnd: null,
  due: {
    customerId: 'c',
    since: '2026-05-19T19:00:00.000Z',
    why: ['The price was reached.'],
    hold: null,
    touched: null,
    ...due,
  },
});

test('a press bills the amount that was seen, or says why not', () => {
  assert.equal(pressRefusal(charge('1000.00'), '1000.00', false), null);
  assert.match(
    pressRefusal(charge('1200.00'), '1000.00', false) ?? 'billed',
    /The amount is CAD 1,200\.00 now/u,
    'another amount than the one seen is billed',
  );
  assert.match(
    pressRefusal(charge('0.00'), '1000.00', true)!,
    /billed already/u,
  );
  assert.match(pressRefusal(undefined, '1.00', false)!, /cannot be read/u);
  assert.equal(
    pressRefusal({ status: 'refused', reason: 'No price.' }, '1.00', false),
    'No price.',
  );
  const held = charge('1000.00', { hold: 'Invoice 1042 was voided on 3 Jun.' });
  assert.match(pressRefusal(held, '1000.00', false)!, /1042 was voided/u);
  assert.equal(pressRefusal(held, '1000.00', true), null);
  const touched = charge('1000.00', { touched: 'A person changed it.' });
  for (const again of [false, true])
    assert.equal(
      pressRefusal(touched, '1000.00', again),
      'A person changed it.',
    );
});

test('one page’s press for one record is one request', () => {
  assert.equal(pressKey('page', 'a'), pressKey('page', 'a'));
  assert.notEqual(pressKey('page', 'a'), pressKey('page', 'b'));
  assert.notEqual(pressKey('page', 'a'), pressKey('other', 'a'));
  assert.match(
    pressKey('page', 'a'),
    /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/u,
  );
});

test('held records and changed drafts stand apart, and what was not looked at is said', () => {
  const row = (recordId: string, value: ChargeSoFar): ReadyRow => ({
    recordId,
    revision: 1,
    name: `<b>${recordId}</b>`,
    customer: 'Customer A',
    charge: value,
  });
  const page = {
    rows: [
      row('one', charge('1000.00')),
      row('two', charge('500.00', { hold: 'Invoice 7 was voided.' })),
      row('three', charge('500.00', { touched: 'A person changed it.' })),
      row('four', charge('0.00')),
      row('five', { status: 'refused', reason: 'No price is published.' }),
    ],
    page: 1,
    from: 0,
    total: 40,
  };
  const links = {
    record: (id: string) => `/r/${id}`,
    at: (n: number) => `/p/${String(n)}`,
    list: '/list',
  };
  const html = renderReadyPage('Orders', page, links, true);
  assert.match(html, /looked at records 1 to 5 of 40/u);
  assert.match(html, /35 not looked at yet/u);
  assert.match(html, /name="bill_one" value="1000\.00"[^>]*checked/u);
  assert.doesNotMatch(html, /type="checkbox" name="bill_(?:two|three|four)"/u);
  assert.match(html, /<button[^>]*name="bill_two"[^>]*>Bill this again/u);
  assert.doesNotMatch(html, /name="bill_three"|\/r\/four|<b>/u);
  assert.match(html, /No price is published\./u);
  assert.match(html, /All rows here: CAD 1,000\.00\./u);
  const reader = renderReadyPage('Orders', page, links, false);
  assert.doesNotMatch(reader, /<form|<button|checkbox/u);
});
