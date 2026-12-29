/**
 * MAIL-1, slice 2: what each answer of Microsoft means, who signed in, and that
 * no caller ever holds a key. Everything is a recorded or made-up answer.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';

import {
  keyringFromText,
  MemorySecretSlotStore,
  sealSecret,
  SecretResolver,
  type SecretSlotRef,
} from '../../packages/postgres-provider/src/connector-secrets.js';
import {
  buildConnectorRequest,
  RecordedTransport,
} from '../../packages/postgres-provider/src/connector-transport.js';
import {
  deliverThroughOutlook,
  OUTLOOK,
  outlookPerson,
  outlookSignInUrl,
  renewOutlookKey,
} from '../../packages/postgres-provider/src/mail-outlook.js';
import { MAIL_CLOCKS } from '../../packages/postgres-provider/src/mail-server-transport.js';
import { loadConnectorFixtures } from '../helpers/connector-fixtures.js';
import {
  claimsOf,
  idToken,
  OUTLOOK_APP,
  SECRETS,
  SIGNING_KEY,
  standInOutlook,
  TENANT,
  type OutlookTurn,
} from '../helpers/stand-in-outlook.js';

const slot = (name: string): SecretSlotRef => ({
  tenantId: '1'.repeat(8),
  environmentId: '2'.repeat(8),
  companyId: '3'.repeat(8),
  connectionId: '4'.repeat(8),
  slot: name,
});
const keyring = keyringFromText(`k=${randomBytes(32).toString('base64')}`)!;
const resolver = () => {
  const store = new MemorySecretSlotStore();
  for (const [name, value] of [
    ['access', SECRETS.access],
    ['app_secret', SECRETS.app],
    ['refresh', SECRETS.refresh],
  ] as const)
    store.put(slot(name), sealSecret(keyring, slot(name), 1, value));
  return new SecretResolver({ status: 'ready', keyring }, store);
};
const deliver = async (
  turns: readonly OutlookTurn[],
  over: Partial<Parameters<typeof deliverThroughOutlook>[0]> = {},
) => {
  const outlook = standInOutlook();
  outlook.state.turns.push(...turns);
  const asked: boolean[] = [];
  const answer = await deliverThroughOutlook({
    transport: outlook.app.transport(resolver()),
    correlationId: 'one',
    message: Buffer.from('Subject: Fee note\r\n\r\nHello'),
    access: slot('access'),
    ready: (fresh) => {
      asked.push(fresh);
      return Promise.resolve('ready');
    },
    began: { monotonic: MAIL_CLOCKS.monotonic(), wall: MAIL_CLOCKS.wall() },
    clocks: MAIL_CLOCKS,
    ...over,
  }).catch((error: { code?: string }) => error.code);
  return { answer, asked, ...outlook.state };
};

test('MAIL-1: Outlook: what each answer means', async () => {
  for (const [turns, wanted] of [
    [[{ status: 202 }], { outcome: 'sent' }],
    [
      [{ status: 429, headers: { 'retry-after': '90' } }],
      { outcome: 'later', reason: 'serverBusy', wait: 90 },
    ],
    [
      [{ status: 429, headers: { 'retry-after': 'soon' } }],
      { outcome: 'later', reason: 'serverBusy' },
    ],
    [[{ status: 403 }], { outcome: 'notSent', reason: 'senderRefused' }],
    [[{ status: 400 }], { outcome: 'notSent', reason: 'messageRefused' }],
    [[{ status: 413 }], { outcome: 'notSent', reason: 'messageTooLarge' }],
    // Nobody knows: never "later".
    [[{ status: 500, took: true }], 'MAIL_UNKNOWN'],
    [[{ status: 503 }], 'MAIL_UNKNOWN'],
    [[{ status: 200 }], 'MAIL_UNKNOWN'],
    [[{ silent: true, took: true }], 'MAIL_UNKNOWN'],
  ] as const satisfies readonly (readonly [readonly OutlookTurn[], unknown])[])
    assert.deepEqual((await deliver(turns)).answer, wanted);
});

test('MAIL-1: Outlook: a key that is not taken is renewed once, then the person is asked', async () => {
  const once = await deliver([{ status: 401 }, { status: 202 }]);
  assert.deepEqual(
    [once.answer, once.asked],
    [{ outcome: 'sent' }, [false, true]],
  );
  const twice = await deliver([{ status: 401 }, { status: 401 }]);
  assert.deepEqual(twice.answer, {
    outcome: 'later',
    reason: 'signInRefused',
    pause: 'signInRefused',
  });
  assert.equal(twice.calls.length, 2);
});

test('MAIL-1: Outlook: without a key, or too late, nothing is handed over', async () => {
  for (const [key, wanted] of [
    ['appRefused', { outcome: 'later', reason: 'appRefused' }],
    ['notReached', { outcome: 'later', reason: 'serverNotReached' }],
    [
      'signInAgain',
      { outcome: 'later', reason: 'signInRefused', pause: 'signInRefused' },
    ],
  ] as const) {
    const none = await deliver([], { ready: () => Promise.resolve(key) });
    assert.deepEqual([none.answer, none.calls], [wanted, []]);
  }
  for (const slept of ['monotonic', 'wall'] as const) {
    const late = await deliver([], {
      began: {
        monotonic:
          MAIL_CLOCKS.monotonic() - (slept === 'monotonic' ? 61_000 : 0),
        wall: MAIL_CLOCKS.wall() - (slept === 'wall' ? 61_000 : 0),
      },
    });
    assert.deepEqual(
      [late.answer, late.calls],
      [{ outcome: 'later', reason: 'serverNotReached' }, []],
    );
  }
  const large = await deliver([], { message: Buffer.alloc(3_500_000) });
  assert.deepEqual(large.answer, {
    outcome: 'notSent',
    reason: 'messageTooLarge',
  });
});

test('MAIL-1: a call for a key gives the caller no key, and refuses one who keeps none', async () => {
  const transport = new RecordedTransport(
    loadConnectorFixtures('mail-outlook', 'renew'),
    {
      resolver: resolver(),
      fills: { access: () => SECRETS.access, refresh: () => SECRETS.refresh },
    },
  );
  const request = {
    operationId: 'token',
    correlationId: 'one',
    form: {
      client_id: OUTLOOK_APP.clientId,
      grant_type: 'refresh_token',
      scope:
        'openid email offline_access https://graph.microsoft.com/Mail.Send',
    },
    connection: {
      connectorId: OUTLOOK.connectorId,
      formSecrets: {
        client_secret: slot('app_secret'),
        refresh_token: slot('refresh'),
      },
    },
  };
  await assert.rejects(transport.send(OUTLOOK, request), {
    code: 'connector.keysNotKept',
  });
  const kept: string[] = [];
  let after: { reveal(): string } | undefined;
  const answer = await transport.send(OUTLOOK, {
    ...request,
    keep: (keys) => {
      kept.push(keys.access_token!.reveal(), keys.refresh_token!.reveal());
      after = keys.access_token;
    },
  });
  assert.deepEqual(kept, [SECRETS.access, SECRETS.refresh]);
  assert.doesNotMatch(JSON.stringify(answer), /made up/u);
  assert.throws(() => after!.reveal(), { code: 'connector.secretScopeEnded' });
  // What whoever keeps them throws carries none of them either.
  await assert.rejects(
    transport.send(OUTLOOK, {
      ...request,
      keep: (keys) => {
        throw new Error(`could not keep ${keys.refresh_token!.reveal()}`);
      },
    }),
    (error: Error) => !error.message.includes(SECRETS.refresh),
  );
  const refused = await renewOutlookKey(
    new RecordedTransport(loadConnectorFixtures('mail-outlook', 'ended'), {
      resolver: resolver(),
    }),
    'one',
    OUTLOOK_APP.clientId,
    { appSecret: slot('app_secret'), refresh: slot('refresh') },
    () => assert.fail('there is no key to keep'),
  );
  assert.deepEqual(refused, { kind: 'refused', signInAgain: true });
  // Ours, and no reason to ask a person to sign in again.
  const ours = await renewOutlookKey(
    new RecordedTransport(
      loadConnectorFixtures('mail-outlook', 'app-key-ended'),
      { resolver: resolver() },
    ),
    'one',
    OUTLOOK_APP.clientId,
    { appSecret: slot('app_secret'), refresh: slot('refresh') },
    () => assert.fail('there is no key to keep'),
  );
  assert.deepEqual(ours, {
    kind: 'refused',
    signInAgain: false,
    appRefused: 7000222,
  });
});

test('MAIL-1: an email goes to its one address as text, and only there', () => {
  const built = buildConnectorRequest(OUTLOOK, {
    operationId: 'send',
    correlationId: 'one',
    body: 'U3ViamVjdA==',
  });
  assert.equal(built.url.href, 'https://graph.microsoft.com/v1.0/me/sendMail');
  assert.equal(built.contentType, 'text/plain');
  assert.deepEqual(OUTLOOK.allowedHosts, [
    'graph.microsoft.com',
    'login.microsoftonline.com',
  ]);
});

test('MAIL-1: who signed in is what Microsoft signed, for this app and this sign-in', () => {
  const nonce = 'n'.repeat(43);
  const asked = { clientId: OUTLOOK_APP.clientId, nonce, now: Date.now() };
  const person = (token: string) => outlookPerson(token, [SIGNING_KEY], asked);
  assert.deepEqual(person(idToken(claimsOf(nonce))), {
    account: `${TENANT}:person-of-the-office`,
    address: 'office@harbour.example',
  });
  // An account without an address is told as that, never guessed.
  for (const email of [undefined, 'two@a.example, b@c.example', 7])
    assert.equal(person(idToken(claimsOf(nonce, { email })))?.address, null);
  for (const over of [
    { nonce: 'another' },
    { aud: 'another-app' },
    { exp: Math.floor(Date.now() / 1000) - 600 },
    { nbf: Math.floor(Date.now() / 1000) + 600 },
    { iss: `https://login.example/${TENANT}/v2.0` },
    { iss: `https://login.microsoftonline.com/${TENANT}/v2.0/more` },
    { sub: '' },
    { sub: 'a:b:c:d:e:f' },
  ])
    assert.equal(
      person(idToken(claimsOf(nonce, over))),
      null,
      JSON.stringify(over),
    );
  const good = idToken(claimsOf(nonce));
  const [head, , signature] = good.split('.');
  const forged = Buffer.from(
    JSON.stringify(claimsOf(nonce, { email: 'other@bad.example' })),
  ).toString('base64url');
  assert.equal(person(`${head!}.${forged}.${signature!}`), null);
  assert.equal(
    person(idToken(claimsOf(nonce), { alg: 'none', kid: 'key-1' })),
    null,
  );
  assert.equal(
    person(idToken(claimsOf(nonce), { alg: 'RS256', kid: 'other' })),
    null,
  );
  assert.equal(outlookPerson(good, [], asked), null);
  assert.equal(person('no token'), null);
});

test('MAIL-1: the address to sign in at asks for sending and for no mail to read', () => {
  const url = new URL(
    outlookSignInUrl({
      ...OUTLOOK_APP,
      state: 's',
      nonce: 'n',
      verifier: 'the verifier',
    }),
  );
  assert.equal(url.host, 'login.microsoftonline.com');
  assert.deepEqual(url.searchParams.get('scope')!.split(' '), [
    'openid',
    'email',
    'offline_access',
    'https://graph.microsoft.com/Mail.Send',
  ]);
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(!url.href.includes('verifier'));
});
