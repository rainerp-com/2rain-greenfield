import assert from 'node:assert/strict';
import test from 'node:test';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import { LEDGER_DIMENSION_QUERY_READER } from '../../packages/canonical-model/src/ledger-dimension.js';
import { projectionPayload } from '../helpers/composed-application-suite.js';
import {
  CLASS,
  DEPARTMENT,
  DEPARTMENT_LINK,
  manualDimensionsDefinition,
  manualRepairDefinition,
  UNIT,
} from '../helpers/ledger-cost-object-fixture.js';
import { compileOpenItems } from '../helpers/open-item-fixture.js';

type Json = Record<string, unknown>;
const compile = (authored: Json, bindings: readonly unknown[]) => {
  const compiled = compileOpenItems(authored as never, bindings);
  return compiled;
};
const binding = (authored: Json) =>
  (authored.operations as Json[]).find(
    (o) => o.operationId === 'northstar.app:operation.bookkeeping_draft_post',
  )!.documentPosting as Json;

test('a v3 journal compiles its kinds, sources and reader floor', () => {
  const { authored, bindings } = manualDimensionsDefinition();
  const compiled = compile(authored, bindings);
  assert.equal(compiled.status, 'compiled');
  if (compiled.status !== 'compiled') return;
  const catalog = projectionPayload<{
    ledgerDimensions: {
      kinds: { dimensionId: string; entityId: string; shared: boolean }[];
      sources: { dimensionId: string }[];
    };
    ledgerCostObjects: { types: { entityId: string }[] };
  }>(compiled, PROJECTION_FAMILY_IDS.queryCatalog);
  assert.deepEqual(
    catalog.ledgerDimensions.kinds.map((k) => [
      k.dimensionId,
      k.entityId,
      k.shared,
    ]),
    [
      ['class', CLASS, false],
      ['department', DEPARTMENT, true],
    ],
  );
  assert.deepEqual(
    catalog.ledgerDimensions.sources.map((s) => s.dimensionId),
    ['class', 'costObject', 'department'],
  );
  // The cost object stays X21's catalog: no second catalog of that kind.
  assert.deepEqual(
    catalog.ledgerCostObjects.types.map((t) => t.entityId),
    [UNIT],
  );
  assert.equal(
    compiled.bundle.releaseManifest.projections.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.queryCatalog,
    )?.requiredRuntimeCapability.minimumVersion,
    Math.max(LEDGER_DIMENSION_QUERY_READER, 19),
  );
});

test('a v2 cost-object journal compiles without the new member', () => {
  const { authored, bindings } = manualRepairDefinition();
  const compiled = compile(authored as Json, bindings);
  assert.equal(compiled.status, 'compiled');
  if (compiled.status !== 'compiled') return;
  const catalog = projectionPayload<Json>(
    compiled,
    PROJECTION_FAMILY_IDS.queryCatalog,
  );
  assert.equal('ledgerDimensions' in catalog, false);
});

const refusedFor = (edit: (authored: Json) => void) => {
  const { authored, bindings } = manualDimensionsDefinition();
  edit(authored);
  try {
    const compiled = compile(authored, bindings);
    const out =
      compiled.status === 'compiled'
        ? 'compiled'
        : JSON.stringify(compiled.diagnostics);
    return out;
  } catch (error) {
    return String((error as Error).message) + JSON.stringify(error);
  }
};

test('unsorted, undeclared and mistargeted kinds are refused', () => {
  assert.match(
    refusedFor((a) => {
      const d = binding(a).dimensions as Json[];
      binding(a).dimensions = [d[1], d[0], d[2]];
    }),
    /COMPILER_DOCUMENT_POSTING_INVALID/u,
    'unsorted kinds compiled',
  );
  assert.match(
    refusedFor((a) => {
      a.ledgerDimensions = [{ dimensionId: 'class', entityId: CLASS }];
    }),
    /COMPILER_DOCUMENT_POSTING_INVALID/u,
    'undeclared department compiled',
  );
  assert.match(
    refusedFor((a) => {
      (a.ledgerDimensions as Json[])[1]!.entityId = CLASS;
    }),
    /COMPILER_DOCUMENT_POSTING_INVALID/u,
    'department bound to the wrong type compiled',
  );
  assert.match(
    refusedFor((a) => {
      a.ledgerDimensions = [
        { dimensionId: 'class', entityId: CLASS },
        { dimensionId: 'department', entityId: DEPARTMENT },
        { dimensionId: 'location', entityId: CLASS },
        { dimensionId: 'project', entityId: CLASS },
      ];
    }),
    /CANON_SCHEMA_INVALID.*\$\.ledgerDimensions/u,
    'a fifth kind compiled',
  );
  assert.match(
    refusedFor((a) => {
      (a.ledgerDimensions as Json[])[0]!.dimensionId = 'costObject';
    }),
    /CANON_SCHEMA_INVALID.*ledgerDimensions\[0\]\.dimensionId/u,
    'a second cost-object catalog compiled',
  );
  // Two kinds sharing one dimension ID would let the writer check a tag
  // against the other kind's type (ME-3a review, finding 1).
  assert.match(
    refusedFor((a) => {
      a.ledgerDimensions = [
        { dimensionId: 'class', entityId: UNIT },
        { dimensionId: 'class', entityId: CLASS },
        { dimensionId: 'department', entityId: DEPARTMENT },
      ];
    }),
    /CANON_SCHEMA_INVALID.*\$\.ledgerDimensions/u,
    'two kinds sharing one dimension ID compiled',
  );
  // A v3 binding without the catalog would refuse every review at runtime
  // (finding 4): it is a compile refusal.
  assert.match(
    refusedFor((a) => {
      delete a.ledgerDimensions;
      const d = binding(a).dimensions as Json[];
      binding(a).dimensions = d.filter((x) => x.dimensionId === 'costObject');
    }),
    /COMPILER_DOCUMENT_POSTING_INVALID/u,
    'a v3 binding without ledgerDimensions compiled',
  );
  assert.equal(
    refusedFor(() => {}),
    'compiled',
    'the fixture itself must compile',
  );
  assert.ok(DEPARTMENT_LINK);
});
