// FX-1: the TypeScript oracle for converting an entry into its company's home
// currency (db/migrations/0143_ledger_home_amounts.sql). Written from the rules
// (GL-CLOSE-FX design §5, D5), not from the SQL: every line's home amount is
// round_half_even(amount x rate x 10^(home exponent - currency exponent)), and
// the residue of those roundings goes on one rounding line on the side that
// balances it. BigInt only; no float touches an amount or a rate.

export type Side = 'D' | 'C';

export interface OracleLine {
  readonly side: Side;
  readonly amount: bigint; // minor units of the entry currency, > 0
}

export interface Converted {
  readonly homes: readonly bigint[];
  /** Home debits minus home credits before the rounding line. */
  readonly residue: bigint;
  /** The rounding line, or null when the residue is zero. */
  readonly rounding: { readonly side: Side; readonly home: bigint } | null;
}

const DECIMAL = /^(\d+)(?:\.(\d+))?$/u;

/** A positive exact decimal as numerator over 10^scale. */
export function parseRate(rate: string): { num: bigint; scale: number } {
  const match = DECIMAL.exec(rate);
  if (!match) throw new RangeError(`not a rate: ${rate}`);
  const fraction = match[2] ?? '';
  const num = BigInt(match[1]! + fraction);
  if (num <= 0n) throw new RangeError(`not a positive rate: ${rate}`);
  return { num, scale: fraction.length };
}

/** n / d rounded half to even, for n >= 0 and d > 0. */
function divideHalfEven(n: bigint, d: bigint): bigint {
  const q = n / d;
  const twice = 2n * (n % d);
  if (twice > d) return q + 1n;
  if (twice < d) return q;
  return q % 2n === 0n ? q : q + 1n;
}

/** One line's home amount. */
export function homeAmount(
  amount: bigint,
  rate: string,
  exponent: number,
): bigint {
  if (amount < 0n) throw new RangeError('amounts are non-negative');
  const { num, scale } = parseRate(rate);
  let n = amount * num;
  let d = 10n ** BigInt(scale);
  if (exponent >= 0) n *= 10n ** BigInt(exponent);
  else d *= 10n ** BigInt(-exponent);
  return divideHalfEven(n, d);
}

/** Every line's home amount, the residue and the one rounding line. */
export function convertEntry(
  lines: readonly OracleLine[],
  rate: string,
  exponent: number,
): Converted {
  const homes = lines.map((line) => homeAmount(line.amount, rate, exponent));
  const residue = lines.reduce(
    (sum, line, index) =>
      line.side === 'D' ? sum + homes[index]! : sum - homes[index]!,
    0n,
  );
  return {
    homes,
    residue,
    rounding:
      residue === 0n
        ? null
        : residue > 0n
          ? { side: 'C', home: residue }
          : { side: 'D', home: -residue },
  };
}

/** The bound the trigger enforces: |residue| <= ceil(ordinary lines / 2). */
export function residueBound(ordinaryLines: number): bigint {
  return BigInt(Math.ceil(ordinaryLines / 2));
}
