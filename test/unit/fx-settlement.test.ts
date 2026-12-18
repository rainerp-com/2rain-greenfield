import assert from 'node:assert/strict';
import test from 'node:test';

import {
  FxSettlementRefusal,
  RATE_MAX_AGE_DAYS,
  issueOpenItem,
  openOf,
  quoteFor,
  roundHalfEvenRatio,
  settleOpenItem,
  toBase,
  type FxOpenItem,
  type FxSettlement,
  type OpenItemDirection,
  type RateQuote,
  type StoredFxApplication,
} from '../../packages/canonical-model/src/fx-settlement.js';

// The minor units of platform.ledger_currencies plus two test exponents.
const UNITS = { CAD: 2, USD: 2, EUR: 2, JPY: 0, KWD: 3 } as const;

const refusal = (code: string) => (error: unknown) =>
  error instanceof FxSettlementRefusal && error.code === code;

const Q = (
  factorDate: string,
  factor: string,
  fromUnit = 'USD',
  toUnit = 'CAD',
): RateQuote => ({
  factorId: `row-${fromUnit}-${factorDate}-${factor}`,
  fromUnit,
  toUnit,
  factorDate,
  factor,
});

const usdItem = (
  direction: OpenItemDirection,
  totalMinor: bigint,
  quote: RateQuote | null = Q('2026-02-03', '1.35'),
): FxOpenItem =>
  issueOpenItem(
    {
      direction,
      currency: 'USD',
      baseCurrency: 'CAD',
      totalMinor,
      documentDate: '2026-02-03',
      quote,
    },
    UNITS,
  );

/**
 * The control account's base balance in its normal direction, computed only
 * from the posting legs: the issue line H on the normal side, each live
 * settlement's base S on the other side, and each realized difference's
 * control line on the side the settlement returned.
 */
function controlBalance(
  item: FxOpenItem,
  posted: readonly { settlement: FxSettlement; live: boolean }[],
): bigint {
  const normal = item.direction === 'receivable' ? 'D' : 'C';
  let balance = item.baseMinor;
  for (const { settlement, live } of posted) {
    if (!live) continue;
    balance -= settlement.settlementBaseMinor;
    if (settlement.exchange) {
      balance +=
        settlement.exchange.controlSide === normal
          ? settlement.exchange.amountMinor
          : -settlement.exchange.amountMinor;
    }
  }
  return balance;
}

// ---------------------------------------------------------------------------
// Worked examples (GL-CLOSE-FX design §7 oracle example)
// ---------------------------------------------------------------------------
test('a USD 100.00 invoice at 1.35 carries CAD 135.00 and its rate row', () => {
  const item = usdItem('receivable', 10000n);
  assert.equal(item.baseMinor, 13500n, 'issue converts at the document rate');
  assert.equal(item.factorId, 'row-USD-2026-02-03-1.35');
  assert.equal(item.totalMinor, 10000n, 'the open item keeps USD 100.00');
});

test('receivable paid in full at 1.40 realizes a CAD 5.00 gain, credited to the gain/loss account', () => {
  const item = usdItem('receivable', 10000n);
  const paid = settleOpenItem(
    item,
    [],
    {
      currency: 'USD',
      foreignMinor: 10000n,
      settlementDate: '2026-03-02',
      quote: Q('2026-03-02', '1.40'),
    },
    UNITS,
  );
  assert.equal(paid.settlementBaseMinor, 14000n);
  assert.equal(paid.releaseMinor, 13500n);
  assert.equal(paid.differenceMinor, 500n);
  assert.deepEqual(
    paid.exchange,
    { kind: 'gain', amountMinor: 500n, exchangeSide: 'C', controlSide: 'D' },
    'a receivable collected at a higher rate is a gain (credit)',
  );
  assert.deepEqual(paid.after, { foreignMinor: 0n, carriedMinor: 0n });
  assert.equal(controlBalance(item, [{ settlement: paid, live: true }]), 0n);
});

test('payable paid in full at 1.40 realizes a CAD 5.00 loss, debited to the gain/loss account', () => {
  const item = usdItem('payable', 10000n);
  const paid = settleOpenItem(
    item,
    [],
    {
      currency: 'USD',
      foreignMinor: 10000n,
      settlementDate: '2026-03-02',
      quote: Q('2026-03-02', '1.40'),
    },
    UNITS,
  );
  assert.deepEqual(
    paid.exchange,
    { kind: 'loss', amountMinor: 500n, exchangeSide: 'D', controlSide: 'C' },
    'a payable paid at a higher rate is a loss (debit)',
  );
  assert.equal(controlBalance(item, [{ settlement: paid, live: true }]), 0n);
});

test('receivable collected at a lower rate is a loss; payable paid at a lower rate is a gain', () => {
  for (const [direction, kind, side] of [
    ['receivable', 'loss', 'D'],
    ['payable', 'gain', 'C'],
  ] as const) {
    const item = usdItem(direction, 10000n);
    const paid = settleOpenItem(
      item,
      [],
      {
        currency: 'USD',
        foreignMinor: 10000n,
        settlementDate: '2026-03-02',
        quote: Q('2026-03-02', '1.31'),
      },
      UNITS,
    );
    assert.equal(paid.differenceMinor, -400n);
    assert.equal(paid.exchange?.kind, kind, `${direction} at a lower rate`);
    assert.equal(paid.exchange?.exchangeSide, side);
    assert.equal(paid.exchange?.amountMinor, 400n);
    assert.equal(controlBalance(item, [{ settlement: paid, live: true }]), 0n);
  }
});

test('the same rate realizes nothing', () => {
  const item = usdItem('receivable', 10000n);
  const paid = settleOpenItem(
    item,
    [],
    {
      currency: 'USD',
      foreignMinor: 10000n,
      settlementDate: '2026-02-04',
      quote: Q('2026-02-03', '1.35'),
    },
    UNITS,
  );
  assert.equal(paid.differenceMinor, 0n);
  assert.equal(paid.exchange, null);
});

test('three partial payments close the item with no base residue (issue rate 1.33335)', () => {
  const item = usdItem('receivable', 10000n, Q('2026-02-03', '1.33335'));
  assert.equal(item.baseMinor, 13334n, '13333.5 rounds half to even: 13334');
  const stored: StoredFxApplication[] = [];
  const posted: { settlement: FxSettlement; live: boolean }[] = [];
  for (const [amount, day] of [
    [3333n, '2026-02-10'],
    [3333n, '2026-02-17'],
    [3334n, '2026-02-24'],
  ] as const) {
    const settlement = settleOpenItem(
      item,
      stored,
      {
        currency: 'USD',
        foreignMinor: amount,
        settlementDate: day,
        quote: Q(day, '1.30'),
      },
      UNITS,
    );
    stored.push(settlement.stored);
    posted.push({ settlement, live: true });
  }
  assert.deepEqual(
    posted.map((p) => p.settlement.releaseMinor),
    [4444n, 4444n, 4446n],
    'each release is the share of what is still carried; the last takes the rest',
  );
  assert.deepEqual(openOf(item, stored), {
    foreignMinor: 0n,
    carriedMinor: 0n,
  });
  assert.equal(
    controlBalance(item, posted),
    0n,
    'a closed item left a base residue on the control account',
  );
});

test('an unapplied payment restores its stored figures, not a recomputed rate', () => {
  const item = usdItem('payable', 10000n);
  const first = settleOpenItem(
    item,
    [],
    {
      currency: 'USD',
      foreignMinor: 4000n,
      settlementDate: '2026-02-10',
      quote: Q('2026-02-10', '1.37'),
    },
    UNITS,
  );
  const unapplied = { ...first.stored, live: false };
  assert.deepEqual(openOf(item, [unapplied]), {
    foreignMinor: 10000n,
    carriedMinor: 13500n,
  });
  const again = settleOpenItem(
    item,
    [unapplied],
    {
      currency: 'USD',
      foreignMinor: 10000n,
      settlementDate: '2026-03-02',
      quote: Q('2026-03-02', '1.40'),
    },
    UNITS,
  );
  assert.equal(again.releaseMinor, 13500n);
  assert.equal(
    controlBalance(item, [
      { settlement: first, live: false },
      { settlement: again, live: true },
    ]),
    0n,
  );
});

// ---------------------------------------------------------------------------
// Rates: never 1, never another day, never another pair
// ---------------------------------------------------------------------------
test('a missing rate is refused by name and never treated as 1', () => {
  assert.throws(
    () => usdItem('receivable', 10000n, null),
    refusal('fx.rateMissing'),
    'an issue with no rate must refuse, not convert at 1',
  );
  const item = usdItem('receivable', 10000n);
  assert.throws(
    () =>
      settleOpenItem(
        item,
        [],
        {
          currency: 'USD',
          foreignMinor: 10000n,
          settlementDate: '2026-03-02',
          quote: null,
        },
        UNITS,
      ),
    refusal('fx.rateMissing'),
    'a settlement with no rate must refuse, not post at 1',
  );
  assert.throws(
    () => quoteFor(undefined, 'USD', 'CAD', '2026-03-02'),
    refusal('fx.rateMissing'),
  );
});

test('a rate from a later day is refused; the settlement converts at its own date', () => {
  assert.throws(
    () => quoteFor(Q('2026-03-03', '1.40'), 'USD', 'CAD', '2026-03-02'),
    refusal('fx.rateFromLaterDay'),
    'a 2026-03-03 rate must not convert 2026-03-02',
  );
  assert.throws(
    () => usdItem('receivable', 10000n, Q('2026-02-04', '1.35')),
    refusal('fx.rateFromLaterDay'),
    'the issue must not use a rate published after its document date',
  );
  const item = usdItem('receivable', 10000n);
  const paid = settleOpenItem(
    item,
    [],
    {
      currency: 'USD',
      foreignMinor: 10000n,
      settlementDate: '2026-03-02',
      quote: Q('2026-03-02', '1.40'),
    },
    UNITS,
  );
  assert.equal(
    paid.settlementBaseMinor,
    14000n,
    'the settlement-date rate converts the settlement',
  );
  assert.throws(
    () =>
      settleOpenItem(
        item,
        [],
        {
          currency: 'USD',
          foreignMinor: 10000n,
          settlementDate: '2026-03-02',
          quote: Q('2026-02-03', '1.35'),
        },
        UNITS,
      ),
    refusal('fx.rateStale'),
    'the document-date rate must not settle a later payment',
  );
});

test(`a rate older than ${RATE_MAX_AGE_DAYS} days is stale; exactly ${RATE_MAX_AGE_DAYS} is accepted`, () => {
  assert.equal(
    quoteFor(Q('2026-01-16', '1.37'), 'USD', 'CAD', '2026-01-21').factor,
    '1.37',
  );
  assert.throws(
    () => quoteFor(Q('2026-01-16', '1.37'), 'USD', 'CAD', '2026-01-22'),
    refusal('fx.rateStale'),
  );
});

test('another or inverted pair is refused, never inverted', () => {
  assert.throws(
    () =>
      quoteFor(
        Q('2026-03-02', '0.74', 'CAD', 'USD'),
        'USD',
        'CAD',
        '2026-03-02',
      ),
    refusal('fx.rateWrongPair'),
  );
  assert.throws(
    () =>
      quoteFor(
        Q('2026-03-02', '1.5', 'EUR', 'CAD'),
        'USD',
        'CAD',
        '2026-03-02',
      ),
    refusal('fx.rateWrongPair'),
  );
});

test('a malformed factor or date is refused', () => {
  for (const factor of [
    '0',
    '-1.3',
    '1.3e2',
    'NaN',
    '1.0000000000001',
    '1000000000000',
  ]) {
    assert.throws(
      () => quoteFor(Q('2026-03-02', factor), 'USD', 'CAD', '2026-03-02'),
      refusal('fx.rateInvalid'),
      factor,
    );
  }
  assert.throws(
    () => quoteFor(Q('2026-02-30', '1.3'), 'USD', 'CAD', '2026-03-02'),
    refusal('fx.rateInvalid'),
  );
});

test('a base-currency item takes no rate and realizes nothing', () => {
  const base = {
    direction: 'receivable',
    currency: 'CAD',
    baseCurrency: 'CAD',
    totalMinor: 5000n,
    documentDate: '2026-02-03',
  } as const;
  assert.throws(
    () =>
      issueOpenItem(
        { ...base, quote: Q('2026-02-03', '1', 'CAD', 'CAD') },
        UNITS,
      ),
    refusal('fx.rateInvalid'),
  );
  const item = issueOpenItem({ ...base, quote: null }, UNITS);
  assert.equal(item.baseMinor, 5000n);
  const paid = settleOpenItem(
    item,
    [],
    {
      currency: 'CAD',
      foreignMinor: 5000n,
      settlementDate: '2026-03-02',
      quote: null,
    },
    UNITS,
  );
  assert.equal(paid.exchange, null);
  assert.equal(paid.releaseMinor, 5000n);
});

// ---------------------------------------------------------------------------
// Rounding and amounts
// ---------------------------------------------------------------------------
test('conversion rounds half to even once, at the base minor unit', () => {
  assert.equal(toBase(1n, 2, 2, '2.5'), 2n, '2.5 cents rounds to 2');
  assert.equal(toBase(1n, 2, 2, '3.5'), 4n, '3.5 cents rounds to 4');
  assert.equal(toBase(1n, 2, 2, '2.5000001'), 3n, 'above half rounds up');
  assert.equal(toBase(10000n, 2, 2, '1.33335'), 13334n);
  assert.equal(toBase(10000n, 2, 2, '1.33325'), 13332n);
  assert.equal(toBase(100n, 0, 2, '0.009125'), 91n, 'JPY 100 -> CAD 0.91');
  assert.equal(toBase(1005n, 3, 2, '1'), 100n, 'KWD 1.005 -> 1.00 (even)');
  assert.equal(toBase(1015n, 3, 2, '1'), 102n, 'KWD 1.015 -> 1.02 (even)');
  assert.equal(roundHalfEvenRatio(5n, 2n), 2n);
  assert.equal(roundHalfEvenRatio(7n, 2n), 4n);
  assert.throws(() => roundHalfEvenRatio(1n, 0n), RangeError);
});

test('a positive amount that converts to zero is refused, not posted', () => {
  assert.throws(
    () => usdItem('receivable', 1n, Q('2026-02-03', '0.4')),
    refusal('fx.baseAmountZero'),
  );
});

test('over-settlement, another currency and an unknown currency are refused', () => {
  const item = usdItem('receivable', 10000n);
  const pay = (currency: string, foreignMinor: bigint) =>
    settleOpenItem(
      item,
      [],
      {
        currency,
        foreignMinor,
        settlementDate: '2026-03-02',
        quote: Q('2026-03-02', '1.40'),
      },
      UNITS,
    );
  assert.throws(() => pay('USD', 10001n), refusal('fx.overSettled'));
  assert.throws(() => pay('EUR', 100n), refusal('fx.currencyMismatch'));
  assert.throws(() => pay('USD', 0n), refusal('fx.amountInvalid'));
  assert.throws(
    () =>
      issueOpenItem(
        {
          direction: 'payable',
          currency: 'XAU',
          baseCurrency: 'CAD',
          totalMinor: 1n,
          documentDate: '2026-02-03',
          quote: null,
        },
        UNITS,
      ),
    refusal('fx.currencyInvalid'),
  );
});

test('stored applications that exceed the item are refused as inconsistent', () => {
  const item = usdItem('receivable', 10000n);
  assert.throws(
    () =>
      openOf(item, [
        {
          foreignMinor: 10000n,
          settlementBaseMinor: 14000n,
          releaseMinor: 13499n,
          live: true,
        },
      ]),
    refusal('fx.itemInconsistent'),
    'a closed item with a carried cent is refused',
  );
});

// ---------------------------------------------------------------------------
// Property: closed means zero in both currencies
// ---------------------------------------------------------------------------
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('property: 5000 seeded sequences of partial settlements and unapplies close to zero in both currencies', () => {
  const random = mulberry32(20261218);
  const int = (lo: number, hi: number) =>
    lo + Math.floor(random() * (hi - lo + 1));
  const factor = () =>
    `${int(0, 3)}.${String(int(1, 999999)).padStart(6, '0')}`;
  const currencies = ['USD', 'JPY', 'KWD'] as const;
  let closings = 0;
  for (let run = 0; run < 5000; run += 1) {
    const currency = currencies[run % currencies.length]!;
    const direction: OpenItemDirection =
      run % 2 === 0 ? 'receivable' : 'payable';
    const totalMinor = BigInt(int(1, 9_999_999));
    let item: FxOpenItem;
    try {
      item = issueOpenItem(
        {
          direction,
          currency,
          baseCurrency: 'CAD',
          totalMinor,
          documentDate: '2026-02-03',
          quote: Q('2026-02-03', factor(), currency),
        },
        UNITS,
      );
    } catch (error) {
      if (refusal('fx.baseAmountZero')(error)) continue;
      throw error;
    }
    const stored: StoredFxApplication[] = [];
    const posted: { settlement: FxSettlement; live: boolean }[] = [];
    for (let step = 0; step < 12; step += 1) {
      const open = openOf(item, stored);
      if (open.foreignMinor === 0n) break;
      const liveIndexes = stored.flatMap((s, i) => (s.live ? [i] : []));
      if (liveIndexes.length > 0 && random() < 0.15) {
        const i = liveIndexes[int(0, liveIndexes.length - 1)]!;
        stored[i] = { ...stored[i]!, live: false };
        posted[i] = { ...posted[i]!, live: false };
        continue;
      }
      const a =
        random() < 0.3
          ? open.foreignMinor
          : 1n + (BigInt(Math.floor(random() * 1e9)) % open.foreignMinor);
      let settlement: FxSettlement;
      try {
        settlement = settleOpenItem(
          item,
          stored,
          {
            currency,
            foreignMinor: a,
            settlementDate: '2026-03-02',
            quote: Q('2026-03-02', factor(), currency),
          },
          UNITS,
        );
      } catch (error) {
        if (refusal('fx.baseAmountZero')(error)) continue;
        throw error;
      }
      assert.equal(
        settlement.differenceMinor,
        settlement.settlementBaseMinor - settlement.releaseMinor,
        `run ${run}: difference`,
      );
      stored.push(settlement.stored);
      posted.push({ settlement, live: true });
      const after = openOf(item, stored);
      assert.deepEqual(after, settlement.after, `run ${run}: stored open`);
      assert.equal(
        controlBalance(item, posted),
        after.carriedMinor,
        `run ${run}: control base balance equals what is carried`,
      );
      if (after.foreignMinor === 0n) {
        closings += 1;
        assert.equal(
          controlBalance(item, posted),
          0n,
          `run ${run}: a closed item left a base residue`,
        );
      }
    }
  }
  assert.ok(closings > 1000, `only ${closings} items closed`);
});
