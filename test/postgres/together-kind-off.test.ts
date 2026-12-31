// postgres-suite: postgres-863 (estimate 408 s)
/**
 * TOGETHER-1, slice 2, on PostgreSQL: a company takes off in Customize that its
 * invoices become bills in its other companies. The papers made before stay, so
 * a report over the same time says the same before and after: sales to outsiders
 * of 5,000.00, no cost, and goods for the 600.00 they were bought for. Also when
 * the same invoices become another type of bill since. An invoice of 1,000.00 to
 * a third company, which has no bill of any kind, stays in the sales and is named
 * before and after: sales of 6,000.00. The types of papers are
 * made in Customize; the change is saved, approved and made live as an owner does.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { ownCompanyBills } from '../../packages/postgres-provider/src/own-company-bills.js';
import {
  becomesBill,
  BERTH,
  BILL,
  BILL_CREDIT,
  CREDIT,
  HARBOUR_COST,
  INVOICE,
  ownBillsDesign,
} from '../helpers/own-company-bills-design.js';
import { withOwnBills } from '../helpers/own-company-bills-world.js';
import { placesType, togetherReport } from '../helpers/together-designs.js';
import { goodsBooks, goodsDesign } from '../helpers/together-goods-world.js';
import { harbour } from '../helpers/together-world.js';

type Json = Record<string, unknown>;
const HOME = 'Default legal entity';
const AWAY = 'Quayside Rentals';
const SLUG = 'together-kind-off';
const before = [
  ...ownBillsDesign().changes.map((c) => c.patch as unknown as Json),
  placesType(),
];
const more = goodsDesign(before);
const design = [...before, ...more];
const [INCOME, BALANCE] = [
  togetherReport(design, 'income_together', { label: 'Income' }),
  togetherReport(design, 'balance_together', { label: 'Balance' }),
] as const;
/** The same invoices, and another type of bill. */
const becomesHarbourCost = {
  ...becomesBill(true, [
    `northstar.app:field.${INVOICE}_lines_item northstar.app:field.${HARBOUR_COST}_lines_item`,
  ]),
  bill: `northstar.app:entity.${HARBOUR_COST}`,
};

test('a kind of papers taken off', { timeout: 900_000 }, async (t) => {
  await withOwnBills(
    SLUG,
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
      const g = await goodsBooks(w, [w.shop, w.rental]);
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
      const isle = await w.supplier('Isle');
      const outsider = await w.supplier('Skipper');
      const mill = await w.supplier('Mill');
      await w.nameThem(w.shop, customer, null);
      await w.nameThem(w.rental, null, supplier);
      await w.nameThem(w.shop, isle, null, h.isle);
      await h.place(h.isle, '1100', 'Owed by customers');

      /** Both statements, as a person reads them. */
      const read = async () => {
        const [income, balance] = [await h.read(INCOME), await h.read(BALANCE)];
        const of = (line: string) =>
          [...income.rows, ...balance.rows]
            .filter((row) => row[1] === line && row[2])
            .reduce(
              (sum, row) =>
                sum + Number(row.at(-1)?.replaceAll(/[ ,A-Z]/gu, '')),
              0,
            );
        return {
          sales: of('Sales'),
          costs: of('Costs') + of('Cost of goods') || 0,
          stock: of('Goods'),
          gain: of('Gain between own companies still in the goods'),
          end: balance.rows.at(-1)?.at(-1),
          income: income.rows,
          text: `${income.text}\n${balance.text}`,
        };
      };
      const RIGHT = {
        sales: 5000,
        costs: 0,
        stock: 600,
        gain: 400,
        end: '0.00 CAD',
      };
      const is = async (changed: Partial<typeof RIGHT> = {}) => {
        const { income, text, ...figures } = await read();
        assert.deepEqual(figures, { ...RIGHT, ...changed }, text.slice(-3000));
        return { income, text };
      };
      /** An invoice and the bill of it over there, both booked. */
      const booked = async (invoice: string, type = INVOICE, bill = BILL) => {
        const { billId } = w.drafted(
          await w.confirm(
            invoice,
            await w.review(invoice, w.shop, type),
            w.shop,
            type,
          ),
        );
        await w.issue(bill, billId, undefined, w.rental);
        return billId;
      };
      const opened = await openCustomizeService({
        compiledApplication: w.compiledApplication,
        databaseUrl: w.world.databaseUrl,
        tenantSlug: SLUG,
      });
      t.after(() => opened.close());
      /** Saved, approved and live, as an owner does it. */
      const publish = async (change: object) => {
        const { service } = opened;
        const drafted = await service.draft(change as never, 'visualBuilder');
        assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        await service.approve(drafted.patchId);
        const live = await service.activate(drafted.patchId);
        assert.equal(live.status, 'activated', JSON.stringify(live));
      };

      /** Asked by a person, or of a design, that is another one than today's. */
      const askedAs = async (
        {
          undeclared = false,
          lost,
          refused,
        }: {
          /** No invoice becomes a bill any more. */
          readonly undeclared?: boolean;
          /** A type that nobody can read as a paper any more. */
          readonly lost?: string;
          /** A type this person may not read in one company. */
          readonly refused?: { readonly type: string; readonly at: string };
        },
        check: (seen: unknown[]) => Promise<void>,
      ) => {
        const own = w.app.runtime.ownCompanyBills;
        const { queryGateway } = w.app.runtime;
        const { readBetween } = own;
        const seen: unknown[] = [];
        own.readBetween = async (view, companies, links) => {
          const { operation, surface } = view.projections;
          const payload = operation.payload as {
            operations: { openItem?: { item?: { entityId?: string } } }[];
          };
          const changed = Object.create(view, {
            projections: {
              value: {
                ...view.projections,
                surface: undeclared
                  ? {
                      ...surface,
                      payload: {
                        ...(surface.payload as Json),
                        ownCompanyBills: [],
                      },
                    }
                  : surface,
                operation: {
                  ...operation,
                  payload: {
                    ...payload,
                    operations: payload.operations.filter(
                      (one) =>
                        !lost ||
                        one.openItem?.item?.entityId !== w.id('entity', lost),
                    ),
                  },
                },
              },
            },
          }) as typeof view;
          const answer = await ownCompanyBills(
            w.pool,
            {} as never,
            {
              authorizeWholeTypes: (_, lists, company) =>
                refused?.at === company &&
                lists.some(
                  ({ entityId }) => entityId === w.id('entity', refused.type),
                )
                  ? Promise.resolve(null as never)
                  : queryGateway.authorizeWholeTypes(
                      view as never,
                      lists,
                      company,
                    ),
            },
            {} as never,
            {} as never,
          ).readBetween(changed, companies, links);
          seen.push([...answer.gone].sort(), answer.unread);
          return answer;
        };
        try {
          await check(seen);
        } finally {
          own.readBetween = readBetween;
        }
      };

      await w.invoiceTo(outsider, [{ item: 'Hull', amount: '5000' }]);
      await w.invoiceTo(isle, [{ item: 'Mooring', amount: '1000' }]);
      const TO_ISLE =
        /billed Isle Nobody Names 1000\.00 CAD with INV-\d+, and no bill/gu;
      const NO_KIND =
        /No kind of invoice becomes a bill in another company now/gu;
      await t.test('no kind at all, and no link: that is said', async () => {
        const told = await read();
        assert.equal(told.sales, 6000);
        assert.equal(
          told.text.match(TO_ISLE)?.length,
          2,
          told.text.slice(-3000),
        );
        assert.doesNotMatch(told.text, NO_KIND);
        await askedAs({ undeclared: true }, async () => {
          const { sales, text } = await read();
          assert.equal(sales, 6000);
          assert.equal(text.match(NO_KIND)?.length, 2, text.slice(-3000));
          assert.doesNotMatch(text, TO_ISLE);
        });
      });
      // Work for 1,000.00, of which 100.00 is credited on both sides.
      const work = await w.invoiceTo(customer, [
        { item: 'Work', amount: '1000' },
      ]);
      const workBill = await booked(work.recordId);
      await w.paper(CREDIT, w.shop, { customer, invoice: work.recordId }, [
        { item: 'Credited', amount: '100', of: work.lineIds[0]! },
      ]);
      const { recordId: credit } = await w.paper(
        BILL_CREDIT,
        w.rental,
        { supplier },
        [{ item: 'Credited', amount: '100' }],
      );
      await w.use(BILL_CREDIT, credit, w.rental, '100', workBill, BILL);
      // Goods for 600.00, billed for 1,000.00, all of them on the other shelf.
      const rope = await g.item('Rope');
      await g.arrive(w.shop, mill, rope, '10', '60');
      const sold = await g.bill(
        w.shop,
        await g.sell(w.shop, customer, rope, '10', '100'),
      );
      const goodsBill = await booked(sold);
      const arrival = await g.arrive(w.rental, supplier, rope, '10', '0');
      await g.addToStock(w.rental, goodsBill, '1000', arrival);
      // One whose bill was voided there, and one that has none.
      const again = await w.invoiceTo(customer, [
        { item: 'Paint', amount: '300' },
      ]);
      await w.press(BILL, await booked(again.recordId), 'action_void');
      await w.invoiceTo(customer, [{ item: 'Water', amount: '70' }]);
      const open = { sales: 6370 };
      const NO_BILL =
        /billed [^.]* (?:300|70)\.00 CAD with INV-\d+, and no bill/gu;
      const was = await is(open);
      assert.equal(was.text.match(NO_BILL)?.length, 4, was.text.slice(-3000));

      await publish(becomesBill(false));
      await t.test('the same time reads the same', async () => {
        assert.equal(await w.offer(again.recordId), null, 'it is still on');
        const now = await is(open);
        assert.deepEqual(now.income, was.income);
        // What is owed goes by what is declared today (0385), and is said; every
        // other sentence is the same to the letter.
        const owed = `What ${AWAY} owes ${HOME} by invoice could not be read whole, so nothing of it is taken out. `;
        const differed = new RegExp(
          `${HOME} has 2270\\.00 CAD of invoices open at ${AWAY}, [^:]*: 370\\.00 differs on \\S+ `,
          'u',
        );
        const said = (text: string, sentence: RegExp | string) =>
          (text.match(/Books closed through[^]*?cannot be told\./gu) ?? []).map(
            (one) => {
              const rest = one.replace(sentence, '');
              assert.notEqual(rest, one, one);
              return rest;
            },
          );
        assert.equal(said(was.text, differed).length, 2);
        assert.deepEqual(said(now.text, owed), said(was.text, differed));
      });
      await t.test('an invoice to a third company is still named', async () => {
        const { text } = await is(open);
        assert.equal(text.match(TO_ISLE)?.length, 2, text.slice(-3000));
        assert.doesNotMatch(text, NO_KIND);
      });
      await t.test('not to who may not read bills there: the rest stays', () =>
        askedAs({ refused: { type: BILL, at: h.isle } }, async (seen) => {
          const { text } = await is(open);
          assert.doesNotMatch(text, TO_ISLE);
          assert.deepEqual(seen, [[], [], [], []]);
        }),
      );
      for (const type of [INVOICE, BILL, BILL_CREDIT])
        await t.test(`without the right to it, no word of it: ${type}`, () =>
          w.without(`northstar.app:permission.${type}_read`, async () => {
            const { sales, text } = await read();
            assert.equal(sales, 8270);
            assert.match(text, /could not be read whole/u);
            assert.doesNotMatch(
              text,
              /INV-|Office|1,?000\.00 CAD (?:of|with)|100\.00 CAD (?:of|with)/u,
            );
          }),
        );

      await publish(becomesHarbourCost);
      await t.test('another type of bill since: still the same', async () => {
        const now = await is(open);
        assert.deepEqual(now.income, was.income);
        // Two kinds of the same invoices, and each invoice is named once.
        assert.equal(now.text.match(NO_BILL)?.length, 4);
      });
      await t.test('bills of both types stand beside each other', async () => {
        await booked(again.recordId, INVOICE, HARBOUR_COST);
        const next = await w.invoiceTo(customer, [
          { item: 'Work', amount: '200' },
        ]);
        await booked(next.recordId, INVOICE, HARBOUR_COST);
        const { text } = await is({ sales: 6070 });
        assert.equal(text.match(NO_BILL)?.length, 2);
      });

      /** Asked as if nobody could read any more what a berth cost there, and
       * berths were not declared any more, only linked. */
      const berthsGone = (check: (seen: unknown[]) => Promise<void>) =>
        askedAs({ undeclared: true, lost: HARBOUR_COST }, check);
      const berth = await w.paper(BERTH, w.shop, { customer }, [
        { item: 'Berth 4', amount: '96' },
      ]);
      await booked(berth.recordId, BERTH, HARBOUR_COST);
      await t.test('a type nobody can read: said by its name', () =>
        berthsGone(async (seen) => {
          const { sales, text } = await read();
          // What was billed with it counts: 96.00, 300.00 and 200.00.
          assert.equal(sales, 6000 + 70 + 96 + 300 + 200, text.slice(-3000));
          assert.match(
            text,
            /Papers of the kind “Berth charge” .* can no longer be read/u,
          );
          assert.equal(seen.length, 4);
          assert.deepEqual(seen[1], []);
          assert.ok((seen[0] as string[]).includes('Berth charge'));
        }),
      );
      for (const type of [BERTH, HARBOUR_COST])
        await t.test(`not to who may not read both: ${type}`, () =>
          berthsGone((seen) =>
            w.without(`northstar.app:permission.${type}_read`, async () => {
              const { text } = await read();
              assert.match(text, /could not be read whole/u);
              assert.doesNotMatch(text, /Berth|\b96\.00/u);
              assert.deepEqual(seen[1], [[w.shop, w.rental]]);
            }),
          ),
        );
    },
    [placesType(), ...more, INCOME, BALANCE],
  );
});
