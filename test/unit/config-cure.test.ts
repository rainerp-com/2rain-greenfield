/**
 * CURE-1: every fault made on purpose, and the 28 wrong designs of the reader: what
 * is offered to put it right, or that no fix is known. Every type here is made up; no
 * code names one. Each fix is compiled by today's compiler.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import {
  faultKey,
  isFault,
} from '../../packages/canonical-model/src/config-told.js';
import {
  rightProblem,
  storedProblem,
} from '../../packages/customization/src/config-cure-changes.js';
import {
  askedOf,
  inUse,
} from '../../packages/customization/src/config-cure.js';
import { EXPECTED } from '../helpers/config-cure-expected.js';
import { CASES, cureCase } from '../helpers/config-cure-run.js';

test('every fault on purpose has its line in the table', () => {
  assert.deepEqual(
    CASES.map(({ road, name }) => `${road}: ${name}`).sort(),
    Object.keys(EXPECTED).sort(),
  );
});
for (const one of CASES) {
  const name = `${one.road}: ${one.name}`;
  test(`the fix: ${name}`, () => {
    const expected = EXPECTED[name]!;
    if (typeof expected === 'string') {
      assert.throws(
        () => cureCase(one),
        expected === 'notStorable'
          ? /CANON_SCHEMA_INVALID/u
          : (error: Error) => !/CANON_SCHEMA_INVALID/u.test(error.message),
      );
      return;
    }
    const { trial, answers } = cureCase(one);
    const { used } = askedOf(trial);
    assert.deepEqual(
      answers.map(({ cures: [first] }) =>
        first ? `${first.goes}: ${first.says}` : null,
      ),
      expected,
      JSON.stringify(answers.map(({ refused }) => refused)),
    );
    for (const { cures, finding } of answers)
      for (const { says, design, changes } of cures) {
        assert.match(says, /^\S.*\.$/u);
        assert.equal(storedProblem(inUse(trial.live), used, design), null);
        assert.equal(rightProblem(used, design), null);
        // It is gone there, and nobody takes it for a change that does nothing.
        assert.ok(
          !checkConfig(design).findings.some(
            (still) => isFault(still) && faultKey(still) === faultKey(finding),
          ),
        );
        assert.ok(changes.touches.length > 0);
      }
  });
}
