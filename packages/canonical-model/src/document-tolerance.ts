import { CURRENCY_MINOR_UNITS_V0 } from './constants.js';

/**
 * P2P-0 TOLERANCE-SETTINGS (docs/design-notes/PROCURE-TO-PAY.md §4.1 and its
 * design read's amendment 5): a company's owner limits for one setting ID, the
 * stored default every company reads until it stores a revision, and the
 * one-click Recommended preset. Storage and the governed put are
 * `db/migrations/0148_document_tolerances.sql`; the match engine (P2P-1
 * `match-variance.ts`) evaluates them, with the same field names.
 *
 * Meaning of a limit: `null` = the check is off; `'0'` / `0n` = any
 * difference holds; a document is held when ANY enabled limit is exceeded.
 * Absolute limits are stated in `absoluteCurrency` and apply only to documents
 * in that currency. Percentages are exact decimal text, never a float.
 */
export interface DocumentToleranceValue {
  /** Price difference per line, percent of the expected unit; `null` off. */
  readonly pricePercent: string | null;
  /** Absolute difference per line, minor units; `null` off. */
  readonly lineAbsoluteMinor: bigint | null;
  /** Absolute difference of the document total, minor units; `null` off. */
  readonly documentAbsoluteMinor: bigint | null;
  /** The currency the absolute limits are stated in; `null` iff both are off. */
  readonly absoluteCurrency: string | null;
  /** Quantity that may be received over the ordered quantity, percent. */
  readonly overReceiptPercent: string;
  /** Hold a difference in the business's favour (charged below expected). */
  readonly holdFavourable: boolean;
}

export const DOCUMENT_TOLERANCE_PRESETS = [
  'custom',
  'recommended',
  'storedDefault',
] as const;
export type DocumentTolerancePreset =
  (typeof DOCUMENT_TOLERANCE_PRESETS)[number];

/** What a company reads for one setting: revision 0 is the stored default. */
export interface DocumentTolerance extends DocumentToleranceValue {
  readonly settingId: string;
  /** Part of a match digest (P2P-3): an edit makes an approval stale. */
  readonly revision: number;
  readonly preset: DocumentTolerancePreset;
}

/**
 * The stored default (owner decision D3): every difference holds, favourable
 * ones too, and nothing is received over the order. This is the built-in
 * behaviour today, so a company that never opens the setting sees no change.
 */
export const DOCUMENT_TOLERANCE_STORED_DEFAULT: DocumentToleranceValue =
  Object.freeze({
    pricePercent: '0',
    lineAbsoluteMinor: null,
    documentAbsoluteMinor: null,
    absoluteCurrency: null,
    overReceiptPercent: '0',
    holdFavourable: true,
  });

export type ToleranceCurrency = keyof typeof CURRENCY_MINOR_UNITS_V0;

/**
 * The Recommended preset (design read §5, D3): 1 % per line, and an absolute
 * 5.00 per line in the company's currency, so a one-cent rounding difference
 * does not hold a bill; no document-total limit; nothing over the order;
 * favourable differences held (Recommended on).
 */
export function recommendedDocumentTolerance(
  currency: ToleranceCurrency,
): DocumentToleranceValue {
  const minorUnit = CURRENCY_MINOR_UNITS_V0[currency];
  return Object.freeze({
    pricePercent: '1',
    lineAbsoluteMinor: 5n * 10n ** BigInt(minorUnit),
    documentAbsoluteMinor: null,
    absoluteCurrency: currency,
    overReceiptPercent: '0',
    holdFavourable: true,
  });
}

/** The largest amount limit storage holds (PostgreSQL bigint). */
export const DOCUMENT_TOLERANCE_MAX_MINOR = 9_223_372_036_854_775_807n;

const PERCENT = /^(0|[1-9][0-9]{0,2})(\.[0-9]{1,4})?$/u;
const SETTING_ID =
  /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;

function percentProblem(name: string, text: string): string | null {
  if (!PERCENT.test(text)) {
    return `${name} is a decimal from 0 to 100 with at most four decimal places.`;
  }
  const [whole = '', fraction = ''] = text.split('.');
  const over =
    Number(whole) > 100 || (Number(whole) === 100 && /[1-9]/u.test(fraction));
  return over ? `${name} is at most 100.` : null;
}

/**
 * Why a setting ID or value would be refused, in the person's words; empty
 * when it is admitted. The storage CHECKs and the put refuse the same values
 * (`DOCUMENT_TOLERANCE_INVALID`); this lets a surface say why before it asks.
 */
export function documentToleranceProblems(
  settingId: string,
  value: DocumentToleranceValue,
): readonly string[] {
  const problems: string[] = [];
  if (
    settingId.length < 5 ||
    settingId.length > 180 ||
    !SETTING_ID.test(settingId)
  ) {
    problems.push('The setting ID is not a canonical ID.');
  }
  if (value.pricePercent !== null) {
    const problem = percentProblem('The price limit', value.pricePercent);
    if (problem) problems.push(problem);
  }
  const overReceipt = percentProblem(
    'The over-receipt allowance',
    value.overReceiptPercent,
  );
  if (overReceipt) problems.push(overReceipt);
  for (const [name, limit] of [
    ['The per-line amount limit', value.lineAbsoluteMinor],
    ['The document amount limit', value.documentAbsoluteMinor],
  ] as const) {
    if (limit !== null && limit < 0n) problems.push(`${name} is not negative.`);
    if (limit !== null && limit > DOCUMENT_TOLERANCE_MAX_MINOR)
      problems.push(`${name} is at most ${DOCUMENT_TOLERANCE_MAX_MINOR}.`);
  }
  const anyAbsolute =
    value.lineAbsoluteMinor !== null || value.documentAbsoluteMinor !== null;
  if (anyAbsolute && value.absoluteCurrency === null) {
    problems.push('An amount limit names its currency.');
  }
  if (!anyAbsolute && value.absoluteCurrency !== null) {
    problems.push('A currency is named only with an amount limit.');
  }
  if (
    value.absoluteCurrency !== null &&
    !/^[A-Z]{3}$/u.test(value.absoluteCurrency)
  ) {
    problems.push('The currency is a three-letter code.');
  }
  return problems;
}
