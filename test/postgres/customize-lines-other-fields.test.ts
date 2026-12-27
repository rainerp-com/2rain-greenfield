// postgres-suite: postgres-637 (estimate 330 s)
/**
 * ROLLBACK-DRIFT-2 on PostgreSQL, through the Customize service, for two
 * companies: after a type's first lines were taken back, lines with other
 * fields go live on it, whatever their name, in the same company and in one
 * that never had any and cannot know why they would not.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { Json } from '../helpers/record-follows-fixture.js';
import { twoCompanies, ZORBLE } from '../helpers/taken-back-world.js';

const lines = (label: string, ...fields: Json[]): Json => ({
  kind: 'addLineTable',
  entity: ZORBLE,
  label,
  fields: [{ label: 'Description', type: 'text' }, ...fields],
});
const amount: Json = {
  label: 'Amount',
  type: 'money',
  currency: { kind: 'fixed', code: 'CAD' },
};
const hours: Json = { label: 'Hours', type: 'decimal', scale: 2 };

test(
  'lines with other fields go live after a take back, in every company',
  { timeout: 1_800_000 },
  () =>
    twoCompanies('lines-other-fields', async (a, b) => {
      await a.makeZorbles();
      await b.makeZorbles();
      await a.ship(lines('Labour', amount), 'the first lines');
      const record = await a.add({ name: 'One' });
      await a.takeBack();

      // Other fields under the very same name.
      await a.ship(
        lines('Labour', hours),
        'lines with other fields can never go live after a take back',
      );
      await a.addLine(record, 'labour', 1, {
        description: 'Fitting',
        hours: '1.5',
      });
      assert.deepEqual(
        (await a.linesOf(record, 'labour', 'hours')).map(Number),
        [1.5],
      );

      // The other company never had lines and cannot know why: both go live.
      await b.ship(
        lines('Work', hours),
        "another company's lines refused these",
      );
      const theirs = await b.add({ name: 'Theirs' });
      await b.addLine(theirs, 'work', 1, { description: 'Cut', hours: '2' });
      await b.takeBack();
      await b.ship(lines('Parts', amount), 'the same lines in both companies');
      assert.deepEqual(await b.linesOf(theirs, 'lines', 'amount'), []);
    }),
);
