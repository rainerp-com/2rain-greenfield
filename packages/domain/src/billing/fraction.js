// The longest numerator and denominator, sign included, in decimal digits.
const LIMIT = 10n ** 128n;
const NEGATIVE_LIMIT = -(10n ** 127n);
/** Billing v1 keeps civil-day ratios, prices and partial blocks exact until allocation. */
export class Fraction {
    n;
    d;
    constructor(n, d = 1n) {
        if (d <= 0n)
            throw new Error('Billing denominator must be positive');
        if (d === 1n) {
            this.n = n;
            this.d = d;
        }
        else {
            let a = n < 0n ? -n : n;
            let b = d;
            while (b)
                [a, b] = [b, a % b];
            this.n = n / a;
            this.d = d / a;
        }
        if (this.n >= LIMIT || this.n <= NEGATIVE_LIMIT || this.d >= LIMIT)
            throw new Error('Billing rational precision limit exceeded');
    }
    plus(b) {
        return new Fraction(this.n * b.d + b.n * this.d, this.d * b.d);
    }
    minus(b) {
        return new Fraction(this.n * b.d - b.n * this.d, this.d * b.d);
    }
    times(b) {
        return new Fraction(this.n * b.n, this.d * b.d);
    }
    over(b) {
        return new Fraction(this.n * b.d, this.d * b.n);
    }
    compare(b) {
        const delta = this.d === b.d ? this.n - b.n : this.n * b.d - b.n * this.d;
        return delta < 0n ? -1 : delta > 0n ? 1 : 0;
    }
    min(b) {
        return this.compare(b) <= 0 ? this : b;
    }
    max(b) {
        return this.compare(b) >= 0 ? this : b;
    }
    /** The next whole number, or this one. */
    ceil() {
        const whole = this.n / this.d;
        return new Fraction(this.n > whole * this.d ? whole + 1n : whole);
    }
    cents() {
        if (this.n < 0n)
            throw new Error('Entitlement must be nonnegative');
        return (200n * this.n + this.d) / (2n * this.d);
    }
    toString() {
        return this.d === 1n ? String(this.n) : this.n + '/' + this.d;
    }
}
export const zero = new Fraction(0n);
export const one = new Fraction(1n);
export const integer = (n) => new Fraction(BigInt(n));
export function decimal(text) {
    if (typeof text !== 'string' ||
        !/^(0|[1-9]\d{0,17})(\.\d{1,9})?$/u.test(text))
        throw new Error('Expected nonnegative exact billing decimal (18 integral, 9 fractional digits)');
    const [whole, fraction = ''] = text.split('.');
    return new Fraction(BigInt(whole + fraction), 10n ** BigInt(fraction.length));
}
