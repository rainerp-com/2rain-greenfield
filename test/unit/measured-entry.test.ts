import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeApplicationPackage,
  invalidQuantityEntry,
} from '../../packages/canonical-model/src/index.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import {
  cut,
  measuredFixture,
  visit,
} from '../helpers/measured-entry-fixture.js';

test('Two independently named record groups compile executed coupled witnesses', () => {
  const { authored, bindings } = measuredFixture();
  const normalized = normalizeApplicationPackage({
    ...authored,
    package: { ...authored.package, provenance: 'firstParty' },
  });
  assert.equal(invalidQuantityEntry(normalized), undefined);
  const result = compileRental(authored, bindings);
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
});
