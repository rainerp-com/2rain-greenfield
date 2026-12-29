import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import {
  createServer,
  request,
  type IncomingHttpHeaders,
  type Server,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { customerAccessEngine } from '../../packages/postgres-provider/src/customer-access-action.js';
import { DocumentRequestError } from '../../packages/runtime/src/document-gateway.js';
import type pg from 'pg';
import { parseContactChoice } from '../../apps/api/src/contact-identity.js';
import {
  CONTACT_SESSION_SECONDS,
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
import { renderSignaturesSection } from '../../apps/web/src/surface-runtime.js';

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
async function serve(
  answer: Answer,
  roots: readonly string[] = [],
  proof: Record<string, unknown> = {},
) {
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
    return proof;
  };
  const server = createServer(
    contactHandler(realm, pool, verification, [], undefined, roots),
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
  return new Promise<{
    status: number;
    body: string;
    headers: IncomingHttpHeaders;
  }>((resolve, reject) => {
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
        res.on('end', () =>
          resolve({
            status: res.statusCode!,
            body: text,
            headers: res.headers,
          }),
        );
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
    ];
    for (const [route, body, headers] of refused) {
      const result = await call(server, 'POST', at(route), body, headers);
      assert.equal(result.status, 403, route + ' ' + JSON.stringify(body));
      assert.match(result.body, /unavailable/u);
    }
    // D5: without the page flow, sign-open and sign say so in plain words.
    for (const [route, body] of [
      ['sign-open', { name: 'Morgan' }],
      [
        'sign',
        {
          name: 'Morgan',
          key: randomUUID(),
          authentication: randomUUID(),
          credential: assertion,
        },
      ],
    ] as const) {
      const result = await call(server, 'POST', at(route), body, {
        cookie: `__Host-contact-session=${handle}`,
      });
      assert.equal(result.status, 403, route);
      assert.match(result.body, /open too long/u);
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

test("D1 the Record's button for a sign link asks for a signature", async () => {
  const version = randomUUID(),
    prior = randomUUID();
  const thing = {
    entityId: 'northstar.app:entity.custom_job',
    surfaceId: 'northstar.app:surface.custom_job_detail',
    company: randomUUID(),
    recordId: randomUUID(),
    rowId: null,
  };
  const engine = (kind: 'view' | 'decide' | 'sign') =>
    customerAccessEngine({
      contactAccess: () =>
        Promise.resolve({
          events: [],
          commands: [
            {
              definitionId: 'northstar.app:link.' + kind,
              kind,
              canEnroll: false,
              label: 'Agreement',
              versions: [{ id: version, label: 'Agreement.pdf' }],
              grants: [
                {
                  id: prior,
                  recipient: 'Morgan',
                  publication: 'P',
                  version: 'v1',
                },
              ],
            },
          ],
        }),
    });
  const asked = async (kind: 'view' | 'decide' | 'sign') => {
    const { read } = engine(kind);
    const given = { filled: false, search: {} };
    const first = await read({} as never, thing, {}, given);
    assert.ok(first.kind === 'ask');
    const seen: string[] = [];
    for (const { id } of first.choices!.act!) {
      const on = await read({} as never, thing, { act: id }, given);
      assert.ok(on.kind === 'ask');
      for (const one of on.choices!.on!) {
        const there = await read(
          {} as never,
          thing,
          { act: id, on: one.id },
          { filled: true, search: {} },
        );
        assert.ok(there.kind === 'onward');
        const { values } = there.to;
        assert.equal(values.company, thing.company);
        assert.equal(values.record, thing.recordId);
        seen.push(
          [values.action, values.version ?? '', values.predecessor ?? ''].join(
            ' ',
          ),
        );
      }
    }
    return seen;
  };
  assert.deepEqual(
    await asked('sign'),
    [
      `request-signature ${version} `,
      `reissue ${version} ${prior}`,
      `revoke  ${prior}`,
    ],
    'a sign link offered an update instead of a signature request',
  );
  for (const kind of ['view', 'decide'] as const)
    assert.equal((await asked(kind))[0], `issue ${version} `, kind);
  // An invitation nobody was offered here leads nowhere, and nor does
  // anything where the record is not this person's to open.
  const forged = await engine('view').read(
    {} as never,
    thing,
    { act: 'revoke', on: `northstar.app:link.view||${randomUUID()}` },
    { filled: true, search: {} },
  );
  assert.equal(forged.kind, 'ask');
  const closed = customerAccessEngine({
    contactAccess: () => Promise.reject(new DocumentRequestError(403, 'no')),
  });
  assert.equal(await closed.may({} as never, thing, {}), false);
});

test('D5 a reader who takes longer than ten minutes still holds the page flow', async () => {
  const { server, calls } = await serve((sql) => {
    if (sql.includes('contact_task'))
      return [
        {
          task: {
            definitionId: 'northstar.app:link.sign',
            archetype: 'task',
            audience: 'contact',
            decision: { slot: 'decision', label: 'Rental agreement' },
            primaryAction: {
              slot: 'primaryAction',
              operation: 'signIssuedVersion',
            },
          },
        },
      ];
    if (sql.includes('contact_signature_context')) return [{ context: null }];
    throw new Error('unexpected query ' + sql);
  });
  // A cookie jar on an injected clock: a cookie lives until issue + Max-Age.
  const jar = new Map<string, { value: string; until: number }>();
  const store = (header: string | string[] | undefined, now: number) => {
    for (const line of ([] as string[]).concat(header ?? [])) {
      const [pair, ...attributes] = line.split(';').map((p) => p.trim());
      const [cookieName, value] = pair!.split('=') as [string, string];
      const maxAge = attributes.find((a) => /^max-age=/iu.test(a));
      const seconds = maxAge ? Number(maxAge.split('=')[1]) : Infinity;
      jar.set(cookieName, { value, until: now + seconds * 1000 });
    }
  };
  const cookies = (now: number) =>
    [...jar]
      .filter(([, c]) => c.until > now)
      .map(([cookieName, c]) => cookieName + '=' + c.value)
      .join('; ');
  try {
    const opened = Date.parse('2026-12-06T10:00:00Z');
    const page = await call(server, 'GET', `/task/${grant}`, undefined, {
      cookie: `__Host-contact-session=${handle}`,
    });
    assert.equal(page.status, 200);
    store(page.headers['set-cookie'], opened);
    jar.set('__Host-contact-session', {
      value: handle,
      until: opened + CONTACT_SESSION_SECONDS * 1000,
    });
    // Twelve minutes of reading, then Sign: the flow is still there.
    const slow = await call(
      server,
      'POST',
      `/sign-open/${grant}`,
      { name: 'Morgan' },
      { cookie: cookies(opened + 12 * 60000) },
    );
    assert.doesNotMatch(
      slow.body,
      /open too long/u,
      'a slow reader lost the page flow',
    );
    // Past the session's lifetime the flow is gone and the page says why.
    const late = await call(
      server,
      'POST',
      `/sign-open/${grant}`,
      { name: 'Morgan' },
      {
        cookie:
          `__Host-contact-session=${handle}; ` +
          cookies(opened + (CONTACT_SESSION_SECONDS + 1) * 1000),
      },
    );
    assert.equal(late.status, 403);
    assert.match(late.body, /open too long/u);
    assert.deepEqual(calls, []);
  } finally {
    await close(server);
  }
});

test('note 8 a sign refused at its time bound is retried once with a new time', async () => {
  const auth = randomUUID();
  let signs = 0,
    times = 0;
  const receipt = Buffer.from(
    JSON.stringify({
      occurredAt: '2026-12-06T10:00:02.000000Z',
      slot: { pointerRevision: 1 },
    }),
  );
  const { server, calls } = await serve(
    (sql) => {
      if (sql.includes('signature_proposed_time'))
        return [{ at: `2026-12-06T10:00:0${String(++times)}.000000Z` }];
      if (sql.includes('contact_signature_draft'))
        return [{ draft: { schema: 'northstar.signature-receipt/v1' } }];
      if (sql.includes('platform.contact_sign('))
        return ++signs === 1 ? [] : [{ outcome: randomUUID() }];
      if (sql.includes('contact_signature_receipts'))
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
      throw new Error('unexpected query ' + sql);
    },
    [],
    { verified: true, authenticationId: auth },
  );
  try {
    const result = await call(server, 'POST', `/sign/${grant}`, {
      name: 'Morgan',
      key: randomUUID(),
      authentication: auth,
      credential: assertion,
    });
    assert.equal(
      result.status,
      200,
      'a sign refused at its time bound was not retried',
    );
    assert.equal(signs, 2);
    assert.equal(times, 2, 'the retry did not propose a new time');
    assert.deepEqual(calls, ['/contact/sign-finish']);
  } finally {
    await close(server);
  }
});

test('note 10c the office Record says a voided signature was voided', () => {
  const signed = randomUUID();
  const outcome = {
    outcomeId: signed,
    kind: 'signed' as const,
    displayName: 'Morgan Ellison',
    occurredAt: '2026-12-06T10:00:00.000000Z',
    pointerRevision: 1,
    receiptSha256: '0'.repeat(64),
    reason: null,
    voids: null,
    seal: 'sealed' as const,
    canDownload: true,
  };
  const html = renderSignaturesSection(
    {
      roots: [],
      lines: [
        {
          fieldId: 'northstar.app:field.signature',
          label: 'Customer signature',
          definitionId: 'northstar.app:link.sign',
          status: 'voided',
          pointerRevision: 1,
          versionId: randomUUID(),
          fileName: 'Agreement.pdf',
          changedSince: false,
          canVoid: true,
          outcomes: [
            outcome,
            {
              ...outcome,
              outcomeId: randomUUID(),
              kind: 'voided' as const,
              displayName: 'Office Manager',
              reason: 'Wrong rate',
              voids: signed,
              canDownload: false,
            },
          ],
        },
      ],
    },
    { surfaceId: 's', recordId: randomUUID(), companyId: randomUUID() },
    undefined,
  );
  assert.match(html, /this signature was voided/u);
  assert.match(html, /Download signed receipt and void receipt/u);
});
