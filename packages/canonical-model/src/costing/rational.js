function gcd(a, b) {
    let x = a < 0n ? -a : a;
    let y = b < 0n ? -b : b;
    while (y)
        [x, y] = [y, x % y];
    return x;
}
export function rational(n, d = 1n) {
    if (d === 0n)
        throw new RangeError('COSTING_DIVISION_BY_ZERO');
    if (d < 0n) {
        n = -n;
        d = -d;
    }
    const g = gcd(n, d) || 1n;
    return { n: n / g, d: d / g };
}
export const ZERO = rational(0n);
export const plus = (a, b) => rational(a.n * b.d + b.n * a.d, a.d * b.d);
export const minus = (a, b) => rational(a.n * b.d - b.n * a.d, a.d * b.d);
export const times = (a, b) => rational(a.n * b.n, a.d * b.d);
export const over = (a, b) => rational(a.n * b.d, a.d * b.n);
export const negate = (a) => rational(-a.n, a.d);
export const sign = (a) => a.n === 0n ? 0 : a.n < 0n ? -1 : 1;
export const compare = (a, b) => sign(minus(a, b));
export const equal = (a, b) => a.n === b.n && a.d === b.d;
export const fromMinor = (minor) => rational(minor);
export const min = (a, b) => compare(a, b) <= 0 ? a : b;
/** Floor of a non-negative rational. */
export function floorOf(a) {
    if (a.n < 0n)
        throw new RangeError('COSTING_NEGATIVE_FLOOR');
    return a.n / a.d;
}
/** Half up on magnitude (X9-S3's one rounding rule, kept). */
export function roundHalfUp(a) {
    const magnitude = a.n < 0n ? -a.n : a.n;
    const rounded = (2n * magnitude + a.d) / (2n * a.d);
    return a.n < 0n ? -rounded : rounded;
}
const DECIMAL = /^(-?)(\d{1,20})(?:\.(\d{1,18}))?$/u;
/** A numeric(38,18) decimal string, exactly. */
export function decimal(text) {
    const match = DECIMAL.exec(text);
    if (!match)
        throw new RangeError(`COSTING_DECIMAL_INVALID: ${text}`);
    const fractionDigits = match[3] ?? '';
    const units = BigInt(`${match[2]}${fractionDigits}`);
    return rational(match[1] === '-' ? -units : units, 10n ** BigInt(fractionDigits.length));
}
