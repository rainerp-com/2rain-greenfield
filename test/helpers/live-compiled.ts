/**
 * CHANGE-1: every kind of change ended on a live design through the compiler:
 * the release without it is taken on top of the live one, saved values and all.
 */
import { randomUUID } from 'node:crypto';

import {
  canonicalizeNormalized,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  authoredOfStored,
  compileCustomizationCandidate,
  CustomizationPatchSchema,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { withLiveEdits } from '../../packages/customization/src/live-change.js';
import { acknowledgement, sandbox, tip } from './left-out.js';
import type { Case, Json } from './live-table.js';

/** What the compiler says to a design without it: `ends`, or its words. */
export function endedInCompiler(
  { source, prefix, change }: Case,
  /** Changes that are live behind the one that ends. */
  behind: readonly unknown[] = [],
): string {
  const chain = [...prefix, change, ...behind].map((one) =>
    CustomizationPatchSchema.parse(one),
  );
  const at = prefix.length;
  const patchIds = chain.map(() => randomUUID() as string);
  const origins = chain.map((_, index) => ({
    patchId: patchIds[index]!,
    differentBase: true,
    ...(index === 0 && { parent: source }),
  }));
  type Compile = Parameters<typeof compileCustomizationCandidate>[0];
  const compile = (input: Omit<Compile, 'acknowledgement' | 'sandbox'>) => {
    const result = compileCustomizationCandidate({
      acknowledgement,
      sandbox,
      ...input,
    });
    return result.status === 'compiled'
      ? result
      : `${'message' in result ? result.message : result.status} ${JSON.stringify('diagnostics' in result ? result.diagnostics : result).slice(0, 700)}`;
  };
  // The live design, made in one go as every other test of all kinds does.
  const live = compile({
    base: source,
    chain,
    origins,
    parent: tip,
    upgradeReplay: true,
  });
  if (typeof live === 'string') return `the case itself: ${live}`;
  const design = (length: number): Json => {
    if (!length) return source;
    const made = applyCustomizationPatches(source, chain.slice(0, length));
    if (made.status !== 'applied') throw new Error(JSON.stringify(made));
    return made.authored;
  };
  const stored = (one: Json) =>
    authoredOfStored(
      new TextEncoder().encode(
        canonicalizeNormalized(normalizeApplicationPackage(one)),
      ),
    );
  const ends = withLiveEdits(
    { kind: 'declareLiveChange', of: patchIds[at]! },
    {
      before: stored(design(at)),
      after: stored(design(at + 1)),
      live: authoredOfStored(live.normalizedDefinitionBytes),
      change: chain[at]!,
      history: chain.slice(0, at),
    },
  );
  if (typeof ends === 'string') return ends;
  const made = compile({
    base: 'tip',
    chain: [...chain, ends as CustomizationPatch],
    parent: live,
  });
  return typeof made === 'string' ? made : 'ends';
}
