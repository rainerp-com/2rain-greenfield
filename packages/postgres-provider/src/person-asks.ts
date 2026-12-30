/**
 * ASK-PERSON-1: the questions that are put to the person looking, and how they
 * answer one. The rows are the database's (0423): it tells a person of nothing
 * but what is asked of them, and takes an answer from nobody else. The question
 * stands in the list where workflows ask; "Answer" is an entry of the step
 * catalogue. This knows no page, no record type and no asker by name.
 */
import type { Pool } from 'pg';

import type {
  AskAnswer,
  AskBody,
} from '../../operations-agent/src/run-asks.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { withTrustedRequestTransaction } from './request-context.js';
import type {
  StepAnswers,
  StepEngine,
  StepPart,
  StepRefused,
  StepThing,
} from './step-engines.js';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
type Standing = 'open' | 'answered' | 'withdrawn' | 'lapsed';
export interface PersonAsk extends AskBody {
  readonly askId: string;
  readonly company: string;
  readonly digest: string;
  readonly status: Standing;
  readonly askedAt: string;
  readonly until: string;
  /** Who asks, in words. */
  readonly askedBy: string;
}
interface Row {
  readonly ask_id: string;
  readonly company_id: string;
  readonly body: Partial<AskBody>;
  readonly digest: string;
  readonly status: Standing;
  readonly asked_at: Date;
  readonly until_at: Date;
  readonly by_name: string | null;
}
const MOST = 500;

export function personAsks(pool: Pool, view: RequestRuntimeView) {
  const ask = <T>(sql: string, values: unknown[]) =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (await client.query<T & Record<string, unknown>>(sql, values)).rows,
      // What is read after waiting for the run has to be what the other wrote.
      'read committed',
    );
  const rows = async (company: string | null, askId: string | null) =>
    (
      await ask<Row>('SELECT * FROM platform.person_asks($1,$2)', [
        company,
        askId,
      ])
    ).map((row): PersonAsk => ({
      askId: row.ask_id,
      company: row.company_id,
      // Its words were erased with the chat that asked.
      question: row.body.question ?? '',
      kind: row.body.kind ?? 'done',
      ...(row.body.options && { options: row.body.options }),
      digest: row.digest,
      status: row.status,
      askedAt: row.asked_at.toISOString(),
      until: row.until_at.toISOString(),
      askedBy: row.by_name
        ? `The assistant of ${row.by_name}`
        : 'The assistant of a colleague',
    }));
  return {
    /** What waits for this person, oldest first. */
    async open(company: string | null = null) {
      const found = await rows(company, null);
      return { rows: found.slice(0, MOST), more: found.length > MOST };
    },
    /** One, however it stands; null: there is none for them. */
    one: async (askId: string): Promise<PersonAsk | null> =>
      UUID.test(askId) ? ((await rows(null, askId))[0] ?? null) : null,
    /** `now`: answered by this very press; else how it stands. */
    async answer(
      { askId, digest }: Pick<PersonAsk, 'askId' | 'digest'>,
      said: AskAnswer,
    ) {
      const [row] = await ask<{
        stands: 'now' | 'closed' | 'refused' | 'changed' | Standing;
      }>('SELECT platform.person_ask_answer($1,$2,$3) AS stands', [
        askId,
        digest,
        JSON.stringify(said),
      ]);
      return row!.stands;
    },
  };
}

const STANDS: Readonly<Record<Exclude<Standing, 'open'>, string>> = {
  answered: 'It was answered.',
  withdrawn: 'It was taken back. You need do nothing.',
  lapsed: 'The time for this is over. You need do nothing.',
};
const HOW = {
  answer: 'Here is the answer',
  notDone: 'Not done',
  somebodyElse: 'Somebody else should do this',
} as const;
const howOf = (kind: AskBody['kind']) => ({
  ...HOW,
  ...(kind === 'done' && { answer: 'Done' }),
});
/** An exact decimal, as it is typed on a phone: 12, 12.5, -3. */
const NUMBER = /^-?\d{1,18}(?:\.\d{1,9})?$/u;
/** Where the value of an answer of each kind is typed. */
const TYPED_IN: Readonly<Record<AskBody['kind'], string | null>> = {
  done: null,
  text: 'answer',
  number: 'number',
  day: 'day',
  choice: 'pick',
};

/** What was filled in, or what is wrong with it. */
export function answerFrom(
  { kind, options }: AskBody,
  typed: StepAnswers,
): AskAnswer | string {
  const { how } = typed;
  const why = (typed.why ?? '').trim();
  if (how === 'notDone' || how === 'somebodyElse')
    return why
      ? { how, why }
      : how === 'notDone'
        ? 'Say why it was not done.'
        : 'Say who should do it, or why it is not for you.';
  if (how !== 'answer') return 'Say how it went.';
  const field = TYPED_IN[kind];
  if (field === null) return { how, value: null };
  const value = (typed[field] ?? '').trim();
  if (!value)
    return kind === 'choice' ? 'Choose one answer.' : 'Fill in your answer.';
  if (kind === 'number' && !NUMBER.test(value))
    return 'Give a number, such as 12 or 12.5.';
  if (kind === 'day' && !/^\d{4}-\d{2}-\d{2}$/u.test(value))
    return 'Give a day.';
  if (kind === 'choice' && !options?.includes(value))
    return 'Choose one of the answers that are offered.';
  return { how, value };
}

export function answerAskEngine(pool: Pool): StepEngine {
  const of = (view: RequestRuntimeView, thing: StepThing) =>
    thing.rowId === null
      ? Promise.resolve(null)
      : personAsks(pool, view).one(thing.rowId);
  const refused = (reason: string): StepRefused => ({
    kind: 'refused',
    reason,
  });
  const partsOf = (one: PersonAsk): StepPart[] => [
    {
      kind: 'facts',
      rows: [
        { label: 'What is asked', value: one.question },
        { label: 'Who asks', value: one.askedBy },
        { label: 'An answer helps until', value: one.until.slice(0, 10) },
      ],
    },
    {
      kind: 'follows',
      sentences: [
        `${one.askedBy} wrote this itself; nobody read it before you. It never needs a password.`,
        'Question and answer are kept until that chat is erased.',
      ],
    },
  ];
  return {
    kind: 'answerAsk',
    // Without a row yet: whoever is told of a row was asked.
    may: async (view, thing) =>
      thing.rowId === null || (await of(view, thing)) !== null,
    did: async (view, thing) =>
      (await of(view, thing))?.status === 'answered'
        ? { kind: 'done', says: [STANDS.answered] }
        : null,
    async read(view, thing, typed, { filled }) {
      const one = await of(view, thing);
      if (!one) return refused('notFound');
      if (one.status !== 'open')
        return { kind: 'nothing', says: STANDS[one.status] };
      const words = howOf(one.kind);
      const said = filled ? answerFrom(one, typed) : null;
      if (said === null || typeof said === 'string')
        return {
          kind: 'ask',
          parts: partsOf(one),
          starts: { how: 'answer' },
          choices: {
            how: Object.entries(words).map(([id, label]) => ({ id, label })),
            pick: (one.options ?? []).map((id) => ({ id, label: id })),
          },
          // Only the field of this kind of answer is there.
          closed: Object.fromEntries(
            ['pick', 'day', 'number', 'answer']
              .filter((id) => id !== TYPED_IN[one.kind])
              .map((id) => [id, '']),
          ),
          ...(one.kind === 'number' && {
            hints: ['Your answer is a number, such as 12 or 12.5.'],
          }),
          problem: said,
        };
      return {
        kind: 'review',
        parts: [
          ...partsOf(one),
          {
            kind: 'facts',
            rows: [
              { label: 'How it went', value: words[said.how] },
              ...(said.how === 'answer'
                ? said.value === null
                  ? []
                  : [{ label: 'Your answer', value: said.value }]
                : [{ label: 'You say', value: said.why }]),
            ],
          },
          {
            kind: 'follows',
            sentences: [
              `${one.askedBy} is told this, with your name, and goes on with it.`,
              'It is an answer and no approval: nothing is done by it.',
            ],
          },
        ],
        agreed: { ask: one.askId, digest: one.digest, said: { ...said } },
        locks: null,
        run: async () => {
          const stands = await personAsks(pool, view).answer(one, said);
          switch (stands) {
            case 'now':
              return {
                kind: 'done',
                says: [`Thank you. ${one.askedBy} goes on with your answer.`],
              };
            case 'answered':
              return { kind: 'done', says: [STANDS.answered] };
            case 'closed':
              return refused('closed');
            case 'refused':
              return refused('notFound');
            case 'withdrawn':
            case 'lapsed':
              return {
                kind: 'refused',
                reason: 'refused',
                sentence: STANDS[stands],
              };
            default:
              return refused('changed');
          }
        },
      };
    },
  };
}
