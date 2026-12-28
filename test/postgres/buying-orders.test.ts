// postgres-suite: postgres-565 (estimate 241 s)
/**
 * BUY-FROM-LIST-1 on PostgreSQL, through the pages: from the ready list "What to
 * order" and its button over the ticked rows (TICK-ACT-1) a person says how many
 * and from whom, reads one draft order for each supplier and confirms. The figures are worked out by hand:
 * to order = minimum (or level) - (usable + on order - promised) - on drafts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { BUYING, EXPECTED, EXPECTED_FIELD } from '../helpers/buying-orders.js';
import {
  withBuyingList,
  buyingPages,
  stageColumn,
  type Page,
} from '../helpers/buying-orders-pages.js';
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
    const buying = { ...BUYING, expected: EXPECTED };
    await withEphemeralPostgres(
      'buying-orders',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          ...withBuyingList(base, buying),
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
          const figures = (page: Page, sku: string) => {
            const row = p.row(page, sku);
            return [
              'To order',
              'Will be there',
              'Usable',
              'On order',
              'Promised',
              'Minimum',
              'Up to',
              'On drafts already',
              'Supplier',
            ].map((label) => row[label]);
          };
          assert.deepEqual(figures(without, 'FILTER'), [
            ...['7 EA', '3 EA', '3 EA', '0 EA', '0 EA', '10 EA'],
            ...['—', '—', 'Supplier A'],
          ]);
          // Four more on order, at 2.50: only three are missing.
          await w.order('Order 2', [
            { item: filter, quantity: '4', rate: '2.5' },
          ]);
          // Five are promised to a job, and nothing of it is here.
          await w.job('Job 1', [[bolt, '5']]);
          const page = await p.open();
          assert.deepEqual(figures(page, 'FILTER').slice(0, 5), [
            ...['3 EA', '7 EA', '3 EA', '4 EA', '0 EA'],
          ]);
          assert.deepEqual(figures(page, 'BOLT'), [
            ...['5 EA', '-5 EA', '0 EA', '0 EA', '5 EA', '—'],
            ...['—', '—', 'Supplier B'],
          ]);
          assert.equal(p.row(page, 'SEAL')['To order'], '20 EA');
          assert.doesNotMatch(page.text, /PLENTY/u);
          const ticked = [filter, bolt, seal];
          const asked = await p.ask(page, ticked);
          assert.equal(asked.status, 200, asked.text.slice(-800));
          // The last supplier, the preferred one, and none.
          assert.equal(asked.fields[`supplier_${filter}`], w.supplier);
          assert.equal(asked.fields[`supplier_${bolt}`], other);
          assert.equal(asked.fields[`supplier_${seal}`], '');

          await t.test('a tick and a supplier are asked for', async () => {
            const none = await p.ask(page, []);
            assert.equal(none.status, 422);
            assert.match(none.text, /Tick the rows first/u);
            const nobody = await p.read(await p.ask(page, [seal]));
            assert.equal(nobody.status, 422);
            assert.match(nobody.text, /Sample SEAL: choose a supplier/u);
            // What was ticked stays ticked, and is asked again.
            assert.equal(nobody.fields[`quantity_${seal}`], '20');
          });

          assert.equal(asked.fields[`quantity_${filter}`], '3');
          assert.equal(asked.fields[`price_${filter}`], '2.5');
          assert.match(
            asked.text,
            /Last CAD 2\.50 on \d{4}-\d\d-\d\d, Order 2/u,
          );
          assert.equal(asked.fields[`price_${bolt}`], '');
          assert.match(asked.text, /No price from this supplier yet/u);
          assert.equal(asked.fields[`currency_${filter}`], 'CAD');
          // There is a place of the last order and none of the others.
          assert.equal(asked.fields.place, '');

          const before = await p.count();
          const refused = await p.read(asked, {
            [`supplier_${seal}`]: w.supplier,
          });
          assert.equal(refused.status, 422);
          assert.match(refused.text, /Sample BOLT: type its currency/u);
          const priceless = await p.read(asked, {
            [`supplier_${seal}`]: w.supplier,
            [`currency_${bolt}`]: 'CAD',
          });
          assert.match(
            priceless.text,
            /Sample BOLT: type the price of one\. No price from this supplier yet/u,
          );
          assert.equal(
            await p.count(),
            before,
            'a refused form made something',
          );

          const typed = {
            [`supplier_${seal}`]: w.supplier,
            [`currency_${bolt}`]: 'CAD',
            [`price_${bolt}`]: '0.335',
            [`price_${seal}`]: '1',
            // The person orders fewer than the level asks for.
            [`quantity_${seal}`]: '12',
          };
          const nowhere = await p.read(asked, typed);
          assert.match(
            nowhere.text,
            /Supplier B: choose where it is to be delivered/u,
          );
          const review = await p.read(asked, { ...typed, place: w.main });
          assert.equal(review.status, 200, review.text.slice(-1200));
          // 7.50 and 12.00 for one supplier; 5 at 0.335 are 1.675, half to even.
          assert.match(review.text, /3 rows, CAD 21\.18/u);
          assert.match(review.text, /Supplier A: CAD 19\.50/u);
          assert.match(review.text, /Supplier B: CAD 1\.68/u);
          // Seven days for the bolts; of the others no lead time is known.
          assert.match(
            review.text,
            new RegExp(
              `Supplier B ${companyDay()}”, to [^.]*, expected on ${companyDay(7)}\\.`,
              'u',
            ),
          );
          assert.doesNotMatch(
            review.text,
            new RegExp(`Supplier A ${companyDay()}”[^.]*expected on`, 'u'),
          );
          assert.match(review.text, /They stay drafts: nothing is sent/u);
          assert.equal(await p.count(), before, 'only looking made something');

          const made = await p.confirm(review);
          assert.equal(made.status, 200, made.text.slice(-1200));
          assert.match(made.text, /Done: 3 rows, CAD 21\.18/u);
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
              const same = await p.confirm(review);
              assert.equal(same.status, 200, same.text.slice(-800));
              assert.match(
                same.text,
                /Done before.*it was done then\. Nothing was done again\./u,
              );
              for (const supplier of ['Supplier A', 'Supplier B'])
                assert.ok(same.text.includes(name(supplier)), same.text);
              assert.equal(
                await p.count(),
                after,
                'a second press ordered twice',
              );
            },
          );

          await t.test('what a draft has is not offered again', async () => {
            const now = await p.open();
            assert.deepEqual(figures(now, 'FILTER').slice(0, 8), [
              ...['0 EA', '7 EA', '3 EA', '4 EA', '0 EA', '10 EA', '—'],
              `3 EA on ${name('Supplier A')}`,
            ]);
            assert.equal(p.box(now, filter), false);
            // Twelve of twenty stand on the draft.
            assert.equal(p.row(now, 'SEAL')['To order'], '8 EA');
            const stale = await p.read(await p.ask(page, [seal]));
            assert.equal(stale.status, 422, 'no supplier was chosen');
          });

          await t.test(
            'a page read before somebody else ordered makes nothing',
            async () => {
              const old = {
                ...review,
                sent: { ...review.sent, tickKey: randomUUID() },
              };
              const late = await p.confirm(old);
              assert.equal(late.status, 422);
              assert.match(
                late.text,
                /Sample FILTER ?: it changed, was done or was taken off/u,
              );
              assert.equal(
                await p.count(),
                after,
                'the same need was ordered twice',
              );
              // Without the bought item no currency is known, so it is asked;
              // a page that is asked again drops what is not missing any more.
              assert.match(late.text, /Sample SEAL: type its currency/u);
              assert.equal(late.fields[`quantity_${filter}`], undefined);
              // The person asked for twelve, and is told that eight are missing.
              const again = await p.read(late, {
                [`currency_${seal}`]: 'CAD',
              });
              assert.match(again.text, /1 row, CAD 12\.00/u);
              assert.match(
                again.text,
                /Sample SEAL: 8 EA has to be ordered now/u,
              );
              assert.equal(await p.count(), after);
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
              assert.deepEqual(figures(now, 'FILTER').slice(0, 8), [
                ...['0 EA', '10 EA', '3 EA', '7 EA', '0 EA', '10 EA'],
                ...['—', '—'],
              ]);
              assert.equal(p.box(now, filter), false);
              // Twelve of twenty are coming: above its minimum of four, so the
              // tick of a page read before is not taken over.
              const gone = await p.ask(page, [seal]);
              assert.equal(gone.status, 422);
              assert.match(gone.text, /Nothing more has to be ordered/u);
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
                `${row['On drafts already']!}, ${row['To order']!}`,
                '—, 2 EA',
                'another company’s draft covers this one’s need',
              );
              const own = await p.read(await p.ask(here, [belt]), {
                [`supplier_${belt}`]: w.supplier,
                [`currency_${belt}`]: 'CAD',
                place: w.main,
              });
              assert.match(own.text, /Sample BELT: type the price of one/u);
              assert.doesNotMatch(own.text, /99|elsewhere/u);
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
