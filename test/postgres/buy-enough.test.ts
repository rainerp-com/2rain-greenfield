// postgres-suite: postgres-850 (estimate 200 s)
/**
 * BUY-ENOUGH-1 on PostgreSQL, through the pages: a thing with 7 days delivery,
 * 3 used a day, 5 always there, packs of 10, 8 in stock and 10 that come on day
 * 9: 21 + 5 - 8 = 18, so 20. The same for one that is made. Worked out by hand.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { BESIDE_SOURCE } from '../../packages/canonical-model/src/buying-needs-source.js';
import { BUYING, EXPECTED } from '../helpers/buying-orders.js';
import { buyingPages } from '../helpers/buying-orders-pages.js';
import { ENOUGH, TERMS, withEnough } from '../helpers/enough.js';
import { SALE } from '../helpers/made-plan.js';
import { madeSteps } from '../helpers/made-plan-world.js';
import { partForRecordBooks } from '../helpers/part-for-record-books.js';
import {
  companyDay,
  entity,
  field,
  JOB,
  ns,
  ORDER,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { pageText } from '../helpers/visible-text.js';

test(
  'BUY-ENOUGH-1: enough is ordered and made, and not too little',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'buy-enough',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          withEnough(),
          undefined,
          'buy-enough',
          connection,
          pool,
        );
        try {
          await partForRecordBooks(w, pool);
          const p = buyingPages(w, pool);
          const plan = buyingPages(w, pool, 'plan');
          const m = madeSteps(w);
          const custom = (local: string) => `custom_item_${local}`;
          const { takeOperationId, issueOperationId } = deriveLineStockIds(
            entity(`${JOB}_lines`),
          );
          const movements = w.table(entity('inventory_movement'));
          const moved = (local: string) =>
            movements.column(field(`inventory_movement_${local}`));
          /** What moved of an item until now happened so many days ago. */
          const ago = async (item: string, days: number, out: boolean) => {
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                'SET LOCAL session_replication_role = replica',
              );
              const { rowCount } = await client.query(
                `UPDATE ${movements.name} SET ${moved('effective_at')} = now() - make_interval(days => $2),
                        business_period = north_star_internal.inventory_business_period(tenant_id, now() - make_interval(days => $2))
                  WHERE ${moved('item_id')}::text = $1 AND ${moved('quantity_delta')} ${out ? '<' : '>'} 0`,
                [item, days],
              );
              assert.ok(rowCount, 'nothing of it moved');
              await client.query('COMMIT');
            } finally {
              client.release();
            }
          };
          /** So many came 40 days ago, and 90 of them were used 10 days ago. */
          const used = async (item: string, came: string, taken: string) => {
            await m.stock(item, came);
            await ago(item, 40, false);
            const { recordId } = await w.world.create(
              JOB,
              { name: `Used ${item.slice(0, 8)}` },
              { location: w.main },
            );
            await w.world.create(
              `${JOB}_lines`,
              { line_number: '1', description: 'Part', needed: taken },
              { parent: recordId, product: item },
            );
            await w.move(JOB, recordId, 'open');
            const slip = w.succeeded(
              await w.press(takeOperationId, { recordId }),
            );
            await w.posted(issueOperationId, slip.recordId);
            await ago(item, 10, true);
          };
          const expectedOn = async (order: string, days: number) => {
            const orders = w.table(entity(ORDER));
            await pool.query(
              `UPDATE ${orders.name} SET ${orders.column(EXPECTED)} = $2 WHERE record_id = $1`,
              [order, companyDay(days)],
            );
          };
          const own = { lead_time_days: '7' };
          const clay = await w.item('CLAY', {
            ...own,
            preferred_supplier_id: w.supplier,
          });
          const tile = await w.item('TILE', own);
          const sand = await w.item('SAND');
          const set = async (
            item: string,
            values: Readonly<Record<string, string>>,
          ) => {
            const items = w.table(entity('item'));
            for (const [local, value] of Object.entries(values))
              await pool.query(
                `UPDATE ${items.name} SET ${items.column(field(custom(local)))} = $2 WHERE record_id = $1`,
                [item, value],
              );
          };
          await set(clay, { sold_by: '10', always_there: '5' });
          await set(tile, { sold_by: '10', always_there: '5' });
          await used(clay, '98', '90');
          await used(tile, '98', '90');
          await m.partsList('Tile parts', tile, [[sand, '2']], {
            usual_one: true,
          });
          const coming = await w.order('Late clay', [
            { item: clay, quantity: '10' },
          ]);
          await expectedOn(coming.recordId, 9);

          const SUM = [
            'In stock: 8 EA.',
            `On the way by ${companyDay(7)}: 0 EA.`,
            `On the way, but too late to count: 10 EA on ${companyDay(9)}.`,
            `Promised by ${companyDay(7)}: 0 EA.`,
            `Used until ${companyDay(7)}: 21 EA. 90 EA left stock in the 30 days up to ${companyDay(-1)}, 3 EA a day.`,
            'The larger of the two counts, never both: 21 EA, what is used.',
            'Spare: 5 EA.',
            '18 EA needed, sold in packs of 10 EA, so 20 EA.',
          ];
          await t.test(
            'what is bought: 20, with its sum in words',
            async () => {
              const page = await p.open();
              assert.equal(page.status, 200, page.text.slice(-800));
              const row = p.row(page, 'CLAY');
              assert.equal(row['To order'], '20 EA', JSON.stringify(row));
              assert.equal(row['How it came about'], SUM.join(' '));
              // Sand is used by nobody and kept by nobody.
              assert.doesNotMatch(page.text, /SAND/u);
              const asked = await p.ask(page, [clay]);
              assert.equal(asked.fields[`quantity_${clay}`], '20');
              for (const line of SUM)
                assert.ok(asked.text.includes(line), line);
            },
          );

          await t.test(
            'twelve promised by then change nothing, thirty do',
            async () => {
              const first = await m.sale(
                'Twelve',
                [[clay, '12']],
                companyDay(7),
              );
              const row = p.row(await p.open(), 'CLAY');
              assert.equal(row['To order'], '20 EA');
              assert.match(
                row['How it came about']!,
                /Promised by \S+: 12 EA\..*never both: 21 EA, what is used/u,
              );
              const more = await m.sale(
                'Eighteen more',
                [[clay, '18']],
                companyDay(5),
              );
              const now = p.row(await p.open(), 'CLAY');
              // 30 + 5 - 8 = 27.
              assert.equal(now['To order'], '30 EA');
              assert.match(
                now['How it came about']!,
                /never both: 30 EA, what is promised.*27 EA needed/u,
              );
              for (const id of [first, more]) await w.move(SALE, id, 'cancel');
            },
          );

          await t.test('what is made: 20, and parts for twenty', async () => {
            const { recordId } = await w.world.create(
              JOB,
              { name: 'Tiles', how_many: '10', ready_by: companyDay(9) },
              { location: w.main, makes: tile },
            );
            await w.move(JOB, recordId, 'open');
            const page = await plan.open();
            const row = plan.row(page, 'TILE');
            assert.deepEqual(
              [row.How, row.Missing, row.Proposed],
              ['Make', '18 EA', '20 EA'],
            );
            assert.equal(
              row['How it came about'],
              [
                ...SUM.slice(0, -1),
                '18 EA needed, made in batches of 10 EA, so 20 EA.',
              ].join(' '),
            );
            // Two for each of the twenty, and for the ten without lines yet.
            assert.equal(plan.row(page, 'SAND').Missing, '60 EA');
            // The bought one is the same on both lists.
            assert.equal(plan.row(page, 'CLAY').Proposed, '20 EA');
          });

          await t.test(
            'what a supplier sells in goes before the item, and less is said, never refused',
            async () => {
              await w.world.create(
                TERMS,
                { name: 'Clay from A', at_least: '24', comes_in: '12' },
                { thing: clay, seller: w.supplier },
              );
              const page = await p.open();
              const row = p.row(page, 'CLAY');
              assert.equal(row['To order'], '24 EA');
              assert.match(
                row['How it came about']!,
                /18 EA needed, sold from 24 EA, sold in packs of 12 EA, so 24 EA\./u,
              );
              const review = await p.read(await p.ask(page, [clay]), {
                [`quantity_${clay}`]: '15',
                [`price_${clay}`]: '1',
                [`currency_${clay}`]: 'CAD',
                place: w.main,
              });
              assert.equal(review.status, 200, review.text.slice(-800));
              assert.match(
                review.text,
                /Sample CLAY: 15 EA is ordered, but the smallest order is 24 EA, and it comes in packs of 12 EA/u,
              );
              const made = await p.confirm(review);
              assert.match(made.text, /Done: 1 row/u);
              const again = await p.confirm(review);
              assert.match(again.text, /Nothing was done again/u);
              assert.equal((await p.stored(clay)).at(-1)!.quantity, '15');
              // Fifteen of the eighteen stand on the draft: once is once.
              const after = p.row(await p.open(), 'CLAY');
              assert.match(
                after['How it came about']!,
                /On drafts already: 15 EA/u,
              );
              assert.match(after['How it came about']!, /3 EA needed/u);
            },
          );

          const beside = async (company?: string) => {
            const url = new URL('/', w.origin);
            url.searchParams.set(
              'surface',
              `${ns}surface.custom_order_lines_below_what_is_sold_list`,
            );
            if (company)
              url.searchParams.set(
                `${ns}parameter.${ORDER}_list_legal_entity_scope`,
                company,
              );
            const response = await fetch(url, {
              headers: { cookie: 'northstar-demo-actor=manager' },
            });
            const html = await response.text();
            assert.equal(response.status, 200, pageText(html).slice(-600));
            return pageText(/<main[\s\S]*<\/main>/u.exec(html)![0]);
          };
          await t.test('the list of lines below what is sold', async () => {
            const text = await beside();
            // The ten that are on order already, and the fifteen of the draft.
            assert.match(text, /Late clay[\s\S]*The smallest order is 24 EA/u);
            assert.match(text, /15 EA[\s\S]*24 EA[\s\S]*12 EA/u);
            assert.ok(BESIDE_SOURCE);
          });

          await t.test('a rule of the company refuses it', async () => {
            await assert.rejects(
              w.order('Four of clay', [{ item: clay, quantity: '4' }]),
            );
            // Its number is empty for sand, so the rule says nothing of it.
            assert.ok(
              await w.order('Some sand', [{ item: sand, quantity: '4' }]),
            );
          });

          await t.test(
            'two rows that say different packs round nothing and say so',
            async () => {
              const { recordId } = await w.world.create(
                TERMS,
                { name: 'Clay from A, new', comes_in: '9' },
                { thing: clay, seller: w.supplier },
              );
              const row = p.row(await p.open(), 'CLAY');
              assert.equal(row['To order'], '3 EA');
              assert.match(
                row['How it came about']!,
                /More than one pack size is given: (?:12 and 9|9 and 12), so nothing is rounded/u,
              );
              const terms = w.table(entity(TERMS));
              await pool.query(
                `UPDATE ${terms.name} SET archived_at = now() WHERE record_id = $1`,
                [recordId],
              );
              assert.equal(p.row(await p.open(), 'CLAY')['To order'], '24 EA');
            },
          );

          await t.test('a second company sees and gets nothing', async () => {
            const elsewhere = randomUUID();
            w.succeeded(
              await w.world.invoke('legal_entity_create', {
                recordId: elsewhere,
                relations: {},
                values: {
                  [`${ns}field.legal_entity_name`]: 'Second company',
                  [`${ns}field.legal_entity_code`]: 'SECOND',
                  [`${ns}field.legal_entity_is_default`]: false,
                  [`${ns}field.legal_entity_status`]: `${ns}option.legal_entity_status_active`,
                },
              }),
            );
            const url = new URL('/', w.origin);
            url.searchParams.set(
              'surface',
              `${ns}surface.custom_what_to_order_list`,
            );
            url.searchParams.set(
              `${ns}parameter.${ORDER}_list_legal_entity_scope`,
              elsewhere,
            );
            const text = pageText(
              await (
                await fetch(url, {
                  headers: { cookie: 'northstar-demo-actor=manager' },
                })
              ).text(),
            );
            // The items are shared and so is what is kept spare; the use, the
            // stock and the terms of the first company are not.
            assert.doesNotMatch(
              text,
              /90 EA left stock|sold from 24|Late clay/u,
            );
            assert.match(text, /too little history/u);
            assert.match(
              text,
              /5 EA needed, sold in packs of 10 EA, so 10 EA/u,
            );
            assert.doesNotMatch(await beside(elsewhere), /Late clay|24 EA/u);
          });

          await t.test('taken off in Customize, it is as it was', async () => {
            await w.publish({ ...BUYING, expected: EXPECTED });
            const page = await p.open();
            assert.equal(page.status, 200, page.text.slice(-600));
            assert.doesNotMatch(page.text, /CLAY|sold in packs/u);
            assert.ok(ENOUGH.pack);
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
