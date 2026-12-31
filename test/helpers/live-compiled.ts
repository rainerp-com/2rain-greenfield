/**
 * CHANGE-1: every kind of change ended on a live design through the compiler:
 * the release without it is taken on top of the live one, saved values and all.
 */
import { randomUUID } from 'node:crypto';

import {
  compileCustomizationCandidate,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { workOutLiveChange } from '../../packages/customization/src/live-change.js';
import { acknowledgement, sandbox, tip } from './left-out.js';
import type { Case } from './live-table.js';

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
  // An upgrade lies behind it: the changes are played again on its version.
  const ends = workOutLiveChange(
    { kind: 'declareLiveChange', of: patchIds[at]! },
    {
      chain,
      origins,
      answers: [],
      base: source,
      held: 0,
      tip: live.normalizedDefinitionBytes,
    },
  );
  if ('refused' in ends) return ends.refused;
  const made = compile({
    base: 'tip',
    chain: [...chain, ends.patch],
    parent: live,
  });
  return typeof made === 'string' ? made : 'ends';
}
