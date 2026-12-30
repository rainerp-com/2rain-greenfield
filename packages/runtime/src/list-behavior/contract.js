/**
 * The closed-contract strictness primitives. They live in their own leaf so
 * that request parsing and cursor decoding can both refuse a malformed shape
 * without either importing the other: `index.ts` and `cursor.ts` depend on
 * this file, and this file depends on neither.
 */
export class SharedListContractError extends Error {
    code;
    subjectId;
    name = 'SharedListContractError';
    constructor(code, message, subjectId = null) {
        super(message);
        this.code = code;
        this.subjectId = subjectId;
    }
}
export function assertExactKeys(value, expected, allowMissing = false) {
    const actual = Object.keys(value).sort();
    const expectedSorted = [...expected].sort();
    if (actual.some((key) => !expectedSorted.includes(key)) ||
        (!allowMissing && actual.join('\0') !== expectedSorted.join('\0'))) {
        throw malformed('list object keys do not match the closed contract');
    }
}
export function malformed(message) {
    return new SharedListContractError('LIST_INPUT_MALFORMED', message);
}
export function isRecord(value) {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return false;
    }
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}
