/**
 * SETUP-CHECK-1: the check over whole configurations. Every type here is
 * made up; no code names one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import { FAULTS } from '../helpers/config-faults.js';
import {
  designOf,
  entity,
  MADE_UP,
  operation,
} from '../helpers/config-made-up.js';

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

test('a role that Customize keeps from an action is named by the key it is stored under', () => {
  const VERSION = '0b0f1c1e-1111-4111-8111-111111111111';
  const act = operation('permit_action_give');
  const wait = MADE_UP.find(({ name }) =>
    name.startsWith('a move that waits'),
  )!;
  const design = designOf(wait.patches());
  const key = 'admin';
  const may = (kept: readonly string[], held = key) =>
    (
      checkConfig(
        {
          ...design,
          operationRoleNarrowings: kept.map((roleKey) => ({
            operationId: act,
            roleKey,
          })),
        },
        {
          people: [
            { name: 'Ada', roles: [{ roleKey: held, companies: 'all' }] },
            { name: 'Bo', seat: 'owner', roles: [] },
          ],
        },
      ).can.find((one) => one.act.actId === act)?.by ?? []
    ).includes('Ada');
  const stored = `staff-business:${key}:${VERSION}`;
  assert.ok(may([]));
  const replacement = `staff-business:${key}:0b0f1c1e-2222-4222-8222-222222222222`;
  assert.ok(
    may([stored], replacement),
    'an exclusion on the old version hid a right still granted by the new one',
  );
  assert.ok(!may([replacement], replacement));
  for (const held of [key, stored]) {
    assert.ok(!may([key], held));
    assert.ok(!may([stored], held));
    assert.ok(may([`staff-business:another:${VERSION}`], held));
  }
});
