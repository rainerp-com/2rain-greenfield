import console from 'node:console';
import { appendFileSync, readFileSync } from 'node:fs';
import { relative } from 'node:path';
import process from 'node:process';

import {
  jobTestsNearLimit,
  nearLimitLine,
  testsNearLimit,
} from '../../scripts/ci-times.mjs';
import { reachabilityProducers } from '../../test/helpers/reachability-producers.ts';

import { quickSelection } from '../../test/helpers/quick-ci.ts';

const producers =
  process.env.CI_TIER === 'quick'
    ? quickSelection().producers
    : reachabilityProducers;
const rows = ['| Suite | Slowest files |', '| --- | --- |'];
for (const producer of producers) {
  const { files } = JSON.parse(readFileSync(producer.evidencePath, 'utf8'));
  const slowest = files
    .filter((file) => Number.isFinite(file.durationMs))
    .sort((a, b) => b.durationMs - a.durationMs)
    .slice(0, 3)
    .map(
      ({ path, durationMs }) =>
        `\`${relative(process.cwd(), path)}\` ${Math.round(durationMs / 1000)}s`,
    );
  rows.push(`| ${producer.id} | ${slowest.join(', ')} |`);
}
appendFileSync(
  process.env.GITHUB_STEP_SUMMARY,
  [
    '### Test file timings',
    '',
    'Slowest three per suite. Node reports file elapsed time. Browser times sum test attempts and can overlap across workers. All file timings are in the reachability artifacts.',
    '',
    ...(process.env.CI_TIER === 'quick'
      ? [
          `Expected skipped producers: ${reachabilityProducers
            .filter((p) => !producers.some((active) => active.id === p.id))
            .map((p) => p.id)
            .join(', ')}`,
          '',
        ]
      : []),
    ...rows,
    '',
  ].join('\n'),
);

// RUN-FASTER-1: name every job whose tests alone pass 60 % of its time limit
// and every test over 75 % of its own. Warnings only: whatever happens here,
// the job accepts exactly what it accepted before.
try {
  const suites = producers.map((producer) =>
    JSON.parse(readFileSync(producer.evidencePath, 'utf8')),
  );
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const lines = [
    ...jobTestsNearLimit(suites, producers, workflow, process.env.CI_TIER),
    ...testsNearLimit(suites, (file) => readFileSync(file, 'utf8')).near,
  ].map(nearLimitLine);
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    [
      '### Near a time limit',
      '',
      ...(lines.length > 0 ? lines.map((line) => `- ${line}`) : ['None.']),
      '',
    ].join('\n'),
  );
  // One annotation: GitHub shows at most ten a step. The names are in the log.
  for (const line of lines) console.log(line);
  if (lines.length > 0)
    console.log(
      `::warning title=Near a time limit::${String(lines.length)} job(s) or test(s) are near their time limit; the run summary names them. Split by files; never raise the limit.`,
    );
} catch (error) {
  console.log(
    `::warning title=Near a time limit::not checked: ${String(error instanceof Error ? error.message : error).split('\n')[0]}`,
  );
}
