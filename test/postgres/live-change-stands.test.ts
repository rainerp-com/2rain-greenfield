// postgres-suite: postgres-748 (estimate 180 s)
/**
 * CHANGE-1: what stands after endings on a live company: a value a later change
 * wrote over, and a change of another company.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { type Json } from '../helpers/record-follows-fixture.js';
import {
  type Company,
  field,
  oneCompany,
  twoCompanies,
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
      // The names and companions on a stored change are calculated by
      // the service. A caller cannot silently end a different part with it.
      const first = (await standing(a))[0]!;
      for (const extra of [
        { with: [{ of: first.patchId, member: 0 }] },
        { with: [{ of: first.patchId, member: 0, instead: look('teal') }] },
        { names: { of: 'A different change', does: 'ends' } },
      ]) {
        assert.match(
          await a.draft(ends(note.patchId, extra)),
          /worked out here, never sent with it/u,
          'a caller supplied a companion change or its name',
        );
      }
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
