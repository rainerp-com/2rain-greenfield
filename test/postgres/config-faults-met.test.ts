// postgres-suite: none (CONFIG-1, a proof on a branch: run by hand)
/**
 * CONFIG-1, the other way round of `config-check.test.ts`: where the check says
 * "does not hold", the application refuses the press, so the finding is no
 * false alarm. One company with one fault of each kind an owner can really
 * save today: no part of Customize and no compiler stops any of them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { COMPANY } from '../agent/agent-world.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import {
  button,
  check,
  compare,
  designOf,
  entity,
  field,
  link,
  operation,
  own,
  relation,
  role,
  stages,
  type,
  V,
  waits,
  whole,
} from '../helpers/config-made-up.js';
import { ConfigDriver, withConfigWorld } from '../helpers/config-world.js';

const NAME = (local: string) => field(`${local}_name`);

test(
  'what the check says does not hold is refused by the application',
  { timeout: 300_000 },
  async (t) => {
    const design = designOf([
      type('Sighting', [{ label: 'Seen on', type: 'date' }]),
      type('Report', [{ label: 'About', type: 'date', required: true }]),
      link('report', 'Sighting', 'sighting'),
      button('sighting', 'Write a report', 'report', 'sighting', [
        ['name', 'name'],
        ['seen_on', 'about'],
      ]),
      type('Boat'),
      stages('boat', ['Moored', 'At sea', 'Cast off']),
      type('Trip', [
        { label: 'Reason', type: 'text' },
        { label: 'Crew', type: 'number' },
      ]),
      link('trip', 'Boat', 'boat'),
      stages(
        'trip',
        ['Planned', 'Out', 'Leave'],
        ['Planned', 'Dropped', 'Drop'],
        ['Planned', 'Waiting', 'Wait'],
      ),
      {
        kind: 'addLinkedStep',
        entity: entity('trip'),
        action: 'Leave',
        link: relation('trip_boat'),
        operation: operation('boat_action_cast_off'),
      },
      waits('trip', 'Drop', { kind: 'textGiven', field: field('trip_reason') }),
      check(
        'trip',
        'has_crew',
        { ...V, kind: 'required', operand: own('trip_crew') },
        ['action_wait'],
      ),
    ]);
    const report = checkConfig(design);
    const found = (question: string, subject: string) =>
      assert.ok(
        report.findings.some(
          (one) =>
            one.answer === 'doesNotHold' &&
            one.question === question &&
            one.subject === operation(subject),
        ),
        `${question} ${subject}`,
      );
    await withConfigWorld(
      'config-met',
      design,
      hireRelease(design),
      async (at) => {
        const driver = new ConfigDriver(at, design, report);
        const make = async (
          local: string,
          more: Record<string, string> = {},
        ) => {
          const recordId = randomUUID();
          const said = await driver.invoke(
            driver.owner(),
            operation(`${local}_create`),
            {
              recordId,
              legalEntityId: COMPANY,
              values: { [NAME(local)]: 'A name', ...more },
              relations: {},
            },
            false,
          );
          return { recordId, said };
        };
        const press = async (
          local: string,
          does: string,
          recordId: string,
          reviewed = false,
        ) =>
          driver.invoke(
            driver.owner(),
            operation(does),
            {
              recordId,
              expectedRevision: (
                await at.world.read(`custom_${local}`, recordId)
              ).revision,
            },
            reviewed,
          );
        for (const [name, local, does, reviewed] of [
          [
            'a button that copies an empty box into a must',
            'sighting',
            'sighting_report_generate',
            false,
          ],
          ['a step over an empty link', 'trip', 'trip_action_leave', true],
          [
            'an action that asks for a reason',
            'trip',
            'trip_action_drop',
            false,
          ],
          ['a check before an action', 'trip', 'trip_action_wait', false],
        ] as const)
          await t.test(name, async (inner) => {
            found('marked', does);
            const { recordId, said } = await make(local);
            assert.equal(
              said,
              'succeeded',
              'the form let it pass without a word',
            );
            const pressed = await press(local, does, recordId, reviewed);
            inner.diagnostic(pressed.slice(0, 400));
            assert.notEqual(pressed, 'succeeded');
          });
      },
    );
  },
);

test('two checks that can never both pass: here the compiler says no already, in words no owner reads', () => {
  const design = designOf([
    type('Barrel', [{ label: 'Litres', type: 'number', required: true }]),
    check(
      'barrel',
      'least',
      compare(own('barrel_litres'), 'greaterThan', whole(12)),
    ),
    check(
      'barrel',
      'most',
      compare(own('barrel_litres'), 'lessThan', whole(10)),
    ),
  ]);
  const [found] = checkConfig(design).findings.filter(
    ({ answer }) => answer === 'doesNotHold',
  );
  assert.match(found!.story, /can never both pass/u);
  assert.throws(
    () => hireRelease(design),
    /could not prove both a satisfying and violating create example/u,
  );
});

test('an approver without the right to approve: the compiler says no already, in good words', () => {
  const design = designOf([
    type('Oil order'),
    stages('oil_order', ['Written', 'Sent', 'Send']),
    role('keeper', 'Keeper', ['oil_order_read']),
    {
      kind: 'requireApproval',
      entity: entity('oil_order'),
      action: 'Send',
      approver: { kind: 'role', roleKey: 'keeper' },
    },
  ]);
  assert.ok(
    checkConfig(design).findings.some(
      ({ question, subject }) =>
        question === 'who' && subject === operation('oil_order_action_send'),
    ),
  );
  assert.throws(() => hireRelease(design), /so nobody could approve/u);
});
