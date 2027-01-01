/** READ-PARTS-1-S1: rights with a part away, by the compile, on made-up types. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { stillNamed } from '../../packages/canonical-model/src/parts-away.js';
import { projectionPayload } from '../../test/compiler/helpers.js';
import { compileRental } from '../../test/helpers/line-totals-fixture.js';
import { back, helpedDesign, kiteDesign, PARTS, without } from '../../test/helpers/parts-away-world.js';
type Row = Record<string, any>;
const of = (d: Row) => {
  const done = compileRental(d as never, customPermissionBindings(d)) as Row;
  assert.equal(done.status, 'compiled', JSON.stringify(done.diagnostics ?? '').slice(0, 500));
  const says = (name: string) => projectionPayload<Row>(done as never, done.bundle.releaseManifest.projections.find((p: Row) => p.familyId.endsWith(`.${name}`)).familyId);
  return { root: done.releaseRoot, roleReads: says('query-catalog').roleReads, policy: says('policy-references'), ops: says('operation-catalog').operations.map((o: Row) => [o.operationId, o.permission, o.confirmation, o.lifecycle, o.audit]) };
};
test('every part at once: whose right is what, for each act, is the same', () => {
  const design = helpedDesign(kiteDesign());
  const all = without(design, PARTS.care, PARTS.maker, PARTS.gale, PARTS.dry);
  assert.deepEqual(stillNamed(all), []);
  const [a, b, c] = [of(design), of(all), of(back(all))];
  assert.deepEqual(b.policy, a.policy);
  assert.deepEqual(b.roleReads, a.roleReads);
  assert.deepEqual(b.ops, a.ops);
  assert.deepEqual(c, a);
});
