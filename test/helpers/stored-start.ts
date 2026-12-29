/**
 * WRITTEN-AT-APPLY-1: a change applied to the stored design of the changes
 * before it, beside the same change applied to all of them made again.
 */
import assert from 'node:assert/strict';

import {
  canonicalize,
  canonicalizeNormalized,
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  authoredOfStored,
  createChainApplier,
  CustomizationPatchSchema,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';

type Json = Readonly<Record<string, unknown>>;

export const recordedChanges = (chain: readonly unknown[]) =>
  chain.map((change) => CustomizationPatchSchema.parse(change));

export const storedBytes = (
  definition: VersionedNormalizedApplicationPackage,
): Uint8Array => new TextEncoder().encode(canonicalizeNormalized(definition));

/** Bound and normalized below; the header reads are asked at a save. */
const unasked = () => ({ status: 'bound' }) as never;

function applied(
  result: ReturnType<
    typeof applyCustomizationPatches | typeof replayCustomizationPatches
  >,
) {
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return {
    definition: normalizeApplicationPackage(result.authored),
    // The compiler reads them by permission, never by place.
    bindings: result.permissionBindings
      .map((binding) => canonicalize(binding as never))
      .sort(),
  };
}

/** The last of `chain`, applied to the stored design of the ones before it. */
export function appliedToStored(
  parent: VersionedNormalizedApplicationPackage,
  chain: readonly CustomizationPatch[],
) {
  return applyCustomizationPatches(
    authoredOfStored(storedBytes(parent)),
    chain,
    undefined,
    true,
    unasked,
    undefined,
    undefined,
    true,
    chain.length - 1,
  );
}

/**
 * Every step of `chain`, both ways: the same design and the same rights. And
 * the whole of it as a platform upgrade makes it, which is another function.
 */
export function assertSameBothWays(
  name: string,
  source: Json,
  chain: readonly CustomizationPatch[],
): number {
  const applier = createChainApplier();
  let parent = normalizeApplicationPackage(source);
  for (let length = 1; length <= chain.length; length += 1) {
    const changes = chain.slice(0, length);
    const replayed = applied(
      applyCustomizationPatches(
        source,
        changes,
        undefined,
        true,
        unasked,
        applier,
        undefined,
        true,
      ),
    );
    const stored = applied(appliedToStored(parent, changes));
    const step = `${name}, change ${String(length)} (${changes.at(-1)!.kind})`;
    assert.ok(
      canonicalizeNormalized(stored.definition) ===
        canonicalizeNormalized(replayed.definition),
      `${step}: another design from the stored release than from the chain`,
    );
    assert.deepEqual(stored.bindings, replayed.bindings, step);
    parent = replayed.definition;
  }
  const upgraded = applied(replayCustomizationPatches(source, chain));
  assert.ok(
    canonicalizeNormalized(upgraded.definition) ===
      canonicalizeNormalized(parent),
    `${name}: another design from a platform upgrade than from the chain`,
  );
  return chain.length;
}

/**
 * BUILT-IN-OUT-1: of a chain that was recorded when the application still had
 * orders and bills of its own, the changes that the application as it ships
 * takes, each on top of those before it. Whoever asks says how many there are.
 */
export function takenBy(
  source: Json,
  chain: readonly CustomizationPatch[],
): readonly CustomizationPatch[] {
  const applier = createChainApplier();
  const taken: CustomizationPatch[] = [];
  for (const change of chain) {
    const { status } = applyCustomizationPatches(
      source,
      [...taken, change],
      undefined,
      true,
      unasked,
      applier,
      undefined,
      true,
    );
    if (status === 'applied') taken.push(change);
  }
  return taken;
}
