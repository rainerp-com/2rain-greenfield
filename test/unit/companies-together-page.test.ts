/**
 * INTERCO-REPORT-1: the sums, the address and the words of "All companies
 * together". Every amount and name is invented.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  readTogetherAsk,
  togetherHref,
} from '../../apps/web/src/companies-together.js';
import { companiesTogetherBody } from '../../apps/web/src/component-registry.js';
import {
  addTogether,
  type TogetherFacts,
} from '../../packages/postgres-provider/src/companies-together.js';
import { withoutTags } from '../helpers/visible-text.js';

const id = (n: number) => `10000000-0000-4000-8000-00000000000${String(n)}`;
const [NORTH, SOUTH] = [id(1), id(2)];
const names = [
  { recordId: NORTH, label: 'North' },
  { recordId: SOUTH, label: 'South <b>' },
];
type Rows = TogetherFacts['companies'][number]['income']['rows'];
const row = (
  account: number | null,
  kind: Rows[number]['class'],
  code: string,
  label: string,
  current: number,
  group = `kind.${kind}`,
): Rows[number] => ({
  currency_code: 'CAD',
  minor_unit: 2,
  class: kind,
  group: account === null ? null : group,
  account_id: account === null ? null : id(account),
  code,
  label,
  current: String(current),
  prior: '0',
});
const page = (
  company: string,
  statement: 'income' | 'balance',
  rows: Rows,
): TogetherFacts['companies'][number]['income'] => ({
  kind: 'statement',
  meta: {
    company,
    statement,
    from: '2026-01-01',
    through: '2026-01-31',
    priorFrom: null,
    priorThrough: '2025-12-31',
    booksStart: '2025-01-01',
    closedThrough: null,
    zone: 'UTC',
    boundary: '00:00:00',
    record: null,
    recordLabel: null,
    readInstant: '2026-02-01T00:00:00Z',
  },
  rows,
  totals: [],
});
const facts = (
  north: { income?: Rows; balance?: Rows },
  south: { income?: Rows; balance?: Rows },
  more: Partial<TogetherFacts> = {},
): TogetherFacts => ({
  kind: 'together',
  from: '2026-01-01',
  through: '2026-01-31',
  readInstant: '2026-02-01T00:00:00Z',
  companies: [[NORTH, north] as const, [SOUTH, south] as const].map(
    ([company, own]) => ({
      company,
      income: page(company, 'income', own.income ?? []),
      balance: page(company, 'balance', own.balance ?? []),
    }),
  ),
  pairs: [
    { company: NORTH, other: SOUTH, dueFrom: id(3), dueTo: id(4) },
    { company: SOUTH, other: NORTH, dueFrom: id(5), dueTo: id(6) },
  ],
  steps: [],
  ...more,
});
/** North says 500.00, South says 450.00. */
const apart = facts(
  {
    balance: [
      row(3, 'asset', '1910', 'Owed by South', 50000),
      row(null, 'equity', '', 'Earnings not yet closed', 50000),
    ],
  },
  {
    balance: [
      row(6, 'liability', '2510', 'Owed to North', 45000),
      row(null, 'equity', '', 'Earnings not yet closed', -45000),
    ],
  },
);
const ask = {
  companies: [NORTH, SOUTH],
  from: '2026-01-01',
  through: '2026-01-31',
};
const text = (answer: Parameters<typeof companiesTogetherBody>[1]) =>
  withoutTags(companiesTogetherBody(ask, answer, names)).replace(/\s+/gu, ' ');

test('North says 500.00, South says 450.00: 50.00 does not match, with its direction', () => {
  const said = text(addTogether(apart));
  assert.match(
    said,
    /North says South &lt;b&gt; owes it 500\.00; South &lt;b&gt; says 450\.00: 50\.00 CAD does not match\.|North says South <b> owes it 500\.00; South <b> says 450\.00: 50\.00 CAD does not match\./u,
  );
  const html = companiesTogetherBody(ask, addTogether(apart), names);
  assert.match(
    html,
    /Does not match: what South &lt;b&gt; owes North<\/th>(<td><\/td>){3}<td class="print-amount">50\.00<\/td>/u,
  );
  assert.match(html, /Balanced/u);
  assert.doesNotMatch(html, /<b>/u);
});

test('the same code with another name, or of another kind, is another line', () => {
  const lines = (label: string, group: string) =>
    addTogether(
      facts(
        { income: [row(7, 'income', '4000', 'Sales', 100, 'kind.revenue')] },
        { income: [row(8, 'income', '4000', label, 200, group)] },
      ),
    ).income.lines.map((line) => [line.only, line.together]);
  assert.deepEqual(lines('Sales', 'kind.revenue'), [[null, '3.00']]);
  assert.deepEqual(lines('Sales!', 'kind.revenue'), [
    [NORTH, '1.00'],
    [SOUTH, '2.00'],
  ]);
  assert.deepEqual(lines('Sales', 'kind.other_income'), [
    [NORTH, '1.00'],
    [SOUTH, '2.00'],
  ]);
});

test('a sum is exact beyond what a number of the program holds', () => {
  const big = '9007199254740993';
  const rows = (n: number): Rows => [
    { ...row(n, 'income', '4000', 'Sales', 0), current: big },
  ];
  assert.equal(
    addTogether(facts({ income: rows(7) }, { income: rows(8) })).income.income
      .together,
    '180143985094819.86',
  );
});

test('accounts one side has not set: said, and nothing is guessed', () => {
  const one = addTogether({ ...apart, pairs: apart.pairs.slice(0, 1) });
  assert.match(text(one), /says 0\.00: 500\.00 CAD does not match\. South/u);
  assert.match(text(one), /has set no account for it\./u);
  const none = addTogether({ ...apart, pairs: [] });
  assert.deepEqual([none.owed, none.unset], [[], [[NORTH, SOUTH]]]);
  assert.equal(none.balance.assets.together, '500.00');
  assert.match(
    text(none),
    /have set no accounts for what they owe each other/u,
  );
});

test('nothing on the pair accounts: said as that, and no more', () => {
  const said = text(addTogether(facts({}, {})));
  assert.match(said, /Nothing is booked/u);
  const quiet = text(
    addTogether(
      facts(
        { income: [row(7, 'income', '4000', 'Sales', 100)] },
        { income: [] },
      ),
    ),
  );
  assert.match(
    quiet,
    /on the accounts they set for each other ?Nothing stands on the accounts these companies set for each other\. Unpaid invoices and bills between them are not seen here/u,
  );
  assert.doesNotMatch(quiet, /owe each other nothing/u);
});

test('who may be chosen is said, and through when the books are closed', () => {
  const sentence = /Only companies whose books you may read can be chosen\./u;
  assert.match(text(null), sentence);
  assert.match(text({ kind: 'unavailable' }), sentence);
  const closed = structuredClone(apart);
  closed.companies[0]!.income.meta.closedThrough = '2025-12-31';
  assert.match(
    text(addTogether(closed)),
    /Books closed through: North 2025-12-31; South.*not closed\./u,
  );
});

test('the page says what it cannot know', () => {
  assert.match(
    text(addTogether(apart)),
    /an invoice in one company and a bill in the other, entered as two ordinary papers, are not/iu,
  );
});

test('another currency is refused by name, with the way out and without a figure', () => {
  const said = text({
    kind: 'currencies',
    companies: [
      { company: NORTH, currencies: ['CAD'] },
      { company: SOUTH, currencies: ['USD'] },
    ],
  });
  assert.match(
    said,
    /North: CAD\. South.*: USD\. Choose companies of one currency\./u,
  );
  assert.doesNotMatch(said, /\d\.\d\d/u);
});

test('the address: companies once each, one first and one last day', () => {
  const href = togetherHref(ask);
  assert.deepEqual(readTogetherAsk(new URL(href, 'http://x')), ask);
  assert.deepEqual(
    readTogetherAsk(new URL(`${href}&company=${NORTH}`, 'http://x')),
    ask,
  );
  assert.equal(
    readTogetherAsk(new URL(`${href}&from=2026-01-02`, 'http://x')),
    null,
  );
});

test('the page is closed in the real sign-in', () => {
  assert.doesNotMatch(
    readFileSync('apps/api/src/pilot-composition-root.ts', 'utf8'),
    /companiesTogether/u,
    'the real sign-in composes the page',
  );
  assert.match(
    readFileSync('apps/api/src/composition-root.ts', 'utf8'),
    /\.\.\.\(runtime\.identityMode === 'LOCAL_DEMO' && \{[^}]*companiesTogether: runtime\.companiesTogether,/u,
    'the page is open outside the local demo',
  );
});
