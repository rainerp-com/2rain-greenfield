// postgres-suite: postgres-910 (estimate 200 s)
/**
 * RECORD-TREE-1 on PostgreSQL: links a company chose make a tree, and whoever
 * writes, a record never stands inside itself, nor in two places, nor too deep.
 * The types are a made-up shore's (`record-tree-world.ts`).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { RECORD_TREE_LEVELS } from '../../packages/canonical-model/src/record-tree.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { entity, link, WHERE_IT_IS } from '../helpers/record-tree-types.js';
import {
  refusalOf,
  shoreWorld,
  type Placed,
} from '../helpers/record-tree-world.js';

const LOOP =
  /^MODULE_RECORD_TREE_REFUSED: This cannot stand there: the place is this record itself or lies under it in “Where it is”\./u;
const TWO =
  /^MODULE_RECORD_TREE_REFUSED: In “Where it is” a record stands in one place at a time\. This one would stand in “(?:Cabin|Nook)” and in “(?:Cabin|Nook)”\./u;
const DEEP = /^MODULE_RECORD_TREE_REFUSED: “Where it is” goes 20 levels deep/u;

test('records stand in a tree', { timeout: 1_200_000 }, async (t) => {
  await withEphemeralPostgres(
    'record-tree',
    async ({ connection, pool }) => {
      const w = await shoreWorld(connection, pool, 'record-tree');
      const place = async (kind: 'nook' | 'trinket', one: Placed) => {
        const at = (local: string) =>
          `"${physicalNameFor('column', `${link(`${kind}_${local}`)}/target-record-id`)}"`;
        const { rows } = await pool.query<{ place: string | null }>(
          `SELECT coalesce(${at('in_nook')}, ${at('in_cabin')})::text AS place
             FROM north_star_module."${physicalNameFor('table', entity(kind))}"
            WHERE record_id = $1`,
          [one.recordId],
        );
        return rows[0]!.place;
      };
      try {
        await t.test('without the tree a loop is stored', async () => {
          // What is there before the tree: the switch looks at it below.
          const a = await w.add('nook', 'Old A');
          const b = await w.add('nook', 'Old B', { in_nook: a });
          await w.move('nook', a, 'in_nook', b);

          const loop = await w.approved(WHERE_IT_IS);
          const said = await refusalOf(w.activate(loop));
          assert.match(
            said,
            /^CUSTOMIZE_RECORD_TREE_STORED: A record stands inside itself in the tree “Where it is”/u,
          );
          assert.doesNotMatch(said, /Old [AB]/u, 'it names no record');

          await w.move('nook', a, 'in_nook', null);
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

          await t.test(
            'a move of the old release that commits just before the switch is seen',
            async () => {
              const column = physicalNameFor(
                'column',
                `${link('nook_in_nook')}/target-record-id`,
              );
              const table = physicalNameFor('table', entity('nook'));
              const old = await pool.connect();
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
                old.release();
              }
              await pool.query(
                `UPDATE north_star_module."${table}" SET "${column}" = NULL WHERE record_id = $1`,
                [a.recordId],
              );
            },
          );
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
          // Out of the cabin first: a record has one place at a time.
          assert.match(await refusalOf(w.put('nook', a, 'in_nook', c)), TWO);
          await w.move('nook', a, 'in_cabin', null);
          for (const inside of [b, c]) {
            const said = await refusalOf(w.put('nook', a, 'in_nook', inside));
            assert.match(said, LOOP);
          }
          assert.equal(await place('nook', a), null, 'nothing was stored');
          // A branch moves with all that is in it, and changes nothing in it.
          const d = await w.add('nook', 'D');
          await w.move('nook', b, 'in_nook', d);
          assert.equal(await place('nook', c), b.recordId);
          assert.equal(await place('trinket', trinket), c.recordId);
          await w.move('nook', a, 'in_nook', c);
          assert.equal(await place('nook', a), c.recordId);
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

        await t.test('a record brought back closes no loop', async () => {
          const a = await w.add('nook', 'R1');
          const b = await w.add('nook', 'R2', { in_nook: a });
          await w.archive('nook', b);
          // The archived one still says where it stood.
          const c = await w.add('nook', 'R3');
          await w.move('nook', c, 'in_nook', a);
          assert.equal((await w.restore('nook', b)).outcome, 'succeeded');
          assert.equal(await place('nook', b), a.recordId);
        });

        await t.test('of two who move at once, one waits', async () => {
          for (let round = 0; round < 8; round += 1) {
            const a = await w.add('nook', `X${String(round)}`);
            const b = await w.add('nook', `Y${String(round)}`);
            const said = await Promise.all([
              refusalOf(w.put('nook', a, 'in_nook', b)),
              refusalOf(w.put('nook', b, 'in_nook', a)),
            ]);
            assert.deepEqual(
              said.map((one) => (LOOP.test(one) ? 'loop' : one)).sort(),
              ['loop', 'succeeded'],
            );
            const [atA, atB] = [await place('nook', a), await place('nook', b)];
            assert.ok((atA === null) !== (atB === null), 'one of them moved');
          }
        });

        await t.test('a link that starts by itself is asked too', async () => {
          // A nook may name one it lies beside, and then stands where that one
          // does, unless somebody says otherwise.
          await w.ship({
            kind: 'changeSet',
            patches: [
              {
                kind: 'addLink',
                entity: entity('nook'),
                target: entity('nook'),
                label: 'Beside',
              },
              {
                kind: 'declareLinkLater',
                entity: entity('nook'),
                links: [link('nook_beside')],
                change: 'yes',
              },
              {
                kind: 'declareStartingValue',
                entity: entity('nook'),
                fieldId: link('nook_in_nook'),
                from: `${link('nook_beside')} ${link('nook_in_nook')}`,
              },
            ],
          });
          const a = await w.add('nook', 'S1');
          const b = await w.add('nook', 'S2', { in_nook: a });
          const c = await w.add('nook', 'S3', { in_nook: b });
          const free = await w.add('nook', 'S4');
          const beside = await w.add('nook', 'S5', { in_nook: free });
          await w.move('nook', a, 'beside', beside);
          assert.equal(await place('nook', a), free.recordId, 'it follows');
          assert.match(await refusalOf(w.put('nook', a, 'beside', c)), LOOP);
          assert.equal(await place('nook', a), free.recordId);
        });

        await t.test('taken off, the links are plain again', async () => {
          await w.ship({
            kind: 'declareRecordTree',
            tree: 'northstar.app:record_tree.custom_where_it_is',
            stands: 'no',
          });
          const a = await w.add('nook', 'P1');
          const b = await w.add('nook', 'P2', { in_nook: a });
          await w.move('nook', a, 'in_nook', b);
        });
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
