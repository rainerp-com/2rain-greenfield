import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeApplicationPackage,
  invalidQuantityEntry,
  quantityCatalogProblem,
  canonicalize,
  VersionedAuthoredApplicationPackageSchema,
} from '../../packages/canonical-model/src/index.js';
import { quantityStorageProblem } from '../../packages/compiler/src/quantity-storage.js';
import { releaseVerificationBinding } from '../../packages/postgres-provider/src/release-verification-service.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import {
  cut,
  measuredFixture,
  measuredTemplateFixture,
  visit,
} from '../helpers/measured-entry-fixture.js';

test('Two independently named record groups compile executed coupled witnesses', () => {
  const { authored, bindings } = measuredFixture();
  const definition = VersionedAuthoredApplicationPackageSchema.parse({
    ...authored,
    package: { ...authored.package, provenance: 'firstParty' },
  });
  assert.equal(definition.languageVersion, 'v6');
  const normalized = normalizeApplicationPackage(definition);
  assert.equal(invalidQuantityEntry(normalized), undefined);
  const priced = structuredClone(normalized);
  const fixed = structuredClone(cut);
  delete fixed.owner;
  delete fixed.conversion.ownerRelationId;
  fixed.fixed = {
    unitId: priced.capabilityRequirements[0]!.capabilityId,
    code: 'L',
  };
  Object.assign(priced, { quantityEntries: [fixed] });
  assert.equal(invalidQuantityEntry(priced), undefined);
  const price = priced.fields.find(
    (f) => f.entity.targetId === cut.entityId && f.fieldId.endsWith('_name'),
  )!;
  Object.assign(price, {
    fieldType: {
      schemaVersion: 'v6',
      kind: 'moneyFieldType',
      precision: 38,
      scale: 2,
      currencyCode: 'CAD',
    },
  });
  Object.assign(priced, {
    derivedDecimals: [
      {
        fieldId: price.fieldId,
        expression: { kind: 'field', fieldId: cut.fieldId },
      },
    ],
  });
  assert.equal(
    invalidQuantityEntry(priced),
    cut.fieldId,
    'a fixed-unit entry fed an amount with no saved price basis',
  );
  const history = measuredFixture(true);
  const before = compileRental(history.authored, history.bindings);
  assert.ok(before.status === 'compiled', JSON.stringify(before.diagnostics));
  assert.equal(
    releaseVerificationBinding(before).plan.scenarios.some(
      (s) => s.kind === 'coupledRecord',
    ),
    false,
  );
  const result = compileRental(authored, bindings, before);
  assert.ok(result.status === 'compiled', JSON.stringify(result.diagnostics));
  const payloads = result.bundle.artifacts
    .filter((a) => a.artifactKind === 'projectionChunk')
    .map((a) => JSON.parse(new TextDecoder().decode(a.canonicalBytes)));
  const plan = payloads.find((p) => p.kind === 'verificationPlanPayload');
  const subjects = plan.scenarios
    .filter((s: { kind: string }) => s.kind === 'coupledRecord')
    .map((s: { subjectId: string }) => s.subjectId)
    .sort();
  assert.deepEqual(
    subjects,
    [cut.fieldId, visit.fieldId].sort(),
    'a bound record type lost its executable witness',
  );
  const operations = payloads.find((p) => p.kind === 'operationCatalogPayload');
  const queries = payloads.find((p) => p.kind === 'queryCatalogPayload');
  const storage = payloads.find((p) => p.kind === 'storageTargetPayload');
  assert.equal(quantityCatalogProblem(normalized, operations, queries), false);
  assert.equal(quantityStorageProblem(normalized, storage), false);
  assert.doesNotThrow(() => releaseVerificationBinding(result));
  const forged = structuredClone(queries);
  forged.queries.find(
    (q: { queryId: string }) => q.queryId === cut.conversion.queryId,
  ).permissionId = forged.queries.find(
    (q: { queryId: string }) => q.queryId === cut.unit.queryId,
  ).permissionId;
  assert.equal(
    quantityCatalogProblem(normalized, operations, forged),
    true,
    'a substituted catalogue grant was admitted',
  );
  const shared = structuredClone(storage);
  delete shared.entities.find(
    (e: { entityId: string }) => e.entityId === cut.conversion.entityId,
  ).legalEntity;
  assert.equal(
    quantityStorageProblem(normalized, shared),
    true,
    'company-owned rules lost their storage scope',
  );
  const missing = structuredClone(result);
  const artifact = missing.bundle.artifacts.find(
    (a) =>
      a.artifactKind === 'projectionChunk' &&
      JSON.parse(new TextDecoder().decode(a.canonicalBytes)).kind ===
        'verificationPlanPayload',
  )!;
  const stripped = {
    ...plan,
    scenarios: plan.scenarios.filter(
      (s: { subjectId: string }) => s.subjectId !== cut.fieldId,
    ),
  };
  Object.assign(artifact, {
    canonicalBytes: new TextEncoder().encode(canonicalize(stripped)),
  });
  assert.throws(
    () => releaseVerificationBinding(missing),
    { code: 'VERIFICATION_FIXTURE_MISSING' },
    'a missing witness was admitted',
  );

  Reflect.deleteProperty(missing, 'normalizedDefinitionBytes');
  assert.throws(
    () => releaseVerificationBinding(missing),
    { code: 'VERIFICATION_FIXTURE_MISSING' },
    'a coupled operation lost both its witness and source',
  );
});

test('A measured template line may take its declared base from its document', () => {
  const { authored, bindings } = measuredTemplateFixture();
  const result = compileRental(authored, bindings);
  assert.ok(result.status === 'compiled', JSON.stringify(result.diagnostics));
  assert.ok(
    releaseVerificationBinding(result).plan.scenarios.some(
      (s) => s.kind === 'coupledRecord',
    ),
  );
});
