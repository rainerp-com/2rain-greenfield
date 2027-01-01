// postgres-suite: postgres-782 (estimate 160 s)
/**
 * RECORD-TREE-1 on PostgreSQL: moves in a tree that meet, and moves nobody
 * chose. The types are a made-up shore's (`record-tree-types.ts`).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { entity, link, WHERE_IT_IS } from '../helpers/record-tree-types.js';
import { treePart, treeRows } from '../helpers/record-tree-part.js';
import { refusalOf, shoreWorld } from '../helpers/record-tree-world.js';

const LOOP =
  /^said: This cannot stand there: the place is this record itself or lies under it in “Where it is”\./u;

test('moves in a tree', { timeout: 1_200_000 }, async (t) => {
  await withEphemeralPostgres(
    'record-tree-moves',
    async ({ connection, pool }) => {
      const w = await shoreWorld(connection, pool, 'record-tree-moves', [
        WHERE_IT_IS,
      ]);
      try {
        await t.test('of two who move at once, one waits', async () => {
          for (let round = 0; round < 8; round += 1) {
            const a = await w.add('nook', `X${String(round)}`);
            const b = await w.add('nook', `Y${String(round)}`);
            // Both have read their page before either says yes.
            const yes = [
              await w.look('nook', a, 'in_nook', b),
              await w.look('nook', b, 'in_nook', a),
            ];
            const said = await Promise.all(yes.map((one) => refusalOf(one())));
            assert.deepEqual(
              said.map((one) => (LOOP.test(one) ? 'loop' : one)).sort(),
              ['loop', 'succeeded'],
            );
            const [atA, atB] = [
              await w.place('nook', a),
              await w.place('nook', b),
            ];
            assert.ok((atA === null) !== (atB === null), 'one of them moved');
          }
        });

        await t.test(
          'from one kind of place to another, whole or not at all',
          async () => {
            const cabin = await w.add('cabin', 'Hut');
            const outer = await w.add('nook', 'Outer');
            const inner = await w.add('nook', 'Inner', { in_nook: outer });
            const thing = await w.add('trinket', 'Bell', { in_nook: inner });
            // One yes empties the nook it was in and fills in the cabin.
            const seen = await w.preview('nook', inner, 'in_cabin', cabin);
            assert.ok(seen.kind === 'preview', JSON.stringify(seen));
            assert.deepEqual(
              seen.leaves.map(({ relationId, from }) => [
                relationId,
                from.label,
              ]),
              [[link('nook_in_nook'), 'Outer']],
            );
            assert.deepEqual(seen.trees, ['Where it is']);
            assert.deepEqual(await w.places('nook', inner), [
              outer.recordId,
              null,
            ]);
            await w.move('nook', inner, 'in_cabin', cabin);
            assert.deepEqual(await w.places('nook', inner), [
              null,
              cabin.recordId,
            ]);
            // What stands in it went along, and nothing of it was written.
            assert.equal(await w.place('trinket', thing), inner.recordId);
            assert.equal(await w.revision('trinket', thing), 1);
            // And back. The first yes was read before: it does nothing now.
            const yes = await w.look('nook', inner, 'in_nook', outer);
            const other = await w.look('nook', inner, 'in_nook', outer);
            assert.equal(await refusalOf(yes()), 'succeeded');
            assert.match(await refusalOf(other()), /^(already|moved)/u);
            // A refusal of the second half leaves the first undone.
            const deep = await w.add('nook', 'Deep', { in_nook: inner });
            await w.move('nook', outer, 'in_cabin', cabin);
            assert.match(
              await refusalOf(w.put('nook', outer, 'in_nook', deep)),
              LOOP,
            );
            assert.deepEqual(await w.places('nook', outer), [
              null,
              cabin.recordId,
            ]);
          },
        );

        await t.test('a link that starts by itself is asked too', async () => {
          // A chart shows a nook. A nook that names a chart stands in the one
          // it shows, unless somebody says otherwise.
          await w.ship({
            kind: 'changeSet',
            patches: [
              {
                kind: 'addRecordType',
                label: 'Chart',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
              },
              {
                kind: 'addLink',
                entity: entity('chart'),
                target: entity('nook'),
                label: 'Shows',
              },
              {
                kind: 'addLink',
                entity: entity('nook'),
                target: entity('chart'),
                label: 'Chart',
              },
              {
                kind: 'declareLinkLater',
                entity: entity('nook'),
                links: [link('nook_chart')],
                change: 'yes',
              },
              {
                kind: 'declareStartingValue',
                entity: entity('nook'),
                fieldId: link('nook_in_nook'),
                from: `${link('nook_chart')} ${link('chart_shows')}`,
              },
              {
                kind: 'addRecordType',
                label: 'Shelf',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
              },
              ...[
                ['shelf', 'shelf', 'In shelf'],
                ['shelf', 'chart', 'Chart'],
                ['chart', 'shelf', 'Shelf'],
              ].map(([of, target, label]) => ({
                kind: 'addLink',
                entity: entity(of!),
                target: entity(target!),
                label,
              })),
              {
                kind: 'declareLinkLater',
                entity: entity('shelf'),
                links: [link('shelf_chart')],
                change: 'yes',
              },
              {
                kind: 'declareStartingValue',
                entity: entity('shelf'),
                fieldId: link('shelf_in_shelf'),
                from: `${link('shelf_chart')} ${link('chart_shelf')}`,
              },
              {
                kind: 'declareRecordTree',
                stands: 'yes',
                name: 'Shelves',
                links: [link('shelf_in_shelf')],
              },
            ],
          });
          const a = await w.add('nook', 'S1');
          const b = await w.add('nook', 'S2', { in_nook: a });
          const free = await w.add('nook', 'S3');
          const showsFree = await w.add('chart', 'Free', { shows: free });
          const showsB = await w.add('chart', 'Within', { shows: b });
          await w.move('nook', a, 'chart', showsFree);
          assert.equal(await w.place('nook', a), free.recordId, 'it follows');
          // Where a person may change the place itself, the page leaves it as
          // it is when it cannot follow, and changes the chosen link alone.
          await w.move('nook', a, 'chart', showsB);
          assert.equal(
            await w.place('nook', a),
            free.recordId,
            'no loop is stored',
          );
          // A shelf's place is written by the system alone, in the same write.
          // What cannot follow stays as it was and holds back nothing else.
          const outer = await w.add('shelf', 'Outer');
          const inner = await w.add('shelf', 'Inner', { in_shelf: outer });
          const other = await w.add('shelf', 'Other');
          const toInner = await w.add('chart', 'To inner', { shelf: inner });
          await w.move('shelf', outer, 'chart', toInner);
          assert.equal(
            await w.place('shelf', outer),
            null,
            'no loop is stored',
          );
          await w.move('shelf', other, 'chart', toInner);
          assert.equal(
            await w.place('shelf', other),
            inner.recordId,
            'it follows',
          );
        });

        await t.test(
          'a place that is only suggested is asked too',
          async () => {
            await w.ship({
              kind: 'declareStartingValue',
              entity: entity('nook'),
              fieldId: link('nook_in_nook'),
              from: `${link('nook_chart')} ${link('chart_shows')}`,
              suggest: 'yes',
            });
            const from = await w.add('nook', 'From');
            const to = await w.add('nook', 'To');
            const chart = await w.add('chart', 'Shows To', { shows: to });
            const one = await w.add('nook', 'One', { in_nook: from });
            const seen = await w.preview('nook', one, 'chart', chart);
            assert.ok(seen.kind === 'preview', JSON.stringify(seen));
            assert.deepEqual(
              [seen.suggested.map(({ taken }) => taken), seen.trees],
              [[true], ['Where it is']],
              'what goes with it is told',
            );
            // Beside another kind of place it would be a second one, so it stays.
            const hut = await w.add('cabin', 'Hut');
            const in_hut = await w.add('nook', 'In hut', { in_cabin: hut });
            const beside = await w.preview('nook', in_hut, 'chart', chart);
            assert.ok(beside.kind === 'preview', JSON.stringify(beside));
            assert.deepEqual(
              [beside.suggested.map(({ closed }) => closed), beside.trees],
              [[true], []],
            );
            // The place it stands in is kept from this person: it reads as empty,
            // and the record goes out of it by no yes of theirs.
            const show = w.keepFrom(from);
            try {
              const kept = await w.preview('nook', one, 'chart', chart);
              assert.ok(kept.kind === 'preview', JSON.stringify(kept));
              assert.deepEqual(
                [kept.suggested.map(({ closed }) => closed), kept.trees],
                [[true], []],
                'a suggested place takes it out of a hidden one',
              );
              await w.move('nook', one, 'chart', chart);
            } finally {
              show();
            }
            assert.deepEqual(await w.places('nook', one), [
              from.recordId,
              null,
            ]);
            // Looked at while the place was open, and hidden before the yes: the
            // yes does nothing at all.
            const two = await w.add('nook', 'Two', { in_nook: from });
            const yes = await w.look('nook', two, 'chart', chart);
            const open = w.keepFrom(from);
            const said = await refusalOf(yes()).finally(open);
            assert.deepEqual(
              [said.split(':')[0], await w.places('nook', two)],
              ['moved', [from.recordId, null]],
              'a yes from before took it out of a hidden one',
            );
          },
        );

        await t.test('a built-in type under its own kind', async () => {
          const N = 'northstar.app:';
          const item = `${N}entity.item`;
          const inside = `${N}relation.custom_item_inside`;
          await w.ship({
            kind: 'changeSet',
            patches: [
              { kind: 'addLink', entity: item, target: item, label: 'Inside' },
              {
                kind: 'declareLinkLater',
                entity: item,
                links: [inside],
                change: 'yes',
              },
              {
                kind: 'declareLinkLater',
                entity: `${N}entity.location`,
                links: [`${N}relation.location_parent`],
                change: 'yes',
              },
              {
                kind: 'declareRecordTree',
                stands: 'yes',
                name: 'Inside each other',
                links: [inside],
              },
            ],
          });
          // Two items there are; the check of a release leaves them archived.
          const items = `north_star_module."${physicalNameFor('table', item)}"`;
          const { rows } = await pool.query<{ id: string }>(
            `UPDATE ${items} SET archived_at = NULL
              WHERE record_id IN (SELECT record_id FROM ${items}
                WHERE environment_id IN (SELECT id FROM platform.environments WHERE trial_of IS NULL)
                ORDER BY record_id LIMIT 2)
              RETURNING record_id::text AS id`,
          );
          assert.equal(rows.length, 2);
          const [a, b] = rows.map(({ id }) => id) as [string, string];
          const put = (recordId: string, to: string) =>
            refusalOf(
              w.change({
                entityId: item,
                recordId,
                relationId: inside,
                company: null,
                to,
              }),
            );
          assert.equal(await put(a, b), 'succeeded');
          assert.match(
            await put(b, a),
            /lies under it in “Inside each other”/u,
          );
          // On the page of an item, which is opened in a company and is of none.
          const tree = `${N}record_tree.custom_inside_each_other`;
          await w.ship(treePart(await w.layouts(), 'item', tree, 'Inside'));
          const page = await fetch(
            `${w.app.baseUrl}/?${new URLSearchParams({
              surface: `${N}surface.item_detail`,
              record: b,
            }).toString()}`,
            { headers: { cookie: 'northstar-demo-actor=manager' } },
          );
          const html = await page.text();
          assert.equal(page.status, 200, html.slice(0, 300));
          assert.equal(treeRows(html, tree).length, 1);
          assert.ok(html.includes(a), 'what stands in it is not on its page');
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
