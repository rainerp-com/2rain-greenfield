// postgres-suite: postgres-922 (estimate 120 s)
/**
 * TOTALS-RULE-1 on PostgreSQL: rows of a file take from a record, too. Each row
 * is judged by itself: the check names the one that takes too much, and the
 * others are kept. Over the page's own forms; made-up types only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  hidden,
  said,
  shopRelease,
  takesFile,
  withShop,
} from '../helpers/file-import-world.js';
import { NS } from '../helpers/change-history-fixture.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';

const POOL = `${NS}:entity.custom_pool`;
const DRAW = `${NS}:entity.custom_draw`;
const quantity = {
  label: 'Quantity',
  type: 'decimal',
  scale: 2,
  required: true,
};
const type = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, quantity],
});
const release = () =>
  shopRelease([
    type('Pool'),
    type('Draw'),
    { kind: 'addLink', entity: DRAW, label: 'Pool', target: POOL },
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: POOL,
      value: {
        kind: 'total',
        label: 'Drawn',
        relationId: `${NS}:relation.custom_draw_pool`,
        operator: 'sum',
        aggregandFieldId: `${NS}:field.custom_draw_quantity`,
        showOn: ['page'],
      },
    },
    {
      kind: 'declareTakenLimit',
      entity: POOL,
      total: `${NS}:field.custom_pool_drawn`,
      atMost: `${NS}:field.custom_pool_quantity`,
      message: 'The pool has no more.',
    },
    takesFile(DRAW),
  ]);

test('a row that takes too much is named, and the others are kept', async () => {
  await withShop(async (w) => {
    const recordId = randomUUID();
    const made = await w.f.invoke('custom_pool_create', {
      recordId,
      legalEntityId: w.f.scope,
      values: {
        [`${NS}:field.custom_pool_name`]: 'Pegs',
        [`${NS}:field.custom_pool_quantity`]: '500',
      },
      relations: {},
    });
    assert.equal(made.outcome, 'succeeded');
    const file = [
      'Name,Quantity,Pool',
      'One,300,Pegs',
      'Two,100,Pegs',
      'Three,101,Pegs',
      'Four,50,Pegs',
      'Five,50,Pegs',
    ].join('\n');
    const seen = await w.press('custom_draw', 'check', file);
    const checked = said(seen.html);
    assert.match(checked, /4 of 5 rows are good/u, checked);
    const third =
      /4 Quantity The pool has no more\. Pegs: 100 is left: “Quantity” is 500 and “Drawn” is 400 already\./u;
    assert.match(checked, third);
    const kept = said((await w.bring('custom_draw', file)).html);
    assert.match(kept, /Added 4 records/u, kept);
    assert.match(kept, third);
    assert.equal((await w.live(DRAW)).length, 4);

    // Somebody else has the pool for a moment: the rows wait, try again and go in.
    const table = `north_star_module.${physicalNameFor('table', POOL)}`;
    const behind = async <T>(run: () => Promise<T>): Promise<T> => {
      const other = await w.f.pool.connect();
      try {
        await other.query('BEGIN');
        await other.query(
          `SELECT 1 FROM ${table} WHERE record_id = $1 FOR UPDATE`,
          [recordId],
        );
        const running = run();
        await new Promise((later) => setTimeout(later, 2_500));
        await other.query('COMMIT');
        return await running;
      } finally {
        other.release();
      }
    };
    const more = ['Name,Quantity,Pool', 'Six,1,Pegs', 'Seven,1,Pegs'].join(
      '\n',
    );
    const raised = await w.f.invoke('custom_pool_update', {
      recordId,
      expectedRevision: 1,
      patch: { [`${NS}:field.custom_pool_quantity`]: '502' },
    });
    assert.equal(raised.outcome, 'succeeded');
    const looked = await behind(() => w.press('custom_draw', 'check', more));
    assert.match(
      said(looked.html),
      /Rows ready to add 2 Rows that are wrong 0/u,
      said(looked.html),
    );
    const token = hidden(looked.html, 'confirmToken');
    assert.ok(token);
    const went = await behind(() =>
      w.press('custom_draw', 'confirm', more, { confirmToken: token }),
    );
    assert.match(said(went.html), /Added 2 records/u, said(went.html));
    assert.equal((await w.live(DRAW)).length, 6);
  }, release());
});
