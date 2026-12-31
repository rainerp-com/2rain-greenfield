// postgres-suite: postgres-963 (estimate 300 s)
/**
 * CHANGE-MUST: a box or a link that records in use may lack becomes a must,
 * through Customize, the compiler, a go-live and a press, on a record type that
 * no code names, with records that are there already.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { entity, id, type Json } from '../helpers/record-follows-fixture.js';
import {
  type Company,
  field,
  oneCompany,
  ZORBLE,
} from '../helpers/taken-back-world.js';

const LONG = { timeout: 1_200_000 };
const BLUE = 'northstar.app:option.custom_zorble_tint_blue';
const changeOf = async (company: Company, kind: string) => {
  const { activeChain } = await company.service.status();
  const found = activeChain.findLast((one) => one.kind === kind);
  assert.ok(found, kind);
  return found.patchId;
};
/** The record type as it was made, with Tint a must of this sort. */
const type = (tint: Json): Json => ({
  kind: 'addRecordType',
  label: 'Zorble',
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Name', type: 'text', required: true },
    { label: 'Tint', type: 'choice', options: ['Blue', 'Red'], ...tint },
  ],
});
const other = (of: string, instead: Json, more: Json = {}): Json => ({
  kind: 'declareLiveChange',
  of,
  instead,
  ...more,
});
const refused = (said: string, label: string) => {
  assert.notEqual(said, 'saved');
  // The form of a new record names it by the box; everybody else in words.
  assert.match(
    said,
    new RegExp(`MODULE_REQUIRED_FIELD_MISSING|“${label}” must be`, 'u'),
  );
};

test(
  'only new records: asked by its name, and a full must once none lacks it',
  LONG,
  () =>
    oneCompany('older-new', async (a, admin) => {
      await a.makeZorbles();
      const old = await a.add({ name: 'Old' });
      const gone = await a.add({ name: 'Gone' });
      const set = await changeOf(a, 'changeSet');
      await a.ship(
        other(set, type({ required: true, olderRecords: 'newOnly' })),
        'a must of new records',
      );
      refused(await a.tryAdd({ name: 'New' }), 'Tint');
      assert.equal(await a.tryAdd({ name: 'New', tint: BLUE }), 'saved');
      // An old one goes on as it is.
      assert.equal(await a.edit(old, { name: 'Old still' }), 'saved');
      assert.equal(await a.edit(old, { name: 'So', tint: null }), 'saved');
      const filled = await a.add({ name: 'Filled', tint: BLUE });
      refused(await a.edit(filled, { tint: null }), 'Tint');
      assert.equal(await a.move(old, 'close'), 'saved');
      assert.equal(await a.archive(gone), 'saved');

      // A full must: counted in the go-live, archived ones too.
      const full = await a.draft(
        other(set, type({ required: true }), { old: 'newOnly' }),
      );
      assert.match(full, /^[0-9a-f-]{36}$/u, full);
      await a.service.approve(full);
      const said = await a.service.activate(full).then(
        (live) => JSON.stringify(live),
        (error: Error) => error.message,
      );
      assert.match(said, /2 records of “Zorble” have nothing in “Tint”/u, said);
      // Nothing was changed: the old one is still saved as it is.
      const fresh = await a.add({ name: 'Fresh', tint: BLUE });
      assert.equal(await a.edit(fresh, { name: 'Fresher' }), 'saved');
      await admin.query(
        `UPDATE north_star_module.${await a.table(admin)} SET ${a.column('tint')} = $1
          WHERE ${a.column('tint')} IS NULL`,
        [BLUE],
      );
      const again = await a.service.activate(full).then(
        (live) => live.status,
        (error: Error) => error.message,
      );
      assert.equal(again, 'activated');
      refused(await a.tryAdd({ name: 'Last' }), 'Tint');
      assert.equal(await a.tryAdd({ name: 'Last', tint: BLUE }), 'saved');
      const { rows } = await admin.query<{ is_nullable: string }>(
        `SELECT is_nullable FROM information_schema.columns
          WHERE table_schema = 'north_star_module' AND column_name = $1`,
        [a.column('tint').replaceAll('"', '')],
      );
      assert.equal(rows[0]!.is_nullable, 'YES', 'the column was changed');
    }),
);

test(
  'when next edited, a new box, and a link: each asked by its name',
  LONG,
  () =>
    oneCompany('older-edited', async (a) => {
      await a.makeZorbles();
      await a.ship(
        {
          kind: 'addRecordType',
          label: 'Shelf',
          companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }],
        },
        'shelves',
      );
      const old = await a.add({ name: 'Old' });
      const second = await a.add({ name: 'Second' });
      const shelf = await a.add({ name: 'Left' }, 'shelf');
      await a.ship(
        field('Weight', {
          type: 'decimal',
          scale: 2,
          required: true,
          olderRecords: 'whenEdited',
        }),
        'a new box that is a must',
      );
      refused(await a.edit(old, { name: 'x' }), 'Weight');
      assert.equal(await a.move(second, 'close'), 'saved');
      assert.equal(await a.edit(old, { name: 'x', weight: '1.5' }), 'saved');
      assert.equal(await a.edit(old, { name: 'y' }), 'saved');
      refused(await a.tryAdd({ name: 'New' }), 'Weight');

      await a.ship(
        {
          kind: 'addLink',
          entity: ZORBLE,
          label: 'Shelf',
          target: entity('shelf'),
          required: true,
          olderRecords: 'newOnly',
        },
        'a link that is a must',
      );
      const create = (relations: Json) =>
        a.invoke('custom_zorble_create', {
          recordId: randomUUID(),
          legalEntityId: COMPANY,
          values: {
            [id('field', 'zorble_name')]: 'Placed',
            [id('field', 'zorble_weight')]: '2',
          },
          relations: relations as never,
        });
      const without = await create({});
      console.log('# a new one without its link', without);
      assert.notEqual(without, 'saved');
      assert.equal(
        await create({ [id('relation', 'zorble_shelf')]: shelf }),
        'saved',
      );
      assert.equal(await a.edit(old, { name: 'z' }), 'saved');
    }),
);
