/**
 * REAL-FAULTS-1, from the third read of BATCH-301: the list of rights that the
 * server ships is narrowed to what the design it changes, or the one it makes,
 * declares. A right that the design had and the change lost is still named by
 * it, so the change is refused; one that neither knows says nothing.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  canonicalizeNormalized,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  compileCustomizationCandidate,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import {
  acknowledgement,
  base,
  IN_PROCESS,
  tip,
} from '../helpers/combined-business.js';

const LOST = 'northstar.app:permission.custom_parcel_read';
const type = (label: string) =>
  CustomizationPatchSchema.parse({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  });
const listed = {
  ...acknowledgement,
  entries: [
    ...acknowledgement.entries,
    { permissionId: LOST, resource: 'northstar.app:entity.party' },
  ],
};
/** The design a company stands on has parcels; the change makes one without. */
const standing = (() => {
  const applied = applyCustomizationPatches(base, [type('Parcel')]);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const bytes = canonicalizeNormalized(
    normalizeApplicationPackage(applied.authored),
  );
  assert.ok(bytes.includes(LOST));
  return {
    ...tip,
    normalizedDefinitionBytes: new TextEncoder().encode(bytes),
  };
})();
const made = (parent: typeof tip) =>
  compileCustomizationCandidate({
    acknowledgement: listed,
    base,
    chain: [type('Crate')],
    parent,
    sandbox: IN_PROCESS,
  });

test('a right that a change loses is refused while the list of rights names it', () => {
  const lost = made(standing);
  assert.equal(lost.status, 'rejected', 'a lost right went by unsaid');
  const said = JSON.stringify(lost.status === 'rejected' && lost.diagnostics);
  assert.ok(
    said.includes('COMPILER_PERMISSION_ACKNOWLEDGEMENT_STALE'),
    `a lost right went by unsaid: ${said.slice(0, 500)}`,
  );
  assert.ok(said.includes(LOST), said.slice(0, 500));
});

test('one that neither design knows says nothing about the change', () => {
  const unknown = made(tip);
  assert.notEqual(
    unknown.status,
    'rejected',
    JSON.stringify(unknown).slice(0, 500),
  );
});
