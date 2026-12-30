// postgres-suite: none (CONFIG-1, a proof on a branch: run by hand)
/**
 * CONFIG-1 section 6.1: findings of the check in designs the repository has,
 * as a person meets them. The first three are of the company of
 * three-in-one-setup.ts, as it is; the other two of a small one with own code.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { COMPANY } from '../agent/agent-world.js';
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import { hirePresses } from '../helpers/company-rule-world.js';
import {
  code,
  designOf,
  entity,
  field,
  operation,
  type,
  wickPrice,
} from '../helpers/config-made-up.js';
import { ConfigDriver, withConfigWorld } from '../helpers/config-world.js';
import { composeThreeInOne } from '../helpers/three-in-one-setup.js';

test(
  'a ready-made company: a must that no box tells of, and an approval in a company of one',
  { timeout: 600_000 },
  async (t) => {
    const { authored } = composeThreeInOne();
    const alone = {
      people: [{ name: 'the owner', owner: true as const, roleKeys: [] }],
    };
    const told = checkConfig(authored, alone).findings;
    const about = (question: string, subject: string) =>
      told.find(
        (one) => one.question === question && one.subject.endsWith(subject),
      );
    await withConfigWorld(
      'config-faults',
      authored,
      hireRelease(authored),
      async (at) => {
        const driver = new ConfigDriver(at, authored, checkConfig(authored));
        const act = (local: string) =>
          driver.report.can.find((one) => one.act.actId === operation(local))!
            .act;
        const { tenantId } = at.runtime.identity;
        const pages = hirePresses(
          at.runtime as never,
          at.world,
          at.pool,
          tenantId,
        );
        await t.test(
          '“Take unit in” is refused for a link the form never asked for',
          async (inner) => {
            assert.ok(about('marked', 'custom_jobs_action_take_unit_in'));
            const job = await driver.make(act('jobs_create'), driver.owner());
            const opened = await driver.perform(
              act('jobs_action_open'),
              job,
              'the owner',
            );
            assert.equal(opened, 'succeeded');
            const { text } = await pages.page(
              'custom_jobs',
              operation('jobs_action_take_unit_in'),
              job,
            );
            const said =
              /[^.]*(?:Fleet unit|unit)[^.]*(?:empty|linked|link|names|choose)[^.]*\./iu.exec(
                text,
              )?.[0];
            inner.diagnostic(
              `the page says: ${(said ?? text.slice(0, 1200)).trim()}`,
            );
            assert.ok(said, text.slice(0, 3000));
            assert.equal(await pages.stage('custom_jobs', job), 'open');
          },
        );
        await t.test(
          '“Agree” can be asked for by the owner who works alone, and never be given',
          async (inner) => {
            const found = about('who', 'custom_rental_orders_action_agree');
            assert.ok(found);
            inner.diagnostic(`the check says: ${found.story}`);
            const order = await driver.make(
              act('rental_orders_create'),
              driver.owner(),
            );
            const { recordApprovals } = at.runtime;
            const { revision } = await at.world.read(
              'custom_rental_orders',
              order,
            );
            const agree = operation('rental_orders_action_agree');
            const asked = await driver.owner()((view) =>
              recordApprovals.submit(
                view,
                agree,
                { recordId: order, expectedRevision: revision },
                COMPANY,
              ),
            );
            const said = await driver
              .owner()((view) =>
                recordApprovals.decide(
                  view,
                  asked,
                  'APPROVED',
                  'I am alone here',
                ),
              )
              .then(String, (error: Error) => error.message);
            inner.diagnostic(`the owner's own yes: ${said}`);
            assert.notEqual(said, 'decided');
            const pressed = await driver.invoke(
              driver.owner(),
              agree,
              { recordId: order, expectedRevision: revision },
              false,
            );
            inner.diagnostic(`pressing it all the same: ${pressed}`);
            assert.match(pressed, /APPROVAL/u);
            assert.equal(
              await pages.stage('custom_rental_orders', order),
              'quote',
            );
          },
        );
      },
    );
  },
);

test(
  'own code today: one program stops every save of a record, and one empties a must',
  { timeout: 600_000 },
  async (t) => {
    const design = designOf([
      type('Wick', [
        { label: 'Hours', type: 'number' },
        { label: 'Length', type: 'number' },
      ]),
      code(
        wickPrice({
          body: 'if (input.hours > 100) { while (true) { /* never ends */ } } return { length: input.hours * 2 };',
        }),
      ),
      type('Tag', [{ label: 'Colour', type: 'text', required: true }]),
      code({
        logicBlockId: 'tag-colour',
        label: 'Tag colour',
        description: 'What a tag looks like.',
        inputs: [{ key: 'name', label: 'Name', type: 'text' }],
        outputs: [{ key: 'colour', label: 'Colour', type: 'text' }],
        body: "return { colour: input.name === 'plain' ? '' : 'red' };",
        examples: [
          { label: 'any', input: { name: 'a' }, output: { colour: 'red' } },
        ],
        uses: [
          {
            entityId: entity('tag'),
            inputs: [{ port: 'name', fieldId: field('tag_name') }],
            sets: [
              { port: 'colour', fieldId: field('tag_colour'), when: 'always' },
            ],
            guards: [],
          },
        ],
      } satisfies Row),
    ]);
    const report = checkConfig(design);
    await withConfigWorld(
      'config-code',
      design,
      hireRelease(design),
      async (at) => {
        const driver = new ConfigDriver(at, design, report);
        const make = (local: string, values: Record<string, string>) => {
          const recordId = randomUUID();
          return driver
            .invoke(
              driver.owner(),
              operation(`${local}_create`),
              { recordId, legalEntityId: COMPANY, values, relations: {} },
              false,
            )
            .then((said) => ({ recordId, said }));
        };
        await t.test(
          'a must of the program whose box does not say so',
          async (inner) => {
            assert.ok(
              report.findings.some(
                (one) =>
                  one.question === 'marked' &&
                  one.block === 'own code' &&
                  one.subject === operation('wick_create'),
              ),
            );
            const { said } = await make('wick', { [field('wick_name')]: 'W' });
            inner.diagnostic(said);
            assert.match(said, /needs a value/u);
          },
        );
        await t.test(
          'a program that never ends: nobody can save, the owner neither',
          async (inner) => {
            const { said } = await make('wick', {
              [field('wick_name')]: 'W',
              [field('wick_hours')]: '101',
            });
            inner.diagnostic(said);
            assert.match(said, /longer than allowed/u);
          },
        );
        await t.test('a program that empties a must', async (inner) => {
          const { recordId, said } = await make('tag', {
            [field('tag_name')]: 'plain',
            [field('tag_colour')]: 'blue',
          });
          inner.diagnostic(said);
          assert.equal(said, 'succeeded');
          const { values } = await at.world.read('custom_tag', recordId);
          inner.diagnostic(
            `stored in the must: ${JSON.stringify(values[field('tag_colour')])}`,
          );
          assert.equal(values[field('tag_colour')], '');
          // A person who leaves the same box empty is refused.
          const typed = await make('wick', { [field('wick_hours')]: '3' });
          inner.diagnostic(`a person without the must: ${typed.said}`);
          assert.notEqual(typed.said, 'succeeded');
        });
      },
    );
  },
);
