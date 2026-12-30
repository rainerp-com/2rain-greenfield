/**
 * ROLLBACK-DRIFT-2: what a saved change brings back. Taking a change back keeps
 * what people typed; the same field, link, choice or record type added again
 * shows it again. Which ones is asked once, when the change is drafted
 * (`returningNames`), and stored beside the change as `returning`; every review
 * reads it from there. It is no part of the change: parsing leaves it out, so a
 * caller cannot send it and nothing is applied, admitted or compared by it.
 */
const isRow = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
/** A change without what is stored beside it; anything else as it came. */
export function withoutReturning(change) {
    if (!isRow(change) || !Object.hasOwn(change, 'returning'))
        return change;
    const { returning: _returning, ...rest } = change;
    void _returning;
    return rest;
}
/** The change as it is stored. Nothing comes back: the change itself. */
export const withReturning = (change, names) => (names.length ? { ...change, returning: [...names] } : change);
/** The names stored beside a change. */
export function storedReturning(stored) {
    const names = isRow(stored) ? stored.returning : undefined;
    return Array.isArray(names)
        ? names.filter((name) => typeof name === 'string')
        : [];
}
/** The reviewed text with the one sentence about it at its end. */
export const withReturningSentence = (text, names) => names.length
    ? `${text}\n\nWhat was typed before comes back, because this was here and was taken away: ${names.join(', ')}.`
    : text;
