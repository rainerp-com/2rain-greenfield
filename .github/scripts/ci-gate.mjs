import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { isQueueRun } from './ci-selection.mjs';

export function passesGate(
  eventName,
  ref,
  { select, promote, reachability, security },
) {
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

  // CI-ONCE-2: main holds the commit that passed in the run it names; only the
  // security scans ran again. The roll-up that asks for them did not run.
  if (select.outputs.landed)
    return (
      select.outputs.landed === 'true' &&
      ['push', 'schedule'].includes(eventName) &&
      ref === 'refs/heads/main' &&
      selectedPromotion === 'true' &&
      /^[1-9]\d*$/u.test(select.outputs.proven ?? '') &&
      security?.result === 'success' &&
      promote?.result === 'skipped' &&
      reachability?.result === 'skipped'
    );

  // CI-ONCE-1: exactly these files passed on this main in the run it names, so
  // nothing ran here (proven-reuse.mjs). Only the queue's own event may say so.
  if (select.outputs.proven)
    return (
      eventName === 'merge_group' &&
      queue &&
      selectedPromotion === 'true' &&
      /^[1-9]\d*$/u.test(select.outputs.proven) &&
      promote?.result === 'skipped' &&
      reachability?.result === 'skipped'
    );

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
