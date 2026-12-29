/**
 * MAIL-1: the engine half of the acts on a company's mail (`step-catalog.ts`): a
 * mailbox is filled in, worded, tested, taken over and ended by the owner of the
 * company; who may send a paper says what became of its email, takes back one
 * that waits, and stops an address. Every right, limit and state is the
 * database's (0405), asked under its locks at the yes; what stands here reads
 * the row for the review and says a refusal in words.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

// Its words and the form of an address: nothing here hands an email over, and
// each act says for itself what it lets go (`step-buttons.test.ts` asks).
import {
  EMAIL_OUTCOMES,
  EMAIL_REASONS,
  isEmailAddress,
  type EmailOutcome,
} from '../../canonical-model/src/index.js';
import {
  MAILBOX_STANDS,
  STOP_WHY,
  type MailboxStands,
} from '../../canonical-model/src/mail-source.js';
import {
  buttonEntry,
  type StepEngineKind,
} from '../../canonical-model/src/step-catalog.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  loadSecretKeyring,
  SECRET_KEK_FILE_VARIABLE,
  sealSecret,
  type SecretKeyringStatus,
} from './connector-secrets.js';
import { isTypedHost } from './guarded-connection.js';
import { outlookSignInUrl } from './mail-outlook.js';
import {
  MAIL_KEK_FILE_VARIABLE,
  MAILBOX_PASSWORD_SLOT,
} from './mail-outbox-work.js';
import { MAIL_REFUSED } from './mail-refusals.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import {
  SEALED_ANSWER,
  type StepAnswers,
  type StepChoice,
  type StepDone,
  type StepEngine,
  type StepPart,
  type StepRefused,
  type StepThing,
} from './step-engines.js';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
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

interface Box {
  readonly sender: string;
  readonly connection_id: string;
  readonly revision: string;
  readonly address: string;
  readonly sender_name: string | null;
  readonly signature: string | null;
  readonly answers_to: string | null;
  readonly host: string | null;
  readonly port: number | null;
  readonly user_name: string | null;
  readonly stands: MailboxStands;
  readonly day_limit: number;
  readonly handed_today: number;
  readonly waiting: number;
  readonly connected_by: string | null;
  readonly person_here: boolean;
  readonly key_version: number;
}
interface Mail {
  readonly message_id: string;
  readonly purpose: string;
  readonly entity_id: string | null;
  readonly record_id: string | null;
  readonly approved_on: string;
  readonly approved_by: string | null;
  readonly state: EmailOutcome;
  readonly reason: string | null;
  readonly attempts: number;
  readonly last_at: string | null;
  readonly settles: boolean;
  readonly owner_only: boolean;
}

/** What a sealed password is on a page: the mailbox it is for and the sealed
 * text. It opens nothing without the key file, and for no other mailbox. */
interface Sealed {
  readonly connectionId: string;
  readonly version: number;
  readonly kekId: string;
  readonly nonce: string;
  readonly ciphertext: string;
}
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

const PORTS: readonly StepChoice[] = [
  { id: '465', label: 'Secured from the start (465)' },
  { id: '587', label: 'Secured after a greeting (587)' },
];
const SIGN =
  'Then open Decisions, choose “Connect a provider account” and sign it with your passkey. Nothing goes from it before that.';
const TEST_FIRST =
  'Send a test after that and say which address it came from: no paper goes before.';
const MICROSOFT =
  'Is your company’s mail at Microsoft? It takes passwords away from sending, step by step from the end of January 2027, so this way will not last there.';

/** The key that seals passwords, read once; none: no mailbox can be connected. */
export const mailKeyring = (
  environment: Readonly<Record<string, string | undefined>> = process.env,
): Promise<SecretKeyringStatus> =>
  loadSecretKeyring({
    [SECRET_KEK_FILE_VARIABLE]: environment[MAIL_KEK_FILE_VARIABLE],
  });

/** Slice 2: what a page needs of the one app registered at Microsoft; its secret
 * is the mail process's alone. A test hands one in; production never does, so
 * Outlook cannot be connected yet. */
export interface OutlookAppName {
  readonly clientId: string;
  readonly redirect: string;
}
/** Sealed for ONE sign-in, by its ID: the mail process opens it. */
const sealFor = (
  keys: Extract<SecretKeyringStatus, { status: 'ready' }>,
  view: Pick<RequestRuntimeView, 'tenantId' | 'environmentId'>,
  company: string,
  signInId: string,
  slot: 'verifier' | 'code',
  value: string,
) => {
  const { kekId, nonce, ciphertext } = sealSecret(
    keys.keyring,
    {
      tenantId: view.tenantId,
      environmentId: view.environmentId,
      companyId: company,
      connectionId: signInId,
      slot,
    },
    1,
    value,
  );
  return JSON.stringify({
    kekId,
    nonce: Buffer.from(nonce).toString('base64'),
    ciphertext: Buffer.from(ciphertext).toString('base64'),
  });
};
const stateDigest = (state: string) =>
  createHash('sha256').update(state).digest();
/** `<company>.<256 random bits>`; the sign-in's own ID is made of it. */
const STATE = /^([0-9a-f-]{36})\.[A-Za-z0-9_-]{43}$/u;
const signInOf = (state: string) => openedRecordKey(state, 'mail sign-in');

/** What became of a sign-in, for the person who began it, and what to do. */
const SIGN_IN_TOLD: Readonly<
  Record<string, { readonly ok: boolean; readonly says: string }>
> = {
  connected: {
    ok: true,
    says: `The mailbox stands in your list. ${SIGN} ${TEST_FIRST}`,
  },
  goesOn: {
    ok: true,
    says: 'Outlook accepts the sign-in again. What waited goes on by itself. The list of mailboxes says how it stands.',
  },
  begun: {
    ok: false,
    says: 'You have not come back from Microsoft yet. Finish the sign-in there, or begin again from the list of mailboxes.',
  },
  refused: {
    ok: false,
    says: 'Microsoft’s answer could not be used, the mailbox was ended meanwhile, or you no longer hold the owner’s seat. Nothing was connected. Begin again from the list of mailboxes.',
  },
  noAddress: {
    ok: false,
    says: 'The account you chose at Microsoft names no email address that can be used. Nothing was connected. Begin again and choose an account that has a mailbox.',
  },
  otherAccount: {
    ok: false,
    says: 'That was another account than the one this mailbox was connected with. Nothing was changed. Press “Sign in again” and choose the same account; to use the other one, end this mailbox first.',
  },
  taken: {
    ok: false,
    says: 'This account or its address is used by another mailbox already, or your company has a mailbox by now. Nothing was connected. End that one first, or choose another account.',
  },
  notReached: {
    ok: false,
    says: 'Microsoft could not be reached. Nothing was connected. Begin again in a few minutes from the list of mailboxes.',
  },
  appRefused: {
    ok: false,
    says: 'Microsoft does not accept this app’s own key. Nothing was connected, and it is nothing you did: the people who run this app have to renew the key. Tell them, and begin again after that.',
  },
  over: {
    ok: false,
    says: 'The sign-in was not finished in time. Nothing was connected. Begin again from the list of mailboxes; if it happens again, the part that sends mail is not running, and the people who run this app have to start it.',
  },
};

/**
 * The way back from Microsoft. It says one thing to everybody whose sign-in this
 * is not: another person, a second time, too late. What came back is sealed and
 * kept; it is no key yet, and this process can make none of it. While the mail
 * process asks for the key the page looks again by itself, with the state alone,
 * until it can say what became of it: to the same person only.
 */
export function outlookReturn(options: {
  readonly pool: Pool;
  readonly keyring?: () => Promise<SecretKeyringStatus>;
}) {
  const { pool, keyring = mailKeyring } = options;
  const { label: title } = buttonEntry('connectOutlook')!.button;
  return async (
    view: RequestRuntimeView,
    query: URLSearchParams,
  ): Promise<{
    readonly title: string;
    readonly ok: boolean;
    readonly says: string;
    readonly lookAgain?: string;
  }> => {
    const state = query.get('state') ?? '';
    const code = query.get('code') ?? '';
    const company = STATE.exec(state)?.[1];
    const no = {
      title,
      ok: false,
      says: 'This sign-in is not yours, was used already, or took longer than ten minutes. Nothing was connected. Begin again from the list of mailboxes.',
    };
    if (query.has('error'))
      return {
        title,
        ok: false,
        says: 'Microsoft did not let this app send from the mailbox, or you said no there. Nothing was connected. In some companies its administrator has to agree first.',
      };
    if (!company || !UUID.test(company)) return no;
    const signIn = signInOf(state);
    const asking = {
      title,
      ok: true,
      says: 'You are signed in at Microsoft. The mailbox is being connected: this page says in a moment what became of it.',
      lookAgain: `?${new URLSearchParams({ state }).toString()}`,
    };
    if (!query.has('code')) {
      const told = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{ told: string | null }>(
              'SELECT platform.mail_sign_in_told($1,$2) AS told',
              [company, signIn],
            )
          ).rows[0]!.told,
      );
      if (told === 'asking') return asking;
      return told ? { title, ...SIGN_IN_TOLD[told]! } : no;
    }
    const keys = await keyring();
    if (!code || code.length > 8_000 || keys.status !== 'ready') return no;
    const used = await withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<{ used: boolean }>(
            'SELECT platform.mail_sign_in_use($1,$2,$3,$4) AS used',
            [
              company,
              signIn,
              stateDigest(state),
              sealFor(keys, view, company, signIn, 'code', code),
            ],
          )
        ).rows[0]!.used,
      'read committed',
    );
    return used ? asking : no;
  };
}

export function mailboxEngines(options: {
  readonly pool: Pool;
  readonly queryGateway: Pick<SemanticQueryGateway, 'invoke'>;
  readonly keyring?: () => Promise<SecretKeyringStatus>;
  readonly outlook?: OutlookAppName;
}): readonly StepEngine[] {
  const { pool, queryGateway, keyring = mailKeyring, outlook } = options;

  const reading = <T>(
    view: RequestRuntimeView,
    run: (client: PoolClient) => Promise<T>,
  ) =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) => withModuleRuntimeRole(client, () => run(client)),
    );
  const rights = async (view: RequestRuntimeView, company: string | null) =>
    company
      ? reading(
          view,
          async (client) =>
            (
              await client.query<{ owner: boolean; sends: boolean }>(
                'SELECT owner, sends FROM north_star_internal.mail_rights($1)',
                [company],
              )
            ).rows[0]!,
        )
      : { owner: false, sends: false };
  const boxes = (view: RequestRuntimeView, company: string) =>
    reading(
      view,
      async (client) =>
        (
          await client.query<Box>(
            'SELECT * FROM north_star_internal.mail_boxes_read($1)',
            [company],
          )
        ).rows,
    );
  const boxOf = async (
    view: RequestRuntimeView,
    { company, rowId }: StepThing,
  ) =>
    company && rowId && UUID.test(rowId)
      ? ((await boxes(view, company)).find(
          ({ connection_id: id }) => id === rowId,
        ) ?? null)
      : null;
  /** An email this person is told of: they may open its paper. */
  const mailOf = async (
    view: RequestRuntimeView,
    { company, rowId }: StepThing,
  ): Promise<Mail | null> => {
    if (!company || !rowId || !UUID.test(rowId)) return null;
    const mail = await reading(
      view,
      async (client) =>
        (
          await client.query<Mail>(
            `SELECT message_id::text, purpose, entity_id, record_id::text, approved_on::text, approved_by, state, reason, attempts,
                    to_char(last_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') AS last_at, settles_at <= clock_timestamp() AS settles, owner_only
               FROM north_star_internal.mail_rows_read($1, NULL, ARRAY[$2::uuid], NULL)`,
            [company, rowId],
          )
        ).rows[0] ?? null,
    );
    if (!mail || mail.owner_only) return mail;
    const query = registeredSemanticQueryFromPinnedView(
      view,
      `${mail.entity_id!.replace(':entity.', ':query.')}_get`,
    );
    const scope = query?.legalEntityScope;
    const found =
      query &&
      (await queryGateway
        .invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: query.queryId,
          arguments: {
            recordId: mail.record_id!,
            ...(scope && {
              [scope.operand.parameterId]:
                scope.cardinality === 'exactlyOne' ? company : [company],
            }),
          },
        })
        .then(
          ({ records }) => records.length > 0,
          // Not for this person is the same as not there.
          () => false,
        ));
    return found ? mail : null;
  };

  const write = async (
    view: RequestRuntimeView,
    text: string,
    values: readonly unknown[],
    done: StepDone,
  ): Promise<StepDone | StepRefused> => {
    try {
      await withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) => client.query(`SELECT ${text}`, [...values]),
        'read committed',
      );
      return done;
    } catch (error) {
      const known = MAIL_REFUSED[(error as Error).message];
      if (!known) throw error;
      return refused(...known);
    }
  };
  const said = (...says: readonly string[]): StepDone => ({
    kind: 'done',
    says,
  });

  const wordsOf = (given: StepAnswers) => ({
    name: given.name || null,
    signature: given.signature?.replace(/\r\n?/gu, '\n') || null,
    answersTo: given.answersTo || null,
    dayLimit: Number(given.dayLimit),
  });
  const wordsProblem = (given: StepAnswers): string | null =>
    given.answersTo && !isEmailAddress(given.answersTo)
      ? 'Answers go to one email address.'
      : !/^\d{1,4}$/u.test(given.dayLimit ?? '') ||
          Number(given.dayLimit) < 1 ||
          Number(given.dayLimit) > 1500
        ? 'The limit is a whole number of emails from 1 to 1500.'
        : null;
  const wordsShown = (words: ReturnType<typeof wordsOf>) =>
    [
      ['Name', words.name],
      ['Signature', words.signature],
      ['Answers go to', words.answersTo],
      ['Emails a day at most', String(words.dayLimit)],
    ] as const;
  const ofBox = (box: Box): StepPart =>
    facts([
      ['Mailbox', box.address],
      ['Through', box.host && `${box.host}, port ${String(box.port)}`],
      ['How it stands', MAILBOX_STANDS[box.stands]],
      ['Connected by', box.connected_by],
    ]);
  const ofMail = (mail: Mail): StepPart =>
    facts([
      ['Email', mail.purpose === 'test' ? 'A test of the mailbox' : 'A paper'],
      [
        'Approved',
        `${mail.approved_on}${mail.approved_by ? `, by ${mail.approved_by}` : ''}`,
      ],
      ['How it stands', EMAIL_OUTCOMES[mail.state]],
      ['Why', mail.reason && EMAIL_REASONS[mail.reason]],
      ['Last news', mail.last_at && `${mail.last_at} (UTC)`],
    ]);

  const seal = async (
    view: RequestRuntimeView,
    thing: StepThing,
    value: string,
  ): Promise<string> => {
    const keys = await keyring();
    // The review says that it cannot be sealed; the value goes nowhere.
    if (keys.status !== 'ready' || !thing.company)
      return `${SEALED_ANSWER}none`;
    const box = thing.rowId ? await boxOf(view, thing) : null;
    if (thing.rowId && !box) return `${SEALED_ANSWER}none`;
    const connectionId = box?.connection_id ?? randomUUID();
    const version = (box?.key_version ?? 0) + 1;
    const { kekId, nonce, ciphertext } = sealSecret(
      keys.keyring,
      {
        tenantId: view.tenantId,
        environmentId: view.environmentId,
        companyId: thing.company,
        connectionId,
        slot: MAILBOX_PASSWORD_SLOT,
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

  const ofOwner = async (view: RequestRuntimeView, thing: StepThing) =>
    (await rights(view, thing.company)).owner &&
    (thing.rowId === null || (await boxOf(view, thing)) !== null);
  const engine = (
    kind: StepEngineKind,
    half: Pick<StepEngine, 'may' | 'read'> & Partial<StepEngine>,
  ): StepEngine =>
    // The form's own key is known only where a test was made of it: any other
    // press finds the row as it is by now, and does nothing twice.
    Object.freeze({ kind, did: () => Promise.resolve(null), ...half });
  /** An act of the owner on one mailbox that is not ended. */
  const onBox = (
    kind: StepEngineKind,
    read: (
      view: RequestRuntimeView,
      box: Box,
      company: string,
      given: StepAnswers,
      filled: boolean,
    ) => ReturnType<StepEngine['read']>,
    more: Partial<StepEngine> = {},
  ) =>
    engine(kind, {
      may: ofOwner,
      read: async (view, thing, given, { filled }) => {
        const box = await boxOf(view, thing);
        if (!box) return refused('notFound');
        if (box.stands === 'ended')
          return { kind: 'nothing', says: 'This mailbox was ended.' };
        return read(view, box, thing.company!, given, filled);
      },
      ...more,
    });
  const review = (
    parts: readonly StepPart[],
    agreed: unknown,
    run: Extract<
      Awaited<ReturnType<StepEngine['read']>>,
      { kind: 'review' }
    >['run'],
  ) => ({ kind: 'review' as const, parts, agreed, locks: null, run });

  const settle = (went: boolean) =>
    engine(went ? 'mailWent' : 'mailDidNotGo', {
      may: mayAnswer,
      read: async (view, thing) => {
        const mail = await mailOf(view, thing);
        if (!mail) return refused('notFound');
        if (mail.state !== 'unknown')
          return {
            kind: 'nothing',
            says: `${EMAIL_OUTCOMES[mail.state]}. Only an email of which nobody knows whether it went is answered here.`,
          };
        if (!went && !mail.settles)
          return refused(...MAIL_REFUSED['mail.tooEarly']!);
        return review(
          [
            ofMail(mail),
            follows(
              went
                ? 'Look in the folder “Sent” of the mailbox, or ask the customer, before you say so. The paper then counts as sent, in the name of who approved it.'
                : 'Look in the folder “Sent” of the mailbox, or ask the customer, before you say so. Nothing goes by itself after that: send a new email if it should go.',
            ),
          ],
          { mail: mail.message_id, state: mail.state, attempts: mail.attempts },
          () =>
            write(
              view,
              'platform.mail_settle($1,$2)',
              [mail.message_id, went],
              said(
                went
                  ? 'Written down: it went.'
                  : 'Written down: it did not go. You can send a new one.',
              ),
            ),
        );
      },
    });
  const mayAnswer: StepEngine['may'] = async (view, thing) => {
    const { owner, sends } = await rights(view, thing.company);
    return (
      (owner || sends) &&
      (thing.rowId === null || (await mailOf(view, thing)) !== null)
    );
  };
  /** Begins a sign-in at Microsoft for a new mailbox, or for one that stands. */
  const signingIn = async (
    view: RequestRuntimeView,
    company: string,
    box: Box | null,
    words: ReturnType<typeof wordsOf> | null,
    parts: readonly StepPart[],
  ): ReturnType<StepEngine['read']> => {
    const keys = await keyring();
    if (keys.status !== 'ready' || !outlook)
      return refused(
        'closed',
        'Outlook cannot be connected yet: this app is not registered at Microsoft. Nothing was changed.',
      );
    return review(
      [
        ...parts,
        follows(
          'Microsoft asks you to choose the mailbox and shows three or four lines: who you are, your address, staying signed in, and sending mail as you. This app cannot read your mail.',
          'In some companies its administrator has to agree there first.',
          ...(box ? ['It has to be the same mailbox.'] : [SIGN, TEST_FIRST]),
        ),
      ],
      {
        box: box?.connection_id ?? null,
        revision: box?.revision ?? null,
        words,
      },
      async () => {
        const state = `${company}.${randomBytes(32).toString('base64url')}`;
        const verifier = randomBytes(32).toString('base64url');
        const nonce = randomBytes(32).toString('base64url');
        const signIn = signInOf(state);
        return write(
          view,
          'platform.mail_sign_in_begin($1,$2,$3,$4,$5,$6,$7,$8)',
          [
            company,
            signIn,
            box?.connection_id ?? randomUUID(),
            box !== null,
            stateDigest(state),
            nonce,
            JSON.stringify(words ?? {}),
            sealFor(keys, view, company, signIn, 'verifier', verifier),
          ],
          {
            kind: 'done',
            says: ['Go on at Microsoft within ten minutes.'],
            away: {
              label: 'Sign in at Microsoft',
              href: outlookSignInUrl({
                ...outlook,
                state,
                nonce,
                verifier,
              }) as `https://${string}`,
            },
          },
        );
      },
    );
  };
  const maySend: StepEngine['may'] = async (view, thing) =>
    (await rights(view, thing.company)).sends;

  return [
    engine('connectMailbox', {
      may: ofOwner,
      seal: (view, thing, _ask, value) => seal(view, thing, value),
      read: async (view, thing, given, { filled }) => {
        const { company } = thing;
        if (!company) return refused('unavailable');
        if ((await keyring()).status !== 'ready') return refused('closed');
        const stands = (await boxes(view, company)).find(
          (one) => one.stands !== 'ended',
        );
        if (stands && stands.stands !== 'needsPasskey')
          return refused(...MAIL_REFUSED['mail.mailboxThere']!);
        const ask = (problem: string | null) => ({
          kind: 'ask' as const,
          parts: [follows(MICROSOFT)],
          starts: { port: '465', dayLimit: '200' },
          choices: { port: PORTS },
          problem,
        });
        if (!filled) return ask(null);
        const { address = '', host = '', port = '', user = '' } = given;
        const problem = !isEmailAddress(address)
          ? 'Fill in one email address.'
          : !isTypedHost(host.toLowerCase())
            ? 'The mail server is a name such as mail.your-company.com, without a number or a colon.'
            : !PORTS.some(({ id }) => id === port)
              ? 'Choose how the mail server is reached.'
              : wordsProblem(given);
        if (problem) return ask(problem);
        const key = unsealed(given.password);
        if (!key || key.version !== 1) return ask('Type the password again.');
        const words = wordsOf(given);
        const box = { address, host: host.toLowerCase(), port, user, ...words };
        return review(
          [
            facts([
              ['Address', address],
              ['Mail server', `${box.host}, port ${port}`],
              ['User name', user],
              ['Password', 'Sealed. It is not shown again.'],
              ...wordsShown(words),
            ]),
            follows(
              ...(stands
                ? [
                    `The mailbox ${stands.address}, which was never signed, is ended.`,
                  ]
                : []),
              SIGN,
              'Send a test to the mailbox itself before the first paper goes.',
            ),
          ],
          { box, waits: stands?.connection_id ?? null },
          () =>
            write(
              view,
              'platform.mail_box_put($1,$2,$3,$4,$5,$6)',
              [company, key.connectionId, box, ...sealedValues(key)],
              said('The mailbox is filled in.', SIGN),
            ),
        );
      },
    }),
    engine('connectOutlook', {
      may: ofOwner,
      read: async (view, { company }, given, { filled }) => {
        if (!company) return refused('unavailable');
        const stands = (await boxes(view, company)).find(
          (one) => one.stands !== 'ended',
        );
        if (stands && stands.stands !== 'needsPasskey')
          return refused(...MAIL_REFUSED['mail.mailboxThere']!);
        const problem = filled ? wordsProblem(given) : null;
        if (!filled || problem)
          return {
            kind: 'ask',
            parts: [],
            starts: { dayLimit: '200' },
            problem,
          };
        const words = wordsOf(given);
        return signingIn(view, company, null, words, [
          facts(wordsShown(words)),
        ]);
      },
    }),
    onBox('signInMailbox', async (view, box, company) =>
      box.sender === 'outlook'
        ? signingIn(view, company, box, null, [ofBox(box)])
        : refused(
            'unavailable',
            'This mailbox is at a mail server. Give it its new password.',
          ),
    ),
    onBox(
      'renewMailbox',
      async (view, box, company, given, filled) => {
        if (box.sender !== 'mailServer')
          return refused(
            'unavailable',
            'This mailbox has no password here. Sign in again at Outlook.',
          );
        if ((await keyring()).status !== 'ready') return refused('closed');
        const key = unsealed(given.password);
        if (!filled || !key || key.connectionId !== box.connection_id)
          return {
            kind: 'ask',
            parts: [ofBox(box)],
            starts: {},
            problem: filled ? 'Type the password again.' : null,
          };
        return review(
          [
            ofBox(box),
            follows(
              'Its password is replaced by the one you typed, which is sealed and not shown again.',
              ...(box.waiting
                ? [
                    `${String(box.waiting)} ${box.waiting === 1 ? 'email waits and goes' : 'emails wait and go'} on after that.`,
                  ]
                : []),
            ),
          ],
          { box: box.connection_id, revision: box.revision },
          () =>
            write(
              view,
              'platform.mail_box_password($1,$2,$3,$4,$5,$6,$7)',
              [
                company,
                box.connection_id,
                box.revision,
                key.version,
                ...sealedValues(key),
              ],
              said('The mailbox has its new password.'),
            ),
        );
      },
      { seal: (view, thing, _ask, value) => seal(view, thing, value) },
    ),
    onBox('wordMailbox', async (view, box, company, given, filled) => {
      const now = {
        name: box.sender_name,
        signature: box.signature,
        answersTo: box.answers_to,
        dayLimit: box.day_limit,
      };
      const problem = filled ? wordsProblem(given) : null;
      if (!filled || problem)
        return {
          kind: 'ask',
          parts: [ofBox(box)],
          starts: {
            name: now.name ?? '',
            signature: now.signature ?? '',
            answersTo: now.answersTo ?? '',
            dayLimit: String(now.dayLimit),
          },
          problem,
        };
      const words = wordsOf(given);
      const was = wordsShown(now);
      const changes = wordsShown(words).flatMap(([label, becomes], at) =>
        becomes === was[at]![1]
          ? []
          : [{ label, now: was[at]![1] ?? '', becomes: becomes ?? '' }],
      );
      if (!changes.length)
        return { kind: 'nothing', says: 'This is how it is already.' };
      return review(
        [ofBox(box), { kind: 'changes', rows: changes }],
        { box: box.connection_id, revision: box.revision, words },
        () =>
          write(
            view,
            'platform.mail_box_words($1,$2,$3,$4)',
            [company, box.connection_id, box.revision, words],
            said('The mailbox is changed.'),
          ),
      );
    }),
    onBox(
      'testMailbox',
      async (view, box, company) => {
        if (box.stands !== 'live' && box.stands !== 'needsTest')
          return refused('unavailable', `${MAILBOX_STANDS[box.stands]}.`);
        const left = box.day_limit - box.handed_today - box.waiting;
        return review(
          [
            ofBox(box),
            follows(
              `One email goes to ${box.address} itself, and to nobody else. It says that it is a test.`,
              `${String(Math.max(0, left))} of ${String(box.day_limit)} emails are left today, this one with them.`,
            ),
          ],
          { box: box.connection_id, revision: box.revision },
          ({ requestKey }) =>
            write(
              view,
              'platform.mail_box_test($1,$2,$3,$4)',
              [
                company,
                box.connection_id,
                box.revision,
                openedRecordKey(requestKey, 'mailbox test'),
              ],
              said(
                `A test is on its way to ${box.address}. Look there, and in the lists of your mail, what became of it.`,
                ...(box.stands === 'needsTest'
                  ? [
                      'When it is there, read who it is from and press “Who the test is from”. No paper goes before that.',
                    ]
                  : []),
              ),
            ),
        );
      },
      {
        did: async (view, thing, requestKey) => {
          const mail = await mailOf(view, {
            ...thing,
            rowId: openedRecordKey(requestKey, 'mailbox test'),
          });
          return mail && said(`${EMAIL_OUTCOMES[mail.state]}.`);
        },
      },
    ),
    onBox('seeSender', async (view, box, company, given, filled) => {
      if (box.stands === 'live')
        return {
          kind: 'nothing',
          says: 'Nothing is asked of this mailbox: papers may go from it.',
        };
      if (box.stands !== 'needsTest')
        return refused('unavailable', `${MAILBOX_STANDS[box.stands]}.`);
      const sender = (given.sender ?? '').trim();
      if (!filled || !isEmailAddress(sender))
        return {
          kind: 'ask',
          parts: [
            follows(
              'Open the test where it arrived, read which address stands there as the sender, and type that one. Microsoft names an address for the account, but only the email shows from which one it really comes.',
            ),
          ],
          starts: {},
          problem: filled ? 'Fill in one email address.' : null,
        };
      if (sender.toLowerCase() !== box.address.toLowerCase())
        return refused(...MAIL_REFUSED['mail.senderOther']!);
      return review(
        [
          ofBox(box),
          facts([['The test came from', sender]]),
          follows('Papers may go from this mailbox after that.'),
        ],
        { box: box.connection_id, revision: box.revision, sender },
        () =>
          write(
            view,
            'platform.mail_box_words($1,$2,$3,$4)',
            [company, box.connection_id, box.revision, { senderSeen: sender }],
            said('Written down. Papers may go from this mailbox now.'),
          ),
      );
    }),
    onBox('takeOverMailbox', async (view, box, company) =>
      box.person_here
        ? refused(...MAIL_REFUSED['mail.personThere']!)
        : review(
            [ofBox(box), follows('It becomes yours.', SIGN)],
            { box: box.connection_id, revision: box.revision },
            () =>
              write(
                view,
                'platform.mail_box_take_over($1,$2,$3)',
                [company, box.connection_id, box.revision],
                said('The mailbox is yours.', SIGN),
              ),
          ),
    ),
    onBox('endMailbox', async (view, box, company) =>
      review(
        [
          ofBox(box),
          follows(
            box.sender === 'outlook'
              ? 'Its key is thrown away here and nothing goes from it any more. Take this app away at Microsoft too: myaccount.microsoft.com, “Apps”.'
              : 'Its password is thrown away and nothing goes from it any more.',
            `${box.waiting ? `${String(box.waiting)} ${box.waiting === 1 ? 'email that waits is' : 'emails that wait are'}` : 'What waits by then is'} stopped and told in “Mail that did not arrive”.`,
          ),
        ],
        { box: box.connection_id, revision: box.revision },
        () =>
          write(
            view,
            'platform.mail_box_end($1,$2,$3)',
            [company, box.connection_id, box.revision],
            said('The mailbox is ended.'),
          ),
      ),
    ),
    settle(true),
    settle(false),
    engine('takeBackMail', {
      may: mayAnswer,
      read: async (view, thing) => {
        const mail = await mailOf(view, thing);
        if (!mail) return refused('notFound');
        if (mail.state !== 'waiting' && mail.state !== 'later')
          return {
            kind: 'nothing',
            says: `${EMAIL_OUTCOMES[mail.state]}. Only an email that waits can be taken back.`,
          };
        return review(
          [ofMail(mail), follows('It is stopped and never goes.')],
          { mail: mail.message_id, state: mail.state },
          () =>
            write(
              view,
              'platform.mail_withdraw($1)',
              [mail.message_id],
              said('It is stopped. Nothing went.'),
            ),
        );
      },
    }),
    engine('stopAddress', {
      may: maySend,
      read: async (view, { company }, given, { filled }) => {
        const { address = '', reason = '' } = given;
        const problem =
          filled && !isEmailAddress(address)
            ? 'Fill in one email address.'
            : null;
        if (!filled || problem)
          return { kind: 'ask', parts: [], starts: {}, problem };
        return review(
          [
            facts([
              ['Address', address],
              ['Reason', reason],
            ]),
            follows(
              'It gets no more mail from this company. An email that waits for it is stopped.',
            ),
          ],
          { address, reason },
          () =>
            write(
              view,
              'platform.mail_stop_put($1,$2,$3)',
              [company, address, reason],
              said(`${address} gets no more mail from this company.`),
            ),
        );
      },
    }),
    engine('allowAddress', {
      may: maySend,
      read: async (view, { company, rowId }, given, { filled }) => {
        if (!company || !rowId || !UUID.test(rowId)) return refused('notFound');
        const stop = await reading(
          view,
          async (client) =>
            (
              await client.query<{ why: keyof typeof STOP_WHY; open: boolean }>(
                'SELECT why, lifted_at IS NULL AS open FROM north_star_internal.mail_stops_read($1) WHERE stop_id = $2',
                [company, rowId],
              )
            ).rows[0],
        );
        if (!stop) return refused('notFound');
        if (!stop.open)
          return { kind: 'nothing', says: 'It gets mail again already.' };
        // The address stands in the row, for who may see it; not here again.
        const why = facts([['Stopped because', STOP_WHY[stop.why]]]);
        if (!filled)
          return { kind: 'ask', parts: [why], starts: {}, problem: null };
        return review(
          [why, follows('This address gets mail from this company again.')],
          { stop: rowId, reason: given.reason ?? '' },
          () =>
            write(
              view,
              'platform.mail_stop_lift($1,$2,$3)',
              [company, rowId, given.reason],
              said('It gets mail again.'),
            ),
        );
      },
    }),
  ];
}
