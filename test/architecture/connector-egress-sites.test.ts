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

import ts from 'typescript';

const ROOT = process.cwd();

/** Modules whose named imports can open an outbound connection. */
const EGRESS_MODULES: Readonly<Record<string, ReadonlySet<string> | 'all'>> = {
  'node:http': new Set([
    'request',
    'get',
    'Agent',
    'globalAgent',
    'ClientRequest',
  ]),
  'node:https': new Set(['request', 'get', 'Agent', 'globalAgent']),
  http: new Set(['request', 'get', 'Agent', 'globalAgent', 'ClientRequest']),
  https: new Set(['request', 'get', 'Agent', 'globalAgent']),
  'node:net': new Set(['connect', 'createConnection', 'Socket']),
  net: new Set(['connect', 'createConnection', 'Socket']),
  'node:tls': new Set(['connect', 'TLSSocket']),
  tls: new Set(['connect', 'TLSSocket']),
  'node:dgram': 'all',
  dgram: 'all',
  'node:http2': new Set(['connect']),
  http2: new Set(['connect']),
  undici: 'all',
  ws: 'all',
  '@anthropic-ai/sdk': 'all',
  openai: 'all',
};
const EGRESS_GLOBALS = new Set([
  'fetch',
  'WebSocket',
  'EventSource',
  'XMLHttpRequest',
]);

/** Every egress site in product code: file -> [count, reason]. Exact. */
const SITES: Readonly<Record<string, readonly [number, string]>> = {
  'packages/postgres-provider/src/connector-transport.ts': [
    1,
    'THE connector egress site (INT-1b): allow-listed hosts, demo-only live calls',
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
  'apps/api/src/staged-scanner-client.ts': [
    1,
    'staged scanner worker on the host',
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

/** Egress references in one source text (exported for the self-test). */
export function egressSites(path: string, text: string): string[] {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const declaredLocally = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const rule = EGRESS_MODULES[node.moduleSpecifier.text];
      const clause = node.importClause;
      if (rule && clause && !clause.isTypeOnly) {
        if (clause.name) found.push(`${node.moduleSpecifier.text}:default`);
        const bindings = clause.namedBindings;
        if (bindings && ts.isNamespaceImport(bindings))
          found.push(`${node.moduleSpecifier.text}:*`);
        if (bindings && ts.isNamedImports(bindings))
          for (const element of bindings.elements) {
            const name = (element.propertyName ?? element.name).text;
            if (!element.isTypeOnly && (rule === 'all' || rule.has(name)))
              found.push(`${node.moduleSpecifier.text}:${name}`);
          }
      }
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      const [specifier] = node.arguments;
      if (
        specifier &&
        ts.isStringLiteral(specifier) &&
        EGRESS_MODULES[specifier.text]
      )
        found.push(`import(${specifier.text})`);
    }
    if (
      ts.isCallExpression(node) &&
      ((ts.isIdentifier(node.expression) &&
        node.expression.text === 'require') ||
        (ts.isPropertyAccessExpression(node.expression) &&
          node.expression.name.text === 'getBuiltinModule'))
    ) {
      const [specifier] = node.arguments;
      if (
        specifier &&
        ts.isStringLiteral(specifier) &&
        EGRESS_MODULES[specifier.text]
      )
        found.push(`require(${specifier.text})`);
    }
    if (ts.isIdentifier(node) && EGRESS_GLOBALS.has(node.text)) {
      const parent = node.parent;
      const isPropertyName =
        (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
        (ts.isPropertyAssignment(parent) && parent.name === node) ||
        (ts.isMethodDeclaration(parent) && parent.name === node) ||
        (ts.isPropertySignature(parent) && parent.name === node) ||
        (ts.isPropertyDeclaration(parent) && parent.name === node);
      const isTypeOnly =
        ts.isTypeQueryNode(parent) ||
        ts.isTypeReferenceNode(parent) ||
        ts.isQualifiedName(parent);
      if (ts.isVariableDeclaration(parent) && parent.name === node)
        declaredLocally.add(node.text);
      else if (!isPropertyName && !isTypeOnly)
        found.push(`global:${node.text}`);
    }
    if (
      ts.isPropertyAccessExpression(node) &&
      EGRESS_GLOBALS.has(node.name.text) &&
      ts.isIdentifier(node.expression) &&
      ['globalThis', 'window', 'self', 'global'].includes(node.expression.text)
    )
      found.push(`${node.expression.text}.${node.name.text}`);
    if (
      ts.isElementAccessExpression(node) &&
      ts.isStringLiteral(node.argumentExpression) &&
      EGRESS_GLOBALS.has(node.argumentExpression.text)
    )
      found.push(`[${node.argumentExpression.text}]`);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found.filter(
    (site) => !declaredLocally.has(site.replace(/^global:/u, '')),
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
  ];
  for (const [source, count] of cases)
    assert.equal(egressSites('case.ts', source).length, count, source);
});
