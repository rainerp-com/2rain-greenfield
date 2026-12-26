import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { serialize } from 'node:v8';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  compileInSandbox,
  compileInSandboxWithStepCache,
  createSandboxStepCache,
  parseCustomizationPatch,
  serializeRelease,
  stepCacheHoldsChain,
  type CustomizationPatch,
  type SandboxRequest,
  type SandboxResponse,
  type SandboxRunnerOptions,
} from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

// G18: a Customize action re-reproduces the recorded chain; the step cache
// compiles only links whose inputs it has not compiled, and returns exactly
// what the uncached worker returns.

const authoredPath = resolve('apps/web/release/app.authored.json');
const authored = JSON.parse(readFileSync(authoredPath, 'utf8')) as Record<
  string,
  unknown
>;
const tip = serializeRelease(
  parseCompiledApplication(
    readCompiledRelease(resolve('apps/web/release/app.compiled')) as unknown,
  ).application,
);
const acknowledgement = readUnboundPermissionAcknowledgementFor(
  authoredPath,
  'northstar.app:package.application',
);

const equipment = patch({
  fields: [
    { label: 'Name', required: true, type: 'text' },
    { label: 'Status', options: ['In service', 'Retired'], type: 'choice' },
  ],
  kind: 'addRecordType',
  label: 'Equipment',
});
const serial = patch({
  entity: 'northstar.app:entity.party',
  field: { label: 'Serial reference', type: 'text' },
  kind: 'addField',
  screens: 'record',
});
const lost = patch({
  enumField: 'northstar.app:field.custom_equipment_status',
  kind: 'addChoice',
  option: 'Lost',
});

function request(chain: readonly CustomizationPatch[]): SandboxRequest {
  return { acknowledgement, base: authored, chain, tip };
}

function counting() {
  const calls: SandboxRequest[] = [];
  const compile = (input: SandboxRequest, options: SandboxRunnerOptions) => {
    calls.push(input);
    return compileInSandbox(input, options);
  };
  return { calls, compile };
}

test('a growing chain compiles only its new link and returns the uncached bytes', async () => {
  const cache = createSandboxStepCache();
  const worker = counting();
  const first = await compileInSandboxWithStepCache(
    request([equipment]),
    cache,
    {},
    worker.compile,
  );
  assert.equal(first.status, 'compiled');
  const grown = await compileInSandboxWithStepCache(
    request([equipment, serial, lost]),
    cache,
    {},
    worker.compile,
  );
  assert.deepEqual(
    worker.calls.map((call) => call.startAt ?? 0),
    [0, 1],
    'the second call starts the worker after the cached link',
  );
  assert.equal(
    worker.calls[1]!.tip,
    first.status === 'compiled' ? first.steps[0]!.release : undefined,
    'and from the cached release, not from the tip',
  );
  const uncached = await compileInSandbox(request([equipment, serial, lost]));
  assertSameBytes(grown, uncached);
  const again = await compileInSandboxWithStepCache(
    request([equipment, serial, lost]),
    cache,
    {},
    worker.compile,
  );
  assert.equal(worker.calls.length, 2, 'a fully cached chain needs no worker');
  assertSameBytes(again, uncached);
  const later = await compileInSandboxWithStepCache(
    {
      ...request([equipment, serial, lost]),
      startAt: 2,
      tip: again.status === 'compiled' ? again.steps[1]!.release : tip,
    },
    cache,
    {},
    worker.compile,
  );
  assert.equal(
    worker.calls.length,
    2,
    'a later start from a cached parent hits',
  );
  assertSameBytes(later, {
    status: 'compiled',
    steps: uncached.status === 'compiled' ? uncached.steps.slice(2) : [],
  });
});

/** Each step's V8 bytes and the whole response's JSON are identical. */
function assertSameBytes(actual: SandboxResponse, expected: SandboxResponse) {
  assert.equal(actual.status, 'compiled');
  assert.equal(expected.status, 'compiled');
  if (actual.status !== 'compiled' || expected.status !== 'compiled') return;
  assert.equal(actual.steps.length, expected.steps.length);
  actual.steps.forEach((step, index) => {
    assert.ok(
      Buffer.from(serialize(step)).equals(
        Buffer.from(serialize(expected.steps[index])),
      ),
      `step ${String(index)} is byte-identical to the uncached worker's`,
    );
  });
  assert.equal(JSON.stringify(actual), JSON.stringify(expected));
}

const fakeStep = (index: number, input: SandboxRequest) => ({
  diff: { index },
  release: {
    ...tip,
    releaseRoot: `root-${String(index)}-${input.chain.length}`,
  },
  rendered: { text: String(index) },
});

function fake(status: SandboxResponse['status'] = 'compiled') {
  const calls: SandboxRequest[] = [];
  const compile = async (input: SandboxRequest): Promise<SandboxResponse> => {
    calls.push(input);
    if (status !== 'compiled')
      return { message: 'refused', patchIndex: input.chain.length - 1, status };
    const steps = [];
    for (let index = input.startAt ?? 0; index < input.chain.length; index += 1)
      steps.push(fakeStep(index, input));
    return { status: 'compiled', steps: steps as never };
  };
  return { calls, compile };
}

test('any change to an input the step reads misses the cache', async () => {
  const variants: [string, (base: SandboxRequest) => SandboxRequest][] = [
    [
      'the parent release',
      (r) => ({ ...r, tip: { ...r.tip, releaseManifestBytesBase64: 'AA==' } }),
    ],
    ['a prefix patch', (r) => ({ ...r, chain: [serial, ...r.chain.slice(1)] })],
    [
      'the acknowledgement',
      (r) => ({
        ...r,
        acknowledgement: { ...r.acknowledgement, evaluatorBindings: [] },
      }),
    ],
    [
      'the step acknowledgement',
      (r) => ({
        ...r,
        stepAcknowledgements: [{ ...r.acknowledgement, evaluatorBindings: [] }],
      }),
    ],
    ['the base', (r) => ({ ...r, base: { ...r.base, extra: true } })],
    [
      'the origins',
      (r) => ({
        ...r,
        origins: [{ patchId: 'p', differentBase: false }] as never,
      }),
    ],
    ['the role keys', (r) => ({ ...r, activeRoleKeys: ['clerk'] })],
    // A recorded step was asked less than a saved one (BOOKING-EDGES-1).
    ['the word “recorded”', (r) => ({ ...r, recorded: true })],
  ];
  for (const [name, change] of variants) {
    const cache = createSandboxStepCache();
    const worker = fake();
    const original = request([equipment, lost]);
    await compileInSandboxWithStepCache(original, cache, {}, worker.compile);
    await compileInSandboxWithStepCache(
      change(original),
      cache,
      {},
      worker.compile,
    );
    assert.equal(worker.calls.length, 2, `${name} must miss`);
    assert.equal(
      worker.calls[1]!.startAt ?? 0,
      0,
      `${name} recompiles from the start`,
    );
  }
  const limits = createSandboxStepCache();
  const worker = fake();
  await compileInSandboxWithStepCache(
    request([equipment]),
    limits,
    {},
    worker.compile,
  );
  await compileInSandboxWithStepCache(
    request([equipment]),
    limits,
    { heapLimitMegabytes: 256 },
    worker.compile,
  );
  assert.equal(
    worker.calls.length,
    2,
    'the sandbox limits are part of the key',
  );
});

test('refusals, upgrade replays and historical compiles are never cached', async () => {
  const cache = createSandboxStepCache();
  const refusing = fake('rejected');
  for (let round = 0; round < 2; round += 1)
    await compileInSandboxWithStepCache(
      request([equipment]),
      cache,
      {},
      refusing.compile,
    );
  assert.equal(refusing.calls.length, 2);
  assert.equal(cache.size, 0);
  for (const extra of [{ upgradeBaseRoot: 'root' }, { historical: true }]) {
    const worker = fake();
    for (let round = 0; round < 2; round += 1)
      await compileInSandboxWithStepCache(
        { ...request([equipment]), ...extra },
        cache,
        {},
        worker.compile,
      );
    assert.equal(worker.calls.length, 2);
    assert.equal(cache.size, 0);
  }
});

test('the cache is bounded and hands out frozen steps', async () => {
  const cache = createSandboxStepCache(2);
  const worker = fake();
  const out = await compileInSandboxWithStepCache(
    request([equipment, serial, lost]),
    cache,
    {},
    worker.compile,
  );
  assert.equal(cache.size, 2);
  assert.ok(
    out.status === 'compiled' && Object.isFrozen(out.steps[0]!.release),
  );
  assert.throws(() => createSandboxStepCache(0), RangeError);
});

function patch(input: unknown): CustomizationPatch {
  const parsed = parseCustomizationPatch(input);
  if (parsed.status !== 'parsed') throw new Error(JSON.stringify(parsed));
  return parsed.patch;
}

test('COMPILE-PERF-3: a caller’s release is digested on every lookup; only a stored, frozen release keeps its digest', async () => {
  // A fake worker: each step's release is a fresh copy of the tip, marked
  // with its index, so no isolated compile runs.
  const fake = (input: SandboxRequest): Promise<SandboxResponse> =>
    Promise.resolve({
      status: 'compiled',
      steps: input.chain.slice(input.startAt ?? 0).map((_, offset) => ({
        diff: {} as never,
        release: {
          ...structuredClone(input.tip),
          releaseRoot: `step-${String((input.startAt ?? 0) + offset)}`,
        },
        rendered: {} as never,
      })),
    });
  const calls: SandboxRequest[] = [];
  const counted = (input: SandboxRequest) => {
    calls.push(input);
    return fake(input);
  };
  const cache = createSandboxStepCache();
  const parent = structuredClone(tip);
  const ask = () =>
    compileInSandboxWithStepCache(
      {
        acknowledgement,
        base: authored,
        chain: [equipment, serial],
        tip: parent,
      },
      cache,
      {},
      counted,
    );
  await ask();
  await ask();
  assert.equal(calls.length, 1, 'the same inputs are answered from the cache');
  // The caller changes its own (unfrozen) parent release: a different input.
  (parent as { releaseRoot: string }).releaseRoot = 'another parent';
  await ask();
  assert.equal(calls.length, 2, 'a changed parent release is a new input');
  assert.equal(calls[1]!.startAt, 0);
});

test('BATCH-257: a head start is worth it up to as many live changes as the store holds, not at 33', async () => {
  // APP-SIZE-1: a store that holds 32 keeps the first 32 of 33, so only the
  // one that does not fit is compiled again; it was all 33 of them.
  for (const [live, again] of [
    [32, 0],
    [33, 1],
  ] as const) {
    const cache = createSandboxStepCache(32);
    let compiled = 0;
    const pass = async () => {
      compiled = 0;
      await compileInSandboxWithStepCache(
        request(Array.from({ length: live }, () => lost)),
        cache,
        {},
        (input) => {
          const from = input.startAt ?? 0;
          const steps = input.chain
            .slice(from)
            .map((_, index) => ({ release: { step: from + index } }));
          compiled += steps.length;
          return Promise.resolve({ status: 'compiled', steps } as never);
        },
      );
    };
    await pass();
    assert.equal(compiled, live);
    await pass();
    assert.equal(compiled, again, `${live} live changes compiled again`);
    assert.equal(
      stepCacheHoldsChain(cache, live),
      again === 0,
      `a head start at ${live} live changes`,
    );
  }
});
