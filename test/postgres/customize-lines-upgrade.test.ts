// postgres-suite: postgres-620 (estimate 330 s)
/**
 * ROLLBACK-DRIFT-2 on PostgreSQL: lines that got an ID of their own name keep
 * it, and what was typed, when a newer version of the product goes live in
 * between, while another company stays on the older one. The stored change is
 * read, never decided again.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { platformLabelVariant } from '../helpers/customization-upgrade-suite.js';
import { entity, type Json } from '../helpers/record-follows-fixture.js';
import {
  field,
  openedBy,
  twoCompanies,
  ZORBLE,
} from '../helpers/taken-back-world.js';

const lines = (label: string, value: Json): Json => ({
  kind: 'addLineTable',
  entity: ZORBLE,
  label,
  fields: [{ label: 'Description', type: 'text' }, value],
});
const count: Json = { label: 'Count', type: 'number' };
const hours: Json = { label: 'Hours', type: 'decimal', scale: 2 };

test(
  'lines under a name of their own go through an upgrade of the product',
  { timeout: 1_800_000 },
  () =>
    twoCompanies('lines-upgrade', async (a, b) => {
      await a.makeZorbles();
      await a.ship(lines('Parts', count), 'the first lines');
      const record = await a.add({ name: 'One' });
      await a.addLine(record, 'lines', 1, { description: 'Bolt', count: '14' });
      await a.takeBack();
      await a.ship(lines('Labour', hours), 'other lines after a take back');
      await a.addLine(record, 'labour', 1, {
        description: 'Fitting',
        hours: '1.5',
      });

      const newer = await openedBy(
        a,
        platformLabelVariant('Stock number').envelope,
      );
      try {
        const { upgrade } = newer;
        assert.ok(upgrade?.status === 'drafted', JSON.stringify(upgrade));
        await newer.publish(upgrade.upgradeId, 'the upgrade');
        assert.deepEqual(
          (await newer.linesOf(record, 'labour', 'hours')).map(Number),
          [1.5],
          'the upgrade gave the lines another ID',
        );
        await newer.ship(
          { ...field('Shift'), entity: entity('zorble_labour') },
          'a field on those lines after the upgrade',
        );
        await newer.ship(
          lines('Parts', count),
          'further lines after the upgrade',
        );
        assert.deepEqual(await newer.linesOf(record, 'parts', 'count'), []);
        assert.deepEqual(
          (await newer.linesOf(record, 'labour', 'hours')).map(Number),
          [1.5],
        );
      } finally {
        await newer.close();
      }
      // The other company is on the older product and has its own first lines.
      await b.makeZorbles();
      await b.ship(
        lines('Parts', hours),
        "another company's lines and upgrade",
      );
      const theirs = await b.add({ name: 'Theirs' });
      // Both IDs hold lines counted in numbers in the first company.
      assert.deepEqual(await b.linesOf(theirs, 'parts_2', 'hours'), []);
    }),
);
