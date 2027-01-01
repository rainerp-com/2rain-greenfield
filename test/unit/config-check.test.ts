/**
 * SETUP-CHECK-1: the check over whole configurations. Every type here is
 * made up; no code names one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import { FAULTS } from '../helpers/config-faults.js';
import { designOf, entity, MADE_UP } from '../helpers/config-made-up.js';

for (const { name, types, patches } of MADE_UP)
  test(`holds: ${name}`, () => {
    const report = checkConfig(designOf(patches()));
    assert.deepEqual(
      report.findings
        .filter(({ answer }) => answer === 'doesNotHold')
        .map(({ story }) => story),
      [],
    );
    for (const one of types)
      assert.ok(
        // Own code without a ring is never told as good.
        report.types.get(entity(one)) ===
          (one === 'wick' ? 'notKnown' : 'holds'),
        one,
      );
  });

for (const { name, expect, people, design } of FAULTS)
  test(`a fault on purpose: ${name}`, () => {
    if (expect.compiler) {
      assert.throws(() => hireRelease(design()), expect.compiler);
      return;
    }
    const { findings, hints, verdict } = checkConfig(
      design(),
      people ? { people } : {},
    );
    if (expect.hint) {
      assert.ok(
        hints.some(
          (one) =>
            one.subject.includes(expect.subject) &&
            expect.hint!.test(one.story),
        ),
      );
      return;
    }
    const found = findings.find(
      (one) =>
        one.answer === (expect.answer ?? 'doesNotHold') &&
        one.question === expect.question &&
        one.block === expect.block &&
        one.subject.includes(expect.subject),
    );
    assert.ok(
      found,
      JSON.stringify(
        findings
          .filter(({ entityId }) => entityId?.includes('custom'))
          .map((one) => [one.answer, one.question, one.block, one.subject]),
      ),
    );
    assert.notEqual(verdict, 'holds');
    assert.match(found.story, /\S.*[.!?]$/u);
    assert.match(found.cure, /\S.*[.!?]$/u);
  });
