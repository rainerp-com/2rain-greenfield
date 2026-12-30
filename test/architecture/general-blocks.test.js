"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const monthly_books_js_1 = require("../../packages/canonical-model/src/monthly-books.js");
/**
 * RULE ZERO (AGENTS.md; owner, 27 December 2026): general blocks only.
 *
 * This test sees three things, read from the source: page headings, addresses
 * a page is reached by, and the kinds of change Customize offers. Each is
 * compared with `general-blocks.baseline.json` BOTH ways: what is new is red,
 * and what is gone has to leave the list, so one page cannot be swapped for
 * another. It does not see a panel, a list, a button or a branch inside an old
 * page: those are the reviewer's to find.
 */
const HOW = [
    'RULE ZERO: do not list a page you made by hand. Build or widen the general block and make the page from it.',
    '`headings`, `addresses` and `handMadePages` only lose lines, or change the words of a line that stands.',
    'What is new and GENERAL stands under `general`, and is read as Critical:',
    '- a heading of a general component, "file | words | how often", with the test on a made-up record type;',
    '- an address a general component reads, with the words which component it is.',
    'A refusal goes through `messageBody` (message-render.ts), which is not counted.',
    'A new change kind says in its line which general block it is.',
].join('\n');
const PAGE_ROOTS = ['apps/web/src', 'apps/api/src'];
const KINDS = 'packages/customization/src/change-kinds';
const HEADING = /<h1\b[^>]*>([\s\S]{0,60}?)(?:<\/h1>|$|[\r\n])|\bbuyingHeading\(\s*('[^'\n]*'|"[^"\n]*"|\x60[^\x60\n]*\x60|[\w.]+)/gu;
const NAME = String.raw `('[^'\n]*'|"[^"\n]*"|\x60[^\x60\n]*\x60|[A-Za-z_][\w.]*)`;
const ADDRESSES = [
    new RegExp(String.raw `\b(?:searchParams|params)\s*\??\.\s*(?:has|get|getAll)\(\s*${NAME}\s*,?\s*\)`, 'gu'),
    new RegExp(String.raw `\bpathname\s*[!=]==?\s*${NAME}`, 'gu'),
    new RegExp(String.raw `\bpathname\s*\??\.\s*(?:startsWith|endsWith|includes|match)\(\s*${NAME}`, 'gu'),
    /\bcase\s+(['"]\/[^'"\n]*['"])\s*:/gu,
];
const PAGE_MARKUP = /<(?:h1|h2|table|tr|td|button)\b/u;
const baseline = JSON.parse((0, node_fs_1.readFileSync)('test/architecture/general-blocks.baseline.json', 'utf8'));
function sources(...roots) {
    const found = new Map();
    for (const root of roots)
        for (const entry of (0, node_fs_1.readdirSync)(root, {
            recursive: true,
            withFileTypes: true,
        })) {
            if (!entry.isFile() || !/\.tsx?$/u.test(entry.name))
                continue;
            const path = (0, node_path_1.join)(entry.parentPath, entry.name).replaceAll('\\', '/');
            found.set(path, (0, node_fs_1.readFileSync)(path, 'utf8'));
        }
    return found;
}
function headingsOf(files) {
    const all = {};
    for (const [file, text] of files)
        for (const match of text.matchAll(HEADING)) {
            const words = (match[1] ?? match[2] ?? '').replace(/\s+/gu, ' ').trim();
            const own = (all[file] ??= {});
            own[words] = (own[words] ?? 0) + 1;
        }
    return all;
}
/** A name in capitals or in quotes says itself. A variable is listed as `file#*`,
 * so that giving it another name changes nothing. */
function addressesOf(files) {
    const all = new Set();
    for (const [file, text] of files)
        for (const pattern of ADDRESSES)
            for (const match of text.matchAll(pattern)) {
                const name = (match[1] ?? '').replace(/^["`]|["`]$/gu, "'");
                all.add(/^(?:'|[A-Z][A-Z\d_]*$)/u.test(name) ? name : `${file}#*`);
            }
    return all;
}
function problemsOf(pages, kinds, parts, listed) {
    const problems = [];
    const both = (what, seen, known) => {
        for (const one of seen)
            if (!known.has(one))
                problems.push(`new ${what}: ${one}`);
        for (const one of known)
            if (!seen.has(one))
                problems.push(`gone, take it off the list: ${what} ${one}`);
    };
    const flat = (all) => new Set(Object.entries(all).flatMap(([file, own]) => Object.entries(own).map(([words, n]) => `${file} | ${words} | ${n}`)));
    const general = Object.keys(listed.general);
    both('page heading', flat(headingsOf(pages)), new Set([
        ...flat(listed.headings),
        ...general.filter((one) => one.includes(' | ')),
    ]));
    both('page address', addressesOf(pages), new Set([
        ...listed.addresses,
        ...Object.keys(listed.handMadePages),
        ...general.filter((one) => !one.includes(' | ')),
    ]));
    both('change kind', new Set(kinds), new Set(Object.keys(listed.changeKinds)));
    both('part of the monthly books', new Set(parts), new Set(listed.monthlyBookParts));
    return problems;
}
const pages = sources(...PAGE_ROOTS);
const kinds = (0, node_fs_1.readdirSync)(KINDS).sort();
const now = (extra = {}, moreKinds = [], moreParts = []) => problemsOf(new Map([...pages, ...Object.entries(extra)]), [...kinds, ...moreKinds], [...monthly_books_js_1.MONTHLY_BOOK_PARTS, ...moreParts], baseline);
(0, node_test_1.default)('RULE ZERO: no page is made by hand, and the list of old ones only shrinks', () => {
    strict_1.default.ok(pages.size > 20, 'the sources were read');
    strict_1.default.deepEqual(now(), [], HOW);
});
(0, node_test_1.default)('RULE ZERO: each way to add a page by hand is seen', () => {
    const file = 'apps/web/src/pay-drivers.ts';
    for (const text of [
        '`<h1>Pay the drivers</h1>`',
        "buyingHeading('Pay the drivers')",
        "url.searchParams.has('payDrivers')",
        'url.searchParams?.has("payDrivers")',
        'url.searchParams.get(`payDrivers`)',
        'url.searchParams.get(\n  PAY_DRIVERS,\n)',
        'url.searchParams.has(name)',
        "params.has('payDrivers')",
        "url.pathname === '/drivers'",
        'url.pathname === DRIVERS_PATH',
        "url.pathname.startsWith('/drivers')",
        "switch (url.pathname) { case '/drivers': }",
    ])
        strict_1.default.equal(now({ [file]: text }).length, 1, text);
    strict_1.default.equal(now({ 'apps/api/src/drivers.ts': '`<h1>Pay the drivers</h1>`' }).length, 1);
    strict_1.default.deepEqual(now({}, ['declare-pay-drivers.ts']), [
        'new change kind: declare-pay-drivers.ts',
    ]);
    strict_1.default.deepEqual(now({}, [], ['payDrivers']), [
        'new part of the monthly books: payDrivers',
    ]);
});
(0, node_test_1.default)('RULE ZERO: one page swapped for another is seen, and so is a page that is gone', () => {
    const [file, text] = [...pages].find(([, one]) => /<h1>[^<$]+<\/h1>/u.test(one));
    const swapped = now({
        [file]: text.replace(/<h1>[^<$]+<\/h1>/u, '<h1>Pay the drivers</h1>'),
    });
    strict_1.default.ok(swapped.some((one) => one.startsWith('new page heading')));
    strict_1.default.ok(swapped.some((one) => one.startsWith('gone')));
    strict_1.default.ok(problemsOf(new Map(), kinds, monthly_books_js_1.MONTHLY_BOOK_PARTS, baseline).length > 100);
});
(0, node_test_1.default)('RULE ZERO: a new general component has one honest way in, and names its proof', () => {
    const file = 'apps/web/src/rows-view.ts';
    const extra = {
        [file]: '`<h1>${h(surface.label)}</h1>`; url.searchParams.get(name)',
    };
    const heading = `${file} | \${h(surface.label)} | 1`;
    strict_1.default.equal(now(extra).length, 2);
    strict_1.default.deepEqual(problemsOf(new Map([...pages, ...Object.entries(extra)]), kinds, monthly_books_js_1.MONTHLY_BOOK_PARTS, {
        ...baseline,
        general: {
            ...baseline.general,
            [heading]: 'test/architecture/general-blocks.test.ts',
            [`${file}#*`]: 'the rows view of any record type',
        },
    }), []);
    for (const [one, proof] of Object.entries(baseline.general))
        if (one.includes(' | '))
            strict_1.default.ok((0, node_fs_1.existsSync)(proof), `${one}: ${proof} does not exist`);
        else
            strict_1.default.ok(proof.length > 10, `${one}: say which component reads it`);
});
(0, node_test_1.default)('RULE ZERO: an engine brings no page of its own', () => {
    const engines = (0, node_fs_1.readdirSync)('packages')
        .map((name) => `packages/${name}/src`)
        .filter((root) => (0, node_fs_1.existsSync)(root));
    for (const [file, text] of sources(...engines))
        strict_1.default.doesNotMatch(text, PAGE_MARKUP, `${file} writes page markup`);
});
(0, node_test_1.default)('RULE ZERO stands first in the doctrine and in the review', () => {
    const doctrine = (0, node_fs_1.readFileSync)('AGENTS.md', 'utf8');
    const first = doctrine.indexOf('\n## ');
    strict_1.default.match(doctrine.slice(first, first + 80), /RULE ZERO: GENERAL BLOCKS ONLY/u);
    for (const file of [
        'CLAUDE.md',
        '.agents/skills/review-tiers/SKILL.md',
        '.agents/skills/mission-cadence/SKILL.md',
        '.agents/skills/ux-grammar/SKILL.md',
    ])
        strict_1.default.match((0, node_fs_1.readFileSync)(file, 'utf8'), /RULE ZERO/u, file);
});
