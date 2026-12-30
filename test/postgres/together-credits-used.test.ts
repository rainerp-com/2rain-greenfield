// postgres-suite: postgres-862 (estimate 120 s)
/**
 * TOGETHER-1, slice 2, on PostgreSQL: a credit between two own companies that is
 * used, but on nothing the two share: it is paid back, or used on a bill that is
 * not linked. What is shown and what is said always come to what is right: sales
 * to outsiders of 5,000.00, and no cost. The record types are made in Customize.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { draftCustomerCreditRefund } from '../../packages/customization/src/customer-credit-refund.js';
import { draftSettlement } from '../../packages/customization/src/index.js';
import { formWith } from '../helpers/bill-control-world.js';
import { booksAuthored } from '../helpers/monthly-books-designs.js';
import {
  BERTH,
  BILL,
  BILL_CREDIT,
  CREDIT,
  HARBOUR_COST,
  INVOICE,
  PAYMENT,
  ownBillsDesign,
} from '../helpers/own-company-bills-design.js';
import { today, withOwnBills } from '../helpers/own-company-bills-world.js';
import { ownCompanyBills } from '../../packages/postgres-provider/src/own-company-bills.js';
import { placesType, togetherReport } from '../helpers/together-designs.js';
import { harbour } from '../helpers/together-world.js';

type Json = Record<string, unknown>;
const HOME = 'Default legal entity';
const AWAY = 'Quayside Rentals';
/** A credit to a customer that names no invoice; no code names it. */
const GOODWILL = 'custom_goodwill';
const TIDE_BACK = 'custom_tide_back';
const GOODWILL_BACK = 'custom_goodwill_back';

const design: Json[] = [
  ...ownBillsDesign().changes.map((c) => c.patch as unknown as Json),
  placesType(),
];
const base = design.length;
const adds = (make: (authored: Json) => unknown) => {
  const made = make(booksAuthored(design as never)) as Json | null;
  assert.ok(made);
  design.push(made);
};
const entity = (local: string) => `northstar.app:entity.${local}`;
const paidBack = (
  label: string,
  credit: string,
  prefix: string,
  ours = false,
) =>
  adds((authored) => {
    const made = draftCustomerCreditRefund(authored, label, {
      credit: entity(credit),
      applicationLabel: `${label} use`,
      prefix,
      ...(ours && { supplierPaysBack: true as const }),
    });
    assert.ok(made.status === 'drafted', JSON.stringify(made));
    return made.change;
  });
adds((authored) =>
  draftSettlement(authored, 'Goodwill', {
    target: entity(INVOICE),
    applicationLabel: 'Goodwill use',
    prefix: 'GW',
    creditRole: 'northstar.ledger:role.revenue',
  }),
);
paidBack('Tide back', BILL_CREDIT, 'TB', true);
paidBack('Goodwill back', GOODWILL, 'GB');
const INCOME = togetherReport(design, 'income_together', { label: 'Income' });

test(
  'credits used on nothing the two share',
  { timeout: 900_000 },
  async (t) => {
    await withOwnBills(
      'together-credits-used',
      async (w) => {
        const h = await harbour(w);
        for (const company of [w.shop, w.rental])
          for (const [number, line] of [
            ['1100', 'Owed by customers'],
            ['2000', 'Owed to suppliers'],
            ['4000', 'Sales'],
            ['6000', 'Costs'],
          ] as const)
            await h.place(company, number, line);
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
        const customer = await w.supplier('Quayside');
        const supplier = await w.supplier('Harbour Repairs');
        const outsider = await w.supplier('Skipper');
        await w.nameThem(w.shop, customer, null);
        await w.nameThem(w.rental, null, supplier);

        /** Sales and costs: shown, what is said to be too low, and the text. */
        const read = async () => {
          const { rows, text } = await h.read(INCOME);
          const of = (line: string) =>
            rows
              .filter((row) => row[1] === line && row[2])
              .reduce(
                (sum, row) =>
                  sum + Number(row.at(-1)?.replaceAll(/[ ,A-Z]/gu, '')),
                0,
              );
          const said = (pattern: RegExp) =>
            [...text.matchAll(pattern)].reduce(
              (sum, [, amount]) => sum + Number(amount),
              0,
            );
          const unused = (whose: string, what: string) =>
            said(
              new RegExp(
                `${whose} has ([\\d.]+) CAD of credits (?:to|from) [^,]+, booked from [^,]+, that are used on no (?:bill|invoice) the two companies share: they are not taken out, and ${what} are too low by them`,
                'gu',
              ),
            );
          return {
            text,
            sales: of('Sales'),
            // Costs stand below zero in the report.
            costs: -of('Costs'),
            unused: {
              costs: unused(AWAY, 'costs'),
              sales: unused(HOME, 'sales'),
            },
            credited: {
              sales: said(/so sales are too low by ([\d.]+\d)/gu),
              costs:
                said(/so costs are too low by ([\d.]+\d)/gu) +
                said(
                  /so sales are too low by [\d.]+ and costs by ([\d.]+\d)/gu,
                ),
            },
          };
        };
        /** Shown and said come to what is right, and this much is on no paper. */
        const right = async (
          unused: { costs?: number; sales?: number },
          costs = 0,
        ) => {
          const got = await read();
          const at = got.text.slice(-2500);
          assert.deepEqual(got.unused, { costs: 0, sales: 0, ...unused }, at);
          assert.deepEqual(
            [
              got.sales + got.unused.sales + got.credited.sales,
              got.costs + got.unused.costs + got.credited.costs,
            ],
            [5000, costs],
            at,
          );
          return got;
        };
        /** An invoice of the one, and the bill of it at the other, both booked. */
        const trade = async (amount: string) => {
          const { recordId: invoice } = await w.invoiceTo(customer, [
            { item: 'Work', amount },
          ]);
          const { billId: bill } = w.drafted(
            await w.confirm(invoice, await w.review(invoice)),
          );
          await w.issue(BILL, bill, undefined, w.rental);
          return { invoice, bill };
        };
        const creditsIt = async (invoice: string, amount: string) => {
          const lines = w.table(w.id('entity', `${INVOICE}_lines`));
          const { rows } = await w.pool.query<{ id: string }>(
            `SELECT record_id::text AS id FROM ${lines.name} WHERE ${lines.column(w.id('relation', `${INVOICE}_lines_parent`))}=$1`,
            [invoice],
          );
          await w.paper(CREDIT, w.shop, { customer, invoice }, [
            { item: 'Credited', amount, of: rows[0]!.id },
          ]);
        };
        const books = async (
          type: string,
          at: string,
          party: Readonly<Record<string, string>>,
          amount: string,
        ) =>
          (await w.paper(type, at, party, [{ item: 'Credited', amount }]))
            .recordId;
        const booksCredit = (amount: string) =>
          books(BILL_CREDIT, w.rental, { supplier }, amount);
        /** Money for a credit, on the paper's own page: which one, read, yes. */
        const comesBack = async (
          type: string,
          at: string,
          party: Readonly<Record<string, string>>,
          credit: string,
          amount: string,
        ) => {
          const recordId = randomUUID();
          const own = (local: string) => w.id('field', `${type}_${local}`);
          await w.succeeded(`${type}_create`, {
            recordId,
            legalEntityId: at,
            values: {
              [own('name')]: 'Paid back',
              [own('currency')]: 'CAD',
              [own('document_date')]: today(),
              [own('amount')]: amount,
            },
            relations: Object.fromEntries(
              Object.entries(party).map(([k, v]) => [
                w.id('relation', `${type}_${k}`),
                v,
              ]),
            ),
          });
          const page = w.recordUrl(type, recordId, {}, at);
          const open = await w.visit(page);
          const chosen = await w.visit(
            page,
            formWith(open.html, `${type}_action_issue`),
          );
          const reviewed = await w.visit(page, {
            ...formWith(chosen.html, 'targetIssueSource'),
            targetIssueSource: credit,
            cashAccount: w.accounts.get(`${at} 1010`)!,
          });
          await w.visit(page, formWith(reviewed.html, 'confirmationGrant'));
          const done = (await w.documents(entity(type))).find(
            ({ id }) => id === recordId,
          );
          assert.equal(done?.state, 'settled', reviewed.text.slice(-1500));
        };

        await w.invoiceTo(outsider, [{ item: 'Hull', amount: '5000' }]);
        const first = await trade('1000');
        await w.pays(PAYMENT, { supplier }, w.rental, '1000', first.bill);
        await right({});
        await creditsIt(first.invoice, '400');
        const credit = await booksCredit('400');
        await t.test('a credit on a paid bill waits: said', async () => {
          const { sales, costs } = await right({ costs: 400 });
          assert.deepEqual([sales, costs], [4600, -400]);
        });
        await comesBack(TIDE_BACK, w.rental, { supplier }, credit, '400');
        await t.test('paid back: said as before', async () => {
          const { sales, costs } = await right({ costs: 400 });
          assert.deepEqual([sales, costs], [4600, -400]);
        });

        // Typed by hand, or brought from the old system: it is not linked, and
        // its own 300.00 stand as a cost.
        const typed = await books(BILL, w.rental, { supplier }, '300');
        const second = await trade('1000');
        await right({ costs: 400 }, 300);
        await creditsIt(second.invoice, '250');
        await w.use(
          BILL_CREDIT,
          await booksCredit('250'),
          w.rental,
          '250',
          typed,
        );
        await t.test('used on a bill that is not linked: said', async () => {
          await right({ costs: 650 }, 300);
        });

        await creditsIt(second.invoice, '90');
        const part = await booksCredit('90');
        await w.use(BILL_CREDIT, part, w.rental, '30', second.bill);
        await t.test(
          'used in part on their bill: the rest is said',
          async () => {
            await right({ costs: 710 }, 300);
          },
        );

        const goodwill = await books(GOODWILL, w.shop, { customer }, '150');
        await t.test(
          'a credit of the seller that names no invoice',
          async () => {
            const { sales } = await right({ costs: 710, sales: 150 }, 300);
            assert.equal(sales, 5000 - 400 - 250 - 90 - 150);
          },
        );
        await comesBack(GOODWILL_BACK, w.shop, { customer }, goodwill, '60');
        await t.test('60.00 of it paid out: said as before', async () => {
          await right({ costs: 710, sales: 150 }, 300);
        });
        await w.use(GOODWILL, goodwill, w.shop, '90', second.invoice);
        await t.test('90.00 used on their invoice: that is on it', async () => {
          await right({ costs: 710, sales: 60 }, 300);
        });

        await t.test(
          'the naming ended: its credits are still said',
          async () => {
            await w.nameThem(w.rental, null, null);
            await right({ costs: 710, sales: 60 }, 300);
            await w.nameThem(w.rental, null, supplier);
            await right({ costs: 710, sales: 60 }, 300);
          },
        );

        await t.test(
          'a kind whose design is gone is left out alone',
          async (t) => {
            const own = w.app.runtime.ownCompanyBills;
            const { queryGateway } = w.app.runtime;
            const { readBetween } = own;
            const seen: unknown[] = [];
            own.readBetween = async (view, companies) => {
              const { operation } = view.projections;
              const payload = operation.payload as { operations: unknown[] };
              const without = Object.create(view, {
                projections: {
                  value: {
                    ...view.projections,
                    operation: {
                      ...operation,
                      payload: {
                        ...payload,
                        operations: payload.operations.filter(
                          (one) =>
                            (
                              one as {
                                openItem?: { item?: { entityId?: string } };
                              }
                            ).openItem?.item?.entityId !== entity(HARBOUR_COST),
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
                    queryGateway.authorizeWholeTypes(
                      view as never,
                      lists,
                      company,
                    ),
                },
                {} as never,
                {} as never,
              ).readBetween(without, companies);
              seen.push(answer.gone, answer.unread);
              return answer;
            };
            try {
              const { text } = await right({ costs: 710, sales: 60 }, 300);
              assert.match(
                text,
                /Papers of the kind “Berth charge” .* can no longer be read/u,
              );
              assert.deepEqual(seen, [['Berth charge'], []]);
              await t.test(
                'its name is told to nobody who may not read it',
                () =>
                  w.without(
                    `northstar.app:permission.${BERTH}_read`,
                    async () => {
                      const { text } = await right(
                        { costs: 710, sales: 60 },
                        300,
                      );
                      assert.match(
                        text,
                        /Papers of a kind that these companies/u,
                      );
                      assert.doesNotMatch(text, /Berth/u);
                    },
                  ),
              );
            } finally {
              own.readBetween = readBetween;
            }
          },
        );

        await t.test('no word of it without the right to a use', () =>
          w.without(
            `northstar.app:permission.${BILL_CREDIT}_use_read`,
            async () => {
              const { text } = await read();
              assert.match(text, /could not be read whole/u);
              assert.doesNotMatch(text, /used on no|710\.00/u);
            },
          ),
        );
      },
      [...design.slice(base - 1), INCOME],
    );
  },
);
