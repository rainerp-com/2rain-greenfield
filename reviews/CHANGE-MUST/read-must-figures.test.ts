/** READ-CHANGE-MUST: what a total says over lines that lack a box which became a must, and the same after a step back. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { id, type Json } from '../helpers/record-follows-fixture.js';
import { oneCompany, ZORBLE } from '../helpers/taken-back-world.js';

test('a total over lines that lack it', { timeout: 900_000 }, (t) =>
  oneCompany('read-figures', async (a, admin) => {
    await a.makeZorbles();
    await a.ship({ kind: 'addLineTable', entity: ZORBLE, label: 'Bits', fields: [{ label: 'Words', type: 'text' }] } as Json, 'lines');
    const BITS = `${ZORBLE}_lines`; const WEIGHT = id('field', 'zorble_lines_weight');
    const one = await a.add({ name: 'One' });
    await a.addLine(one, 'lines', 1, { words: 'before' });
    await a.ship({ kind: 'addField', entity: BITS, field: { label: 'Weight', type: 'decimal', scale: 2, required: true, olderRecords: 'whenEdited' } } as Json, 'the must on lines');
    await a.addLine(one, 'lines', 2, { words: 'after', weight: '4' });
    await assert.rejects(a.addLine(one, 'lines', 3, { words: 'without' }), /./u);
    const said = await a.draft({ kind: 'addDerivedValue', schemaVersion: 'v6', entity: ZORBLE, value: { kind: 'total', label: 'All weight', relationId: id('relation', 'zorble_lines_parent'), operator: 'sum', aggregandFieldId: WEIGHT } } as Json);
    console.log('# TOTAL OVER A MARKED BOX', said);
    if (/^[0-9a-f-]{36}$/u.test(said)) {
      await a.publish(said, 'the total');
      console.log('# WHAT IT SAYS', JSON.stringify((await a.read(one)).values));
    }
    await t.test('an old line that is edited is asked', async () => {
      const { rows } = await admin.query<{ record_id: string; revision: string }>(`SELECT record_id, revision FROM north_star_module."${(await admin.query(`SELECT table_name t FROM information_schema.columns WHERE table_schema='north_star_module' AND column_name=$1`, [physicalNameFor('column', WEIGHT)])).rows[0]!.t}" WHERE "${physicalNameFor('column', WEIGHT)}" IS NULL AND archived_at IS NULL`);
      console.log('# OLD LINES', rows.length);
      const edit = (patch: Json) => a.invoke('custom_zorble_lines_update', { recordId: rows[0]!.record_id, expectedRevision: Number(rows[0]!.revision), patch } as never);
      const without = await edit({ [id('field', 'zorble_lines_words')]: 'again' });
      console.log('# LINE EDIT', without);
      assert.match(without, /“Weight” must be filled in now/u);
      assert.equal(await edit({ [id('field', 'zorble_lines_words')]: 'again', [WEIGHT]: '2' }), 'saved');
      console.log('# THEN', JSON.stringify((await a.read(one)).values));
    });
  }));
