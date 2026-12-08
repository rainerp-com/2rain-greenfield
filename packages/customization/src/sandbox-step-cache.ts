import { createHash } from 'node:crypto';
import { serialize } from 'node:v8';

import {
  compileInSandbox,
  SANDBOX_DEFAULT_LIMITS,
  SANDBOX_PROTOCOL_VERSION,
  type SandboxRequest,
  type SandboxResponse,
  type SandboxRunnerOptions,
  type SandboxStep,
} from './sandbox.js';

/**
 * Compiled sandbox steps, addressed by the digest of everything the step's
 * compile reads. A chain that grows by one patch re-reproduces its recorded
 * prefix on every Customize action; with this cache only the steps whose
 * inputs are new go to the isolated worker.
 *
 * A step's key is a SHA-256 over: the protocol version and effective limits,
 * the base, the default acknowledgement, the role keys, the whole parent
 * release (the serialized bytes, not only its root), the chain prefix up to
 * and including the step, the step's effective acknowledgement and the
 * origins of that prefix. The compile is pure in those inputs (ADR-0013), so a
 * hit is the output the worker gave for the same input. Only compiled steps
 * are stored; a refusal or rejection is recomputed every time. Upgrade and
 * historical replays bypass the cache. Callers keep every check they run on
 * the steps they receive (the release roots against the record).
 */
export interface SandboxStepCache {
  readonly maximumEntries: number;
  get(key: string): SandboxStep | undefined;
  set(key: string, step: SandboxStep): void;
  readonly size: number;
}

export function createSandboxStepCache(maximumEntries = 32): SandboxStepCache {
  if (!Number.isSafeInteger(maximumEntries) || maximumEntries < 1)
    throw new RangeError('a sandbox step cache holds at least one step');
  const entries = new Map<string, SandboxStep>();
  return {
    maximumEntries,
    get(key) {
      const step = entries.get(key);
      if (step) {
        entries.delete(key);
        entries.set(key, step);
      }
      return step;
    },
    set(key, step) {
      entries.delete(key);
      entries.set(key, deepFreeze(step));
      while (entries.size > maximumEntries)
        entries.delete(entries.keys().next().value!);
    },
    get size() {
      return entries.size;
    },
  };
}

/**
 * `compileInSandbox` with the step cache in front: the longest cached run of
 * steps from `startAt` is taken as is, and the worker compiles only from the
 * first step whose inputs it has not compiled before, starting from the last
 * cached release.
 */
export async function compileInSandboxWithStepCache(
  request: SandboxRequest,
  cache: SandboxStepCache,
  options: SandboxRunnerOptions = {},
  compile: (
    request: SandboxRequest,
    options: SandboxRunnerOptions,
  ) => Promise<SandboxResponse> = compileInSandbox,
): Promise<SandboxResponse> {
  if (request.upgradeBaseRoot || request.historical)
    return compile(request, options);
  const start = request.startAt ?? 0;
  if (
    !Number.isSafeInteger(start) ||
    start < 0 ||
    start >= request.chain.length
  )
    return compile(request, options);
  // Every request field except the per-step ones, so a field added to the
  // protocol later is part of the key without anyone remembering to add it.
  const shared: Record<string, unknown> = { ...request };
  for (const perStep of [
    'chain',
    'origins',
    'startAt',
    'stepAcknowledgements',
    'stepProfiles',
    'tip',
  ] as const)
    delete shared[perStep];
  const constant = digest(
    serialize({
      protocol: SANDBOX_PROTOCOL_VERSION,
      heapLimitMegabytes: Math.min(
        options.heapLimitMegabytes ?? Infinity,
        SANDBOX_DEFAULT_LIMITS.heapLimitMegabytes,
      ),
      wallClockLimitMilliseconds: Math.min(
        options.wallClockLimitMilliseconds ?? Infinity,
        SANDBOX_DEFAULT_LIMITS.wallClockLimitMilliseconds,
      ),
      shared,
      hasOrigins: request.origins !== undefined,
    }),
  );
  const keyOf = (index: number, parent: SandboxStep['release']) =>
    digest(
      serialize({
        constant,
        parent: digest(serialize(parent)),
        chain: request.chain.slice(0, index + 1),
        acknowledgement:
          request.stepAcknowledgements?.[index - start] ??
          request.acknowledgement,
        profile: request.stepProfiles?.[index - start] ?? null,
        origins: request.origins?.slice(0, index + 1) ?? null,
      }),
    );
  const cached: SandboxStep[] = [];
  let parent = request.tip;
  let index = start;
  for (; index < request.chain.length; index += 1) {
    const hit = cache.get(keyOf(index, parent));
    if (!hit) break;
    cached.push(hit);
    parent = hit.release;
  }
  if (index === request.chain.length)
    return Object.freeze({ status: 'compiled' as const, steps: cached });
  const response = await compile(
    {
      ...request,
      tip: parent,
      startAt: index,
      ...(request.stepAcknowledgements && {
        stepAcknowledgements: request.stepAcknowledgements.slice(index - start),
      }),
      ...(request.stepProfiles && {
        stepProfiles: request.stepProfiles.slice(index - start),
      }),
    },
    options,
  );
  if (response.status !== 'compiled') return response;
  response.steps.forEach((step, offset) => {
    cache.set(keyOf(index + offset, parent), step);
    parent = step.release;
  });
  return Object.freeze({
    status: 'compiled' as const,
    steps: [...cached, ...response.steps],
  });
}

function digest(bytes: Uint8Array | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function deepFreeze<T>(value: T): T {
  if (
    typeof value === 'object' &&
    value !== null &&
    !ArrayBuffer.isView(value)
  ) {
    Object.freeze(value);
    for (const entry of Object.values(value)) deepFreeze(entry);
  }
  return value;
}
