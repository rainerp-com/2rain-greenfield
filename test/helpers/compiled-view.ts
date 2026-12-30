import assert from 'node:assert/strict';

import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  PROJECTION_FAMILY_IDS,
  type CompileResult,
  type ProjectionFamilyId,
} from '../../packages/compiler/src/index.js';
import { projectionPayload } from '../compiler/helpers.js';

/** Runs `body` over a compiled design as a page sees it, with no database. */
export async function overCompiled(
  compiled: CompileResult,
  body: (view: RequestRuntimeView) => void,
) {
  assert.ok(compiled.status === 'compiled', JSON.stringify(compiled));
  const identity = {
    tenantId: 'c1000000-0000-4000-8000-000000000001',
    environmentId: 'c2000000-0000-4000-8000-000000000002',
    principalId: 'c3000000-0000-4000-8000-000000000003',
  };
  const of = (familyId: ProjectionFamilyId) => ({
    ...compiled.bundle.releaseManifest.projections.find(
      (reference) => reference.familyId === familyId,
    ),
    payload: projectionPayload(compiled, familyId),
  });
  await new AuthenticatedRequestRuntimeEntryAdapter(
    new AuthenticatedRequestEntryAdapter(() => Promise.resolve(identity)),
    {
      load: () =>
        Promise.resolve({
          ...identity,
          pointer: { fence: 1, pointerId: 'test-pointer' },
          projections: {
            agent: of(PROJECTION_FAMILY_IDS.agentDiscovery),
            catalog: of(PROJECTION_FAMILY_IDS.semanticModel),
            operation: of(PROJECTION_FAMILY_IDS.operationCatalog),
            query: of(PROJECTION_FAMILY_IDS.queryCatalog),
            surface: of(PROJECTION_FAMILY_IDS.surfaceManifest),
          },
          release: {
            contentHash: compiled.releaseRoot,
            releaseId: 'test-release',
          },
        } as never),
    },
    {
      authorize: () => Promise.reject(new Error('no right is asked for here')),
      readCurrentVersion: () =>
        Promise.resolve({ policyVersion: 'test-policy' }),
    },
  ).run({ headers: {} }, (view) => Promise.resolve(body(view)));
}
