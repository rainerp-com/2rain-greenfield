/**
 * READ-PARTS-1-S1, made-up types only: a step that may only be done when a box says
 * so. That box is put away. Is the step still held back, or is the place named?
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { designInUse, stillNamed } from '../../packages/canonical-model/src/parts-away.js';
import { hasTransitionGuards } from '../../packages/canonical-model/src/formula-validation-bindings.js';
import { compileRental } from '../../test/helpers/line-totals-fixture.js';
import { without } from '../../test/helpers/parts-away-world.js';
import { guardedDesign, INSPECTED_PART } from './guard-world.js';

test('a step that waits for a box keeps the box there, by name', () => {
  const design = guardedDesign();
  assert.ok(hasTransitionGuards(design));
  assert.equal(compileRental(design as never, customPermissionBindings(design)).status, 'compiled');
  const away = without(design, INSPECTED_PART);
  const done = compileRental(away as never, customPermissionBindings(away)) as Record<string, unknown>;
  console.log('still', JSON.stringify(stillNamed(away)), 'guards', hasTransitionGuards(designInUse(away)), 'compile', done.status, done.status === 'compiled' ? '' : JSON.stringify(done.diagnostics).slice(0, 400));
  assert.ok(stillNamed(away).length, 'the condition of the step went, and nobody was told');
});
