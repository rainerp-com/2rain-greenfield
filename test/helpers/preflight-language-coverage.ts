import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { existsSync } from 'node:fs';

import { buildModeSwitch } from '../../scripts/build-mode.mjs';

import { lowerStorageTargetV1 } from '../../packages/compiler/src/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { languageCoverageApplicationPackages } from './language-coverage-packages.js';
import {
  deriveLanguageCoverageLedger,
  observeLanguageCoverage,
} from './language-conformance-ledger.js';
import {
  coverageDecisionPaths,
  deriveCoverageDecisions,
  extractCoverageDigests,
  readCoverageDigests,
  readReviewedCoverageDecisions,
} from './language-coverage-decisions.js';
import type { CoverageDecisionsDocument } from './language-coverage-regenerate.js';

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
function root(start: string): string {
  let current = resolve(start);
  for (;;) {
    if (existsSync(resolve(current, 'pnpm-workspace.yaml'))) return current;
    const parent = dirname(current);
    if (parent === current) throw new Error('repository root not found');
    current = parent;
  }
}

const repositoryRoot = root(process.cwd());
const paths = coverageDecisionPaths();
const ledger = deriveLanguageCoverageLedger(repositoryRoot);
const applicationPackages = languageCoverageApplicationPackages();
const storageTargets = applicationPackages.map((definition) =>
  lowerStorageTargetV1(
    normalizeApplicationPackage(definition) as Parameters<
      typeof lowerStorageTargetV1
    >[0],
  ),
);
const observed = observeLanguageCoverage(ledger, {
  applicationPackages,
  storageTargets,
});
const reviewed = readReviewedCoverageDecisions(repositoryRoot, paths);
const derived = deriveCoverageDecisions(reviewed, ledger, observed);

if (!derived.ok) {
  console.error('LANGUAGE_COVERAGE_PREFLIGHT_NEW_OBLIGATION_KIND');
  console.error(
    `  ${derived.reason.replace('obligationKinds by hand', `obligationKinds in your packet's ${paths.packets}/<packet>.json`)}`,
  );
  for (const kind of derived.newKinds) console.error(`  - ${kind}`);
  process.exitCode = 1;
} else if (process.env.PREFLIGHT_WRITE_DIGESTS === '1') {
  writeFileSync(
    resolve(repositoryRoot, paths.digests),
    `${JSON.stringify(extractCoverageDigests(derived.document), null, 2)}\n`,
  );
  console.log(
    `language coverage: wrote ${paths.digests} for ledger ${ledger.digest} -- commit it before strict mode`,
  );
} else if (buildModeSwitch('languageCoverageDigestRegeneration')) {
  console.log(
    `language coverage (build mode): digests derived for ledger ${ledger.digest}; nothing to commit`,
  );
} else {
  strictCheck(derived.document);
}

function strictCheck(fresh: CoverageDecisionsDocument): void {
  const digests = readCoverageDigests(repositoryRoot, paths);
  if (digests === undefined) {
    console.error('LANGUAGE_COVERAGE_PREFLIGHT_STALE');
    console.error(
      `  - strict mode needs ${paths.digests}; write it with PREFLIGHT_WRITE_DIGESTS=1 node --import tsx test/helpers/preflight-language-coverage.ts`,
    );
    process.exitCode = 1;
    return;
  }
  const problems: string[] = [];
  if (digests.ledgerDigest !== ledger.digest) {
    problems.push(
      `${paths.digests}: ledgerDigest is ${String(digests.ledgerDigest)}`,
    );
  }
  const staleDecisions = fresh.decisions.filter((decision) => {
    const name = decision.decisionId.slice(
      0,
      decision.decisionId.lastIndexOf('@'),
    );
    return (
      JSON.stringify(digests.decisions[name]) !==
      JSON.stringify(extractCoverageDigests(fresh).decisions[name])
    );
  });
  if (staleDecisions.length > 0) {
    const first = staleDecisions[0]!;
    const name = first.decisionId.slice(0, first.decisionId.lastIndexOf('@'));
    problems.push(
      `${String(staleDecisions.length)} decision(s) name an older ledger digest or decision record (first: ${String(digests.decisions[name]?.decisionId ?? name)})`,
    );
  }
  if (
    JSON.stringify(digests.observationSnapshot) !==
    JSON.stringify(fresh.observationSnapshot)
  ) {
    problems.push('observationSnapshot differs from what the packages observe');
  }
  if (problems.length > 0) {
    console.error('LANGUAGE_COVERAGE_PREFLIGHT_STALE');
    for (const problem of problems) console.error(`  - ${problem}`);
    console.error(`  current ledger digest: ${ledger.digest}`);
    console.error(
      `  regenerate: PREFLIGHT_WRITE_DIGESTS=1 node --import tsx test/helpers/preflight-language-coverage.ts`,
    );
    process.exitCode = 1;
  } else {
    console.log(`language coverage decisions match ledger ${ledger.digest}`);
  }
}
