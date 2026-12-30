import { createHash } from 'node:crypto';
import { serialize } from 'node:v8';
import { packStep, unpackStep } from './packed-step.js';
import { compileInSandbox, SandboxFailure, SANDBOX_DEFAULT_LIMITS, SANDBOX_PROTOCOL_VERSION, } from './sandbox.js';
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
const storedReleases = new WeakSet();
const releaseDigests = new WeakMap();
function digestOfRelease(release) {
    if (!storedReleases.has(release))
        return digest(serialize(release));
    let known = releaseDigests.get(release);
    if (known === undefined) {
        known = digest(serialize(release));
        releaseDigests.set(release, known);
    }
    return known;
}
export function createSandboxStepCache(maximumEntries = Number.MAX_SAFE_INTEGER, maximumBytes = SANDBOX_STEP_CACHE_BYTES) {
    if (!Number.isSafeInteger(maximumEntries) || maximumEntries < 1)
        throw new RangeError('a sandbox step cache holds at least one step');
    const entries = new Map();
    const open = new Map();
    let bytes = 0;
    let uses = 0;
    const hold = (key, step) => {
        open.delete(key);
        open.set(key, step);
        while (open.size > OPEN_STEPS)
            open.delete(open.keys().next().value);
        return step;
    };
    /** The one to go first: used longest ago, and of one use the deepest. */
    const next = (use) => {
        let found;
        for (const [key, entry] of entries)
            if (entry.use < use &&
                (!found ||
                    entry.use < found[1].use ||
                    (entry.use === found[1].use && entry.depth > found[1].depth)))
                found = [key, entry];
        return found;
    };
    const drop = ([key, entry]) => {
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
        begin() {
            uses += 1;
            return uses;
        },
        find(key, use) {
            const entry = entries.get(key);
            if (entry)
                entry.use = Math.max(entry.use, use);
            return entry;
        },
        async keep(key, use, depth, step) {
            deepFreeze(step);
            storedReleases.add(step.release);
            const releaseDigest = digestOfRelease(step.release);
            const pack = await packStep(step);
            const entry = {
                releaseRoot: step.release.releaseRoot,
                releaseDigest,
                pack,
                depth,
                use,
                open: async () => {
                    const held = open.get(key);
                    if (held)
                        return hold(key, held);
                    const step = deepFreeze(await unpackStep(pack));
                    storedReleases.add(step.release);
                    releaseDigests.set(step.release, releaseDigest);
                    return hold(key, step);
                },
            };
            hold(key, step);
            const before = entries.get(key);
            if (before)
                drop([key, before]);
            while (entries.size >= maximumEntries ||
                bytes + pack.byteLength > maximumBytes) {
                const oldest = next(use);
                // Nothing but the beginning of this very chain: that stays.
                if (!oldest)
                    return entry;
                drop(oldest);
            }
            entries.set(key, entry);
            bytes += pack.byteLength;
            return entry;
        },
    };
}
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
export async function compileInSandboxWithStepCache(request, cache, options = {}, compile = compileInSandbox) {
    const walked = await walkChain(request, cache, options, compile);
    if (walked.status !== 'walked')
        return walked;
    const steps = [];
    for (const kept of walked.kept)
        steps.push(await kept.open());
    return Object.freeze({ status: 'compiled', steps });
}
const incomplete = () => new SandboxFailure('SANDBOX_PROTOCOL_INVALID', 'the sandbox did not answer for every change it was asked for');
async function walkChain(request, cache, options, compile) {
    if (request.upgradeBaseRoot || request.historical)
        return compile(request, options);
    const start = request.startAt ?? 0;
    if (!Number.isSafeInteger(start) ||
        start < 0 ||
        start >= request.chain.length)
        return compile(request, options);
    // Every request field except the per-step ones, so a field added to the
    // protocol later is part of the key without anyone remembering to add it.
    const shared = { ...request };
    for (const perStep of [
        'chain',
        'origins',
        'startAt',
        'stepAcknowledgements',
        'stepProfiles',
        'tip',
    ])
        delete shared[perStep];
    const constant = digest(serialize({
        protocol: SANDBOX_PROTOCOL_VERSION,
        heapLimitMegabytes: Math.min(options.heapLimitMegabytes ?? Infinity, SANDBOX_DEFAULT_LIMITS.heapLimitMegabytes),
        wallClockLimitMilliseconds: Math.min(options.wallClockLimitMilliseconds ?? Infinity, SANDBOX_DEFAULT_LIMITS.wallClockLimitMilliseconds),
        shared,
        hasOrigins: request.origins !== undefined,
    }));
    // COMPILE-PERF-3: the chain prefix and its origins enter the key as running
    // digests, each change (and origin) serialized once, so looking up a chain
    // of N steps serializes N changes, not N squared. Each link hashes the
    // previous digest and the change's own self-delimiting structured-clone
    // bytes, so two prefixes share a digest only if they are equal change by
    // change.
    const chainDigests = [];
    const originDigests = [];
    for (let index = 0; index < request.chain.length; index += 1) {
        chainDigests.push(digest(serialize([chainDigests[index - 1] ?? '', request.chain[index]])));
        if (request.origins)
            originDigests.push(digest(serialize([originDigests[index - 1] ?? '', request.origins[index]])));
    }
    const keyOf = (index, parentDigest) => digest(serialize({
        constant,
        parent: parentDigest,
        chain: chainDigests[index],
        acknowledgement: request.stepAcknowledgements?.[index - start] ??
            request.acknowledgement,
        profile: request.stepProfiles?.[index - start] ?? null,
        origins: request.origins ? originDigests[index] : null,
    }));
    const use = cache.begin();
    const kept = [];
    let parentDigest = digestOfRelease(request.tip);
    let index = start;
    for (; index < request.chain.length; index += 1) {
        const hit = cache.find(keyOf(index, parentDigest), use);
        if (!hit)
            break;
        kept.push(hit);
        parentDigest = hit.releaseDigest;
    }
    let most = SANDBOX_STEPS_PER_COMPILE;
    while (index < request.chain.length) {
        const end = Math.min(index + most, request.chain.length);
        const tip = kept.length ? (await kept.at(-1).open()).release : request.tip;
        let response;
        try {
            response = await compile(partOf(request, index, end, tip), options);
        }
        catch (error) {
            // Too much for one compile: the same again with half as many changes,
            // down to one. What the parts before it gave stays kept.
            if (!(error instanceof SandboxFailure) ||
                !['SANDBOX_TIMED_OUT', 'SANDBOX_CRASHED'].includes(error.code) ||
                end - index === 1)
                throw error;
            most = Math.floor((end - index) / 2);
            continue;
        }
        if (response.status !== 'compiled')
            return response;
        // One part never stands for more, or less, than it was asked for.
        if (response.steps.length !== end - index)
            throw incomplete();
        for (const step of response.steps) {
            const entry = await cache.keep(keyOf(index, parentDigest), use, index, step);
            kept.push(entry);
            parentDigest = entry.releaseDigest;
            index += 1;
        }
    }
    return { status: 'walked', kept };
}
/** The changes from `from` up to `end`, after the release before them. */
function partOf(request, from, end, tip) {
    const start = request.startAt ?? 0;
    const { changeSetPreview, ...rest } = request;
    return {
        ...rest,
        chain: request.chain.slice(0, end),
        tip,
        startAt: from,
        ...(request.stepAcknowledgements && {
            stepAcknowledgements: request.stepAcknowledgements.slice(from - start, end - start),
        }),
        ...(request.stepProfiles && {
            stepProfiles: request.stepProfiles.slice(from - start, end - start),
        }),
        // The sections belong to the last change of the whole chain.
        ...(changeSetPreview &&
            end === request.chain.length && { changeSetPreview }),
    };
}
function digest(bytes) {
    return createHash('sha256').update(bytes).digest('hex');
}
function deepFreeze(value) {
    if (typeof value === 'object' &&
        value !== null &&
        !ArrayBuffer.isView(value)) {
        Object.freeze(value);
        for (const entry of Object.values(value))
            deepFreeze(entry);
    }
    return value;
}
