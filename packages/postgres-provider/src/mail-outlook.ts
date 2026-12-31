/**
 * MAIL-1, slice 2: a mailbox at Microsoft. What is said to its two hosts, and
 * what each answer means, all through `connector-transport.ts`: no other way out,
 * no URL built here but the one the PERSON follows to sign in.
 *
 * | What Microsoft answers                                  | Answer          |
 * |---------------------------------------------------------|-----------------|
 * | the key cannot be renewed: nothing was handed over yet  | later           |
 * | `invalid_client`: OUR key at Microsoft, not theirs      | later           |
 * | `invalid_grant`, or 401 again with a fresh key          | later, `pause`  |
 * | 202                                                     | sent            |
 * | 429                                                     | later, not      |
 * |                                                         | before its time |
 * | 400, 403, 404, 413                                      | notSent         |
 * | 5xx, any other answer, or anything the send call throws | it THROWS:      |
 * |                                                         | unknown         |
 *
 * The one right on mail is `Mail.Send`. Account and address come from the signed
 * ID token and are never typed.
 */
import {
  createHash,
  createPublicKey,
  verify,
  type JsonWebKey,
} from 'node:crypto';

import { isEmailAddress } from '../../canonical-model/src/document-email.js';
import type { SecretSlotRef, SecretValue } from './connector-secrets.js';
import {
  ConnectorTransportError,
  type ConnectorResponse,
  type ConnectorTransport,
  type ConnectorTransportDefinition,
} from './connector-transport.js';
import {
  MAIL_ATTEMPT_MS,
  MailUnknownError,
  type MailClocks,
} from './mail-server-transport.js';

export const OUTLOOK_CONNECTOR = 'mail-outlook';
const LOGIN = 'login.microsoftonline.com';
export const OUTLOOK: ConnectorTransportDefinition = {
  connectorId: OUTLOOK_CONNECTOR,
  allowedHosts: ['graph.microsoft.com', LOGIN],
  auth: { scheme: 'bearer' },
  responseHeaders: ['retry-after'],
  operations: {
    /** The whole email in base64, as text; 202 is "taken", not "arrived". */
    send: {
      method: 'POST',
      host: 'graph.microsoft.com',
      path: '/v1.0/me/sendMail',
      encoding: 'text',
      deadlineMs: 5 * 60_000,
      maxRequestBytes: 4_000_000,
      maxResponseBytes: 65_536,
    },
    token: {
      method: 'POST',
      host: LOGIN,
      path: '/common/oauth2/v2.0/token',
      encoding: 'form',
      deadlineMs: 20_000,
      maxRequestBytes: 32_768,
      maxResponseBytes: 65_536,
      answersWithKeys: [
        { member: 'access_token', required: true },
        { member: 'refresh_token', required: false },
        { member: 'id_token', required: false },
      ],
    },
    signingKeys: {
      method: 'GET',
      host: LOGIN,
      path: '/common/discovery/v2.0/keys',
      deadlineMs: 20_000,
      maxRequestBytes: 0,
      maxResponseBytes: 262_144,
    },
  },
};
/** Sign the person in, name their address, a lasting key, and sending. */
export const OUTLOOK_SCOPES =
  'openid email offline_access https://graph.microsoft.com/Mail.Send';

/** Where the person goes to sign in. It holds no secret: the challenge is the
 * digest of the verifier, and the state says nothing. */
export const outlookSignInUrl = (asked: {
  readonly clientId: string;
  readonly redirect: string;
  readonly state: string;
  readonly nonce: string;
  readonly verifier: string;
}): string =>
  `https://${LOGIN}/common/oauth2/v2.0/authorize?${new URLSearchParams({
    client_id: asked.clientId,
    response_type: 'code',
    redirect_uri: asked.redirect,
    response_mode: 'query',
    scope: OUTLOOK_SCOPES,
    state: asked.state,
    nonce: asked.nonce,
    code_challenge: createHash('sha256')
      .update(asked.verifier)
      .digest('base64url'),
    code_challenge_method: 'S256',
    // The mailbox is chosen there, never taken from whoever is signed in.
    prompt: 'select_account',
  }).toString()}`;

export interface OutlookPerson {
  /** Tenant and person: `sub` is one person at one registered app, for good. */
  readonly account: string;
  /** Null: the account names no address, and none is ever typed for it. */
  readonly address: string | null;
}
const CLOCK_SKEW_S = 300;
/** Who signed in, or null: the token is not Microsoft's, not for this app, not
 * for this sign-in or not of now. */
export function outlookPerson(
  token: string,
  keys: readonly unknown[],
  asked: {
    readonly clientId: string;
    readonly nonce: string;
    readonly now: number;
  },
): OutlookPerson | null {
  try {
    const [head, claims, signature, ...more] = token.split('.');
    if (!head || !claims || !signature || more.length) return null;
    const read = (part: string) =>
      JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<
        string,
        unknown
      >;
    const { alg, kid } = read(head);
    const key = (keys as readonly (JsonWebKey & { kid?: string })[]).find(
      (one) => one.kid === kid && one.kty === 'RSA',
    );
    // The algorithm is ours to name, never the token's.
    if (
      alg !== 'RS256' ||
      typeof kid !== 'string' ||
      !key ||
      !verify(
        'RSA-SHA256',
        Buffer.from(`${head}.${claims}`),
        createPublicKey({ key, format: 'jwk' }),
        Buffer.from(signature, 'base64url'),
      )
    )
      return null;
    const { iss, aud, nonce, exp, nbf, sub, email } = read(claims);
    const seconds = asked.now / 1000;
    const tenant =
      /^https:\/\/login\.microsoftonline\.com\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\/v2\.0$/u.exec(
        String(iss),
      )?.[1];
    if (
      !tenant ||
      aud !== asked.clientId ||
      nonce !== asked.nonce ||
      typeof exp !== 'number' ||
      exp < seconds - CLOCK_SKEW_S ||
      (nbf !== undefined &&
        (typeof nbf !== 'number' || nbf > seconds + CLOCK_SKEW_S)) ||
      typeof sub !== 'string' ||
      !/^[A-Za-z0-9_-]{8,120}$/u.test(sub)
    )
      return null;
    return {
      account: `${tenant}:${sub}`,
      address:
        typeof email === 'string' && isEmailAddress(email) ? email : null,
    };
  } catch {
    return null;
  }
}

/** The mail process's own secrets for one call, by their slots. */
export interface OutlookSlots {
  readonly appSecret: SecretSlotRef;
  readonly refresh: SecretSlotRef;
  readonly access: SecretSlotRef;
}
export interface OutlookKeys {
  readonly access: SecretValue;
  readonly refresh?: SecretValue;
  readonly idToken?: SecretValue;
  readonly seconds: number;
}
const parsed = (body: string): Record<string, unknown> => {
  try {
    const value: unknown = JSON.parse(body);
    return value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
};
/** One call for a key; `refused` is an answer, a throw is no answer at all. */
async function askForKey(
  transport: ConnectorTransport,
  correlationId: string,
  form: Readonly<Record<string, string>>,
  formSecrets: Readonly<Record<string, SecretSlotRef>>,
  keep: (keys: Omit<OutlookKeys, 'seconds'>) => Promise<void> | void,
): Promise<
  | { readonly kind: 'kept'; readonly seconds: number }
  | {
      readonly kind: 'refused';
      readonly signInAgain: boolean;
      /** The app itself is refused, by its own key: no person can mend that.
       * Microsoft's number for why (7000222: it ran out), or 0. */
      readonly appRefused?: number;
    }
> {
  const answer = await transport.send(OUTLOOK, {
    operationId: 'token',
    correlationId,
    form,
    connection: { connectorId: OUTLOOK_CONNECTOR, formSecrets },
    keep: (keys) =>
      keep({
        access: keys.access_token!,
        ...(keys.refresh_token && { refresh: keys.refresh_token }),
        ...(keys.id_token && { idToken: keys.id_token }),
      }),
  });
  const {
    error,
    error_codes: codes,
    expires_in: seconds,
  } = parsed(answer.body);
  const [code] = Array.isArray(codes) ? (codes as unknown[]) : [];
  return answer.status === 200
    ? { kind: 'kept', seconds: typeof seconds === 'number' ? seconds : 0 }
    : {
        kind: 'refused',
        signInAgain:
          answer.status === 400 &&
          (error === 'invalid_grant' || error === 'interaction_required'),
        ...(error === 'invalid_client' && {
          appRefused: Number.isSafeInteger(code) ? (code as number) : 0,
        }),
      };
}
export const renewOutlookKey = (
  transport: ConnectorTransport,
  correlationId: string,
  clientId: string,
  slots: Pick<OutlookSlots, 'appSecret' | 'refresh'>,
  keep: Parameters<typeof askForKey>[4],
) =>
  askForKey(
    transport,
    correlationId,
    {
      client_id: clientId,
      grant_type: 'refresh_token',
      scope: OUTLOOK_SCOPES,
    },
    { client_secret: slots.appSecret, refresh_token: slots.refresh },
    keep,
  );
export const exchangeOutlookCode = (
  transport: ConnectorTransport,
  correlationId: string,
  app: { readonly clientId: string; readonly redirect: string },
  slots: {
    readonly appSecret: SecretSlotRef;
    readonly code: SecretSlotRef;
    readonly verifier: SecretSlotRef;
  },
  keep: Parameters<typeof askForKey>[4],
) =>
  askForKey(
    transport,
    correlationId,
    {
      client_id: app.clientId,
      grant_type: 'authorization_code',
      redirect_uri: app.redirect,
      scope: OUTLOOK_SCOPES,
    },
    {
      client_secret: slots.appSecret,
      code: slots.code,
      code_verifier: slots.verifier,
    },
    keep,
  );
export const outlookSigningKeys = async (
  transport: ConnectorTransport,
  correlationId: string,
): Promise<readonly unknown[]> => {
  const { status, body } = await transport.send(OUTLOOK, {
    operationId: 'signingKeys',
    correlationId,
  });
  const { keys } = parsed(body);
  return status === 200 && Array.isArray(keys) ? (keys as unknown[]) : [];
};

/** Refused by our own side before anything was sent. */
const NOTHING_SENT: ReadonlySet<string> = new Set([
  'connector.requestTooLarge',
  'connector.secretsNotConfigured',
  'connector.secretMissing',
  'connector.secretUnreadable',
  'connector.secretWithoutResolver',
  'connector.realProviderOutsideDemo',
]);

export interface OutlookAnswer {
  readonly outcome: 'sent' | 'notSent' | 'later';
  readonly reason?: string;
  readonly pause?: 'signInRefused';
  /** Not before so many seconds. */
  readonly wait?: number;
}
export async function deliverThroughOutlook(delivery: {
  readonly transport: ConnectorTransport;
  readonly correlationId: string;
  readonly message: Buffer;
  readonly access: SecretSlotRef;
  /** Puts a fresh key into `access`: `fresh` even where one stands. */
  readonly ready: (
    fresh: boolean,
  ) => Promise<'ready' | 'notReached' | 'signInAgain' | 'appRefused'>;
  readonly began: { readonly monotonic: number; readonly wall: number };
  readonly clocks: MailClocks;
}): Promise<OutlookAnswer> {
  const { transport, correlationId, access, ready, began, clocks } = delivery;
  const body = delivery.message.toString('base64');
  for (const fresh of [false, true]) {
    const key = await ready(fresh);
    if (key === 'signInAgain')
      return {
        outcome: 'later',
        reason: 'signInRefused',
        pause: 'signInRefused',
      };
    // Not a pause: it goes on by itself once our key is renewed.
    if (key === 'appRefused') return { outcome: 'later', reason: 'appRefused' };
    if (key === 'notReached')
      return { outcome: 'later', reason: 'serverNotReached' };
    // The last moment at which it surely has not gone, on both clocks.
    if (
      Math.max(
        clocks.monotonic() - began.monotonic,
        clocks.wall() - began.wall,
      ) >= MAIL_ATTEMPT_MS
    )
      return { outcome: 'later', reason: 'serverNotReached' };
    let answer: ConnectorResponse;
    try {
      answer = await transport.send(OUTLOOK, {
        operationId: 'send',
        correlationId,
        body,
        connection: { connectorId: OUTLOOK_CONNECTOR, secret: access },
      });
    } catch (error) {
      const code = error instanceof ConnectorTransportError ? error.code : '';
      if (!NOTHING_SENT.has(code)) throw new MailUnknownError();
      return code === 'connector.requestTooLarge'
        ? { outcome: 'notSent', reason: 'messageTooLarge' }
        : code === 'connector.realProviderOutsideDemo'
          ? { outcome: 'notSent', reason: 'mailClosed' }
          : { outcome: 'later', reason: 'keyNotReadable' };
    }
    switch (answer.status) {
      case 202:
        return { outcome: 'sent' };
      case 401:
        // Not taken. Once more with a fresh key, then the person is asked.
        continue;
      case 429: {
        const wait = Number(answer.headers['retry-after']);
        return {
          outcome: 'later',
          reason: 'serverBusy',
          ...(Number.isInteger(wait) &&
            wait > 0 && { wait: Math.min(wait, 86_400) }),
        };
      }
      case 403:
        return { outcome: 'notSent', reason: 'senderRefused' };
      case 400:
      case 404:
        return { outcome: 'notSent', reason: 'messageRefused' };
      case 413:
        return { outcome: 'notSent', reason: 'messageTooLarge' };
      default:
        throw new MailUnknownError();
    }
  }
  return { outcome: 'later', reason: 'signInRefused', pause: 'signInRefused' };
}
