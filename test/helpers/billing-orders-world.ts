/**
 * BILLING-FOLLOWUPS-1: one billed record in memory, taken through every order
 * of steps a person can take, with the calculation and the checks Generate
 * runs (a Generate here is the provider's order of work, by hand). It keeps
 * its own account of what each line charges and never reads the engine's.
 * Shared by `billing-cover-orders` and `billing-dates-orders`.
 */
import assert from 'node:assert/strict';

import { SERVICE_USE_SNAPSHOT_VERSION } from '../../packages/canonical-model/src/service-evidence.js';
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
import { runDays } from '../../packages/canonical-model/src/billing-cover.js';
import {
  BillingReviewRefusal,
  type BillingQuoteEvidence,
} from '../../packages/canonical-model/src/billing-evidence.js';
import {
  reviewArrearsCharges,
  type ServiceUseInput,
} from '../../packages/domain/src/billing/arrears.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';

export const DAYS = 14;
/** The day a press reads the record. */
export const TODAY = DAYS + 1;
const day = (n: number) =>
  new Date(
    Date.parse('2027-06-10T06:00:00.000Z') + n * 86_400_000,
  ).toISOString();
export const dayOf = (instant: string) =>
  (Date.parse(instant) - Date.parse(day(0))) / 86_400_000;

/** Two prices for the same days, and a weekly fee billed when a week begins. */
export type RuleId = 'daily' | 'weekly' | 'advance';
const RULE_IDS = ['daily', 'weekly', 'advance'] as const;
/** What one day costs under a rule, in cents. */
export const PER_DAY = { daily: 3000n, weekly: 2500n, advance: 2500n };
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
    // Only a bound plan may bill in advance.
    ...(id === 'advance' && {
      bindings: {
        quoteQueryId: 'q',
        evidenceQueryId: 's',
        agreedInterval: {
          customerFieldId: 'c',
          currencyFieldId: 'cur',
          startFieldId: 'a',
          endFieldId: 'b',
          zone: 'America/Edmonton',
        },
        arrearsSource: { kind: 'agreedInterval' },
        publishOperationId: 'p',
        overrideOperationId: 'o',
        assignmentOperationId: 'x',
        termsQueryId: 't',
        termsFieldId: 'tf',
      },
    }),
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
            timing: { when: id === 'advance' ? 'advance' : 'arrears' },
            occurrence: {
              kind: 'recurring',
              ...(id === 'advance' && { fixedFeeDuringPause: 'continue' }),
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
const RULES = {
  daily: rule('daily'),
  weekly: rule('weekly'),
  advance: rule('advance'),
};

/** The record's own dates, in days, each of which a person can correct. */
export interface Dates {
  readonly start: number;
  readonly end: number | null;
  /** When it is billed from hand-over to return. */
  readonly use: {
    readonly out: number;
    readonly back: number | null;
    /** Use has a counter of its own, beside the record's revision. */
    readonly cursor: number;
  } | null;
}

/** One record: its stored charges, and what each really was for. */
export interface World {
  readonly coverage: Readonly<Record<RuleId, BillingCoverage>>;
  /** The rules bound, oldest change first; rolling back drops the last. */
  readonly rules: readonly (readonly RuleId[])[];
  readonly revision: number;
  readonly units: bigint;
  /** REPEAT-BILL-1: how many units a day was first invoiced for, by rule and
   * day. A quantity changed since counts only for days without an entry. */
  readonly invoicedFor: ReadonlyMap<string, bigint>;
  readonly dates: Dates;
  /** A date can move, so this test counts money and days, never which day. */
  readonly moves: boolean;
  readonly made: number;
  /** When each line was drafted and released, by a clock of steps. */
  readonly clock: number;
  readonly stood: ReadonlyMap<string, { from: number; to: number | null }>;
  /** The press that drafted each line, and each plan with or without one. */
  readonly pressed: ReadonlyMap<string, string>;
  /** Cents of each day, per line, by this test's own arithmetic. */
  readonly truth: ReadonlyMap<string, readonly bigint[]>;
}
export const FRESH: Omit<World, 'rules'> = {
  coverage: {
    daily: EMPTY_BILLING_COVERAGE,
    weekly: EMPTY_BILLING_COVERAGE,
    advance: EMPTY_BILLING_COVERAGE,
  },
  dates: { start: 0, end: null, use: null },
  moves: false,
  pressed: new Map(),
  revision: 1,
  units: 1n,
  invoicedFor: new Map(),
  made: 0,
  truth: new Map(),
  clock: 0,
  stood: new Map(),
};
export const bound = (w: World) => w.rules.at(-1)!;
export const fenceOf = (w: World) => ({
  recordId: 'r',
  revision: w.revision,
  quantity: String(w.units),
  cursor: w.dates.use
    ? `use ${String(w.dates.use.cursor)}`
    : String(w.revision),
});
export const storedOf = (w: World) =>
  RULE_IDS.flatMap((planId) =>
    w.coverage[planId].lines.map((line) => {
      const { from, to } = w.stood.get(line.lineId)!;
      return {
        ...line,
        planId,
        quantity: line.fence.quantity,
        suppliedAt: day(from),
        releasedAt: to === null ? null : day(to),
        pressId: w.pressed.get(line.lineId)!,
      };
    }),
  );
export const linesOf = (w: World) =>
  storedOf(w).filter((line) => !line.released);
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
/** What a day costs: for the units it was first invoiced for, else for the
 * units the record has now. */
export const price = (w: World, planId: RuleId, d: number) =>
  PER_DAY[planId] *
  (planId === 'daily'
    ? (w.invoicedFor.get(`${planId} ${String(d)}`) ?? w.units)
    : 1n);
/** The cents a rule's standing lines charge for each day. */
export const charged = (w: World, planId: RuleId) =>
  Array.from({ length: DAYS }, (_, d) =>
    linesOf(w)
      .filter((line) => line.planId === planId)
      .reduce((sum, line) => sum + w.truth.get(line.lineId)![d]!, 0n),
  );

export type Pressed =
  | { readonly kind: 'done'; readonly world: World; readonly wrote: boolean }
  | {
      readonly kind: 'refused';
      readonly why: string;
      readonly charges: readonly Line[];
    };

/** The cents a new line charges for each day, by this test's own prices; the
 * line must charge exactly that and name those days. */
function daysOf(
  w: World,
  id: RuleId,
  line: Pick<Line, 'periodStart' | 'periodEnd' | 'cents'> & {
    readonly covers: NonNullable<Line['covers']>;
  },
  cycleEnd: string | undefined,
) {
  const standing = charged(w, id);
  // Time comes up to its whole total; a weekly price is its own week's.
  const from = id === 'daily' ? 0 : dayOf(line.periodStart);
  const to = id === 'daily' ? dayOf(cycleEnd!) : dayOf(line.periodEnd);
  const own = standing.map((held, d) =>
    d >= from && d < to ? price(w, id, d) - held : 0n,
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
  return own;
}

/** The use read of the record's booked unit, when it is billed by use. */
function useOf(w: World): ServiceUseInput | undefined {
  const { use } = w.dates;
  if (!use) return undefined;
  const owner = { entityId: 'e', recordId: 'r', companyId: 'c' };
  return {
    subjectId: 'unit',
    owner,
    snapshot: {
      schemaVersion: SERVICE_USE_SNAPSHOT_VERSION,
      owner,
      complete: true,
      cursor: String(use.cursor),
      asOf: day(TODAY),
      engagements: [
        {
          id: 'band',
          subjectId: 'unit',
          mode: 'actual',
          unit: 'each',
          agreedEnd: null,
          legs: [
            {
              id: 'leg',
              revision: '1',
              start: day(use.out),
              end: use.back === null ? null : day(use.back),
              quantity: String(w.units),
              unit: 'each',
            },
          ],
          pauses: [],
        },
      ],
    } as never,
  };
}

/** One Generate, as the provider runs it. */
export function press(w: World): Pressed {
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
  const plans = [];
  for (const id of bound(w)) {
    const coverage = w.coverage[id];
    const { plan, table } = RULES[id];
    if (unaccountedLines(liveCoverage(coverage, fence).live, plan).length)
      return refuse('billing.coverageUnknown');
    const prior = coverageEvidence(
      coverage,
      fence,
      day(w.dates.start),
      'account',
    );
    const end = w.dates.end === null ? null : day(w.dates.end);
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
      anchor: day(w.dates.start),
      zone: 'America/Edmonton',
      asOf: day(TODAY),
      periodStart: prior.periodStart,
      serviceEnd: end,
      basis: 'agreed',
      bands: [
        {
          id: 'band',
          quantity: String(w.units),
          intervals: [
            { id: 'leg', revision: '1', start: day(w.dates.start), end },
          ],
        },
      ],
      usage: [],
      pauses: [],
      assignments: [],
      tables: [table],
      allocations: prior.allocations,
      ...(prior.termPins.length && { termPins: prior.termPins }),
      billedQuantities: prior.billedQuantities,
    } as unknown as BillingQuoteEvidence;
    let review;
    const options: Parameters<typeof reviewArrearsCharges>[3] = {
      checkpoint: true,
    };
    try {
      review = reviewArrearsCharges(plan, evidence, useOf(w), options);
    } catch (error) {
      if (error instanceof BillingReviewRefusal) return refuse(error.code);
      throw error;
    }
    const due = review.status === 'due' ? review : undefined;
    const closed =
      !!due?.cycle && Date.parse(due.cycle.end) > Date.parse(prior.periodStart);
    const set = chargeSetOf(due?.quote.lines ?? [], closed, coverage, fence, {
      start: day(w.dates.start),
      owed: options.owed ?? (() => null),
    });
    if (set.status === 'refused') return refuse(set.reason);
    plans.push({
      planId: id,
      quantity: String(w.units),
      presses: new Set(
        coverage.chargeSets.map((s) => w.pressed.get(s.chargeSetId)!),
      ),
      runs: runDays(evidence),
      lines: set.status === 'draft' ? set.lines : [],
    });
    if (set.status === 'draft')
      reviews.push({ id, set, due, cycleEnd: closed ? due.cycle!.end : null });
  }
  const again = chargedBefore(stored, drafted, {
    plans,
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
  const pressed = new Map(w.pressed);
  const pressId = `P${String(++made)}`;
  for (const { id, set, due, cycleEnd } of reviews) {
    const old = coverage[id];
    const chargeSetId = `S${String(++made)}`;
    pressed.set(chargeSetId, pressId);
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
      pressed.set(lineId, pressId);
      const now = settleClock({ ...w, coverage, truth });
      const own = w.moves ? [] : daysOf(now, id, line, due?.cycle?.end);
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
    world: settleClock({ ...w, coverage, truth, pressed, made }),
    wrote: true,
  };
}

/** Change every line of some documents. */
export const mark = (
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
  const invoicedFor = new Map(w.invoicedFor);
  if (change.issued)
    for (const line of linesOf(w))
      if (documents.has(line.documentId) && !line.issued)
        for (const [d, cents] of (w.truth.get(line.lineId) ?? []).entries()) {
          const at = `${line.planId} ${String(d)}`;
          if (cents !== 0n && !invoicedFor.has(at))
            invoicedFor.set(at, BigInt(line.fence.quantity!));
        }
  return settleClock({
    ...w,
    invoicedFor,
    coverage: {
      daily: of(w.coverage.daily),
      weekly: of(w.coverage.weekly),
      advance: of(w.coverage.advance),
    },
  });
};
/** Whether a draft line can still be sent, as the refusal reads it. */
export const sendable = (w: World, line: Line) =>
  line.issued || sameFence(line.fence, fenceOf(w));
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
export const steps = (other: (now: readonly RuleId[]) => readonly RuleId[]) =>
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
    }),
  }) satisfies Record<string, (w: World) => World | null>;

/** Press until nothing is due; the refusal, or every finished day is billed. */
export function settle(w: World): Pressed {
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
    w.dates.start,
    w.dates.end,
    w.dates.use && [w.dates.use.out, w.dates.use.back],
    [...w.invoicedFor].map(([at, units]) => `${at} ${String(units)}`).sort(),
    RULE_IDS.map((id) => [
      w.coverage[id].termPins.length,
      w.coverage[id].chargeSets.map((set) => [
        set.cycleEnd,
        name(w.pressed.get(set.chargeSetId)!),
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
export function everyOrder(
  starts: readonly (readonly [string, World])[],
  taken: Record<string, (w: World) => World | null>,
  check: (w: World) => void,
  most = 5,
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
  for (let length = 0; length <= most; length += 1) {
    const next: typeof front = [];
    for (const { w, path } of front) {
      const key = keyOf(w);
      if (seen.has(key)) continue;
      seen.add(key);
      at(path, () => check(w));
      if (length === most) continue;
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
export const once = (
  w: World,
  step: (w: World) => World | null,
  times: number,
): World => (times === 0 ? w : once(step(w)!, step, times - 1));

/** What holds in every world, whatever the rules. */
export function noDayTwiceAndNoneLost(w: World) {
  for (const id of RULE_IDS)
    for (const [d, cents] of charged(w, id).entries())
      assert.ok(
        cents <= PER_DAY[id] * (id === 'daily' ? 2n : 1n),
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
    assert.deepEqual(
      days.map(String),
      days.map((_, d): string => String(price(settled.world, id, d))),
      why,
    );
  }
}
