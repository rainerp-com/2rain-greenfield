import { assertUnicodeScalarString, COMPILE_REFERENCE_PATH, } from './canonicalize.js';
import { CanonicalModelError, diagnostic } from './diagnostics.js';
export function parseStrictJson(input) {
    return parseStrictJsonWith(input, !COMPILE_REFERENCE_PATH);
}
/** Test seam (COMPILE-PERF-3): the strict parser alone, never the fast path. */
export function parseStrictJsonWithoutFastPath(input) {
    return parseStrictJsonWith(input, false);
}
function parseStrictJsonWith(input, fast) {
    const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
    let text;
    try {
        text =
            typeof input === 'string'
                ? input
                : new TextDecoder('utf-8', { fatal: true }).decode(input);
    }
    catch {
        throw jsonError('CANON_JSON_INVALID_UTF8', 'authored JSON must be valid UTF-8', 'encode the document as UTF-8 without replacement characters');
    }
    if (text.charCodeAt(0) === 0xfeff) {
        throw jsonError('CANON_JSON_BOM_FORBIDDEN', 'authored JSON does not admit a byte-order mark', 'remove the leading UTF-8 BOM');
    }
    assertUnicodeScalarString(text, '$');
    if (fast) {
        const value = parseRegularJson(text);
        if (value !== IRREGULAR)
            return { byteLength: bytes.byteLength, value };
    }
    const parser = new StrictJsonParser(text);
    return { byteLength: bytes.byteLength, value: parser.parse() };
}
const IRREGULAR = Symbol('irregular');
/**
 * COMPILE-PERF-3: the same parse by character codes, for input the strict
 * parser accepts. It builds the same values (null-prototype objects with
 * keys in document order, arrays, the same strings and numbers) and returns
 * IRREGULAR at the first thing it does not take on the fast path -- any
 * error the strict parser would report, a duplicate key, a string with an
 * escape or a control character it would hand to `JSON.parse` -- so the strict
 * parser then runs from the start and accepts or refuses exactly as before. A
 * string without an escape is the text between its quotes: the whole text has
 * already passed `assertUnicodeScalarString` and the quotes cannot split a
 * surrogate pair, and that is what `JSON.parse` returns for it.
 */
function parseRegularJson(source) {
    let index = 0;
    const length = source.length;
    const number = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
    const whitespace = () => {
        let code = source.charCodeAt(index);
        while (code === 32 || code === 10 || code === 13 || code === 9) {
            index += 1;
            code = source.charCodeAt(index);
        }
    };
    const string = () => {
        const start = index + 1;
        let at = start;
        while (at < length) {
            const code = source.charCodeAt(at);
            if (code === 34) {
                index = at + 1;
                return source.slice(start, at);
            }
            if (code === 92 || code < 32)
                return IRREGULAR;
            at += 1;
        }
        return IRREGULAR;
    };
    const value = () => {
        whitespace();
        const code = source.charCodeAt(index);
        if (code === 123) {
            index += 1;
            const result = Object.create(null);
            whitespace();
            if (source.charCodeAt(index) === 125) {
                index += 1;
                return result;
            }
            while (true) {
                whitespace();
                if (source.charCodeAt(index) !== 34)
                    return IRREGULAR;
                const key = string();
                if (key === IRREGULAR || Object.hasOwn(result, key))
                    return IRREGULAR;
                whitespace();
                if (source.charCodeAt(index) !== 58)
                    return IRREGULAR;
                index += 1;
                const entry = value();
                if (entry === IRREGULAR)
                    return IRREGULAR;
                result[key] = entry;
                whitespace();
                const delimiter = source.charCodeAt(index);
                index += 1;
                if (delimiter === 125)
                    return result;
                if (delimiter !== 44)
                    return IRREGULAR;
            }
        }
        if (code === 91) {
            index += 1;
            const result = [];
            whitespace();
            if (source.charCodeAt(index) === 93) {
                index += 1;
                return result;
            }
            while (true) {
                const entry = value();
                if (entry === IRREGULAR)
                    return IRREGULAR;
                result.push(entry);
                whitespace();
                const delimiter = source.charCodeAt(index);
                index += 1;
                if (delimiter === 93)
                    return result;
                if (delimiter !== 44)
                    return IRREGULAR;
            }
        }
        if (code === 34)
            return string();
        if (code === 116)
            return literal('true', true);
        if (code === 102)
            return literal('false', false);
        if (code === 110)
            return literal('null', null);
        if (code === 45 || (code >= 48 && code <= 57)) {
            number.lastIndex = index;
            const match = number.exec(source);
            if (!match)
                return IRREGULAR;
            index += match[0].length;
            const parsed = Number(match[0]);
            return Number.isFinite(parsed) ? parsed : IRREGULAR;
        }
        return IRREGULAR;
    };
    const literal = (spelling, result) => {
        if (!source.startsWith(spelling, index))
            return IRREGULAR;
        index += spelling.length;
        return result;
    };
    try {
        const result = value();
        if (result === IRREGULAR)
            return IRREGULAR;
        whitespace();
        return index === length ? result : IRREGULAR;
    }
    catch {
        return IRREGULAR;
    }
}
class StrictJsonParser {
    source;
    index = 0;
    constructor(source) {
        this.source = source;
    }
    parse() {
        const value = this.parseValue('$');
        this.skipWhitespace();
        if (this.index !== this.source.length)
            this.fail('trailing content');
        return value;
    }
    parseValue(path) {
        this.skipWhitespace();
        const token = this.source[this.index];
        if (token === '{')
            return this.parseObject(path);
        if (token === '[')
            return this.parseArray(path);
        if (token === '"')
            return this.parseString(path);
        if (token === 't')
            return this.parseLiteral('true', true);
        if (token === 'f')
            return this.parseLiteral('false', false);
        if (token === 'n')
            return this.parseLiteral('null', null);
        if (token === '-' || (token !== undefined && /[0-9]/.test(token))) {
            return this.parseNumber();
        }
        this.fail('expected a JSON value');
    }
    parseObject(path) {
        this.index += 1;
        const result = Object.create(null);
        const keys = new Set();
        this.skipWhitespace();
        if (this.source[this.index] === '}') {
            this.index += 1;
            return result;
        }
        while (true) {
            this.skipWhitespace();
            if (this.source[this.index] !== '"')
                this.fail('expected an object key');
            const key = this.parseString(path);
            if (keys.has(key)) {
                throw new CanonicalModelError([
                    diagnostic('CANON_JSON_DUPLICATE_KEY', `${path}.${key}`, 'object keys are unique before schema validation', 'keep exactly one occurrence of the property'),
                ]);
            }
            keys.add(key);
            this.skipWhitespace();
            if (this.source[this.index] !== ':')
                this.fail('expected a colon');
            this.index += 1;
            result[key] = this.parseValue(`${path}.${key}`);
            this.skipWhitespace();
            const delimiter = this.source[this.index];
            if (delimiter === '}') {
                this.index += 1;
                return result;
            }
            if (delimiter !== ',')
                this.fail('expected a comma or closing brace');
            this.index += 1;
        }
    }
    parseArray(path) {
        this.index += 1;
        const result = [];
        this.skipWhitespace();
        if (this.source[this.index] === ']') {
            this.index += 1;
            return result;
        }
        while (true) {
            result.push(this.parseValue(`${path}[${result.length}]`));
            this.skipWhitespace();
            const delimiter = this.source[this.index];
            if (delimiter === ']') {
                this.index += 1;
                return result;
            }
            if (delimiter !== ',')
                this.fail('expected a comma or closing bracket');
            this.index += 1;
        }
    }
    parseString(path) {
        const start = this.index;
        this.index += 1;
        let escaped = false;
        while (this.index < this.source.length) {
            const token = this.source[this.index];
            if (!escaped && token === '"') {
                this.index += 1;
                const raw = this.source.slice(start, this.index);
                try {
                    const value = JSON.parse(raw);
                    assertUnicodeScalarString(value, path);
                    return value;
                }
                catch (error) {
                    if (error instanceof CanonicalModelError)
                        throw error;
                    this.fail('invalid string escape');
                }
            }
            if (!escaped && token === '\\') {
                escaped = true;
            }
            else {
                escaped = false;
            }
            this.index += 1;
        }
        this.fail('unterminated string');
    }
    parseLiteral(spelling, value) {
        if (this.source.slice(this.index, this.index + spelling.length) !== spelling) {
            this.fail(`invalid ${spelling} literal`);
        }
        this.index += spelling.length;
        return value;
    }
    parseNumber() {
        const remainder = this.source.slice(this.index);
        const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(remainder);
        if (!match)
            this.fail('invalid number');
        this.index += match[0].length;
        const value = Number(match[0]);
        if (!Number.isFinite(value))
            this.fail('non-finite number');
        return value;
    }
    skipWhitespace() {
        while ([' ', '\n', '\r', '\t'].includes(this.source[this.index] ?? '')) {
            this.index += 1;
        }
    }
    fail(reason) {
        throw jsonError('CANON_JSON_INVALID', `authored JSON is invalid at offset ${this.index}: ${reason}`, 'supply one complete JSON value using the closed authored schema');
    }
}
function jsonError(code, rule, acceptedAlternative) {
    return new CanonicalModelError([
        diagnostic(code, '$', rule, acceptedAlternative),
    ]);
}
