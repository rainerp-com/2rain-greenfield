"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const architecture_fixture_js_1 = require("../helpers/architecture-fixture.js");
const web_surface_generic_styling_baseline_js_1 = require("./web-surface-generic-styling.baseline.js");
const QUALIFIED_DEFINITION_ID = /[a-z][a-z0-9_-]*(?:\.[a-z0-9_-]+)*:(?:entity|surface|module|field|operation|lifecycle)\.[a-z0-9_.]+/gu;
function definitionVocabulary(root) {
    const names = new Set(web_surface_generic_styling_baseline_js_1.WEB_SURFACE_GENERIC_STYLING_BASELINE.businessWords);
    for (const source of web_surface_generic_styling_baseline_js_1.WEB_SURFACE_GENERIC_STYLING_BASELINE.vocabularySources) {
        const text = (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(root, source), 'utf8');
        for (const match of text.matchAll(/[a-z][a-z0-9_-]*(?:\.[a-z0-9_-]+)*:(?:entity|surface|module|field)\.([a-z0-9_]+)/gu)) {
            names.add(match[1]);
        }
    }
    return names;
}
function words(token) {
    return token
        .replace(/([a-z0-9])([A-Z])/gu, '$1_$2')
        .toLowerCase()
        .split(/[-_]+/u)
        .filter(Boolean);
}
/** True when the token's words contain a vocabulary name's words in a row. */
function namesDefinition(token, vocabulary) {
    const tokenWords = words(token);
    for (const name of vocabulary) {
        const nameWords = words(name);
        for (let i = 0; i + nameWords.length <= tokenWords.length; i += 1) {
            if (nameWords.every((word, j) => tokenWords[i + j] === word))
                return true;
        }
    }
    return false;
}
/** Drops block and line comments so prose never counts as styling. */
function code(source) {
    return source
        .replace(/\/\*[\s\S]*?\*\//gu, ' ')
        .replace(/(^|[^:\\'"`])\/\/[^\n]*/gu, '$1');
}
function scanFiles(root) {
    const { renderers, stylesheets, sourceRoot } = web_surface_generic_styling_baseline_js_1.WEB_SURFACE_GENERIC_STYLING_BASELINE;
    const sectionRenderers = (0, node_fs_1.readdirSync)((0, node_path_1.resolve)(root, sourceRoot))
        .filter((name) => name.endsWith('-section.ts'))
        .map((name) => `${sourceRoot}/${name}`);
    return [...new Set([...stylesheets, ...renderers, ...sectionRenderers])]
        .filter((file) => {
        try {
            (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(root, file));
            return true;
        }
        catch {
            return false;
        }
    })
        .toSorted();
}
function observeGenericStyling(root = process.cwd()) {
    const vocabulary = definitionVocabulary(root);
    const files = scanFiles(root);
    const hits = [];
    const stylesheets = new Set(web_surface_generic_styling_baseline_js_1.WEB_SURFACE_GENERIC_STYLING_BASELINE.stylesheets);
    for (const file of files) {
        const text = code((0, node_fs_1.readFileSync)((0, node_path_1.join)(root, file), 'utf8'));
        const base = file.slice(file.lastIndexOf('/') + 1).replace(/\.ts$/u, '');
        if (base.endsWith('-section') &&
            namesDefinition(base.replace(/-section$/u, ''), vocabulary)) {
            hits.push({ file, rule: 'file', token: base });
        }
        if (stylesheets.has(file)) {
            for (const match of text.matchAll(/(?<![0-9A-Za-z_\-:/])[.#]([A-Za-z_][A-Za-z0-9_-]*)/gu)) {
                if (namesDefinition(match[1], vocabulary))
                    hits.push({ file, rule: 'css', token: `.${match[1]}` });
            }
            for (const match of text.matchAll(/\[(name|value)=["']?([^\]"']+)["']?\]/gu)) {
                hits.push({ file, rule: 'css', token: `[${match[1]}=${match[2]}]` });
            }
            continue;
        }
        for (const match of text.matchAll(/\bclass(?:Name)?=\\?["']([^"'\\]*)\\?["']|classList\.(?:add|toggle|remove|contains)\(\s*['"`]([^'"`]+)['"`]/gu)) {
            for (const token of (match[1] ?? match[2] ?? '').split(/\s+/u)) {
                if (token && !token.includes('$') && namesDefinition(token, vocabulary))
                    hits.push({ file, rule: 'class', token });
            }
        }
        for (const match of text.matchAll(/(?:[!=]==\s*|\bcase\s+)(['"`])([^'"`]+)\1|(['"`])([^'"`]+)\3\s*[!=]==/gu)) {
            const value = match[2] ?? match[4] ?? '';
            if (vocabulary.has(value) || vocabulary.has(value.replace(/-/gu, '_')))
                hits.push({ file, rule: 'compare', token: value });
        }
        for (const match of text.matchAll(QUALIFIED_DEFINITION_ID)) {
            hits.push({ file, rule: 'compare', token: match[0] });
        }
    }
    return { filesRead: files.length, hits, vocabularySize: vocabulary.size };
}
function hitCounts(hits) {
    const counts = {};
    for (const hit of hits) {
        const key = `${hit.file} ${hit.rule} ${hit.token}`;
        counts[key] = (counts[key] ?? 0) + 1;
    }
    return Object.fromEntries(Object.entries(counts).toSorted(([a], [b]) => (a < b ? -1 : 1)));
}
function checkGenericStyling(observation) {
    const violations = [];
    if (observation.filesRead === 0)
        violations.push('GENERIC_STYLING_NO_SOURCES');
    if (observation.vocabularySize === 0)
        violations.push('GENERIC_STYLING_NO_VOCABULARY');
    const observed = hitCounts(observation.hits);
    const baseline = web_surface_generic_styling_baseline_js_1.WEB_SURFACE_GENERIC_STYLING_BASELINE.hits;
    if (Object.entries(observed).some(([key, count]) => count > (baseline[key] ?? 0))) {
        violations.push('GENERIC_STYLING_NEW_HIT');
    }
    if (Object.entries(baseline).some(([key, count]) => (observed[key] ?? 0) < count)) {
        violations.push('GENERIC_STYLING_UNRECORDED_DECREASE');
    }
    return violations;
}
function fixture(injections) {
    const { renderers, stylesheets, sourceRoot, vocabularySources } = web_surface_generic_styling_baseline_js_1.WEB_SURFACE_GENERIC_STYLING_BASELINE;
    const files = {};
    const sectionRenderers = (0, node_fs_1.readdirSync)((0, node_path_1.resolve)(sourceRoot))
        .filter((name) => name.endsWith('-section.ts'))
        .map((name) => `${sourceRoot}/${name}`);
    for (const file of [
        ...stylesheets,
        ...renderers,
        ...sectionRenderers,
        ...vocabularySources,
    ]) {
        files[file] = (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(file), 'utf8');
    }
    return (0, architecture_fixture_js_1.createArchitectureFixture)({ ...files, ...injections });
}
(0, node_test_1.default)('VISUAL V12: styling and generic renderers name no record type, module, screen or field beyond the shrinking baseline', () => {
    const observation = observeGenericStyling();
    strict_1.default.ok(observation.filesRead >= 6, 'the stylesheet and renderers are read');
    // Without vocabulary the scan passes vacuously; the authored app declares
    // dozens of record types, so a tiny count means the source moved.
    strict_1.default.ok(observation.vocabularySize > 300, `vocabulary of ${String(observation.vocabularySize)} names read`);
    strict_1.default.deepEqual(hitCounts(observation.hits), web_surface_generic_styling_baseline_js_1.WEB_SURFACE_GENERIC_STYLING_BASELINE.hits, 'a new hit must be styled by kind/role instead; a removed one must leave the baseline in the same commit');
    strict_1.default.deepEqual(checkGenericStyling(observation), []);
});
(0, node_test_1.default)('V12 red: a stylesheet rule keyed by a record type is found', () => {
    const path = 'apps/web/src/ledger-styles.ts';
    const root = fixture({
        [path]: (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(path), 'utf8').replace('.muted{color:var(--muted)}', '.muted{color:var(--muted)}.sales-order-header h1{font-weight:700}'),
    });
    try {
        const observation = observeGenericStyling(root);
        strict_1.default.ok(observation.hits.some((hit) => hit.file === path &&
            hit.rule === 'css' &&
            hit.token === '.sales-order-header'));
        strict_1.default.deepEqual(checkGenericStyling(observation), [
            'GENERIC_STYLING_NEW_HIT',
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('V12 red: a renderer branch on a surface id, and a class named after a field, are found', () => {
    const path = 'apps/web/src/component-registry.ts';
    const root = fixture({
        [path]: `${(0, node_fs_1.readFileSync)((0, node_path_1.resolve)(path), 'utf8')}\nexport function v12Probe(id: string): string {\n  if (id === 'northstar.app:surface.party_form') return '<div class="item-sku-box"></div>';\n  return id === 'party' ? 'x' : '';\n}\n`,
    });
    try {
        const observation = observeGenericStyling(root);
        const mine = observation.hits.filter((hit) => hit.file === path);
        for (const expected of [
            { rule: 'compare', token: 'northstar.app:surface.party_form' },
            { rule: 'class', token: 'item-sku-box' },
            { rule: 'compare', token: 'party' },
        ]) {
            strict_1.default.ok(mine.some((hit) => hit.rule === expected.rule && hit.token === expected.token), `${expected.rule} ${expected.token}`);
        }
        strict_1.default.deepEqual(checkGenericStyling(observation), [
            'GENERIC_STYLING_NEW_HIT',
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('V12 red: a removed hit must leave the baseline in the same commit', () => {
    const path = 'apps/web/src/ledger-styles.ts';
    const root = fixture({
        [path]: (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(path), 'utf8').replaceAll('customer-statement-actions', 'statement-actions-block'),
    });
    try {
        strict_1.default.deepEqual(checkGenericStyling(observeGenericStyling(root)), [
            'GENERIC_STYLING_UNRECORDED_DECREASE',
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('V12 red: generic kind and role hooks are not mistaken for definition names', () => {
    const path = 'apps/web/src/ledger-styles.ts';
    const root = fixture({
        [path]: (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(path), 'utf8').replace('.muted{color:var(--muted)}', '.muted{color:var(--muted)}.form-header__title{font-weight:600}[data-field-kind=money]{text-align:right}'),
    });
    try {
        strict_1.default.deepEqual(checkGenericStyling(observeGenericStyling(root)), []);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
