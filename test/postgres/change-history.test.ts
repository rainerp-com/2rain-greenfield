// postgres-suite: postgres-591 (estimate 90 s)
/**
 * HISTORY-1 on PostgreSQL: who changed what on a record and its lines, from
 * the change documents the platform stores, as each person may read it.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { PEOPLE, withHistoryWorld } from '../helpers/change-history-world.js';
import {
  ITEM_TYPE,
  LINES,
  NS,
  ORDER,
  PLAIN,
} from '../helpers/change-history-fixture.js';
import { costField, ITEM } from '../helpers/item-cost-people.js';

const { buyer: ANNA, manager: BEN } = PEOPLE;
const LEFT_OUT = /left out/u;

test('the changes of a record, its lines and an item, as each person may read them', async (t) => {
  await withHistoryWorld(async (w) => {
    const { f } = w;
    const pool = f.pool;
    const order = await w.add('custom_order', {
      name: 'Rope order',
      currency: 'CAD',
      price: '85',
    });

    await t.test(
      '85.00 to 90.00 on 3 March and back on 5 March: two rows, right names, right order',
      async () => {
        const second = await w.edit(
          'custom_order',
          order,
          { price: '90' },
          'buyer',
        );
        await w.edit('custom_order', second, { price: '85' }, 'manager');
        await w.onDays(order.recordId, [
          '2026-03-01T18:00:00Z',
          '2026-03-03T18:00:00Z',
          '2026-03-05T18:00:00Z',
        ]);
        const told = await w.rows(ORDER, order.recordId);
        assert.deepEqual(told.cells, [
          [BEN, 'Price', '90.00 CAD', '85.00 CAD'],
          [ANNA, 'Price', '85.00 CAD', '90.00 CAD'],
          [ANNA, 'Created', '', ''],
        ]);
        assert.match(told.when[0]!, /^Mar 5, 2026/u);
        assert.match(told.when[1]!, /^Mar 3, 2026/u);
        assert.deepEqual(told.found.complete, { kind: 'whole' });
        assert.deepEqual(told.notes, []);
      },
    );

    await t.test('a line added, changed and removed', async () => {
      const line = await w.add(
        'custom_order_lines',
        { line_number: '4', item: 'Rope', quantity: '2', unit_price: '7' },
        { parent: order.recordId },
      );
      const changed = await w.edit(
        'custom_order_lines',
        line,
        { unit_price: '7.5' },
        'manager',
      );
      await w.archive('custom_order_lines', changed, 'manager');
      const { cells, notes } = await w.rows(ORDER, order.recordId);
      // Ben may read everything: nothing is left out, so nothing says so.
      assert.deepEqual(notes, []);
      assert.deepEqual(cells.slice(0, 3), [
        [BEN, 'Lines Rope (no. 4): removed', '', ''],
        [BEN, 'Lines Rope (no. 4): Unit price', '7.00 CAD', '7.50 CAD'],
        [ANNA, 'Lines Rope (no. 4): added', '', ''],
      ]);
    });

    await t.test(
      'an item cost is shown to who may read it, and to nobody else',
      async () => {
        const at = await w.edit(
          'item',
          { recordId: ITEM, revision: 2 },
          { standard_cost_cad: '7.31', price_cad: '13' },
          'manager',
        );
        await w.edit('item', at, { standard_cost_cad: '5.19' }, 'manager');
        const give = await w.rolesFor('buyer');
        await give({ company: null });
        const whole = await w.rows(ITEM_TYPE, ITEM, 'buyer');
        assert.match(JSON.stringify(whole.cells), /7\.31.*5\.19|5\.19.*7\.31/u);
        assert.ok(!whole.notes.some((note) => LEFT_OUT.test(note)));

        await give({ company: null, without: ['vendor_bill_read'] });
        const less = await w.rows(ITEM_TYPE, ITEM, 'buyer');
        assert.doesNotMatch(JSON.stringify(less.found), /7\.31|5\.19/u);
        assert.ok(!JSON.stringify(less.found).includes(costField));
        assert.match(JSON.stringify(less.cells), /"13"/u);
        assert.ok(less.notes.some((note) => LEFT_OUT.test(note)));
        await give({ company: null });
      },
    );

    await t.test(
      'without the right to its lines, they are left out and said to be',
      async () => {
        const give = await w.rolesFor('buyer');
        await give({ company: null, without: ['custom_order_lines_read'] });
        const told = await w.rows(ORDER, order.recordId, 'buyer');
        assert.ok(!told.found.changes.some(({ line }) => line));
        assert.doesNotMatch(JSON.stringify(told.found), /no\. 4|7\.5/u);
        assert.ok(told.notes.some((note) => LEFT_OUT.test(note)));
        assert.ok(told.cells.some(([who]) => who === BEN));
        await give({ company: null });
      },
    );

    await t.test(
      'who may not read the record, or not in its company, reads nothing, not even a name',
      async () => {
        const other = randomUUID();
        await f.create(
          'legal_entity',
          {
            name: 'Second company',
            code: 'HISTB',
            is_default: false,
            status: `${NS}:option.legal_entity_status_active`,
          },
          {},
          false,
          other,
        );
        const give = await w.rolesFor('buyer');
        await give({ company: null, without: ['custom_order_read'] });
        // The database asks again: names go only to who may read the type.
        const names = async (company: string) => {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            for (const [key, value] of [
              ['tenant_id', f.app.runtime.identity.tenantId],
              ['environment_id', f.app.runtime.identity.environmentId],
              ['principal_id', w.principals.buyer],
            ])
              await client.query('SELECT set_config($1,$2,true)', [
                `north_star.${key!}`,
                value,
              ]);
            await client.query('SET LOCAL ROLE north_star_runtime');
            const { rows } = await client.query<{ name: string }>(
              `SELECT DISTINCT name FROM platform.record_change_people($1,$2,$3,
                 ARRAY(SELECT change_document_id FROM platform.trust_business_change_documents WHERE record_id=$4))
                ORDER BY name`,
              [
                `${NS}:permission.custom_order_read`,
                ORDER,
                company,
                order.recordId,
              ],
            );
            return rows.map(({ name }) => name);
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        };
        try {
          assert.equal(
            (await w.read(ORDER, order.recordId, 'buyer')).found,
            'withheld',
          );
          assert.deepEqual(await names(f.scope), []);
          await give({ company: other });
          for (const company of [f.scope, other])
            assert.equal(
              (await w.read(ORDER, order.recordId, 'buyer', company)).found,
              'withheld',
            );
          assert.deepEqual(await names(f.scope), []);
        } finally {
          await give({ company: null });
        }
        assert.deepEqual(await names(f.scope), [ANNA, BEN]);
      },
    );

    await t.test(
      'a value changed past the platform is said to have, with no name',
      async () => {
        const bare = await w.add('custom_order', {
          name: 'Bare',
          currency: 'CAD',
          price: '10',
        });
        const { rows } = await pool.query<{ table: string; column: string }>(
          `SELECT e->>'physicalTableName' AS table, c->>'physicalName' AS column
             FROM platform.release_artifact_blobs blob,
                  jsonb_array_elements(CASE WHEN blob.artifact_kind='projectionChunk' AND convert_from(blob.canonical_bytes,'UTF8') LIKE '%"storageTargetPayload"%'
                    THEN convert_from(blob.canonical_bytes,'UTF8')::jsonb->'entities' ELSE '[]'::jsonb END) e,
                  jsonb_array_elements(e->'columns') c
            WHERE e->>'entityId'=$1 AND c->>'canonicalFieldId'=$2`,
          [ORDER, `${NS}:field.custom_order_price`],
        );
        await pool.query(
          `UPDATE north_star_module."${rows[0]!.table}" SET "${rows[0]!.column}"=12, revision=revision+1 WHERE record_id=$1`,
          [bare.recordId],
        );
        const { cells, when } = await w.rows(ORDER, bare.recordId);
        assert.deepEqual(cells, [
          ['Not recorded', 'Price', '10.00 CAD', '12.00 CAD'],
          [ANNA, 'Created', '', ''],
        ]);
        assert.match(when[0]!, /^After /u);
      },
    );

    await t.test(
      'a type nobody asked it for shows nothing; reading writes nothing',
      async () => {
        const plain = await w.add('custom_plain', { name: 'Plain' });
        assert.equal((await w.read(PLAIN, plain.recordId)).found, null);
        // A line has no list of its own.
        assert.equal((await w.read(LINES, plain.recordId)).found, null);
        const page = async (entity: string, id: string) =>
          (
            await fetch(
              `${f.app.baseUrl}/?surface=${encodeURIComponent(`${NS}:surface.${entity}_detail`)}&record=${id}&${encodeURIComponent(`${NS}:parameter.${entity}_get_legal_entity_scope`)}=${f.scope}`,
              { headers: { cookie: 'northstar-demo-actor=manager' } },
            )
          ).text();
        const counted = async () =>
          (
            await pool.query<{ n: string }>(
              `SELECT (SELECT count(*) FROM platform.trust_action_invocations)::text || '/' ||
                      (SELECT count(*) FROM platform.trust_business_change_documents)::text AS n`,
            )
          ).rows[0]!.n;
        const before = await counted();
        assert.doesNotMatch(
          await page('custom_plain', plain.recordId),
          /history:source\.changes/u,
        );
        const shown = await page('custom_order', order.recordId);
        assert.ok(
          shown.includes('data-known="northstar.history:source.changes"'),
        );
        assert.ok(shown.includes(BEN));
        assert.equal(await counted(), before);
      },
    );
  });
});
