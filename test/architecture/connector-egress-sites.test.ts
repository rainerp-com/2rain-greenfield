/**
 * INT-1b fetch-site test (design note INTEGRATIONS §3.7, §8 "Network-free CI";
 * invariant I6). Every place product code can open an outbound connection is
 * listed here by file and count, with the reason it exists. A new site — a
 * `fetch` reference, an outbound `node:http(s)`/`net`/`tls`/`dgram`/`http2`
 * import, `undici`, `ws`, a model SDK, `WebSocket`, `EventSource`,
 * `XMLHttpRequest` — fails this test until it is listed, and the only
 * CONNECTOR site is `connector-transport.ts`.
 *
 * Scope: tracked `packages/<name>/src/**` and `apps/<name>/src/**` plus
 * `apps/web/observability/**`, tests excluded. Scripts, probes and dev tooling
 * never ship. Browser code carried inside string literals (the inline client
 * scripts, `surface-client.ts`, the PDF worker's no-network probe) is not
 * server egress and is not parsed.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { egressSites } from '../helpers/connector-egress-scanner.js';

const ROOT = process.cwd();

/** Every egress site in product code: file -> [count, reason]. Exact. */
const SITES: Readonly<Record<string, readonly [number, string]>> = {
  'packages/postgres-provider/src/connector-transport.ts': [
    1,
    'THE connector egress site (INT-1b): allow-listed hosts, demo-only live calls',
  ],
  'packages/postgres-provider/src/guarded-connection.ts': [
    1,
    'TLS over a connection to a host that a person typed (MAIL-1); no look-up and no dialling is bound',
  ],
  'packages/postgres-provider/src/address-provider.ts': [
    1,
    'Google Places/Geocoding, demo-only, predates the connector block (design note §2)',
  ],
  'packages/operations-agent/src/openai-model.ts': [1, 'model API (OpenAI)'],
  'packages/operations-agent/src/anthropic-model.ts': [
    1,
    'model API (Anthropic SDK)',
  ],
  'apps/api/src/contact-channel.ts': [1, 'customer contact channel delivery'],
  'apps/api/src/contact-document-scanner.ts': [1, 'ClamAV socket'],
  'apps/api/src/staff-erp-transport.ts': [1, 'identity origin (staff sign-in)'],
  'apps/api/src/program-door.ts': [
    1,
    'the door for programs hands a call on, over a socket of this machine',
  ],
  'apps/api/src/answer-main.ts': [
    1,
    'the same socket, from the side that answers: is another one there already',
  ],
  'apps/api/src/staged-scanner-client.ts': [
    1,
    'staged scanner worker on the host',
  ],
  'packages/postgres-provider/src/code-room-client.ts': [
    1,
    'the one local socket (a path, no host) to the room of company code',
  ],
  'packages/postgres-provider/src/code-room.ts': [
    1,
    'the same socket, from the side of the room: is another room there already',
  ],
  'packages/postgres-provider/src/code-room-probe.mjs': [
    2,
    'tries from inside a room that there is no network; where there is one the service does not start',
  ],
  'apps/api/src/measure-page.ts': [
    1,
    'local page measurement against this app',
  ],
};

function productFiles(): string[] {
  return execFileSync('git', ['ls-files', '-z', 'packages', 'apps'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .split('\0')
    .filter(
      (path) =>
        /^(packages|apps)\/[^/]+\/src\/|^apps\/web\/observability\//u.test(
          path,
        ) &&
        /\.(ts|tsx|mts|cts|js|mjs|cjs)$/u.test(path) &&
        !/\.d\.[mc]?ts$/u.test(path) &&
        !/(\.test\.|\/test\/|\/tests\/)/u.test(path),
    );
}

test('INT-1b: every outbound-connection site in product code is listed, and connector code calls out only through connector-transport.ts', () => {
  const observed: Record<string, string[]> = {};
  for (const path of productFiles()) {
    const sites = egressSites(path, readFileSync(join(ROOT, path), 'utf8'));
    if (sites.length > 0) observed[path] = sites;
  }
  const unlisted = Object.entries(observed)
    .filter(([path, sites]) => SITES[path]?.[0] !== sites.length)
    .map(
      ([path, sites]) =>
        `${path} (${String(sites.length)}): ${sites.join(', ')}`,
    );
  assert.deepEqual(
    unlisted,
    [],
    `unlisted outbound-connection site(s):\n${unlisted.join('\n')}`,
  );
  const vanished = Object.keys(SITES).filter((path) => !observed[path]);
  assert.deepEqual(
    vanished,
    [],
    'a listed site no longer exists: drop it from SITES',
  );
  const connectorSites = Object.keys(observed).filter((path) =>
    /\/connector-[^/]*\.ts$/u.test(path),
  );
  assert.deepEqual(connectorSites, [
    'packages/postgres-provider/src/connector-transport.ts',
  ]);
});

test('MAIL-1: no product code binds a look-up or a dialler to the guarded way out', () => {
  // They take one from their caller and pass it on. An app that made one would
  // name it or write its two halves, so neither stands anywhere else.
  const naming = productFiles().filter((path) =>
    /\b(?:dialler|GuardedDialler)\b|\bdial\s*[:(]/u.test(
      readFileSync(join(ROOT, path), 'utf8'),
    ),
  );
  assert.deepEqual(naming.sort(), [
    'packages/postgres-provider/src/guarded-connection.ts',
    'packages/postgres-provider/src/mail-outbox-work.ts',
    // MAIL-2: the way in to a mailbox that is read, closed in the same way.
    'packages/postgres-provider/src/mail-reading-work.ts',
    'packages/postgres-provider/src/mail-server-reading.ts',
    'packages/postgres-provider/src/mail-server-transport.ts',
  ]);
});

test('MAIL-1: no product code brings an app at Microsoft, so Outlook stays closed', () => {
  // The options that take one are named where they are passed on; an app made
  // here would write its ID, its way back or its secret.
  const naming = productFiles().filter((path) =>
    /\b(?:outlookApp|OutlookApp|OutlookAppName)\b/u.test(
      readFileSync(join(ROOT, path), 'utf8'),
    ),
  );
  assert.deepEqual(naming.sort(), [
    'apps/api/src/composition-root.ts',
    'packages/postgres-provider/src/composed-application-runtime.ts',
    'packages/postgres-provider/src/mail-outbox-work.ts',
    'packages/postgres-provider/src/mailbox-acts.ts',
    'packages/postgres-provider/src/serving-gateways.ts',
  ]);
  const made = productFiles().filter((path) =>
    /\boutlookApp\s*:(?!\s*options\.)/u.test(
      readFileSync(join(ROOT, path), 'utf8'),
    ),
  );
  assert.deepEqual(made, []);
});

test('INT-1b: the egress scanner sees every form of call-out it claims to see', () => {
  const cases: readonly [string, number][] = [
    ['await fetch(url)', 1],
    ['const f = fetch; f(url)', 1],
    ['globalThis.fetch(url)', 1],
    ["globalThis['fetch'](url)", 1],
    ["import { request } from 'node:https';", 1],
    ["import * as net from 'node:net';", 1],
    ["import { createServer } from 'node:http';", 0],
    ["import type { IncomingMessage } from 'node:http';", 0],
    ["import { isIP } from 'node:net';", 0],
    ["import Anthropic from '@anthropic-ai/sdk';", 1],
    ["const m = await import('undici');", 1],
    ["const h = require('https');", 1],
    ["const n = process.getBuiltinModule('node:net');", 1],
    ['new WebSocket("wss://x")', 1],
    ['const o = { fetch: 1 }; o.fetch;', 0],
    ['type F = typeof fetch;', 0],
    ["const s = 'fetch(url)';", 0],
    // Review finding 3: forms the first scanner missed.
    [
      'function unused() { const fetch = 1; } export const go = (u) => fetch(u);',
      2,
    ],
    ['const m = await import(`node:https`);', 1],
    ['const h = require(`https`);', 1],
    ["export { request } from 'node:https';", 1],
    ["export * from 'undici';", 1],
    ["export { createServer } from 'node:http';", 0],
    ["import net = require('node:net');", 1],
    ['const g = globalThis; g.fetch(u);', 1],
    ['this.fetch(u);', 1],
    // Confirm item 4: a default binding is the whole module.
    ["import { default as h } from 'node:https';", 1],
    ["export { default } from 'node:https';", 1],
    // Confirm item 4: a receiver is exempt only when its one declaration is a
    // const object literal with no spread.
    [
      'function u() { const g = {}; } const go = (x) => { const g = globalThis; return g.fetch(x); };',
      1,
    ],
    ['const o = { ...globalThis }; o.fetch(u);', 1],
    ['let o = { fetch: 1 }; o.fetch;', 1],
    // Confirm item 4 (LOW): subpath specifiers and module.require.
    ["import Anthropic from '@anthropic-ai/sdk/index.js';", 1],
    ["import { Agent } from 'undici/lib/agent.js';", 1],
    ["const c = await import('openai/client');", 1],
    ["const h = module.require('https');", 1],
  ];
  for (const [source, count] of cases)
    assert.equal(egressSites('case.ts', source).length, count, source);
});
