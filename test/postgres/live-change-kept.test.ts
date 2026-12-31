// postgres-suite: postgres-961 (estimate 150 s)
/**
 * CHANGE-1: what records keep after endings: the way on from a stage that they stand
 * at, and the numbers that they were given.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { type Json } from '../helpers/record-follows-fixture.js';
import {
  type Company,
  field,
  oneCompany,
  ZORBLE,
} from '../helpers/taken-back-world.js';

const LONG = { timeout: 1_200_000 };
const ends = (of: string, more: Json = {}): Json => ({
  kind: 'declareLiveChange',
  of,
  ...more,
});
/** The changes that stand, oldest first. */
const standing = async ({ service }: Company) =>
  (await service.status()).activeChain;
const last = async (company: Company) => (await standing(company)).at(-1)!;
test(
  'a record that stands at a stage goes on from there after the stage ended',
  LONG,
  () =>
    oneCompany('live-stage', async (a) => {
      await a.makeZorbles();
      await a.ship(
        {
          kind: 'extendLifecycle',
          entity: ZORBLE,
          states: [{ label: 'Paused' }],
          transitions: [
            { label: 'Pause', from: 'Open', to: 'Paused' },
            { label: 'Go on', from: 'Paused', to: 'Open' },
          ],
        },
        'a stage',
      );
      const stage = await last(a);
      const paused = await a.add({ name: 'Paused' });
      const open = await a.add({ name: 'Open' });
      assert.equal(await a.move(paused, 'pause'), 'saved');
      await a.ship(ends(stage.patchId), 'the stage ends');
      assert.notEqual(await a.move(open, 'pause').catch(String), 'saved');
      assert.equal(await a.move(paused, 'go_on'), 'saved');
      assert.equal(await a.move(paused, 'close'), 'saved');
      assert.equal(await a.move(open, 'close'), 'saved');
    }),
);

test(
  'the numbers that were given stay, and no new field gives one of them again',
  LONG,
  () =>
    oneCompany('live-numbers', async (a) => {
      await a.makeZorbles();
      const number = (label: string, start = '0101'): Json => ({
        kind: 'declareNumbering',
        entity: ZORBLE,
        label,
        prefix: 'J',
        start,
      });
      await a.ship(number('Number'), 'a numbering');
      const numbering = await last(a);
      const one = await a.add({ name: 'One' });
      const given = async () =>
        JSON.stringify((await a.read(one)).values).includes('J-0101');
      assert.ok(await given());
      await a.ship(ends(numbering.patchId), 'the numbering ends');
      assert.ok(await given(), 'the number is not seen any more');
      // It is a field that a person fills in now.
      assert.equal(await a.edit(one, { name: 'One again' }), 'saved');
      // Back again it would start at a number that is given: said in words.
      const back = await a.draft(ends((await last(a)).patchId));
      assert.match(back, /J-0101 is already in|J-0101 was given/u);

      // A number field that was put away with its type's change holds numbers
      // too: a new field may not start among them.
      await a.ship(field('Code'), 'a field for codes');
      const code = await last(a);
      assert.equal(await a.edit(one, { code: 'K-0107' }), 'saved');
      await a.ship(ends(code.patchId), 'the field ends');
      const among = await a.draft({
        ...number('Second'),
        prefix: 'K',
      });
      assert.match(among, /K-0107 (?:is already|was given)/u);
      await a.ship({ ...number('Second', '0108'), prefix: 'K' }, 'above them');
    }),
);
