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
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import * as customization from '../../packages/customization/src/index.js';

type Json = Record<string, unknown>;
const NS = 'northstar.app';
const authoredPath = resolve('apps/web/release/app.authored.json');
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Json;
const tip = parseCompiledApplication(
  JSON.parse(
    readFileSync(resolve('apps/web/release/app.compiled.json'), 'utf8'),
  ) as unknown,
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
