/**
 * COMPILE-PERF-2: the work one isolated compile request does for a chain.
 *
 * A request compiles every prefix of its chain (steps[i] applies
 * chain[0..i]). Each prefix used to replay every change before it from the
 * base, so the replay work of a full chain grew with the square of its length.
 * The worker now hands one `createChainApplier()` to every prefix of a request,
 * which continues from the previous prefix. These tests count the work with
 * the applier's step counters (never the wall clock) and prove a continued
 * prefix is the package a replay from the base builds.
 *
 * COMPILE-PERF-3: patch applications were 9% of a step. The budget now also
 * counts the passes that are the rest of it (`COMPILE_WORK`: whole-package
 * normalizations, derivation checks, uncached normalized parses, compiles and
 * every canonicalized character), for one request through the worker's own
 * `compileChain`.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { serialize } from 'node:v8';

import {
  canonicalAuthoredProjection,
  canonicalize,
  canonicalizeNormalized,
  COMPILE_WORK,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { compileChain } from '../../packages/customization/src/sandbox-chain.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import * as customization from '../../packages/customization/src/index.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Json = Record<string, unknown>;
const NS = 'northstar.app';
const authoredPath = resolve('apps/web/release/app.authored.json');
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Json;
const tip = parseCompiledApplication(
  readCompiledRelease(resolve('apps/web/release/app.compiled')) as unknown,
).application;
const acknowledgement = readUnboundPermissionAcknowledgementFor(
  authoredPath,
  'northstar.app:package.application',
);
/** Shaped like the worker's attestation; the in-process compile is a test record. */
const IN_PROCESS = {
  kind: 'processIsolatedCompile',
  heapLimitBytes: 1024 * 1024 * 1024,
  wallClockLimitMilliseconds: 90_000,
} as const;

const patch = (input: unknown) =>
  customization.CustomizationPatchSchema.parse(input);
const opportunity = `${NS}:entity.custom_opportunity`;
const tenant = patch({
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Opportunity',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'declareLifecycle',
      entity: opportunity,
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Won', role: 'success' }],
      transitions: [{ from: 'Open', to: 'Won', label: 'Mark won' }],
    },
  ],
});
const note = (index: number) =>
  patch({
    kind: 'addField',
    entity: opportunity,
    field: { label: `Note ${String(index)}`, type: 'text' },
    screens: 'record',
  });

function replayed(chain: readonly customization.CustomizationPatch[]) {
  return customization.applyCustomizationPatches(base, chain, undefined, true);
}
function applied(chain: readonly customization.CustomizationPatch[]) {
  const result = replayed(chain);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return result.status === 'applied' ? result.authored : {};
}
function same(
  left: customization.CustomizationApplication,
  right: customization.CustomizationApplication,
  label: string,
) {
  assert.equal(left.status, right.status, label);
  if (left.status !== 'applied' || right.status !== 'applied') {
    assert.deepEqual(left, right, label);
    return;
  }
  assert.equal(
    canonicalize(left.authored),
    canonicalize(right.authored),
    `${label}: the continued package differs from the replayed one`,
  );
  assert.deepEqual(left.permissionBindings, right.permissionBindings, label);
}

const offer = customization
  .customizationTargets(normalizeApplicationPackage(applied([tenant])))
  .boards!.find((t) => t.frame.entityId === opportunity)!;
const board = customization.draftBoardRevision(offer, 'Pipeline', {
  stateIds: offer.stages.map((s) => s.stateId),
  operationIds: offer.moves.map((m) => m.operationId),
  factFieldIds: [],
});
// A later revision of the same Board supersedes `board`: from then on `board`
// replays by identity, so the prefix before it cannot be continued.
const retired = customization.draftBoardRevision(
  offer,
  board.label,
  customization.choicesOf(board.body),
  {
    surfaceId: board.surfaceId,
    label: board.label,
    revisionId: board.revisionId,
    lifecycle: 'active',
    body: board.body,
  },
  'retired',
);

test('every continued prefix is the package a replay from the base builds; a superseding change replays from the base', () => {
  const chain = [
    tenant,
    note(1),
    patch(board),
    note(2),
    patch(retired),
    note(3),
    note(4),
  ];
  const applier = customization.createChainApplier();
  for (let length = 1; length <= chain.length; length += 1)
    same(
      customization.applyCustomizationPatches(
        base,
        chain.slice(0, length),
        undefined,
        true,
        undefined,
        applier,
      ),
      replayed(chain.slice(0, length)),
      `prefix ${String(length)}`,
    );
  // 2 members, then 1, 1, 1; the retirement changes how `board` replays, so
  // prefix 5 replays all 6 members from the base; then 1 and 1.
  assert.deepEqual(applier.work, { patchApplications: 13, fullReplays: 2 });
});

test('the applier continues only the exact prefix it applied last', () => {
  const chain = [tenant, note(1), note(2)];
  const applier = customization.createChainApplier();
  const apply = (
    patches: readonly customization.CustomizationPatch[],
    checkLinks = true,
  ) =>
    customization.applyCustomizationPatches(
      base,
      patches,
      undefined,
      checkLinks,
      undefined,
      applier,
    );
  apply(chain.slice(0, 2));
  // A different change object at an applied index: replay from the base.
  same(apply([tenant, note(1), note(2)]), replayed(chain), 'a copied change');
  assert.equal(applier.work.fullReplays, 2);
  // A different link-check setting: replay from the base.
  apply(chain.slice(0, 2));
  apply(chain, false);
  assert.equal(applier.work.fullReplays, 4);
  // The same prefix again (not longer): replay from the base.
  apply(chain.slice(0, 2));
  apply(chain.slice(0, 2));
  assert.equal(applier.work.fullReplays, 6);
  // A longer chain continues the kept prefix even when its new change is
  // refused, and a refusal leaves nothing to continue.
  const refused = apply([
    ...chain,
    patch({
      kind: 'addField',
      entity: `${NS}:entity.custom_missing`,
      field: { label: 'Lost', type: 'text' },
      screens: 'record',
    }),
  ]);
  assert.equal(refused.status, 'refused');
  assert.equal(applier.work.fullReplays, 6);
  same(apply(chain), replayed(chain), 'after a refusal');
  assert.equal(applier.work.fullReplays, 7);
});

test('chain-work budget: a full chain of 40 changes applies each change once', () => {
  const chain = [
    tenant,
    ...Array.from({ length: 39 }, (_, index) => note(index + 1)),
  ];
  const members = chain.reduce(
    (sum, change) =>
      sum + (change.kind === 'changeSet' ? change.patches.length : 1),
    0,
  );
  assert.equal(members, 41);
  const applier = customization.createChainApplier();
  let last: customization.CustomizationApplication | undefined;
  for (let length = 1; length <= chain.length; length += 1)
    last = customization.applyCustomizationPatches(
      base,
      chain.slice(0, length),
      undefined,
      true,
      undefined,
      applier,
    );
  // A replay of every prefix from the base applied 860 members.
  assert.ok(
    applier.work.patchApplications <= members,
    `the chain applied ${String(applier.work.patchApplications)} changes; the budget is ${String(members)}`,
  );
  assert.equal(applier.work.fullReplays, 1);
  same(last!, replayed(chain), 'the whole chain');
});

test('a continued compile gives the release a compile from the base gives, step by step', () => {
  const chain = [tenant, note(1), patch(board)];
  const applier = customization.createChainApplier();
  let continued: customization.CompiledCustomization = tip;
  let fresh: customization.CompiledCustomization = tip;
  for (let length = 1; length <= chain.length; length += 1) {
    const input = {
      acknowledgement,
      base,
      chain: chain.slice(0, length),
      sandbox: IN_PROCESS,
    };
    const left = customization.compileCustomizationCandidate({
      ...input,
      parent: continued,
      applier,
    });
    const right = customization.compileCustomizationCandidate({
      ...input,
      parent: fresh,
    });
    assert.equal(left.status, 'compiled', JSON.stringify(left).slice(0, 600));
    assert.equal(right.status, 'compiled');
    if (left.status !== 'compiled' || right.status !== 'compiled') return;
    assert.equal(left.compiled.releaseRoot, right.compiled.releaseRoot);
    assert.deepEqual(left.rendered, right.rendered);
    continued = left;
    fresh = right;
  }
  assert.deepEqual(applier.work, { patchApplications: 4, fullReplays: 1 });
});

const fresh = (label: string) => {
  const entity = `${NS}:entity.custom_${label.toLowerCase().replaceAll(' ', '_')}`;
  return {
    head: patch({
      kind: 'addRecordType',
      label,
      fields: [{ label: 'Name', type: 'text', required: true }],
    }),
    note: (index: number) =>
      patch({
        kind: 'addField',
        entity,
        field: { label: `Remark ${String(index)}`, type: 'text' },
        screens: 'record',
      }),
  };
};

test('COMPILE-PERF-3 chain-work budget: one request for 10 changes pays counted whole-package work per step, not more', () => {
  // A record type no other test here declares, so no cache already holds a
  // prefix and every step pays its own passes.
  const { head, note: remark } = fresh('Budget lead');
  const chain = [
    head,
    ...Array.from({ length: 9 }, (_, index) => remark(index + 1)),
  ];
  const before = { ...COMPILE_WORK };
  const response = compileChain(
    { acknowledgement, base, chain, tip: customization.serializeRelease(tip) },
    IN_PROCESS,
  );
  const spent = Object.fromEntries(
    Object.entries(COMPILE_WORK).map(([key, value]) => [
      key,
      value - before[key as keyof typeof before],
    ]),
  ) as typeof before;
  assert.equal(
    response.status,
    'compiled',
    JSON.stringify(response).slice(0, 600),
  );
  if (response.status !== 'compiled') return;
  const steps = chain.length;
  // The normalized bytes of every step's release: the size of the package
  // each step compiled.
  const packageCharacters = response.steps.reduce(
    (sum, step) =>
      sum +
      customization.parseSerializedRelease(step.release)
        .normalizedDefinitionBytes.byteLength,
    0,
  );
  const message = JSON.stringify({ spent, steps, packageCharacters });
  assert.equal(spent.compiles, steps, message);
  // One normalization of the applied package and one of its canonical
  // authored projection (the derivation check) per step; one parse of the
  // parent the request starts from.
  assert.ok(spent.normalizations <= 2 * steps + 1, message);
  assert.ok(spent.derivationChecks <= steps + 1, message);
  assert.ok(spent.normalizedParses <= steps + 1, message);
  // About eight package-sized canonical texts per step (measured 8.0); a new
  // or repeated whole-package pass adds one per step and fails this.
  assert.ok(spent.canonicalCharacters <= 8.5 * packageCharacters, message);
});

test('COMPILE-PERF-3: the derivation check may skip measuring the projection, whose canonical text is never longer than the package text', () => {
  // The lemma the skipped walk rests on, on the packages of a real chain.
  const fixture = JSON.parse(
    readFileSync(
      resolve(
        'test/fixtures/compile-perf/combined-rental-distribution.chain.json',
      ),
      'utf8',
    ),
  ) as { chain: unknown[] };
  const chain = fixture.chain.map(patch);
  const applier = customization.createChainApplier();
  for (let length = 1; length <= chain.length; length += 1) {
    const result = customization.applyCustomizationPatches(
      base,
      chain.slice(0, length),
      undefined,
      true,
      undefined,
      applier,
    );
    assert.equal(result.status, 'applied', `prefix ${String(length)}`);
    if (result.status !== 'applied' || length % 6 !== 0) continue;
    const normalized = normalizeApplicationPackage(result.authored);
    const text = canonicalizeNormalized(normalized);
    const projected = canonicalize(canonicalAuthoredProjection(normalized));
    assert.ok(
      Buffer.byteLength(projected) <= Buffer.byteLength(text),
      `prefix ${String(length)}: ${String(projected.length)} > ${String(text.length)}`,
    );
  }
});

test('COMPILE-PERF-3: no change object is altered by a request, continued or replayed (review item 2)', () => {
  // The continued path works on a copy of the kept package; a full replay
  // builds from the base and may share change objects with the package it
  // builds. Either way no apply may write into a change.
  const fixture = JSON.parse(
    readFileSync(
      resolve(
        'test/fixtures/compile-perf/combined-rental-distribution.chain.json',
      ),
      'utf8',
    ),
  ) as { chain: unknown[] };
  const chain = fixture.chain.slice(0, 24).map(patch);
  const before = serialize(chain);
  const applier = customization.createChainApplier();
  for (let length = 1; length <= chain.length; length += 1) {
    customization.applyCustomizationPatches(
      base,
      chain.slice(0, length),
      undefined,
      true,
      undefined,
      applier,
    );
    customization.applyCustomizationPatches(
      base,
      chain.slice(0, length),
      undefined,
      true,
    );
  }
  assert.equal(applier.work.fullReplays, 1);
  assert.equal(Buffer.compare(serialize(chain), before), 0);
});
