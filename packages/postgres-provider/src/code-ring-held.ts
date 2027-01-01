/**
 * RING-1: a program held to what it states (`code-ring.ts`), at every run.
 * Whatever it does inside, one of four things comes out: a stated answer; a
 * stated no, with what helps; something it was caught at; or the server had no
 * place, and nobody blames the program. After the middle two nothing is saved,
 * and the owner takes the program off or mends it.
 *
 * The one place that runs a program at a save (`logic-block-binding.ts`) asks
 * this file. It is handed values and gives words; it reaches nothing.
 */
import {
  isStated,
  reasonIsAnswer,
  RING_CATCHES,
  type CodeRing,
  type LogicBlockDefinition,
  type LogicBlockUse,
  type RingCatch,
  type StatedRefusal,
} from '@north-star/canonical-model';

import type {
  LogicBlockEvaluation,
  LogicBlockRefusalCode,
} from './logic-block-runtime.js';

export type RingOutcome =
  | {
      readonly kind: 'answered';
      readonly values: Readonly<Record<string, unknown>>;
    }
  | { readonly kind: 'saidNo'; readonly refusal: StatedRefusal }
  | {
      readonly kind: 'caught';
      readonly at: RingCatch;
      /** The output it was caught at. */
      readonly port?: string;
    }
  | { readonly kind: 'busy' };

const CAUGHT: Readonly<Record<LogicBlockRefusalCode, RingCatch | 'busy'>> = {
  LOGIC_BLOCK_BUSY: 'busy',
  LOGIC_BLOCK_NOT_STARTED: 'busy',
  LOGIC_BLOCK_NO_ROOM: 'busy',
  LOGIC_BLOCK_COMPILE_REFUSED: 'failed',
  LOGIC_BLOCK_INPUT_INVALID: 'valueUnreadable',
  LOGIC_BLOCK_EXECUTION_FAILED: 'failed',
  LOGIC_BLOCK_OUTPUT_INVALID: 'otherShape',
  LOGIC_BLOCK_OUTPUT_TOO_LARGE: 'otherShape',
  LOGIC_BLOCK_LIMIT_EXCEEDED: 'tookTooLong',
  LOGIC_BLOCK_NONDETERMINISTIC: 'twoAnswers',
};

/** What came out of one run, read against what the program states. */
export function heldToItsRing(
  block: Pick<LogicBlockDefinition, 'outputs'>,
  use: Pick<LogicBlockUse, 'guards' | 'sets'>,
  ring: CodeRing,
  evaluation: LogicBlockEvaluation,
): RingOutcome {
  if (evaluation.status === 'refused') {
    const at = CAUGHT[evaluation.code];
    return at === 'busy' ? { kind: 'busy' } : { kind: 'caught', at };
  }
  const { values } = evaluation;
  if (ring.reasonPort && reasonIsAnswer(ring, [use]))
    return { kind: 'caught', at: 'outsideItsList', port: ring.reasonPort };
  const said = ring.reasonPort
    ? String(values[ring.reasonPort] ?? '')
    : (use.guards.find(({ port }) => values[port] !== true)?.port ?? '');
  if (said) {
    const refusal = ring.refuses.find((one) => one.reason === said);
    return refusal
      ? { kind: 'saidNo', refusal }
      : { kind: 'caught', at: 'reasonNotStated' };
  }
  // A no by a yes-or-no answer beside an empty reason: nobody would know why.
  if (use.guards.some(({ port }) => values[port] !== true))
    return { kind: 'caught', at: 'noWithoutReason' };
  for (const { key, type } of block.outputs) {
    if (key === ring.reasonPort || type === 'rows' || type === 'picture')
      continue;
    const answer = ring.answers[key];
    if (!answer || !isStated(answer, values[key]))
      return { kind: 'caught', at: 'outsideItsList', port: key };
  }
  return { kind: 'answered', values };
}

/** A matching example must also give an answer or refusal allowed on each
 * use. A stated refusal is a valid example even when no field is filled. */
export function exampleRingProblem(
  block: LogicBlockDefinition,
  values: Readonly<Record<string, unknown>>,
) {
  if (!block.ring) return null;
  for (const use of block.uses ?? []) {
    const held = heldToItsRing(block, use, block.ring, {
      status: 'evaluated',
      values,
    });
    if (held.kind === 'caught')
      return {
        code: 'LOGIC_BLOCK_OUTPUT_INVALID' as const,
        message: `“${block.label}” ${RING_CATCHES[held.at]}. Change the calculation or what it states.`,
      };
  }
  return null;
}

/** Who can take a program off, and where. */
const mend = (label: string) =>
  `Nothing was saved. The owner can mend “${label}” or take it off: in Customize, under “Your calculations and queries”.`;

/** What a person reads of what a program was caught at. Labels of the design
 * alone: what the program gave, or wrote as its reason, is never repeated. */
export const caughtWords = (
  block: Pick<LogicBlockDefinition, 'label' | 'outputs'>,
  at: RingCatch,
  port?: string,
): string => {
  const output = block.outputs.find(({ key }) => key === port)?.label;
  return `“${block.label}” ${RING_CATCHES[at]}${output ? `, for “${output}”` : ''}. ${mend(block.label)}`;
};

/** A box that a program has to have, and that is empty. */
export const neededWords = (
  block: Pick<LogicBlockDefinition, 'label'>,
  box: string,
  type: string | undefined,
): string =>
  `“${box}” has to be filled in, because “${block.label}” needs it. Fill it in on the form${type ? ` of “${type}”` : ''}, then save again. Nothing was saved.`;

export const BUSY_WORDS =
  'Too many calculations are running right now. Nothing was saved. Try again.';
