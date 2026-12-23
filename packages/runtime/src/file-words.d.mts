// Types of file-words.mjs: which currency a text names, and how a number is
// written. Used by every reader of a person's file.

/** ISO 4217 active alphabetic codes. */
export declare const CURRENCY_CODES: ReadonlySet<string>;

/**
 * Every currency the text names, each once: an ISO code, or the sign itself
 * ("$", "¥", "kr") when several currencies share it. Empty: it names none.
 */
export declare function currenciesNamed(text: string): readonly string[];

/** 1,234.50 is `dot`; 1.234,50 is `comma`. */
export type NumberStyle = 'dot' | 'comma';

/** The number as a plain decimal under each style; null: not written that way. */
export type NumberReadings = Readonly<Record<NumberStyle, string | null>>;

/** The one number a text states, read both ways; null when it is not one. */
export declare function numberReadings(text: string): NumberReadings | null;

/** The style these values prove, or null when they prove none or both. */
export declare function numberStyle(
  values: Iterable<string>,
): NumberStyle | null;
