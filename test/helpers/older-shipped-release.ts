/**
 * The application as it shipped while its company page had the Tasks of the
 * books: the first one of the release, on which an older company stands.
 */
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { canonicalAuthoredProjection } from '../../packages/canonical-model/src/index.js';

const next = readCompiledRelease(
  'apps/web/release/app.compiled',
) as unknown as {
  bootstrap: unknown;
  applications: readonly { normalizedDefinitionBytesBase64: string }[];
};
export const older = {
  schemaVersion: 'northstar.web:compiled-application-release/v1',
  application: next.applications[0],
  bootstrap: next.bootstrap,
};
export const authoredBefore = canonicalAuthoredProjection(
  JSON.parse(
    Buffer.from(
      next.applications[0]!.normalizedDefinitionBytesBase64,
      'base64',
    ).toString('utf8'),
  ) as never,
) as unknown as Record<string, unknown>;
