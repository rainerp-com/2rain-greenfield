/**
 * PUBLISH-SPEED-1 (review L4): the three catalog memos answer by object
 * identity and store only a frozen input. Two frozen catalogs with different
 * content give two different answers; the same frozen catalog gives the same
 * object; an unfrozen input is recomputed every time, so mutating it in place
 * changes the next answer (it was never stored).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  DEFAULT_COMPILER_LIMITS,
  MODULE_COMPILER_PROFILE,
  PROJECTION_FAMILY_IDS,
  compileApplication,
} from '../../packages/compiler/src/index.js';
import { composedApplicationDefinition } from '../helpers/design-in-use.js';
import { frozenLineStockBindings } from '../../packages/postgres-provider/src/line-stock-guard.js';
import { datedBindings } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import {
  parentGuardsFromCatalog,
  parsePinnedOperationCatalog,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  applyChain,
  hostChange,
  lineStockMember,
} from '../helpers/line-stock-fixture.js';

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

/** The composed application's operation catalog payload, as a release pins it. */
function composedOperationCatalog(): { operations: unknown[] } {
  const compiled = compileApplication({
    dependencies: [],
    expectedActiveRelease: null,
    kind: 'compilerInput',
    limits: { ...DEFAULT_COMPILER_LIMITS },
    normalizedDefinitionBytes: new TextEncoder().encode(
      canonicalize(
        normalizeApplicationPackage(composedApplicationDefinition()),
      ),
    ),
    profile: { ...MODULE_COMPILER_PROFILE },
  });
  assert.equal(compiled.status, 'compiled');
  if (compiled.status !== 'compiled') throw new Error('not compiled');
  const reference = compiled.bundle.releaseManifest.projections.find(
    (candidate) =>
      candidate.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
  )!;
  const bytes = (hash: string) =>
    new TextDecoder().decode(
      compiled.bundle.artifacts.find((a) => a.contentHash === hash)!
        .canonicalBytes,
    );
  const manifest = JSON.parse(bytes(reference.artifactRoot)) as {
    chunks: { contentHash: string }[];
  };
  assert.equal(manifest.chunks.length, 1);
  return JSON.parse(bytes(manifest.chunks[0]!.contentHash)) as {
    operations: unknown[];
  };
}

test('PUBLISH-SPEED-1 memos: two frozen catalogs give two answers, the same frozen catalog the same object, and an unfrozen one is never stored', () => {
  const source = composedOperationCatalog();

  // datedBindings and parentGuardsFromCatalog: keyed on the parsed catalog.
  const full = deepFreeze(structuredClone(source));
  const fewer = deepFreeze({
    ...structuredClone(source),
    operations: [] as unknown[],
  });
  const dated = datedBindings(full);
  assert.ok(dated.length > 0, 'the composed catalog has a dated binding');
  assert.equal(datedBindings(full), dated, 'same frozen catalog, same object');
  assert.notEqual(datedBindings(fewer), dated);
  assert.deepEqual(datedBindings(fewer), []);
  const unfrozenPayload = structuredClone(source);
  const first = datedBindings(unfrozenPayload);
  assert.deepEqual(first, dated);
  unfrozenPayload.operations = [];
  assert.deepEqual(
    datedBindings(unfrozenPayload),
    [],
    'an unfrozen catalog mutated in place is read again',
  );

  const operations = parsePinnedOperationCatalog(full);
  assert.ok(Object.isFrozen(operations));
  const guards = parentGuardsFromCatalog(operations);
  assert.ok(guards.length > 0, 'the composed catalog has a parent guard');
  assert.equal(parentGuardsFromCatalog(operations), guards);
  const none = parentGuardsFromCatalog(Object.freeze([]));
  assert.notEqual(none, guards);
  assert.deepEqual(none, []);
  const unfrozen = [...operations];
  assert.deepEqual(parentGuardsFromCatalog(unfrozen), guards);
  assert.notEqual(parentGuardsFromCatalog(unfrozen), guards);
  unfrozen.length = 0;
  assert.deepEqual(
    parentGuardsFromCatalog(unfrozen),
    [],
    'an unfrozen operation list mutated in place is read again',
  );

  // frozenLineStockBindings: keyed on the request view's payload object.
  const applied = applyChain([
    hostChange(),
    lineStockMember({ noun: 'parts' }),
  ]) as unknown as { status: string; authored: { operations: unknown[] } };
  assert.equal(applied.status, 'applied');
  const withStock = deepFreeze({
    operations: structuredClone(applied.authored.operations),
  });
  const withoutStock = deepFreeze({ operations: [] as unknown[] });
  const stock = frozenLineStockBindings(withStock);
  assert.equal(stock.length, 1, 'the repair order lines take stock');
  assert.equal(frozenLineStockBindings(withStock), stock);
  assert.deepEqual(frozenLineStockBindings(withoutStock), []);
  const loose = { operations: structuredClone(applied.authored.operations) };
  assert.equal(frozenLineStockBindings(loose).length, 1);
  loose.operations = [];
  assert.deepEqual(
    frozenLineStockBindings(loose),
    [],
    'an unfrozen payload mutated in place is read again: an empty answer is never a stale one',
  );
});
