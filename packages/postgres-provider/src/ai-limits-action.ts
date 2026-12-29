/**
 * AI-BASE-1: an owner adds and lifts the limits of the AI, behind the two
 * entries of the catalogue. No operation carries that right, so THIS HALF ASKS
 * IT of the database, when the button is offered, when it is read and at the
 * yes: a person who is an owner of the business, never an AI or an automation.
 * The two functions that write ask it once more (0404).
 *
 * The page is that of a company: its record is the company the limit is for.
 */
import { CURRENCY_MINOR_UNITS_V0 } from '../../canonical-model/src/index.js';
import {
  ALL_DEEDS,
  ALL_RECORDS,
  DEED_WORDS,
  HOW_WORDS,
  LIMITED_DEEDS,
  limitSentence,
  limitWords,
  NOT_ADDED,
  WHEN_WORDS,
  type LimitWords,
} from '../../operations-agent/src/limit-words.js';
import {
  deedAmount,
  type AiLimit,
} from '../../operations-agent/src/run-rights.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { AgentLimitsOfPerson } from './agent-limits.js';
import { typeLabel } from './pick-list-read.js';
import type {
  StepAnswers,
  StepChoice,
  StepEngine,
  StepPart,
  StepRefused,
  StepThing,
} from './step-engines.js';

type LimitsOf = (
  view: RequestRuntimeView,
  companyId: string,
) => Pick<AgentLimitsOfPerson, 'list' | 'add' | 'lift' | 'mayChange'>;

const NOT_HERE: StepRefused = { kind: 'refused', reason: 'notFound' };
const NOT_THEIRS: StepRefused = { kind: 'refused', reason: 'notAllowed' };
const codeOf = (error: unknown) => (error as { code?: unknown } | null)?.code;
/** The right went away between the review and the yes. */
const orNotTheirs = (error: unknown): StepRefused => {
  if (codeOf(error) === '42501') return NOT_THEIRS;
  throw error;
};

/** The record types of the release that have a list, by the list's name. */
function recordTypes(view: RequestRuntimeView): readonly StepChoice[] {
  const { surfaces = [] } = view.projections.surface.payload as {
    readonly surfaces?: readonly {
      readonly surfaceRole?: string;
      readonly lifecycle?: string;
      readonly dataSourceQueryId?: string;
    }[];
  };
  const { queries } = view.projections.query.payload as {
    readonly queries: readonly {
      readonly queryId: string;
      readonly sourceEntityId: string;
    }[];
  };
  const listed = new Set(
    surfaces
      .filter(
        ({ surfaceRole, lifecycle }) =>
          surfaceRole === 'list' && lifecycle !== 'retired',
      )
      .map(({ dataSourceQueryId }) => dataSourceQueryId),
  );
  return [
    ...new Set(
      queries
        .filter(({ queryId }) => listed.has(queryId))
        .map(({ sourceEntityId }) => sourceEntityId),
    ),
  ]
    .map((id) => ({ id, label: typeLabel(view, id) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'en'));
}
const inWords = (words: LimitWords): StepPart => ({
  kind: 'facts',
  rows: [
    { label: 'The AI', value: words.how },
    { label: 'What', value: words.deeds },
    { label: 'On', value: words.records },
    { label: 'When', value: words.when },
    { label: 'Only above', value: words.above },
  ],
});
const ALL = 'all';
const choices = (words: Readonly<Record<string, string>>): StepChoice[] =>
  Object.entries(words).map(([id, label]) => ({ id, label }));

/** What was filled in, or what is wrong with it. */
function limitFrom(
  answers: StepAnswers,
  types: readonly StepChoice[],
): Omit<AiLimit, 'limitId'> | string {
  const { how, deeds, records, when, above, currency } = answers;
  if (how !== 'ask' && how !== 'never') return 'Choose what the AI does.';
  if (when !== 'always' && when !== 'nobodyThere') return 'Choose when.';
  const kind = LIMITED_DEEDS.find((one) => one === deeds);
  if (deeds !== ALL && !kind) return 'Choose what the limit is about.';
  if (records !== ALL && !types.some(({ id }) => id === records))
    return 'Choose which records the limit is about.';
  const amount = above ? deedAmount(currency, above) : null;
  if (above && (!amount || amount.amount <= 0n))
    return 'Give the amount as a number above 0, with its currency.';
  return {
    kinds: kind ? [kind] : 'all',
    recordTypeIds: records === ALL ? 'all' : [records!],
    how,
    when,
    above: amount,
  };
}

export function aiLimitEngines(limitsOf: LimitsOf): readonly StepEngine[] {
  const of = (view: RequestRuntimeView, thing: StepThing) =>
    limitsOf(view, thing.recordId!);
  const may = async (view: RequestRuntimeView, thing: StepThing) =>
    thing.recordId !== null && (await of(view, thing).mayChange());
  const wordsOf = (view: RequestRuntimeView, limit: Omit<AiLimit, 'limitId'>) =>
    limitWords(limit, (id) => typeLabel(view, id));

  return [
    {
      kind: 'addAiLimit',
      may,
      read: async (view, thing, answers, { filled }) => {
        if (!(await may(view, thing))) return NOT_THEIRS;
        const types = recordTypes(view);
        const limit = filled ? limitFrom(answers, types) : null;
        if (limit === null || typeof limit === 'string')
          return {
            kind: 'ask',
            parts: [],
            starts: {
              how: 'ask',
              deeds: ALL,
              records: ALL,
              when: 'always',
              currency: 'CAD',
            },
            choices: {
              how: choices(HOW_WORDS),
              deeds: [
                { id: ALL, label: ALL_DEEDS },
                ...LIMITED_DEEDS.map((id) => ({ id, label: DEED_WORDS[id] })),
              ],
              records: [{ id: ALL, label: ALL_RECORDS }, ...types],
              when: choices(WHEN_WORDS),
              currency: Object.keys(CURRENCY_MINOR_UNITS_V0).map((id) => ({
                id,
                label: id,
              })),
            },
            hints: [
              'Without a limit the AI does whatever the person it works for may do.',
              'A step that posts nothing, moves no stock and has no amount set for its approval, such as placing an order, is “Adding and changing records”.',
              'Where it cannot be told how much something moves, a limit with an amount holds as well.',
              NOT_ADDED,
            ],
            problem: limit,
          };
        const words = wordsOf(view, limit);
        return {
          kind: 'review',
          parts: [
            inWords(words),
            {
              kind: 'follows',
              sentences: [
                ...(limit.above ? [NOT_ADDED] : []),
                'It holds from now on, for the AI of everybody in this company, also in chats that are at work.',
                'Everybody in the company who opens this page sees it. Only an owner of the business can lift it.',
              ],
            },
          ],
          agreed: { company: thing.recordId, words: { ...words } },
          locks: null,
          run: ({ requestKey }) =>
            of(view, thing)
              .add({ ...limit, limitId: requestKey })
              .then(
                () => ({
                  kind: 'done' as const,
                  says: [`${limitSentence(words)}. This holds now.`],
                }),
                orNotTheirs,
              ),
        };
      },
    },
    {
      kind: 'liftAiLimit',
      may,
      read: async (view, thing) => {
        if (!(await may(view, thing))) return NOT_THEIRS;
        const limit = (await of(view, thing).list()).find(
          ({ limitId }) => limitId === thing.rowId,
        );
        if (!limit) return NOT_HERE;
        const words = wordsOf(view, limit);
        return {
          kind: 'review',
          parts: [
            inWords(words),
            {
              kind: 'follows',
              sentences: [
                'This limit ends now. The AI may do this again, as far as the person it works for may do it and no other limit holds.',
              ],
            },
          ],
          agreed: { limit: limit.limitId, words: { ...words } },
          locks: null,
          run: () =>
            of(view, thing)
              .lift(limit.limitId)
              .then(
                (lifted) =>
                  lifted
                    ? {
                        kind: 'done' as const,
                        says: [
                          `Lifted: ${limitSentence(words)}. It does not hold any more.`,
                        ],
                      }
                    : NOT_HERE,
                orNotTheirs,
              ),
        };
      },
    },
  ];
}
