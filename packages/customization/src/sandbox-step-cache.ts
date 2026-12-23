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
 * and including the step (a running digest, change by change), the step's
 * effective acknowledgement and the origins of that prefix (likewise). The compile is pure in those inputs (ADR-0013), so a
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

/**
 * COMPILE-PERF-3: the digest of a cached step's release, taken once. A stored
 * step is deep-frozen before it is stored (below), so its release can never
 * differ from the bytes first digested; only such releases are remembered.
 */
const storedReleases = new WeakSet<object>();
const releaseDigests = new WeakMap<object, string>();

function releaseDigest(release: SandboxStep['release']): string {
  if (!storedReleases.has(release)) return digest(serialize(release));
  let known = releaseDigests.get(release);
  if (known === undefined) {
    known = digest(serialize(release));
    releaseDigests.set(release, known);
  }
  return known;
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
      storedReleases.add(step.release);
      while (entries.size > maximumEntries)
        entries.delete(entries.keys().next().value!);
    },
    get size() {
      return entries.size;
    },
  };
}

/**
 * BATCH-257: whether compiling a chain of this many live changes ahead of a
 * save spares the save anything. A longer chain pushes its own first step out
 * of the store, so the save would compile every step again.
 */
export const stepCacheHoldsChain = (
  cache: SandboxStepCache,
  liveChanges: number,
): boolean => liveChanges <= cache.maximumEntries;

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
  // COMPILE-PERF-3: the chain prefix and its origins enter the key as running
  // digests, each change (and origin) serialized once, so looking up a chain
  // of N steps serializes N changes, not N squared. Each link hashes the
  // previous digest and the change's own self-delimiting structured-clone
  // bytes, so two prefixes share a digest only if they are equal change by
  // change.
  const chainDigests: string[] = [];
  const originDigests: string[] = [];
  for (let index = 0; index < request.chain.length; index += 1) {
    chainDigests.push(
      digest(serialize([chainDigests[index - 1] ?? '', request.chain[index]])),
    );
    if (request.origins)
      originDigests.push(
        digest(
          serialize([originDigests[index - 1] ?? '', request.origins[index]]),
        ),
      );
  }
  const keyOf = (index: number, parent: SandboxStep['release']) =>
    digest(
      serialize({
        constant,
        parent: releaseDigest(parent),
        chain: chainDigests[index],
        acknowledgement:
          request.stepAcknowledgements?.[index - start] ??
          request.acknowledgement,
        profile: request.stepProfiles?.[index - start] ?? null,
        origins: request.origins ? originDigests[index] : null,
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
