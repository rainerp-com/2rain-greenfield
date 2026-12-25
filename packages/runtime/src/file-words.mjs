// FILL-FROM-FILE-2: the two questions every reader of a file must answer the
// same way, in one place: WHICH CURRENCY DOES THIS TEXT NAME, and HOW IS THIS
// NUMBER WRITTEN ("1.200" is 1.2 in one file and twelve hundred in another).
//
// Neither guesses: a sign several currencies share is answered as that sign,
// and a number that reads two ways is answered both ways. What a caller does
// with the doubt (mark it, ask, refuse) is its own rule.
//
// Plain JavaScript, because the spreadsheet worker starts a bare `node`. Its
// types are file-words.d.mts. Every pattern is linear in the text's length.

/** ISO 4217 active alphabetic codes (data, not names). */
export const CURRENCY_CODES = new Set(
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

// Codes that are also everyday words or names. In small letters inside other
// words ("all fees", "Bob") they name no currency.
const WORD_CODES = new Set(
  'ALL AMD ARS BAM BOB COP CUP GEL LAK MAD MOP MUR PEN PHP RON RUB SOS TOP TRY'.split(
    ' ',
  ),
);

// A sign shared by several currencies maps to itself, because it does not say
// which one is meant; the letters before a "$" do.
const SIGNS = new Map([
  ['US$', 'USD'],
  ['U$S', 'USD'],
  ['CA$', 'CAD'],
  ['AU$', 'AUD'],
  ['NZ$', 'NZD'],
  ['HK$', 'HKD'],
  ['NT$', 'TWD'],
  ['MX$', 'MXN'],
  ['C$', 'CAD'],
  ['A$', 'AUD'],
  ['S$', 'SGD'],
  ['R$', 'BRL'],
  ['€', 'EUR'],
  ['£', 'GBP'],
  ['₹', 'INR'],
  ['₺', 'TRY'],
  ['₽', 'RUB'],
  ['₩', 'KRW'],
  ['₪', 'ILS'],
  ['₫', 'VND'],
  ['₴', 'UAH'],
  ['₦', 'NGN'],
  ['₱', 'PHP'],
  ['฿', 'THB'],
]);
/** "AUS$" is not "US$": a sign's letters begin a word. */
const SIGN = /(?<!\p{L})(?:U\$S|(?:US|CA|AU|NZ|HK|NT|MX|[CASR])\$)|\p{Sc}/giu;

const DOLLARS = [
  [/\b(?:us|u\.s\.|american|united states)\s+dollars?\b/giu, 'USD'],
  [/\bcanadian\s+dollars?\b/giu, 'CAD'],
  [/\baustralian\s+dollars?\b/giu, 'AUD'],
  [/\bnew zealand\s+dollars?\b/giu, 'NZD'],
  [/\bpounds?\s+sterling\b/giu, 'GBP'],
  [/\bswiss\s+francs?\b/giu, 'CHF'],
];

const NAMES = new Map([
  ['EURO', 'EUR'],
  ['EUROS', 'EUR'],
  ['STERLING', 'GBP'],
  ['RMB', 'CNY'],
  ['RENMINBI', 'CNY'],
  ['YUAN', 'CNY'],
  ['YEN', 'JPY'],
  ['ZŁ', 'PLN'],
  ['ZLOTY', 'PLN'],
  ['ZŁOTY', 'PLN'],
  ['KČ', 'CZK'],
  ['SFR', 'CHF'],
  ['TEUR', 'EUR'],
  ['KEUR', 'EUR'],
  ['TUSD', 'USD'],
  ['KUSD', 'USD'],
  ['KR', 'kr'],
  ['DOLLAR', '$'],
  ['DOLLARS', '$'],
  ['DOLLARI', '$'],
  ['DÓLARES', '$'],
]);

/**
 * Every currency this text names, each once: an ISO code, or the sign itself
 * ("$", "¥", "kr") when several currencies share it. Capitals, small letters
 * and separators do not matter: "Fee (USD)", "monthly_fee_usd", "feeUsd",
 * "US$ 100" and "Total USD,300.00" all name USD. A code that is also a word
 * counts only where it cannot be read as one: alone, in brackets, beside a
 * number, last in a name written with underscores, or in capitals. Only the
 * first 2,000 characters are looked at.
 */
export function currenciesNamed(text) {
  let rest = String(text).slice(0, 2000);
  const found = [];
  const add = (name) => {
    if (!found.includes(name)) found.push(name);
    return ' ';
  };
  for (const [pattern, code] of DOLLARS)
    rest = rest.replace(pattern, () => add(code));
  const kept = rest.replace(SIGN, (sign) =>
    add(SIGNS.get(sign.toUpperCase()) ?? sign),
  );
  const small = /\p{Ll}/u.test(kept);
  const whole = kept.trim();
  const end = kept.trimEnd().length;
  // A word ends where a small letter meets a capital ("feeUSD").
  for (const match of kept.matchAll(/\p{Lu}+(?!\p{Ll})|\p{Lu}?\p{Ll}+/gu)) {
    const word = match[0].toUpperCase();
    if (NAMES.has(word)) add(NAMES.get(word));
    if (!CURRENCY_CODES.has(word)) continue;
    if (!WORD_CODES.has(word)) {
      add(word);
      continue;
    }
    // Only the characters beside the word: a cell of such words stays cheap.
    const next = match.index + match[0].length;
    const before = kept.slice(Math.max(0, match.index - 2), match.index);
    const after = kept.slice(next, next + 3);
    const loudHere = match[0] === word;
    if (
      (match[0] === whole && (loudHere || !/\p{Lu}/u.test(whole))) ||
      (loudHere && (small || next >= end)) ||
      (/[([{]\s?$/u.test(before) && /^\s?[)\]}]/u.test(after)) ||
      /\d\s?$/u.test(before) ||
      /^\s?[-+]?\d/u.test(after) ||
      (before.endsWith('_') && next === kept.length)
    )
      add(word);
  }
  return found;
}

/** No number anybody writes is longer; past this a text is not one. */
const MAX_NUMBER = 64;
// "1,00,000" is grouped the Indian way: it has one reading.
const DOT =
  /^(?:[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d?(?:,\d{2})+,\d{3}|\d+)(?:\.\d+)?$/u;
const COMMA = /^(?:[1-9]\d{0,2}(?:\.\d{3})+|\d+)(?:,\d+)?$/u;

/** The digits and marks of one number, read under both styles. */
function readBare(body) {
  const spaced = body.replace(/(?<=\d)[ \u00a0\u202f'’](?=\d{3}(?!\d))/gu, '');
  return {
    dot: DOT.test(spaced) ? spaced.replaceAll(',', '') : null,
    comma: COMMA.test(spaced)
      ? spaced.replaceAll('.', '').replace(',', '.')
      : null,
  };
}

/**
 * The one number this text states, under each way of writing it: `dot`
 * (1,234.50) and `comma` (1.234,50); null where it cannot be written that way.
 * "1.200" is { dot: "1.200", comma: "1200" }, "3,50 €" is { dot: null, comma:
 * "3.50" }. A sign, a currency and a short unit around it are ignored, except
 * that a minus stays. Null when the text is not one number, or a percentage.
 */
export function numberReadings(text) {
  const trimmed = String(text).trim();
  if (trimmed === '' || trimmed.length > MAX_NUMBER) return null;
  const match =
    /^([^\d]{0,12}?)(\d(?:[\d.,'’ \u00a0\u202f]*\d)?)([^\d]{0,12})$/u.exec(
      trimmed,
    );
  if (!match) return null;
  const [, before, body, after] = match;
  // Before a number: signs and a currency. After it: also a short unit.
  const lead = before.replace(/[\s()+\-−\p{Sc}]/gu, '');
  if (lead !== '' && currenciesNamed(before).length === 0) return null;
  if (/[.,]$/u.test(before.trim())) return null;
  if (/[%‰]/u.test(before + after)) return null;
  if ((after.match(/\p{L}+/gu) ?? []).length > 1) return null;
  const { dot, comma } = readBare(body);
  if (dot === null && comma === null) return null;
  const negative =
    /[-−]/u.test(before) ||
    /^\s?[-−]/u.test(after) ||
    (before.includes('(') && after.includes(')'));
  const sign = (value) =>
    value !== null && negative && /[1-9]/u.test(value) ? `-${value}` : value;
  return { dot: sign(dot), comma: sign(comma) };
}

/** The styles the numbers anywhere in this text can only be written in. */
function stylesIn(text) {
  const styles = new Set();
  for (const [token] of String(text).matchAll(
    /(?<![\d.,])\d(?:[\d.,]*\d)?(?![\d])/gu,
  )) {
    if (token.length > MAX_NUMBER) continue;
    const { dot, comma } = readBare(token);
    if (dot !== null && comma === null) styles.add('dot');
    if (comma !== null && dot === null) styles.add('comma');
  }
  return styles;
}

/**
 * The one style these values prove, or null when they prove none or both. A
 * value proves a style only when it can be read one way: "3,5", "1.234,56" and
 * "3,50 €" prove `comma`; "1.25" and "1,234.50" prove `dot`; "1.200", "1,200"
 * and "1200" prove nothing. A comma counts wherever it stands in a value, a
 * dot only in a value that is one number ("v2.1" and "03.04." prove nothing).
 */
export function numberStyle(values) {
  const all = [...values];
  let dot = false;
  for (const value of all) {
    const styles = stylesIn(value);
    if (styles.has('comma')) {
      const others = all.some((other) => stylesIn(other).has('dot'));
      return others ? null : 'comma';
    }
    if (styles.has('dot') && numberReadings(value) !== null) dot = true;
  }
  return dot ? 'dot' : null;
}
