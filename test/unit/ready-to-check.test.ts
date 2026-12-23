/**
 * REPEAT-BILL-1, the pure parts: the total for each currency, the words of a
 * prepared draft, which invoice a renewed period goes onto, where preparing stops
 * for a person, and that a run lists a record by what its charges are made of.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  madeByWords,
  notYet,
  periodWords,
  totalsOf,
  totalWords,
  whyNow,
} from '../../apps/web/src/ready-to-check.js';
import { MOST_PERIODS } from '../../packages/canonical-model/src/billing.js';
import {
  invoicePerPeriod,
  preparedPeriods,
} from '../../packages/postgres-provider/src/billing-generate.js';
import type {
  PreparedCharge,
  PreparedDraft,
} from '../../packages/postgres-provider/src/prepared-bills.js';

const ZONE = 'America/Edmonton';
const charge = (over: Partial<PreparedCharge> = {}): PreparedCharge => ({
  entityId: 'e',
  recordId: 'r',
  rule: 'Monthly amount',
  from: '2026-01-01T07:00:00.000Z',
  to: '2026-02-01T07:00:00.000Z',
  cents: '25000',
  currency: 'CAD',
  earnedThrough: '2026-01-31',
  draftedAt: '2026-02-01T12:00:00.000Z',
  prepared: true,
  ...over,
});
const draft = (
  charges: readonly PreparedCharge[],
  over: Partial<PreparedDraft> = {},
): PreparedDraft => ({
  documentId: 'd',
  charges,
  person: 'Ann',
  byRun: true,
  draftedAt: '2026-02-01T12:00:00.000Z',
  zone: ZONE,
  changed: false,
  ...over,
});

test('two currencies are two totals, never one sum', () => {
  const charges = [
    charge(),
    charge({ currency: 'USD', cents: '100001' }),
    charge({ cents: '5' }),
  ];
  assert.deepEqual(totalsOf(charges), [
    ['CAD', 25005n],
    ['USD', 100001n],
  ]);
  assert.equal(totalWords(charges), 'CAD 250.05 and USD 1,000.01');
});

test('a draft says which period, why now, by whom and for which rule', () => {
  assert.equal(periodWords(charge(), ZONE), '1 Jan to 1 Feb');
  assert.equal(whyNow(draft([charge()])), 'Its period ended on 1 Feb.');
  assert.equal(
    whyNow(draft([charge({ earnedThrough: '2026-01-15' })])),
    'The price of its whole period was reached on 15 Jan.',
  );
  const early = draft([charge({ draftedAt: '2026-01-01T12:00:00.000Z' })]);
  assert.equal(
    whyNow(early),
    'Its period began on 1 Jan and is billed at its start.',
  );
  assert.equal(
    madeByWords(draft([charge()])),
    'Prepared by the system on 1 Feb for price rule “Monthly amount”, in the name of Ann.',
  );
  assert.match(
    madeByWords(
      draft([charge(), charge({ prepared: false })], { byRun: false }),
    ),
    /when Ann pressed “Prepare what is due”\. A person added charges to it\.$/u,
  );
});

test('a charge billed at the start of its period waits for the day the books take it, and says it', () => {
  assert.match(
    notYet(draft([charge()]), '2026-01-01') ?? 'offered',
    /from 2026-01-31 on/u,
  );
  assert.equal(notYet(draft([charge()]), '2026-01-31'), null);
});

type Supply = Parameters<typeof invoicePerPeriod>[0][number];
const line = (month: number, document: string, componentId = 'a') => ({
  lineId: `${document}-${componentId}-${String(month)}`,
  documentId: document,
  componentId,
  periodEnd: `2026-0${String(month + 1)}-01T07:00:00.000Z`,
});
const supply = (
  month: number,
  {
    old = [],
    componentId = 'a',
  }: { old?: ReturnType<typeof line>[]; componentId?: string } = {},
): Supply =>
  ({
    due: { cycle: { end: `2026-0${String(month + 1)}-01T07:00:00.000Z` } },
    set: { withdraw: old.map((l) => l.lineId) },
    storedLines: old,
    lines: [line(month, 'new', componentId)],
  }) as unknown as Supply;

test('one invoice for each period, oldest first; two rules of one period share it', () => {
  const [march, january, fee] = [
    supply(3),
    supply(1),
    supply(3, { componentId: 'fee' }),
  ];
  const made = invoicePerPeriod([march, january, fee], new Set());
  assert.deepEqual(
    made.map((invoice) => invoice.supplies),
    [[january], [march, fee]],
  );
});

test('a renewed period goes onto its own draft again, never onto another period’s', () => {
  const old = [line(1, 'jan'), line(2, 'feb')];
  const made = invoicePerPeriod(
    [supply(2, { old }), supply(3)],
    new Set(['jan', 'feb']),
  );
  assert.deepEqual(
    made.map(({ documentIds }) => documentIds),
    [['feb'], []],
    'a period is put on the draft of another one',
  );
  assert.deepEqual(
    made.flatMap(({ withdraw }) => withdraw).sort(),
    ['feb-a-2', 'jan-a-1'],
    'a line that is no longer owed stays on a draft, or is taken off twice',
  );
});

type Review = Parameters<typeof preparedPeriods>[0];
type Period = Parameters<typeof preparedPeriods>[1][number];
const fence = { recordId: 'r', revision: 1, cursor: '1' };
const review = (quantity: string, issuedAt?: string): Review =>
  ({
    plan: { components: [{ kind: 'time', id: 'a' }] },
    current: fence,
    quantity,
    coverage: {
      lines: issuedAt
        ? [
            {
              ...line(1, 'jan'),
              issued: true,
              released: false,
              fence: { ...fence, quantity: issuedAt },
            },
          ]
        : [],
    },
  }) as unknown as Review;
const period = (
  terms: readonly (readonly [string, string])[],
  pins: readonly (readonly [string, string])[],
  over: { supplements?: string[]; kind?: string } = {},
): Period => {
  const pin = ([opening, version]: readonly [string, string]) => ({
    opening,
    version,
    tableDigest: version,
  });
  return {
    coverage: { termPins: pins.map(pin) },
    due: { quote: { terms: terms.map(pin) } },
    set: { supplements: over.supplements ?? [] },
    reviewed: {
      evidence: {
        tables: ['v1', 'v2'].map((version) => ({
          version,
          selector: { kind: over.kind ?? 'base' },
        })),
      },
    },
  } as unknown as Period;
};

test('preparing stops at the first period that is a person’s to decide', () => {
  const january = period([['01', 'v1']], []);
  const february = period([['02', 'v1']], [['01', 'v1']]);
  const march = period(
    [['03', 'v2']],
    [
      ['01', 'v1'],
      ['02', 'v1'],
    ],
  );
  assert.deepEqual(
    preparedPeriods(review('1'), [january, february, march]),
    [january, february],
    'a new price list reaches a running record by itself',
  );
  assert.throws(
    () => preparedPeriods(review('1'), [march]),
    /Another price list applies now/u,
  );
  const own = period([['03', 'v2']], [['02', 'v1']], { kind: 'customer' });
  assert.deepEqual(preparedPeriods(review('1'), [own]), [own]);
  assert.throws(
    () => preparedPeriods(review('2', '1'), [february]),
    /The quantity changed after a period was invoiced/u,
    'invoiced months are billed again at a new quantity',
  );
  assert.throws(
    () =>
      preparedPeriods(review('1', '1'), [
        period([['02', 'v1']], [['01', 'v1']], { supplements: ['jan'] }),
      ]),
    /days that are invoiced already/u,
  );
  assert.ok(MOST_PERIODS >= 12);
});
