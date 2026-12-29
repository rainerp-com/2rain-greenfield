import process from 'node:process';
import console from 'node:console';

import { reachabilityProducers } from '../../test/helpers/reachability-producers.ts';

const jobs = JSON.parse(process.env.CI_JOB_RESULTS);
const tier = jobs.select?.outputs?.tier;
if (
  !['quick', 'full'].includes(tier) ||
  jobs.select.result !== 'success' ||
  jobs.select.outputs.promote !== 'false'
)
  throw new Error('Missing successful tier selection');
const quick = tier === 'quick';
// CI-ONCE-4: the full-only jobs this quick run repeats must have run and passed.
const repeat = quick ? JSON.parse(jobs.select.outputs.repeat ?? '[]') : [];
const wantedOf = (job) =>
  quick && !repeat.includes(job) ? 'skipped' : 'success';
const expected = new Map([
  ['select', 'success'],
  ['quality', 'success'],
  ['unit', 'success'],
  ['unit-walkthroughs', 'success'],
  ['unit-upgrade', 'success'],
  ['node-suites', 'success'],
  ['language-coverage', wantedOf('language-coverage')],
  ['architecture', 'success'],
  ['architecture-long', 'success'],
  ['security', 'success'],
  ['promote', 'skipped'],
]);
for (const { ciJob } of reachabilityProducers) {
  if (!expected.has(ciJob)) expected.set(ciJob, wantedOf(ciJob));
}
for (const job of repeat)
  if (expected.get(job) !== 'success')
    throw new Error(`Unknown job to repeat: ${job}`);
for (const [job, wanted] of expected) {
  if (jobs[job]?.result !== wanted)
    throw new Error(`${job} was ${jobs[job]?.result}; expected ${wanted}`);
}
for (const job of Object.keys(jobs))
  if (!expected.has(job)) throw new Error(`Unclassified CI job ${job}`);
for (const job of [
  'postgres-composed',
  'postgres-composed-relation-install',
  'postgres-composed-advancement',
])
  if (wantedOf(job) === 'success' && jobs[job].outputs?.replay !== 'success')
    throw new Error(`The ${job} PostgreSQL replay must succeed`);
console.log(
  `CI ${tier}: all required jobs succeeded. Expected skips: ${[...expected]
    .filter(([, result]) => result === 'skipped')
    .map(([job]) => job)
    .join(', ')}`,
);
