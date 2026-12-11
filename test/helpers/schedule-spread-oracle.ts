/**
 * SCHED-SPREAD-1: an independent reference for Spread (design §11 oracle 1).
 * Written from the design text, not from `packages/domain/src/schedules/spread.ts`:
 * days come from `Date.UTC`, every quantity is an exact rational, and the
 * floor is taken once per cumulative. It shares no code with Spread.
 */

/** An exact rational with a positive denominator. */
export class Q {
  readonly n: bigint;
  readonly d: bigint;
  constructor(n: bigint, d = 1n) {
    if (d === 0n) throw new Error('zero denominator');
    if (d < 0n) [n, d] = [-n, -d];
    const g = gcd(n < 0n ? -n : n, d);
    this.n = n / g;
    this.d = d / g;
  }
  plus(o: Q) {
    return new Q(this.n * o.d + o.n * this.d, this.d * o.d);
  }
  minus(o: Q) {
    return new Q(this.n * o.d - o.n * this.d, this.d * o.d);
  }
  times(o: Q) {
    return new Q(this.n * o.n, this.d * o.d);
  }
  over(o: Q) {
    return new Q(this.n * o.d, this.d * o.n);
  }
  gt(o: Q) {
    return this.n * o.d > o.n * this.d;
  }
  floor(): bigint {
    const q = this.n / this.d;
    return this.n < 0n && q * this.d !== this.n ? q - 1n : q;
  }
}
function gcd(a: bigint, b: bigint): bigint {
  while (b) [a, b] = [b, a % b];
  return a === 0n ? 1n : a;
}
const q = (n: bigint | number, d: bigint | number = 1n) =>
  new Q(BigInt(n), BigInt(d));

const DAY = 86_400_000;
const utc = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  const value = Date.UTC(2000, m! - 1, d!);
  // Date.UTC maps years 0-99 to 1900+; set the year explicitly.
  const at = new Date(value);
  at.setUTCFullYear(y!);
  return at.getTime() / DAY;
};
const iso = (day: number) => {
  const at = new Date(day * DAY);
  return `${String(at.getUTCFullYear()).padStart(4, '0')}-${String(at.getUTCMonth() + 1).padStart(2, '0')}-${String(at.getUTCDate()).padStart(2, '0')}`;
};
const lastOfMonth = (y: number, m0: number) => {
  const at = new Date(0);
  at.setUTCFullYear(y, m0 + 1, 0);
  return at.getTime() / DAY;
};

export interface OracleLine {
  readonly through: string;
  readonly cumulative: bigint;
}

/** Month ends from the start's month for `count` months. */
export function oracleMonthEnds(start: string, count: number): string[] {
  const [y, m] = start.split('-').map(Number);
  return Array.from({ length: count }, (_, k) =>
    iso(lastOfMonth(y!, m! - 1 + k)),
  );
}

export function oracleEqualPeriods(
  total: bigint,
  start: string,
  n: number,
): OracleLine[] {
  return oracleMonthEnds(start, n).map((through, k) => ({
    through,
    cumulative: q(total)
      .times(q(k + 1, n))
      .floor(),
  }));
}

export function oracleDaily(
  total: bigint,
  start: string,
  end: string,
): OracleLine[] {
  const s = utc(start);
  const last = utc(end) - 1;
  const days = utc(end) - s;
  const out: OracleLine[] = [];
  const [y, m] = start.split('-').map(Number);
  for (let k = 0; ; k += 1) {
    const day = Math.min(lastOfMonth(y!, m! - 1 + k), last);
    out.push({
      through: iso(day),
      cumulative: q(total)
        .times(q(day - s + 1, days))
        .floor(),
    });
    if (day === last) return out;
  }
}

/** Declining balance by the design text, rationals throughout. */
export function oracleDecliningBalance(input: {
  cost: bigint;
  salvage: bigint;
  life: number;
  start: string;
  rate: Q;
  formula: 'yearlyOpeningValue' | 'monthlyCompound';
  switchToStraightLine: boolean;
}): OracleLine[] {
  const base = input.cost - input.salvage;
  const throughs = oracleMonthEnds(input.start, input.life);
  const out: bigint[] = [];
  let switched: { from: number; at: bigint } | undefined;
  let opening = q(input.cost);
  // monthlyCompound: the remaining value B_k = cost x (1 - rate/12)^k, carried.
  const keep = q(1).minus(input.rate.over(q(12)));
  let remainingValue = q(input.cost);
  for (let k = 1; k <= input.life; k += 1) {
    const before = out[k - 2] ?? 0n;
    if ((k - 1) % 12 === 0) opening = q(input.cost - before);
    let c: bigint;
    if (switched) {
      c =
        switched.at +
        q(base - switched.at)
          .times(q(k - switched.from + 1, input.life - switched.from + 1))
          .floor();
    } else {
      if (input.formula === 'monthlyCompound')
        remainingValue = remainingValue.times(keep);
      const yearStart = q(input.cost).minus(opening).floor();
      let value =
        input.formula === 'yearlyOpeningValue'
          ? q(yearStart).plus(
              opening.times(input.rate).times(q(((k - 1) % 12) + 1, 12)),
            )
          : q(input.cost).minus(remainingValue);
      if (value.gt(q(base))) value = q(base);
      c = value.floor();
      const straight = q(base - before, input.life - k + 1);
      if (input.switchToStraightLine && straight.gt(q(c - before))) {
        switched = { from: k, at: before };
        c = before + straight.floor();
      }
    }
    if (k === input.life) c = base;
    out.push(c);
  }
  return out.map((cumulative, i) => ({ through: throughs[i]!, cumulative }));
}

/** Releases (design §2.3): the cumulative is floor(T x released so far / q). */
export function oracleReleases(
  total: bigint,
  denominator: bigint,
  releases: readonly { through: string; numerator: bigint }[],
): OracleLine[] {
  let released = q(0);
  return releases.map((release) => {
    released = released.plus(q(release.numerator, denominator));
    return {
      through: release.through,
      cumulative: q(total).times(released).floor(),
    };
  });
}

/** A civil date `days` after `date` (Date.UTC arithmetic). */
export function oracleAddDays(date: string, days: number): string {
  return iso(utc(date) + days);
}
