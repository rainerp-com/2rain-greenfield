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
const web_surface_hex_literal_baseline_js_1 = require("./web-surface-hex-literal.baseline.js");
const HEX_COLOR_LITERAL_PATTERN = /(?<![0-9A-Za-z_-])#(?:[0-9A-Fa-f]{8}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{3})(?![0-9A-Za-z_-])/gu;
/**
 * ADR-0035 replaced "how much literal-colour debt is left" with "where is the
 * colour declared". The scan is unchanged — every file below `sourceRoot`, read
 * from source — but the fact it now observes is that each occurrence sits
 * inside the one delimited token-definition block. A literal on a render path
 * fails even when the total is unmoved, which is the case a pure count ratchet
 * cannot see.
 */
function observeWebSurfaceHexLiterals(rootDirectory = process.cwd()) {
    const sourceRoot = (0, node_path_1.resolve)(rootDirectory, web_surface_hex_literal_baseline_js_1.WEB_SURFACE_HEX_LITERAL_BASELINE.sourceRoot);
    const sourceFiles = discoverFiles(sourceRoot);
    const tokenBlock = tokenBlockRange(rootDirectory);
    const occurrences = [];
    for (const sourceFile of sourceFiles) {
        const repoPath = repositoryPath(rootDirectory, sourceFile);
        const sourceText = (0, node_fs_1.readFileSync)(sourceFile, 'utf8');
        for (const match of sourceText.matchAll(HEX_COLOR_LITERAL_PATTERN)) {
            occurrences.push({
                file: repoPath,
                index: match.index,
                literal: match[0],
            });
        }
    }
    return {
        occurrenceCount: occurrences.length,
        occurrences,
        occurrencesOutsideTokenBlock: occurrences.filter((occurrence) => tokenBlock === null ||
            occurrence.file !==
                web_surface_hex_literal_baseline_js_1.WEB_SURFACE_HEX_LITERAL_BASELINE.tokenBlock.sourceFile ||
            occurrence.index < tokenBlock.start ||
            occurrence.index > tokenBlock.end),
        sourceFilesRead: sourceFiles.length,
        tokenBlockFound: tokenBlock !== null,
    };
}
function tokenBlockRange(rootDirectory) {
    const { end, sourceFile, start } = web_surface_hex_literal_baseline_js_1.WEB_SURFACE_HEX_LITERAL_BASELINE.tokenBlock;
    let source;
    try {
        source = (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(rootDirectory, sourceFile), 'utf8');
    }
    catch {
        return null;
    }
    const startIndex = source.indexOf(start);
    if (startIndex < 0)
        return null;
    const endIndex = source.indexOf(end, startIndex + start.length);
    if (endIndex < 0)
        return null;
    return { end: endIndex, start: startIndex };
}
function checkWebSurfaceHexLiteralRatchet(observation) {
    const violations = [];
    if (!observation.tokenBlockFound) {
        violations.push('WEB_SURFACE_HEX_LITERAL_TOKEN_BLOCK_MISSING');
    }
    if (observation.occurrencesOutsideTokenBlock.length > 0) {
        violations.push('WEB_SURFACE_HEX_LITERAL_OUTSIDE_TOKEN_BLOCK');
    }
    if (observation.occurrenceCount >
        web_surface_hex_literal_baseline_js_1.WEB_SURFACE_HEX_LITERAL_BASELINE.occurrenceCount) {
        violations.push('WEB_SURFACE_HEX_LITERAL_INCREASE');
    }
    else if (observation.occurrenceCount <
        web_surface_hex_literal_baseline_js_1.WEB_SURFACE_HEX_LITERAL_BASELINE.occurrenceCount) {
        violations.push('WEB_SURFACE_HEX_LITERAL_UNRECORDED_DECREASE');
    }
    return violations;
}
function discoverFiles(directory) {
    return (0, node_fs_1.readdirSync)(directory, { withFileTypes: true })
        .flatMap((entry) => {
        const entryPath = (0, node_path_1.join)(directory, entry.name);
        return entry.isDirectory() ? discoverFiles(entryPath) : [entryPath];
    })
        .toSorted();
}
function repositoryPath(rootDirectory, file) {
    return (0, node_path_1.relative)((0, node_path_1.resolve)(rootDirectory), file).split(node_path_1.sep).join('/');
}
/**
 * A copy of the real web source below a temporary root, so the negative
 * controls exercise the same scan against a genuinely mutated tree instead of a
 * hand-built observation object. The verifier never shares a code path with the
 * thing it verifies: `injections` writes files, the scan only reads them.
 */
function webSourceFixture(injections = {}) {
    const sourceRoot = (0, node_path_1.resolve)(web_surface_hex_literal_baseline_js_1.WEB_SURFACE_HEX_LITERAL_BASELINE.sourceRoot);
    const files = {};
    for (const file of discoverFiles(sourceRoot)) {
        files[repositoryPath(process.cwd(), file)] = (0, node_fs_1.readFileSync)(file, 'utf8');
    }
    for (const [path, source] of Object.entries(injections)) {
        files[path] = source;
    }
    return (0, architecture_fixture_js_1.createArchitectureFixture)(files);
}
(0, node_test_1.default)('web surface colour literals all resolve inside the one token-definition block', () => {
    const observation = observeWebSurfaceHexLiterals();
    strict_1.default.ok(observation.sourceFilesRead > 0, `no source files read below ${(0, node_path_1.relative)(process.cwd(), (0, node_path_1.resolve)(web_surface_hex_literal_baseline_js_1.WEB_SURFACE_HEX_LITERAL_BASELINE.sourceRoot))}`);
    // Without this the location check passes vacuously on a tree with no colour
    // in it at all, which is exactly what a half-finished extraction looks like.
    strict_1.default.ok(observation.occurrenceCount > 0, 'no hex colour literals read; the token block itself must declare the palette');
    strict_1.default.ok(observation.tokenBlockFound);
    console.log(`web surface hex literals: ${String(observation.occurrenceCount)} occurrences across ${String(observation.sourceFilesRead)} files, ${String(observation.occurrencesOutsideTokenBlock.length)} outside the token block`);
    strict_1.default.deepEqual(observation.occurrencesOutsideTokenBlock.map((occurrence) => `${occurrence.file}:${occurrence.literal}`), []);
    strict_1.default.deepEqual(checkWebSurfaceHexLiteralRatchet(observation), []);
    strict_1.default.equal(observation.occurrenceCount, web_surface_hex_literal_baseline_js_1.WEB_SURFACE_HEX_LITERAL_BASELINE.occurrenceCount);
});
(0, node_test_1.default)('token-block red: a hex literal injected into a render path is located and fails', () => {
    const runtimePath = 'apps/web/src/ledger-styles.ts';
    const root = webSourceFixture({
        [runtimePath]: (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(runtimePath), 'utf8').replace('.record-link{color:var(--accent-text)', '.record-link{color:#1478AE'),
    });
    try {
        const observation = observeWebSurfaceHexLiterals(root);
        strict_1.default.ok(observation.sourceFilesRead > 0);
        strict_1.default.deepEqual(observation.occurrencesOutsideTokenBlock.map((occurrence) => `${occurrence.file}:${occurrence.literal}`), [`${runtimePath}:#1478AE`]);
        strict_1.default.deepEqual(checkWebSurfaceHexLiteralRatchet(observation), [
            'WEB_SURFACE_HEX_LITERAL_OUTSIDE_TOKEN_BLOCK',
            'WEB_SURFACE_HEX_LITERAL_INCREASE',
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('token-block red: a literal moved out of the block fails while the count is unchanged', () => {
    const tokensPath = web_surface_hex_literal_baseline_js_1.WEB_SURFACE_HEX_LITERAL_BASELINE.tokenBlock.sourceFile;
    const tokens = (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(tokensPath), 'utf8');
    const root = webSourceFixture({
        // The palette shrinks by one and the render path gains one, so the total is
        // unmoved. A count-only ratchet is silent here; the location check is not.
        [tokensPath]: tokens.replace('--sheet:#FFFFFF;', '--sheet:white;'),
        'apps/web/src/ledger-styles.ts': (0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/src/ledger-styles.ts'), 'utf8').replace('.muted{color:var(--muted)}', '.muted{color:#FFFFFF}'),
    });
    try {
        const observation = observeWebSurfaceHexLiterals(root);
        strict_1.default.equal(observation.occurrenceCount, web_surface_hex_literal_baseline_js_1.WEB_SURFACE_HEX_LITERAL_BASELINE.occurrenceCount);
        strict_1.default.deepEqual(checkWebSurfaceHexLiteralRatchet(observation), [
            'WEB_SURFACE_HEX_LITERAL_OUTSIDE_TOKEN_BLOCK',
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('token-block red: a missing token block is reported rather than passing empty', () => {
    const tokensPath = web_surface_hex_literal_baseline_js_1.WEB_SURFACE_HEX_LITERAL_BASELINE.tokenBlock.sourceFile;
    const root = webSourceFixture({
        [tokensPath]: (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(tokensPath), 'utf8').replace(web_surface_hex_literal_baseline_js_1.WEB_SURFACE_HEX_LITERAL_BASELINE.tokenBlock.start, '/* removed */'),
    });
    try {
        const observation = observeWebSurfaceHexLiterals(root);
        strict_1.default.equal(observation.tokenBlockFound, false);
        strict_1.default.deepEqual(checkWebSurfaceHexLiteralRatchet(observation), [
            'WEB_SURFACE_HEX_LITERAL_TOKEN_BLOCK_MISSING',
            'WEB_SURFACE_HEX_LITERAL_OUTSIDE_TOKEN_BLOCK',
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('web surface hex-literal ratchet red: baseline plus one fails', () => {
    const observation = observeWebSurfaceHexLiterals();
    strict_1.default.deepEqual(checkWebSurfaceHexLiteralRatchet({
        ...observation,
        occurrenceCount: web_surface_hex_literal_baseline_js_1.WEB_SURFACE_HEX_LITERAL_BASELINE.occurrenceCount + 1,
    }), ['WEB_SURFACE_HEX_LITERAL_INCREASE']);
});
(0, node_test_1.default)('web surface hex-literal ratchet red: an unrecorded decrease fails', () => {
    const observation = observeWebSurfaceHexLiterals();
    strict_1.default.deepEqual(checkWebSurfaceHexLiteralRatchet({
        ...observation,
        occurrenceCount: web_surface_hex_literal_baseline_js_1.WEB_SURFACE_HEX_LITERAL_BASELINE.occurrenceCount - 1,
    }), ['WEB_SURFACE_HEX_LITERAL_UNRECORDED_DECREASE']);
});
