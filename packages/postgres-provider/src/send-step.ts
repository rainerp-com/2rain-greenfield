/**
 * AI-SEND-1: the engine half of the step `send`. Whom a message reaches and by
 * which way it goes is one list (`send-ways.ts`); the half of each way is
 * registered here under its id. Today: in the program, into the list of what is
 * asked of one person of the company (0471). It knows no page, no record type
 * and no role by name.
 */
import type { Pool, PoolClient } from 'pg';

import {
  wayFor,
  type SendWay,
  type SendWayId,
} from '../../canonical-model/src/send-ways.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { withActReceipt } from './act-receipt.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { withTrustedRequestTransaction } from './request-context.js';
import type {
  StepEngine,
  StepRecord,
  StepRefused,
  StepThing,
} from './step-engines.js';
import type { TrustedActorEnvelopeIssuer } from './trust/trusted-actor-envelope.js';

export interface Colleague {
  readonly personId: string;
  readonly name: string;
}
interface Message {
  readonly to: Colleague;
  readonly words: string;
  readonly about: StepRecord | null;
  /** The chat whose AI wrote it, for the signed-in person. */
  readonly chat: string | null;
}
type Stands = 'now' | 'earlier' | 'gone' | 'closed' | 'none';

interface Told {
  readonly stands: Stands;
  readonly people?: readonly Colleague[];
}
const tellOn = async (
  client: PoolClient,
  company: string,
  key: string | null,
  to: string | null,
  said: object,
): Promise<Told> =>
  (
    await client.query<{ told: Told }>(
      'SELECT platform.person_tell($1,$2,$3,$4) AS told',
      [company, key, to, JSON.stringify(said)],
    )
  ).rows[0]!.told;
/** One message, in the transaction of whoever calls. */
export const tellPerson = async (
  client: PoolClient,
  company: string,
  key: string,
  { to, words, about, chat }: Message,
): Promise<Stands> =>
  (
    await tellOn(client, company, key, to.personId, {
      words,
      ...(about && { recordType: about.entityId, recordId: about.recordId }),
      ...(chat && { chat }),
    })
  ).stands;

/** The messages of the signed-in person; the database says who that is. */
export function personTells(
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
) {
  const on = <T>(work: (client: PoolClient) => Promise<T>) =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      work,
      'read committed',
    );
  return {
    /** Whom this person can write to here; null: messages are not open, or this
     * person does not work here. */
    async colleagues(who = ''): Promise<readonly Colleague[] | null> {
      try {
        const { people } = await on((client) =>
          tellOn(client, company, null, null, { who }),
        );
        return people ?? null;
      } catch (error) {
        if ((error as { code?: unknown }).code === '42501') return null;
        throw error;
      }
    },
    /** Whether the message of this key went, for whoever sent it, also where
     * they do not work here any more. */
    went: async (key: string) =>
      (await on((client) => tellOn(client, company, key, null, {}))).stands ===
      'earlier',
  };
}

const refused = (reason: string): StepRefused => ({ kind: 'refused', reason });
const GOT = (name: string) =>
  `${name} has it in the list of what is asked of them. They get no signal: they see it when they open that list.`;

interface WayHalf {
  /** What follows from the yes, in words. */
  follows(to: Colleague): readonly string[];
  /** Sends it in this transaction, in which its proof stands as well. */
  send(
    client: PoolClient,
    company: string,
    key: string,
    message: Message,
  ): Promise<StepRefused | null>;
  readonly says: (to: Colleague) => readonly string[];
}

export function sendEngine({
  pool,
  queryGateway,
  actorIssuer,
}: {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  readonly actorIssuer: TrustedActorEnvelopeIssuer;
}): StepEngine {
  const halves: Readonly<Record<SendWayId, WayHalf>> = {
    inProgram: {
      follows: ({ name }) => [
        `It stands in the list of what is asked of ${name} until they mark it as read. They get no signal: they see it when they open that list.`,
        'It cannot be taken back.',
      ],
      async send(client, company, key, message) {
        const stands = await tellPerson(client, company, key, message);
        return stands === 'now' || stands === 'earlier'
          ? null
          : refused(stands === 'gone' ? 'gone' : 'closed');
      },
      says: ({ name }) => [GOT(name)],
    },
  };
  const way: SendWay = wayFor('colleague', 'words')!;
  const half = halves[way.id];

  /** Null: none is named. `undefined`: this person may not open it. */
  const recordOf = async (
    view: RequestRuntimeView,
    { entityId, recordId, company }: StepThing,
  ): Promise<StepRecord | null | undefined> => {
    if (recordId === null) return null;
    if (entityId === null) return undefined;
    const label = (
      await readRecordLabels(
        queryGateway,
        view,
        entityId,
        [recordId],
        company ?? '',
      )
    ).get(recordId);
    return label === undefined || label === UNOPENABLE_RECORD
      ? undefined
      : { entityId, recordId, label };
  };
  const nameOf = async (view: RequestRuntimeView): Promise<string> =>
    (await withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<{ name: string | null }>(
            'SELECT platform.viewer_display_name() AS name',
          )
        ).rows[0]?.name,
    )) ?? 'You';

  return {
    kind: 'send',
    may: async (view, { company }) =>
      company !== null &&
      (await personTells(pool, view, company).colleagues('')) !== null,
    async did(view, { company }, key) {
      return company !== null &&
        (await personTells(pool, view, company).went(key))
        ? { kind: 'done', says: ['The message was sent.'] }
        : null;
    },
    async read(view, thing, answers, { filled, search, byAi }) {
      const { company } = thing;
      if (company === null) return refused('unavailable');
      const about = await recordOf(view, thing);
      if (about === undefined) return refused('notFound');
      const tells = personTells(pool, view, company);
      const { to: chosen = '' } = answers;
      const words = (answers.words ?? '').trim();
      const people = await tells.colleagues(filled ? chosen : search.to);
      if (people === null) return refused('closed');
      const own = chosen
        ? (people.find(({ personId }) => personId === chosen) ??
          (await tells.colleagues(chosen))?.find(
            ({ personId }) => personId === chosen,
          ))
        : undefined;
      const from = byAi
        ? `The AI, for ${await nameOf(view)}`
        : await nameOf(view);
      const named = about ? [{ label: 'About', value: about }] : [];
      if (!filled)
        return {
          kind: 'ask',
          parts: [
            { kind: 'facts', rows: [{ label: 'From', value: from }, ...named] },
          ],
          starts: {},
          choices: {
            to: [
              // Who was chosen stays, whatever is looked for next.
              ...(own && !people.includes(own) ? [own] : []),
              ...people,
            ].map(({ personId, name }) => ({ id: personId, label: name })),
          },
          hints:
            people.length === 0
              ? [
                  search.to
                    ? 'Nobody of that name works in this company.'
                    : 'Nobody else works in this company yet.',
                ]
              : [],
          problem: null,
        };
      if (!own) return refused('gone');
      // The database measures it after the same blanks are gone.
      if (words.length > way.longest)
        return {
          kind: 'refused',
          reason: 'refused',
          sentence: `A message has at most ${String(way.longest)} letters.`,
        };
      const message: Message = {
        to: own,
        words,
        about,
        chat: byAi?.chat ?? null,
      };
      const agreed = {
        to: own.personId,
        name: own.name,
        words,
        about: about && {
          entityId: about.entityId,
          recordId: about.recordId,
        },
        way: way.id,
      };
      return {
        kind: 'review',
        parts: [
          {
            kind: 'facts',
            rows: [
              { label: 'To', value: own.name },
              { label: 'From', value: from },
              { label: 'Message', value: words },
              ...named,
              { label: 'How', value: way.label },
            ],
          },
          { kind: 'follows', sentences: half.follows(own) },
        ],
        agreed,
        locks: null,
        deed: {
          kinds: [way.leaves ? 'outwardSend' : 'askPerson'],
          many: 1,
          hears: [{ personId: own.personId, name: own.name, words }],
        },
        run: async ({ requestKey }) => {
          const no = await withActReceipt(
            { pool, actorIssuer },
            view,
            {
              ...{ kind: 'send', company, about, people: 1, agreed },
              ...{ key: requestKey, byAi: byAi !== undefined },
            },
            (client) => half.send(client, company, requestKey, message),
          );
          return no ?? { kind: 'done', says: half.says(own) };
        },
      };
    },
  };
}
