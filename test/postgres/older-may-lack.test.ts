// postgres-suite: postgres-676 (estimate 310 s)
/**
 * CHANGE-MUST: a box or a link that records in use may lack becomes a must,
 * through Customize, the compiler, a go-live and a press, on a record type that
 * no code names, with records that are there already.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY } from '../agent/agent-world.js';
import { beforeTrialPlaces } from '../helpers/before-trial-places.js';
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
const MUST = { type: 'text', required: true, olderRecords: 'newOnly' };
const SHELF_LINK: Json = {
  kind: 'addLink',
  entity: ZORBLE,
  label: 'Shelf',
  target: entity('shelf'),
  required: true,
  olderRecords: 'newOnly',
};
const SHELF_COLUMN = `"${physicalNameFor(
  'column',
  `${id('relation', 'zorble_shelf')}/target-record-id`,
)}"`;
/** What each of these records lacks is filled in, past every page. The records
 * with which a go-live tried a design are left as they are. */
const fill = async (
  admin: pg.Pool,
  company: Company,
  column: string,
  value: string,
) =>
  admin.query(
    `UPDATE north_star_module.${await company.table(admin)} SET ${column} = $1
      WHERE ${column} IS NULL AND legal_entity_id = $2
        AND (archived_at IS NULL OR ${company.column('name')} = 'Gone')`,
    [value, COMPANY],
  );
/** Every statement of this process, counted from before a runtime is opened: a
 * login keeps the way to ask that it finds when it connects. */
let sent = 0;
const { query } = pg.Client.prototype;
pg.Client.prototype.query = function (this: pg.Client, ...args: never[]) {
  sent += 1;
  return (query as (...all: never[]) => unknown).apply(this, args);
} as never;
/** How many statements the runtime sends for it. */
const questions = async (run: () => Promise<unknown>): Promise<number> => {
  const before = sent;
  await run();
  assert.ok(sent > before, 'nothing was counted');
  return sent - before;
};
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
      // What one save asks of the database, on a type without the mark.
      const plain = await questions(() => a.add({ name: 'One', tint: BLUE }));
      const gone = await a.add({ name: 'Gone' });
      const set = await changeOf(a, 'changeSet');
      await a.ship(
        other(set, type({ required: true, olderRecords: 'newOnly' }), {
          member: 0,
        }),
        'a must of new records',
      );
      refused(await a.tryAdd({ name: 'New' }), 'Tint');
      // The same as the assistant sends it.
      await assert.rejects(
        a.world.invoke(
          'custom_zorble_create',
          {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: { [id('field', 'zorble_name')]: 'New' },
            relations: {},
          },
          { channel: 'AGENT' },
        ),
        /required operation input field is missing/u,
      );
      assert.equal(await a.tryAdd({ name: 'New', tint: BLUE }), 'saved');
      // The mark asks the database nothing more, nor does a type without it.
      await a.add({ name: 'Warm', tint: BLUE });
      const marked = await questions(() => a.add({ name: 'Two', tint: BLUE }));
      assert.equal(marked, plain);
      // An old one goes on as it is.
      assert.equal(await a.edit(old, { name: 'Old still' }), 'saved');
      assert.equal(await a.edit(old, { name: 'So', tint: null }), 'saved');
      const filled = await a.add({ name: 'Filled', tint: BLUE });
      refused(await a.edit(filled, { tint: null }), 'Tint');
      assert.equal(await a.move(old, 'close'), 'saved');
      assert.equal(await a.archive(gone), 'saved');

      // A full must: counted in the go-live, archived ones too.
      const full = await a.draft(
        other(set, type({ required: true }), { member: 0, old: 'every' }),
      );
      assert.match(full, /^[0-9a-f-]{36}$/u, full);
      await a.service.approve(full);
      const said = await a.service.activate(full).then(
        (live) => JSON.stringify(live),
        (error: Error) => error.message,
      );
      assert.match(
        said,
        /2 records of “Zorble” have nothing in “Tint”/u,
        `it went live though records lack it: ${said}`,
      );
      // Nothing was changed: the old one is still saved as it is.
      const fresh = await a.add({ name: 'Fresh', tint: BLUE });
      assert.equal(await a.edit(fresh, { name: 'Fresher' }), 'saved');
      await fill(admin, a, a.column('tint'), BLUE);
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
    oneCompany('older-edited', async (a, admin) => {
      await a.makeZorbles();
      // A program from before the trial places: what it tried stays here.
      await beforeTrialPlaces(() =>
        a.ship(
          {
            kind: 'addRecordType',
            label: 'Shelf',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
          },
          'shelves',
        ),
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

      await a.ship(SHELF_LINK, 'a link that is a must');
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

      // Both become full musts once every record has them: a text and a link,
      // whose columns stay as they are.
      await a.ship(field('Note', MUST), 'a text');
      const asFull = async (what: string, instead: Json) => {
        const { activeChain } = await a.service.status();
        const { patchId } = activeChain.findLast(({ displayLabel }) =>
          String(displayLabel).includes(what),
        )!;
        const full = await a.draft(other(patchId, instead, { old: 'every' }));
        assert.match(full, /^[0-9a-f-]{36}$/u, full);
        await a.service.approve(full);
        return () =>
          a.service.activate(full).then(
            (live) => live.status,
            (error: Error) => error.message,
          );
      };
      const { olderRecords: _older, ...full } = MUST;
      void _older;
      const text = await asFull('Note', field('Note', full));
      assert.match(
        await text(),
        / 3 records of “Zorble” have nothing in “Note”/u,
      );
      await fill(admin, a, a.column('note'), 'said');
      assert.equal(await text(), 'activated');
      const { olderRecords: _link, ...linked } = SHELF_LINK;
      void _link;
      const place = await asFull('Shelf', linked);
      const told = await place();
      assert.match(
        told,
        / 2 records of “Zorble” have nothing in “Shelf”/u,
        told,
      );
      await fill(admin, a, SHELF_COLUMN, shelf);
      assert.equal(await place(), 'activated');
      // What a go-live only tried is still there without it, and was not
      // counted; nor is it said to anybody.
      const { rows } = await admin.query(
        `SELECT 1 FROM north_star_module.${await a.table(admin)}
          WHERE environment_id = $1 AND ${SHELF_COLUMN} IS NULL`,
        [a.runtime.identity.environmentId],
      );
      assert.ok(rows.length > 0, 'no go-live left a record it tried');
      assert.notEqual(await create({}), 'saved');
      assert.equal(await a.edit(old, { name: 'last' }), 'saved');
    }),
);
