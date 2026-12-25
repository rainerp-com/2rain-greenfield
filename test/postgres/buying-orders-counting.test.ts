// postgres-suite: postgres-472 (estimate 130 s)
/**
 * BUY-FROM-LIST-1 on PostgreSQL: what counts as ordered already, and which
 * price is the last one. A cancelled draft covers nothing, an order sent back
 * covers once, a box of twelve is twelve, and a unit nobody explained stops the
 * proposal instead of being read as the item's own. A last price is one that
 * was really agreed, for one, and shown only to who may read it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import {
  ensureScope,
  parseCompiledApplication,
  provisionLocalDemoAuthorization,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { releasePolicyBindings } from '../../packages/postgres-provider/src/serving-gateways.js';
import { BUYING, ordersInAnyStage } from '../helpers/buying-orders.js';
import { buyingPages } from '../helpers/buying-orders-pages.js';
import {
  ARRIVAL,
  companyDay,
  entity,
  ns,
  ORDER,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'BUY-FROM-LIST-1: what is ordered already is counted once, in the item’s own unit',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'buying-orders-counting',
      async ({ connection, pool }) => {
        const authored = ordersInAnyStage();
        // The lists of units are checked with the release's own rights.
        const client = await pool.connect();
        try {
          await runMigrations(client, await loadMigrations('db/migrations'));
        } finally {
          client.release();
        }
        const scope = await ensureScope(
          pool,
          'buying-orders-counting',
          'production',
        );
        await provisionLocalDemoAuthorization(
          pool,
          scope.runtime,
          releasePolicyBindings(
            parseCompiledApplication(
              rentalApplication(
                authored as never,
                customPermissionBindings(authored),
              ),
            ).application.normalizedDefinitionBytes,
            true,
          ),
        );
        const w = await partForRecordService(
          authored,
          BUYING,
          'buying-orders-counting',
          connection,
          pool,
        );
        try {
          const p = buyingPages(w, pool);
          /** An order for one item, moved as its buttons would. */
          const order = async (
            name: string,
            item: string,
            quantity: string,
            {
              unit = 'EA',
              rate = '1',
              supplier = w.supplier,
              moves = [] as readonly string[],
            } = {},
          ) => {
            const { recordId } = await w.world.create(
              ORDER,
              { name, currency: 'CAD' },
              { supplier, location: w.main },
            );
            const line = await w.world.create(
              `${ORDER}_lines`,
              {
                line_number: '1',
                description: 'Entry',
                requested: quantity,
                unit,
                unit_rate: rate,
                amount: String(Number(quantity) * Number(rate)),
              },
              { parent: recordId, product: item },
            );
            for (const move of moves) await w.move(ORDER, recordId, move);
            return { recordId, lineId: line.recordId };
          };
          const toOrder = async (sku: string) =>
            p.row(await p.open(), sku)['To order'] ?? 'nothing';

          await t.test(
            'a cancelled draft covers nothing, and covers again once it is reopened',
            async () => {
              const nut = await w.item('NUT', { reorder_point: '10' });
              await order('Nuts on order', nut, '7', { moves: ['open'] });
              const { recordId: draft } = await order('Nuts drafted', nut, '3');
              assert.equal(await toOrder('NUT'), 'nothing');
              await w.move(ORDER, draft, 'cancel_draft');
              const row = p.row(await p.open(), 'NUT');
              assert.equal(
                `${row['To order'] ?? 'nothing'}, ${row['On drafts already']!}`,
                '3 EA, None',
                'a cancelled order covers the need',
              );
              await w.move(ORDER, draft, 'reopen');
              assert.equal(await toOrder('NUT'), 'nothing');
            },
          );

          await t.test(
            'an order sent back to draft is counted once',
            async () => {
              const pin = await w.item('PIN', { reorder_point: '10' });
              const { recordId: sent } = await order('Pins', pin, '4', {
                moves: ['open'],
              });
              const there = async () => {
                const row = p.row(await p.open(), 'PIN');
                return `${row['Will be there']!}; drafts ${row['On drafts already']!}; order ${row['To order']!}`;
              };
              assert.equal(
                await there(),
                '4 EA (0 usable, 4 on order, 0 promised); drafts None; order 6 EA',
              );
              await w.move(ORDER, sent, 'send_back');
              assert.equal(
                await there(),
                '0 EA (0 usable, 0 on order, 0 promised); drafts 4 EA on Pins; order 6 EA',
                'an order sent back is not counted once',
              );
            },
          );

          const unit = (code: string) =>
            w.made('custom_unit', { code, name: code, places: '0' });
          const each = await unit('EA');
          const box = await unit('BOX');
          const pair = await unit('PAIR');
          const conversion = (
            name: string,
            from: string,
            stock: string,
            item?: string,
          ) =>
            w.world.create(
              'custom_unit_conversion',
              { name, stock_units: stock, entered_units: '1' },
              { from_unit: from, to_unit: each, ...(item && { item }) },
            );

          await t.test('a box of twelve on a draft is twelve', async () => {
            const cap = await w.item('CAP', { reorder_point: '20' });
            // Any item's box holds ten; this one's holds twelve.
            await conversion('A box of anything', box, '10');
            await conversion('A box of caps', box, '12', cap);
            await order('Caps drafted', cap, '1', { unit: 'BOX' });
            const row = p.row(await p.open(), 'CAP');
            assert.equal(
              `${row['On drafts already']!}; order ${row['To order']!}`,
              '1 BOX (12 EA) on Caps drafted; order 8 EA',
              'a box is counted as one',
            );
          });

          await t.test('a box of twelve on order is twelve', async () => {
            const belt = await w.item('BELT', { reorder_point: '20' });
            await conversion('A box of belts', box, '12', belt);
            await order('Belts on order', belt, '1', {
              unit: 'BOX',
              rate: '30',
              moves: ['open'],
            });
            const page = await p.open();
            const row = p.row(page, 'BELT');
            assert.equal(
              `${row['Will be there']!}; order ${row['To order']!}`,
              '12 EA (0 usable, 12 on order, 0 promised) 1 BOX (12 EA) on Belts on order; order 8 EA',
              'a box on order is counted as one',
            );
            assert.match(
              page.text,
              /The Buying worklist itself counts a line in another unit as if it were the item’s own/u,
            );
            // Thirty is the price of a box.
            const review = await p.review(page, { [belt]: null });
            assert.equal(review.fields[`line_${belt}_quantity`], '8');
            assert.equal(
              review.fields[`line_${belt}_price`],
              '',
              'the price of a box became the price of one',
            );
            assert.match(
              review.text,
              /Bought from this supplier only in another unit: type the price of one/u,
            );
          });

          await t.test(
            'what arrived of an order sent back is not still to come',
            async () => {
              const wire = await w.item('WIRE', { reorder_point: '14' });
              const { recordId, lineId } = await order('Wires', wire, '10', {
                moves: ['open'],
              });
              const read = await p.review(await p.open(), { [wire]: null });
              assert.equal(read.fields[`line_${wire}_quantity`], '4');
              const arrival = await w.world.create(
                ARRIVAL,
                { name: 'Truck', currency: 'CAD', received_at: w.now() },
                { source: recordId, location: w.main },
              );
              await w.world.create(
                `${ARRIVAL}_lines`,
                {
                  line_number: '1',
                  description: 'Entry',
                  entered_quantity: '4',
                  entered_unit: 'EA',
                  entered_unit_cost: '1',
                },
                {
                  parent: arrival.recordId,
                  product: wire,
                  origin: lineId,
                  stock_location: w.main,
                },
              );
              await w.move(ARRIVAL, arrival.recordId, 'mark_ready');
              await w.receive(arrival.recordId);
              const there = async () => {
                const row = p.row(await p.open(), 'WIRE');
                return `${row['Will be there']!}; drafts ${row['On drafts already']!}; order ${row['To order'] ?? 'nothing'}`;
              };
              assert.equal(
                await there(),
                '10 EA (4 usable, 6 on order, 0 promised); drafts None; order 4 EA',
              );
              // The press reads what arrived too, under its key.
              const late = await p.confirm(read);
              assert.equal(late.status, 422, late.text.slice(0, 300));
              assert.match(late.text, /Something changed while you read/u);
              await w.move(ORDER, recordId, 'send_back');
              assert.equal(
                await there(),
                '4 EA (4 usable, 0 on order, 0 promised); drafts 6 of 10 EA on Wires; order 4 EA',
                'what arrived is counted on the shelf and on the draft',
              );
            },
          );

          await t.test(
            'a unit nobody explained: not proposed, and the page names the line',
            async () => {
              const hose = await w.item('HOSE', { reorder_point: '9' });
              const clip = await w.item('CLIP', { reorder_point: '9' });
              await order('Hoses drafted', hose, '1', { unit: 'PAIR' });
              await order('Clips on order', clip, '2', {
                unit: 'PAIR',
                moves: ['open'],
              });
              const page = await p.open();
              for (const [id, sku, line] of [
                [hose, 'HOSE', '1 PAIR on Hoses drafted'],
                [clip, 'CLIP', '2 PAIR on Clips on order'],
              ] as const) {
                assert.equal(
                  page.fields[`from_${id}`],
                  undefined,
                  'an item is proposed beside a line that cannot be counted',
                );
                const row = p.row(page, sku);
                assert.equal(row['To order'], undefined);
                assert.equal(row['Cannot be counted'], line);
              }
              const ticked = await p.review(page, { [hose]: w.supplier });
              assert.equal(ticked.status, 422);
              assert.match(
                ticked.text,
                /Sample HOSE is not proposed: 1 PAIR on Hoses drafted cannot be counted in EA/u,
              );
              // Explained, it counts.
              await conversion('A pair', pair, '2');
              assert.equal(await toOrder('HOSE'), '7 EA');
              assert.equal(await toOrder('CLIP'), '5 EA');
            },
          );

          await t.test(
            'an item the Buying worklist leaves out for its unit is named',
            async () => {
              await unit('CRUMB');
              const loaf = await w.item('LOAF', { reorder_point: '5' });
              // Six crumbs read as six loaves: the worklist sees no need.
              await order('Crumbs', loaf, '6', {
                unit: 'CRUMB',
                moves: ['open'],
              });
              const page = await p.open();
              assert.match(
                page.text,
                /LOAF · Sample LOAF \(6 CRUMB on Crumbs\)/u,
              );
            },
          );

          await t.test(
            'the last price is of an order that was really placed',
            async () => {
              const bolt = await w.item('BOLT', { reorder_point: '50' });
              const asked = async () => {
                const page = await p.open();
                const review = await p.review(page, { [bolt]: w.supplier });
                return {
                  chosen: page.fields[`from_${bolt}`],
                  price: review.fields[`line_${bolt}_price`],
                };
              };
              const none = { chosen: '', price: '' };
              await order('Bolts drafted', bolt, '1', { rate: '11' });
              assert.deepEqual(await asked(), none, 'the price of a draft');
              await order('Bolts dropped', bolt, '1', {
                rate: '12',
                moves: ['cancel_draft'],
              });
              assert.deepEqual(
                await asked(),
                none,
                'the price of a cancelled draft',
              );
              // Cancelled after it was placed.
              await order('Bolts by mistake', bolt, '1', {
                rate: '250',
                moves: ['open', 'cancel'],
              });
              assert.deepEqual(
                await asked(),
                none,
                'the price of a cancelled order',
              );
              // A dead end before it was ever placed.
              await order('Bolts refused', bolt, '1', {
                rate: '13',
                moves: ['refuse'],
              });
              assert.deepEqual(
                await asked(),
                none,
                'the price of an order never placed',
              );
              await order('Bolts bought', bolt, '1', {
                rate: '3.5',
                moves: ['open', 'close'],
              });
              assert.deepEqual(await asked(), {
                chosen: w.supplier,
                price: '3.5',
              });
            },
          );

          await t.test(
            'a price kept from a person stays kept from them here',
            async () => {
              const seal = await w.item('SEAL', { reorder_point: '5' });
              await order('Seals', seal, '1', { rate: '77', moves: ['open'] });
              const { queryGateway } = w.runtime;
              const ask = queryGateway.invoke.bind(queryGateway);
              const priceNow = async () =>
                (await p.review(await p.open(), { [seal]: null })).fields[
                  `line_${seal}_price`
                ];
              assert.equal(await priceNow(), '77');
              // The order line, answered as for who may not read its price.
              queryGateway.invoke = async (...asked) => {
                const answer = await ask(...asked);
                const { queryId } = asked[1] as { readonly queryId: string };
                return queryId === `${ns}query.${ORDER}_lines_get`
                  ? {
                      ...answer,
                      records: answer.records.map((row) => ({
                        ...row,
                        withheldFieldIds: [BUYING.price],
                      })),
                    }
                  : answer;
              };
              try {
                assert.equal(
                  await priceNow(),
                  '',
                  'a price is told that the person may not read',
                );
              } finally {
                queryGateway.invoke = ask;
              }
            },
          );

          await t.test(
            'the day beside the last price is the company’s own',
            async () => {
              const ring = await w.item('RING', { reorder_point: '5' });
              const { recordId: made } = await order('Rings', ring, '1', {
                rate: '6',
                moves: ['open'],
              });
              // Half past six in the evening in Edmonton, or an hour before.
              const at = `${new Date(Date.parse(companyDay()) + 3 * 86_400_000).toISOString().slice(0, 10)}T01:30:00Z`;
              const db = await pool.connect();
              try {
                await db.query('BEGIN');
                await db.query("SET LOCAL session_replication_role='replica'");
                const { rowCount } = await db.query(
                  `UPDATE platform.trust_business_change_documents SET recorded_at = $2
                    WHERE record_type = $3 AND record_id = $1`,
                  [made, at, entity(ORDER)],
                );
                assert.ok(rowCount);
                await db.query('COMMIT');
              } finally {
                db.release();
              }
              const review = await p.review(await p.open(), { [ring]: null });
              assert.equal(
                /Last CAD 6\.00 on (\S+), Rings/u.exec(review.text)?.[1],
                companyDay(2),
                'the day is not the company’s',
              );
            },
          );

          await t.test(
            'after a change, a supplier with nothing left does not stop the others',
            async () => {
              const other = await w.made('party', {
                number: 'S-30',
                name: 'Supplier C',
                contact_summary: 'Agreed terms',
              });
              const left = await w.item('LEFT', { reorder_point: '2' });
              const gone = await w.item('GONE', { reorder_point: '2' });
              const review = await p.review(await p.open(), {
                [gone]: w.supplier,
                [left]: other,
              });
              // Nobody typed a currency or a price for the supplier left out.
              const typed = {
                [`order_${other}_currency`]: 'CAD',
                [`order_${other}_place`]: w.main,
                [`line_${left}_price`]: '1',
              };
              await order('Somebody else’s', gone, '2');
              const told = await p.confirm(review, typed);
              assert.equal(told.status, 422);
              assert.match(told.text, /Something changed while you read/u);
              assert.equal(told.fields[`line_${gone}_quantity`], '0');
              assert.match(told.text, /Confirm makes one draft of/u);
              const made = await p.confirm(told);
              assert.equal(
                made.status,
                200,
                `a supplier with nothing to order stops the others: ${made.text.slice(0, 400)}`,
              );
              assert.match(made.text, /Drafts made.*for Supplier C: 1 line/u);
              assert.doesNotMatch(made.text, /for Supplier A/u);
              assert.deepEqual(
                (await p.stored(gone)).map((l) => l.name),
                ['Somebody else’s'],
              );
              // Sent once more it names the one draft it made.
              const same = await p.confirm(told);
              assert.match(same.text, /Made before.*Supplier C/u);
              assert.doesNotMatch(same.text, /Supplier A/u);
            },
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
