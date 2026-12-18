import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fork } from 'node:child_process';

import {
  compileInSandbox,
  type SandboxRequest,
  type SandboxResponse,
  type SandboxStep,
} from '../../packages/customization/src/index.js';

/**
 * COMPILE-PERF-2: the identity of one compiled Customize step -- its release,
 * its diff and its rendering, exactly as the isolated worker answered them.
 */
export function stepDigest(step: SandboxStep): string {
  return createHash('sha256').update(JSON.stringify(step)).digest('hex');
}

/**
 * The same request on the reference path: the composition before
 * COMPILE-PERF-1 and COMPILE-PERF-2 (no native or lazy canonical copy, no
 * normalize or canonical-text cache, no continued chain replay), switched on
 * in the isolated worker's own environment only.
 */
export function compileOnReferencePath(
  request: SandboxRequest,
): Promise<SandboxResponse> {
  return compileInSandbox(request, {
    launch: (path, execArgv, environment) =>
      fork(path, [], {
        env: { ...environment, NORTH_STAR_COMPILE_REFERENCE_PATH: '1' },
        execArgv: [...execArgv],
        serialization: 'advanced',
        stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
      }),
  });
}

/**
 * Compiles the request's steps in the isolated worker on the fast path and on
 * the reference path and requires the same digest for every step.
 */
export async function assertSameAsReferencePath(
  request: SandboxRequest,
): Promise<void> {
  const fast = await compileInSandbox(request);
  const reference = await compileOnReferencePath(request);
  const digests = (response: SandboxResponse) => {
    assert.equal(
      response.status,
      'compiled',
      JSON.stringify(response).slice(0, 2000),
    );
    return response.status === 'compiled' ? response.steps.map(stepDigest) : [];
  };
  const left = digests(fast);
  assert.ok(left.length > 0);
  assert.deepEqual(left, digests(reference));
}
