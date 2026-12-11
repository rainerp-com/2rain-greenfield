/**
 * INT-1b: connection secrets (design note INTEGRATIONS §3.2, I3; design read
 * amendment 6). A canary secret is sealed into a slot, resolved, and pushed
 * through every way a value leaves the process — a log line, an error, a
 * browser JSON response, a model request — and must appear in none.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { format, inspect } from 'node:util';

import { json } from '../../apps/api/src/staff-protocol.js';
import { ModelKey } from '../../packages/operations-agent/src/keys.js';
import { openAiModel } from '../../packages/operations-agent/src/openai-model.js';
import { StructuredLogger } from '../../packages/observability/src/logger.js';
import {
  ConnectorSecretError,
  keyringFromText,
  loadSecretKeyring,
  looksLikeCredential,
  MemorySecretSlotStore,
  SECRET_KEK_FILE_VARIABLE,
  SecretResolver,
  type SecretSlotRef,
  type SecretValue,
} from '../../packages/postgres-provider/src/connector-secrets.js';

// Not credential-shaped, so the repository secret scan stays clean.
const CANARY = 'canary-int1b-plaintext-do-not-leak';

const SLOT: SecretSlotRef = {
  tenantId: '00000000-0000-4000-8000-000000000001',
  environmentId: '00000000-0000-4000-8000-000000000002',
  companyId: '00000000-0000-4000-8000-000000000003',
  connectionId: '00000000-0000-4000-8000-000000000004',
  slot: 'access_token',
};

function kekLine(id: string): string {
  return `${id}=${randomBytes(32).toString('base64')}`;
}

function ready(text = kekLine('kek-1')) {
  const keyring = keyringFromText(text);
  assert.ok(keyring);
  return { status: 'ready', keyring } as const;
}

async function withCanary<T>(
  fn: (secret: SecretValue) => Promise<T> | T,
): Promise<T> {
  const resolver = new SecretResolver(ready(), new MemorySecretSlotStore());
  await resolver.store(SLOT, CANARY);
  return resolver.use(SLOT, 'provider-request', fn);
}

test('INT-1b: a sealed slot resolves inside use, and its value is gone once use returns', async () => {
  let escaped: SecretValue | undefined;
  const seen = await withCanary((secret) => {
    escaped = secret;
    return secret.reveal();
  });
  assert.equal(seen, CANARY);
  assert.throws(() => escaped!.reveal(), /connector\.secretScopeEnded/u);
});

test('INT-1b: the secret value prints [secret] on every serialization path a log line or response takes', async () => {
  const lines: string[] = [];
  await withCanary((secret) => {
    const logger = new StructuredLogger({ sink: (line) => lines.push(line) });
    const context = { correlationId: 'c-1', traceId: 't-1' } as never;
    logger.info('connector.call', context, { token: String(secret) });
    logger.info('connector.call', context, { token: `${secret}` });
    logger.error('connector.failed', context, 'connector.unavailable', secret);
    lines.push(JSON.stringify({ secret }));
    lines.push(inspect({ secret }));
    lines.push(format('%s %o %j', secret, secret, { secret }));
    lines.push(JSON.stringify({ ...secret }));
    lines.push(JSON.stringify(structuredClone({ wrapped: { secret } })));
  });
  const joined = lines.join('\n');
  assert.ok(joined.includes('[secret]'));
  assert.equal(joined.includes(CANARY), false, 'the secret reached a log line');
});

test('INT-1b: an error thrown inside use that carries the plaintext reaches the caller redacted', async () => {
  const caught = await withCanary((secret) => {
    throw new Error(`provider said no to ${secret.reveal()}`);
  }).catch((error: unknown) => error);
  assert.ok(caught instanceof Error);
  assert.equal(
    `${caught.message}\n${caught.stack ?? ''}`.includes(CANARY),
    false,
    'the plaintext reached an error',
  );
  assert.match(caught.message, /\[secret\]/u);
});

test('INT-1b: a browser JSON response built from a connection never carries the secret', async () => {
  let body = '';
  await withCanary((secret) => {
    const response = {
      setHeader: () => undefined,
      end: (text: string) => {
        body = text;
      },
    } as unknown as ServerResponse;
    json(response, { connection: SLOT.connectionId, token: secret });
  });
  assert.equal(
    body.includes(CANARY),
    false,
    'the secret reached a browser response',
  );
  assert.match(body, /"token":"\[secret\]"/u);
});

test('INT-1b: a model request that is handed the secret carries [secret], never the value', async () => {
  const bodies: string[] = [];
  const server = createServer((request, response) => {
    let text = '';
    request.on('data', (chunk: Buffer) => (text += chunk.toString()));
    request.on('end', () => {
      bodies.push(text);
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ status: 'completed', output: [] }));
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  try {
    const { port } = server.address() as AddressInfo;
    const model = openAiModel({
      key: new ModelKey('local-stand-in-credential-0123456789'),
      modelId: 'gpt-test',
      effort: 'low',
      baseURL: `http://127.0.0.1:${String(port)}`,
    });
    await withCanary((secret) =>
      model.next({
        system: `Connection context: ${JSON.stringify({ slot: SLOT.slot, secret })}`,
        tools: [],
        conversation: [
          { role: 'user', text: `Map these columns. Token: ${secret}` },
        ],
      }),
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((done) => server.close(() => done()));
  }
  assert.equal(bodies.length, 1);
  assert.ok(bodies[0]!.includes('[secret]'));
  assert.equal(
    bodies[0]!.includes(CANARY),
    false,
    'the secret reached a model request',
  );
});

test('INT-1b: a sealed row moved to another connection, slot or version does not open', async () => {
  const store = new MemorySecretSlotStore();
  const resolver = new SecretResolver(ready(), store);
  await resolver.store(SLOT, CANARY);
  const row = (await store.read(SLOT))!;
  // INT-1a's generated `aad` column text, byte for byte.
  assert.equal(
    Buffer.from(row.aad).toString('utf8'),
    `${SLOT.tenantId}|${SLOT.environmentId}|${SLOT.companyId}|${SLOT.connectionId}|access_token|1`,
  );
  for (const other of [
    { ...SLOT, connectionId: '00000000-0000-4000-8000-0000000000ff' },
    { ...SLOT, companyId: '00000000-0000-4000-8000-0000000000fe' },
    { ...SLOT, slot: 'refresh_token' },
  ]) {
    store.put(other, row);
    await assert.rejects(
      resolver.use(other, 'provider-request', (secret) => secret.reveal()),
      (error: unknown) =>
        error instanceof ConnectorSecretError &&
        error.code === 'connector.secretUnreadable',
    );
  }
  store.put(SLOT, { ...row, version: row.version + 1 });
  await assert.rejects(
    resolver.use(SLOT, 'provider-request', (secret) => secret.reveal()),
    /connector\.secretUnreadable/u,
  );
});

test('INT-1b: a tampered ciphertext or an unknown key id does not open', async () => {
  const store = new MemorySecretSlotStore();
  const resolver = new SecretResolver(ready(), store);
  await resolver.store(SLOT, CANARY);
  const row = (await store.read(SLOT))!;
  const flipped = Buffer.from(row.ciphertext);
  flipped[flipped.length - 1]! ^= 1;
  store.put(SLOT, { ...row, ciphertext: flipped });
  await assert.rejects(
    resolver.use(SLOT, 'provider-request', () => 0),
    /secretUnreadable/u,
  );
  store.put(SLOT, { ...row, kekId: 'kek-9' });
  await assert.rejects(
    resolver.use(SLOT, 'provider-request', () => 0),
    /secretUnreadable/u,
  );
});

test('INT-1b: KEK rotation: the newest line seals, every line still opens', async () => {
  const first = kekLine('kek-1');
  const store = new MemorySecretSlotStore();
  await new SecretResolver(ready(first), store).store(SLOT, CANARY);
  const rotated = new SecretResolver(
    ready(`${first}\n${kekLine('kek-2')}`),
    store,
  );
  assert.equal(
    await rotated.use(SLOT, 'oauth-refresh', (s) => s.reveal()),
    CANARY,
  );
  assert.equal(await rotated.store(SLOT, 'next-value'), 2);
  assert.equal((await store.read(SLOT))!.kekId, 'kek-2');
  await assert.rejects(
    store.write(SLOT, { ...(await store.read(SLOT))!, version: 2 }),
    /secretVersionConflict/u,
  );
});

test('INT-1b: a missing or refused KEK file never throws at boot; connections report not configured', async () => {
  assert.deepEqual(await loadSecretKeyring({}), {
    status: 'not-configured',
    reason: 'unset',
  });
  assert.deepEqual(
    await loadSecretKeyring({ [SECRET_KEK_FILE_VARIABLE]: 'relative/kek' }),
    {
      status: 'not-configured',
      reason: 'refused',
    },
  );
  const directory = mkdtempSync(join(tmpdir(), 'int1b-kek-'));
  const file = join(directory, 'kek');
  writeFileSync(file, kekLine('kek-1'));
  chmodSync(file, 0o644);
  const environment = { [SECRET_KEK_FILE_VARIABLE]: file };
  assert.equal((await loadSecretKeyring(environment)).status, 'not-configured');
  chmodSync(file, 0o600);
  assert.equal((await loadSecretKeyring(environment)).status, 'ready');
  assert.equal(
    (await loadSecretKeyring(environment, directory)).status,
    'not-configured',
    'a KEK file inside the checkout is refused',
  );
  writeFileSync(file, 'kek-1=short');
  assert.equal((await loadSecretKeyring(environment)).status, 'not-configured');
  assert.equal(
    (
      await loadSecretKeyring({
        [SECRET_KEK_FILE_VARIABLE]: join(directory, 'absent'),
      })
    ).status,
    'not-configured',
  );
  const resolver = new SecretResolver(
    await loadSecretKeyring({}),
    new MemorySecretSlotStore(),
  );
  assert.equal(resolver.status, 'not-configured');
  await assert.rejects(
    resolver.use(SLOT, 'provider-request', () => 0),
    (error: unknown) =>
      error instanceof ConnectorSecretError &&
      error.code === 'connector.secretsNotConfigured' &&
      error.message === 'connector.secretsNotConfigured',
  );
});

test('INT-1b: the credential-shape classifier flags tokens, JWTs and card numbers, not ordinary values', () => {
  for (const value of [
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl',
    'Bearer abc',
    '4111 1111 1111 1111',
    'Q0hBTkdFLU1FLTEyMzQ1Njc4OTAxMjM0NTY3OA==',
    '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b',
  ])
    assert.equal(looksLikeCredential(value), true, value);
  for (const value of [
    'Fixture object',
    '58',
    '2026-11-30',
    'gid://shopify/Order/1001',
    '1234567890123',
    'customer_number',
    'acct-7',
  ])
    assert.equal(looksLikeCredential(value), false, value);
});
