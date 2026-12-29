/**
 * WRITTEN-AT-APPLY-1, test (b): the changes of the combined rental, repair
 * and distribution design and the seven of a named approver, as in
 * `stored-start-chains.test.ts`; and the compiled release both ways.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  serializeRelease,
  type SandboxRequest,
} from '../../packages/customization/src/index.js';
import { compileChain } from '../../packages/customization/src/sandbox-chain.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  assertSameBothWays,
  recordedChanges,
  takenBy,
} from '../helpers/stored-start.js';

const authoredPath = 'apps/web/release/app.authored.json';
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Record<
  string,
  unknown
>;
const read = (path: string) =>
  JSON.parse(readFileSync(`test/fixtures/${path}`, 'utf8')) as Record<
    string,
    unknown
  >;
const combined = read('compile-perf/combined-rental-distribution.chain.json')
  .chain as readonly unknown[];
const approver = (
  read('stored-reads/recorded-approver.json').changes as { change: unknown }[]
).map(({ change }) => change);

// Of its 63 changes, four touch a built-in order or bill.
for (const [name, chain, count] of [
  ['the combined design of the speed tests', combined, 59],
  ['a named approver', approver, approver.length],
] as const)
  test(`${name}: every change gives the same design from the stored release as from the replayed chain`, () => {
    const taken = takenBy(base, recordedChanges(chain));
    assert.equal(taken.length, count);
    assert.ok(count > 1);
    assertSameBothWays(name, base, taken);
  });

test('the release compiled from the stored one has the root of the replayed chain', () => {
  const chain = recordedChanges(approver);
  const request: SandboxRequest = {
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      'northstar.app:package.application',
    ),
    base,
    chain,
    recorded: true,
    tip: serializeRelease(
      parseCompiledApplication(
        readCompiledRelease('apps/web/release/app.compiled') as unknown,
      ).application,
    ),
  };
  const isolated = {
    kind: 'processIsolatedCompile',
    heapLimitBytes: 1024 * 1024 * 1024,
    wallClockLimitMilliseconds: 90_000,
  } as const;
  const replayed = compileChain(request, isolated);
  assert.ok(replayed.status === 'compiled', JSON.stringify(replayed));
  const roots = replayed.steps.map(({ release }) => release.releaseRoot);
  // The first from the shipped release, the last from the one before it.
  for (const index of [0, chain.length - 1]) {
    const next = compileChain(
      {
        ...request,
        base: 'tip',
        chain: chain.slice(0, index + 1),
        startAt: index,
        ...(index > 0 && { tip: replayed.steps[index - 1]!.release }),
      },
      isolated,
    );
    assert.ok(next.status === 'compiled', JSON.stringify(next));
    assert.deepEqual(
      next.steps.map(({ release }) => release.releaseRoot),
      [roots[index]],
    );
  }
});
