/**
 * SHOP-PLAN-3: 1,000 made-up shops, each planned twice: by the plan, and by a
 * slow, simple check that knows nothing of it. The check has a table of
 * quarters of an hour for each machine, person and place, and tries for each
 * piece of work every quarter from the first one allowed, by walking through
 * it. Both must agree on every start, end, person and place: so nothing starts
 * before its last piece, its time or its place, no place is given twice, by
 * night too, and nothing could have started earlier.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  planWork,
  type WorkItem,
  type WorkResource,
} from '../../packages/canonical-model/src/work-plan.js';
import type {
  WorkPlace,
  WorkStanding,
} from '../../packages/canonical-model/src/work-plan-times.js';

const Q = 900;
const DAY = 96;
const DAYS = 35;
const END = DAYS * DAY;
/** Monday 8 June 2026, in seconds: the numbers are as large as real ones. */
const MONDAY = Date.parse('2026-06-08T00:00:00Z') / 1000;
const clock = (quarter: number) => MONDAY + quarter * Q;
const midnights = Array.from({ length: DAYS + 1 }, (_, n) => clock(n * DAY));

/** The same shops at every run. */
function dice(seed: number) {
  let s = seed * 2_654_435_761 + 12_345;
  return (n: number) => {
    s = (Math.imul(s ^ (s >>> 15), 2_246_822_507) + 1_013_904_223) >>> 0;
    return ((s ^ (s >>> 13)) >>> 0) % n;
  };
}
interface Thing {
  readonly id: string;
  readonly atOnce: number;
  readonly from: number;
  readonly until: number;
  readonly always: boolean;
  /** Booked by others: first quarter, last quarter (not in it). */
  readonly booked: readonly (readonly [number, number])[];
}
type Job = WorkItem & { readonly resourceId: string | null };
interface Shop {
  readonly things: readonly Thing[];
  readonly work: readonly Job[];
  readonly standing: readonly WorkStanding[];
}

function madeUp(seed: number): Shop {
  const roll = dice(seed);
  const maybe = <T>(one: number, of: () => T): T | null =>
    roll(one) === 0 ? of() : null;
  const bookings = (many: number) =>
    Array.from({ length: roll(many) }, () => {
      const from = roll(9 * DAY);
      return [from, from + 1 + roll(60)] as const;
    });
  const thing = (id: string, atOnce: number, many: number): Thing => ({
    id,
    atOnce,
    from: 24 + roll(12),
    until: 48 + roll(24),
    always: roll(8) === 0,
    booked: bookings(many),
  });
  const things = [
    ...Array.from({ length: 1 + roll(3) }, (_, n) =>
      thing(`machine${String(n)}`, 1 + (roll(4) ? 0 : 1), 3),
    ),
    ...Array.from({ length: 1 + roll(3) }, (_, n) =>
      thing(`person${String(n)}`, 1, 2),
    ),
    ...Array.from({ length: 1 + roll(2) }, (_, n) =>
      thing(`place${String(n)}`, 1 + roll(3), 4),
    ),
  ];
  const named = (kind: string) =>
    things.filter((t) => t.id.startsWith(kind)).map((t) => t.id);
  const one = (list: readonly string[]) => list[roll(list.length)]!;
  const [machines, people, places] = ['machine', 'person', 'place'].map(named);
  const n = 2 + roll(6);
  const id = (k: number) => `work${String(k)}`;
  const work = Array.from({ length: n }, (_, k): Job => {
    const needed = (1 + roll(40)) * Q;
    const phase = (
      ['quoted', 'agreed', 'agreed', 'agreed', 'started'] as const
    )[roll(5)]!;
    const stands = () => ({ seconds: roll(130) * Q, places: 1 });
    const only = maybe(2, (): WorkPlace => {
      const free = roll(2) === 0;
      return {
        resourceId: free ? null : one(places!),
        of: free ? places! : null,
        needed: null,
        only: true,
        stands: stands(),
      };
    });
    const helper = maybe(3, (): WorkPlace => {
      const free = roll(2) === 0;
      return {
        resourceId: free ? null : one(people!),
        of: free ? people! : null,
        needed: (1 + roll(20)) * Q,
      };
    });
    // Only of work before it in this list, so there is no circle.
    const awaited = (into: boolean) =>
      k > 0 && roll(3) === 0
        ? [
            {
              id: id(roll(k)),
              finished: false,
              ...(into && { quoteInto: true }),
            },
          ]
        : [];
    const done = maybe(6, () => ({
      id: 'gone',
      finished: true,
      done: {
        since: clock(-roll(100)),
        pass: roll(300) * Q,
        within: null,
      },
    }));
    // With no hours left nobody is needed any more.
    const used = roll(9) === 0;
    return {
      id: id(k),
      name: id(k),
      phase,
      resourceId: one(machines!),
      needed,
      done: used ? needed : 0,
      after: awaited(false)[0] ?? null,
      waits: [...awaited(false), ...awaited(false), ...(done ? [done] : [])],
      earliest: null,
      fixed: null,
      due: null,
      priority: maybe(2, () => 1 + roll(3)),
      since: null,
      booked: [],
      clockedBy: 'first',
      ...(roll(3) === 0 && { pass: roll(200) * Q }),
      ...(roll(4) === 0 && { stands: stands() }),
      ...(roll(5) === 0 && needed <= 20 * Q && { whole: true }),
      also: [...(helper && !used ? [helper] : []), ...(only ? [only] : [])],
    };
  });
  // A quote that says it goes into agreed work; nothing else is one here.
  const quotes = work.filter((w) => w.phase === 'quoted').map((w) => w.id);
  return {
    things,
    work: work.map((w) => ({
      ...w,
      waits: w.waits!.map((x) =>
        quotes.includes(x.id) && roll(2) === 0 ? { ...x, quoteInto: true } : x,
      ),
    })),
    standing: Array.from({ length: roll(3) }, (_, k) => ({
      id: `old${String(k)}`,
      resourceId: one(places!),
      of: null,
      until: clock(1 + roll(200)),
      places: 1,
    })),
  };
}

const opens = (t: Thing, q: number) => {
  const day = Math.floor(q / DAY);
  if (t.always) return true;
  const at = q % DAY;
  return day % 7 < 5 && at >= t.from && at < t.until;
};

/** The slow check. */
class Slow {
  /** Places left in each quarter, round the clock; far beyond the days too. */
  readonly left = new Map<string, number[]>();
  readonly ends = new Map<string, number>();
  readonly result: Record<string, string> = {};
  constructor(private readonly shop: Shop) {
    for (const t of shop.things) {
      const left = Array.from({ length: END + 400 }, () => t.atOnce);
      for (const [a, b] of t.booked)
        for (let q = a; q < b; q += 1) left[q] = Math.max(0, left[q]! - 1);
      this.left.set(t.id, left);
    }
    for (const s of [...shop.standing].sort((a, b) => (a.id < b.id ? -1 : 1)))
      this.take(s.resourceId!, 0, (s.until - MONDAY) / Q);
    this.plan();
  }
  private take(id: string, from: number, until: number) {
    const left = this.left.get(id)!;
    for (let q = from; q < until; q += 1) left[q] = Math.max(0, left[q]! - 1);
  }
  private free(id: string, from: number, until: number) {
    const left = this.left.get(id)!;
    for (let q = from; q < until; q += 1) if (left[q]! < 1) return false;
    return true;
  }
  private works(id: string, q: number) {
    return (
      q < END &&
      this.left.get(id)![q]! > 0 &&
      opens(
        this.shop.things.find((t) => t.id === id)!,
        q,
      )
    );
  }
  private awaited(w: Job) {
    return w.phase === 'started'
      ? []
      : [...(w.after ? [w.after] : []), ...w.waits!].filter(
          (a) => !a.finished && !(a.quoteInto === true && w.phase !== 'quoted'),
        );
  }
  /** The first quarter allowed by all it waits for, on this machine. */
  private floor(w: Job, machine = w.resourceId): number {
    const { work, things } = this.shop;
    const after = (id: string): number => {
      const before = work.find((x) => x.id === id)!;
      const pass = (before.pass ?? 0) / Q;
      if (before.done > 0)
        return Math.max(0, this.floor(before, machine), pass ? pass : 0);
      const end = this.ends.get(id)!;
      const same =
        before.resourceId === machine &&
        things.find((t) => t.id === machine)!.atOnce === 1;
      const rule = same ? end : (Math.floor((end - 1) / DAY) + 1) * DAY;
      return Math.max(rule, pass ? end + pass : 0);
    };
    return Math.max(
      0,
      ...this.awaited(w).map((a) => after(a.id)),
      ...(w.phase === 'started'
        ? []
        : w.waits!.flatMap((a) =>
            a.done
              ? [Math.ceil((a.done.since + a.done.pass - MONDAY) / Q)]
              : [],
          )),
    );
  }
  private plan() {
    const { work } = this.shop;
    const first = new Set(
      work.filter((w) => w.phase !== 'quoted').map((w) => w.id),
    );
    for (let size = -1; size !== first.size;) {
      size = first.size;
      for (const w of work)
        if (first.has(w.id)) for (const a of this.awaited(w)) first.add(a.id);
    }
    const rank = (w: Job) =>
      [
        first.has(w.id) ? 0 : 1,
        w.phase === 'quoted' ? 1 : 0,
        w.phase === 'started' ? 0 : 1,
        w.priority ?? 9,
        w.id,
      ].join(' ');
    // What has no hours left stands there now; a quote only when its turn comes.
    const byRule = (a: Job, b: Job) => {
      const [x, y] = [a, b].map((w) => rank(w).split(' ').slice(1).join(' '));
      return x! < y! ? -1 : 1;
    };
    for (const w of [...work].sort(byRule))
      if (w.done > 0 && w.phase !== 'quoted') this.stay(w);
    let left = [...work].sort((a, b) => (rank(a) < rank(b) ? -1 : 1));
    const known = (w: Job) => this.awaited(w).every((a) => a.id in this.result);
    while (left.length) {
      const w = left.find(known)!;
      left = left.filter((x) => x !== w);
      // What cannot be planned holds back all that waits for it.
      const lost = this.awaited(w).some((a) =>
        /never|waits/u.test(this.result[a.id]!),
      );
      if (lost) this.result[w.id] = 'waitsUnplanned';
      else if (w.done > 0) {
        this.result[w.id] = 'nothing left';
        if (w.phase === 'quoted') this.stay(w);
      } else this.place(w);
    }
  }
  /** With no hours left: its places are taken from now. */
  private stay(w: Job) {
    if (w.stands?.seconds) this.take(w.resourceId!, 0, w.stands.seconds / Q);
    for (const p of w.also!)
      if (p.only && p.stands!.seconds) {
        const until = p.stands!.seconds / Q;
        const id =
          p.resourceId ?? p.of!.find((one) => this.free(one, 0, until));
        if (id) this.take(id, 0, until);
      }
  }
  /** Walks through the work from this quarter: when it ends, or null. */
  private walk(w: Job, q: number, helper: string | null) {
    const hours = w.needed! / Q;
    const help = helper ? w.also!.find((p) => !p.only)!.needed! / Q : 0;
    const total = Math.max(hours, help);
    let [done, at] = [0, q];
    let lastOfMain = q;
    const [main, second]: [number[], number[]] = [[], []];
    for (; done < total && at < END; at += 1) {
      const ready =
        (done >= hours || this.works(w.resourceId!, at)) &&
        (done >= help || this.works(helper!, at));
      if (!ready) {
        if (at === q || w.whole) return null;
        continue;
      }
      if (done < hours) {
        main.push(at);
        lastOfMain = at + 1;
      }
      if (done < help) second.push(at);
      done += 1;
    }
    return done < total ? null : { end: at, lastOfMain, main, second };
  }
  private place(w: Job) {
    const helpers = w.also!.filter((p) => !p.only);
    const who = helpers.length
      ? (helpers[0]!.of ?? [helpers[0]!.resourceId!])
      : [null];
    const only = w.also!.find((p) => p.only && p.stands!.seconds > 0);
    const stay = (w.stands?.seconds ?? 0) / Q;
    for (let q = this.floor(w); q < END; q += 1) {
      let best: {
        run: NonNullable<ReturnType<Slow['walk']>>;
        helper: string | null;
        place: string | null;
      } | null = null;
      for (const helper of who) {
        const run = this.walk(w, q, helper);
        if (!run || (best && run.end >= best.run.end)) continue;
        const wait = w.phase !== 'started';
        if (
          wait &&
          stay &&
          !this.free(w.resourceId!, run.lastOfMain, run.end + stay)
        )
          continue;
        let place: string | null = null;
        if (only) {
          const until = run.end + only.stands!.seconds / Q;
          place =
            (only.of ?? [only.resourceId!]).find((id) =>
              this.free(id, run.end, until),
            ) ?? null;
          if (!place) {
            if (wait) continue;
            place = only.resourceId;
          }
        }
        best = { run, helper, place };
      }
      if (!best) continue;
      const { run, helper, place } = best;
      for (const at of run.main) this.take(w.resourceId!, at, at + 1);
      for (const at of run.second) this.take(helper!, at, at + 1);
      if (stay) this.take(w.resourceId!, run.lastOfMain, run.end + stay);
      if (place) this.take(place, run.end, run.end + only!.stands!.seconds / Q);
      this.ends.set(w.id, run.end);
      this.result[w.id] = [q, run.end, helper ?? '-', place ?? '-'].join(' ');
      return;
    }
    this.result[w.id] = 'never';
  }
}

const resourceOf = (t: Thing): WorkResource => {
  const cut = (from: number, until: number) => {
    const free: { from: number; until: number; places: number }[] = [];
    for (let q = from; q < until; q += 1) {
      const places = Math.max(
        0,
        t.atOnce - t.booked.filter(([a, b]) => q >= a && q < b).length,
      );
      const last = free.at(-1);
      if (last?.until === clock(q) && last.places === places) last.until += Q;
      else if (places)
        free.push({ from: clock(q), until: clock(q + 1), places });
    }
    return free;
  };
  return {
    id: t.id,
    atOnce: t.atOnce,
    down: false,
    round: cut(0, END),
    days: Array.from({ length: DAYS }, (_, day) => {
      const [from, until] = t.always
        ? [0, DAY]
        : day % 7 < 5
          ? [t.from, t.until]
          : [0, 0];
      const free = cut(day * DAY + from, day * DAY + until);
      const sum = (one: (g: (typeof free)[0]) => number) =>
        free.reduce((total, g) => total + (g.until - g.from) * one(g), 0);
      return {
        left: sum((g) => g.places),
        open: sum(() => 1),
        most: (until - from) * Q,
        opens: clock(day * DAY + from),
        free,
      };
    }),
  };
};

const NEVER = ['noRoom', 'placesNever', 'noWholeShift', 'placeNever'];

test('1,000 made-up shops: the plan is that of the slow, simple check, and nothing could start earlier', () => {
  const seen = { work: 0, waited: 0, kept: 0, marked: 0, several: 0 };
  for (let seed = 1; seed <= 1000; seed += 1) {
    const shop = madeUp(seed);
    const input = {
      today: '2026-06-08',
      resources: shop.things.map(resourceOf),
      midnights,
      now: MONDAY,
      standing: shop.standing,
    };
    const plan = planWork({ ...input, work: shop.work });
    assert.deepEqual(
      planWork({ ...input, work: [...shop.work].reverse() }),
      plan,
      `shop ${String(seed)}, the other way round`,
    );
    const slow = new Slow(shop);
    const got = Object.fromEntries([
      ...plan.notPlanned.map((n) => [
        n.id,
        NEVER.includes(n.reason) ? 'never' : n.reason,
      ]),
      ...plan.planned.map((p) => {
        const w = shop.work.find((x) => x.id === p.id)!;
        const at = w.also!.findIndex((x) => x.only);
        const place =
          at >= 0 && w.also![at]!.stands!.seconds > 0
            ? p.stands!.at.find((s) => s.resourceId.startsWith('place'))
            : undefined;
        return [
          p.id,
          p.places
            ? [
                (p.places.starts - MONDAY) / Q,
                (p.places.ends - MONDAY) / Q,
                p.places.also[0]?.resourceId ?? '-',
                place?.resourceId ?? '-',
              ].join(' ')
            : 'nothing left',
        ];
      }),
    ]);
    assert.deepEqual(got, slow.result, `shop ${String(seed)}`);
    for (const p of plan.planned) {
      seen.work += 1;
      if (p.stands?.waited) seen.waited += 1;
      if (p.stands?.at.length) seen.kept += 1;
      if (p.marks.includes('noPlaceAfter')) seen.marked += 1;
      if ((p.last?.length ?? 0) > 0) seen.several += 1;
    }
  }
  // The shops are full enough to ask the question.
  assert.ok(seen.work > 4000, JSON.stringify(seen));
  assert.ok(seen.waited > 300, JSON.stringify(seen));
  assert.ok(seen.kept > 1500, JSON.stringify(seen));
  assert.ok(seen.marked > 20, JSON.stringify(seen));
  assert.ok(seen.several > 800, JSON.stringify(seen));
});
