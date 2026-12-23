/**
 * EARLY-OUT-1, pure: what a hand-over before the agreed start charges from.
 * One start for the clock, the line and the evidence; the form, the preview,
 * the approver and the assistant; and the rules approved before the choice.
 * The sums over random hires are in early-out-sums.test.ts.
 *
 * Hires are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  staffDesignChoice,
  staffDesignControls,
} from '../../apps/web/src/staff-design-screen.js';
import {
  countedFromOtherStart,
  otherFormLines,
} from '../../packages/canonical-model/src/billing-charge-set.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  BILLING_EARLY_START_SURFACE_READER,
  BILLING_LINE_WORDS_LIMIT,
  billingReleaseTerms,
} from '../../packages/canonical-model/src/billing.js';
import { earlyHoursWords } from '../../packages/customization/src/early-start-words.js';
import { earlyHandOver } from '../../packages/canonical-model/src/billing-evidence.js';
import {
  applyCustomizationPatches,
  draftBookedRecord,
  DRAFTER_KINDS,
  draftPriceRule,
  EARLY_START_EFFECTS,
  earlyChargeWords,
  matchesPriceRule,
  pinCompiledPostings,
  preparePatchForRecording,
  priceRuleSentences,
  renderReleaseDiff,
  timeChargeWords,
  type CustomizationPatch,
  type EarlyStart,
  type PriceRuleChoice,
} from '../../packages/customization/src/index.js';
import { reviewArrearsCharges } from '../../packages/domain/src/billing/arrears.js';
import { replayBillingQuote } from '../../packages/domain/src/billing/quote.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import { Hire, planOf, type EarlyRule } from '../helpers/early-out.js';
import {
  at,
  DAY,
  FOUR,
  HOUR,
  ZONE,
  type Prices,
} from '../helpers/rate-start.js';

const START = at('2026-05-04T09:00');
const LONG = { start: START, end: START + 200 * DAY };
const rule = (
  early: EarlyStart,
  prices: Prices = FOUR,
  more: Partial<EarlyRule> = {},
): EarlyRule => ({ prices, schedule: 'days28', early, ...more });
const cents = (lines: readonly { readonly cents: string }[]) =>
  lines.map((line) => Number(line.cents));
const day = (value: string) => new Date(value).toISOString();

test('an hour early and still out after 28 days: billed under either choice, refused as before without one', () => {
  const asOf = START + 28 * DAY + HOUR;
  assert.throws(
    () => new Hire(rule('ask'), LONG, START - HOUR, null).press(asOf),
    {
      message:
        'billing.possessionBeforeStart: The booked unit was handed over on 4 May, 08:00, before this record starts (4 May, 09:00). Change its start to 4 May, 08:00, then generate charges again.',
    },
  );
  for (const [early, from] of [
    ['agreedStart', START],
    ['handOver', START - HOUR],
  ] as const) {
    const hire = new Hire(rule(early), LONG, START - HOUR, null);
    assert.equal(hire.press(from + 28 * DAY - 1), null, 'billed too soon');
    const bill = hire.press(from + 28 * DAY)!;
    assert.deepEqual(cents(bill.lines), [100000]);
    // One start: the clock, the line, its days, the window and the evidence.
    const [line] = bill.lines;
    const opened = new Date(from).toISOString();
    assert.equal(line!.periodStart, opened);
    assert.equal(line!.periodEnd, new Date(from + 28 * DAY).toISOString());
    assert.deepEqual(line!.covers, [[line!.periodStart, line!.periodEnd]]);
    assert.equal(bill.quote.timeWindows![0]!.from!.at, opened);
    assert.equal(bill.evidence.anchor, opened);
    assert.deepEqual(earlyHandOver(bill.evidence), {
      out: new Date(START - HOUR).toISOString(),
      agreed: new Date(START).toISOString(),
      from: early,
    });
    assert.equal(
      replayBillingQuote(bill.quote).resultDigest,
      bill.quote.resultDigest,
    );
  }
});

test('the hour before the start is charged only when the rule says so', () => {
  const prices = { hour: 25 };
  const back = START + 3 * HOUR;
  const total = (early: EarlyStart, quantity?: string) => {
    const hire = new Hire(
      rule(early, prices, { schedule: 'end' }),
      { start: START, end: START + DAY },
      START - HOUR,
      back,
      quantity,
    );
    return cents(hire.pressAll(back + HOUR));
  };
  assert.deepEqual(total('agreedStart'), [7500]);
  assert.deepEqual(total('handOver'), [10000]);
  assert.deepEqual(total('agreedStart', '3'), [22500]);
  assert.deepEqual(total('handOver', '3'), [30000]);
});

test('back before the agreed start: the hand-over is charged, the agreed start says there is no time to charge', () => {
  const agreed = { start: START, end: START + 5 * DAY };
  const early = (
    choice: EarlyStart,
    bill: EarlyRule['bill'] = 'actualEnd',
    asOf = START + 6 * DAY,
  ) => {
    const hire = new Hire(
      rule(choice, { hour: 25 }, { schedule: 'end', bill }),
      agreed,
      START - 5 * HOUR,
      START - 2 * HOUR,
    );
    return cents(hire.pressAll(asOf));
  };
  assert.deepEqual(early('handOver'), [7500]);
  // Due at once, also before the agreed start has come.
  assert.deepEqual(early('handOver', 'actualEnd', START - HOUR), [7500]);
  assert.throws(() => early('agreedStart'), {
    message:
      'billing.returnedBeforeStart: The booked unit came back on 4 May, 07:00, before the agreed start (4 May, 09:00), and this rule charges from the agreed start, so there is no time to charge. To charge the time it was out, change the start to 4 May, 04:00, then generate charges again.',
  });
  // Billed to the agreed end: that time is owed whichever start it has.
  assert.deepEqual(early('agreedStart', 'agreedEnd'), [5 * 24 * 2500]);
  assert.deepEqual(early('handOver', 'agreedEnd'), [(5 * 24 + 5) * 2500]);
});

test('month by month, each billed month keeps its own price when the start moves', () => {
  const dear = { day: 200 };
  for (const [from, to] of [
    [-HOUR, HOUR],
    [HOUR, -HOUR],
    [-2 * DAY, 0],
  ] as const) {
    const hire = new Hire(
      rule('handOver', { day: 100 }, { schedule: 'month' }),
      LONG,
      START + from,
      null,
    );
    // The second month has a price of its own, published before it began.
    const second = START - 3 * DAY + 31 * DAY;
    hire.published.push({ prices: dear, from: second, at: START + DAY });
    const now = START + 63 * DAY;
    hire.pressAll(now);
    const kept = cents(hire.live);
    // 31 days of May at 100, 30 days of June at 200.
    assert.deepEqual(kept, [310000, 600000]);
    hire.published.push({ prices: { day: 900 }, from: 0, at: now });
    hire.correct({ out: START + to });
    let added: readonly number[] = [];
    try {
      added = cents(hire.pressAll(now + HOUR));
    } catch (error) {
      // Two days are two days of May in June: neither price is right.
      assert.match(
        (error as Error).message,
        to - from >= DAY
          ? /^billing\.movedAcrossPrices: /u
          : /^billing\.negativeDifference$/u,
      );
    }
    assert.ok(
      added.reduce((a, b) => a + b, 0) <= 20000,
      `billed months were priced anew: ${JSON.stringify(added)}`,
    );
  }
});

test('after a correction one press still bills the next period', () => {
  for (const early of ['agreedStart', 'handOver'] as const)
    for (const [from, to] of [
      [-HOUR, HOUR],
      [HOUR, -HOUR],
    ] as const) {
      const hire = new Hire(
        rule(early, { day: 100 }),
        LONG,
        START + from,
        null,
      );
      hire.press(START + 29 * DAY);
      assert.deepEqual(cents(hire.live), [280000]);
      hire.correct({ out: START + to });
      const next = hire.press(START + 57 * DAY)!;
      assert.equal(hire.billed, 560000, `${early} ${String(from)}`);
      assert.equal(next.lines.length, 1);
    }
});

test('voided and billed again: the same time and the same amount', () => {
  for (const early of ['agreedStart', 'handOver'] as const) {
    const hire = new Hire(rule(early), LONG, START - HOUR, null);
    const asOf = START + 57 * DAY;
    const first = cents(hire.pressAll(asOf));
    hire.void();
    const again = hire.pressAll(asOf);
    assert.equal(
      cents(again).reduce((a, b) => a + b, 0),
      first.reduce((a, b) => a + b, 0),
    );
    assert.equal(
      again.map((line) => line.periodStart).sort()[0],
      new Date(early === 'handOver' ? START - HOUR : START).toISOString(),
    );
  }
});

test('a recurring fee whose periods a corrected hand-over moved is refused with a way out that works', () => {
  const { plan: base } = planOf(rule('handOver', { day: 100 }));
  const { plan, digest } = compileRatePlan({
    ...base,
    components: [
      ...base.components,
      {
        id: 'fee',
        kind: 'fixed',
        base: 'enrollment',
        stage: 'afterCapBeforeTax',
        taxClassification: 'standard',
        amount: 'price',
        occurrence: {
          kind: 'recurring',
          cadence: { kind: 'fixedDays', days: 28 },
        },
      },
    ],
  });
  const review = (
    out: number,
    prior?: Extract<ReturnType<typeof reviewArrearsCharges>, { status: 'due' }>,
  ) => {
    const { evidence } = new Hire(
      rule('handOver', { day: 100 }),
      LONG,
      out,
      null,
    ).review(START);
    const owner = { entityId: 'hires', recordId: 'hire', companyId: 'c' };
    const asOf = new Date(START + 30 * DAY).toISOString();
    return reviewArrearsCharges(
      plan,
      {
        ...evidence,
        tables: evidence.tables.map((t) => ({ ...t, planDigest: digest })),
        anchor: new Date(START).toISOString(),
        agreedStart: undefined,
        periodStart: new Date(START).toISOString(),
        serviceEnd: new Date(LONG.end).toISOString(),
        asOf,
        ...(prior && {
          termPins: prior.quote.terms,
          allocations: prior.quote.lines.map((l) => ({
            componentId: l.componentId,
            occurrence: l.occurrence,
            allocatedCents: l.entitlementCents,
            reservedCents: '0',
          })),
        }),
      },
      {
        snapshot: {
          schemaVersion: 'northstar.service-use/v1',
          owner,
          asOf,
          cursor: '1',
          complete: true,
          engagements: [
            {
              id: 'booking',
              subjectId: 'slot',
              mode: 'actual',
              unit: 'each',
              legs: [
                {
                  id: 'leg',
                  revision: '1',
                  start: new Date(out).toISOString(),
                  end: null,
                  quantity: '1',
                  unit: 'each',
                },
              ],
              pauses: [],
            },
          ],
        },
        subjectId: 'slot',
        owner,
        earlyReturn: { bill: 'actualEnd' },
        earlyHandOver: 'handOver',
      },
      {
        checkpoint: prior !== undefined,
        billedFrom: [START - HOUR].map((at) => ({
          at: new Date(at).toISOString(),
          through: new Date(at + 28 * DAY).toISOString(),
          days: [
            [
              new Date(at).toISOString(),
              new Date(at + 28 * DAY).toISOString(),
            ] as const,
          ],
        })),
      },
    );
  };
  const billed = review(START - HOUR);
  assert.ok(billed.status === 'due');
  assert.throws(() => review(START - 2 * HOUR, billed), {
    message: /^billing\.issuedChargesUnmatched: .*Void those charges, then/u,
  });
});

test('the line says since when it is out and from when it is charged', () => {
  const out = day('2026-05-04T14:00:00Z');
  const agreed = day('2026-05-04T15:00:00Z');
  const said = (from: 'agreedStart' | 'handOver', since = out) =>
    earlyChargeWords({ out: since, agreed, from }, ZONE);
  assert.equal(
    said('agreedStart'),
    'Out since 4 May, 08:00, charged from the agreed 09:00.',
  );
  assert.equal(
    said('handOver'),
    'Out since 4 May, 08:00, charged from then, before the agreed 09:00.',
  );
  assert.equal(
    said('agreedStart', day('2026-05-03T23:00:00Z')),
    'Out since 3 May, 17:00, charged from the agreed start on 4 May, 09:00.',
  );
  // It is said with one price too, and never pushed out by a long reason.
  const one = planOf(rule('agreedStart', { day: 100 })).plan;
  const none = { before: '0', now: '0' };
  assert.equal(timeChargeWords(one, [], none), null);
  assert.equal(
    timeChargeWords(one, [], none, said('agreedStart')),
    said('agreedStart'),
  );
  const hire = new Hire(rule('agreedStart'), LONG, START - DAY, null);
  for (let k = 1; k < 7; k++) {
    const bill = hire.press(START + 28 * k * DAY + HOUR)!;
    const words = timeChargeWords(
      planOf(hire.rule).plan,
      bill.quote.timeWindows!,
      {
        before: bill.quote.lines[0]!.allocatedCents,
        now: bill.quote.lines[0]!.differenceCents,
      },
      said('agreedStart'),
    )!;
    assert.ok(words.startsWith(said('agreedStart') + ' '), words);
    assert.ok(words.length <= BILLING_LINE_WORDS_LIMIT, words);
  }
});

test('a rule that chose nothing keeps its bytes, and an older program refuses one that chose', () => {
  const floor = (early: EarlyStart) =>
    billingReleaseTerms([planOf(rule(early, { day: 100 })).plan]).floor;
  const source = (early: EarlyStart) =>
    planOf(rule(early)).plan.bindings!.arrearsSource;
  assert.ok(floor('ask') < BILLING_EARLY_START_SURFACE_READER);
  assert.ok(!('earlyHandOver' in source('ask')!));
  for (const early of ['agreedStart', 'handOver'] as const) {
    assert.equal(floor(early), BILLING_EARLY_START_SURFACE_READER);
    assert.deepEqual(source(early), {
      ...source('ask'),
      earlyHandOver: early,
    });
  }
});

test('a rule made again with the other choice does not count billed time anew', () => {
  const live = (early: EarlyStart) => {
    const hire = new Hire(rule(early), LONG, START - HOUR, null);
    hire.press(START + 29 * DAY);
    assert.equal(hire.live.length, 1);
    return hire.live;
  };
  const agreed = live('agreedStart'),
    out = live('handOver');
  assert.equal(countedFromOtherStart(agreed, false).length, 0);
  assert.equal(countedFromOtherStart(out, true).length, 0);
  assert.equal(countedFromOtherStart(agreed, true).length, 1);
  assert.equal(countedFromOtherStart(out, false).length, 1);
  // Made again with another start AND another form: either check finds it.
  const months = planOf(rule('agreedStart', FOUR, { eachPeriod: true })).plan;
  assert.equal(otherFormLines(out, months).length, 1);
  assert.equal(countedFromOtherStart(out, false).length, 1);
});

test('before the yes: the time before the agreed start is free or charged, as the rule says, with its day when it is another', () => {
  const at = { out: START - HOUR, agreed: START };
  assert.equal(
    earlyHoursWords('handOver', at, ZONE),
    'The contract starts at 09:00. This time is charged from 08:00.',
  );
  assert.equal(
    earlyHoursWords('agreedStart', at, ZONE),
    'The contract starts at 09:00. It is charged from then: the time before is not charged.',
  );
  assert.equal(
    earlyHoursWords('handOver', { ...at, out: START - DAY }, ZONE),
    'The contract starts at 4 May, 09:00. This time is charged from 3 May, 09:00.',
  );
});

// ------------------------------------------------ the form and its readers

type Row = Record<string, unknown>;
const NS = 'northstar.app:';
const stored = (authored: Row, change: CustomizationPatch) => {
  const recorded = preparePatchForRecording(change);
  const result = applyCustomizationPatches(
    authored,
    [recorded],
    undefined,
    true,
  );
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 800));
  const patch = pinCompiledPostings(
    recorded,
    normalizeApplicationPackage(result.authored) as never,
  );
  assert.ok(patch);
  return { patch, authored: result.authored as Row };
};
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const visits = stored(
  base,
  draftBookedRecord(base, {
    label: 'Service visits',
    customer: { target: NS + 'entity.party', label: 'Customer' },
    booked: { newLabel: 'Rooms' },
  }),
).authored;
const choice = (over: Partial<PriceRuleChoice> = {}): PriceRuleChoice => ({
  record: NS + 'entity.custom_service_visits',
  name: 'Daily rate',
  unit: 'day',
  schedule: 'days28',
  currency: 'CAD',
  customer: NS + 'relation.custom_service_visits_customer',
  currencyField: NS + 'field.custom_service_visits_currency',
  start: NS + 'field.custom_service_visits_starts_at',
  end: NS + 'field.custom_service_visits_ends_at',
  zone: ZONE,
  slot: NS + 'slot.custom_service_visits_rooms',
  early: 'actualEnd',
  invoice: { newLabel: 'Visit invoice', prefix: 'VI' },
  ...over,
});
const bound = (change: CustomizationPatch) => {
  const member = change.kind === 'changeSet' && change.patches.at(-1);
  assert.ok(member && member.kind === 'bindRatePlan');
  return member;
};

test('the form drafts each choice, the worker rebuilds it, and no choice is the rule as it was', () => {
  const before = draftPriceRule(visits, choice());
  assert.deepEqual(bound(before).source, {
    kind: 'bookingPossession',
    slotId: choice().slot,
    earlyReturn: { bill: 'actualEnd' },
  });
  assert.ok(!('wordsField' in bound(before).drafts!));
  assert.deepEqual(
    draftPriceRule(visits, choice({ earlyStart: 'ask' })),
    before,
  );
  for (const earlyStart of ['agreedStart', 'handOver'] as const) {
    const change = draftPriceRule(visits, choice({ earlyStart }));
    const { source, drafts } = bound(change);
    assert.deepEqual(source, {
      ...bound(before).source,
      earlyHandOver: earlyStart,
    });
    // One price has no reason to give, but this line says from when.
    assert.ok(drafts!.wordsField);
    assert.ok(matchesPriceRule(visits, stored(visits, change).patch));
  }
  // The agreed time has no hand-over, so there is nothing to choose.
  const { slot, ...agreed } = choice({ earlyStart: 'handOver' });
  assert.ok(slot);
  assert.deepEqual(bound(draftPriceRule(visits, agreed)).source, {
    kind: 'agreedInterval',
  });
});

test('the preview, the approver and the assistant say what each choice does', () => {
  const said = (earlyStart?: EarlyStart) =>
    priceRuleSentences(visits, choice(earlyStart && { earlyStart }));
  const approver = (earlyStart?: EarlyStart) =>
    renderReleaseDiff({
      diff: { changes: [] },
      storage: [],
      from: normalizeApplicationPackage(visits),
      to: normalizeApplicationPackage(
        stored(
          visits,
          draftPriceRule(visits, choice(earlyStart && { earlyStart })),
        ).authored,
      ),
    } as never).text;
  for (const earlyStart of ['agreedStart', 'handOver'] as const) {
    assert.ok(said(earlyStart).includes(EARLY_START_EFFECTS[earlyStart]));
    assert.ok(
      approver(earlyStart).includes(EARLY_START_EFFECTS[earlyStart]),
      'the approver is not told what an early hand-over charges',
    );
  }
  assert.match(
    EARLY_START_EFFECTS.handOver,
    /the customer pays for time before the agreed start/u,
  );
  assert.ok(said().includes(EARLY_START_EFFECTS.ask));
  // Rules approved before the choice are described with the words they had.
  assert.doesNotMatch(approver(), /goes out earlier/u);
  const { input, guidance } = DRAFTER_KINDS.bindRatePlan;
  assert.match(guidance, /earlyHandOver .* agreedStart unless/u);
  // What the assistant writes has no version of the change kind.
  const { schemaVersion, ...member } = bound(
    draftPriceRule(visits, choice({ earlyStart: 'agreedStart' })),
  );
  assert.ok(schemaVersion);
  assert.ok(input.safeParse(member).success, 'the assistant cannot draft it');
});

test('the posted choice round-trips; an older form keeps what it said; anything else is refused', () => {
  const posted = (earlyStart?: EarlyStart): Record<string, string> => ({
    previewBase: 'a'.repeat(64),
    ...Object.fromEntries(
      staffDesignControls({
        kind: 'priceRule',
        ...choice(earlyStart && { earlyStart }),
      }),
    ),
  });
  for (const earlyStart of ['agreedStart', 'handOver'] as const)
    assert.deepEqual(staffDesignChoice(posted(earlyStart)), {
      kind: 'priceRule',
      ...choice({ earlyStart }),
    });
  const asked = { kind: 'priceRule', ...choice() };
  assert.deepEqual(staffDesignChoice(posted('ask')), asked);
  const { designEarlyStart, ...older } = posted('ask');
  assert.equal(designEarlyStart, 'ask');
  assert.deepEqual(staffDesignChoice(older), asked);
  assert.equal(
    staffDesignChoice({ ...older, designEarlyStart: 'yesterday' }),
    null,
  );
});
