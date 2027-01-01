/**
 * PUBLISH-CLEAN-1: a program from before the trial places. Its check of a version
 * ran in the company's own environment, and a stop left its trial records there:
 * what the first start of a newer program finds.
 */
import { PostgresReleaseVerificationService } from '../../packages/postgres-provider/src/release-verification-service.js';

/** Runs `run` with every check in the company's own environment. */
export async function beforeTrialPlaces<T>(run: () => Promise<T>): Promise<T> {
  const service = PostgresReleaseVerificationService.prototype;
  const now = service.executeSemanticCandidateAndPersist;
  service.executeSemanticCandidateAndPersist = function (
    context,
    command,
    beforePersist,
  ) {
    return now.call(this, context, command, beforePersist);
  };
  try {
    return await run();
  } finally {
    service.executeSemanticCandidateAndPersist = now;
  }
}
