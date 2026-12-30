import { CURRENCY_MINOR_UNITS_V0 } from './constants.js';
export const DOCUMENT_TOLERANCE_PRESETS = [
    'custom',
    'recommended',
    'storedDefault',
];
/**
 * The stored default (owner decision D3): every difference holds, favourable
 * ones too, and nothing is received over the order. This is the built-in
 * behaviour today, so a company that never opens the setting sees no change.
 */
export const DOCUMENT_TOLERANCE_STORED_DEFAULT = Object.freeze({
    pricePercent: '0',
    lineAbsoluteMinor: null,
    documentAbsoluteMinor: null,
    absoluteCurrency: null,
    overReceiptPercent: '0',
    holdFavourable: true,
});
/**
 * The Recommended preset (design read §5, D3): 1 % per line, and an absolute
 * 5.00 per line in the company's currency, so a one-cent rounding difference
 * does not hold a bill; no document-total limit; nothing over the order;
 * favourable differences held (Recommended on).
 */
export function recommendedDocumentTolerance(currency) {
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
export const DOCUMENT_TOLERANCE_MAX_MINOR = 9223372036854775807n;
const PERCENT = /^(0|[1-9][0-9]{0,2})(\.[0-9]{1,4})?$/u;
const SETTING_ID = /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
function percentProblem(name, text) {
    if (!PERCENT.test(text)) {
        return `${name} is a decimal from 0 to 100 with at most four decimal places.`;
    }
    const [whole = '', fraction = ''] = text.split('.');
    const over = Number(whole) > 100 || (Number(whole) === 100 && /[1-9]/u.test(fraction));
    return over ? `${name} is at most 100.` : null;
}
/**
 * Why a setting ID or value would be refused, in the person's words; empty
 * when it is admitted. The storage CHECKs and the put refuse the same values
 * (`DOCUMENT_TOLERANCE_INVALID`); this lets a surface say why before it asks.
 */
export function documentToleranceProblems(settingId, value) {
    const problems = [];
    if (settingId.length < 5 ||
        settingId.length > 180 ||
        !SETTING_ID.test(settingId)) {
        problems.push('The setting ID is not a canonical ID.');
    }
    if (value.pricePercent !== null) {
        const problem = percentProblem('The price limit', value.pricePercent);
        if (problem)
            problems.push(problem);
    }
    const overReceipt = percentProblem('The over-receipt allowance', value.overReceiptPercent);
    if (overReceipt)
        problems.push(overReceipt);
    for (const [name, limit] of [
        ['The per-line amount limit', value.lineAbsoluteMinor],
        ['The document amount limit', value.documentAbsoluteMinor],
    ]) {
        if (limit !== null && limit < 0n)
            problems.push(`${name} is not negative.`);
        if (limit !== null && limit > DOCUMENT_TOLERANCE_MAX_MINOR)
            problems.push(`${name} is at most ${DOCUMENT_TOLERANCE_MAX_MINOR}.`);
    }
    const anyAbsolute = value.lineAbsoluteMinor !== null || value.documentAbsoluteMinor !== null;
    if (anyAbsolute && value.absoluteCurrency === null) {
        problems.push('An amount limit names its currency.');
    }
    if (!anyAbsolute && value.absoluteCurrency !== null) {
        problems.push('A currency is named only with an amount limit.');
    }
    if (value.absoluteCurrency !== null &&
        !/^[A-Z]{3}$/u.test(value.absoluteCurrency)) {
        problems.push('The currency is a three-letter code.');
    }
    return problems;
}
