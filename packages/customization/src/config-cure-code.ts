/**
 * CONFIG-2 (proof, reachable from tests alone): what can be cured in what a
 * company's program STATES (`code-ring.ts`), without a look into the program
 * and without a change of it: a no it can give and never named, and a help
 * that names a field which is gone. Who may go on without it is never filled
 * in here, for that gives a right; and what it answers only its author knows.
 */
import {
  codeRingProblem,
  type CodeRing,
  type StatedRefusal,
} from '../../canonical-model/src/code-ring.js';
import type { LogicBlockDefinition } from '../../canonical-model/src/logic-block.js';

type Program = Pick<
  LogicBlockDefinition,
  'label' | 'inputs' | 'outputs' | 'uses'
>;
export interface StatedCure {
  readonly ring: CodeRing;
  /** One plain sentence for each thing that is stated now. */
  readonly says: readonly string[];
}

export function cureStatement(
  block: Program,
  ring: CodeRing,
  /** Fields that are there and active. */
  there: ReadonlySet<string>,
): StatedCure | null {
  const uses = block.uses ?? [];
  const reads = [
    ...new Set(
      uses.flatMap(({ inputs }) => inputs.map(({ fieldId }) => fieldId)),
    ),
  ].filter((id) => there.has(id));
  if (!reads.length) return null;
  const says: string[] = [];
  const refuses = ring.refuses.map((one): StatedRefusal => {
    if (one.helps.kind !== 'change') return one;
    const left = one.helps.fieldIds.filter((id) => there.has(id));
    if (left.length === one.helps.fieldIds.length) return one;
    says.push(
      `“${one.says}” no longer names a box that is gone as what helps.`,
    );
    return {
      ...one,
      helps: { kind: 'change', fieldIds: left.length ? left : reads },
    };
  });
  // A guard is a no of its own where no output names the reason.
  if (!ring.reasonPort)
    for (const { port, message } of uses.flatMap(({ guards }) => guards)) {
      if (refuses.some(({ reason }) => reason === port)) continue;
      says.push(
        `“${block.label}” states that it may say “${message}”, and that a change of what it reads may help.`,
      );
      refuses.push({
        reason: port,
        says: message,
        helps: { kind: 'change', fieldIds: reads },
      });
    }
  const cured = { ...ring, refuses };
  return says.length && codeRingProblem(block, cured) === null
    ? { ring: cured, says }
    : null;
}
