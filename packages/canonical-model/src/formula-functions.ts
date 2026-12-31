/**
 * FORMULAS-1: the functions people know from Excel, for the ONE derived-value
 * language (`line-totals-schema.ts`) and its ONE evaluator
 * (`evaluateDerivedField`). This module holds what a named function takes,
 * what it gives and how it works it out; the evaluator holds the terms.
 *
 * Every number is an exact decimal (a whole number and its places); nothing
 * here is a floating point number. An average, a division and a whole power
 * stay exact fractions (`exact-fraction.ts`). A root or a power that no
 * fraction holds is rounded once: by the rounding right around it, else half
 * away from zero to the places its term declares.
 */
import type { DisplayDecimalType } from './calculated-display.js';
import {
  compared,
  denominatorOf,
  dividedBy,
  fractionOf,
  magnitude,
  MAXIMUM_EXACT_DIGITS,
  negated,
  plus,
  roundedTo,
  ten,
  times,
  wholeOf,
  type ExactNumber,
} from './exact-fraction.js';
import { withoutTrailing } from './linear-text.js';
import type { CalculationRounding } from './line-totals-schema.js';

/** A design that uses a function, a text, a yes/no or a choice in a formula,
 * or works one out at the look. Provisional: renumbered at merge. */
export const FORMULA_FUNCTION_OPERATION_READER = 299;
export const FORMULA_FUNCTION_QUERY_READER = 299;

export type FormulaFault =
  | 'dividedByNothing'
  | 'noNumber'
  | 'rootOfMinus'
  | 'noAnswer'
  | 'tooLarge'
  | 'tooLong'
  | 'notFound'
  | 'badPosition'
  | 'badDate'
  | 'noCase'
  | 'severalFit'
  | 'notAnOption';

/** What a person reads where a formula has no value. */
export const FORMULA_FAULT_SENTENCES: Readonly<Record<FormulaFault, string>> =
  Object.freeze({
    dividedByNothing: 'It divides by nothing.',
    noNumber: 'A text in it is no number.',
    rootOfMinus: 'It takes a root of a number below nothing.',
    noAnswer: 'Nothing to the power of nothing has no answer.',
    tooLarge: 'A number in it is too large.',
    tooLong: 'A text in it is too long.',
    notFound: 'The text it looks for is not in there.',
    badPosition: 'It asks for a place in a text before the first letter.',
    badDate: 'A date in it is outside the calendar.',
    noCase: 'None of its cases fits.',
    severalFit: 'Several records fit, with different values.',
    notAnOption: 'The answer is none of the options of this choice.',
  });

/** One worked-out value; `empty` is no error, `fault` says what went wrong. */
export type FormulaValue =
  | { readonly kind: 'number'; readonly exact: ExactNumber }
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'yesNo'; readonly yes: boolean }
  /** A civil day number (day 0 = 1970-01-01). */
  | { readonly kind: 'date'; readonly day: number }
  | { readonly kind: 'dateTime'; readonly value: { readonly civil: string } }
  | { readonly kind: 'empty' }
  | { readonly kind: 'fault'; readonly why: FormulaFault };

/** What a term gives, as the compiler knows it. */
export type FormulaType =
  | { readonly kind: 'number'; readonly type: DisplayDecimalType }
  | { readonly kind: 'text' }
  | { readonly kind: 'yesNo' }
  | { readonly kind: 'choice'; readonly options: readonly string[] }
  | { readonly kind: 'date' }
  | { readonly kind: 'dateTime'; readonly zoneSource: string };

const EMPTY: FormulaValue = Object.freeze({ kind: 'empty' });
const fault = (why: FormulaFault): FormulaValue => ({ kind: 'fault', why });
const text = (value: string): FormulaValue =>
  value === ''
    ? EMPTY
    : value.length > MAXIMUM_FORMULA_TEXT
      ? fault('tooLong')
      : { kind: 'text', text: value };
const number = (coefficient: bigint, scale = 0): FormulaValue => ({
  kind: 'number',
  exact: { coefficient, scale },
});

/** The longest text a formula works out on the way. */
export const MAXIMUM_FORMULA_TEXT = 10_000;
/** The most values one function takes, and the most cases of one choice. */
export const MAXIMUM_FUNCTION_VALUES = 16;
export const MAXIMUM_CASES = 24;
/** The finest places a root or a power is rounded to. */
export const MAXIMUM_FUNCTION_SCALE = 30;
/** The digits before the point a power may have. */
const WHOLE_DIGITS = 38;

// ---------------------------------------------------------------------------
// Exact numbers
// ---------------------------------------------------------------------------

/** Of a fraction no decimal holds, and of a long decimal, the places a text
 * shows. */
const FRACTION_PLACES = 18;
const DECIMAL_PLACES = 36;

/** `null`: beyond the one limit of an exact number (`exact-fraction.ts`). */
const exactly = (exact: ExactNumber | null): FormulaValue =>
  exact ? { kind: 'number', exact } : fault('tooLarge');

/** The largest whole number whose square is not above `value`. */
function wholeRoot(value: bigint): bigint {
  if (value < 2n) return value;
  let guess = 1n << BigInt((value.toString(2).length + 1) >> 1);
  for (;;) {
    const next = (guess + value / guess) >> 1n;
    if (next >= guess) return guess;
    guess = next;
  }
}

function squareRoot(
  value: ExactNumber,
  scale: number,
  mode: CalculationRounding,
): ExactNumber | null {
  const above = value.coefficient;
  const below = denominatorOf(value);
  const least = fractionOf(above, below);
  if (!least) return null;
  const { coefficient, over = 1n, ...lowest } = least;
  // Of a square the root is exact: 0.25, 1/9.
  const under = ten(lowest.scale % 2 ? lowest.scale + 1 : lowest.scale) * over;
  const top = lowest.scale % 2 ? coefficient * 10n : coefficient;
  const [a, b] = [wholeRoot(top), wholeRoot(under)];
  if (a * a === top && b * b === under) return fractionOf(a, b);
  // Else one place more, cut off, and one that says that more follows: so
  // every way of rounding sees on which side of a half or a whole it lies.
  const places = scale + 1;
  const root = wholeRoot((above * ten(2 * places)) / below);
  return {
    coefficient: roundedTo(
      { coefficient: root * 10n + 1n, scale: places + 1 },
      scale,
      mode,
    ),
    scale,
  };
}

/** ln(value / 10^p) at p places, for 1 <= value / 10^p < 10. */
function logarithm(value: bigint, p: number): bigint {
  const one = ten(p);
  const ratio = ((value - one) * one) / (value + one);
  const square = (ratio * ratio) / one;
  let power = ratio;
  let sum = 0n;
  for (let odd = 1n; power !== 0n; odd += 2n) {
    sum += power / odd;
    power = (power * square) / one;
  }
  return 2n * sum;
}

/** e^(value / 10^p) at p places. */
function exponential(value: bigint, p: number): bigint {
  const one = ten(p);
  const halvings = 16n;
  const small = value >> halvings;
  let term = one;
  let sum = one;
  for (let step = 1n; term !== 0n && term !== -1n; step += 1n) {
    term = (term * small) / (one * step);
    sum += term;
  }
  for (let turn = 0n; turn < halvings; turn += 1n) sum = (sum * sum) / one;
  return sum;
}

function toThePower(
  base: ExactNumber,
  exponent: ExactNumber,
  scale: number,
  mode: CalculationRounding,
): FormulaValue {
  const whole =
    exponent.over === undefined &&
    exponent.coefficient % ten(exponent.scale) === 0n;
  if (base.coefficient === 0n)
    return exponent.coefficient === 0n
      ? fault('noAnswer')
      : exponent.coefficient < 0n
        ? fault('dividedByNothing')
        : number(0n);
  if (base.coefficient < 0n && !whole) return fault('rootOfMinus');
  if (magnitude(wholeOf(exponent)) >= ten(WHOLE_DIGITS))
    return fault('tooLarge');
  // The work below grows with the digits of the exponent. A third stays a
  // third; what is longer than 36 places is cut to them.
  if (whole) exponent = { coefficient: wholeOf(exponent), scale: 0 };
  else if (denominatorOf(exponent) > ten(DECIMAL_PLACES))
    exponent = {
      coefficient: roundedTo(exponent, DECIMAL_PLACES),
      scale: DECIMAL_PLACES,
    };
  const size = magnitude(base.coefficient);
  const under = denominatorOf(base);
  const [longest, below] = [String(size).length, String(under).length];
  if (whole) {
    const n = magnitude(wholeOf(exponent));
    const digits = Math.max(
      longest,
      base.over === undefined ? below - 1 : below,
    );
    if (n * BigInt(digits) <= BigInt(MAXIMUM_EXACT_DIGITS)) {
      // Plain multiplication: exact, whatever its places.
      const [a, b] = [base.coefficient ** n, under ** n];
      const [top, bottom] = exponent.coefficient >= 0n ? [a, b] : [b, a];
      if (magnitude(top) >= magnitude(bottom) * ten(WHOLE_DIGITS))
        return fault('tooLarge');
      const exact =
        top === a && base.over === undefined
          ? { coefficient: a, scale: base.scale * Number(n) }
          : fractionOf(top, bottom);
      // 16^-2000 is next to nothing, but too long as a decimal: rounded below.
      if (exact) return exactly(exact);
    }
  }
  // e^(exponent x ln base), with far more places than are kept.
  const p =
    WHOLE_DIGITS +
    scale +
    30 +
    String(magnitude(exponent.coefficient)).length +
    String(longest + below).length;
  const one = ten(p);
  // The base as 1 to 10 times a power of ten.
  let shift = longest - below;
  const led = () =>
    shift < 0
      ? (size * ten(-shift) * one) / under
      : (size * one) / (under * ten(shift));
  let lead = led();
  if (lead < one) {
    shift -= 1;
    lead = led();
  }
  const tenth = logarithm((10n * one) / 8n, p) + 3n * logarithm(2n * one, p);
  const y =
    ((logarithm(lead, p) + BigInt(shift) * tenth) * exponent.coefficient) /
    denominatorOf(exponent);
  if (y > BigInt(WHOLE_DIGITS + 1) * tenth) return fault('tooLarge');
  // An answer that ends (4^0.5) comes out a hair beside itself: first to
  // twenty places more, then once to its own. One that is next to nothing is
  // still more than nothing.
  const finer = scale + 20;
  const near =
    y < -BigInt(finer) * tenth
      ? 1n
      : roundedTo({ coefficient: exponential(y, p), scale: p }, finer) || 1n;
  const odd = whole && wholeOf(exponent) % 2n !== 0n;
  const result = roundedTo(
    { coefficient: base.coefficient < 0n && odd ? -near : near, scale: finer },
    scale,
    mode,
  );
  return magnitude(result) >= ten(WHOLE_DIGITS + scale)
    ? fault('tooLarge')
    : number(result, scale);
}

/** A number as a person writes it, without places it does not need. */
export function plainNumber(value: ExactNumber): string {
  const scale =
    value.over === undefined
      ? Math.min(value.scale, DECIMAL_PLACES)
      : FRACTION_PLACES;
  const coefficient = roundedTo(value, scale);
  const digits = String(magnitude(coefficient)).padStart(scale + 1, '0');
  const fraction = scale ? withoutTrailing(digits.slice(-scale), '0') : '';
  const whole = scale ? digits.slice(0, -scale) : digits;
  return `${coefficient < 0n ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`;
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

const DAY_MS = 86_400_000;
interface Civil {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}
function civilOf(day: number): Civil {
  const date = new Date(day * DAY_MS);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}
/** The day number; a month outside 1-12 runs on into other years. */
function dayOf(year: number, month: number, day: number): number {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date.valueOf() / DAY_MS;
}
const EARLIEST = dayOf(1, 1, 1);
const LATEST = dayOf(9999, 12, 31);
const dated = (day: number): FormulaValue =>
  Number.isSafeInteger(day) && day >= EARLIEST && day <= LATEST
    ? { kind: 'date', day }
    : fault('badDate');
const pad = (value: number, length: number) =>
  String(value).padStart(length, '0');
const dayText = (day: number): string => {
  const { year, month, day: of } = civilOf(day);
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(of, 2)}`;
};

function civilParts(value: FormulaValue): Civil | null {
  if (value.kind === 'date') return civilOf(value.day);
  if (value.kind !== 'dateTime') return null;
  const [year, month, day] = value.value.civil
    .slice(0, 10)
    .split('-')
    .map(Number) as [number, number, number];
  return { year, month, day };
}

/** `months` further on the calendar; the last day of a shorter month. */
function monthsOn(from: number, months: bigint, end: boolean): FormulaValue {
  if (magnitude(months) > 200_000n) return fault('badDate');
  const { year, month, day } = civilOf(from);
  const at = month + Number(months);
  const last = dayOf(year, at + 1, 0);
  return dated(end ? last : Math.min(dayOf(year, at, day), last));
}

// ---------------------------------------------------------------------------
// TEXT(value, "format")
// ---------------------------------------------------------------------------

const NUMBER_FORMAT = /^(#,##)?(0{1,15}|#)(?:\.(0{1,18}))?(%)?$/u;
const DATE_PART = /yyyy|yy|mmmm|mmm|mm|m|dddd|ddd|dd|d|[-/. ,]/uy;
const MONTHS =
  'January February March April May June July August September October November December'.split(
    ' ',
  );
const WEEKDAYS =
  'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ');

function dateParts(format: string): readonly string[] | null {
  const parts: string[] = [];
  const lower = format.toLowerCase();
  DATE_PART.lastIndex = 0;
  while (DATE_PART.lastIndex < lower.length) {
    const part = DATE_PART.exec(lower);
    if (!part) return null;
    parts.push(part[0]);
  }
  return parts.some((part) => /[ymd]/u.test(part)) ? parts : null;
}

/** Whether TEXT knows this way of writing a number, or a date. */
export const writesNumber = (format: string): boolean =>
  NUMBER_FORMAT.test(format);
export const writesDate = (format: string): boolean =>
  dateParts(format) !== null;

function writtenNumber(value: ExactNumber, format: string): string | null {
  const parts = NUMBER_FORMAT.exec(format);
  if (!parts) return null;
  const [, grouped, least = '0', places = '', percent] = parts;
  const scale = places.length;
  const coefficient = roundedTo(
    percent ? { ...value, coefficient: value.coefficient * 100n } : value,
    scale,
  );
  const digits = String(magnitude(coefficient)).padStart(scale + 1, '0');
  let whole = scale ? digits.slice(0, -scale) : digits;
  whole = whole.padStart(least === '#' ? 1 : least.length, '0');
  if (grouped) {
    const groups: string[] = [];
    for (let end = whole.length; end > 0; end -= 3)
      groups.unshift(whole.slice(Math.max(0, end - 3), end));
    whole = groups.join(',');
  }
  return `${coefficient < 0n ? '-' : ''}${whole}${scale ? `.${digits.slice(-scale)}` : ''}${percent ?? ''}`;
}

function writtenDate({ year, month, day }: Civil, format: string) {
  const weekday =
    WEEKDAYS[new Date(dayOf(year, month, day) * DAY_MS).getUTCDay()]!;
  const written: Readonly<Record<string, string>> = {
    yyyy: pad(year, 4),
    yy: pad(year % 100, 2),
    mmmm: MONTHS[month - 1]!,
    mmm: MONTHS[month - 1]!.slice(0, 3),
    mm: pad(month, 2),
    m: String(month),
    dddd: weekday,
    ddd: weekday.slice(0, 3),
    dd: pad(day, 2),
    d: String(day),
  };
  return dateParts(format)
    ?.map((part) => written[part] ?? part)
    .join('');
}

// ---------------------------------------------------------------------------
// The functions
// ---------------------------------------------------------------------------

/** What a value looks like inside a text; an empty one joins as nothing. */
export function shownInText(value: FormulaValue): string {
  switch (value.kind) {
    case 'number':
      return plainNumber(value.exact);
    case 'text':
      return value.text;
    case 'yesNo':
      return value.yes ? 'yes' : 'no';
    case 'date':
      return dayText(value.day);
    case 'dateTime':
      return value.value.civil.slice(0, 16).replace('T', ' ');
    default:
      return '';
  }
}

type Kind = FormulaType['kind'];
interface FunctionShape {
  readonly least: number;
  readonly most: number;
  /** It rounds to declared places. */
  readonly scaled?: true;
  /** What it takes, in words, for the refusal. */
  readonly takes: string;
}

export const FORMULA_FUNCTIONS = Object.freeze({
  abs: { least: 1, most: 1, takes: 'a number' },
  int: { least: 1, most: 1, takes: 'a number' },
  mod: { least: 2, most: 2, takes: 'two numbers' },
  power: { least: 2, most: 2, scaled: true, takes: 'two plain numbers' },
  sqrt: { least: 1, most: 1, scaled: true, takes: 'a plain number' },
  average: {
    least: 1,
    most: MAXIMUM_FUNCTION_VALUES,
    scaled: true,
    takes: 'numbers of one kind',
  },
  total: {
    least: 1,
    most: MAXIMUM_FUNCTION_VALUES,
    takes: 'numbers of one kind',
  },
  smallest: {
    least: 2,
    most: MAXIMUM_FUNCTION_VALUES,
    takes: 'numbers of one kind, or dates',
  },
  largest: {
    least: 2,
    most: MAXIMUM_FUNCTION_VALUES,
    takes: 'numbers of one kind, or dates',
  },
  iferror: {
    least: 2,
    most: 2,
    takes: 'a value and what to take instead, of the same kind',
  },
  isblank: { least: 1, most: 1, takes: 'one value' },
  today: { least: 0, most: 0, takes: 'nothing' },
  year: { least: 1, most: 1, takes: 'a date' },
  month: { least: 1, most: 1, takes: 'a date' },
  day: { least: 1, most: 1, takes: 'a date' },
  edate: { least: 2, most: 2, takes: 'a date and a number of months' },
  eomonth: { least: 2, most: 2, takes: 'a date and a number of months' },
  concat: { least: 1, most: MAXIMUM_FUNCTION_VALUES, takes: 'values to join' },
  left: { least: 1, most: 2, takes: 'a text and a number' },
  right: { least: 1, most: 2, takes: 'a text and a number' },
  mid: { least: 3, most: 3, takes: 'a text and two numbers' },
  upper: { least: 1, most: 1, takes: 'a text' },
  lower: { least: 1, most: 1, takes: 'a text' },
  len: { least: 1, most: 1, takes: 'a text' },
  trim: { least: 1, most: 1, takes: 'a text' },
  find: {
    least: 2,
    most: 3,
    takes: 'the text to look for, the text to look in, and where to begin',
  },
  substitute: {
    least: 3,
    most: 4,
    takes: 'a text, what to replace, what to put there, and which one',
  },
  text: { least: 2, most: 2, takes: 'a number or a date, and how to write it' },
  value: { least: 1, most: 1, takes: 'a text' },
  /** The average over records: their sum and how many they are. */
  mean: {
    least: 2,
    most: 2,
    scaled: true,
    takes: 'a sum and how many it adds up',
  },
  /** One value found twice (the lowest and the highest that fit), or none. */
  only: { least: 2, most: 2, takes: 'one number found twice' },
} as const satisfies Readonly<Record<string, FunctionShape>>);

export type FormulaFunction = keyof typeof FORMULA_FUNCTIONS;
export const FORMULA_FUNCTION_NAMES = Object.freeze(
  Object.keys(FORMULA_FUNCTIONS) as FormulaFunction[],
) as readonly [FormulaFunction, ...FormulaFunction[]];
export const isFormulaFunction = (name: unknown): name is FormulaFunction =>
  typeof name === 'string' && Object.hasOwn(FORMULA_FUNCTIONS, name);
export const functionShape = (name: FormulaFunction): FunctionShape =>
  FORMULA_FUNCTIONS[name];

const PLAIN: DisplayDecimalType = Object.freeze({
  precision: 10,
  scale: 0,
  currency: null,
  unit: null,
});
const plain = (precision: number, scale = 0): FormulaType => ({
  kind: 'number',
  type: { ...PLAIN, precision, scale },
});
const whole = (type: DisplayDecimalType) =>
  Math.max(type.precision - type.scale, 1);
const TOO_LARGE =
  'The exact intermediate result is larger than 76 digits or scale 36.';

/** One number type two numbers fit in, or why there is none. */
function widest(
  left: DisplayDecimalType,
  right: DisplayDecimalType,
): DisplayDecimalType | null {
  if (left.currency !== right.currency || left.unit !== right.unit) return null;
  const scale = Math.max(left.scale, right.scale);
  const precision = Math.max(whole(left), whole(right)) + scale;
  return precision > 76 || scale > 36 ? null : { ...left, precision, scale };
}

/**
 * The one type several results share, or `null`. A written number (`literal`)
 * takes the currency and unit of the others.
 */
export function sharedType(
  types: readonly { readonly type: FormulaType; readonly literal: boolean }[],
): FormulaType | null {
  let shared: FormulaType | null = null;
  const measured = types.find(
    ({ type, literal }) => type.kind === 'number' && !literal,
  )?.type;
  for (const { type, literal } of types) {
    const next: FormulaType =
      literal && type.kind === 'number' && measured?.kind === 'number'
        ? {
            kind: 'number',
            type: {
              ...type.type,
              currency: measured.type.currency,
              unit: measured.type.unit,
            },
          }
        : type;
    if (!shared) shared = next;
    else if (shared.kind === 'number' && next.kind === 'number') {
      const wide = widest(shared.type, next.type);
      if (!wide) return null;
      shared = { kind: 'number', type: wide };
    } else if (shared.kind === 'choice' && next.kind === 'choice') {
      if (shared.options.join('\n') !== next.options.join('\n')) return null;
    } else if (shared.kind === 'dateTime' && next.kind === 'dateTime') {
      if (shared.zoneSource !== next.zoneSource) return null;
    } else if (shared.kind !== next.kind) return null;
  }
  return shared;
}

/** The function's own answer type, or the sentence that says what it takes. */
export function functionType(
  name: FormulaFunction,
  args: readonly {
    readonly type: FormulaType;
    /** A value written in the formula itself. */
    readonly literal: boolean;
    readonly written?: string | undefined;
  }[],
  scale = 0,
): FormulaType | string {
  const shape = functionShape(name);
  const refusal = `${name.toUpperCase()} takes ${shape.takes}.`;
  if (args.length < shape.least || args.length > shape.most) return refusal;
  const kinds: readonly Kind[] = args.map(({ type }) => type.kind);
  const numberAt = (at: number): DisplayDecimalType | null => {
    const type = args[at]?.type;
    return type?.kind === 'number' ? type.type : null;
  };
  const unmeasured = (at: number) => {
    const type = numberAt(at);
    return type && !type.currency && !type.unit ? type : null;
  };
  const isDate = (at: number) =>
    kinds[at] === 'date' || kinds[at] === 'dateTime';
  /** From `at` on, counts and places: plain numbers. */
  const counts = (at: number) =>
    args.slice(at).every((_, index) => unmeasured(at + index) !== null);
  switch (name) {
    case 'abs':
      return kinds[0] === 'number' ? args[0]!.type : refusal;
    case 'int': {
      const type = numberAt(0);
      return type
        ? {
            kind: 'number',
            type: { ...type, precision: whole(type) + 1, scale: 0 },
          }
        : refusal;
    }
    case 'mod': {
      const shared = sharedType(args);
      return shared?.kind === 'number' ? shared : refusal;
    }
    case 'sqrt': {
      const type = unmeasured(0);
      return type ? plain(Math.ceil(whole(type) / 2) + scale, scale) : refusal;
    }
    case 'power': {
      const base = unmeasured(0);
      if (!base || !unmeasured(1)) return refusal;
      const times = /^\d{1,2}$/u.test(args[1]!.written ?? '')
        ? Number(args[1]!.written)
        : null;
      const places = times === null ? scale : Math.min(36, base.scale * times);
      const digits =
        times === null
          ? WHOLE_DIGITS
          : Math.min(WHOLE_DIGITS, Math.max(1, whole(base) * times));
      return digits + places > 76 ? TOO_LARGE : plain(digits + places, places);
    }
    case 'average':
    case 'total': {
      const shared = sharedType(args);
      if (shared?.kind !== 'number') return refusal;
      const places = name === 'total' ? shared.type.scale : scale;
      const precision =
        whole(shared.type) + (name === 'total' ? 2 : 0) + places;
      return precision > 76
        ? TOO_LARGE
        : {
            kind: 'number',
            type: { ...shared.type, precision, scale: places },
          };
    }
    case 'mean': {
      const type = numberAt(0);
      if (!type || !unmeasured(1)) return refusal;
      const precision = whole(type) + scale;
      return precision > 76
        ? TOO_LARGE
        : { kind: 'number', type: { ...type, precision, scale } };
    }
    case 'smallest':
    case 'largest': {
      const shared = sharedType(args);
      return shared?.kind === 'number' || shared?.kind === 'date'
        ? shared
        : refusal;
    }
    case 'iferror':
      return sharedType(args) ?? refusal;
    case 'isblank':
      return { kind: 'yesNo' };
    case 'today':
      return { kind: 'date' };
    case 'year':
      return isDate(0) ? plain(4) : refusal;
    case 'month':
    case 'day':
      return isDate(0) ? plain(2) : refusal;
    case 'edate':
    case 'eomonth':
      return kinds[0] === 'date' && counts(1) ? { kind: 'date' } : refusal;
    case 'concat':
      return kinds.includes('choice') ? CHOICE_IN_TEXT : { kind: 'text' };
    case 'left':
    case 'right':
    case 'mid':
      if (kinds[0] === 'choice') return CHOICE_IN_TEXT;
      return kinds[0] === 'text' && counts(1) ? { kind: 'text' } : refusal;
    case 'upper':
    case 'lower':
    case 'trim':
      if (kinds[0] === 'choice') return CHOICE_IN_TEXT;
      return kinds[0] === 'text' ? { kind: 'text' } : refusal;
    case 'len':
      if (kinds[0] === 'choice') return CHOICE_IN_TEXT;
      return kinds[0] === 'text' ? plain(5) : refusal;
    case 'find':
      return kinds[0] === 'text' && kinds[1] === 'text' && counts(2)
        ? plain(5)
        : refusal;
    case 'substitute':
      return kinds.slice(0, 3).every((kind) => kind === 'text') && counts(3)
        ? { kind: 'text' }
        : refusal;
    case 'text': {
      const format = args[1]!.written;
      if (kinds[1] !== 'text' || format === undefined)
        return 'TEXT takes how to write it as a text in quotes, such as "0.00" or "dd-mm-yyyy".';
      if (kinds[0] === 'number')
        return writesNumber(format)
          ? { kind: 'text' }
          : `TEXT does not know “${format}” for a number. Use "0", "0.00", "#,##0.00", "000" or "0%".`;
      if (isDate(0))
        return writesDate(format)
          ? { kind: 'text' }
          : `TEXT does not know “${format}” for a date. Use d, dd, ddd, dddd, m, mm, mmm, mmmm, yy and yyyy, with - / . , or a space between.`;
      return refusal;
    }
    case 'value':
      return kinds[0] === 'text' ? plain(38, 18) : refusal;
    case 'only': {
      const shared = sharedType(args);
      return shared?.kind === 'number' ? shared : refusal;
    }
  }
}

export const CHOICE_IN_TEXT =
  'A choice is one of its options and no text: say what to write for each, with SWITCH.';

const exactAt = (values: readonly FormulaValue[], at: number): ExactNumber => {
  const value = values[at];
  if (value?.kind !== 'number')
    throw new TypeError('a function reads a value that is not a number');
  return value.exact;
};
const textAt = (values: readonly FormulaValue[], at: number): string => {
  const value = values[at];
  if (value?.kind !== 'text')
    throw new TypeError('a function reads a value that is not a text');
  return value.text;
};

/**
 * Work out one function. `values` are its worked-out values; a fault among
 * them is the answer, but for IFERROR and ISBLANK. Where an empty value has no
 * meaning, the answer is empty. `mode` is the rounding right around a root or a
 * power that is not exact, to `scale` places.
 */
export function workOut(
  name: FormulaFunction,
  values: readonly FormulaValue[],
  scale = 0,
  mode: CalculationRounding = 'halfAwayFromZero',
): FormulaValue {
  if (name === 'iferror')
    return values[0]!.kind === 'fault' ? values[1]! : values[0]!;
  if (name === 'isblank')
    return { kind: 'yesNo', yes: values[0]!.kind === 'empty' };
  const wrong = values.find(({ kind }) => kind === 'fault');
  if (wrong) return wrong;
  if (name === 'concat') return text(values.map(shownInText).join(''));
  if (name === 'len' && values[0]!.kind === 'empty') return number(0n);
  if (name === 'total' || name === 'average') {
    const given = values.flatMap((value) =>
      value.kind === 'number' ? [value.exact] : [],
    );
    if (!given.length) return EMPTY;
    const sum = given.reduce<ExactNumber | null>(
      (all, one) => all && plus(all, one),
      { coefficient: 0n, scale: 0 },
    );
    // The average is the exact fraction; whoever uses it rounds it, once.
    return exactly(
      name === 'total' || !sum
        ? sum
        : dividedBy(sum, { coefficient: BigInt(given.length), scale: 0 }),
    );
  }
  if (name === 'substitute' && values[2]!.kind === 'empty')
    values = [
      ...values.slice(0, 2),
      { kind: 'text', text: '' },
      ...values.slice(3),
    ];
  if (values.some(({ kind }) => kind === 'empty')) return EMPTY;
  switch (name) {
    case 'abs': {
      const value = exactAt(values, 0);
      return exactly({ ...value, coefficient: magnitude(value.coefficient) });
    }
    case 'int':
      return number(roundedTo(exactAt(values, 0), 0, 'floor'));
    case 'mean': {
      const count = exactAt(values, 1);
      return count.coefficient === 0n
        ? fault('dividedByNothing')
        : exactly(dividedBy(exactAt(values, 0), count));
    }
    case 'mod': {
      const left = exactAt(values, 0);
      const right = exactAt(values, 1);
      if (right.coefficient === 0n) return fault('dividedByNothing');
      // As in Excel the rest has the sign of what it is divided by.
      const parts = dividedBy(left, right);
      const taken =
        parts &&
        times(right, { coefficient: roundedTo(parts, 0, 'floor'), scale: 0 });
      return exactly(taken && plus(left, negated(taken)));
    }
    case 'sqrt': {
      const value = exactAt(values, 0);
      return value.coefficient < 0n
        ? fault('rootOfMinus')
        : exactly(squareRoot(value, scale, mode));
    }
    case 'power':
      return toThePower(exactAt(values, 0), exactAt(values, 1), scale, mode);
    case 'smallest':
    case 'largest': {
      const least = name === 'smallest';
      if (values.every((value) => value.kind === 'date')) {
        const days = values.map((value) =>
          value.kind === 'date' ? value.day : 0,
        );
        return dated(least ? Math.min(...days) : Math.max(...days));
      }
      return values.reduce((best, one, at) => {
        const order = compared(exactAt([best], 0), exactAt(values, at));
        return (least ? order <= 0 : order >= 0) ? best : one;
      });
    }
    case 'year':
    case 'month':
    case 'day': {
      const civil = civilParts(values[0]!);
      if (!civil)
        throw new TypeError('a function reads a value that is no date');
      return number(BigInt(civil[name]));
    }
    case 'edate':
    case 'eomonth': {
      const from = values[0]!;
      if (from.kind !== 'date')
        throw new TypeError('a function reads a value that is no date');
      return monthsOn(
        from.day,
        wholeOf(exactAt(values, 1)),
        name === 'eomonth',
      );
    }
    case 'left':
    case 'right': {
      const letters = Array.from(textAt(values, 0));
      const count = values.length > 1 ? wholeOf(exactAt(values, 1)) : 1n;
      if (count < 0n) return fault('badPosition');
      const taken = Number(
        count > BigInt(letters.length) ? BigInt(letters.length) : count,
      );
      return text(
        (name === 'left'
          ? letters.slice(0, taken)
          : letters.slice(letters.length - taken)
        ).join(''),
      );
    }
    case 'mid': {
      const letters = Array.from(textAt(values, 0));
      const from = wholeOf(exactAt(values, 1));
      const count = wholeOf(exactAt(values, 2));
      if (from < 1n || count < 0n) return fault('badPosition');
      if (from > BigInt(letters.length)) return EMPTY;
      const start = Number(from) - 1;
      const most = BigInt(letters.length);
      return text(
        letters
          .slice(start, start + Number(count > most ? most : count))
          .join(''),
      );
    }
    case 'upper':
      return text(textAt(values, 0).toUpperCase());
    case 'lower':
      return text(textAt(values, 0).toLowerCase());
    case 'trim':
      return text(
        textAt(values, 0)
          .split(' ')
          .filter((word) => word !== '')
          .join(' '),
      );
    case 'len':
      return number(BigInt(Array.from(textAt(values, 0)).length));
    case 'find': {
      const begin = values.length > 2 ? wholeOf(exactAt(values, 2)) : 1n;
      const within = Array.from(textAt(values, 1));
      if (begin < 1n) return fault('badPosition');
      if (begin > BigInt(within.length)) return fault('notFound');
      const before = within.slice(0, Number(begin) - 1).join('').length;
      const at = within.join('').indexOf(textAt(values, 0), before);
      return at < 0
        ? fault('notFound')
        : number(BigInt(Array.from(textAt(values, 1).slice(0, at)).length + 1));
    }
    case 'substitute': {
      const from = textAt(values, 0);
      const old = textAt(values, 1);
      const put = textAt(values, 2);
      const pieces = from.split(old);
      if (values.length < 4) {
        if (
          from.length + (pieces.length - 1) * put.length >
          MAXIMUM_FORMULA_TEXT
        )
          return fault('tooLong');
        return text(pieces.join(put));
      }
      const which = wholeOf(exactAt(values, 3));
      if (which < 1n) return fault('badPosition');
      if (which >= BigInt(pieces.length)) return text(from);
      const at = Number(which);
      return text(
        pieces.slice(0, at).join(old) + put + pieces.slice(at).join(old),
      );
    }
    case 'text': {
      const format = textAt(values, 1);
      const value = values[0]!;
      const civil = civilParts(value);
      const written = civil
        ? writtenDate(civil, format)
        : writtenNumber(exactAt(values, 0), format);
      if (!written) throw new TypeError('a text is written in an unknown way');
      return text(written);
    }
    case 'value': {
      const parts = /^([-+]?)(\d{1,38})(?:\.(\d{1,18}))?$/u.exec(
        textAt(values, 0).trim(),
      );
      if (!parts) return fault('noNumber');
      const [, sign, digits = '0', fraction = ''] = parts;
      const coefficient = BigInt(digits + fraction);
      return number(sign === '-' ? -coefficient : coefficient, fraction.length);
    }
    case 'only': {
      return compared(exactAt(values, 0), exactAt(values, 1)) === 0
        ? values[0]!
        : fault('severalFit');
    }
    case 'today':
      throw new TypeError('today is given, not worked out');
  }
}

/** The day a written date names, or `null`. */
export function writtenDay(value: string): number | null {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  if (!parts) return null;
  const day = dayOf(Number(parts[1]), Number(parts[2]), Number(parts[3]));
  return day >= EARLIEST && day <= LATEST && dayText(day) === value
    ? day
    : null;
}
