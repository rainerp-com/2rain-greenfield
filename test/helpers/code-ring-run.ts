/**
 * CONFIG-1 (proof, reachable from tests alone): a program held to what it
 * states (`code-ring.ts`), at every run. Whatever it does inside, one of four
 * things comes out: a stated answer; a stated no, with what helps; something it
 * was caught at; or the server had no place, and nobody blames the program.
 * After each of the middle two, somebody who may can go on without it.
 *
 * The walls of the isolate stay what they are: this only reads what came out.
 * It stands among the tests: in a build it becomes a part of
 * `applyLogicBlockUses`, the one place that runs a program at a save, and no
 * second one beside it (`logic-block-authority.test.ts`).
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

/** A press that stops at a program, with the ways on for the person. */
export class RingStop extends Error {
  override readonly name = 'RingStop';
  constructor(
    readonly outcome: Extract<RingOutcome, { kind: 'saidNo' | 'caught' }>,
    readonly label: string,
    /** Whoever holds this right can press “go on without it”. */
    readonly without: string,
  ) {
    super(
      outcome.kind === 'saidNo'
        ? outcome.refusal.says
        : `“${label}” ${RING_CATCHES[outcome.at]}. Nothing was saved. Somebody who may can go on without it.`,
    );
  }
}

export interface InRing {
  readonly added: Readonly<Record<string, string | boolean>>;
  /** The programs somebody went on without, and why: it belongs in the
   * record's history. */
  readonly without: readonly {
    readonly logicBlockId: string;
    readonly why: string;
  }[];
}

/**
 * A save with every program held to its ring. `goOnWithout`: the rights of the
 * person who pressed “go on without it”; nobody goes on by accident. What the
 * programs answer goes through `applyLogicBlockUses`, unchanged: every value is
 * checked against its field there as before.
 */
export async function applyInRing(
  input: Omit<Parameters<typeof applyLogicBlockUses>[0], 'bound'> & {
    readonly bound: readonly LogicBlockBound[];
    readonly rings: ReadonlyMap<string, CodeRing>;
    readonly goOnWithout?: ReadonlySet<string>;
  },
): Promise<InRing> {
  const { bound, rings, goOnWithout, ...save } = input;
  let values = { ...save.values };
  let added: Record<string, string | boolean> = {};
  const without: { logicBlockId: string; why: string }[] = [];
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
    const stop = new RingStop(outcome, block.label, ring.without.permissionId);
    if (!goOnWithout?.has(ring.without.permissionId)) throw stop;
    without.push({ logicBlockId: block.logicBlockId, why: stop.message });
  }
  return { added, without };
}
