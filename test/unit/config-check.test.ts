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
  link,
  MADE_UP,
  operation,
  relation,
  type,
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

// CHANGE-MUST: what older records may lack is asked of every new one, so what
// stops a new record has to be found as with a must that all of them have.
for (const name of [
  'a must that no form shows',
  'a link that is a must, to a type nobody can make',
  'a button copies what nobody can fill in',
])
  test(`asked of new records alone: ${name}`, () => {
    const { expect, design } = FAULTS.find((one) => one.name === name)!;
    const whole = design() as Record<
      string,
      readonly Record<string, unknown>[]
    >;
    const marked = {
      ...whole,
      fields: whole.fields!.map((one) =>
        one.presence === 'required'
          ? { ...one, presence: 'optional', olderMayLack: 'newOnly' }
          : one,
      ),
      relations: whole.relations!.map((one) =>
        one.required === true && one.ownership === 'reference'
          ? { ...one, required: false, olderMayLack: 'newOnly' }
          : one,
      ),
    };
    assert.ok(
      checkConfig(marked).findings.some(
        (one) =>
          one.answer === (expect.answer ?? 'doesNotHold') &&
          one.question === expect.question &&
          one.block === expect.block &&
          one.subject.includes(expect.subject),
      ),
      'what stops a new record was not found behind the mark',
    );
  });

// CHANGE-MUST marks live in nullable storage; the record block already asks
// for both on create. Declaring the mark must not claim an edit-time rule the
// checker does not yet fully model (in particular, a non-editable link).
test('new-only musts are followed, but edit-time marks remain unknown', () => {
  const base = [type('Keeper'), type('Lantern')];
  const marked = (olderRecords: 'newOnly' | 'whenEdited') =>
    designOf([
      ...base,
      {
        kind: 'addField',
        entity: entity('lantern'),
        field: { label: 'Oil', type: 'number', required: true, olderRecords },
      },
      {
        kind: 'changeSet',
        patches: [
          {
            ...link('lantern', 'Keeper', 'keeper'),
            required: true,
            olderRecords,
          },
          ...(olderRecords === 'whenEdited'
            ? [
                {
                  kind: 'declareLinkLater',
                  entity: entity('lantern'),
                  links: [relation('lantern_keeper')],
                  change: 'yes',
                },
              ]
            : []),
        ],
      },
    ]);
  const newOnly = checkConfig(marked('newOnly'));
  assert.equal(newOnly.types.get(entity('lantern')), 'holds');
  assert.equal(newOnly.types.get(entity('keeper')), 'holds');
  assert.ok(
    !newOnly.findings.some(({ block }) => block.includes('olderMayLack')),
  );
  const edit = checkConfig(marked('whenEdited'));
  assert.equal(edit.types.get(entity('lantern')), 'notKnown');
  for (const block of ['fields', 'relations'])
    assert.ok(
      edit.findings.some(
        (one) =>
          one.answer === 'notKnown' &&
          one.block === `${block}.olderMayLack=whenEdited`,
      ),
    );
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
