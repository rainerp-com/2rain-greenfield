// postgres-suite: postgres-922 (estimate 170 s)
/**
 * CHANGE-1: a box that is live becomes a must, of new records only or of old
 * ones when they are edited, on a record type that no code names.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { type Json } from '../helpers/record-follows-fixture.js';
import { type Company, oneCompany } from '../helpers/taken-back-world.js';

/** The change that is live and has this kind; the last one. */
const changeOf = async (company: Company, kind: string) => {
  const { activeChain } = await company.service.status();
  const found = activeChain.findLast((one) => one.kind === kind);
  assert.ok(found, kind);
  return found.patchId;
};
const type = (must: boolean): Json => ({
  kind: 'addRecordType',
  label: 'Zorble',
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Name', type: 'text', required: true },
    {
      label: 'Tint',
      type: 'choice',
      options: ['Blue', 'Red'],
      ...(must && { required: true }),
    },
  ],
});
const BLUE = 'northstar.app:option.custom_zorble_tint_blue';

const ends = (of: string, more: Json = {}): Json => ({
  kind: 'declareLiveChange',
  of,
  ...more,
});
const LONG = { timeout: 1_200_000 };

test('a box that is live becomes a must, of new records only', LONG, () =>
  oneCompany('live-must-new', async (a) => {
    await a.makeZorbles();
    const old = await a.add({ name: 'Old' });
    const set = await changeOf(a, 'changeSet');
    const said = await a.draft(ends(set, { member: 0, instead: type(true) }));
    assert.match(said, /Say what is asked of them/u);
    await a.ship(
      ends(set, { member: 0, instead: type(true), old: 'newOnly' }),
      'a must, of new records',
    );
    const without = await a.tryAdd({ name: 'New' });
    console.log('# a new one without', without);
    assert.notEqual(without, 'saved');
    assert.equal(await a.tryAdd({ name: 'New', tint: BLUE }), 'saved');
    // An old one goes on as it is, by its page and by its action.
    assert.equal(await a.edit(old, { name: 'Old still' }), 'saved');
    assert.equal(await a.move(old, 'close'), 'saved');
    // What it has, it keeps.
    const filled = await a.add({ name: 'Filled', tint: BLUE });
    const emptied = await a.edit(filled, { tint: null });
    console.log('# emptied', emptied);
    assert.notEqual(emptied, 'saved');
    // And it is no must again.
    await a.ship(ends(await changeOf(a, 'declareLiveChange')), 'no must again');
    assert.equal(await a.tryAdd({ name: 'Newer' }), 'saved');
  }),
);

test(
  'a box that is live becomes a must, of an old record when it is edited',
  LONG,
  () =>
    oneCompany('live-must-edit', async (a) => {
      await a.makeZorbles();
      const old = await a.add({ name: 'Old' });
      const other = await a.add({ name: 'Other' });
      await a.ship(
        ends(await changeOf(a, 'changeSet'), {
          member: 0,
          instead: type(true),
          old: 'whenEdited',
        }),
        'a must, of old ones when they are edited',
      );
      assert.match(
        await a.edit(old, { name: 'x' }),
        /“Tint” must be filled in now/u,
      );
      // The action of an old one does not wait for it.
      assert.equal(await a.move(other, 'close'), 'saved');
      // One value for all that lack it: the ordinary edit, one by one.
      assert.equal(await a.edit(old, { tint: BLUE }), 'saved');
      assert.equal(await a.edit(old, { name: 'x' }), 'saved');
      assert.notEqual(await a.tryAdd({ name: 'New' }), 'saved');
    }),
);
