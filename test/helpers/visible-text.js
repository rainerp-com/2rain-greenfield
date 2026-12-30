"use strict";
/**
 * CODE-SCAN-CLEAN-1: the one way tests read served HTML as a person reads it.
 * Tags are dropped by a single scan (no expression that could leave a new tag
 * behind), then character references are decoded once, in one pass, so
 * `&amp;lt;` reads `&lt;` and never `<`. Script bodies are found by the same
 * kind of scan, matching any case and a closing tag with trailing space.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.decodeEntities = decodeEntities;
exports.withoutTags = withoutTags;
exports.visibleText = visibleText;
exports.scriptElements = scriptElements;
exports.pageText = pageText;
exports.bodyRows = bodyRows;
const NAMED = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: '\u00a0',
};
function isDigit(character, hex) {
    return ((character >= '0' && character <= '9') ||
        (hex &&
            ((character >= 'a' && character <= 'f') ||
                (character >= 'A' && character <= 'F'))));
}
/** The character one reference names, or undefined when it names none. */
function reference(body) {
    if (body.startsWith('#')) {
        const hex = body[1] === 'x' || body[1] === 'X';
        const digits = body.slice(hex ? 2 : 1);
        if (digits === '' ||
            digits.length > 7 ||
            ![...digits].every((c) => isDigit(c, hex)))
            return undefined;
        const code = Number.parseInt(digits, hex ? 16 : 10);
        return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
            ? String.fromCodePoint(code)
            : undefined;
    }
    return Object.hasOwn(NAMED, body) ? NAMED[body] : undefined;
}
/**
 * Decodes `&amp;`, `&lt;`, `&gt;`, `&quot;`, `&apos;`, `&nbsp;` and numeric
 * references in one left-to-right pass; the output is never read again, so
 * nothing is decoded twice. An unknown or unterminated reference stays as
 * written.
 */
function decodeEntities(text) {
    let out = '';
    let at = 0;
    while (at < text.length) {
        const amp = text.indexOf('&', at);
        if (amp === -1)
            break;
        out += text.slice(at, amp);
        // A reference is short; looking no further keeps the scan linear.
        const near = text.slice(amp + 1, amp + 11).indexOf(';');
        const semi = near === -1 ? -1 : amp + 1 + near;
        const decoded = semi === -1 ? undefined : reference(text.slice(amp + 1, semi));
        if (decoded === undefined) {
            out += '&';
            at = amp + 1;
        }
        else {
            out += decoded;
            at = semi + 1;
        }
    }
    return out + text.slice(at);
}
/**
 * Drops every tag (from `<` to the next `>`, at least one character between)
 * in one scan, leaving `gap` in its place. A `<` with no closing `>` is kept
 * with the rest of the text.
 */
function withoutTags(html, gap = '') {
    let out = '';
    let at = 0;
    while (at < html.length) {
        const open = html.indexOf('<', at);
        if (open === -1)
            break;
        const close = html.indexOf('>', open + 1);
        if (close === -1)
            break;
        if (close === open + 1) {
            // `<>` is not a tag; it stays as written.
            out += html.slice(at, open + 1);
            at = open + 1;
            continue;
        }
        out += html.slice(at, open) + gap;
        at = close + 1;
    }
    return out + html.slice(at);
}
/** What a person reads in an HTML fragment: tags dropped, then decoded once. */
function visibleText(html) {
    return decodeEntities(withoutTags(html));
}
/** True where a tag name ends: whitespace, `/`, `>` or the end of the text. */
const endsName = (character) => character === undefined ||
    character === '/' ||
    character === '>' ||
    character.trim() === '';
/** Where the next `<name` tag (any case, whole name) starts, or -1. */
function tagStart(html, name, from) {
    let at = html.indexOf('<', from);
    while (at !== -1 &&
        !(html.slice(at + 1, at + 1 + name.length).toLowerCase() === name &&
            endsName(html[at + 1 + name.length])))
        at = html.indexOf('<', at + 1);
    return at;
}
/**
 * Every `<script …>body</script …>` in a document, with its opening tag and
 * body as written. The tag name matches in any case; a script with no end tag
 * runs to the end of the document, as a browser reads it.
 */
function scriptElements(html) {
    const found = [];
    let at = tagStart(html, 'script', 0);
    while (at !== -1) {
        const openEnd = html.indexOf('>', at);
        if (openEnd === -1)
            break;
        const close = tagStart(html, '/script', openEnd + 1);
        found.push({
            openTag: html.slice(at, openEnd + 1),
            body: html.slice(openEnd + 1, close === -1 ? html.length : close),
        });
        if (close === -1)
            break;
        const closeEnd = html.indexOf('>', close);
        if (closeEnd === -1)
            break;
        at = tagStart(html, 'script', closeEnd + 1);
    }
    return found;
}
/** Drops each `<name …>…</name …>` whole, leaving one space in its place. */
function withoutElement(html, name) {
    let out = '';
    let at = 0;
    let open = tagStart(html, name, 0);
    while (open !== -1) {
        const close = tagStart(html, `/${name}`, open + 1);
        const end = close === -1 ? -1 : html.indexOf('>', close);
        out += `${html.slice(at, open)} `;
        at = end === -1 ? html.length : end + 1;
        open = tagStart(html, name, at);
    }
    return out + html.slice(at);
}
/**
 * A whole page as a person reads it: no styles or scripts, a space for each
 * tag, references decoded once, runs of white space as one space.
 */
function pageText(html) {
    const body = withoutElement(withoutElement(html, 'style'), 'script');
    return decodeEntities(withoutTags(body, ' ')).replace(/\s+/gu, ' ');
}
/** The inside of each table row that holds data cells, in one pass. */
function bodyRows(html) {
    return html
        .split('<tr role="row">')
        .slice(1)
        .flatMap((part) => {
        const end = part.indexOf('</tr>');
        return end !== -1 && part.startsWith('<td') ? [part.slice(0, end)] : [];
    });
}
