/**
 * MAIL-1, slice 2: Microsoft as recorded answers. The two calls for a key and
 * the signing keys go through the product's own `RecordedTransport`, so what is
 * sent has to be exactly what was recorded and a key never reaches the caller.
 * The send call is answered in turn: each email differs, so its words are read
 * here and counted instead. The key pair of the ID token is made for the run.
 */
import { generateKeyPairSync, sign } from 'node:crypto';

import type { SecretResolver } from '../../packages/postgres-provider/src/connector-secrets.js';
import {
  buildConnectorRequest,
  ConnectorTransportError,
  RecordedTransport,
  type ConnectorResponse,
  type ConnectorTransport,
} from '../../packages/postgres-provider/src/connector-transport.js';
import type { OutlookApp } from '../../packages/postgres-provider/src/mail-outbox-work.js';
import { loadConnectorFixtures } from './connector-fixtures.js';

export const OUTLOOK_APP = {
  clientId: 'made-up-app',
  redirect: 'https://erp.harbour.example/steps/back',
} as const;
export const TENANT = '11111111-2222-4333-8444-555555555555';
export const SECRETS = {
  app: 'made up app word',
  access: 'made up short key',
  refresh: 'made up lasting key',
} as const;

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
export const SIGNING_KEY = {
  ...publicKey.export({ format: 'jwk' }),
  kid: 'key-1',
  use: 'sig',
};
const part = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');
export function idToken(
  claims: Readonly<Record<string, unknown>>,
  head: Readonly<Record<string, unknown>> = { alg: 'RS256', kid: 'key-1' },
): string {
  const said = `${part(head)}.${part(claims)}`;
  return `${said}.${sign('RSA-SHA256', Buffer.from(said), privateKey).toString('base64url')}`;
}
export const claimsOf = (
  nonce: string,
  over: Readonly<Record<string, unknown>> = {},
) => ({
  iss: `https://login.microsoftonline.com/${TENANT}/v2.0`,
  aud: OUTLOOK_APP.clientId,
  nonce,
  exp: Math.floor(Date.now() / 1000) + 3600,
  sub: 'person-of-the-office',
  email: 'office@harbour.example',
  ...over,
});

export type OutlookTurn =
  | {
      readonly status: number;
      readonly headers?: Record<string, string>;
      /** It took the email, whatever it answers. */
      readonly took?: true;
    }
  /** No answer comes back. */
  | { readonly silent: true; readonly took?: true };

export function standInOutlook() {
  const state = {
    /** Which recorded answers a call for a key gets: a folder of fixtures. */
    scenario: 'connect' as 'connect' | 'renew' | 'ended' | 'app-key-ended',
    /** What the ID token of the next sign-in says. */
    claims: claimsOf('') as Record<string, unknown>,
    /** The answers to the next sends; after them 202. */
    turns: [] as OutlookTurn[],
    taken: [] as string[],
    /** Each call, by its operation. */
    calls: [] as string[],
    /** The keys a send was signed with. */
    signedWith: [] as string[],
  };
  const transport = (keys: SecretResolver): ConnectorTransport => ({
    kind: 'recorded',
    async send(definition, request): Promise<ConnectorResponse> {
      state.calls.push(request.operationId);
      if (request.operationId !== 'send')
        return new RecordedTransport(
          loadConnectorFixtures('mail-outlook', state.scenario),
          {
            resolver: keys,
            fills: {
              access: () => SECRETS.access,
              refresh: () => SECRETS.refresh,
              idToken: () => idToken(state.claims),
              modulus: () => SIGNING_KEY.n!,
            },
          },
        ).send(definition, request);
      // The product's own check of host, size and shape.
      const built = buildConnectorRequest(definition, request);
      if (built.url.href !== 'https://graph.microsoft.com/v1.0/me/sendMail')
        throw new Error('another address');
      await keys.use(request.connection!.secret!, 'provider-request', (key) => {
        state.signedWith.push(key.reveal());
      });
      const turn = state.turns.shift() ?? { status: 202, took: true };
      if (turn.took)
        state.taken.push(Buffer.from(built.body!, 'base64').toString('latin1'));
      if ('silent' in turn)
        throw new ConnectorTransportError(
          'connector.timeout',
          request.correlationId,
        );
      return { status: turn.status, headers: turn.headers ?? {}, body: '' };
    },
  });
  return {
    state,
    app: {
      ...OUTLOOK_APP,
      clientSecret: SECRETS.app,
      transport,
    } satisfies OutlookApp,
  };
}
