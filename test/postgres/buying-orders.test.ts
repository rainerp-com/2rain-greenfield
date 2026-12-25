// postgres-suite: postgres-465 (estimate 150 s)
/**
 * BUY-FROM-LIST-1 on PostgreSQL, through the pages: from the list of what must
 * be bought a person ticks rows, reads one draft order for each supplier,
 * changes what they like and confirms. The figures are worked out by hand:
 * to order = minimum (or level) - (usable + on order - promised) - on drafts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { BUYING, EXPECTED, EXPECTED_FIELD } from '../helpers/buying-orders.js';
import { buyingPages, stageColumn } from '../helpers/buying-orders-pages.js';
import {
  changed,
  companyDay,
  entity,
  field,
  ns,
  ORDER,
  relation,
  withoutOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'BUY-FROM-LIST-1: what must be bought becomes one draft for each supplier, once',
  { timeout: 900_000 },
  async (t) => {
    const base = changed(withoutOrderingFor(), EXPECTED_FIELD);
    await withEphemeralPostgres(
      'buying-orders',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          base,
          { ...BUYING, expected: EXPECTED },
          'buying-orders',
          connection,
          pool,
        );
        try {
          const p = buyingPages(w, pool);
          const other = await w.made('party', {
            number: 'S-20',
            name: 'Supplier B',
            contact_summary: 'Agreed terms',
          });
          const filter = await w.item('FILTER', { reorder_point: '10' });
          const bolt = await w.item('BOLT', {
            preferred_supplier_id: other,
            lead_time_days: '7',
          });
          const seal = await w.item('SEAL', {
            reorder_point: '4',
            reorder_up_to: '20',
          });
          await w.item('PLENTY');

          // Three on the shelf, bought at 2.00.
          const first = await w.order('Order 1', [
            { item: filter, quantity: '3', rate: '2' },
          ]);
          await w.receive(
            await w.arrival('Truck 1', first.recordId, [
              {
                item: filter,
                quantity: '3',
                origin: first.lines[0]!,
                cost: '2',
              },
            ]),
          );
          const without = await p.open();
          assert.equal(without.status, 200, without.text.slice(-800));
          assert.deepEqual(p.row(without, 'FILTER'), {
            Item: 'FILTER · Sample FILTER',
            'Will be there': '3 EA (3 usable, 0 on order, 0 promised)',
            Minimum: '10',
            'Up to': '—',
            'On drafts already': 'None',
            'To order': '7 EA',
          });
          // Four more on order, at 2.50: only three are missing.
          await w.order('Order 2', [
            { item: filter, quantity: '4', rate: '2.5' },
          ]);
          // Five are promised to a job, and nothing of it is here.
          await w.job('Job 1', [[bolt, '5']]);
          const page = await p.open();
          assert.equal(
            p.row(page, 'FILTER')['Will be there'],
            '7 EA (3 usable, 4 on order, 0 promised)',
          );
          assert.equal(p.row(page, 'FILTER')['To order'], '3 EA');
          assert.deepEqual(p.row(page, 'BOLT'), {
            Item: 'BOLT · Sample BOLT',
            'Will be there': '-5 EA (0 usable, 0 on order, 5 promised)',
            Minimum: '—',
            'Up to': '—',
            'On drafts already': 'None',
            'To order': '5 EA',
          });
          assert.equal(p.row(page, 'SEAL')['To order'], '20 EA');
          assert.doesNotMatch(page.text, /PLENTY/u);
          // The last supplier, the preferred one, and none.
          assert.equal(page.fields[`from_${filter}`], w.supplier);
          assert.equal(page.fields[`from_${bolt}`], other);
          assert.equal(page.fields[`from_${seal}`], '');

          await t.test('a tick and a supplier are asked for', async () => {
            const none = await p.review(page, {});
            assert.equal(none.status, 422);
            assert.match(none.text, /Tick what to order first/u);
            const nobody = await p.review(page, { [seal]: null });
            assert.match(nobody.text, /Choose a supplier for Sample SEAL/u);
            // What was ticked stays ticked.
            assert.equal(nobody.fields[`pick_${seal}`], 'yes');
          });

          const review = await p.review(page, {
            [filter]: null,
            [bolt]: null,
            [seal]: w.supplier,
          });
          assert.equal(review.status, 200, review.text.slice(-800));
          assert.equal(review.fields[`line_${filter}_quantity`], '3');
          assert.equal(review.fields[`line_${filter}_price`], '2.5');
          assert.match(
            review.text,
            /Last CAD 2\.50 on \d{4}-\d\d-\d\d, Order 2 7\.50/u,
          );
          assert.equal(review.fields[`line_${bolt}_price`], '');
          assert.match(review.text, /No price from this supplier yet/u);
          assert.equal(review.fields[`order_${w.supplier}_currency`], 'CAD');
          assert.equal(review.fields[`order_${w.supplier}_place`], w.main);
          // Seven days for the bolts; of the others no lead time is known.
          assert.equal(review.fields[`order_${other}_expected`], companyDay(7));
          assert.equal(review.fields[`order_${w.supplier}_expected`], '');

          const before = await p.count();
          const refused = await p.confirm(review);
          assert.equal(refused.status, 422);
          assert.match(
            refused.text,
            /Supplier B: type its currency.*Supplier B: choose where it is to be delivered.*Supplier B: type the price of one Sample BOLT/u,
          );
          assert.equal(
            await p.count(),
            before,
            'a refused form made something',
          );

          const typed = {
            [`order_${other}_currency`]: 'CAD',
            [`order_${other}_place`]: w.main,
            [`line_${bolt}_price`]: '0.335',
            [`line_${seal}_price`]: '1',
            // The person orders fewer than the level asks for.
            [`line_${seal}_quantity`]: '12',
          };
          const again = await p.confirm(review, typed, undefined, 'again');
          assert.match(again.text, /Total before tax: CAD 19\.50/u);
          assert.match(again.text, /Total before tax: CAD 1\.68/u);
          assert.equal(await p.count(), before, 'only looking made something');

          const made = await p.confirm(review, typed);
          assert.equal(made.status, 200, made.text.slice(-1200));
          assert.match(
            made.text,
            /Drafts made.*for Supplier A: 2 lines.*for Supplier B: 1 line.*Nothing was sent/u,
          );
          const name = (supplier: string) => `${supplier} ${companyDay()}`;
          assert.deepEqual((await p.stored(filter)).at(-1), {
            name: name('Supplier A'),
            currency: 'CAD',
            quantity: '3',
            price: '2.5',
            amount: '7.50',
            unit: 'EA',
            supplier: w.supplier,
            place: w.main,
            expected: null,
            state: 'draft',
          });
          assert.deepEqual(await p.stored(bolt), [
            {
              name: name('Supplier B'),
              currency: 'CAD',
              quantity: '5',
              price: '0.335',
              // 1.675, half to even.
              amount: '1.68',
              unit: 'EA',
              supplier: other,
              place: w.main,
              expected: companyDay(7),
              state: 'draft',
            },
          ]);
          const after = await p.count();

          await t.test(
            'the same form sent again answers the same',
            async () => {
              const same = await p.confirm(review, typed);
              assert.equal(same.status, 200, same.text.slice(-800));
              assert.match(
                same.text,
                /Made before.*Nothing new was made now.*Supplier A \d{4}-\d\d-\d\d.*Supplier B/u,
              );
              assert.equal(
                await p.count(),
                after,
                'a second press ordered twice',
              );
            },
          );

          await t.test('what a draft has is not offered again', async () => {
            const now = await p.open();
            assert.deepEqual(p.row(now, 'FILTER'), {
              Item: 'FILTER · Sample FILTER',
              'Will be there': '7 EA (3 usable, 4 on order, 0 promised)',
              Minimum: '10',
              'Up to': '—',
              'On drafts already': `3 EA on ${name('Supplier A')}`,
            });
            assert.equal(now.fields[`from_${filter}`], undefined);
            // Twelve of twenty stand on the draft.
            assert.equal(p.row(now, 'SEAL')['To order'], '8 EA');
            const stale = await p.confirm(
              await p.review(page, { [seal]: w.supplier }),
            );
            assert.equal(stale.status, 422, 'no price was typed');
          });

          await t.test(
            'a page read before somebody else ordered makes nothing',
            async () => {
              const old = { ...review.fields, buyKey: crypto.randomUUID() };
              const late = await p.confirm({ ...review, fields: old }, typed);
              assert.equal(late.status, 422);
              assert.match(
                late.text,
                /Something changed while you read\. Nothing was made/u,
              );
              assert.match(
                late.text,
                /Sample FILTER: 7 will be there now, and 3 stands on Supplier A \d{4}-\d\d-\d\d\. Nothing more has to be ordered, so its quantity is 0 now\./u,
              );
              assert.equal(
                await p.count(),
                after,
                'the same need was ordered twice',
              );
              // A hasty second Confirm finds the new figures in the boxes.
              assert.equal(late.fields[`line_${filter}_quantity`], '0');
              assert.equal(late.fields[`line_${seal}_quantity`], '8');
              // Nor does working the amounts out hide that something changed.
              const looked = await p.confirm(
                { ...review, fields: old },
                typed,
                undefined,
                'again',
              );
              assert.match(looked.text, /Something changed while you read/u);
            },
          );

          await t.test(
            'opened, it counts as on order and leaves the list',
            async () => {
              const { rows } = await pool.query<{ id: string }>(
                `SELECT record_id::text AS id FROM ${w.table(BUYING.entity).name} WHERE ${w.table(BUYING.entity).column(`northstar.app:field.${ORDER}_name`)} = $1`,
                [name('Supplier A')],
              );
              await w.move(ORDER, rows[0]!.id, 'open');
              const now = await p.open();
              assert.deepEqual(
                p.row(now, 'FILTER')['Will be there'],
                '10 EA (3 usable, 7 on order, 0 promised)',
              );
              assert.equal(p.row(now, 'FILTER')['On drafts already'], 'None');
              assert.equal(p.row(now, 'FILTER')['To order'], undefined);
              // Twelve of twenty are coming: above its minimum of four, so the
              // tick of a page read before is not taken over.
              const gone = await p.review(page, { [seal]: w.supplier });
              assert.equal(gone.status, 422);
              assert.match(gone.text, /need not be ordered any more/u);
            },
          );

          await t.test(
            'what another company drafts or pays is not counted or shown',
            async () => {
              const belt = await w.item('BELT', { reorder_point: '2' });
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
              const there = async (name: string) => {
                const recordId = randomUUID();
                for (const [local, id, values, relations] of [
                  [
                    ORDER,
                    recordId,
                    { name, currency: 'CAD' },
                    { supplier: w.supplier, location: w.main },
                  ],
                  [
                    `${ORDER}_lines`,
                    randomUUID(),
                    {
                      line_number: '1',
                      description: 'Entry',
                      requested: '2',
                      unit: 'EA',
                      unit_rate: '99',
                      amount: '198',
                    },
                    { parent: recordId, product: belt },
                  ],
                ] as const)
                  w.succeeded(
                    await w.world.invoke(`${local}_create`, {
                      recordId: id,
                      legalEntityId: elsewhere,
                      values: Object.fromEntries(
                        Object.entries(values).map(([k, v]) => [
                          field(`${local}_${k}`),
                          v,
                        ]),
                      ),
                      relations: Object.fromEntries(
                        Object.entries(relations).map(([k, v]) => [
                          relation(`${local}_${k}`),
                          v,
                        ]),
                      ),
                    }),
                  );
                return recordId;
              };
              await there('Draft elsewhere');
              const placed = w.table(entity(ORDER));
              const paid = await there('Order elsewhere');
              // Its stage only: this world presses moves in one company.
              await pool.query(
                `UPDATE ${placed.name} SET ${stageColumn(w)} = $2 WHERE record_id = $1`,
                [paid, `${ns}state.${ORDER}_open`],
              );
              const here = await p.open();
              const row = p.row(here, 'BELT');
              assert.equal(
                `${row['On drafts already']}, ${row['To order']}`,
                'None, 2 EA',
                'another company’s draft covers this one’s need',
              );
              const asked = await p.review(here, { [belt]: w.supplier });
              assert.equal(asked.fields[`line_${belt}_price`], '');
              assert.doesNotMatch(asked.text, /99|elsewhere/u);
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
