import {
  getReachabilityProducer,
  reachabilityProducers,
  type ReachabilityProducer,
} from './reachability-producers.js';

import { quickFiles, quickRepeat, contractFile } from './quick-files.js';

export function quickSelection() {
  const { files, browserFiles } = quickFiles();
  // CI-SPEED-4: every unit part (the `unit` matrix) runs on the quick tier.
  const producers: ReachabilityProducer[] = [
    ...reachabilityProducers
      .filter(({ ciJob }) => ciJob === 'unit')
      .map(({ id }) => id),
    'unit-walkthroughs',
    'unit-upgrade',
    'unit-compile-perf',
    'compiler',
    'architecture',
    'architecture-long',
  ].map(getReachabilityProducer);
  // CI-ONCE-4: the full-only jobs that this quick run repeats whole.
  const repeated = quickRepeat();
  producers.push(
    ...reachabilityProducers.filter(
      ({ ciJob, id }) => repeated.includes(ciJob) && id !== 'compiler',
    ),
  );
  // Architecture discovers new tests by glob. Unit and compiler have
  // reviewed explicit argv, so a new file also needs the selected-file runner.
  const covered = new Set(producers.flatMap((producer) => producer.argv));
  const nodeFiles = files.filter(
    (file) =>
      file.endsWith('.test.ts') &&
      file !== contractFile &&
      !file.startsWith('test/architecture/') &&
      !covered.has(file),
  );
  if (files.includes(contractFile) && !repeated.includes('node-suites'))
    producers.push(getReachabilityProducer('contracts'));
  if (nodeFiles.length)
    producers.push({
      runner: 'node:test',
      ciJob: 'node-suites',
      ciInvocation: 'node --import tsx .github/scripts/run-quick-node.mjs',
      command: 'node --import tsx .github/scripts/run-quick-node.mjs',
      implementation: {
        kind: 'helper',
        sourcePath: '.github/scripts/run-quick-node.mjs',
      },
      id: 'quick-node',
      argv: nodeFiles,
      evidencePath: 'test-results/reachability/quick-node.json',
    });
  if (browserFiles.length)
    producers.push(getReachabilityProducer('quick-browser'));
  return { files, nodeFiles, browserFiles, producers };
}
