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
type Event =
  | { readonly kind: 'in'; readonly quantity: bigint; readonly line: string }
  | { readonly kind: 'out'; readonly slip: ModelSlip }
  | { readonly kind: 'back'; readonly slip: ModelSlip; readonly part: bigint };

export class ModelItem {
  onHand = 0n;
  cents = 0n;
  readonly events: Event[] = [];
  readonly slips: ModelSlip[] = [];

  /** `unitCost` in ten-thousandths of a dollar; returns the cents booked. */
  receive(line: string, quantity: bigint, unitCost: bigint): bigint {
    const cents = halfUp([quantity * unitCost, 100n]);
    this.onHand += quantity;
    this.cents += cents;
    this.events.push({ kind: 'in', quantity, line });
    return cents;
  }
  take(quantity: bigint): ModelSlip {
    const cents =
      quantity === this.onHand
        ? this.cents
        : halfUp([this.cents * quantity, this.onHand]);
    const slip = { quantity, cents, back: 0n, backCents: 0n };
    this.onHand -= quantity;
    this.cents -= cents;
    this.slips.push(slip);
    this.events.push({ kind: 'out', slip });
    return slip;
  }
  putBack(slip: ModelSlip, part: bigint): bigint {
    const due = halfUp([slip.cents * (slip.back + part), slip.quantity]);
    const cents = due - slip.backCents;
    slip.back += part;
    slip.backCents = due;
    this.onHand += part;
    this.cents += cents;
    this.events.push({ kind: 'back', slip, part });
    return cents;
  }
  /** The cents of `share`, added to `line` now, that are still in stock. */
  staying(line: string, share: bigint): bigint {
    let held = 0n;
    let stays: Fraction = [0n, 1n];
    let seen = false;
    const gone = new Map<
      ModelSlip,
      { took: Fraction; back: bigint; restored: Fraction }
    >();
    for (const event of this.events)
      if (event.kind === 'in') {
        held += event.quantity;
        if (event.line === line) {
          stays = [share, 1n];
          seen = true;
        }
      } else if (event.kind === 'out') {
        if (seen) {
          const took = times(stays, event.slip.quantity, held);
          stays = plus(stays, [-took[0], took[1]]);
          gone.set(event.slip, { took, back: 0n, restored: [0n, 1n] });
        }
        held -= event.slip.quantity;
      } else {
        const of = gone.get(event.slip);
        if (of) {
          of.back += event.part;
          const due = times(of.took, of.back, event.slip.quantity);
          stays = plus(stays, plus(due, [-of.restored[0], of.restored[1]]));
          of.restored = due;
        }
        held += event.part;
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
