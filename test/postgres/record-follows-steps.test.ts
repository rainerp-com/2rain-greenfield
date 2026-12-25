// postgres-suite: postgres-543 (estimate 120 s)
/**
 * RECORD-FOLLOWS-1 beside what was there: an action that does steps, a step
 * that makes the very record, a first record that a step moves, one that is
 * archived and restored, and a duplicate that is merged away.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  act,
  followChain,
  followsRelease,
  generate,
  id,
  type Json,
} from '../helpers/record-follows-fixture.js';
import { followsWorld } from '../helpers/record-follows-world.js';

const J12 = '2031-06-12';

/** Agreeing a repair presses its own button as a step; finishing a Sheet
 * paints the unit it names. */
const chain = (): Json[] => [
  ...followChain(),
  {
    kind: 'addLinkedStep',
    entity: id('entity', 'repair'),
    action: 'Agree',
    operation: generate('repair', 'test'),
  },
  {
    kind: 'addRecordType',
    label: 'Sheet',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addLink',
    entity: id('entity', 'sheet'),
    label: 'Unit',
    target: id('entity', 'unit'),
    required: false,
  },
  {
    kind: 'declareLifecycle',
    entity: id('entity', 'sheet'),
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Done', role: 'success' }],
    transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
  },
  {
    kind: 'addLinkedStep',
    entity: id('entity', 'sheet'),
    action: 'Finish',
    link: id('relation', 'sheet_unit'),
    operation: act('unit', 'paint'),
  },
];

test('a record that follows, beside steps, the archive and a merge', (t) =>
  followsWorld(
    async (w) => {
      await t.test('a step made it already: one record', async () => {
        const repair = await w.add('repair', { name: 'T1', promised: J12 });
        await w.pressSteps('repair', repair.recordId, 'agree');
        assert.deepEqual(await w.plan('test', repair.recordId), [
          `planned ${J12}`,
        ]);
      });
      await t.test(
        'a first record that another one’s action moves is followed too',
        async () => {
          const unit = await w.add('unit', { name: 'T2' });
          const sheet = await w.add(
            'sheet',
            { name: 'S2' },
            { unit: unit.recordId },
          );
          const done = await w.pressSteps('sheet', sheet.recordId, 'finish');
          assert.deepEqual(done.read, ['Assembly is planned (Unit “T2”).']);
          assert.deepEqual(await w.plan('assembly', unit.recordId), [
            'planned null',
          ]);
        },
      );
      await t.test(
        'archived it waits for its follower; restored with its stage it is needed again',
        async () => {
          const unit = await w.add('unit', { name: 'T3' });
          await w.move('unit', unit.recordId, 'paint');
          const [job] = await w.following('assembly', unit.recordId);
          const at = async (type: string, record: string) => ({
            recordId: record,
            expectedRevision: (await w.stored(type, record)).revision,
          });
          await assert.rejects(
            w.press(
              id('operation', 'unit_archive'),
              await at('unit', unit.recordId),
            ),
          );
          await w.press(
            id('operation', 'assembly_archive'),
            await at('assembly', job!.recordId),
          );
          const gone = await w.press(
            id('operation', 'unit_archive'),
            await at('unit', unit.recordId),
          );
          const back = await w.press(id('operation', 'unit_restore'), {
            recordId: unit.recordId,
            expectedRevision: gone.revision,
          });
          assert.deepEqual(back.read, ['Assembly is planned (Unit “T3”).']);
          assert.equal(
            (await w.following('assembly', unit.recordId)).length,
            1,
          );
        },
      );
      await t.test(
        'a duplicate whose follower stands is not merged away',
        async () => {
          const [one, two] = [
            await w.add('unit', { name: 'T4' }),
            await w.add('unit', { name: 'T4 again' }),
          ];
          await w.move('unit', two.recordId, 'paint');
          const answer = await w.as('manager', (view) =>
            w.app.runtime.recordMerges.preview(view, {
              entityId: id('entity', 'unit'),
              duplicateId: two.recordId,
              keepId: one.recordId,
              company: COMPANY,
            } as never),
          );
          assert.match(JSON.stringify(answer), /ssembly/u);
          assert.ok(!('token' in (answer as object)), JSON.stringify(answer));
        },
      );
    },
    'record-follows-steps',
    followsRelease(chain()),
  ));
