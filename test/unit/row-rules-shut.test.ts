/**
 * BANK-RULES-1, slice 3: a rule that goes with nobody asked is shut on every road. No
 * program calls it, no step, clock, row of an import or tool of the assistant is it, and
 * what a company would say it with is closed to who signs in.
 */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

import {
  STEP_CATALOG,
  type StepCatalogEntry,
} from '../../packages/canonical-model/src/step-catalog.js';
import {
  STAFF_KINDS_AFTER_OWN_REVIEW,
  STAFF_PARTS_CLOSED,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';

test('nothing in the program starts it: it is made, handed on, and called by tests alone', () => {
  const named = globSync('{packages,apps,scripts}/**/*.{ts,mjs,js}', {
    exclude: (path) => /node_modules|dist/u.test(path),
  })
    .filter((path) =>
      /\bbookRowsItself\b|\browMaking\.itself\b/u.test(
        readFileSync(path, 'utf8'),
      ),
    )
    .map((path) => path.replaceAll('\\', '/'))
    .sort();
  assert.deepEqual(named, [
    'packages/postgres-provider/src/composed-application-runtime.ts',
    'packages/postgres-provider/src/serving-gateways.ts',
  ]);
  for (const path of named)
    assert.doesNotMatch(
      readFileSync(path, 'utf8'),
      /\bbookRowsItself\(|\browMaking\.itself\(/u,
      `${path} calls it`,
    );
});

test('what a person presses for all rows is no step, no row of a list and needs a yes', () => {
  const entry: StepCatalogEntry = STEP_CATALOG.bookByRules;
  assert.ok(entry.notAStep);
  assert.equal(entry.onlyByYes, 'posts');
  assert.equal(entry.ticked, undefined);
  assert.equal(entry.onRow, undefined);
  assert.equal(entry.proposable, undefined);
  assert.equal(entry.workflowMayPrepare, undefined);
});

test('who signs in makes no rule, and lets none go by itself when rules are opened', () => {
  assert.ok(STAFF_KINDS_AFTER_OWN_REVIEW.includes('declareRowRule'));
  assert.deepEqual(STAFF_PARTS_CLOSED.untilOwnReview.declareRowRule, ['alone']);
});
