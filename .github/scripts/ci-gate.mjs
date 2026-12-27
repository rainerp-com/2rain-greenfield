import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { isQueueRun } from './ci-selection.mjs';

export function passesGate(eventName, ref, { select, promote, reachability }) {
  const { tier, promote: selectedPromotion } = select?.outputs ?? {};
  const queue = isQueueRun(eventName, ref);
  // CI-SMALL-CHANGES-1: a draft that needs full has not run it.
  if (select?.outputs?.withheld === 'true') return false;
  if (
    select?.result !== 'success' ||
    !['quick', 'full'].includes(tier) ||
    (queue && tier !== 'full')
  )
    return false;

  if (selectedPromotion === 'false')
    return promote?.result === 'skipped' && reachability?.result === 'success';

  return (
    (eventName === 'pull_request' || eventName === 'workflow_dispatch') &&
    !queue &&
    tier === 'full' &&
    selectedPromotion === 'true' &&
    promote?.result === 'success' &&
    reachability?.result === 'skipped'
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { GITHUB_EVENT_NAME, GITHUB_REF, CI_JOB_RESULTS } = process.env;
  if (!passesGate(GITHUB_EVENT_NAME, GITHUB_REF, JSON.parse(CI_JOB_RESULTS)))
    throw new Error(
      `CI gate refused ${GITHUB_EVENT_NAME} on ${GITHUB_REF}: ${CI_JOB_RESULTS}`,
    );
}
