import { createHash } from 'node:crypto';
import { CONTENT_HASH_DOMAIN } from './constants.js';
import { CanonicalModelError, diagnostic } from './diagnostics.js';
/**
 * COMPILE-PERF-1 byte-identity seam. Set only by a test, in the isolated
 * worker's environment: every output-affecting speed-up (the native
 * canonicalize path, the normalize and canonical-text caches, the derivation
 * check's shared work, the worker's shared artifact entries) steps aside and
 * the pre-COMPILE-PERF-1 composition runs, so the test can compare the bytes
 * both paths produce for the same step.
 */
export const COMPILE_REFERENCE_PATH = globalThis
    .process?.env?.NORTH_STAR_COMPILE_REFERENCE_PATH === '1';
/**
 * COMPILE-PERF-3: the work meter. Step counters (never the wall clock) for
 * the whole-package passes one Customize step pays for: normalizations,
 * derivation checks, uncached normalized-package parses, compiles, and every
 * character `canonicalize` prints (a pass over a subtree prints it). The
 * chain-work budget test (`test/unit/compile-chain-work.test.ts`) reads them,
 * so a new pass over the package, or a repeated one, fails a counted budget.
 * Counting is a few additions per pass; nothing reads the meter to decide.
 */
export const COMPILE_WORK = {
    canonicalCharacters: 0,
    compiles: 0,
    derivationChecks: 0,
    normalizations: 0,
    normalizedParses: 0,
};
export function canonicalize(value) {
    const text = canonicalText(value);
    COMPILE_WORK.canonicalCharacters += text.length;
    return text;
}
function canonicalText(value) {
    if (COMPILE_REFERENCE_PATH)
        return appendCanonical('', value);
    const sorted = sortedPlainCopy(value);
    return sorted === UNSORTABLE
        ? appendCanonical('', value)
        : JSON.stringify(sorted);
}
/**
 * COMPILE-PERF-3: `structuredClone(value)` for plain data, without the
 * serializer round trip. It copies null, booleans, numbers, strings,
 * undefined, ordinary arrays without holes or extra properties, and objects
 * whose prototype is `Object.prototype` or null (copied as ordinary objects,
 * own enumerable string keys in enumeration order) -- exactly what the
 * structured clone gives for them. An object reached twice (a shared or a
 * cyclic reference) gets its one copy both times, as the clone does. Anything
 * else -- another prototype, a function, a symbol, a bigint, a `__proto__`
 * key -- makes it hand the whole value to `structuredClone`, so the result
 * (or the error) is the clone's.
 */
export function copyPlainData(value) {
    const copies = new Map();
    const copy = (entry) => {
        if (entry === null)
            return entry;
        switch (typeof entry) {
            case 'boolean':
            case 'number':
            case 'string':
            case 'undefined':
                return entry;
            case 'object':
                break;
            default:
                return UNCOPIED;
        }
        if (copies.has(entry))
            return copies.get(entry);
        if (Array.isArray(entry)) {
            if (Object.getPrototypeOf(entry) !== Array.prototype)
                return UNCOPIED;
            const length = entry.length;
            const result = new Array(length);
            copies.set(entry, result);
            for (let index = 0; index < length; index += 1) {
                const item = entry[index];
                if (item === undefined && !(index in entry))
                    return UNCOPIED;
                const copied = copy(item);
                if (copied === UNCOPIED)
                    return UNCOPIED;
                result[index] = copied;
            }
            return Object.keys(entry).length === length ? result : UNCOPIED;
        }
        const prototype = Object.getPrototypeOf(entry);
        if (prototype !== Object.prototype && prototype !== null)
            return UNCOPIED;
        const record = entry;
        const result = {};
        copies.set(entry, result);
        const keys = Object.keys(record);
        for (let index = 0; index < keys.length; index += 1) {
            const key = keys[index];
            if (key === '__proto__')
                return UNCOPIED;
            const copied = copy(record[key]);
            if (copied === UNCOPIED)
                return UNCOPIED;
            result[key] = copied;
        }
        return result;
    };
    const result = copy(value);
    return result === UNCOPIED ? structuredClone(value) : result;
}
const UNCOPIED = Symbol('uncopied');
const UNSORTABLE = Symbol('unsortable');
/**
 * The fast path: a copy of `value` whose objects hold their keys in
 * code-unit order, for the native `JSON.stringify` to print. It is taken only
 * when every node is one `appendCanonical` prints without refusing -- null, a
 * boolean, a well-formed string, a safe integer other than negative zero, an
 * array with no hole or undefined entry, a plain object -- and no key is one an object
 * enumerates ahead of insertion order (an array index). Then both print the
 * same characters: the same `JSON.stringify` escaping for every string and
 * key, the same decimal for every safe integer, the same key order. Anything
 * else returns UNSORTABLE and `appendCanonical` prints or refuses it exactly
 * as before (a `__proto__` key, which assignment would not create, too).
 *
 * COMPILE-PERF-2: the copy is lazy. A plain object whose own keys are already
 * in code-unit order, or an ordinary array, whose entries all come back
 * unchanged, is returned as it is instead of copied (about three in four
 * objects of a compiled package are), so `JSON.stringify` prints the same
 * keys in the same order from the same data properties. Every node is still
 * checked as before; only the allocation of an identical copy is skipped.
 */
function sortedPlainCopy(value) {
    if (value === null)
        return value;
    switch (typeof value) {
        case 'boolean':
            return value;
        case 'string':
            return value.isWellFormed() ? value : UNSORTABLE;
        case 'number':
            return Number.isSafeInteger(value) && !Object.is(value, -0)
                ? value
                : UNSORTABLE;
        case 'object':
            break;
        default:
            return UNSORTABLE;
    }
    // COMPILE-PERF-3 (review of COMPILE-PERF-2, item 1): an own `toJSON`,
    // enumerable or not, is something `JSON.stringify` would call on the value
    // returned as it is, while the copy (and the builder) never carried it, so
    // the builder prints such a node.
    if (Object.hasOwn(value, 'toJSON'))
        return UNSORTABLE;
    if (Array.isArray(value)) {
        // Only an ordinary array prints itself the way its copy would.
        let copy = Object.getPrototypeOf(value) === Array.prototype
            ? undefined
            : new Array(value.length);
        for (let index = 0; index < value.length; index += 1) {
            const entry = value[index];
            // A hole or an undefined entry: the builder prints or refuses it.
            const sorted = entry === undefined ? UNSORTABLE : sortedPlainCopy(entry);
            if (sorted === UNSORTABLE)
                return UNSORTABLE;
            if (!copy && sorted !== entry)
                copy = value.slice(0, index);
            if (copy)
                copy[index] = sorted;
        }
        return copy ?? value;
    }
    if (!isPlainObject(value))
        return UNSORTABLE;
    const own = Object.keys(value);
    let ordered = true;
    for (let index = 1; index < own.length && ordered; index += 1)
        ordered = own[index - 1] < own[index];
    const keys = ordered ? own : own.sort();
    let copy;
    for (let index = 0; index < keys.length; index += 1) {
        const key = keys[index];
        if (key === '__proto__' || isArrayIndexKey(key))
            return UNSORTABLE;
        const entry = value[key];
        const sorted = sortedPlainCopy(entry);
        if (sorted === UNSORTABLE)
            return UNSORTABLE;
        if (!copy && (!ordered || sorted !== entry)) {
            copy = {};
            for (let earlier = 0; earlier < index; earlier += 1)
                copy[keys[earlier]] = value[keys[earlier]];
        }
        if (copy)
            copy[key] = sorted;
    }
    return copy ?? value;
}
/** A key an ordinary object enumerates first, in numeric order. */
function isArrayIndexKey(key) {
    const first = key.charCodeAt(0);
    if (!(first >= 0x30 && first <= 0x39))
        return false;
    return /^(?:0|[1-9][0-9]*)$/u.test(key) && Number(key) < 2 ** 32 - 1;
}
/**
 * One pass that appends to a single string (V8 keeps it as a rope), instead
 * of building and joining an array of strings per node. Keys are sorted with
 * the default comparator, which orders strings by UTF-16 code units exactly as
 * `compareCodeUnits` does (own keys are unique, so ties never arise). A string
 * is checked with the native `isWellFormed` and only an ill-formed one walks
 * `assertUnicodeScalarString` for its exact diagnostic, so the output and
 * every refusal are the ones the previous implementation gave.
 */
function appendCanonical(out, value) {
    if (value === null)
        return out + 'null';
    switch (typeof value) {
        case 'boolean':
            return out + (value ? 'true' : 'false');
        case 'string':
            if (!value.isWellFormed())
                assertUnicodeScalarString(value, '$');
            return out + JSON.stringify(value);
        case 'number':
            if (!Number.isSafeInteger(value) || Object.is(value, -0)) {
                throw new CanonicalModelError([
                    diagnostic('CANON_NUMBER_NOT_SAFE_INTEGER', '$', 'JSON numbers are limited to safe integers and negative zero is forbidden', 'encode exact decimals and large integers as constrained canonical strings'),
                ]);
            }
            return out + String(value);
        default:
            break;
    }
    if (Array.isArray(value)) {
        out += '[';
        for (let index = 0; index < value.length; index += 1) {
            if (index > 0)
                out += ',';
            // A hole prints as nothing, as `Array.prototype.map` + `join` did.
            if (index in value)
                out = appendCanonical(out, value[index]);
        }
        return out + ']';
    }
    if (isPlainObject(value)) {
        const keys = Object.keys(value).sort();
        out += '{';
        for (let index = 0; index < keys.length; index += 1) {
            const key = keys[index];
            if (index > 0)
                out += ',';
            out = appendCanonical(out + JSON.stringify(key) + ':', value[key]);
        }
        return out + '}';
    }
    throw new CanonicalModelError([
        diagnostic('CANON_VALUE_UNSUPPORTED', '$', 'canonical JSON accepts only null, booleans, strings, safe integers, arrays, and plain objects', 'replace the value with a schema-declared canonical value node'),
    ]);
}
export function canonicalizeAndHash(value) {
    return canonicalTextAndHash(canonicalize(value));
}
/** `canonicalizeAndHash` for a value whose canonical text is already known. */
export function canonicalTextAndHash(text) {
    const bytes = new TextEncoder().encode(text);
    const contentHash = createHash('sha256')
        .update(CONTENT_HASH_DOMAIN, 'utf8')
        .update(Uint8Array.of(0))
        .update(bytes)
        .digest('hex');
    return { bytes, contentHash, text };
}
export function assertUnicodeScalarString(value, path) {
    // COMPILE-PERF-3: a well-formed string has no lone surrogate, which is the
    // only thing the loop below refuses; it runs only to name the first one.
    if (!COMPILE_REFERENCE_PATH && value.isWellFormed())
        return;
    for (let index = 0; index < value.length; index += 1) {
        const unit = value.charCodeAt(index);
        if (unit >= 0xd800 && unit <= 0xdbff) {
            const next = value.charCodeAt(index + 1);
            if (!(next >= 0xdc00 && next <= 0xdfff)) {
                throw new CanonicalModelError([
                    diagnostic('CANON_UNICODE_LONE_SURROGATE', path, 'stored strings contain Unicode scalar values without normalization', 'replace the lone high surrogate with a valid Unicode scalar value'),
                ]);
            }
            index += 1;
            continue;
        }
        if (unit >= 0xdc00 && unit <= 0xdfff) {
            throw new CanonicalModelError([
                diagnostic('CANON_UNICODE_LONE_SURROGATE', path, 'stored strings contain Unicode scalar values without normalization', 'replace the lone low surrogate with a valid Unicode scalar value'),
            ]);
        }
    }
}
function isPlainObject(value) {
    if (typeof value !== 'object' || value === null)
        return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}
