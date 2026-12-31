// postgres-suite: postgres-964 (estimate 300 s)
/**
 * CHANGE-1: what stands after endings on a live company: a value a later change
 * wrote over, a stage that records stand at, the numbers that were given, and
 * a change of another company.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { type Json } from '../helpers/record-follows-fixture.js';
import {
  type Company,
  field,
  oneCompany,
  twoCompanies,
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
const look = (accent: string): Json => ({
  kind: 'declareCompanyLook',
  accent,
  ground: 'white',
  corners: 'soft',
  rows: 'comfortable',
  mode: 'device',
});

test(
  'what ended does not come back through a later one, also where nothing is seen of it',
  LONG,
  () =>
    oneCompany('live-over', async (a) => {
      await a.makeZorbles();
      await a.ship(look('teal'), 'a look');
      const first = await last(a);
      await a.ship(look('plum'), 'another look');
      const second = await last(a);
      // Nothing of the live design moves by it, and it goes live all the same.
      await a.ship(ends(first.patchId), 'the first ends');
      const ending = await last(a);
      assert.equal(ending.kind, 'declareLiveChange');
      const ids = (await standing(a)).map(({ patchId }) => patchId);
      assert.ok(!ids.includes(first.patchId));
      assert.ok(ids.includes(second.patchId));
      const accent = async () =>
        /"accent":"(\w+)"/u.exec(JSON.stringify(await a.design()))?.[1];
      assert.equal(await accent(), 'plum');
      await a.ship(ends(second.patchId), 'the second ends');
      assert.equal(await accent(), undefined);
      // Its ending ends: the first stands again, and is on the list again.
      await a.ship(ends(ending.patchId), 'the first is back');
      assert.equal(await accent(), 'teal');
      assert.ok(
        (await standing(a)).some(({ patchId }) => patchId === first.patchId),
      );
      // One step back is one step back, whatever it was.
      await a.takeBack();
      assert.equal(await accent(), undefined);
      assert.equal(await a.tryAdd({ name: 'Still here' }), 'saved');
    }),
);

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

test(
  'a change is ended by its own company alone, and nobody brings what it does',
  LONG,
  () =>
    twoCompanies('live-whose', async (a, b) => {
      await a.makeZorbles();
      await a.ship(field('Note'), 'a field');
      const note = await last(a);
      await b.makeZorbles();
      assert.match(
        await b.draft(ends(note.patchId)),
        /^That change is not in your live design any more\.$/u,
      );
      const sent = {
        difference: [{ at: ['staffRoles'], now: [] }],
      };
      assert.match(
        await a.draft(ends(note.patchId, sent)),
        /worked out here, never sent with it/u,
      );
      assert.match(
        await a.draft({
          kind: 'changeSet',
          patches: [field('Other'), ends(note.patchId, sent)],
        }),
        /needs its own draft/u,
      );
      // Drafted twice on one design, and only one of them still fits after it.
      await a.ship(look('teal'), 'a look');
      const early = await a.draft(ends(note.patchId));
      await a.ship(ends((await last(a)).patchId), 'the look ends');
      await assert.rejects(a.service.approve(early));
      await a.ship(ends(note.patchId), 'the field ends');
      assert.equal(
        (await standing(b)).length,
        1,
        'the other company has what it had',
      );
    }),
);
