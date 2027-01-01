// postgres-suite: postgres-633 (estimate 195 s)
/**
 * ROLLBACK-DRIFT-2 slice 3 on PostgreSQL, through the Customize service, for
 * two companies: a choice added to a live list is taken back while a record
 * holds it. Every later change goes live in both companies, the next choice of
 * the same list too. The record keeps what it held (the page says "Unknown
 * choice"); nobody can choose it again.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { id } from '../helpers/record-follows-fixture.js';
import { field, TINT, twoCompanies } from '../helpers/taken-back-world.js';

const tint = (name: string) => id('option', `zorble_tint_${name}`);
const addTint = (option: string) => ({
  kind: 'addChoice',
  enumField: TINT,
  option,
});

test(
  'a choice taken back stops no company, and a record that holds it keeps it',
  { timeout: 1_200_000 },
  () =>
    twoCompanies('choice-taken-back', async (a, b) => {
      await a.makeZorbles();
      await b.makeZorbles();
      await a.ship(addTint('Mauve'), 'the choice');
      const held = await a.add({ name: 'One', tint: tint('mauve') });
      const plain = await a.add({ name: 'Two', tint: tint('red') });
      await a.takeBack();

      const holds = async () => (await a.read(held)).values[TINT];
      assert.equal(await holds(), tint('mauve'), 'a kept value was changed');
      assert.equal(await a.edit(held, { name: 'One again' }), 'saved');
      assert.equal(await holds(), tint('mauve'));
      for (const [record, what] of [
        [held, 'again'],
        [plain, 'anew'],
      ] as const)
        assert.match(
          await a.edit(record, { tint: tint('mauve') }),
          /MODULE_ENUM_VALUE_INVALID/u,
          `a choice that was taken back was saved ${what}`,
        );

      await b.ship(
        field('Note'),
        'a choice another company took back refused this change',
      );
      await a.ship(
        addTint('Teal'),
        'a choice taken back refused the next choice of the list',
      );
      assert.equal(await a.edit(held, { tint: tint('teal') }), 'saved');
      assert.match(
        await a.edit(held, { tint: tint('mauve') }),
        /MODULE_ENUM_VALUE_INVALID/u,
      );
    }),
);
