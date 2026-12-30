/**
 * PAY-ONLINE-1: the engine half of "Pay online" and "End the link". The database alone says
 * what may be asked for (`pay_link_review` reads, `pay_link_open` writes and asks all of it
 * again under the lock of the paper); this half says it in words and gives it the yes. It
 * knows no service, no card and no kind of paper, and it reaches nobody: the worker does.
 */
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import { NOT_BANKED_YET } from '../../canonical-model/src/online-payment-types.js';
import type { CompanyCivilDays } from '../../runtime/src/civil-date.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { storageOf } from './charge-so-far.js';
import { payingShapes } from './match-papers.js';
import type { PaymentServices } from './payment-worker.js';
import { readRecordLabels } from './record-labels.js';
import { withTrustedRequestTransaction } from './request-context.js';
import type {
  StepChoice,
  StepDone,
  StepEngine,
  StepPart,
  StepRefused,
} from './step-engines.js';
import {
  BusinessWriteFenceError,
  WRITE_FENCE_REFUSAL_CODE,
} from './write-fence.js';

interface Stand {
  readonly refused: string | null;
  readonly revision?: number;
  readonly number?: string;
  readonly party?: string;
  readonly currency?: string;
  readonly places?: number;
  readonly left?: number;
  readonly asked?: number;
  readonly came?: number;
  readonly cameAt?: string | null;
  readonly free?: number;
  readonly connections?: readonly {
    readonly id: string;
    readonly connector: string;
    readonly account: string;
  }[];
}
interface Told {
  readonly paper: string;
  readonly amount: string;
  readonly currency: string;
  readonly places: number;
  readonly state: 'waiting' | 'open' | 'closed' | 'paid';
  readonly ending: boolean;
}

/** Whole minor units as people read them: 1,234.50. */
const shown = (minor: number | bigint, places: number): string => {
  const digits = BigInt(minor)
    .toString()
    .padStart(places + 1, '0');
  const whole = digits
    .slice(0, digits.length - places)
    .replaceAll(/\B(?=(?:\d{3})+$)/gu, ',');
  return `${whole}${places ? `.${digits.slice(-places)}` : ''}`;
};
/** The same as a person types it into the form. */
const typed = (minor: number, places: number) =>
  shown(minor, places).replaceAll(',', '');
const unitsOf = (said: string, places: number): bigint | null => {
  const [, whole, part = ''] = /^(\d{1,12})(?:\.(\d+))?$/u.exec(said) ?? [];
  const cut = part.replace(/0+$/u, '');
  return whole === undefined || cut.length > places
    ? null
    : BigInt(whole + cut.padEnd(places, '0'));
};
const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});
/** What the database refuses by name, in a sentence. */
function sentenceOf(code: string): StepRefused {
  switch (code) {
    case 'pay.changed':
    case 'pay.more':
    case 'pay.connection':
      return refused('changed');
    case 'pay.unavailable':
      return refused('notAllowed');
    case 'pay.notThisType':
      return refused('unavailable');
    case 'pay.notOpen':
      return refused(
        'refused',
        'Nothing is left to pay of this, or it was not issued yet. Nothing was asked.',
      );
    case 'pay.books':
      return refused(
        'refused',
        'This paper is not in the books as they stand now, so a payment could not be booked on it. Nothing was asked.',
      );
    case 'pay.until':
      return refused(
        'refused',
        'The last day has to be today or later, and within a year. Nothing was asked.',
      );
    default:
      return refused('refused');
  }
}
const REFUSAL = /^(pay\.[A-Za-z]+)(?::.*)?$/u;
export function payRefusalOf(error: unknown): StepRefused | null {
  for (
    let at: unknown = error, depth = 0;
    at instanceof Error && depth < 5;
    at = at.cause, depth += 1
  ) {
    if (at.message === WRITE_FENCE_REFUSAL_CODE)
      throw new BusinessWriteFenceError();
    const code = REFUSAL.exec(at.message.trim())?.[1];
    if (code) return sentenceOf(code);
  }
  return null;
}
const DAY = 86_400_000;
const USUAL_DAYS = 30;
const dayAfter = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY)
    .toISOString()
    .slice(0, 10);

export function onlinePaymentEngines(options: {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  readonly services: PaymentServices;
  readonly companyCivilDays: (
    view: RequestRuntimeView,
    company: string,
    instant: Date,
    offsets: readonly number[],
  ) => Promise<CompanyCivilDays>;
}): readonly StepEngine[] {
  const { pool, queryGateway, services, companyCivilDays } = options;
  const ask = async <T>(
    view: RequestRuntimeView,
    sql: string,
    values: readonly unknown[],
  ): Promise<T> =>
    (
      await withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) => client.query<{ told: T }>(sql, [...values]),
        'read committed',
      )
    ).rows[0]!.told;
  const standOf = (
    view: RequestRuntimeView,
    { company, entityId, recordId }: Parameters<StepEngine['may']>[1],
  ) =>
    company && entityId && recordId
      ? ask<Stand | null>(
          view,
          'SELECT platform.pay_link_review($1,$2,$3) AS told',
          [company, entityId, recordId],
        )
      : Promise.resolve(null);
  /** The accounts this program knows how to ask at. */
  const accounts = ({ connections = [] }: Stand) =>
    connections.filter(({ connector }) => services.has(connector));
  const did = async (
    view: RequestRuntimeView,
    company: string,
    requestKey: string,
  ) =>
    ask<boolean>(view, 'SELECT platform.pay_link_did($1,$2) AS told', [
      company,
      requestKey,
    ]);
  const ASKED: StepDone = {
    kind: 'done',
    says: [
      'It was asked for. The link stands on the paper as soon as the service has opened the page.',
    ],
  };

  const read: StepEngine['read'] = async (view, thing, answers, { filled }) => {
    const stand = await standOf(view, thing);
    if (!stand) return refused('notAllowed');
    if (stand.refused) return sentenceOf(stand.refused);
    const { currency, places } = stand as Required<Stand>;
    const { left, asked, came, free, cameAt } = stand as Required<Stand>;
    const company = thing.company!;
    const said = (minor: number | bigint) =>
      `${shown(minor, places)} ${currency}`;
    // What comes has to be bookable by a press, or it would wait for ever.
    if (
      !payingShapes(
        view,
        await storageOf(pool, view),
        true,
        NOT_BANKED_YET,
      ).some(({ opens }) =>
        opens.some(({ item }) => item.entityId === thing.entityId),
      )
    )
      return refused(
        'refused',
        'A payment on this paper needs more than what a payment service says, so it could not be booked. Nothing was asked.',
      );
    const open = accounts(stand);
    if (!open.length)
      return refused(
        'refused',
        `No connection of this company takes payments in ${currency}. Nothing was asked.`,
      );
    if (free < 1)
      return refused(
        'refused',
        came
          ? `${said(came)} came online${cameAt ? ` on ${cameAt.slice(0, 10)}` : ''} and waits to be booked, so nothing is left to ask for.`
          : `${said(asked)} is asked for online already. End that link first, on its row under “Payments online”; it counts until the service says that it is closed.`,
      );
    const chosen =
      open.length === 1
        ? open[0]!
        : open.find(({ id }) => id === answers.connection);
    const today = (await companyCivilDays(view, company, new Date(), [0])).get(
      0,
    )!.day;
    // A page is never open longer than the service can keep it.
    const longest = Math.min(
      ...(chosen ? [chosen] : open).map(
        ({ connector }) => services.get(connector)!.longestDays,
      ),
    );
    const last = dayAfter(today, longest - 1);
    const usual = dayAfter(today, USUAL_DAYS);
    const label = (
      await readRecordLabels(
        queryGateway,
        view,
        thing.entityId!,
        [thing.recordId!],
        company,
        true,
      )
    ).get(thing.recordId!);
    const facts: StepPart = {
      kind: 'facts',
      rows: [
        {
          label: 'Paper',
          value: {
            entityId: thing.entityId!,
            recordId: thing.recordId!,
            label: label ?? stand.number!,
          },
        },
        { label: 'Number', value: stand.number! },
        { label: 'Left to pay', value: said(left) },
        ...(asked ? [{ label: 'Asked for online', value: said(asked) }] : []),
        ...(came
          ? [{ label: 'Came online, not booked yet', value: said(came) }]
          : []),
      ],
    };
    const amount = unitsOf(answers.amount ?? '', places);
    const until = answers.until ?? '';
    const problem = !filled
      ? null
      : amount === null || amount < 1n
        ? `Say how much, in ${currency}.`
        : amount > BigInt(free)
          ? `At most ${said(free)} can be asked for now.`
          : !/^\d{4}-\d{2}-\d{2}$/u.test(until) || until < today
            ? 'The last day has to be today or later.'
            : !chosen
              ? 'Say at which account.'
              : until > last
                ? `The service keeps a page open until ${last} at the most.`
                : null;
    if (!filled || problem || !chosen || amount === null)
      return {
        kind: 'ask',
        parts: [facts],
        starts: {
          amount: typed(free, places),
          until: usual < last ? usual : last,
          ...(open.length === 1 && { connection: open[0]!.id }),
        },
        choices: {
          connection: open.map(({ id, account }): StepChoice => ({
            id,
            label: account,
          })),
        },
        hints: [
          'Whoever has the link can pay. The customer pays on the page of the service; no number of a card or a bank account comes here.',
        ],
        problem,
      };
    const after = Math.round((Date.parse(until) - Date.parse(today)) / DAY) + 1;
    const closes = (
      await companyCivilDays(view, company, new Date(), [after])
    ).get(after)!.start;
    return {
      kind: 'review',
      parts: [
        facts,
        {
          kind: 'follows',
          sentences: [
            `${said(amount)} of ${stand.number!} can be paid online until ${until}, at account ${chosen.account}. ${said(left)} is open. Whoever has the link can pay it.`,
            'What comes is booked by a person, once the service itself has confirmed it.',
          ],
        },
      ],
      agreed: {
        company,
        entity: thing.entityId!,
        record: thing.recordId!,
        revision: stand.revision!,
        amount: amount.toString(),
        until,
        connection: chosen.id,
      },
      // The database locks the customer and then the paper, itself.
      locks: null,
      run: async ({ requestKey }): Promise<StepDone | StepRefused> => {
        try {
          await ask<string>(
            view,
            'SELECT platform.pay_link_open($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS told',
            [
              company,
              thing.entityId!,
              thing.recordId!,
              stand.revision!,
              chosen.id,
              amount.toString(),
              closes,
              requestKey,
              view.pointer.pointerId,
              view.release.releaseId,
              view.pointer.fence,
            ],
          );
        } catch (error) {
          const why = payRefusalOf(error);
          if (why) return why;
          throw error;
        }
        return ASKED;
      },
    };
  };

  const told = (
    view: RequestRuntimeView,
    { company, rowId }: Parameters<StepEngine['may']>[1],
  ) =>
    company && rowId && /^[0-9a-f-]{36}$/u.test(rowId)
      ? ask<Told | null>(view, 'SELECT platform.pay_link_told($1,$2) AS told', [
          company,
          rowId,
        ])
      : Promise.resolve(null);
  const ENDED: StepDone = {
    kind: 'done',
    says: [
      'The link ends. It counts until the service says that it is closed.',
    ],
  };
  return Object.freeze([
    {
      kind: 'payOnline',
      may: async (view, thing) =>
        thing.recordId === null
          ? ask<boolean>(
              view,
              'SELECT platform.pay_link_review($1,$2,$3) IS NOT NULL AS told',
              [thing.company, thing.entityId, randomUUID()],
            )
          : (await standOf(view, thing)) !== null,
      there: async (view, thing) => {
        const stand = await standOf(view, thing);
        return stand && !stand.refused ? {} : null;
      },
      read,
      did: async (view, { company }, requestKey) =>
        company && (await did(view, company, requestKey)) ? ASKED : null,
    },
    {
      kind: 'endPayLink',
      // A row that is a payment, or of another's paper, is no link of theirs.
      may: async (view, thing) =>
        thing.rowId === null || (await told(view, thing)) !== null,
      there: async (view, thing) => {
        const link = await told(view, thing);
        return link &&
          !link.ending &&
          (link.state === 'waiting' || link.state === 'open')
          ? {}
          : null;
      },
      read: async (view, thing) => {
        const link = await told(view, thing);
        if (!link) return refused('notFound');
        if (link.ending || link.state === 'closed')
          return refused('refused', 'This link was ended already.');
        if (link.state === 'paid')
          return refused(
            'refused',
            'This was paid already, so there is no link to end.',
          );
        return {
          kind: 'review',
          parts: [
            {
              kind: 'facts',
              rows: [
                { label: 'Number', value: link.paper },
                {
                  label: 'Asked for online',
                  value: `${shown(BigInt(link.amount), link.places)} ${link.currency}`,
                },
              ],
            },
          ],
          agreed: { company: thing.company!, link: thing.rowId! },
          locks: null,
          run: async (): Promise<StepDone | StepRefused> => {
            try {
              const state = await ask<string>(
                view,
                'SELECT platform.pay_link_end($1,$2) AS told',
                [thing.company, thing.rowId],
              );
              return state === 'paid'
                ? refused(
                    'refused',
                    'Somebody paid meanwhile. That is a payment that came.',
                  )
                : ENDED;
            } catch (error) {
              const why = payRefusalOf(error);
              if (why) return why;
              throw error;
            }
          },
        };
      },
      // Ended is ended, whoever pressed first.
      did: async (view, thing) =>
        (await told(view, thing))?.ending ? ENDED : null,
    },
  ] satisfies StepEngine[]);
}
