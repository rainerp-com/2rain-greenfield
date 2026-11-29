import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import {
  AGENT_READER_MAXIMUM,
  AGENT_READER_RUNGS,
  OPERATION_READER_MAXIMUM,
  OPERATION_READER_RUNGS,
  lowestReaderRung,
  QUERY_READER_MAXIMUM,
  QUERY_READER_RUNGS,
  READER_FLOOR_BASE,
  READER_FLOOR_BOTTOM_RULES,
  READER_FLOOR_RULES,
  readerFeaturesCatalogMatches,
  SURFACE_READER_MAXIMUM,
  SURFACE_READER_RUNGS,
} from '../../packages/canonical-model/src/reader-rungs.js';
import {
  REQUEST_RUNTIME_PROJECTION_FAMILIES,
  SUPPORTED_RUNTIME_CAPABILITIES,
} from '../../packages/runtime/src/request-runtime-view.js';
import { familyOf } from '../../scripts/renumber-rungs.mjs';

/**
 * HOT-FILES-1: invariants of the one reader-rung registry. No rung number is
 * written here, so taking a rung never edits this file: the registry must list
 * every numeric reader constant exactly once, in the family the merge-time
 * renumber (scripts/renumber-rungs.mjs) gives it, no two constants of a family
 * may share a rung, and each runtime maximum is the highest rung listed.
 */
const FAMILIES = {
  surface: SURFACE_READER_RUNGS,
  operation: OPERATION_READER_RUNGS,
  query: QUERY_READER_RUNGS,
  agent: AGENT_READER_RUNGS,
} as const;

const DIRECTORY = 'packages/canonical-model/src';
const DECLARATION =
  /^export const ([A-Z][A-Z0-9_]*_(?:READER|FLOOR)) = (\d+);$/gmu;

function declaredRungs(): Map<string, number> {
  const found = new Map<string, number>();
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (path.endsWith('.ts') && !path.endsWith('.test.ts')) {
        for (const match of readFileSync(path, 'utf8').matchAll(DECLARATION)) {
          assert.ok(!found.has(match[1]!), `${match[1]!} is declared twice`);
          found.set(match[1]!, Number(match[2]));
        }
      }
    }
  };
  walk(DIRECTORY);
  return found;
}

test('every numeric reader constant is registered once, with its declared value', () => {
  const declared = declaredRungs();
  assert.ok(declared.size > 50);
  const registered = new Map<string, number>();
  for (const [family, table] of Object.entries(FAMILIES)) {
    for (const [name, value] of Object.entries(table)) {
      assert.ok(!registered.has(name), `${name} is registered twice`);
      registered.set(name, value);
      assert.equal(
        declared.get(name),
        value,
        `${family} registers ${name} = ${String(value)}, but ${DIRECTORY} declares ${String(declared.get(name))}`,
      );
    }
  }
  for (const name of declared.keys()) {
    assert.ok(
      registered.has(name),
      `${name} is a reader constant that packages/canonical-model/src/reader-rungs.ts does not list, so the runtime would not admit it`,
    );
  }
});

test('the registry family of every rung is the one the merge-time renumber derives', () => {
  for (const [family, table] of Object.entries(FAMILIES)) {
    for (const [name, value] of Object.entries(table)) {
      assert.equal(familyOf(name, value), family, name);
    }
  }
});

test('no two constants of a family share a rung', () => {
  for (const [family, table] of Object.entries(FAMILIES)) {
    const byValue = new Map<number, string>();
    for (const [name, value] of Object.entries(table)) {
      assert.ok(
        !byValue.has(value),
        `${family} rung ${String(value)} is both ${byValue.get(value)!} and ${name}`,
      );
      byValue.set(value, name);
    }
  }
});

test('each runtime maximum is the highest registered rung of its family', () => {
  const highest = (table: Readonly<Record<string, number>>) =>
    Math.max(...Object.values(table));
  assert.equal(SURFACE_READER_MAXIMUM, highest(SURFACE_READER_RUNGS));
  assert.equal(OPERATION_READER_MAXIMUM, highest(OPERATION_READER_RUNGS));
  assert.equal(QUERY_READER_MAXIMUM, highest(QUERY_READER_RUNGS));
  assert.equal(AGENT_READER_MAXIMUM, highest(AGENT_READER_RUNGS));
  const runtime = (family: string) =>
    SUPPORTED_RUNTIME_CAPABILITIES[family]?.maximumSupportedVersion;
  assert.equal(
    runtime(REQUEST_RUNTIME_PROJECTION_FAMILIES.surface),
    SURFACE_READER_MAXIMUM,
  );
  assert.equal(
    runtime(REQUEST_RUNTIME_PROJECTION_FAMILIES.operation),
    OPERATION_READER_MAXIMUM,
  );
  assert.equal(
    runtime(REQUEST_RUNTIME_PROJECTION_FAMILIES.query),
    QUERY_READER_MAXIMUM,
  );
  assert.equal(
    runtime(REQUEST_RUNTIME_PROJECTION_FAMILIES.agent),
    AGENT_READER_MAXIMUM,
  );
});

test('NUMBER-FREE-1: every operation and query rung carries its presence predicate, once, at its registered value', () => {
  for (const [family, table] of [
    ['operation', OPERATION_READER_RUNGS],
    ['query', QUERY_READER_RUNGS],
  ] as const) {
    const rules = READER_FLOOR_RULES[family];
    assert.deepEqual(
      rules.map(({ name }) => name),
      Object.keys(table).sort(),
      `${family} rules and rungs list the same names, sorted`,
    );
    for (const rule of rules) {
      assert.equal(
        rule.rung,
        table[rule.name as keyof typeof table],
        rule.name,
      );
      assert.equal(typeof rule.present, 'function', rule.name);
    }
  }
});

test('NUMBER-FREE-1: no two rules of a family share a rung, and the unnamed bottom rungs sit below every registered one above the base', () => {
  for (const family of ['operation', 'query'] as const) {
    const all = [
      ...READER_FLOOR_RULES[family],
      ...READER_FLOOR_BOTTOM_RULES[family],
    ];
    const byRung = new Map<number, string>();
    for (const { name, rung } of all) {
      assert.ok(
        !byRung.has(rung),
        `${family} rung ${String(rung)} is both ${byRung.get(rung)!} and ${name}`,
      );
      byRung.set(rung, name);
    }
    const lowest = lowestReaderRung(family);
    for (const { name, rung } of READER_FLOOR_BOTTOM_RULES[family])
      assert.ok(rung > READER_FLOOR_BASE && rung < lowest, name);
  }
});

test('NUMBER-FREE-1: a catalog that drops or adds a declared floor feature disagrees with its declaration', () => {
  const op = (booking?: unknown, documentPosting?: unknown) => ({
    operations: [
      {
        operationId: 'x:operation.a',
        ...(booking ? { booking } : {}),
        ...(documentPosting ? { documentPosting } : {}),
      },
    ],
  });
  const definition = {
    languageVersion: 'v6',
    queries: [],
    stateMachines: [],
    surfaces: [],
    ...op({ bindingVersion: 'booking.fulfilment/v1' }, { header: {} }),
  } as unknown as Parameters<typeof readerFeaturesCatalogMatches>[0];
  const query = { queries: [] };
  assert.equal(
    readerFeaturesCatalogMatches(definition, {
      operation: op(
        { bindingVersion: 'booking.fulfilment/v1' },
        { header: {} },
      ),
      query,
    }),
    true,
  );
  for (const operation of [
    op(undefined, { header: {} }),
    op({ bindingVersion: 'booking.operation/v1' }, { header: {} }),
    op({ bindingVersion: 'booking.fulfilment/v1' }),
  ])
    assert.equal(
      readerFeaturesCatalogMatches(definition, { operation, query }),
      false,
      JSON.stringify(operation),
    );
});
