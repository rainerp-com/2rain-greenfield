/**
 * BANK-LINK-1: the engine half of what the owner does with a connection that brings
 * rows (`step-catalog.ts`): fills it in, gives a new key, asks now, ends it, says that
 * the old key is taken away. Every right and state is the database's (0433), asked
 * again at the yes. It knows no service, no bank and no page.
 *
 * The key is sealed when it arrives, for exactly this connection; a page carries only
 * the sealed text after that, and nothing here ever gives one back.
 */
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import type { StepEngineKind } from '../../canonical-model/src/step-catalog.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  loadSecretKeyring,
  SECRET_KEK_FILE_VARIABLE,
  sealSecret,
  type SecretKeyringStatus,
} from './connector-secrets.js';
import { ROWS_KEK_FILE_VARIABLE, ROWS_KEY_SLOT } from './outside-rows-work.js';
import { withTrustedRequestTransaction } from './request-context.js';
import {
  SEALED_ANSWER,
  type StepAnswers,
  type StepAsking,
  type StepEngine,
  type StepPart,
  type StepReading,
  type StepRefused,
  type StepThing,
} from './step-engines.js';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
interface Told {
  readonly services: readonly {
    readonly id: string;
    readonly label: string;
    readonly money: boolean;
    readonly source: string;
  }[];
  readonly accounts: readonly {
    readonly id: string;
    readonly code: string;
    readonly label: string;
  }[];
  readonly currencies: readonly string[];
  readonly today: string;
  /** The first day that may be wanted. */
  readonly earliest: string;
  readonly feed: null | {
    readonly label: string;
    readonly service: string;
    readonly account: string;
    readonly fills: string | null;
    readonly ended: boolean;
    readonly why: string | null;
    readonly keyLeft: boolean;
    readonly keyEnds: string;
    readonly keyVersion: number;
    readonly waits: number;
  };
}
type Feed = NonNullable<Told['feed']>;
interface Sealed {
  readonly connectionId: string;
  readonly version: number;
  readonly kekId: string;
  readonly nonce: string;
  readonly ciphertext: string;
}

const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});
/** What the database refuses by name. */
const REFUSED: Readonly<Record<string, readonly [string, string?]>> = {
  'outside.denied': ['notAllowed'],
  'outside.changed': ['changed'],
  'outside.ended': [
    'refused',
    'This connection was ended. Nothing was changed.',
  ],
  'outside.input': [
    'refused',
    'Something filled in cannot be used. Nothing was changed.',
  ],
  'outside.tooFarBack': [
    'refused',
    'The first day lies more than ten years back. Nothing was changed.',
  ],
  'outside.accountThereTaken': [
    'refused',
    'This account already fills another account. End that connection first. Nothing was changed.',
  ],
  'outside.accountHereTaken': [
    'refused',
    'Another connection fills this account in that currency. End that one first. Nothing was changed.',
  ],
  'outside.accountTakesNone': [
    'refused',
    'This account takes no lines. Say first that it does. Nothing was changed.',
  ],
  'outside.askedJustNow': [
    'refused',
    'It was asked in the last ten minutes. Try again in a little while.',
  ],
  'outside.keyNeeded': [
    'refused',
    'The service does not take the key any more. Give a new one first.',
  ],
  'outside.noKeyLeft': ['refused', 'No old key is left to be taken away.'],
};

function unsealed(token: string | undefined): Sealed | null {
  if (!token?.startsWith(SEALED_ANSWER)) return null;
  try {
    const read = JSON.parse(
      Buffer.from(token.slice(SEALED_ANSWER.length), 'base64url').toString(
        'utf8',
      ),
    ) as Sealed;
    return UUID.test(read.connectionId) &&
      Number.isInteger(read.version) &&
      [read.kekId, read.nonce, read.ciphertext].every(
        (one) => typeof one === 'string',
      )
      ? read
      : null;
  } catch {
    return null;
  }
}
const sealedValues = ({ kekId, nonce, ciphertext }: Sealed) => [
  kekId,
  Buffer.from(nonce, 'base64'),
  Buffer.from(ciphertext, 'base64'),
];

/** The key file that seals these keys, read once; none: nothing can be connected. */
export const rowsKeyring = (
  environment: Readonly<Record<string, string | undefined>> = process.env,
): Promise<SecretKeyringStatus> =>
  loadSecretKeyring({
    [SECRET_KEK_FILE_VARIABLE]: environment[ROWS_KEK_FILE_VARIABLE],
  });

const facts = (
  rows: readonly (readonly [string, string | null | undefined])[],
): StepPart => ({
  kind: 'facts',
  rows: rows.flatMap(([label, value]) => (value ? [{ label, value }] : [])),
});
const follows = (...sentences: readonly string[]): StepPart => ({
  kind: 'follows',
  sentences,
});
const NOT_RUNNING =
  'The part that asks is not running yet, so nothing comes in by itself until it does. Files go on as before.';
const KEY_STAYS = (feed: Pick<Feed, 'keyEnds'>) =>
  `The key still works at the service. Take it away there too: ${feed.keyEnds}`;

export function outsideRowsEngines({
  pool,
  keyring = rowsKeyring,
}: {
  readonly pool: Pool;
  readonly keyring?: () => Promise<SecretKeyringStatus>;
}): readonly StepEngine[] {
  const call = <T extends object>(
    view: RequestRuntimeView,
    text: string,
    values: readonly unknown[],
  ) =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (await client.query<T & Record<string, unknown>>(text, [...values]))
          .rows,
      'read committed',
    );
  const told = async (
    view: RequestRuntimeView,
    { company, rowId }: Pick<StepThing, 'company' | 'rowId'>,
  ): Promise<Told | null> =>
    company && (rowId === null || UUID.test(rowId))
      ? (
          await call<{ told: Told | null }>(
            view,
            'SELECT platform.outside_review($1,$2) AS told',
            [company, rowId],
          )
        )[0]!.told
      : null;
  const write = async (
    view: RequestRuntimeView,
    text: string,
    values: readonly unknown[],
    says: readonly string[],
  ) => {
    try {
      await call(view, `SELECT ${text}`, values);
      return { kind: 'done' as const, says };
    } catch (error) {
      const known = REFUSED[(error as Error).message];
      if (!known) throw error;
      return refused(...known);
    }
  };
  const review = (
    parts: readonly StepPart[],
    agreed: unknown,
    run: StepReading['run'],
  ): StepReading => ({ kind: 'review', parts, agreed, locks: null, run });

  const seal = async (
    view: RequestRuntimeView,
    thing: StepThing,
    _ask: string,
    value: string,
  ): Promise<string> => {
    const keys = await keyring();
    const seen = await told(view, thing);
    // The review says that it cannot be sealed; the value goes nowhere.
    if (keys.status !== 'ready' || !seen || (thing.rowId && !seen.feed))
      return `${SEALED_ANSWER}none`;
    const connectionId = thing.rowId ?? randomUUID();
    const version = (seen.feed?.keyVersion ?? 0) + 1;
    const { kekId, nonce, ciphertext } = sealSecret(
      keys.keyring,
      {
        tenantId: view.tenantId,
        environmentId: view.environmentId,
        companyId: thing.company!,
        connectionId,
        slot: ROWS_KEY_SLOT,
      },
      version,
      value,
    );
    const token: Sealed = {
      connectionId,
      version,
      kekId,
      nonce: Buffer.from(nonce).toString('base64'),
      ciphertext: Buffer.from(ciphertext).toString('base64'),
    };
    return (
      SEALED_ANSWER +
      Buffer.from(JSON.stringify(token), 'utf8').toString('base64url')
    );
  };

  const connect: StepEngine['read'] = async (
    view,
    thing,
    given,
    { filled },
  ) => {
    const seen = await told(view, thing);
    if (!seen) return refused('notAllowed');
    if ((await keyring()).status !== 'ready' || !seen.services.length)
      return refused('closed');
    const service = seen.services.find(({ id }) => id === given.service);
    const ask = (problem: string | null): StepAsking => ({
      kind: 'ask',
      parts: [
        follows(
          'Make a key at the service that can only read. Type the account exactly as the service writes it.',
        ),
      ],
      starts: { from: seen.today },
      choices: {
        service: seen.services.map(({ id, label }) => ({ id, label })),
        account: seen.accounts.map(({ code, label }) => ({
          id: code,
          label: `${code} ${label}`,
        })),
      },
      problem,
    });
    if (!filled) return ask(null);
    if (!service) return ask('Choose the service from the list.');
    const account = seen.accounts.find(({ code }) => code === given.account);
    const currency = (given.currency ?? '').toUpperCase();
    if (service.money && !account)
      return ask('Choose the account here that it fills.');
    if (service.money && !seen.currencies.includes(currency))
      return ask('Fill in the currency of the account, such as CAD.');
    if (given.from! < seen.earliest)
      return ask(`Choose a first day from ${seen.earliest} on.`);
    const key = unsealed(given.key);
    if (!key || key.version !== 1) return ask('Type the key again.');
    const said = {
      service: service.id,
      source: service.source,
      accountThere: given.there!,
      accountId: service.money ? account!.id : null,
      currency: service.money ? currency : null,
      fromDay: given.from!,
      label: given.label || service.label,
    };
    return review(
      [
        facts([
          ['Service', service.label],
          ['Account there', given.there],
          ['It fills', account && `${account.code} ${account.label}`],
          ['Currency', said.currency],
          ['From', given.from],
          ['Key', 'Sealed. It is not shown again.'],
        ]),
        follows(
          service.money
            ? 'It reads all movements and the balance of this account from that day on. Everybody who may match its lines sees them.'
            : 'It reads all rows of this account from that day on. Only owners of the company see them.',
          'It can change nothing at the service, and it books nothing here.',
          'Then open Decisions, choose “Connect a provider account” and sign it with your passkey. Nothing is asked before that.',
          NOT_RUNNING,
        ),
      ],
      said,
      () =>
        write(
          view,
          'platform.outside_put($1,$2,$3,$4,$5,$6)',
          [
            thing.company,
            key.connectionId,
            JSON.stringify(said),
            ...sealedValues(key),
          ],
          [
            'The connection is filled in.',
            'Open Decisions, choose “Connect a provider account” and sign it with your passkey.',
          ],
        ),
    );
  };

  /** An act on one connection that is there. */
  const onFeed =
    (
      read: (
        at: {
          readonly view: RequestRuntimeView;
          readonly thing: StepThing;
          readonly feed: Feed;
          readonly shown: StepPart;
        },
        given: StepAnswers,
        filled: boolean,
      ) =>
        | Awaited<ReturnType<StepEngine['read']>>
        | ReturnType<StepEngine['read']>,
    ): StepEngine['read'] =>
    async (view, thing, given, { filled }) => {
      const seen = await told(view, thing);
      if (!seen) return refused('notAllowed');
      const { feed } = seen;
      if (!feed) return refused('notFound');
      return read(
        {
          view,
          thing,
          feed,
          shown: facts([
            ['Connection', feed.label],
            ['Service', feed.service],
            ['Account there', `…${feed.account.slice(-4)}`],
            ['It fills', feed.fills],
          ]),
        },
        given,
        filled,
      );
    };

  const halves: readonly (readonly [
    StepEngineKind,
    Pick<StepEngine, 'read' | 'seal'>,
  ])[] = [
    ['connectRows', { read: connect, seal }],
    [
      'askRowsNow',
      {
        read: onFeed(({ view, thing, feed, shown }) =>
          feed.ended
            ? refused(...REFUSED['outside.ended']!)
            : review([shown, follows(NOT_RUNNING)], { feed }, () =>
                write(
                  view,
                  'platform.outside_ask_now($1,$2)',
                  [thing.company, thing.rowId],
                  ['It is asked as soon as the part that asks runs.'],
                ),
              ),
        ),
      },
    ],
    [
      'renewRowsKey',
      {
        seal,
        read: onFeed(async ({ view, thing, feed, shown }, given, filled) => {
          if (feed.ended) return refused(...REFUSED['outside.ended']!);
          if ((await keyring()).status !== 'ready') return refused('closed');
          const key = unsealed(given.key);
          if (!filled || key?.connectionId !== thing.rowId)
            return {
              kind: 'ask',
              parts: [shown],
              starts: {},
              problem: filled ? 'Type the key again.' : null,
            };
          return review(
            [
              shown,
              follows(
                'The new key is sealed and not shown again. The next time the service is asked with it.',
                `The old key still works at the service. Take it away there too: ${feed.keyEnds}`,
              ),
            ],
            { connection: thing.rowId, version: key!.version },
            () =>
              write(
                view,
                'platform.outside_key($1,$2,$3,$4,$5,$6)',
                [
                  thing.company,
                  thing.rowId,
                  key!.version,
                  ...sealedValues(key!),
                ],
                ['The connection has its new key.'],
              ),
          );
        }),
      },
    ],
    [
      'endRows',
      {
        read: onFeed(({ view, thing, feed, shown }) =>
          feed.ended
            ? { kind: 'nothing', says: 'This connection was ended.' }
            : review(
                [
                  shown,
                  follows(
                    'It stops at once. Every line it brought stays.',
                    ...(feed.waits
                      ? [
                          `${String(feed.waits)} rows still wait for an answer. They can be answered afterwards too.`,
                        ]
                      : []),
                    KEY_STAYS(feed),
                  ),
                ],
                { feed },
                () =>
                  write(
                    view,
                    'platform.outside_end($1,$2)',
                    [thing.company, thing.rowId],
                    ['The connection is ended.', KEY_STAYS(feed)],
                  ),
              ),
        ),
      },
    ],
    [
      'rowsKeyGone',
      {
        read: onFeed(({ view, thing, feed, shown }) =>
          feed.keyLeft
            ? review(
                [
                  shown,
                  follows(`This is where it is done there: ${feed.keyEnds}`),
                ],
                { feed },
                () =>
                  write(
                    view,
                    'platform.outside_key_gone($1,$2)',
                    [thing.company, thing.rowId],
                    ['Written down: the old key is taken away there.'],
                  ),
              )
            : { kind: 'nothing', says: 'No old key is left to be taken away.' },
        ),
      },
    ],
  ];
  return halves.map(([kind, half]) =>
    Object.freeze({
      kind,
      ...half,
      may: async (view: RequestRuntimeView, thing: StepThing) =>
        (await told(view, thing)) !== null,
      // A second press finds the row as it is by now, and does nothing twice.
      did: () => Promise.resolve(null),
    } satisfies StepEngine),
  );
}
