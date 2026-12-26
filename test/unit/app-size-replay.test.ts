/**
 * APP-SIZE-1, cure 2: a design with any number of saved changes can be saved
 * again. The recorded changes are compiled in parts, each release is proved
 * against its record, and the steps are kept packed. A stand-in for the
 * isolated worker: no compile runs here.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  compileInSandboxWithStepCache,
  createSandboxStepCache,
  replayInSandbox,
  SandboxFailure,
  SANDBOX_STEPS_PER_COMPILE,
  stepCacheHoldsChain,
  type SandboxRequest,
  type SandboxResponse,
} from '../../packages/customization/src/index.js';

const root = (index: number) => `root-${String(index)}`;
const tip = { artifacts: [], releaseRoot: 'tip' } as never;
/** The text of a release, different in each, that packs to nearly its size. */
const noise = (seed: number, bytes: number) => {
  let state = seed + 1;
  return Buffer.from(
    Array.from({ length: bytes }, () => {
      state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
      return state >>> 24;
    }),
  ).toString('base64');
};
const chainOf = (length: number, name = 'change') =>
  Array.from({ length }, (_, index) => ({
    kind: `${name}-${String(index)}`,
  })) as never as SandboxRequest['chain'];
const request = (chain: SandboxRequest['chain']): SandboxRequest => ({
  acknowledgement: {} as never,
  base: {},
  chain,
  recorded: true,
  tip,
});
function worker({
  most = Infinity,
  bytes = 0,
  fails = 'SANDBOX_TIMED_OUT' as 'SANDBOX_TIMED_OUT' | 'SANDBOX_CRASHED',
  rootOf = root,
} = {}) {
  const parts: { from: number; to: number; preview: boolean; after: string }[] =
    [];
  const compile = (input: SandboxRequest): Promise<SandboxResponse> => {
    const from = input.startAt ?? 0;
    const to = input.chain.length;
    if (to - from > most)
      return Promise.reject(new SandboxFailure(fails, 'too much at once'));
    parts.push({
      from,
      to,
      preview: input.changeSetPreview === true,
      after: input.tip.releaseRoot,
    });
    return Promise.resolve({
      status: 'compiled',
      steps: input.chain.slice(from).map((_, offset) => ({
        diff: {},
        rendered: {},
        release: {
          artifacts: [{ canonicalBytesBase64: noise(from + offset, bytes) }],
          releaseRoot: rootOf(from + offset),
        },
      })),
    } as never);
  };
  return { parts, compile };
}
const proving = () => {
  const proved: number[] = [];
  return {
    proved,
    prove: (index: number, found: string | undefined) => {
      proved.push(index);
      if (found !== root(index))
        throw new Error(`not proved: ${String(index)}`);
    },
  };
};
const upTo = (length: number) => Array.from({ length }, (_, index) => index);

test('ninety saved changes are compiled in parts, each from the last proved release, and then kept', async () => {
  const cache = createSandboxStepCache();
  const { parts, compile } = worker();
  const { proved, prove } = proving();
  const replayed = await replayInSandbox(
    request(chainOf(90)),
    cache,
    {},
    prove,
    compile,
  );
  assert.ok(replayed.status === 'compiled');
  // Only the last two are handed back, and proved once more.
  assert.deepEqual(
    replayed.last.map(({ release }) => release.releaseRoot),
    [root(88), root(89)],
  );
  assert.deepEqual(proved, [...upTo(90), 88, 89]);
  assert.ok(
    parts.every(({ from, to }) => to - from <= SANDBOX_STEPS_PER_COMPILE),
  );
  assert.deepEqual(
    parts.map(({ after }) => after),
    parts.map(({ from }) => (from ? root(from - 1) : 'tip')),
  );
  assert.equal(cache.size, 90);
  // The next save compiles its own change and nothing else.
  const again = proving();
  await replayInSandbox(request(chainOf(90)), cache, {}, again.prove, compile);
  assert.deepEqual(again.proved, [...upTo(90), 88, 89]);
  const before = parts.length;
  await compileInSandboxWithStepCache(
    { ...request(chainOf(91)), startAt: 90, tip: replayed.last[1]!.release },
    cache,
    {},
    compile,
  );
  assert.deepEqual(
    parts.slice(before).map(({ from, to }) => [from, to]),
    [[90, 91]],
  );
});

test('a release that is not the recorded one is refused, compiled now or kept from before, and nothing is built on it', async () => {
  const wrong = 20;
  const { parts, compile } = worker({
    rootOf: (index) => (index === wrong ? 'another release' : root(index)),
  });
  const cache = createSandboxStepCache();
  const replay = () =>
    replayInSandbox(request(chainOf(60)), cache, {}, proving().prove, compile);
  await assert.rejects(
    replay,
    /not proved: 20/u,
    'a wrong release was built on',
  );
  assert.ok(parts.every(({ from }) => from <= wrong));
  // The same steps, kept by somebody who did not ask for a proof.
  await compileInSandboxWithStepCache(request(chainOf(60)), cache, {}, compile);
  await assert.rejects(
    replay,
    /not proved: 20/u,
    'a kept release was not proved',
  );
});

test('a part that is too much for one compile is tried again smaller, down to one change', async () => {
  for (const fails of ['SANDBOX_TIMED_OUT', 'SANDBOX_CRASHED'] as const) {
    const { parts, compile } = worker({ most: 3, fails });
    const replayed = await replayInSandbox(
      request(chainOf(20)),
      createSandboxStepCache(),
      {},
      proving().prove,
      compile,
    );
    assert.equal(replayed.status, 'compiled');
    assert.deepEqual(
      parts.flatMap(({ from, to }) => upTo(to).slice(from)),
      upTo(20),
    );
  }
  await assert.rejects(
    replayInSandbox(
      request(chainOf(20)),
      createSandboxStepCache(),
      {},
      proving().prove,
      worker({ most: 0 }).compile,
    ),
    /too much at once/u,
  );
});

test('an answer for fewer changes than asked never stands for all of them', async () => {
  const { compile } = worker();
  await assert.rejects(
    replayInSandbox(
      request(chainOf(5)),
      createSandboxStepCache(),
      {},
      proving().prove,
      async (input) => {
        const answer = await compile(input);
        return answer.status === 'compiled'
          ? { ...answer, steps: answer.steps.slice(0, -1) }
          : answer;
      },
    ),
    /did not answer for every change/u,
  );
});

test('the sections of a set are asked of the last change alone', async () => {
  const { parts, compile } = worker();
  await compileInSandboxWithStepCache(
    { ...request(chainOf(40)), changeSetPreview: true },
    createSandboxStepCache(),
    {},
    compile,
  );
  assert.deepEqual(
    parts.map(({ preview }) => preview),
    [false, false, true],
  );
});

test('a store that is full drops what was used longest ago, and never the beginning of the design in use', async () => {
  const bytes = 4_000;
  const { parts, compile } = worker({ bytes });
  // Room for about ten steps.
  const cache = createSandboxStepCache(undefined, 10 * (bytes + 200));
  const replay = (name: string, length: number) =>
    replayInSandbox(
      request(chainOf(length, name)),
      cache,
      {},
      proving().prove,
      compile,
    );
  await replay('older', 6);
  await replay('design', 8);
  assert.ok(cache.bytes <= cache.maximumBytes);
  assert.ok(stepCacheHoldsChain(cache, 8) && !stepCacheHoldsChain(cache, 11));
  let before = parts.length;
  await replay('design', 8);
  assert.equal(parts.length, before, 'the design in use was dropped');
  // More changes than fit: the first ones stay, the rest is compiled again.
  await replay('design', 14);
  assert.ok(cache.bytes <= cache.maximumBytes);
  before = parts.length;
  await replay('design', 14);
  const from = parts[before]!.from;
  assert.ok(from >= 8, `compiled again from change ${String(from)}`);
  // One more change on top takes no place from the beginning either.
  await compileInSandboxWithStepCache(
    { ...request(chainOf(15, 'design')), startAt: 14 },
    cache,
    {},
    compile,
  );
  before = parts.length;
  await replay('design', 14);
  const later = parts[before]!.from;
  assert.ok(later >= 8, `the beginning was dropped: ${String(later)}`);
});
