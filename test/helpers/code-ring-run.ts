/**
 * SETUP-CHECK-1: a program held to what it states (`code-ring.ts`), at every
 * run. Whatever it does inside, one of four things comes out: a stated answer; a
 * stated no, with what helps; something it was caught at; or the server had no
 * place, and nobody blames the program. After the middle two nothing is saved,
 * and the owner takes the program off or mends it.
 *
 * It stands among the tests until the piece RING makes it a part of
 * `applyLogicBlockUses`, the one place that runs a program at a save
 * (`logic-block-authority.test.ts` refuses a second one).
 */
import {
  isStated,
  RING_CATCHES,
  type CodeRing,
  type RingCatch,
  type StatedRefusal,
} from '../../packages/canonical-model/src/code-ring.js';
import {
  applyLogicBlockUses,
  LogicBlockUseRefusal,
  type LogicBlockBound,
} from '../../packages/postgres-provider/src/logic-block-binding.js';
import type {
  LogicBlockEvaluation,
  LogicBlockRefusalCode,
} from '../../packages/postgres-provider/src/logic-block-runtime.js';

export type RingOutcome =
  | {
      readonly kind: 'answered';
      readonly values: Readonly<Record<string, unknown>>;
    }
  | { readonly kind: 'saidNo'; readonly refusal: StatedRefusal }
  | { readonly kind: 'caught'; readonly at: RingCatch }
  | { readonly kind: 'busy' };

const CAUGHT: Readonly<Record<LogicBlockRefusalCode, RingCatch | 'busy'>> = {
  LOGIC_BLOCK_BUSY: 'busy',
  LOGIC_BLOCK_NOT_STARTED: 'busy',
  LOGIC_BLOCK_NO_ROOM: 'busy',
  LOGIC_BLOCK_COMPILE_REFUSED: 'failed',
  LOGIC_BLOCK_INPUT_INVALID: 'valueMissing',
  LOGIC_BLOCK_EXECUTION_FAILED: 'failed',
  LOGIC_BLOCK_OUTPUT_INVALID: 'otherShape',
  LOGIC_BLOCK_OUTPUT_TOO_LARGE: 'otherShape',
  LOGIC_BLOCK_LIMIT_EXCEEDED: 'tookTooLong',
  LOGIC_BLOCK_NONDETERMINISTIC: 'twoAnswers',
};

/** What came out of one run, read against what the program states. */
export function heldToItsRing(
  { block, use, fields }: LogicBlockBound,
  ring: CodeRing,
  evaluation: LogicBlockEvaluation,
): RingOutcome {
  if (evaluation.status === 'refused') {
    const at = CAUGHT[evaluation.code];
    return at === 'busy' ? { kind: 'busy' } : { kind: 'caught', at };
  }
  const { values } = evaluation;
  const reason = ring.reasonPort
    ? String(values[ring.reasonPort] ?? '')
    : (use.guards.find(({ port }) => values[port] !== true)?.port ?? '');
  // A no by a yes-or-no answer beside an empty reason: nobody would know why.
  if (
    !reason &&
    use.guards.some(
      ({ port }) => port !== ring.reasonPort && values[port] !== true,
    )
  )
    return { kind: 'caught', at: 'noWithoutReason' };
  if (reason) {
    const refusal = ring.refuses.find((one) => one.reason === reason);
    return refusal
      ? { kind: 'saidNo', refusal }
      : { kind: 'caught', at: 'reasonNotStated' };
  }
  for (const { port, fieldId } of use.sets)
    if (
      fields.get(fieldId)?.presence === 'required' &&
      (values[port] === '' || values[port] === null)
    )
      return { kind: 'caught', at: 'emptiesAMust' };
  for (const { key } of block.outputs)
    if (
      key !== ring.reasonPort &&
      !(ring.answers[key] && isStated(ring.answers[key], values[key]))
    )
      return { kind: 'caught', at: 'outsideItsList' };
  return { kind: 'answered', values };
}

/** A press that stops at a program. */
export class RingStop extends Error {
  override readonly name = 'RingStop';
  constructor(
    readonly outcome: Extract<RingOutcome, { kind: 'saidNo' | 'caught' }>,
    readonly label: string,
  ) {
    super(
      outcome.kind === 'saidNo'
        ? outcome.refusal.says
        : `“${label}” ${RING_CATCHES[outcome.at]}. Nothing was saved. The owner can take it off or mend it.`,
    );
  }
}

/**
 * A save with every program held to its ring. What the programs answer goes
 * through `applyLogicBlockUses`, unchanged: every value is checked against its
 * field there as before.
 */
export async function applyInRing(
  input: Omit<Parameters<typeof applyLogicBlockUses>[0], 'bound'> & {
    readonly bound: readonly LogicBlockBound[];
    readonly rings: ReadonlyMap<string, CodeRing>;
  },
): Promise<Readonly<Record<string, string | boolean>>> {
  const { bound, rings, ...save } = input;
  let values = { ...save.values };
  let added: Record<string, string | boolean> = {};
  for (const one of bound) {
    const { block } = one;
    const ring = rings.get(block.logicBlockId);
    if (!ring) throw new Error(`${block.logicBlockId} has no ring`);
    let outcome: RingOutcome | undefined;
    try {
      const own = await applyLogicBlockUses({
        ...save,
        values,
        bound: [one],
        evaluate: async (asked, readable) => {
          const evaluation = await save.evaluate(asked, readable);
          outcome = heldToItsRing(one, ring, evaluation);
          return evaluation;
        },
      });
      if (!outcome || outcome.kind === 'answered') {
        added = { ...added, ...own };
        values = { ...values, ...own };
        continue;
      }
    } catch (error) {
      if (!(error instanceof LogicBlockUseRefusal)) throw error;
      // It stopped before the program ran, or at a value no field takes.
      outcome =
        outcome && outcome.kind !== 'answered'
          ? outcome
          : {
              kind: 'caught',
              at: outcome
                ? 'otherShape'
                : error.fieldId && one.fields.has(error.fieldId)
                  ? 'valueMissing'
                  : 'asksForWhatIsGone',
            };
    }
    if (outcome.kind === 'busy')
      throw new LogicBlockUseRefusal(
        'MODULE_LOGIC_BLOCK_REFUSED',
        'Too many calculations are running right now. Try again.',
        null,
      );
    throw new RingStop(outcome, block.label);
  }
  return added;
}
