/**
 * FIRST-GUESS-1: a model that answers from a script and keeps what it was
 * asked. No service is called.
 */
import type { GuessModel } from '../../packages/postgres-provider/src/first-guess.js';

export interface AskedGuess {
  readonly system: string;
  readonly lists: Readonly<
    Record<string, { readonly name: string; readonly entries: string[] }>
  >;
  readonly cases: readonly {
    readonly n: number;
    readonly words: Readonly<Record<string, string>>;
    readonly wants: readonly string[];
    readonly not?: Readonly<Record<string, number[]>>;
  }[];
}
/** By case: the words of an entry by the name of its list, or null. */
export type Script = (
  asked: AskedGuess['cases'][number],
  list: string,
) => string | null;

export function guessModel(script: Script) {
  const asked: AskedGuess[] = [];
  const model: GuessModel = () => ({
    next: ({ system, conversation }) => {
      const question = {
        system,
        ...(JSON.parse(conversation[0]!.text) as Omit<AskedGuess, 'system'>),
      };
      asked.push(question);
      const guesses = question.cases.flatMap((one) =>
        one.wants.flatMap((list) => {
          const { name, entries } = question.lists[list]!;
          const wanted = script(one, name);
          const entry =
            wanted === null
              ? 0
              : entries.findIndex((each) => each.includes(wanted)) + 1;
          return entry
            ? [{ n: one.n, list, entry, why: `it says ${wanted!}` }]
            : [];
        }),
      );
      return Promise.resolve({ text: JSON.stringify({ guesses }) });
    },
  });
  return { model, asked };
}
