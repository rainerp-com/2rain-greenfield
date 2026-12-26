import { createHash } from 'node:crypto';
import { serialize } from 'node:v8';

import { packStep, unpackStep } from './packed-step.js';
import {
  compileInSandbox,
  SandboxFailure,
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
 *
 * APP-SIZE-1: steps are kept packed, as many as a design has changes, up to a
 * number of bytes. The digest of a step's release is kept beside its pack:
 * the key of the next step needs it, and the bytes of an unpacked release need
 * not be the ones first digested. A chain that does not fit keeps its
 * BEGINNING, because a lookup runs from the first step and ends at the first
 * one that is missing.
 */
export interface SandboxStepCache {
  readonly maximumEntries: number;
  readonly maximumBytes: number;
  readonly size: number;
  readonly bytes: number;
  /** The largest pack kept so far: what one more step may take. */
  readonly largest: number;
  /** One use of the store: what it touches is not dropped for it. */
  begin(): number;
  find(key: string, use: number): KeptStep | undefined;
  keep(
    key: string,
    use: number,
    depth: number,
    step: SandboxStep,
  ): Promise<KeptStep>;
}

export interface KeptStep {
  readonly releaseRoot: string;
  readonly releaseDigest: string;
  /** The frozen step: unpacked anew unless it is one of the last two used. */
  open(): Promise<SandboxStep>;
}

/** For each company's service: 256 MiB holds about 240 changes of a design
 * with 55 record types of its own, and about 130 with 150. */
export const SANDBOX_STEP_CACHE_BYTES = 256 * 1024 * 1024;
/** Steps kept open as well: a save goes on from the last of its chain. */
const OPEN_STEPS = 2;

/**
 * COMPILE-PERF-3: the digest of a cached step's release, taken once. A stored
 * step is deep-frozen before it is stored (below), so its release can never
 * differ from the bytes first digested; only such releases are remembered.
 */
const storedReleases = new WeakSet<object>();
const releaseDigests = new WeakMap<object, string>();

function digestOfRelease(release: SandboxStep['release']): string {
  if (!storedReleases.has(release)) return digest(serialize(release));
  let known = releaseDigests.get(release);
  if (known === undefined) {
    known = digest(serialize(release));
    releaseDigests.set(release, known);
  }
  return known;
}

interface Entry extends KeptStep {
  readonly pack: Buffer;
  readonly depth: number;
  use: number;
}

export function createSandboxStepCache(
  maximumEntries = Number.MAX_SAFE_INTEGER,
  maximumBytes = SANDBOX_STEP_CACHE_BYTES,
): SandboxStepCache {
  if (!Number.isSafeInteger(maximumEntries) || maximumEntries < 1)
    throw new RangeError('a sandbox step cache holds at least one step');
  const entries = new Map<string, Entry>();
  const open = new Map<string, SandboxStep>();
  let bytes = 0;
  let largest = 0;
  let uses = 0;
  const hold = (key: string, step: SandboxStep) => {
    open.delete(key);
    open.set(key, step);
    while (open.size > OPEN_STEPS) open.delete(open.keys().next().value!);
    return step;
  };
  /** The one to go first: used longest ago, and of one use the deepest. */
  const next = (use: number) => {
    let found: [string, Entry] | undefined;
    for (const [key, entry] of entries)
      if (
        entry.use < use &&
        (!found ||
          entry.use < found[1].use ||
          (entry.use === found[1].use && entry.depth > found[1].depth))
      )
        found = [key, entry];
    return found;
  };
  const drop = ([key, entry]: [string, Entry]) => {
    entries.delete(key);
    open.delete(key);
    bytes -= entry.pack.byteLength;
  };
  return {
    maximumEntries,
    maximumBytes,
    get size() {
      return entries.size;
    },
    get bytes() {
      return bytes;
    },
    get largest() {
      return largest;
    },
    begin() {
      uses += 1;
      return uses;
    },
    find(key, use) {
      const entry = entries.get(key);
      if (entry) entry.use = Math.max(entry.use, use);
      return entry;
    },
    async keep(key, use, depth, step) {
      deepFreeze(step);
      storedReleases.add(step.release);
      const releaseDigest = digestOfRelease(step.release);
      const pack = await packStep(step);
      const entry: Entry = {
        releaseRoot: step.release.releaseRoot,
        releaseDigest,
        pack,
        depth,
        use,
        open: async () => {
          const held = open.get(key);
          if (held) return hold(key, held);
          const step = deepFreeze(await unpackStep(pack));
          storedReleases.add(step.release);
          releaseDigests.set(step.release, releaseDigest);
          return hold(key, step);
        },
      };
      hold(key, step);
      largest = Math.max(largest, pack.byteLength);
      const before = entries.get(key);
      if (before) drop([key, before]);
      while (
        entries.size >= maximumEntries ||
        bytes + pack.byteLength > maximumBytes
      ) {
        const oldest = next(use);
        // Nothing but the beginning of this very chain: that stays.
        if (!oldest) return entry;
        drop(oldest);
      }
      entries.set(key, entry);
      bytes += pack.byteLength;
      return entry;
    },
  };
}

/**
 * BATCH-257: whether compiling a chain of this many live changes ahead of a
 * save spares the save anything: not when the store cannot hold them all.
 * Asked of the bytes a step of this design takes, once one is known.
 */
export const stepCacheHoldsChain = (
  cache: SandboxStepCache,
  liveChanges: number,
): boolean =>
  liveChanges <= cache.maximumEntries &&
  liveChanges * cache.largest <= cache.maximumBytes;

type Compile = (
  request: SandboxRequest,
  options: SandboxRunnerOptions,
) => Promise<SandboxResponse>;

/**
 * Steps one isolated compile is asked for at most. Each has its own wall
 * clock and heap, so the number of changes of a design ends at neither.
 */
export const SANDBOX_STEPS_PER_COMPILE = 16;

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
  compile: Compile = compileInSandbox,
): Promise<SandboxResponse> {
  const walked = await walkChain(request, cache, options, compile);
  if (walked.status !== 'walked') return walked;
  const steps: SandboxStep[] = [];
  for (const kept of walked.kept) steps.push(await kept.open());
  return Object.freeze({ status: 'compiled' as const, steps });
}

/** What a replay of recorded changes gives back: no more than is used. */
export type SandboxReplay =
  | {
      readonly status: 'compiled';
      /** The last two steps of the chain, or the one there is. */
      readonly last: readonly SandboxStep[];
    }
  | Exclude<SandboxResponse, { readonly status: 'compiled' }>;

/**
 * APP-SIZE-1, cure 2: recorded changes compiled again, however many there are.
 * `prove` is given the release root of EVERY step, kept or compiled just now,
 * in order, and throws where it is not the recorded one: those of one part are
 * all proved before the next part starts from its last release. Only the last
 * two steps are opened, and what was opened is proved again.
 */
export async function replayInSandbox(
  request: SandboxRequest,
  cache: SandboxStepCache,
  options: SandboxRunnerOptions,
  prove: (index: number, releaseRoot: string | undefined) => void,
  compile: Compile = compileInSandbox,
): Promise<SandboxReplay> {
  const start = request.startAt ?? 0;
  const walked = await walkChain(request, cache, options, compile, prove);
  if (walked.status === 'compiled') {
    // An upgrade or historical replay: one compile, nothing of it is kept.
    walked.steps.forEach((step, offset) => {
      prove(start + offset, step.release.releaseRoot);
    });
    return { status: 'compiled', last: walked.steps.slice(-2) };
  }
  if (walked.status !== 'walked') return walked;
  if (walked.kept.length !== request.chain.length - start) throw incomplete();
  const from = Math.max(0, walked.kept.length - 2);
  const last: SandboxStep[] = [];
  for (const kept of walked.kept.slice(from)) last.push(await kept.open());
  last.forEach((step, offset) => {
    prove(start + from + offset, step.release.releaseRoot);
  });
  return Object.freeze({ status: 'compiled' as const, last });
}

const incomplete = () =>
  new SandboxFailure(
    'SANDBOX_PROTOCOL_INVALID',
    'the sandbox did not answer for every change it was asked for',
  );

async function walkChain(
  request: SandboxRequest,
  cache: SandboxStepCache,
  options: SandboxRunnerOptions,
  compile: Compile,
  prove: (index: number, releaseRoot: string | undefined) => void = () =>
    undefined,
): Promise<
  | { readonly status: 'walked'; readonly kept: readonly KeptStep[] }
  | SandboxResponse
> {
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
  const keyOf = (index: number, parentDigest: string) =>
    digest(
      serialize({
        constant,
        parent: parentDigest,
        chain: chainDigests[index],
        acknowledgement:
          request.stepAcknowledgements?.[index - start] ??
          request.acknowledgement,
        profile: request.stepProfiles?.[index - start] ?? null,
        origins: request.origins ? originDigests[index] : null,
      }),
    );
  const use = cache.begin();
  const kept: KeptStep[] = [];
  let parentDigest = digestOfRelease(request.tip);
  let index = start;
  for (; index < request.chain.length; index += 1) {
    const hit = cache.find(keyOf(index, parentDigest), use);
    if (!hit) break;
    prove(index, hit.releaseRoot);
    kept.push(hit);
    parentDigest = hit.releaseDigest;
  }
  let most = SANDBOX_STEPS_PER_COMPILE;
  while (index < request.chain.length) {
    const end = Math.min(index + most, request.chain.length);
    const tip = kept.length ? (await kept.at(-1)!.open()).release : request.tip;
    let response: SandboxResponse;
    try {
      response = await compile(partOf(request, index, end, tip), options);
    } catch (error) {
      // Too much for one compile: the same again with half as many changes,
      // down to one. What the parts before it gave stays kept.
      if (
        !(error instanceof SandboxFailure) ||
        !['SANDBOX_TIMED_OUT', 'SANDBOX_CRASHED'].includes(error.code) ||
        end - index === 1
      )
        throw error;
      most = Math.floor((end - index) / 2);
      continue;
    }
    if (response.status !== 'compiled') return response;
    // One part never stands for more, or less, than it was asked for.
    if (response.steps.length !== end - index) throw incomplete();
    const first = index;
    response.steps.forEach((step, offset) => {
      prove(first + offset, step.release.releaseRoot);
    });
    for (const step of response.steps) {
      const entry = await cache.keep(
        keyOf(index, parentDigest),
        use,
        index,
        step,
      );
      kept.push(entry);
      parentDigest = entry.releaseDigest;
      index += 1;
    }
  }
  return { status: 'walked', kept };
}

/** The changes from `from` up to `end`, after a release that is proved. */
function partOf(
  request: SandboxRequest,
  from: number,
  end: number,
  tip: SandboxRequest['tip'],
): SandboxRequest {
  const start = request.startAt ?? 0;
  const { changeSetPreview, ...rest } = request;
  return {
    ...rest,
    chain: request.chain.slice(0, end),
    tip,
    startAt: from,
    ...(request.stepAcknowledgements && {
      stepAcknowledgements: request.stepAcknowledgements.slice(
        from - start,
        end - start,
      ),
    }),
    ...(request.stepProfiles && {
      stepProfiles: request.stepProfiles.slice(from - start, end - start),
    }),
    // The sections belong to the last change of the whole chain.
    ...(changeSetPreview &&
      end === request.chain.length && { changeSetPreview }),
  };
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
