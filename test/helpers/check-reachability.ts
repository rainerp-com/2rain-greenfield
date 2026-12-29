import { suiteFiles } from './older-commits.js';
import { fixedQuickFile, quickRepeat } from './quick-files.js';
import { quickSelection } from './quick-ci.js';
import {
  aggregateEvidence,
  discoverRepositoryTests,
} from './reachability-evidence.js';
import { reachabilityProducers } from './reachability-producers.js';

async function main(): Promise<void> {
  const quick = process.env.CI_TIER === 'quick' ? quickSelection() : undefined;
  const producers = quick?.producers ?? reachabilityProducers;
  // CI-ONCE-4: every file of a job that was repeated whole must have run.
  const repeated: string[] = [];
  if (quick)
    for (const { ciJob, id } of reachabilityProducers)
      if (quickRepeat().includes(ciJob))
        repeated.push(...(await suiteFiles(id)));
  const required = quick
    ? new Set(
        [...discoverRepositoryTests()]
          .filter(fixedQuickFile)
          .concat(quick.files, repeated),
      )
    : undefined;
  const result = aggregateEvidence(
    process.cwd(),
    producers,
    required ? { requiredFiles: required } : {},
  );
  if (quick) {
    const skipped = reachabilityProducers.filter(
      (p) => !producers.some((active) => active.id === p.id),
    );
    process.stdout.write(
      `Expected skipped producers: ${skipped.map((p) => p.id).join(', ')}\n`,
    );
  }
  process.stdout.write(
    `reachability: PASS (${result.executedCount}/${result.discoveredCount} test files executed; ${producers.length} producer artifacts)\n`,
  );
}

void main().catch((error: unknown) => {
  process.stderr.write(
    `reachability: FAIL\n${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
