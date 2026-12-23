/**
 * FREIGHT-COST-1: this file's own arithmetic of a stock book with late costs,
 * in exact fractions, written from the rules and sharing no code with the
 * product: a take relieves its share of the pool, half up, the last unit takes
 * the rest; what comes back brings the cents due for everything back so far; a
 * late cost follows the goods it was added to through every take and return.
 */
type Fraction = readonly [bigint, bigint];
const gcd = (a: bigint, b: bigint): bigint => (b ? gcd(b, a % b) : a);
const reduce = (n: bigint, d: bigint): Fraction => {
  const g = gcd(n < 0n ? -n : n, d) || 1n;
  return [n / g, d / g];
};
const plus = ([a, b]: Fraction, [c, d]: Fraction) =>
  reduce(a * d + c * b, b * d);
const times = ([a, b]: Fraction, n: bigint, d: bigint) => reduce(a * n, b * d);
const halfUp = ([n, d]: Fraction) => (2n * n + d) / (2n * d);

export interface ModelSlip {
  readonly quantity: bigint;
  readonly cents: bigint;
  back: bigint;
  backCents: bigint;
}
export interface ModelLine {
  readonly id: string;
  readonly quantity: bigint;
  readonly unitCost: bigint;
  readonly cents: bigint;
  /** What went back to the supplier, or all of it when the arrival is void. */
  sent: bigint;
  sentCents: bigint;
}
type Event = { readonly day: string } & (
  | { readonly kind: 'in'; readonly line: ModelLine }
  | { readonly kind: 'out'; readonly slip: ModelSlip }
  | { readonly kind: 'back'; readonly slip: ModelSlip; readonly part: bigint }
  | { readonly kind: 'sent'; readonly line: ModelLine; readonly part: bigint }
);

export class ModelItem {
  onHand = 0n;
  cents = 0n;
  readonly events: Event[] = [];

  /** `unitCost` in ten-thousandths of a dollar. */
  receive(
    id: string,
    quantity: bigint,
    unitCost: bigint,
    day: string,
  ): ModelLine {
    const cents = halfUp([quantity * unitCost, 100n]);
    const line = { id, quantity, unitCost, cents, sent: 0n, sentCents: 0n };
    this.onHand += quantity;
    this.cents += cents;
    this.events.push({ kind: 'in', line, day });
    return line;
  }
  take(quantity: bigint, day: string): ModelSlip {
    const cents =
      quantity === this.onHand
        ? this.cents
        : halfUp([this.cents * quantity, this.onHand]);
    const slip = { quantity, cents, back: 0n, backCents: 0n };
    this.onHand -= quantity;
    this.cents -= cents;
    this.events.push({ kind: 'out', slip, day });
    return slip;
  }
  putBack(slip: ModelSlip, part: bigint, day: string): bigint {
    const due = halfUp([slip.cents * (slip.back + part), slip.quantity]);
    const cents = due - slip.backCents;
    slip.back += part;
    slip.backCents = due;
    this.onHand += part;
    this.cents += cents;
    this.events.push({ kind: 'back', slip, part, day });
    return cents;
  }
  /** Goods of one arrival leave at its own cents: what stays of it is its quantity at its cost, rounded once. */
  leaving(line: ModelLine, part: bigint): bigint {
    const stays = line.quantity - line.sent - part;
    return line.cents - line.sentCents - halfUp([stays * line.unitCost, 100n]);
  }
  /** Whether the rest could be stated: never less than nothing, and nothing on no goods. */
  sound(units: bigint, cents: bigint): boolean {
    return units > 0n ? cents >= 0n : units === 0n && cents === 0n;
  }
  send(line: ModelLine, part: bigint, day: string): bigint {
    const cents = this.leaving(line, part);
    line.sent += part;
    line.sentCents += cents;
    this.onHand -= part;
    this.cents -= cents;
    this.events.push({ kind: 'sent', line, part, day });
    return cents;
  }
  /** Goods taken since this place in the book that are not all back. */
  outSince(place: number): boolean {
    return this.events
      .slice(place)
      .some((e) => e.kind === 'out' && e.slip.back < e.slip.quantity);
  }
  /**
   * The cents of `share`, added to `line` now, that are still in stock. Each
   * unit in stock carries alike; a unit taken carries its part out and brings
   * it back; goods sent to the supplier carry nothing, and when nothing is
   * left in stock the rest belongs to the units that are out.
   */
  staying(line: string, share: bigint): bigint {
    let held = 0n;
    let stays: Fraction = [0n, 1n];
    const out = new Map<ModelSlip, { units: bigint; carries: Fraction }>();
    const minus = (a: Fraction, b: Fraction) => plus(a, [-b[0], b[1]]);
    for (const event of this.events) {
      if (event.kind === 'in') {
        held += event.line.quantity;
        if (event.line.id === line) stays = [share, 1n];
      } else if (event.kind === 'out') {
        const { quantity } = event.slip;
        const carries = times(stays, quantity, held);
        stays = minus(stays, carries);
        out.set(event.slip, { units: quantity, carries });
        held -= quantity;
      } else if (event.kind === 'back') {
        const of = out.get(event.slip)!;
        const brings = times(of.carries, event.part, of.units);
        stays = plus(stays, brings);
        of.carries = minus(of.carries, brings);
        of.units -= event.part;
        if (!of.units) out.delete(event.slip);
        held += event.part;
      } else held -= event.part;
      if (held === 0n && stays[0] > 0n) {
        const units = [...out.values()].reduce((sum, o) => sum + o.units, 0n);
        for (const of of out.values())
          of.carries = plus(of.carries, times(stays, of.units, units));
        stays = [0n, 1n];
      }
    }
    return halfUp(stays);
  }
}

/** Whole cents by largest remainder; equal remainders to the earlier line. */
export function modelSplit(total: bigint, weights: readonly bigint[]) {
  const whole = weights.reduce((a, b) => a + b, 0n);
  const parts = weights.map((w, at) => ({
    at,
    base: (total * w) / whole,
    rest: (total * w) % whole,
  }));
  let open = total - parts.reduce((a, p) => a + p.base, 0n);
  for (const part of [...parts].sort((a, b) =>
    a.rest === b.rest ? a.at - b.at : a.rest > b.rest ? -1 : 1,
  ))
    if (open > 0n) {
      part.base += 1n;
      open -= 1n;
    }
  return parts.map((p) => p.base);
}
