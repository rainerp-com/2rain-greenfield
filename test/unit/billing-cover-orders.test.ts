/**
 * BILLING-FOLLOWUPS-1 round 2: every order of up to five steps a person can
 * take on one record (bill, draft, change the rule, roll the change back,
 * retire the rule, void, edit the record, change its quantity) over two finished weeks, with the
 * calculation and the checks Generate runs, on stored charges in memory.
 *
 * The answer it is held to is worked out here, day by day, and never reads the
 * days the engine stored: after every step no day is charged at two prices
 * that replaced each other, nor twice by one rule; and pressing until nothing
 * is due leaves no finished day unbilled unless the press was refused by name.
 * A failure prints the order of steps.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  chargedBefore,
  chargeSetOf,
  coverageEvidence,
  EMPTY_BILLING_COVERAGE,
  liveCoverage,
  sameFence,
  unaccountedLines,
  type BillingCoverage,
} from '../../packages/canonical-model/src/billing-charge-set.js';
import {
  BillingReviewRefusal,
  type BillingQuoteEvidence,
} from '../../packages/canonical-model/src/billing-evidence.js';
import { reviewArrearsCharges } from '../../packages/domain/src/billing/arrears.js';
import { owedThrough } from '../../packages/domain/src/billing/running-total.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';

const DAYS = 14;
const day = (n: number) =>
  new Date(
    Date.parse('2027-06-10T06:00:00.000Z') + n * 86_400_000,
  ).toISOString();
const dayOf = (instant: string) =>
  (Date.parse(instant) - Date.parse(day(0))) / 86_400_000;

type RuleId = 'daily' | 'weekly';
/** What one day costs under a rule, in cents. */
const PER_DAY = { daily: 3000n, weekly: 2500n };
const rule = (id: RuleId) => {
  const amount = id === 'daily' ? '30' : '175';
  const { plan, digest } = compileRatePlan({
    schemaVersion: 'v6',
    id,
    version: '1',
    currency: 'CAD',
    serviceUnit: 'each',
    schedule: { kind: 'fixedDays', days: 7 },
    slots: [{ id: 'money', kind: 'money', currency: 'CAD', scale: 2 }],
    components: [
      id === 'daily'
        ? {
            id: 'time',
            kind: 'time',
            base: 'serviceInterval',
            stage: 'beforeMinimum',
            taxClassification: 'standard',
            rates: { day: 'money' },
            timing: { when: 'arrears' },
          }
        : {
            id: 'week',
            kind: 'fixed',
            base: 'enrollment',
            stage: 'afterCapBeforeTax',
            taxClassification: 'standard',
            amount: 'money',
            timing: { when: 'arrears' },
            occurrence: {
              kind: 'recurring',
              cadence: { kind: 'fixedDays', days: 7 },
            },
          },
    ],
  });
  const table = {
    schemaVersion: 'northstar.billing-rate-table/v1',
    publishedAt: '2020-01-01T00:00:00.000Z',
    version: 'a',
    planDigest: digest,
    currency: 'CAD',
    effectiveFrom: '2020-01-01T00:00:00.000Z',
    selector: { kind: 'base' },
    values: { money: amount },
  };
  return { plan, table };
};
const RULES = { daily: rule('daily'), weekly: rule('weekly') };

/** One record: its stored charges, and what each really was for. */
interface World {
  readonly coverage: Readonly<Record<RuleId, BillingCoverage>>;
  /** The rules bound, oldest change first; rolling back drops the last. */
  readonly rules: readonly (readonly RuleId[])[];
  readonly revision: number;
  readonly units: bigint;
  /** The quantity was changed: a running total then sets an amount billed too
   * much for one day against a day still owed, so only the sum is one. */
  readonly recounted: boolean;
  readonly made: number;
  /** When each line was drafted and released, by a clock of steps. */
  readonly clock: number;
  readonly stood: ReadonlyMap<string, { from: number; to: number | null }>;
  /** Cents of each day, per line, by this test's own arithmetic. */
  readonly truth: ReadonlyMap<string, readonly bigint[]>;
}
const FRESH: Omit<World, 'rules'> = {
  coverage: { daily: EMPTY_BILLING_COVERAGE, weekly: EMPTY_BILLING_COVERAGE },
  revision: 1,
  units: 1n,
  recounted: false,
  made: 0,
  truth: new Map(),
  clock: 0,
  stood: new Map(),
};
const bound = (w: World) => w.rules.at(-1)!;
const fenceOf = (w: World) => ({
  recordId: 'r',
  revision: w.revision,
  cursor: String(w.revision),
});
const storedOf = (w: World) =>
  (['daily', 'weekly'] as const).flatMap((planId) =>
    w.coverage[planId].lines.map((line) => {
      const { from, to } = w.stood.get(line.lineId)!;
      return {
        ...line,
        planId,
        suppliedAt: day(from),
        releasedAt: to === null ? null : day(to),
      };
    }),
  );
const linesOf = (w: World) => storedOf(w).filter((line) => !line.released);
/** The lines released since are given the moment it happened. */
const settleClock = (w: World): World => {
  const clock = w.clock + 1;
  const stood = new Map(w.stood);
  for (const { lines } of Object.values(w.coverage))
    for (const line of lines) {
      const known = stood.get(line.lineId) ?? { from: clock, to: null };
      stood.set(
        line.lineId,
        line.released && known.to === null ? { ...known, to: clock } : known,
      );
    }
  return { ...w, clock, stood };
};
type Line = ReturnType<typeof linesOf>[number];
const price = (w: World, planId: RuleId) =>
  PER_DAY[planId] * (planId === 'daily' ? w.units : 1n);
/** The cents a rule's standing lines charge for each day. */
const charged = (w: World, planId: RuleId) =>
  Array.from({ length: DAYS }, (_, d) =>
    linesOf(w)
      .filter((line) => line.planId === planId)
      .reduce((sum, line) => sum + w.truth.get(line.lineId)![d]!, 0n),
  );

type Pressed =
  | { readonly kind: 'done'; readonly world: World; readonly wrote: boolean }
  | {
      readonly kind: 'refused';
      readonly why: string;
      readonly charges: readonly Line[];
    };

/** One Generate, as the provider runs it. */
function press(w: World): Pressed {
  const refuse = (why: string, charges: readonly Line[] = []): Pressed => ({
    kind: 'refused',
    why,
    charges,
  });
  const drafted = bound(w).map((id) => RULES[id].plan);
  const live = linesOf(w);
  const stored = storedOf(w);
  const before = chargedBefore(stored, drafted);
  if (before) return refuse('billing.coverageUnknown', before.charges);
  const fence = fenceOf(w);
  const reviews = [];
  for (const id of bound(w)) {
    const coverage = w.coverage[id];
    const { plan, table } = RULES[id];
    if (unaccountedLines(liveCoverage(coverage, fence).live, plan).length)
      return refuse('billing.coverageUnknown');
    const prior = coverageEvidence(coverage, fence, day(0), 'account');
    const evidence = {
      schemaVersion: 'northstar.billing-quote-evidence/v1',
      release: 'r',
      sourceQueryId: 'q',
      sourceRevision: '1',
      cursor: '1',
      serviceId: 'r',
      companyId: 'c',
      tenantId: 't',
      environmentId: 'e',
      customerId: 'account',
      serviceUnit: 'each',
      currency: 'CAD',
      anchor: day(0),
      zone: 'America/Edmonton',
      asOf: day(DAYS + 1),
      periodStart: prior.periodStart,
      serviceEnd: null,
      basis: 'agreed',
      bands: [
        {
          id: 'band',
          quantity: String(w.units),
          intervals: [{ id: 'leg', revision: '1', start: day(0), end: null }],
        },
      ],
      usage: [],
      pauses: [],
      assignments: [],
      tables: [table],
      allocations: prior.allocations,
      ...(prior.termPins.length && { termPins: prior.termPins }),
    } as unknown as BillingQuoteEvidence;
    let review;
    try {
      review = reviewArrearsCharges(plan, evidence, undefined, {
        checkpoint: true,
      });
    } catch (error) {
      if (error instanceof BillingReviewRefusal) return refuse(error.code);
      throw error;
    }
    const due = review.status === 'due' ? review : undefined;
    const closed =
      !!due?.cycle && Date.parse(due.cycle.end) > Date.parse(prior.periodStart);
    const set = chargeSetOf(due?.quote.lines ?? [], closed, coverage, fence, {
      start: day(0),
      owed: owedThrough(plan, evidence),
    });
    if (set.status === 'refused') return refuse(set.reason);
    if (set.status === 'draft')
      reviews.push({ id, set, due, cycleEnd: closed ? due.cycle!.end : null });
  }
  const again = chargedBefore(stored, drafted, {
    lines: reviews.flatMap(({ id, set }) =>
      set.lines.map((line) => ({ ...line, planId: id })),
    ),
    withdrawn: new Set(reviews.flatMap(({ set }) => set.withdraw)),
  });
  if (again) return refuse('billing.coverageUnknown', again.charges);
  if (!reviews.length) return { kind: 'done', world: w, wrote: false };

  const heldBack = new Set(
    live
      .filter((line) => !line.issued && !bound(w).includes(line.planId))
      .map((line) => line.documentId),
  );
  const open = live.find(
    (line) => !line.issued && !heldBack.has(line.documentId),
  );
  let { made } = w;
  const documentId = open?.documentId ?? `D${String(++made)}`;
  const coverage = { ...w.coverage };
  const truth = new Map(w.truth);
  for (const { id, set, due, cycleEnd } of reviews) {
    const old = coverage[id];
    const chargeSetId = `S${String(++made)}`;
    coverage[id] = {
      ...old,
      revision: old.revision + 1,
      pinsCustomerId: 'account',
      termPins: due?.quote.terms ?? old.termPins,
      chargeSets: [...old.chargeSets, { chargeSetId, cycleEnd }],
      lines: old.lines.map((line) =>
        set.withdraw.includes(line.lineId) ? { ...line, released: true } : line,
      ),
    };
    for (const line of set.lines) {
      const lineId = `L${String(++made)}`;
      const now = settleClock({ ...w, coverage, truth });
      const standing = charged(now, id);
      // Time comes up to its whole total; a weekly price is its own week's.
      const from = id === 'daily' ? 0 : dayOf(line.periodStart);
      const to =
        id === 'daily' ? dayOf(due!.cycle!.end) : dayOf(line.periodEnd);
      const own = standing.map((held, d) =>
        d >= from && d < to ? price(w, id) - held : 0n,
      );
      assert.equal(
        own.reduce((sum, cents) => sum + cents, 0n),
        BigInt(line.cents),
        'a line must charge what its days cost, no more and no less',
      );
      for (const [d, cents] of own.entries())
        if (cents !== 0n)
          assert.ok(
            line.covers.some(([a, b]) => dayOf(a) <= d && d < dayOf(b)),
            `the days kept with a line must name day ${String(d)}`,
          );
      truth.set(lineId, own);
      coverage[id] = {
        ...coverage[id],
        lines: [
          ...coverage[id].lines,
          {
            lineId,
            documentId,
            chargeSetId,
            componentId: line.componentId,
            occurrence: line.occurrence,
            periodStart: line.periodStart,
            periodEnd: line.periodEnd,
            covers: line.covers,
            cents: line.cents,
            issued: false,
            released: false,
            fence,
          },
        ],
      };
    }
  }
  return {
    kind: 'done',
    world: settleClock({ ...w, coverage, truth, made }),
    wrote: true,
  };
}

/** Change every line of some documents. */
const mark = (
  w: World,
  documents: ReadonlySet<string>,
  change: { issued?: true; released?: true },
): World => {
  const of = (coverage: BillingCoverage): BillingCoverage => ({
    ...coverage,
    lines: coverage.lines.map((line) =>
      documents.has(line.documentId) && !line.released
        ? { ...line, ...change }
        : line,
    ),
  });
  return settleClock({
    ...w,
    coverage: { daily: of(w.coverage.daily), weekly: of(w.coverage.weekly) },
  });
};
/** Send every draft that can still be sent (`openItem.lineSourceChanged`). */
const issueAll = (w: World): World => {
  const lines = linesOf(w).filter((line) => !line.issued);
  const stale = new Set(
    lines
      .filter((line) => !sameFence(line.fence, fenceOf(w)))
      .map((line) => line.documentId),
  );
  return mark(
    w,
    new Set(lines.map((l) => l.documentId).filter((d) => !stale.has(d))),
    { issued: true },
  );
};
const documentsBy = (w: World, wanted: (line: Line) => boolean) =>
  linesOf(w)
    .filter(wanted)
    .sort((a, b) => dayOf(a.periodStart) - dayOf(b.periodStart))
    .map((line) => line.documentId);
const voidOne = (w: World, which: 0 | -1): World | null => {
  const document = documentsBy(w, (line) => line.issued).at(which);
  return document ? mark(w, new Set([document]), { released: true }) : null;
};

/** A step gives the next world, or null when it cannot be taken. */
const steps = (other: (now: readonly RuleId[]) => readonly RuleId[]) =>
  ({
    draft: (w) => {
      const pressed = bound(w).length ? press(w) : null;
      return pressed?.kind === 'done' && pressed.wrote ? pressed.world : null;
    },
    bill: (w) => {
      const pressed = bound(w).length ? press(w) : null;
      if (pressed?.kind !== 'done') return null;
      const sent = issueAll(pressed.world);
      return pressed.wrote || linesOf(w).some((line) => !line.issued)
        ? sent
        : null;
    },
    'change the rule': (w) => ({
      ...w,
      rules: [...w.rules, other(bound(w))],
    }),
    'roll back': (w) =>
      w.rules.length > 1 ? { ...w, rules: w.rules.slice(0, -1) } : null,
    'retire the rule': (w) =>
      bound(w).length ? { ...w, rules: [...w.rules, []] } : null,
    'void the first': (w) => voidOne(w, 0),
    'void the last': (w) => voidOne(w, -1),
    'edit the order': (w) => ({ ...w, revision: w.revision + 1 }),
    'change its quantity': (w) => ({
      ...w,
      revision: w.revision + 1,
      units: w.units === 1n ? 2n : 1n,
      recounted: true,
    }),
  }) satisfies Record<string, (w: World) => World | null>;

/** Press until nothing is due; the refusal, or every finished day is billed. */
function settle(w: World): Pressed {
  let now = w;
  for (let presses = 0; presses < 6; presses += 1) {
    const pressed = press(now);
    if (pressed.kind === 'refused') return pressed;
    now = pressed.world;
    if (!pressed.wrote) return pressed;
  }
  return assert.fail('pressing Generate must come to an end');
}

/** Everything a later step can see, without the numbers lines are given. */
function keyOf(w: World) {
  const names = new Map<string, string>();
  const name = (id: string) =>
    names.get(id) ?? (names.set(id, String(names.size)), names.get(id)!);
  return JSON.stringify([
    w.rules,
    String(w.units),
    w.recounted,
    (['daily', 'weekly'] as const).map((id) => [
      w.coverage[id].termPins.length,
      w.coverage[id].chargeSets.map((set) => [
        set.cycleEnd,
        w.coverage[id].lines
          .filter((line) => line.chargeSetId === set.chargeSetId)
          .map((line) =>
            line.released
              ? [
                  line.covers,
                  linesOf(w).map(
                    ({ lineId }) =>
                      w.stood.get(line.lineId)!.to! > w.stood.get(lineId)!.from,
                  ),
                ]
              : [
                  name(line.documentId),
                  line.occurrence,
                  line.periodStart,
                  line.periodEnd,
                  line.covers,
                  line.cents,
                  line.issued,
                  line.issued || sameFence(line.fence, fenceOf(w)),
                  w.truth.get(line.lineId)!.map(String),
                ],
          ),
      ]),
    ]),
  ]);
}

/** Walk every order; `check` sees each world once, with a shortest order. */
function everyOrder(
  starts: readonly (readonly [string, World])[],
  taken: Record<string, (w: World) => World | null>,
  check: (w: World) => void,
) {
  const seen = new Set<string>();
  let orders = 0;
  let front = starts.map(([name, w]) => ({ w, path: [name] }));
  const at = (path: readonly string[], act: () => void) => {
    try {
      act();
    } catch (error) {
      throw new Error(`${path.join(' > ')}: ${(error as Error).message}`, {
        cause: error,
      });
    }
  };
  for (let length = 0; length <= 5; length += 1) {
    const next: typeof front = [];
    for (const { w, path } of front) {
      const key = keyOf(w);
      if (seen.has(key)) continue;
      seen.add(key);
      at(path, () => check(w));
      if (length === 5) continue;
      for (const [name, step] of Object.entries(taken))
        at([...path, name], () => {
          const then = step(w);
          orders += 1;
          if (then) next.push({ w: then, path: [...path, name] });
        });
    }
    front = next;
  }
  return { worlds: seen.size, orders };
}
const once = (
  w: World,
  step: (w: World) => World | null,
  times: number,
): World => (times === 0 ? w : once(step(w)!, step, times - 1));

/** What holds in every world, whatever the rules. */
function noDayTwiceAndNoneLost(w: World) {
  for (const id of ['daily', 'weekly'] as const)
    for (const [d, cents] of charged(w, id).entries())
      assert.ok(
        cents <= (w.recounted ? PER_DAY[id] * 2n : price(w, id)),
        `day ${String(d)} is charged twice by one rule`,
      );
  if (!bound(w).length) return;
  const settled = settle(w);
  if (settled.kind === 'refused') {
    assert.match(settled.why, /^billing\./u);
    return;
  }
  for (const id of bound(w)) {
    const days = charged(settled.world, id);
    const why = `every finished day must be billed once by the ${id} rule, or refused by name`;
    if (!w.recounted)
      assert.deepEqual(
        days.map(String),
        days.map(() => String(price(w, id))),
        why,
      );
    assert.equal(
      days.reduce((sum, cents) => sum + cents, 0n),
      price(w, id) * BigInt(DAYS),
      why,
    );
  }
}

test('every order of five steps: a price that replaced another never bills a day the other billed, and no day is lost', (t) => {
  const taken = steps(([now]) => [now === 'daily' ? 'weekly' : 'daily']);
  const starts = (['daily', 'weekly'] as const).flatMap((id) => {
    const fresh: World = { ...FRESH, rules: [[id]] };
    return [
      [`${id} rule`, fresh],
      [`${id} rule, two weeks billed`, once(fresh, taken.bill, 2)],
    ] as const;
  });
  const oneprice = (w: World) => {
    const [daily, weekly] = [charged(w, 'daily'), charged(w, 'weekly')];
    for (let d = 0; d < DAYS; d += 1)
      assert.ok(
        daily[d] === 0n || weekly[d] === 0n,
        `day ${String(d)} is charged by the day and by the week`,
      );
  };
  const walked = everyOrder(starts, taken, (w) => {
    oneprice(w);
    noDayTwiceAndNoneLost(w);
    if (!bound(w).length) return;
    // Every refusal over old charges has a way out from where the record is.
    let now = w;
    for (let tries = 0; tries < 6; tries += 1) {
      const settled = settle(now);
      if (settled.kind === 'done') {
        oneprice(settled.world);
        return;
      }
      if (settled.why !== 'billing.coverageUnknown') return;
      const stale = settled.charges.find(
        (line) => !line.issued && !sameFence(line.fence, fenceOf(now)),
      );
      now = stale
        ? { ...now, rules: [...now.rules, [stale.planId]] }
        : mark(now, new Set(settled.charges.map((l) => l.documentId)), {
            issued: true,
            released: true,
          });
    }
    assert.fail('the ways out a refusal offers must lead out');
  });
  t.diagnostic(
    `${String(walked.orders)} orders, ${String(walked.worlds)} different records`,
  );
  assert.ok(walked.worlds > 500, 'the walk must reach many records');
});

test('every order of five steps: a weekly fee beside time, bound, rolled back or retired, never stops the time and is never charged twice', (t) => {
  const taken = steps((now) =>
    now.length === 2 ? ['daily'] : ['daily', 'weekly'],
  );
  const fresh: World = { ...FRESH, rules: [['daily']] };
  const both: World = { ...FRESH, rules: [['daily'], ['daily', 'weekly']] };
  const walked = everyOrder(
    [
      ['time', fresh],
      ['time and a weekly fee', both],
      ['time and a weekly fee, two weeks billed', once(both, taken.bill, 2)],
    ],
    taken,
    (w) => {
      noDayTwiceAndNoneLost(w);
      if (!bound(w).length) return;
      const settled = settle(w);
      assert.ok(
        settled.kind === 'done' || settled.why === 'billing.negativeDifference',
        `time beside a fee must go on: ${settled.kind === 'refused' ? settled.why : ''}`,
      );
    },
  );
  t.diagnostic(
    `${String(walked.orders)} orders, ${String(walked.worlds)} different records`,
  );
  assert.ok(walked.worlds > 500, 'the walk must reach many records');
});
