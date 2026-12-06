import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import type pg from 'pg';
import { parseContactChoice } from '../../apps/api/src/contact-identity.js';
import {
  contactHandler,
  validAssertion,
  validSignerName,
  type ContactVerification,
} from '../../apps/api/src/contact-http.js';
import {
  kidOf,
  spkiOf,
} from '../../packages/postgres-provider/src/signature-receipt.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';

// X14 slice 4a-1: the HTTP edges of signing, without PostgreSQL.
const realm = {
  origin: 'https://contacts.customers.test',
  rpId: 'customers.test',
  generation: randomUUID(),
  tenantId: randomUUID(),
  environmentId: randomUUID(),
};
const host = new URL(realm.origin).host;
const handle = 'h'.repeat(43),
  flow = 'f'.repeat(43);
const grant = randomUUID();

function rootKey() {
  const { privateKey } = generateKeyPairSync('ed25519');
  const spki = spkiOf(privateKey);
  return {
    kid: kidOf(spki),
    spki: Buffer.from(spki).toString('base64url'),
    activatedAt: '2026-01-01T00:00:00.000000Z',
    retiredAt: null,
    revokedAt: null,
    revocationReason: null,
    predecessorKid: null,
    rotationStatement: null,
  };
}

type Answer = (sql: string, values: unknown[]) => unknown[];
async function serve(answer: Answer, roots: readonly string[] = []) {
  const queries: string[] = [];
  const calls: string[] = [];
  const pool = {
    query: async (sql: string, values: unknown[] = []) => {
      queries.push(sql);
      return { rows: answer(sql, values), rowCount: 1 };
    },
  } as unknown as pg.Pool;
  const verification: ContactVerification = async (path) => {
    calls.push(path);
    return {};
  };
  const server = createServer(
    contactHandler(realm, pool, verification, [], roots),
  );
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, queries, calls };
}
const close = (server: Server) =>
  new Promise<void>((resolve) => server.close(() => resolve()));

function call(
  server: Server,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const { port } = server.address() as AddressInfo;
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        method,
        path,
        headers: {
          host,
          ...(method === 'POST'
            ? {
                origin: realm.origin,
                'content-type': 'application/json',
                cookie: `__Host-contact-flow=${flow}; __Host-contact-session=${handle}`,
                'x-contact-csrf': csrf(handle),
              }
            : {}),
          ...headers,
        },
      },
      (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (part: string) => (text += part));
        res.on('end', () => resolve({ status: res.statusCode!, body: text }));
      },
    );
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

const assertion = {
  id: 'Y3JlZA',
  rawId: 'Y3JlZA',
  type: 'public-key',
  response: {
    authenticatorData: 'YXV0aA',
    clientDataJSON: Buffer.from(
      JSON.stringify({ type: 'webauthn.get', challenge: 'a'.repeat(43) }),
    ).toString('base64url'),
    signature: 'c2ln',
    userHandle: 'dXNlcg',
  },
  clientExtensionResults: {},
  authenticatorAttachment: 'platform',
};

test('staff signature choices name a version, or a receipt and a reason', () => {
  const base = {
    company: randomUUID(),
    definition: 'northstar.app:link.sign',
    record: randomUUID(),
  };
  const request = {
    ...base,
    action: 'request-signature',
    version: randomUUID(),
    predecessor: null,
  };
  const voiding = {
    ...base,
    action: 'void-signature',
    version: null,
    predecessor: randomUUID(),
    reason: 'Customer asked to correct the rate',
  };
  assert.deepEqual(parseContactChoice(request), request);
  assert.deepEqual(parseContactChoice(voiding), voiding);
  for (const invalid of [
    { ...request, version: null },
    { ...request, predecessor: randomUUID() },
    { ...request, reason: 'not for a request' },
    { ...voiding, reason: undefined },
    { ...voiding, predecessor: null },
    { ...voiding, version: randomUUID() },
    { ...voiding, reason: '' },
    { ...voiding, reason: ' padded ' },
    { ...voiding, reason: 'x'.repeat(501) },
    { ...voiding, action: 'issue', version: randomUUID() },
    { ...request, extra: true },
  ])
    assert.throws(() => parseContactChoice(invalid), JSON.stringify(invalid));
  // Existing choices keep parsing without a reason.
  assert.doesNotThrow(() =>
    parseContactChoice({ ...request, action: 'issue' }),
  );
});

test('typed names and assertions are validated strictly', () => {
  assert.equal(validSignerName('Morgan Ellison'), true);
  for (const bad of [
    '',
    ' Morgan',
    'Morgan ',
    'x'.repeat(201),
    'Mórgan'.normalize('NFD'),
    'Morgan\nEllison',
    'Morgan Ellison',
    42,
    null,
  ])
    assert.equal(validSignerName(bad), false, JSON.stringify(bad));
  assert.equal(validAssertion(assertion), true);
  for (const bad of [
    { ...assertion, rawId: 'b3RoZXI' },
    { ...assertion, type: 'password' },
    { ...assertion, extra: 1 },
    { ...assertion, response: { ...assertion.response, signature: 'no=pad' } },
    { ...assertion, response: { ...assertion.response, attestation: 'x' } },
    { ...assertion, id: 'a'.repeat(1401), rawId: 'a'.repeat(1401) },
    [],
    'credential',
  ])
    assert.equal(validAssertion(bad), false, JSON.stringify(bad));
});

test('the sign routes refuse bad requests before PostgreSQL or the identity service', async () => {
  const { server, queries, calls } = await serve(() => {
    throw new Error('no query expected');
  });
  try {
    const at = (route: string) => `/${route}/${grant}`;
    const refused: [string, unknown, Record<string, string>?][] = [
      ['signing', { extra: 1 }],
      ['signed', { extra: 1 }],
      ['receipt-bundle', { extra: 1 }],
      ['sign-open', {}],
      ['sign-open', { name: '' }],
      ['sign-open', { name: ' Morgan' }],
      ['sign-open', { name: 'Mórgan' }],
      ['sign-open', { name: 'Morgan', extra: 1 }],
      ['sign-open', { name: 'Morgan' }, { 'x-contact-csrf': 'wrong' }],
      ['sign-open', { name: 'Morgan' }, { origin: 'https://other.test' }],
      [
        'sign-open',
        { name: 'Morgan' },
        { cookie: `__Host-contact-session=${handle}` },
      ],
      [
        'sign',
        {
          name: 'Morgan',
          key: 'not-a-uuid',
          authentication: randomUUID(),
          credential: assertion,
        },
      ],
      [
        'sign',
        {
          name: 'Morgan',
          key: randomUUID(),
          authentication: 'x',
          credential: assertion,
        },
      ],
      [
        'sign',
        {
          name: 'Morgan',
          key: randomUUID(),
          authentication: randomUUID(),
          credential: { ...assertion, type: 'x' },
        },
      ],
      [
        'sign',
        {
          name: 'Morgan',
          key: randomUUID(),
          authentication: randomUUID(),
          credential: assertion,
        },
        { cookie: `__Host-contact-session=${handle}` },
      ],
    ];
    for (const [route, body, headers] of refused) {
      const result = await call(server, 'POST', at(route), body, headers);
      assert.equal(result.status, 403, route + ' ' + JSON.stringify(body));
      assert.match(result.body, /unavailable/u);
    }
    assert.equal(
      (await call(server, 'POST', `/sign/not-a-grant`, {})).status,
      403,
    );
    assert.deepEqual(queries, []);
    assert.deepEqual(calls, []);
  } finally {
    await close(server);
  }
});

test('the consent shown for signing comes from the signature context', async () => {
  const { server } = await serve((sql) => {
    assert.match(sql, /contact_signature_context/u);
    return [
      {
        context: {
          grantId: grant,
          status: 'open',
          pointerRevision: 3,
          pdfSha256: 'ab'.repeat(32),
          consent: { title: 'Consent', text: 'I agree.', revision: 2 },
          slotLabel: 'Customer signature',
          signerLabel: 'Customer',
          capacityLabel: 'Authorized representative',
        },
      },
    ];
  });
  try {
    const result = await call(server, 'POST', `/signing/${grant}`, {});
    assert.equal(result.status, 200);
    const body = JSON.parse(result.body) as Record<string, unknown>;
    assert.equal(body.pdfSha256, 'abababababab');
    assert.deepEqual(body.consent, {
      title: 'Consent',
      text: 'I agree.',
      revision: 2,
    });
  } finally {
    await close(server);
  }
});

test('no receipt download without a verified seal', async () => {
  const root = rootKey();
  const receipt = Buffer.from(
    JSON.stringify({
      occurredAt: new Date().toISOString().replace('Z', '000Z'),
      slot: { pointerRevision: 1 },
    }),
  );
  const { server, queries } = await serve(
    (sql, values) => {
      if (sql.includes('receipt_key_history')) return [{ keys: [root] }];
      assert.match(sql, /contact_signature_receipts/u);
      assert.equal(values[5], false, 'no receipt-read event before the check');
      return [
        {
          outcome: randomUUID(),
          kind: 'signed',
          receipt,
          receipt_sha256: '0'.repeat(64),
          seals: [],
          document: null,
        },
      ];
    },
    [root.kid],
  );
  try {
    const result = await call(server, 'POST', `/receipt-bundle/${grant}`, {});
    assert.equal(result.status, 403);
    const signed = await call(server, 'POST', `/signed/${grant}`, {});
    assert.equal(signed.status, 200);
    assert.equal(
      (JSON.parse(signed.body) as { state: string }).state,
      'pending',
    );
    assert.ok(!queries.some((q) => q.includes('signature_seal_flag')));
  } finally {
    await close(server);
  }
});

test('the published key set holds only keys that chain from a pinned root', async () => {
  const root = rootKey(),
    stray = rootKey();
  const lines: string[] = [];
  const write = process.stderr.write.bind(process.stderr);
  const { server } = await serve(
    (sql) => {
      assert.match(sql, /receipt_key_history/u);
      return [{ keys: [root, stray] }];
    },
    [root.kid],
  );
  process.stderr.write = ((chunk: string) => {
    lines.push(String(chunk));
    return true;
  }) as typeof process.stderr.write;
  try {
    const result = await call(
      server,
      'GET',
      '/.well-known/northstar-receipt-keys.json',
    );
    assert.equal(result.status, 200);
    const set = JSON.parse(result.body) as {
      schema: string;
      keys: { kid: string }[];
    };
    assert.equal(set.schema, 'northstar.receipt-keys/v1');
    assert.deepEqual(
      set.keys.map((k) => k.kid),
      [root.kid],
    );
    const alarm = lines
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .find((line) => line.alarm === 'receipt-key-ignored');
    assert.equal(alarm?.level, 'error');
    assert.equal(alarm?.kid, stray.kid);
  } finally {
    process.stderr.write = write;
    await close(server);
  }
});
