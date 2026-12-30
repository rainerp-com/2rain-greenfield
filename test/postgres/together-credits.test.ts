// postgres-suite: postgres-862 (estimate 150 s)
/**
 * TOGETHER-1, slice 2, on PostgreSQL: what one company credits another, and
 * goods it takes back, through the app's own actions. Sales to outsiders of
 * 5,000.00 stay 5,000.00 whatever goes to and fro between the two, goods bought
 * for 600.00 stand in stock for 600.00, and what is not known is said with its
 * amount, in the next year too. The record types are made in Customize here.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BILL,
  BILL_CREDIT,
  CREDIT,
  INVOICE,
  ownBillsDesign,
} from '../helpers/own-company-bills-design.js';
import { today, withOwnBills } from '../helpers/own-company-bills-world.js';
import { ownCompanyBills } from '../../packages/postgres-provider/src/own-company-bills.js';
import { placesType, togetherReport } from '../helpers/together-designs.js';
import {
  goodsBooks,
  goodsDesign,
  goodsGoBack,
} from '../helpers/together-goods-world.js';
import { harbour } from '../helpers/together-world.js';

type Json = Record<string, unknown>;
const HOME = 'Default legal entity';
const AWAY = 'Quayside Rentals';
const before = [
  ...ownBillsDesign().changes.map((c) => c.patch as unknown as Json),
  placesType(),
];
const more = goodsDesign(before);
const design = [...before, ...more];
const BACK = goodsGoBack(design);
const REPORTS = [
  ['income_together', 'Income'],
  ['balance_together', 'Balance'],
  ['differs_together', 'Differs'],
].map(([ready, label]) => togetherReport(design, ready!, { label: label! }));
const [INCOME, BALANCE, DIFFERS] = REPORTS as [Json, Json, Json];
const HELD = 'Gain between own companies still in the goods';

test('credits between companies as one', { timeout: 900_000 }, async (t) => {
  await withOwnBills(
    'together-credits',
    async (w) => {
      const h = await harbour(w);
      await w.asOwner(
        'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,false)',
        [
          w.rental,
          w.accounts.get(`${w.rental} 4500`),
          '4500',
          'northstar.ledger:role.revenue',
          'Quay fees',
        ],
      );
      const g = await goodsBooks(w, [w.shop, w.rental], { goBack: true });
      for (const company of [w.shop, w.rental])
        for (const [number, line] of [
          ['1100', 'Owed by customers'],
          ['1200', 'Goods'],
          ['2000', 'Owed to suppliers'],
          ['2100', 'Arrived, not billed'],
          ['4000', 'Sales'],
          ['5000', 'Cost of goods'],
          ['6000', 'Costs'],
        ] as const)
          await h.place(company, number, line);
      const customer = await w.supplier('Quayside');
      const supplier = await w.supplier('Harbour Repairs');
      const mill = await w.supplier('Mill');
      const outsider = await w.supplier('Skipper');
      await w.nameThem(w.shop, customer, null);
      await w.nameThem(w.rental, null, supplier);

      const NEXT = {
        from: `${String(Number(today().slice(0, 4)) + 1)}-01-01`,
        through: `${String(Number(today().slice(0, 4)) + 1)}-01-31`,
      };
      const amounts = async (report: Json, time?: typeof NEXT) => {
        const page = await h.read(report, time);
        const lines = new Map<string, number>();
        for (const row of page.rows)
          if (row[2])
            lines.set(
              row[1]!,
              (lines.get(row[1]!) ?? 0) +
                Number(row.at(-1)?.replaceAll(/[ ,A-Z]/gu, '')),
            );
        return { ...page, of: (line: string) => lines.get(line) ?? 0 };
      };
      /** Both statements whole: sales, costs, result, stock, and its end. */
      const table = async () => {
        const income = await amounts(INCOME);
        const balance = await amounts(BALANCE);
        assert.equal(balance.rows.at(-1)?.at(-1), '0.00 CAD');
        return {
          sales: income.of('Sales'),
          costs: income.of('Costs') + income.of('Cost of goods'),
          result: income.rows.at(-1)?.at(-1),
          stock: balance.of('Goods'),
          text: income.text,
        };
      };
      const booked = async (invoice: string) => {
        const made = w.drafted(
          await w.confirm(invoice, await w.review(invoice)),
        );
        await w.issue(BILL, made.billId, undefined, w.rental);
        return made.billId;
      };
      const credits = async (invoice: string, amount: string) => {
        const [line] = await g.linesOf(`${INVOICE}_lines`, 'parent', invoice);
        await w.paper(CREDIT, w.shop, { customer, invoice }, [
          { item: 'Credited', amount, of: line! },
        ]);
      };
      const takesOff = async (bill: string, amount: string) => {
        const { recordId } = await w.paper(
          BILL_CREDIT,
          w.rental,
          { supplier },
          [{ item: 'Credited', amount }],
        );
        await w.use(BILL_CREDIT, recordId, w.rental, amount, bill);
      };

      await w.invoiceTo(outsider, [{ item: 'Hull', amount: '5000' }]);
      const nothing = {
        sales: 5000,
        costs: 0,
        result: '5,000.00 CAD',
        stock: 0,
      };
      const is = async (expected: Partial<typeof nothing> = {}) => {
        const { text, ...got } = await table();
        assert.deepEqual(got, { ...nothing, ...expected }, text.slice(-1500));
        return text;
      };

      const work = await w.invoiceTo(customer, [
        { item: 'Work', amount: '1000' },
      ]);
      const workBill = await booked(work.recordId);
      await is();
      await credits(work.recordId, '1000');
      await t.test(
        'work credited on one side: named with 1,000.00',
        async () => {
          const text = await is({ sales: 4000, result: '4,000.00 CAD' });
          assert.match(
            text,
            new RegExp(
              `On INV-\\d+, ${HOME} credited ${AWAY} 1000\\.00 CAD from .*, and ${AWAY} took 0\\.00 off its bill: these credits are not taken out`,
              'u',
            ),
          );
          const { rows } = await h.read(DIFFERS);
          assert.ok(
            rows.some((row) =>
              /A credit is not taken out.*1,000\.00 CAD/u.test(row.join(' ')),
            ),
            JSON.stringify(rows),
          );
        },
      );
      await takesOff(workBill, '1000');
      await t.test('credited on both sides: sales are 5,000.00', async () => {
        assert.doesNotMatch(await is(), /these credits are not taken out/u);
      });

      const rope = await g.item('Rope');
      await g.arrive(w.shop, mill, rope, '10', '60');
      const sold = async () => {
        const order = await g.sell(w.shop, customer, rope, '10', '100');
        const invoice = await g.bill(w.shop, order);
        const bill = await booked(invoice);
        const arrival = await g.arrive(w.rental, supplier, rope, '10', '0');
        await g.addToStock(w.rental, bill, '1000', arrival);
        return { order, invoice, bill, arrival };
      };
      const first = await sold();
      await is({ stock: 600 });
      await g.comesHome(w.shop, first.order, '4');
      await g.sendBack(w.rental, first.arrival, '4');
      await credits(first.invoice, '400');
      await t.test(
        'four of ten sent back, and 400.00 credited here',
        async () => {
          const text = await is({
            sales: 4600,
            result: '4,600.00 CAD',
            stock: 600,
          });
          assert.match(text, /credited Quayside Rentals 400\.00 CAD from/u);
        },
      );
      await takesOff(first.bill, '400');
      await t.test('and there: stock 600.00, and no result of it', async () => {
        const text = await is({ stock: 600 });
        assert.doesNotMatch(text, /these credits are not taken out/u);
        assert.match(text, /goods that had cost 240\.00 CAD went back/u);
        assert.equal((await amounts(BALANCE)).of(HELD), 640);
      });

      await t.test('who is kept to a part is told no number', async (t) => {
        const own = w.app.runtime.ownCompanyBills;
        const { queryGateway } = w.app.runtime;
        const saysNothing = async (sales = 5600) => {
          const income = await amounts(INCOME);
          const { text, rows } = await h.read(DIFFERS);
          for (const said of [income.text, text, JSON.stringify(rows)])
            assert.doesNotMatch(
              said,
              /INV-|240\.00|credited Quayside|not open for the same/u,
            );
          assert.match(income.text, /could not be read whole/u);
          assert.equal(income.of('Sales'), sales);
          assert.equal((await amounts(BALANCE)).of('Goods'), 240 + 1000);
        };
        await t.test('no right to credits', () =>
          w.without(`northstar.app:permission.${CREDIT}_read`, () =>
            saysNothing(),
          ),
        );
        // Customize lets nobody make these two with such invoices today; the
        // gateways answer them all the same, so the answers are given here.
        await t.test('only their own invoices', async () => {
          const whole = queryGateway.authorizeWholeTypes.bind(queryGateway);
          queryGateway.authorizeWholeTypes = (view, lists, company) =>
            lists.some(({ entityId }) => entityId === w.id('entity', INVOICE))
              ? Promise.resolve(null)
              : whole(view, lists, company);
          try {
            await saysNothing();
          } finally {
            Reflect.deleteProperty(queryGateway, 'authorizeWholeTypes');
          }
        });
        /** A role that does not see one field, and this person holds no other. */
        const without = async (
          type: string,
          fieldId: string,
          check: () => Promise<void>,
        ) => {
          const { readBetween } = own;
          own.readBetween = async (view, companies) => {
            const { query } = view.projections;
            const payload = query.payload as { queries: unknown[] };
            const kept = Object.create(view, {
              projections: {
                value: {
                  ...view.projections,
                  query: {
                    ...query,
                    payload: {
                      ...payload,
                      // Which roles read the type is not known: all are kept.
                      queries: payload.queries.filter(
                        (one) =>
                          (one as { sourceEntityId?: string })
                            .sourceEntityId !== w.id('entity', type),
                      ),
                      roleReads: [
                        {
                          roleKey: 'quay-clerk',
                          entityId: w.id('entity', type),
                          hiddenFieldIds: [fieldId],
                          own: null,
                        },
                      ],
                    },
                  },
                },
              },
            }) as typeof view;
            return ownCompanyBills(
              w.pool,
              {} as never,
              {
                authorizeWholeTypes: (_, lists, company) =>
                  queryGateway.authorizeWholeTypes(
                    view as never,
                    lists,
                    company,
                  ),
              },
              {} as never,
              {} as never,
            ).readBetween(kept, companies);
          };
          try {
            await check();
          } finally {
            own.readBetween = readBetween;
          }
        };
        await t.test('the total of an invoice is hidden', () =>
          without(INVOICE, w.id('field', `${INVOICE}_total`), () =>
            saysNothing(),
          ),
        );
        await t.test('what a piece cost is hidden: no cost is told', () =>
          without(
            'custom_goods_receipts_lines',
            w.id('field', 'custom_goods_receipts_lines_unit_cost'),
            async () => {
              const { text, of } = await amounts(INCOME);
              assert.match(text, /what the goods cost may not be read/u);
              assert.doesNotMatch(text, /240\.00/u);
              // The credits are the same on both sides, and out.
              assert.equal(of('Sales'), 6000);
            },
          ),
        );
      });

      const twine = await g.item('Twine');
      await g.arrive(w.shop, mill, twine, '10', '60');
      const order = await g.sell(w.shop, customer, twine, '10', '100');
      const invoice = await g.bill(w.shop, order);
      const bill = await booked(invoice);
      const arrival = await g.arrive(w.rental, supplier, twine, '10', '0');
      await g.addToStock(w.rental, bill, '1000', arrival);
      await is({ stock: 1200 });
      await t.test('all of it goes back, its added cost first', async () => {
        await g.undoCost(w.rental, bill);
        await g.sendBack(w.rental, arrival, '10');
        await g.comesHome(w.shop, order, '10');
        await credits(invoice, '1000');
        await takesOff(bill, '1000');
        const text = await is({ stock: 1200 });
        assert.doesNotMatch(text, /not taken out|stays an income/u);
      });

      await t.test('billed by hand: said in the next year too', async () => {
        const paint = await g.item('Paint');
        await g.arrive(w.shop, mill, paint, '10', '60');
        await g.sell(w.shop, customer, paint, '10', '100');
        const typed = await w.invoiceTo(customer, [
          { item: 'Paint', amount: '1000' },
        ]);
        const made = await booked(typed.recordId);
        const came = await g.arrive(w.rental, supplier, paint, '10', '0');
        const said =
          /On (\S+) the goods of 1 invoice between own companies \(INV-\d+\) may still be in stock for the 1000\.00 CAD/u;
        assert.doesNotMatch((await amounts(BALANCE, NEXT)).text, said);
        await g.addToStock(w.rental, made, '1000', came);
        const { text, of, rows } = await amounts(BALANCE, NEXT);
        assert.equal(said.exec(text)?.[1], NEXT.through, text.slice(-2500));
        // 1,200.00 that is right, and 1,000.00 where 600.00 would be.
        assert.equal(of('Goods'), 2200);
        assert.equal(rows.at(-1)?.at(-1), '0.00 CAD');
        const differs = (await h.read(DIFFERS, NEXT)).rows;
        assert.ok(
          differs.some((row) =>
            /Its goods stand in stock with a gain.*1,000\.00 CAD/u.test(
              row.join(' '),
            ),
          ),
          JSON.stringify(differs),
        );
      });
    },
    [placesType(), ...more, ...BACK, INCOME, BALANCE, DIFFERS],
  );
});
