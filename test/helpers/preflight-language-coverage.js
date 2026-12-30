"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_fs_2 = require("node:fs");
const build_mode_mjs_1 = require("../../scripts/build-mode.mjs");
const index_js_1 = require("../../packages/compiler/src/index.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const language_coverage_packages_js_1 = require("./language-coverage-packages.js");
const language_conformance_ledger_js_1 = require("./language-conformance-ledger.js");
const language_coverage_decisions_js_1 = require("./language-coverage-decisions.js");
/**
 * Preflight (CI-8): the language-coverage ledger digest and the observation
 * snapshot, without the reachability evidence `check:language-coverage` needs.
 *
 * HOT-FILES-1: the record is the reviewed base (coverage-decisions.json) plus
 * one file per packet under decisions/ (language-coverage-decisions.ts).
 *
 * Build mode (BUILD-MODE-1, switch `languageCoverageDigestRegeneration`): the
 * digests and decision identities are derived from the ledger every run and
 * nothing is written, so no packet commits a digest and no merge conflicts on
 * one. A new obligation kind still fails until a reviewed list names it.
 *
 * Strict mode: coverage-digests.json is required and must match the ledger,
 * the observation snapshot and every decision (a stale one is named, each
 * alone). `PREFLIGHT_WRITE_DIGESTS=1` writes it in either mode -- the step
 * before turning the switch off.
 */
function root(start) {
    let current = (0, node_path_1.resolve)(start);
    for (;;) {
        if ((0, node_fs_2.existsSync)((0, node_path_1.resolve)(current, 'pnpm-workspace.yaml')))
            return current;
        const parent = (0, node_path_1.dirname)(current);
        if (parent === current)
            throw new Error('repository root not found');
        current = parent;
    }
}
const repositoryRoot = root(process.cwd());
const paths = (0, language_coverage_decisions_js_1.coverageDecisionPaths)();
const ledger = (0, language_conformance_ledger_js_1.deriveLanguageCoverageLedger)(repositoryRoot);
const applicationPackages = (0, language_coverage_packages_js_1.languageCoverageApplicationPackages)();
const storageTargets = applicationPackages.map((definition) => (0, index_js_1.lowerStorageTargetV1)((0, index_js_2.normalizeApplicationPackage)(definition)));
const observed = (0, language_conformance_ledger_js_1.observeLanguageCoverage)(ledger, {
    applicationPackages,
    storageTargets,
});
const reviewed = (0, language_coverage_decisions_js_1.readReviewedCoverageDecisions)(repositoryRoot, paths);
const derived = (0, language_coverage_decisions_js_1.deriveCoverageDecisions)(reviewed, ledger, observed);
if (!derived.ok) {
    console.error('LANGUAGE_COVERAGE_PREFLIGHT_NEW_OBLIGATION_KIND');
    console.error(`  ${derived.reason.replace('obligationKinds by hand', `obligationKinds in your packet's ${paths.packets}/<packet>.json`)}`);
    for (const kind of derived.newKinds)
        console.error(`  - ${kind}`);
    process.exitCode = 1;
}
else if (process.env.PREFLIGHT_WRITE_DIGESTS === '1') {
    (0, node_fs_1.writeFileSync)((0, node_path_1.resolve)(repositoryRoot, paths.digests), `${JSON.stringify((0, language_coverage_decisions_js_1.extractCoverageDigests)(derived.document), null, 2)}\n`);
    console.log(`language coverage: wrote ${paths.digests} for ledger ${ledger.digest} -- commit it before strict mode`);
}
else if ((0, build_mode_mjs_1.buildModeSwitch)('languageCoverageDigestRegeneration')) {
    console.log(`language coverage (build mode): digests derived for ledger ${ledger.digest}; nothing to commit`);
}
else {
    strictCheck(derived.document);
}
function strictCheck(fresh) {
    const digests = (0, language_coverage_decisions_js_1.readCoverageDigests)(repositoryRoot, paths);
    if (digests === undefined) {
        console.error('LANGUAGE_COVERAGE_PREFLIGHT_STALE');
        console.error(`  - strict mode needs ${paths.digests}; write it with PREFLIGHT_WRITE_DIGESTS=1 node --import tsx test/helpers/preflight-language-coverage.ts`);
        process.exitCode = 1;
        return;
    }
    const problems = [];
    if (digests.ledgerDigest !== ledger.digest) {
        problems.push(`${paths.digests}: ledgerDigest is ${String(digests.ledgerDigest)}`);
    }
    const staleDecisions = fresh.decisions.filter((decision) => {
        const name = decision.decisionId.slice(0, decision.decisionId.lastIndexOf('@'));
        return (JSON.stringify(digests.decisions[name]) !==
            JSON.stringify((0, language_coverage_decisions_js_1.extractCoverageDigests)(fresh).decisions[name]));
    });
    if (staleDecisions.length > 0) {
        const first = staleDecisions[0];
        const name = first.decisionId.slice(0, first.decisionId.lastIndexOf('@'));
        problems.push(`${String(staleDecisions.length)} decision(s) name an older ledger digest or decision record (first: ${String(digests.decisions[name]?.decisionId ?? name)})`);
    }
    if (JSON.stringify(digests.observationSnapshot) !==
        JSON.stringify(fresh.observationSnapshot)) {
        problems.push('observationSnapshot differs from what the packages observe');
    }
    if (problems.length > 0) {
        console.error('LANGUAGE_COVERAGE_PREFLIGHT_STALE');
        for (const problem of problems)
            console.error(`  - ${problem}`);
        console.error(`  current ledger digest: ${ledger.digest}`);
        console.error(`  regenerate: PREFLIGHT_WRITE_DIGESTS=1 node --import tsx test/helpers/preflight-language-coverage.ts`);
        process.exitCode = 1;
    }
    else {
        console.log(`language coverage decisions match ledger ${ledger.digest}`);
    }
}
