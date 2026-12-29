import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeApplicationPackage,
  type V6AuthoredApplicationPackage,
  type V6NormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  ageingBands,
  ageOpenItems,
  bindOpenItemLedger,
  compareWithLedger,
  openItemsAt,
  openOf,
  parseAgeingDays,
  stateOpenItems,
  type DatedOpenItem,
  type OpenAccountsAnswer,
  type OpenItemHistory,
} from '../../packages/canonical-model/src/open-item-history.js';
import { openAccountsBody } from '../../apps/web/src/component-registry.js';
import {
  groupedAmount,
  readOpenAccountsAsk,
} from '../../apps/web/src/open-accounts.js';
import {
  ACCOUNT,
  CREDIT,
  NOTE,
  openItemAuthored,
  RECEIPT,
  receipt,
  type Authored,
} from '../helpers/open-item-fixture.js';

const item = (
  recordId: string,
  overrides: Partial<DatedOpenItem> = {},
): DatedOpenItem => ({
  key: 'e/' + recordId,
  entityId: 'e',
  recordId,
  partyId: 'aspen',
  partyTitle: 'Aspen',
  label: 'Document',
  number: recordId,
  side: 'debit',
  currency: 'CAD',
  dueDate: '2026-02-01',
  total: 10000n,
  from: '2026-01-02',
  withdrawn: null,
  ...overrides,
});
const bill = item('bill');
const cash = item('cash', {
  side: 'credit',
  total: 4000n,
  from: '2026-02-10',
  dueDate: null,
});
const history: OpenItemHistory = {
  scale: 2,
  items: [bill, cash],
  applications: [
    {
      ends: [cash.key, bill.key],
      amount: 4000n,
      from: '2026-02-05',
      withdrawn: '2026-03-01',
    },
  ],
};
const bands = ageingBands([30, 60, 90]);
const open = (day: string, of = history) =>
  openItemsAt(of, day).map((o) => [o.item.recordId, o.open]);

test('an application counts between its own days and never before both ends', () => {
  assert.deepEqual(open('2026-01-01'), []);
  assert.deepEqual(
    open('2026-02-09'),
    [['bill', 10000n]],
    'a later payment reached an earlier day',
  );
  assert.deepEqual(open('2026-02-10'), [
    ['bill', 6000n],
    ['cash', 0n],
  ]);
  assert.deepEqual(open('2026-03-01'), [
    ['bill', 10000n],
    ['cash', 4000n],
  ]);
  assert.throws(
    () =>
      openItemsAt(
        {
          ...history,
          applications: [{ ...history.applications[0]!, amount: 10001n }],
        },
        '2026-02-10',
      ),
    /over-applied/u,
  );
});

test('a withdrawn item stops counting on the day it was withdrawn', () => {
  const gone = {
    ...history,
    items: [item('gone', { withdrawn: '2026-02-03' })],
    applications: [],
  };
  assert.deepEqual(open('2026-02-02', gone), [['gone', 10000n]]);
  assert.deepEqual(open('2026-02-03', gone), []);
});

test('a bill taken back as if it never came lets go of what was on it', () => {
  // MOVE-IN-1: paid for three weeks, then the payment came off and the bill was
  // voided; the books drop it on the day it came in on.
  const never = {
    ...history,
    items: [item('bill', { withdrawn: '2026-01-02' }), cash],
  };
  assert.deepEqual(open('2026-02-20', never), [['cash', 4000n]]);
});

test('two currencies are never one total', () => {
  const both = {
    scale: 2,
    applications: [],
    items: [bill, item('usd', { currency: 'USD', total: 500n })],
  };
  const answer = ageOpenItems(both, '2026-02-01', bands);
  assert.deepEqual(
    answer.map((a) => [a.currency, a.total.net, a.rows.length]),
    [
      ['CAD', '100.00', 1],
      ['USD', '5.00', 1],
    ],
    'two currencies were added',
  );
  assert.deepEqual(
    stateOpenItems(both, 'aspen', '2026-01-01', '2026-02-01').map((s) => [
      s.currency,
      s.closing,
    ]),
    [
      ['CAD', '100.00'],
      ['USD', '5.00'],
    ],
  );
});

test('a charge moves through the chosen bands and credits stay beside them', () => {
  const at = (day: string) => ageOpenItems(history, day, bands)[0]!.total;
  assert.deepEqual(
    at('2026-02-01').bands,
    ['100.00', '0.00', '0.00', '0.00', '0.00', '0.00'],
    'a later payment reached an earlier day',
  );
  assert.equal(at('2026-02-02').bands[1], '100.00');
  assert.equal(at('2026-03-03').bands[1], '100.00');
  assert.equal(at('2026-03-04').bands[2], '100.00');
  assert.deepEqual(
    [at('2026-03-04').charges, at('2026-03-04').credits, at('2026-03-04').net],
    ['100.00', '40.00', '60.00'],
  );
  assert.equal(at('2026-12-01').bands[4], '100.00');
});

test('the ends of the groups are rising whole days', () => {
  assert.deepEqual(parseAgeingDays('15, 45'), [15, 45]);
  for (const wrong of ['', '0', '30,30', '60,30', '1.5', '-1', '1,2,3,4,5,6,7'])
    assert.equal(parseAgeingDays(wrong), null, wrong);
});

test('a statement opens before its first day and closes on its last', () => {
  const [account] = stateOpenItems(
    history,
    'aspen',
    '2026-02-01',
    '2026-02-28',
  );
  assert.deepEqual(
    [account!.opening, account!.credits, account!.closing],
    ['100.00', '40.00', '60.00'],
  );
  assert.equal(account!.lines.length, 1);
  assert.deepEqual(
    stateOpenItems(history, 'birch', '2026-02-01', '2026-02-28'),
    [],
  );
});

test('the comparison covers a currency only one side has', () => {
  assert.deepEqual(
    compareWithLedger([{ currency: 'CAD', netUnits: 6000n }], 2, [
      { currency: 'CAD', minor: 5000n, minorUnit: 2 },
      { currency: 'CAD', minor: 500n, minorUnit: 2 },
      { currency: 'JPY', minor: 7n, minorUnit: 0 },
    ]),
    [
      { currency: 'CAD', listed: '60.00', ledger: '55.00', difference: '5.00' },
      { currency: 'JPY', listed: '0.00', ledger: '7.00', difference: '-7.00' },
    ],
    'a ledger difference was not stated',
  );
  assert.equal(
    compareWithLedger([{ currency: null, netUnits: 1n }], 2, [])[0]!.difference,
    null,
  );
});

test('the ledger of a release is every declared item, or a refusal', () => {
  const { authored } = openItemAuthored({ posting: ['fee_note'] });
  const definition = () =>
    structuredClone(
      normalizeApplicationPackage(authored as V6AuthoredApplicationPackage),
    ) as Authored & V6NormalizedApplicationPackage;
  const bound = bindOpenItemLedger(definition(), 'receivable')!;
  assert.deepEqual(
    bound.populations.map((p) => [
      p.population.counterpartyEntityId,
      p.sources.map((s) => s.item.entityId).sort(),
    ]),
    [[ACCOUNT, [CREDIT, NOTE, RECEIPT].sort()]],
  );
  assert.equal(bound.applications.length, 2);
  assert.deepEqual([...bound.unposted].sort(), ['Credit note', 'Receipt']);
  assert.equal(bindOpenItemLedger(definition(), 'payable'), null);
  const amountless = definition();
  for (const q of amountless.queries as Authored[])
    if (q.sourceEntity.targetId === bound.applications[0]!.entityId)
      q.selections = q.selections.filter(
        (s: Authored) =>
          s.field.targetId !== bound.applications[0]!.amountFieldId,
      );
  assert.throws(
    () => bindOpenItemLedger(amountless, 'receivable'),
    /application list unavailable/u,
    'an earlier day revealed an amount its own list leaves out',
  );
  const narrowed = definition();
  for (const q of narrowed.queries as Authored[])
    if (q.sourceEntity.targetId === RECEIPT)
      q.selections = q.selections.filter(
        (s: Authored) => s.field.targetId !== receipt('balance'),
      );
  assert.throws(
    () => bindOpenItemLedger(narrowed, 'receivable'),
    /operands unavailable/u,
    'a type nobody can read whole was left out in silence',
  );
});

test('the page keeps its words apart from its data', () => {
  assert.equal(groupedAmount('-1234567.50'), '-1,234,567.50');
  assert.equal(groupedAmount('999'), '999');
  const ask = readOpenAccountsAsk(
    new URL('http://x/?openAccounts=payable&company=c&ends=30'),
  )!;
  assert.equal(ask.direction, 'payable');
  assert.equal(
    readOpenAccountsAsk(new URL('http://x/?openAccounts=payable&day=1&day=2')),
    null,
  );
  const ageing = ageOpenItems(
    {
      ...history,
      items: [item('x', { partyTitle: '<b>Birch</b>' })],
      applications: [],
    },
    '2026-02-01',
    bands,
  );
  const { html } = openAccountsBody(
    ask,
    {
      kind: 'accounts',
      direction: 'payable',
      company: 'c',
      day: '2026-02-01',
      today: '2026-02-01',
      zone: 'UTC',
      bands,
      ageing,
      ledger: {
        kind: 'compared',
        rows: compareWithLedger(ageing, 2, []),
      },
      unposted: ['Bill'],
      statement: null,
    },
    [{ recordId: 'c', label: 'North' }],
    () => null,
  );
  assert.match(html, /&lt;b&gt;Birch/u);
  assert.match(
    html,
    /does not equal the ledger.*a difference of 100\.00/u,
    'the page hid a ledger difference',
  );
  assert.match(html, /never post to the ledger.*would cause.*Bill/u);
  // An answer without words was a server error on the page (run 50991575814).
  const refusals: Record<Exclude<OpenAccountsAnswer['kind'], 'accounts'>, 1> = {
    undeclared: 1,
    unlisted: 1,
    unavailable: 1,
    narrow: 1,
    futureDay: 1,
    badDate: 1,
    wrongDays: 1,
    unproven: 1,
    failed: 1,
  };
  for (const kind of Object.keys(refusals) as (keyof typeof refusals)[])
    assert.match(
      openAccountsBody(ask, { kind }, [], () => null).html,
      new RegExp(`data-open-accounts="${kind}">[A-Z][^<]{20,}`, 'u'),
      'a refusal has no words',
    );
});

test('what linked papers have open is never more than their party owes', () => {
  const linked = item('linked', { total: 31400n });
  const loose = (total: bigint, partyId = 'aspen', currency = 'CAD') =>
    item(`loose-${partyId}-${currency}`, {
      side: 'credit',
      dueDate: null,
      total,
      partyId,
      currency,
    });
  const open = (...others: DatedOpenItem[]) =>
    openOf(
      { scale: 2, items: [linked, ...others], applications: [] },
      '2026-03-31',
      new Set(['linked']),
    );
  assert.deepEqual(open(), [{ currency: 'CAD', amount: '314.00' }]);
  // Paid or credited, and not put on the paper yet.
  assert.deepEqual(open(loose(1400n)), [{ currency: 'CAD', amount: '300.00' }]);
  assert.deepEqual(open(loose(31400n)), [{ currency: 'CAD', amount: '0.00' }]);
  assert.deepEqual(open(loose(50000n)), [{ currency: 'CAD', amount: '0.00' }]);
  // Another paper of theirs takes the credit; a stranger or a currency does not.
  assert.deepEqual(open(loose(1400n), item('more', { total: 10000n })), [
    { currency: 'CAD', amount: '314.00' },
  ]);
  assert.deepEqual(open(loose(1400n, 'birch'), loose(1400n, 'aspen', 'USD')), [
    { currency: 'CAD', amount: '314.00' },
  ]);
});
