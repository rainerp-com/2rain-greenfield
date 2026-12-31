// postgres-suite: postgres-910 (estimate 180 s)
/**
 * RECORD-TREE-1 on PostgreSQL: links a company chose make a tree, and whoever
 * writes, a record never stands inside itself, nor in two places, nor too deep.
 * The types are a made-up shore's (`record-tree-world.ts`).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import pg from 'pg';

import { RECORD_TREE_LEVELS } from '../../packages/canonical-model/src/record-tree.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  BAY_LINKS,
  bayTypes,
  entity,
  link,
  LINKS,
  WHERE_IT_IS,
} from '../helpers/record-tree-types.js';
import {
  refusalOf,
  shoreWorld,
  type Placed,
} from '../helpers/record-tree-world.js';

const LOOP =
  /^(?:said|MODULE_RECORD_TREE_REFUSED): This cannot stand there: the place is this record itself or lies under it in “Where it is”\./u;
const TWO =
  /^(?:said|MODULE_RECORD_TREE_REFUSED): In “Where it is” a record stands in one place at a time\. This one would stand in “(?:Cabin|Nook)” and in “(?:Cabin|Nook)”\./u;
const DEEP =
  /^(?:said|MODULE_RECORD_TREE_REFUSED): “Where it is” goes 20 levels deep/u;

test('records stand in a tree', { timeout: 1_200_000 }, async (t) => {
  await withEphemeralPostgres(
    'record-tree',
    async ({ connection, pool }) => {
      const w = await shoreWorld(connection, pool, 'record-tree', bayTypes());
      try {
        await t.test('records from before the tree must fit it', async () => {
          // What is there before the tree: the switch looks at it below.
          const a = await w.add('nook', 'Old A');
          const b = await w.add('nook', 'Old B', { in_nook: a });
          await w.move('nook', a, 'in_nook', b);

          const loop = await w.approved({
            kind: 'changeSet',
            patches: [
              { ...WHERE_IT_IS, links: [...LINKS, ...BAY_LINKS] },
              {
                ...WHERE_IT_IS,
                name: 'With itself',
                links: [link('nook_in_nook')],
              },
            ],
          });
          const said = await refusalOf(w.activate(loop));
          assert.match(
            said,
            /^CUSTOMIZE_RECORD_TREE_STORED: A record stands inside itself in the tree “Where it is”/u,
          );
          assert.doesNotMatch(said, /Old [AB]/u, 'it names no record');

          await w.move('nook', a, 'in_nook', null);
          // Among the records all companies share as well.
          const outer = await w.add('bay', 'Outer');
          const inner = await w.add('bay', 'Inner', { in_bay: outer });
          await w.move('bay', outer, 'in_bay', inner);
          assert.match(
            await refusalOf(w.activate(loop)),
            /A record stands inside itself in the tree “Where it is”/u,
          );
          await w.move('bay', outer, 'in_bay', null);
          const cabin = await w.add('cabin', 'Old cabin');
          await w.move('nook', b, 'in_cabin', cabin);
          assert.match(
            await refusalOf(w.activate(loop)),
            /^CUSTOMIZE_RECORD_TREE_STORED: A record stands in two places of the tree/u,
          );
          await w.move('nook', b, 'in_cabin', null);

          let last = a;
          const chain: Placed[] = [];
          for (let level = 2; level <= RECORD_TREE_LEVELS + 1; level += 1)
            chain.push(
              (last = await w.add('nook', `Deep ${String(level)}`, {
                in_nook: last,
              })),
            );
          assert.match(
            await refusalOf(w.activate(loop)),
            /^CUSTOMIZE_RECORD_TREE_STORED: The tree “Where it is” would go deeper than 20 levels/u,
          );
          await w.move('nook', chain.at(-1)!, 'in_nook', null);

          // A move of the old release that commits just before the switch.
          {
            const column = physicalNameFor(
              'column',
              `${link('nook_in_nook')}/target-record-id`,
            );
            const table = physicalNameFor('table', entity('nook'));
            // The test's pool has one connection; the old writer needs its own.
            const old = new pg.Client(connection);
            await old.connect();
            try {
              // As a module write does: the live pointer is held first.
              await old.query('BEGIN');
              await old.query(
                'SELECT 1 FROM platform.active_release_pointers WHERE tenant_id = $1 FOR SHARE',
                [w.app.runtime.identity.tenantId],
              );
              await old.query(
                `UPDATE north_star_module."${table}" SET "${column}" = $2 WHERE record_id = $1`,
                [a.recordId, b.recordId],
              );
              const switching = refusalOf(w.activate(loop));
              // The switch must be waiting for that pointer before it ends.
              for (let look = 0; ; look += 1) {
                const waits = await pool.query(
                  `SELECT 1 FROM pg_stat_activity
                      WHERE wait_event_type = 'Lock'
                        AND query LIKE '%active_release_pointers%FOR UPDATE%'`,
                );
                if (waits.rowCount) break;
                assert.ok(look < 400, 'the switch never waited');
                await new Promise((resolve) => setTimeout(resolve, 10));
              }
              await old.query('COMMIT');
              assert.match(
                await switching,
                /^CUSTOMIZE_RECORD_TREE_STORED: A record stands inside itself/u,
              );
            } finally {
              await old.query('ROLLBACK');
              await old.end();
            }
            await pool.query(
              `UPDATE north_star_module."${table}" SET "${column}" = NULL WHERE record_id = $1`,
              [a.recordId],
            );
          }
          // A check that takes too long: 3 s for each of the two trees, and
          // 5 s for both. The old release stays, and people go on.
          const { rows } = await pool.query<{ text: string }>(
            `SELECT pg_get_functiondef('north_star_internal.record_tree_fault(jsonb,integer)'::regprocedure) AS text`,
          );
          await pool.query(
            `CREATE OR REPLACE FUNCTION north_star_internal.record_tree_fault(types jsonb, levels integer)
             RETURNS text LANGUAGE sql SECURITY DEFINER AS $$ SELECT pg_sleep(3)::text WHERE false UNION ALL SELECT nullif(pg_sleep(3)::text, '') $$`,
          );
          assert.match(
            await refusalOf(w.activate(loop)),
            /^CUSTOMIZE_RECORD_TREE_STORED: The records that are there already could not be checked for the tree “(?:Where it is|With itself)” in 5 seconds/u,
          );
          await w.move('nook', a, 'in_nook', b);
          await w.move('nook', a, 'in_nook', null);
          await pool.query(rows[0]!.text);
          const activated = await w.activate(loop);
          assert.equal(
            activated.status,
            'activated',
            JSON.stringify(activated),
          );
        });

        await t.test('a record never stands inside itself', async () => {
          const cabin = await w.add('cabin', 'Cabin');
          const a = await w.add('nook', 'A', { in_cabin: cabin });
          const b = await w.add('nook', 'B', { in_nook: a });
          const c = await w.add('nook', 'C', { in_nook: b });
          const trinket = await w.add('trinket', 'T', { in_nook: c });
          // RECORD-TREE-3: one yes leaves the cabin and goes into the nook, or
          // does neither: the place is under it, so it stays in the cabin.
          assert.match(await refusalOf(w.put('nook', a, 'in_nook', c)), LOOP);
          assert.equal(await w.place('nook', a), cabin.recordId);
          await w.move('nook', a, 'in_cabin', null);
          for (const inside of [b, c]) {
            const said = await refusalOf(w.put('nook', a, 'in_nook', inside));
            assert.match(said, LOOP);
          }
          assert.equal(await w.place('nook', a), null, 'nothing was stored');
          // A branch moves with all that is in it, and changes nothing in it.
          const d = await w.add('nook', 'D');
          await w.move('nook', b, 'in_nook', d);
          assert.equal(await w.place('nook', c), b.recordId);
          assert.equal(await w.place('trinket', trinket), c.recordId);
          await w.move('nook', a, 'in_nook', c);
          assert.equal(await w.place('nook', a), c.recordId);
        });

        await t.test('so do the records all companies share', async () => {
          const a = await w.add('bay', 'North');
          const b = await w.add('bay', 'East', { in_bay: a });
          assert.match(await refusalOf(w.put('bay', a, 'in_bay', b)), LOOP);
          // One of them moves while a company puts something under it.
          for (let round = 0; round < 4; round += 1) {
            const other = await w.add('bay', `To ${String(round)}`);
            const yes = await w.look('bay', a, 'in_bay', other);
            assert.deepEqual(
              await Promise.all([
                refusalOf(yes()),
                refusalOf(
                  w.create('cabin', `On ${String(round)}`, { on_bay: b }),
                ),
              ]),
              ['succeeded', 'succeeded'],
            );
          }
        });

        await t.test('a new record stands in one place', async () => {
          const cabin = await w.add('cabin', 'One');
          const nook = await w.add('nook', 'Two');
          assert.match(
            await refusalOf(
              w.create('trinket', 'Both', { in_cabin: cabin, in_nook: nook }),
            ),
            TWO,
          );
        });

        await t.test('a tree goes twenty levels deep', async () => {
          const line: Placed[] = [await w.add('nook', 'L1')];
          for (let level = 2; level <= RECORD_TREE_LEVELS; level += 1)
            line.push(
              await w.add('nook', `L${String(level)}`, {
                in_nook: line.at(-1)!,
              }),
            );
          assert.match(
            await refusalOf(
              w.create('trinket', 'Too deep', { in_nook: line.at(-1)! }),
            ),
            DEEP,
          );
          // What hangs under a moved record counts too.
          const top = await w.add('nook', 'Above');
          assert.match(
            await refusalOf(w.put('nook', line[0]!, 'in_nook', top)),
            DEEP,
          );
          await w.move('nook', line[1]!, 'in_nook', top);
        });

        await t.test('another company may use the same IDs', async () => {
          const a = await w.add('nook', 'C1');
          const b = await w.add('nook', 'C2');
          await w.move('nook', a, 'in_nook', b);
          // There the same two stand the other way round.
          await w.elsewhere([a, b], [b, a]);
          const c = await w.add('nook', 'C3');
          assert.equal(
            await refusalOf(w.put('nook', c, 'in_nook', a)),
            'succeeded',
            'the records of another company were walked',
          );
        });

        await t.test('a record brought back closes no loop', async () => {
          const a = await w.add('nook', 'R1');
          const b = await w.add('nook', 'R2', { in_nook: a });
          await w.archive('nook', b);
          // The archived one still says where it stood.
          const c = await w.add('nook', 'R3');
          await w.move('nook', c, 'in_nook', a);
          assert.equal((await w.restore('nook', b)).outcome, 'succeeded');
          assert.equal(await w.place('nook', b), a.recordId);
        });
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
