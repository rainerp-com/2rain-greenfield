/**
 * APP-SIZE-1, cure 2: any number of changes can be compiled one after another,
 * in parts, and the steps are kept packed. WRITTEN-AT-APPLY-1: recorded, live
 * changes are no longer among them. A stand-in for the
 * isolated worker: no compile runs here.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  compileInSandboxWithStepCache,
  createSandboxStepCache,
  SandboxFailure,
  SANDBOX_STEPS_PER_COMPILE,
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
const upTo = (length: number) => Array.from({ length }, (_, index) => index);

test('ninety changes are compiled in parts, each from the release before it, and then kept', async () => {
  const cache = createSandboxStepCache();
  const { parts, compile } = worker();
  const made = await compileInSandboxWithStepCache(
    request(chainOf(90)),
    cache,
    {},
    compile,
  );
  assert.ok(made.status === 'compiled');
  assert.deepEqual(
    made.steps.map(({ release }) => release.releaseRoot),
    upTo(90).map(root),
  );
  assert.ok(
    parts.every(({ from, to }) => to - from <= SANDBOX_STEPS_PER_COMPILE),
  );
  assert.deepEqual(
    parts.map(({ after }) => after),
    parts.map(({ from }) => (from ? root(from - 1) : 'tip')),
  );
  assert.equal(cache.size, 90);
  const before = parts.length;
  await compileInSandboxWithStepCache(request(chainOf(90)), cache, {}, compile);
  assert.equal(parts.length, before, 'a kept change was compiled again');
  // WRITTEN-AT-APPLY-1: a save compiles its own change and nothing else, also
  // on a server that has kept nothing.
  await compileInSandboxWithStepCache(
    {
      ...request(chainOf(91)),
      base: 'tip',
      startAt: 90,
      tip: made.steps.at(-1)!.release,
    },
    createSandboxStepCache(),
    {},
    compile,
  );
  assert.deepEqual(
    parts.slice(before).map(({ from, to }) => [from, to]),
    [[90, 91]],
  );
});

test('a part that is too much for one compile is tried again smaller, down to one change', async () => {
  for (const fails of ['SANDBOX_TIMED_OUT', 'SANDBOX_CRASHED'] as const) {
    const { parts, compile } = worker({ most: 3, fails });
    const replayed = await compileInSandboxWithStepCache(
      request(chainOf(20)),
      createSandboxStepCache(),
      {},
      compile,
    );
    assert.equal(replayed.status, 'compiled');
    assert.deepEqual(
      parts.flatMap(({ from, to }) => upTo(to).slice(from)),
      upTo(20),
    );
  }
  await assert.rejects(
    compileInSandboxWithStepCache(
      request(chainOf(20)),
      createSandboxStepCache(),
      {},
      worker({ most: 0 }).compile,
    ),
    /too much at once/u,
  );
});

test('an answer for fewer changes than asked never stands for all of them', async () => {
  const { compile } = worker();
  await assert.rejects(
    compileInSandboxWithStepCache(
      request(chainOf(5)),
      createSandboxStepCache(),
      {},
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
    compileInSandboxWithStepCache(
      request(chainOf(length, name)),
      cache,
      {},
      compile,
    );
  await replay('older', 6);
  await replay('design', 8);
  assert.ok(cache.bytes <= cache.maximumBytes);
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
