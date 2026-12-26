/** LINES-MOVE-1: the change that adds the button, for tests with and without a
 * database. */
import {
  draftLineMove,
  lineMoveTargets,
} from '../../packages/customization/src/line-move-draft.js';
import type { Json } from './proof-names.js';
import { normalized } from './three-in-one-setup.js';

/** The change that adds the button, drafted as its form does; by default in
 * every stage in which the lines can be edited. */
export const moveChange = (
  authored: unknown,
  record: string,
  lines: string,
  stages?: readonly string[],
) => {
  const targets = lineMoveTargets(normalized(authored as Json));
  const one = targets.find((t) => t.entity === record && t.lines === lines);
  if (!one) throw new Error(`no lines to move on ${record}`);
  return draftLineMove(targets, 'Move chosen lines', {
    lines,
    whenStates: one.stages
      .map(({ id }) => id)
      .filter((id) => !stages || stages.some((s) => id.endsWith(`_${s}`))),
  });
};
