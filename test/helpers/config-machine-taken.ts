/**
 * CHECK-MACHINE-1: a made-up world as Customize takes it, without a database.
 */
import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { hireBase, type Row } from './company-rule-fixture.js';
import {
  changesOf,
  standing,
  type Part,
  type World,
} from './config-machine-make.js';

/** The design with this world in it, or the part that Customize refuses. */
export function put(
  world: World,
  tag: string,
  base: Row = hireBase(),
): { readonly design: Row } | { readonly refused: Part; readonly why: string } {
  const all = changesOf(world, tag);
  const sent = (from: Row, changes: readonly Row[]) => {
    try {
      return applyCustomizationPatches(
        from,
        changes as unknown as CustomizationPatch[],
      );
    } catch (error) {
      // Some changes are not refused in words: Customize stops over them.
      return { status: 'threw', why: (error as Error).message } as const;
    }
  };
  const applied = sent(
    base,
    all.flatMap(({ changes }) => changes),
  );
  if (applied.status === 'applied') return { design: applied.authored as Row };
  // Which one it was: one part after another.
  let design = base;
  for (const { part, changes } of all) {
    const one = sent(design, changes);
    if (one.status !== 'applied')
      return { refused: part, why: JSON.stringify(one).slice(0, 300) };
    design = one.authored as Row;
  }
  return { design };
}
const kindOf = (part: Part) =>
  `${part.part}${part.part === 'waits' ? ` ${part.asks.ask}` : part.part === 'check' ? ` ${part.test.test}` : part.part === 'step' ? ` ${part.does.does}` : ''}`;
/** What Customize takes of a world: a part that it refuses is left out, and
 * what stands on that part too. */
export function taken(
  world: World,
  tag: string,
): { readonly world: World; readonly design: Row; readonly refused: string[] } {
  const refused: string[] = [];
  for (let left = world; ;) {
    const made = put(left, tag);
    if ('design' in made) return { world: left, design: made.design, refused };
    refused.push(kindOf(made.refused));
    left = standing({
      ...left,
      parts: left.parts.filter((one) => one !== made.refused),
    });
  }
}
