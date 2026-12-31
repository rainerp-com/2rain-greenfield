import assert from 'node:assert/strict';
import type {
  StepAnswer,
  StepPress,
} from '../../packages/postgres-provider/src/step-engines.js';
import type { OddWorld } from './goods-odd-world.js';

/** What a press answered, in one word or sentence. */
export function goodsOddPlain(w: Pick<OddWorld, 'pressing'>) {
  type Answers = Readonly<Record<string, string>>;
  return {
    /** The slip a press prepared. */
    slipOf: (answer: StepAnswer | null): string => {
      const made = answer?.kind === 'done' ? answer.made?.[0] : undefined;
      assert.ok(made, JSON.stringify(answer));
      return made.recordId;
    },
    refusedAs: async (press: StepPress, answers: Answers) => {
      const { seen, yes } = await w.pressing(press, answers);
      const answer = seen?.kind === 'review' ? await yes() : seen;
      return answer?.kind === 'refused' ? answer.reason : answer?.kind;
    },
    /** What is wrong with what was filled in. */
    askedOf: async (press: StepPress, answers: Answers): Promise<string> => {
      const { seen } = await w.pressing(press, answers);
      assert.equal(seen?.kind, 'ask', JSON.stringify(seen));
      return seen.problem ?? '';
    },
  };
}
