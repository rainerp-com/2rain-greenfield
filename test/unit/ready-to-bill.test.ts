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
import {
  isChargeStopped,
  refuseStoppedCharge,
} from '../../packages/postgres-provider/src/billing-generate.js';
import { stillTooMuch } from '../../packages/postgres-provider/src/billing-credited.js';
import { reasonOf } from '../../packages/postgres-provider/src/charge-so-far.js';
import { overBilledWords } from '../../packages/customization/src/rate-price-words.js';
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
    coverage: '1',
    since: '2026-05-20T01:30:00.000Z',
    zone: 'America/Edmonton',
    drafts: [],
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

const row = (recordId: string, value: ChargeSoFar): ReadyRow => ({
  recordId,
  revision: 1,
  name: `<b>${recordId}</b>`,
  customer: 'Customer A',
  charge: value,
});
const pageOf = (rows: readonly ReadyRow[], rest = false) => ({
  rows,
  page: 1,
  from: 0,
  total: 40,
  rest,
});
const links = {
  record: (id: string) => `/r/${id}`,
  at: (n: number, rest: readonly string[] = []) =>
    `/p/${String(n)}/${rest.join(',')}`,
  draft: (entityId: string, id: string) => `/d/${entityId}/${id}`,
  list: '/list',
};
const LATER = 'The records on this page take too long to work out together.';

test('held records and changed drafts stand apart, and what was not looked at is said', () => {
  const page = pageOf([
    row('one', charge('1000.00')),
    row('two', charge('500.00', { hold: 'Invoice 7 was voided.' })),
    row('three', charge('500.00', { touched: 'A person changed it.' })),
    row('four', charge('0.00')),
    row('five', { status: 'refused', reason: 'No price is published.' }),
  ]);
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

test('only what is known to be due is counted; what is not known is said apart', () => {
  const later = { status: 'refused', reason: LATER, kind: 'later' } as const;
  const html = renderReadyPage(
    'Orders',
    pageOf([
      row('one', charge('1000.00')),
      row('two', { status: 'refused', reason: 'No price is published.' }),
      row('three', later),
      row('four', later),
      row('five', {
        status: 'refused',
        reason: 'It is a quote.',
        kind: 'stopped',
      }),
    ]),
    links,
    true,
  );
  assert.match(
    html,
    /Something is due now on 1 of them\./u,
    'an unknown charge is called due',
  );
  assert.match(html, /3 could not be worked out here: open them/u);
  assert.match(html, /1 may not be charged as they stand now\./u);
  // The next look begins with the rows left over, and only with those.
  assert.match(html, /href="\/p\/1\/three,four">Work out the rest: 2</u);
  assert.match(html, /aria-label="Not charged now"[\s\S]*It is a quote\./u);
  assert.match(html, /Archived records are left out\./u);
  const rest = renderReadyPage(
    'Orders',
    pageOf([row('three', charge('5.00')), row('four', charge('0.00'))], true),
    links,
    true,
  );
  assert.match(
    rest,
    /only at the 2 left over before\. Something is due now on 1/u,
  );
  assert.match(rest, /Look at the whole page again/u);
  assert.doesNotMatch(rest, /Work out the rest|not looked at yet/u);
});

test('a record billed too much so far stands in a group of its own, with the amount', () => {
  const words = overBilledWords({ cents: '10000', goesOn: true });
  assert.equal(
    words,
    'Billed 100.00 more than the time costs so far; it is taken off the next bills, or credit it. After a credit, bill that part by hand: the next bills still take it off.',
  );
  assert.equal(
    overBilledWords({ cents: '10000', goesOn: false }),
    'Billed 100.00 more than the time costs; no later bill can take it off, so credit it.',
  );
  // BATCH-258: once a hire has ended, credit notes are taken off the amount.
  const once = { cents: '50000', goesOn: false };
  assert.deepEqual(stillTooMuch(once, 0n), once);
  assert.deepEqual(stillTooMuch(once, 20_000n), { ...once, cents: '30000' });
  assert.equal(stillTooMuch(once, 50_000n), null);
  assert.equal(stillTooMuch(once, 50_001n), null);
  const over = (unbilled: string, due: Partial<DueNow> = {}) => ({
    ...(charge(unbilled, due) as Extract<ChargeSoFar, { status: 'charge' }>),
    billed: '2000.00',
    overBilled: [words],
  });
  const html = renderReadyPage(
    'Orders',
    pageOf([
      row('one', over('0.00')),
      // Another rule of the same record has something due.
      row('two', over('50.00')),
      row('three', charge('0.00')),
    ]),
    links,
    true,
  );
  assert.match(html, /2 are billed too much so far\./u);
  const group = /aria-label="Billed too much so far">[\s\S]*?<\/section>/u.exec(
    html,
  )?.[0];
  assert.ok(group, 'a record billed too much is not on the list');
  assert.equal(group.split(words).length, 3);
  assert.ok(group.includes('/r/one') && group.includes('CAD 2,000.00'));
  assert.doesNotMatch(group, /\/r\/three|<button|checkbox/u);
  assert.match(html, /name="bill_two" value="50\.00"/u);
});

test('a draft made before a correction that is owed no more is named, not left out', () => {
  const html = renderReadyPage(
    'Orders',
    pageOf([row('one', charge('0.00', { outdated: true }))]),
    links,
    true,
  );
  assert.match(
    html,
    /aria-label="Not billed from here"[\s\S]*not owed as it stands/u,
  );
  assert.doesNotMatch(html, /name="bill_one"/u);
});

test('a row names the draft that stands already, and its day in the business’s own zone', () => {
  const html = renderReadyPage(
    'Orders',
    pageOf([
      row(
        'one',
        charge('1000.00', {
          drafts: [
            {
              entityId: 'invoice',
              documentId: 'draft',
              // Still 19 May where the business counts its days.
              madeAt: '2026-05-20T02:00:00.000Z',
              cents: '90000',
            },
          ],
        }),
      ),
    ]),
    links,
    true,
  );
  assert.match(
    html,
    /<a href="\/d\/invoice\/draft">draft invoice of CAD 900\.00 made on 19 May<\/a> stands already/u,
  );
  assert.match(html, /data-label="Due since">19 May, 19:30</u);
});

test('one question decides whether a record may be charged at all', async () => {
  const reads = { recordId: 'a' } as Parameters<typeof refuseStoppedCharge>[0];
  await refuseStoppedCharge(reads, []);
  await assert.rejects(
    refuseStoppedCharge(reads, [
      () => Promise.resolve(null),
      (o) => Promise.resolve(`${o.recordId} is a quote.`),
    ]),
    (error: Error) =>
      isChargeStopped(error) &&
      error.message === 'Nothing was drafted. a is a quote.',
  );
  assert.ok(!isChargeStopped(new Error('other')));
  // The list and the charge so far say the stop's own sentence, also where
  // several rules bill the record: it is about the record, not about a rule.
  const stopped = await refuseStoppedCharge(reads, [
    () => Promise.resolve('This order is a quote. Approve it first.'),
  ]).catch((error: unknown) => error);
  for (const rule of [null, 'Time rates'])
    assert.equal(
      reasonOf(stopped, rule),
      'This order is a quote. Approve it first.',
      'the list does not say why a record is not charged',
    );
});
