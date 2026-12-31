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
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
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
/** AI-SEND-1: a message is no question: it is only read. */
type Put = AskBody | (Omit<AskBody, 'kind'> & { readonly kind: 'read' });
export type PersonAsk = Put & {
  readonly askId: string;
  readonly company: string;
  readonly digest: string;
  readonly status: Standing;
  readonly askedAt: string;
  /** Null: a message has no end. */
  readonly until: string | null;
  /** Who asks or tells, in words. */
  readonly askedBy: string;
  /** The record that a message names; whether the reader may open it is asked
   * when it is shown. */
  readonly about: {
    readonly entityId: string;
    readonly recordId: string;
  } | null;
};
interface Row {
  readonly ask_id: string;
  readonly company_id: string;
  readonly body: Partial<Put> & {
    readonly byAi?: boolean;
    readonly recordType?: string | null;
    readonly recordId?: string | null;
  };
  readonly digest: string;
  readonly status: Standing;
  readonly asked_at: Date;
  readonly until_at: Date | null;
  readonly by_name: string | null;
}
const MOST = 500;
/** Never the name of a person alone where their AI wrote it. */
const whoWords = ({ body: { kind, byAi }, by_name: name }: Row): string =>
  kind !== 'read'
    ? name
      ? `The assistant of ${name}`
      : 'The assistant of a colleague'
    : byAi
      ? `The AI, for ${name ?? 'a colleague'}`
      : (name ?? 'A colleague');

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
      until: row.until_at?.toISOString() ?? null,
      askedBy: whoWords(row),
      about:
        row.body.recordType && row.body.recordId
          ? { entityId: row.body.recordType, recordId: row.body.recordId }
          : null,
    }));
  const waiting = async (company: string | null = null) => {
    const found = await rows(company, null);
    const some = (message: boolean) => {
      const of = found.filter(({ kind }) => (kind === 'read') === message);
      return { rows: of.slice(0, MOST), more: of.length > MOST };
    };
    return { questions: some(false), messages: some(true) };
  };
  return {
    /** What stands in the list of this person, oldest first: the questions that
     * wait, and the messages that they have not read. */
    waiting,
    /** The questions alone. */
    open: async (company: string | null = null) =>
      (await waiting(company)).questions,
    /** One, however it stands; null: there is none for them. */
    one: async (askId: string): Promise<PersonAsk | null> =>
      UUID.test(askId) ? ((await rows(null, askId))[0] ?? null) : null,
    /** `now`: answered by this very press; else how it stands. */
    async answer(
      { askId, digest }: Pick<PersonAsk, 'askId' | 'digest'>,
      said: AskAnswer | typeof READ,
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

/** All that can be said to a message. */
const READ = { how: 'read' } as const;

const STANDS: Readonly<Record<Exclude<Standing, 'open'>, string>> = {
  answered: 'It was answered.',
  withdrawn: 'It was taken back. You need do nothing.',
  lapsed: 'The time for this is over. You need do nothing.',
};
type Message = PersonAsk & { readonly kind: 'read' };
const isMessage = (one: PersonAsk): one is Message => one.kind === 'read';
/** How one that is not open any more ended. */
const over = (one: PersonAsk): string =>
  isMessage(one)
    ? 'You have read this message.'
    : STANDS[one.status === 'open' ? 'lapsed' : one.status];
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

export function answerAskEngine(
  pool: Pool,
  queryGateway: SemanticQueryGateway,
): StepEngine {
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
        ...(one.until
          ? [{ label: 'An answer helps until', value: one.until.slice(0, 10) }]
          : []),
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
  /** A message: nothing is asked, so it opens at once, with one word to say. */
  const message = async (
    view: RequestRuntimeView,
    one: PersonAsk,
    filled: boolean,
  ): ReturnType<StepEngine['read']> => {
    const label =
      one.about &&
      (
        await readRecordLabels(
          queryGateway,
          view,
          one.about.entityId,
          [one.about.recordId],
          one.company,
        )
      ).get(one.about.recordId);
    const parts: StepPart[] = [
      {
        kind: 'facts',
        rows: [
          { label: 'From', value: one.askedBy },
          { label: 'Message', value: one.question },
          ...(one.about
            ? [
                {
                  label: 'About',
                  value:
                    label === undefined ||
                    label === null ||
                    label === UNOPENABLE_RECORD
                      ? 'A record that you cannot open'
                      : { ...one.about, label },
                },
              ]
            : []),
          { label: 'Sent', value: one.askedAt.slice(0, 10) },
        ],
      },
      {
        kind: 'follows',
        sentences: [
          'It goes from your list when you mark it as read. Nothing else follows from it, and nobody is told.',
        ],
      },
    ];
    if (!filled)
      return {
        kind: 'ask',
        parts,
        starts: {},
        closed: Object.fromEntries(
          ['how', 'pick', 'day', 'number', 'answer', 'why'].map((id) => [
            id,
            '',
          ]),
        ),
        problem: null,
      };
    return {
      kind: 'review',
      parts,
      yes: 'Read',
      agreed: { ask: one.askId, digest: one.digest, said: { ...READ } },
      locks: null,
      run: async () => {
        const stands = await personAsks(pool, view).answer(one, READ);
        return stands === 'now' || stands === 'answered'
          ? { kind: 'done', says: ['It is marked as read.'] }
          : refused(
              stands === 'closed'
                ? 'closed'
                : stands === 'refused'
                  ? 'notFound'
                  : 'changed',
            );
      },
    };
  };
  return {
    kind: 'answerAsk',
    // Without a row yet: whoever is told of a row was asked.
    may: async (view, thing) =>
      thing.rowId === null || (await of(view, thing)) !== null,
    async did(view, thing) {
      const one = await of(view, thing);
      return one?.status === 'answered'
        ? { kind: 'done', says: [over(one)] }
        : null;
    },
    async read(view, thing, typed, { filled }) {
      const one = await of(view, thing);
      if (!one) return refused('notFound');
      if (one.status !== 'open') return { kind: 'nothing', says: over(one) };
      if (isMessage(one)) return message(view, one, filled);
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
