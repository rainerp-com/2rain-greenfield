// AIM-1b: exact decimal reading for the import profiler. A number is digits
// and a scale held as a bigint; it is never a JavaScript Number, never
// rounded, and a currency is never converted (AI-IMPORT note N4).

export interface ExactDecimal {
  /** value = units / 10^scale */
  readonly units: bigint;
  readonly scale: number;
}

/** `dot`: 1,234.50 ; `comma`: 1.234,50 (FILL note section 4: a column is one style). */
export type NumberStyle = 'dot' | 'comma';

export interface ParsedAmount {
  readonly value: ExactDecimal;
  /** ISO code written in the cell (CAD 12.00) or implied by a symbol (EUR, GBP). */
  readonly currency: string | null;
  /** A currency symbol or code was written in the cell. */
  readonly marked: boolean;
  /** The integer part was written with a leading zero (00123). */
  readonly leadingZero: boolean;
}

export const SYMBOLS: Readonly<Record<string, string | null>> = {
  $: null,
  '€': 'EUR',
  '£': 'GBP',
};

/**
 * ISO 4217 active alphabetic codes (data, not names). A three-letter prefix or
 * suffix is a currency only when it is one of these; INV1001, SKU123, "5 PCS"
 * and "JOB 1001" are therefore not amounts (AIM-1b review finding 2).
 */
export const ISO_4217_CODES: ReadonlySet<string> = new Set(
  (
    'AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND ' +
    'BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF ' +
    'DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD ' +
    'HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW ' +
    'KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR ' +
    'MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN ' +
    'PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN ' +
    'SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES ' +
    'VND VUV WST XAF XCD XCG XOF XPF YER ZAR ZMW ZWG'
  ).split(' '),
);

/** No number anybody writes is longer; past this a cell is text, unread (AI-IMPORT-S1). */
const MAX_AMOUNT_LENGTH = 64;

/** A stored number's exponent beyond this is outside IEEE double range: not a number (finding 10). */
const MAX_EXPONENT = 400;

const DOT_BODY = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/u;
const COMMA_BODY = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?$/u;
const EXPONENT_BODY = /^(\d+)(?:\.(\d+))?e([+-]?\d+)$/iu;

function fromDigits(
  integerDigits: string,
  fractionDigits: string,
): ExactDecimal {
  const units = BigInt(integerDigits + fractionDigits);
  return { units, scale: fractionDigits.length };
}

function negate(value: ExactDecimal): ExactDecimal {
  return { units: -value.units, scale: value.scale };
}

/** Whether a short text says twice that it is less than nothing. */
export const minusTwice = (text: string): boolean => {
  const body = text.trim();
  return (
    body.length <= MAX_AMOUNT_LENGTH &&
    (body.startsWith('(') && body.endsWith(')') ? 1 : 0) +
      (body.split('-').length - 1) >
      1
  );
};

/**
 * Reads one cell's text as an amount in the given style, or null when it is
 * not one. Accepts a sign (leading or trailing minus, or parentheses), one
 * currency symbol and one ISO code; nothing else. Two marks for less than
 * nothing, as in (-100.00), are no number: nobody says whether the second takes
 * the first back or was written twice (`minusTwice`).
 */
export function parseAmount(
  text: string,
  style: NumberStyle,
): ParsedAmount | null {
  let body = text.trim();
  if (body === '' || body.length > MAX_AMOUNT_LENGTH) return null;
  if (minusTwice(body)) return null;
  let negative = false;
  let currency: string | null = null;
  let marked = false;
  if (body.startsWith('(') && body.endsWith(')')) {
    negative = true;
    body = body.slice(1, -1).trim();
  }
  for (let step = 0; step < 4; step += 1) {
    const before = body;
    if (body.startsWith('-') || body.startsWith('+')) {
      if (body.startsWith('-')) negative = true;
      body = body.slice(1).trimStart();
    }
    const symbol = body.charAt(0);
    if (Object.hasOwn(SYMBOLS, symbol)) {
      marked = true;
      currency = currency ?? SYMBOLS[symbol] ?? null;
      body = body.slice(1).trimStart();
    }
    const code = /^([A-Z]{3})\s*/u.exec(body);
    if (
      code !== null &&
      ISO_4217_CODES.has(code[1] ?? '') &&
      /\d/u.test(body.charAt(code[0].length))
    ) {
      marked = true;
      currency = code[1] ?? null;
      body = body.slice(code[0].length);
    }
    if (body === before) break;
  }
  // Three characters from the end, never a search through a run of spaces.
  const trailingCode = body.slice(-3);
  if (ISO_4217_CODES.has(trailingCode)) {
    marked = true;
    currency = trailingCode;
    body = body.slice(0, -3).trimEnd();
  }
  if (body.endsWith('-')) {
    negative = true;
    body = body.slice(0, -1);
  }
  const match = (style === 'dot' ? DOT_BODY : COMMA_BODY).exec(body);
  if (match === null) return null;
  const integerPart = (match[1] ?? '').replace(/[,.]/gu, '');
  const value = fromDigits(integerPart, match[2] ?? '');
  return {
    value: negative ? negate(value) : value,
    currency,
    marked,
    leadingZero: integerPart.length > 1 && integerPart.startsWith('0'),
  };
}

/**
 * Reads a parser-stored numeric cell (shortest round-trip text, which may use
 * an exponent) exactly; null when the text is not such a number.
 */
export function parseStoredNumber(text: string): ExactDecimal | null {
  let body = text.trim();
  let negative = false;
  if (body.startsWith('-')) {
    negative = true;
    body = body.slice(1);
  }
  const plain = /^(\d+)(?:\.(\d+))?$/u.exec(body);
  let value: ExactDecimal | null = null;
  if (plain !== null) value = fromDigits(plain[1] ?? '', plain[2] ?? '');
  const exponent = plain === null ? EXPONENT_BODY.exec(body) : null;
  if (exponent !== null) {
    const base = fromDigits(exponent[1] ?? '', exponent[2] ?? '');
    const shift = Number.parseInt(exponent[3] ?? '0', 10);
    if (!(Math.abs(shift) <= MAX_EXPONENT)) return null;
    value =
      shift >= base.scale
        ? { units: base.units * 10n ** BigInt(shift - base.scale), scale: 0 }
        : { units: base.units, scale: base.scale - shift };
  }
  if (value === null) return null;
  return negative ? negate(value) : value;
}

export function normalize(value: ExactDecimal): ExactDecimal {
  let { units, scale } = value;
  while (scale > 0 && units % 10n === 0n) {
    units /= 10n;
    scale -= 1;
  }
  return { units, scale };
}

export function rescale(value: ExactDecimal, scale: number): bigint {
  if (scale < value.scale) {
    throw new RangeError('rescale would drop digits');
  }
  return value.units * 10n ** BigInt(scale - value.scale);
}

export function add(left: ExactDecimal, right: ExactDecimal): ExactDecimal {
  const scale = Math.max(left.scale, right.scale);
  return { units: rescale(left, scale) + rescale(right, scale), scale };
}

export function equal(left: ExactDecimal, right: ExactDecimal): boolean {
  const scale = Math.max(left.scale, right.scale);
  return rescale(left, scale) === rescale(right, scale);
}

export const negated = (value: ExactDecimal): ExactDecimal => negate(value);

export const ZERO: ExactDecimal = Object.freeze({ units: 0n, scale: 0 });

export function toDecimalString(value: ExactDecimal): string {
  const negative = value.units < 0n;
  const digits = (negative ? -value.units : value.units)
    .toString()
    .padStart(value.scale + 1, '0');
  const integer = digits.slice(0, digits.length - value.scale);
  const fraction = digits.slice(digits.length - value.scale);
  return `${negative ? '-' : ''}${integer}${value.scale > 0 ? `.${fraction}` : ''}`;
}

/** Minor units at the currency's exponent, or null when a digit would be dropped. */
export function toMinorUnits(
  value: ExactDecimal,
  exponent: number,
): bigint | null {
  const exact = normalize(value);
  if (exact.scale > exponent) return null;
  return rescale(exact, exponent);
}
