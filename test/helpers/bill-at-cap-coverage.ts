/**
 * BILL-AT-CAP-1, review round 2: a hire billed as Generate charges bills it,
 * draft by draft: what is stored is the coverage of the billing engine, a
 * draft made before a correction is stale, an issued line stays, a void frees
 * it. Beside `bill-at-cap.ts`, whose bills are all issued at once.
 */
import assert from 'node:assert/strict';
import {
  chargeSetOf,
  coverageEvidence,
  EMPTY_BILLING_COVERAGE,
  type BillingCoverage,
  type BillingCoverageLine,
} from '../../packages/canonical-model/src/billing-charge-set.js';
import { LONG } from './bill-at-cap.js';
import {
  at,
  cheapest,
  DAY,
  HOUR,
  review,
  type Prices,
  type Use,
} from './rate-start.js';

const MINUTE = 60_000;

export type Reviewed = ReturnType<typeof review>;
/** Cents billed above what the time costs until the review; 0n when none. */
export const overOf = (result: Reviewed) =>
  BigInt(('overBilled' in result && result.overBilled?.cents) || '0');

export function billing(agreed: number) {
  let coverage: BillingCoverage = EMPTY_BILLING_COVERAGE;
  let cursor = 1;
  const fence = () => ({
    recordId: 'hire',
    revision: 1,
    cursor: String(cursor),
  });
  const anchor = new Date(agreed).toISOString();
  const ask = (use: Use, asOf: number) => {
    const prior = coverageEvidence(coverage, fence(), anchor, 'c');
    const [live] = prior.allocations;
    return {
      prior,
      result: review(use, asOf, {
        cents: BigInt(live?.allocatedCents ?? '0'),
        occurrence: live?.occurrence,
        periodStart: prior.periodStart,
        pins: prior.termPins,
        pricedAt: prior.pricedAt,
      }),
    };
  };
  const relabel = (
    change: (line: BillingCoverageLine) => BillingCoverageLine,
  ) => {
    coverage = { ...coverage, lines: coverage.lines.map(change) };
  };
  return {
    /** The facts of the hire were corrected: drafts made before are stale. */
    corrected: () => void cursor++,
    issueAll: () => relabel((l) => (l.released ? l : { ...l, issued: true })),
    /** The issued invoice made last is voided, as its page does it. */
    voidLast: () => {
      const last = coverage.lines.findLast((l) => l.issued && !l.released);
      relabel((l) =>
        l.documentId === last?.documentId ? { ...l, released: true } : l,
      );
    },
    /** What stands on an invoice, in cents: draft lines included. */
    live: () =>
      coverage.lines
        .filter((l) => !l.released)
        .reduce((all, l) => all + Number(l.cents), 0),
    lines: () => coverage.lines.filter((l) => !l.released),
    ask: (use: Use, asOf: number) => ask(use, asOf).result,
    /** Pressed until nothing more is due, as one press of the list does. */
    press: (use: Use, asOf: number) => {
      const bills: number[] = [];
      for (let k = 0; k < 40; k++) {
        const { prior, result } = ask(use, asOf);
        const due = result.status === 'due' ? result : undefined;
        const closed =
          overOf(result) <= 0n &&
          !!due?.cycle &&
          Date.parse(due.cycle.end) > Date.parse(prior.periodStart);
        const set = chargeSetOf(
          due?.quote.lines ?? [],
          closed,
          coverage,
          fence(),
          // The days each line is for are another packet's test.
          { start: new Date(use.agreed).toISOString(), owed: () => null },
          overOf(result) > 0n,
        );
        if (set.status !== 'draft')
          return { bills, over: Number(overOf(result)), set, result };
        const id = `s${String(coverage.chargeSets.length)}`;
        const withdrawn = new Set(set.withdraw);
        const pricedAt = due?.quote.pricedAt;
        coverage = {
          revision: coverage.revision + 1,
          pinsCustomerId: 'c',
          termPins: due?.quote.terms ?? coverage.termPins,
          chargeSets: [
            ...coverage.chargeSets,
            { chargeSetId: id, cycleEnd: closed ? due!.cycle!.end : null },
          ],
          lines: [
            ...coverage.lines.map((line) =>
              withdrawn.has(line.lineId) ? { ...line, released: true } : line,
            ),
            ...set.lines.map((line, n) => ({
              ...line,
              lineId: `${id}:${String(n)}`,
              documentId: id,
              chargeSetId: id,
              issued: false,
              released: false,
              fence: { ...fence(), ...(pricedAt && { pricedAt }) },
            })),
          ],
        };
        bills.push(...set.lines.map((line) => Number(line.cents)));
      }
      throw new Error('a press that never ends');
    },
  };
}

const SETS: readonly Prices[] = [
  LONG,
  { hour: 25, day: 100, week: 400, fourWeek: 5000 },
  { day: 100, week: 400, fourWeek: 1000 },
  { hour: 10, day: 70, week: 290, fourWeek: 777 },
];
const AGREED = at('2026-05-04T10:00');

/**
 * Random hires, their bills drafts until somebody issues them, whose recorded
 * hand-over, pauses and return are corrected in between, also while the first
 * bill is a draft; some agreed until later than they come back, with that
 * time charged or not; some standing still for months. At every press:
 * 1. nothing goes wrong;
 * 2. a press that bills leaves no more billed than the time until now costs;
 * 3. nothing ended waits: all but the last 28 days, and every 28 charged days
 *    whose price is reached;
 * 4. what is billed above the time until now is said, to the cent.
 * The cost is this file's own: the search of `rate-start.ts` over the time
 * the facts of the moment charge.
 */
export function randomDrafts(seed: number, most: number, milliseconds: number) {
  const random = (n: number) => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return Math.floor((seed / 2_147_483_648) * n);
  };
  const until = performance.now() + milliseconds;
  const count = {
    hires: 0,
    presses: 0,
    corrections: 0,
    draftsCorrected: 0,
    voids: 0,
    untilAgreedEnd: 0,
    over: 0,
    longStill: 0,
  };
  for (; count.hires < most && performance.now() < until; count.hires++) {
    const prices = SETS[random(SETS.length)]!;
    const kind = random(3);
    const agreedEnd = AGREED + (7 + random(120)) * DAY;
    const late = [0, 10 * MINUTE, random(30) * DAY, random(600) * HOUR];
    let use: Use = {
      prices,
      agreed: AGREED,
      out: AGREED + late[random(late.length)]!,
      back: Infinity,
      schedule: 'days28Reached',
      pauses: [],
      ...(kind && { until: { at: agreedEnd, charged: kind === 1 } }),
    };
    if (kind === 1) count.untilAgreedEnd++;
    const on = billing(AGREED);
    const story: string[] = [];
    const told = (what: string, now: number) =>
      story.push(`${what} at ${new Date(now).toISOString()}`);
    /** The spans charged until `to`, under the facts of now. */
    const spans = (to: number) => {
      const charged =
        use.back <= to && use.until?.charged
          ? Math.max(use.back, use.until.at)
          : use.back;
      let from = use.out;
      const out: [number, number][] = [];
      for (const [a, b] of use.pauses!) {
        if (a > from) out.push([from, a]);
        from = Math.max(from, b);
      }
      if (from < charged) out.push([from, charged]);
      return out;
    };
    /** How long the hire was charged until `t`, as the facts are at `now`. */
    const active = (t: number, now: number) =>
      spans(now).reduce(
        (all, [a, b]) => all + Math.max(0, Math.min(b, t) - Math.min(a, t)),
        0,
      );
    let now = use.out;
    for (let step = 3 + random(14); step > 0; step--) {
      now += (1 + random(random(4) ? 12 * 24 : 40 * 24)) * HOUR;
      const what = random(9);
      const open = use.pauses!.at(-1)?.[1] === Infinity;
      const correct = (more: Partial<Use>, name: string) => {
        if (on.lines().some((line) => !line.issued)) count.draftsCorrected++;
        use = { ...use, ...more };
        on.corrected();
        count.corrections++;
        told(name, now);
      };
      const last = use.pauses!.reduce((far, [a, b]) => {
        return Math.max(far, b === Infinity ? a : b);
      }, use.out);
      const end = Math.min(now, use.back);
      if (what === 0 && use.back === Infinity && !open && now > last) {
        // Recorded up to 31 days late.
        const back = Math.max(last + HOUR, now - random(31 * 24) * HOUR);
        if (back <= now) correct({ back }, 'returned');
      } else if (what === 1) {
        const first = use.pauses![0]?.[0] ?? end;
        const out = Math.max(
          AGREED,
          use.out + (random(2) ? random(3) * 10 * MINUTE : -random(200) * HOUR),
        );
        if (out < first && out < end) correct({ out }, 'handed over');
      } else if (what === 2 && use.back === Infinity && !open) {
        const from = Math.max(last + HOUR, now - random(31 * 24) * HOUR);
        if (from < now)
          correct(
            { pauses: [...use.pauses!, [from, Infinity]] },
            'stands still',
          );
      } else if (what === 3 && open) {
        const from = use.pauses!.at(-1)![0];
        if (now - from > 60 * DAY) count.longStill++;
        const to = Math.max(from + HOUR, now - random(48) * HOUR);
        if (to <= now)
          correct(
            { pauses: [...use.pauses!.slice(0, -1), [from, to]] },
            'goes on',
          );
      } else if (what === 4 && use.pauses!.length)
        correct({ pauses: use.pauses!.slice(0, -1) }, 'pause taken off');
      else if (what === 5) {
        on.voidLast();
        count.voids++;
        told('voided', now);
      } else if (what === 6 && open) now += random(150) * DAY;
      const name = () =>
        JSON.stringify({ prices, use, story, now: new Date(now) });
      let pressed: ReturnType<typeof on.press>;
      try {
        pressed = on.press(use, now);
      } catch (error) {
        throw new Error(`a press fails: ${name()}`, { cause: error });
      }
      told(`pressed ${pressed.bills.join('+') || 'for nothing'}`, now);
      count.presses++;
      // Each length in charged time, on days of 24 hours (May to October).
      const length = active(now, now);
      const before = active(now - 28 * DAY, now);
      const blocks: number[] = [];
      for (let n = 28 * DAY; n < length + 28 * DAY; n += 28 * DAY)
        blocks.push(n);
      const asked = [...new Set([length, before, ...blocks])]
        .filter((n) => n > 0)
        .sort((a, b) => a - b);
      const costs = cheapest(
        prices,
        use.out,
        asked.map((n) => use.out + n),
      );
      const cost = (n: number) => (n > 0 ? costs[asked.indexOf(n)]! : 0);
      const live = on.live();
      const owed = cost(length);
      assert.equal(
        pressed.over,
        Math.max(0, live - owed),
        `too much is billed and not said: ${name()}`,
      );
      if (pressed.over) count.over++;
      if (pressed.bills.length)
        assert.ok(live <= owed, `more is billed than is owed: ${name()}`);
      for (const n of [before, ...blocks])
        if (cost(n) <= owed)
          assert.ok(live >= cost(n), `an ended period waits: ${name()}`);
      if (random(3)) {
        on.issueAll();
        told('issued', now);
      }
      if (now > AGREED + 170 * DAY) break;
    }
  }
  return count;
}
