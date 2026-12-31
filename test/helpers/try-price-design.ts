/**
 * OUTSIDE-1-B2: the design half of `try-price-world.ts`: pages that ask what a
 * time comes to, and a made-up engine that says more than it may. It starts no
 * database, so a unit test may use it.
 */
import type { EngineSourceProvider } from '../../packages/canonical-model/src/engine-sources.js';
import { timeQuestionId } from '../../packages/canonical-model/src/time-price-question.js';
import type { EngineSourceReader } from '../../packages/postgres-provider/src/engine-source-reads.js';
import type { DesignChange } from './hire-design.js';

const N = 'northstar.app:';
export const questionOf = (type: { readonly local: string }) =>
  type.local === 'babbler'
    ? BABBLER
    : timeQuestionId(`${N}entity.${type.local}`);

/** A question of amounts that no engine of ours has, and what it says for each
 * line, by its number where it is a function: also what it must not. */
export const BABBLER = 'example.babbler:question.amount';
export const BABBLES = '4711 of Secret Customer Ltd';
export const babblerSays: { line: unknown } = { line: null };
export const babbler: EngineSourceProvider & EngineSourceReader = {
  provider: 'example.babbler',
  questions: (revision) => {
    const minute = { type: 'minute', required: true, starts: 'empty' } as const;
    const [query] = (revision as { queries: { queryId: string }[] }).queries;
    return [
      {
        questionId: BABBLER,
        label: 'What it is worth',
        about: 'It is made up.',
        given: {
          once: [],
          each: {
            id: 'lines',
            label: 'Lines',
            type: 'lines',
            most: 3,
            asks: [
              { id: 'from', label: 'From', ...minute },
              { id: 'until', label: 'Until', ...minute },
            ],
          },
        },
        amount: {
          beside: 'made up',
          whys: { not: 'It is not.' },
          also: { so: 'It is so.' },
        },
        rests: { queryIds: [], readQueryIds: [query!.queryId], fieldIds: [] },
      },
    ];
  },
  answer: (_at, _question, { lines }) =>
    Promise.resolve({
      lines: lines.map(
        (_, at) =>
          (typeof babblerSays.line === 'function'
            ? (babblerSays.line as (at: number) => unknown)(at)
            : babblerSays.line) as never,
      ),
    }),
};
export const SAYS = { yes: 'Yes', no: 'No', unsure: 'Ring the yard' };
/** Pages of four questions each, for every role there is. */
export const pagesThatAsk = (
  types: readonly { readonly local: string }[],
  most = 9,
): DesignChange[] =>
  Array.from({ length: Math.ceil(types.length / 4) }, (_, at) => {
    const some = types.slice(at * 4, at * 4 + 4);
    return (authored: Record<string, unknown>) =>
      ({
        kind: 'declareFirstPage',
        title: `Counter ${String(at + 1)}`,
        roles: (authored.staffRoles as { roleKey: string }[]).map(
          ({ roleKey }) => roleKey,
        ),
        menu: 'top',
        asks: some.map((type) => ({
          question: questionOf(type),
          ...SAYS,
          most,
        })),
        parts: some.map((_, k) => `question ${String(k + 1)}`),
      }) as never;
  });
