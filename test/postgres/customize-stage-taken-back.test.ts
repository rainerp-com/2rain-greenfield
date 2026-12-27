// postgres-suite: postgres-835 (estimate 290 s)
/**
 * ROLLBACK-DRIFT-2 slices 2 and 3 on PostgreSQL, through the Customize
 * service, for two companies: a stage added to a lifecycle, and a date-time
 * field, are taken back. Every later change goes live in both companies. A
 * record in the stage stays there, can be edited and makes no move until the
 * stage is added again.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { id } from '../helpers/record-follows-fixture.js';
import { field, twoCompanies, ZORBLE } from '../helpers/taken-back-world.js';

const paused = {
  kind: 'extendLifecycle',
  entity: ZORBLE,
  states: [{ label: 'Paused' }],
  transitions: [
    { label: 'Pause', from: 'Open', to: 'Paused' },
    { label: 'Go on', from: 'Paused', to: 'Open' },
  ],
};
const dueAt = {
  kind: 'addDateTimeField',
  schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId: ZORBLE },
  fieldId: id('field', 'zorble_due_at'),
  label: 'Due at',
  required: false,
  zoneSource: { kind: 'perRecordIana', version: 'v1' },
};

test(
  'a stage and a date-time field taken back stop no company',
  { timeout: 1_200_000 },
  () =>
    twoCompanies('stage-taken-back', async (a, b) => {
      await a.makeZorbles();
      await b.makeZorbles();
      await a.ship(dueAt, 'the date-time field');
      await a.takeBack();
      await b.ship(
        field('Note'),
        'a date-time field another company took back refused this change',
      );
      // The next change of the same company is the stage itself.
      await a.ship(paused, 'a date-time field taken back refused the next one');
      const held = await a.add({ name: 'One' });
      assert.equal(await a.move(held, 'pause'), 'saved');
      await a.takeBack();
      const stage = async () =>
        Object.values((await a.read(held)).values).find((value) =>
          String(value).includes(':state.'),
        );
      assert.match(String(await stage()), /zorble_paused$/u);
      assert.equal(await a.edit(held, { name: 'One again' }), 'saved');
      assert.match(
        await a.move(held, 'close'),
        /PRECONDITION/u,
        'a record in a stage that was taken back made a move',
      );
      await b.ship(
        field('Note two'),
        'a stage another company took back refused this change',
      );
      await a.ship(field('Note'), 'a stage taken back refused the next change');
      await a.ship(paused, 'the stage does not come back');
      assert.equal(await a.move(held, 'go_on'), 'saved');
      assert.match(String(await stage()), /zorble_open$/u);
    }),
);
