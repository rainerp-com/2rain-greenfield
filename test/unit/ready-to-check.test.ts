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
  whyNow,
} from '../../packages/postgres-provider/src/prepared-bills-words.js';
import { tickTotals } from '../../packages/canonical-model/src/amount-totals.js';
import { preparedWords } from '../../packages/postgres-provider/src/prepare-due-action.js';
import { MOST_PERIODS } from '../../packages/canonical-model/src/billing.js';
import {
  invoicePerPeriod,
  preparedPeriods,
} from '../../packages/postgres-provider/src/billing-generate.js';
import {
  whyListed,
  type PreparedCharge,
  type PreparedDraft,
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
  billed: 'end',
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
  stale: false,
  ...over,
});

test('two currencies are two totals, never one sum', () => {
  const amount = (unit: string, value: string) => ({
    unit,
    value,
    money: true,
  });
  assert.deepEqual(
    tickTotals([
      amount('CAD', '250.00'),
      amount('USD', '1000.01'),
      amount('CAD', '0.05'),
    ]).map(({ unit, value }) => [unit, Number(value)]),
    [
      ['CAD', 250.05],
      ['USD', 1000.01],
    ],
  );
});

test('a draft says which period, why now, by whom and for which rule', () => {
  assert.equal(periodWords(charge(), ZONE), '1 Jan to 1 Feb');
  assert.equal(whyNow(draft([charge()])), 'Its period ended on 1 Feb.');
  assert.equal(
    whyNow(draft([charge({ earnedThrough: '2026-01-15' })])),
    'The price of its whole period was reached on 15 Jan.',
  );
  const early = draft([
    charge({ draftedAt: '2026-01-01T12:00:00.000Z', billed: 'start' }),
  ]);
  assert.equal(
    whyNow(early),
    'Its period began on 1 Jan and is billed at its start.',
  );
  // CLOSED-WORDS-1: a month that is billed when it has ended never says that it
  // is billed at its start; a rule that is gone says neither.
  const drafted = { draftedAt: '2026-01-20T12:00:00.000Z' };
  assert.equal(
    whyNow(draft([charge({ ...drafted, billed: 'end' })])),
    'Its period ends on 1 Feb and is billed at its end.',
  );
  assert.equal(
    whyNow(draft([charge({ ...drafted, billed: null })])),
    'Its period is 1 Jan to 1 Feb.',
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

test('the result of preparing never says that nothing was due when something was refused', () => {
  assert.equal(
    preparedWords(0, 0),
    'Nothing was due that is not billed already.',
  );
  assert.equal(
    preparedWords(0, 2),
    'Nothing was prepared. 2 records could not be prepared.',
  );
  assert.equal(
    preparedWords(3, 1),
    'Drafts were prepared for 3 records. 1 record could not be prepared.',
  );
  assert.equal(preparedWords(1, 0), 'Drafts were prepared for 1 record.');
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

type Period = Parameters<typeof preparedPeriods>[0][number];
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
    preparedPeriods([january, february, march]),
    [january, february],
    'a new price list reaches a running record by itself',
  );
  assert.throws(
    () => preparedPeriods([march]),
    /Another price list applies now/u,
  );
  const own = period([['03', 'v2']], [['02', 'v1']], { kind: 'customer' });
  assert.deepEqual(preparedPeriods([own]), [own]);
  assert.throws(
    () =>
      preparedPeriods([
        period([['02', 'v1']], [['01', 'v1']], { supplements: ['jan'] }),
      ]),
    /days that are invoiced already/u,
  );
  assert.ok(MOST_PERIODS >= 12);
});

test('a record that was billed and moved to a stage that is not billed is named while something is open', () => {
  type Charge = NonNullable<Parameters<typeof whyListed>[1]>;
  const stopped = {
    status: 'refused',
    kind: 'stopped',
    reason: 'Returned is not a billed stage.',
  } as unknown as Charge;
  const open = (billed: string, unbilled: string) =>
    ({
      status: 'charge',
      billed,
      unbilled,
      currency: 'CAD',
      due: { coverage: 'c1', since: '2026-02-01T07:00:00.000Z' },
    }) as unknown as Charge;
  assert.match(
    whyListed(4, stopped, open('250.00', '250.00')) ?? 'not listed',
    /^revision 4, charges c1, since 2026-02-01/u,
    'its last period is left out and nobody is told',
  );
  // All of it is billed, or none ever was: a quotation is not an open bill.
  assert.equal(whyListed(4, stopped, open('500.00', '0.00')), null);
  assert.equal(whyListed(4, stopped, open('0.00', '250.00')), null);
  assert.equal(whyListed(4, stopped), null);
  assert.match(whyListed(4, open('0.00', '250.00')) ?? '', /^revision 4/u);
});
