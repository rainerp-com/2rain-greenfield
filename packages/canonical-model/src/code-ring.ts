/**
 * SETUP-CHECK-1: the ring around a company's own code. Nobody can say by reading
 * what any program will do, so nobody tries. The program STATES what it may
 * answer and every way it may refuse, each with what helps then, and the
 * platform holds it to that at every run. When it breaks, runs too long or does
 * what it never stated, the save is refused, and the owner takes the program
 * off or mends it: nobody “goes on without it” (PLAN.md, FAULTS).
 *
 * So the check of a design never asks what stands inside. It asks whether every
 * stated answer can be saved, and whether the record can still be made when the
 * program is off. A help is only a hint: whether it helps is up to the program.
 */
import type { LogicBlockDefinition } from './logic-block.js';

type Port = Extract<
  LogicBlockDefinition['outputs'][number],
  { readonly key: string }
>;

/** What one output may be. A closed list, or bounds, or yes and no. */
export type StatedAnswer =
  | { readonly kind: 'oneOf'; readonly values: readonly string[] }
  | {
      readonly kind: 'between';
      readonly least: number;
      readonly most: number;
      /** So many of its last digits stand behind the point in the box. */
      readonly places?: number;
    }
  | { readonly kind: 'yesNo' };

/** What helps when it says no. */
export type StatedHelp =
  /** Change or fill in one of these fields, which the program reads. */
  | { readonly kind: 'change'; readonly fieldIds: readonly string[] }
  /** Do this act first. */
  | { readonly kind: 'act'; readonly actId: string };
export interface StatedRefusal {
  /** The yes-or-no answer whose “no” it is, or what the program calls it. */
  readonly reason: string;
  /** What the person reads. */
  readonly says: string;
  readonly helps: StatedHelp;
}

export interface CodeRing {
  readonly logicBlockId: string;
  /** For each output, all it may be. */
  readonly answers: Readonly<Record<string, StatedAnswer>>;
  readonly refuses: readonly StatedRefusal[];
  /** The text output that names the reason of a no; '' is no refusal. Without
   * one each guard of the use is a reason of its own. */
  readonly reasonPort?: string;
}

/** What the platform caught a program at, instead of taking its answer. */
export const RING_CATCHES = Object.freeze({
  tookTooLong: 'took longer than allowed and was stopped',
  failed: 'stopped with an error',
  twoAnswers: 'gave two answers for the same values',
  otherShape: 'gave something other than the answers it declares',
  outsideItsList: 'gave an answer that is not in its list',
  emptiesAMust: 'left a value empty that has to be filled in',
  reasonNotStated: 'refused for a reason it never stated',
  noWithoutReason: 'said no and left the place for its reason empty',
  asksForWhatIsGone: 'asks for a value that this record does not have',
  valueMissing: 'asks for a value that is empty here',
});
export type RingCatch = keyof typeof RING_CATCHES;

const portsOf = (block: Pick<LogicBlockDefinition, 'outputs'>) =>
  block.outputs as readonly Port[];

/**
 * Why a ring is no ring around this program, or null: every output has its
 * answers, every no its help, and what is said to help can change what the
 * program sees. A program gives the same answer to the same values, so a change
 * of a field it does not read never helps.
 */
export function codeRingProblem(
  block: Pick<LogicBlockDefinition, 'label' | 'inputs' | 'outputs' | 'uses'>,
  ring: CodeRing,
): string | null {
  const name = `“${block.label}”`;
  for (const { key, type } of portsOf(block)) {
    if (key === ring.reasonPort) continue;
    const answer = ring.answers[key];
    if (!answer) return `${name} does not state what “${key}” may be.`;
    const fits =
      answer.kind === 'yesNo'
        ? type === 'boolean'
        : answer.kind === 'between'
          ? type === 'integer' && answer.least <= answer.most
          : type === 'text' && answer.values.length > 0;
    if (!fits)
      return `${name} states an answer for “${key}” that it cannot be.`;
  }
  const uses = block.uses ?? [];
  const reads = new Set(
    uses.flatMap(({ inputs }) => inputs.map(({ fieldId }) => fieldId)),
  );
  const reasons = ring.refuses.map(({ reason }) => reason);
  if (new Set(reasons).size !== reasons.length)
    return `${name} states a reason twice.`;
  if (!ring.reasonPort) {
    const guard = uses
      .flatMap(({ guards }) => guards)
      .find(({ port }) => !reasons.includes(port));
    if (guard)
      return `${name} can refuse by “${guard.port}” and does not state it.`;
  }
  for (const { reason, helps } of ring.refuses)
    if (
      helps.kind === 'change' &&
      !helps.fieldIds.some((fieldId) => reads.has(fieldId))
    )
      return `${name} says that a change helps against “${reason}”, and it reads none of those fields: its answer would stay the same.`;
  return null;
}

/** Whether an answer is one that was stated. */
export function isStated(answer: StatedAnswer, value: unknown): boolean {
  switch (answer.kind) {
    case 'yesNo':
      return typeof value === 'boolean';
    case 'between':
      return (
        typeof value === 'number' &&
        value >= answer.least &&
        value <= answer.most
      );
    case 'oneOf':
      return typeof value === 'string' && answer.values.includes(value);
  }
}
