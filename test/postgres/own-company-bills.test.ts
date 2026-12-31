// postgres-suite: postgres-788 (estimate 120 s)
/**
 * INTERCO-BILL-1 on PostgreSQL, the engine as an action of the blocks asks it: a
 * repair shop bills the rental company of the same owner 314.00 (labour 200.00,
 * parts 114.00). A person says who is who, reads the bill, says yes once, and one
 * draft stands in the other company. Whoever may not do both is told nothing. The
 * same on a pair of types a company made up, which no code names.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BERTH,
  BILL,
  HARBOUR_COST,
  INVOICE,
  today,
  withOwnBills,
} from '../helpers/own-company-bills-world.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';

test(
  'INTERCO-BILL-1: an invoice to one of our own companies becomes its draft bill, once',
  { timeout: 900_000 },
  async (t) =>
    withOwnBills('own-company-bills', async (w) => {
      const customer = await w.supplier('Quayside');
      const stranger = await w.supplier('Birch and Sons');
      const supplier = await w.supplier('Harbour Repairs');
      const first = await w.invoiceTo(customer);
      const nothing = async (recordId: string, why: string) => {
        assert.equal(await w.offer(recordId), null, why);
        assert.equal((await w.review(recordId)).press, null, why);
      };

      await t.test('nobody was named: nothing is said', () =>
        nothing(first.recordId, 'a company was guessed from a name'),
      );

      await t.test('a person says who the customer is', async () => {
        const read = await w.companies(w.shop);
        assert.deepEqual(read, {
          entities: {
            customer: [w.id('entity', 'party')],
            supplier: [w.id('entity', 'party')],
          },
          others: [{ company: w.rental, named: [] }],
        });
        assert.equal(await w.nameThem(w.shop, customer, null), 1);
        assert.deepEqual((await w.companies(w.shop))!.others[0]!.named, [
          {
            side: 'customer',
            entity: w.id('entity', 'party'),
            record: customer,
          },
        ]);
        assert.equal(await w.nameThem(w.shop, customer, null), 0);
      });

      await t.test(
        'without the supplier over there it is refused in words',
        async () => {
          assert.deepEqual(await w.offer(first.recordId), {
            buyer: w.rental,
            stands: false,
            issued: true,
          });
          assert.match(
            w.refusal((await w.review(first.recordId)).press),
            /Nobody has said yet which supplier in Quayside Rentals stands for this company/u,
          );
          assert.equal(await w.nameThem(w.rental, null, supplier), 1);
        },
      );

      const read = await w.review(first.recordId);
      await t.test('what is read is the bill, and makes nothing', async () => {
        const draft = w.drafted(read.press);
        assert.equal(read.press!.status, 'ready');
        assert.equal(draft.buyer, w.rental);
        assert.equal(draft.supplier, supplier);
        assert.equal(draft.date, today());
        assert.equal(draft.currency, 'CAD');
        assert.equal(Number(draft.total), 314);
        assert.deepEqual(
          draft.lines.map((line) => [
            Number(line.amount),
            Object.fromEntries(line.cells.map((c) => [c.label, c.value])),
          ]),
          [
            [200, { Item: 'Labour', 'Approved at once': '100' }],
            [114, { Item: 'Parts', 'Approved at once': '57' }],
          ],
        );
        assert.deepEqual(await w.bills(), [], 'reading alone made a bill');
      });

      await t.test('one yes makes one draft, and posts nothing', async () => {
        const entries = await w.entries();
        const done = await w.confirm(first.recordId, read);
        assert.equal(done?.status, 'made');
        const [bill, ...more] = await w.bills();
        assert.equal(more.length, 0);
        assert.deepEqual(bill!.lines, ['Labour 200.00', 'Parts 114.00']);
        assert.equal(bill!.supplier, supplier);
        assert.equal(bill!.state, 'draft');
        assert.equal(bill!.date, today());
        assert.equal(await w.entries(), entries, 'something was posted');
        // The same answer, asked with either paper.
        for (const both of [
          await w.papers(INVOICE, first.recordId, w.shop),
          await w.papers(BILL, bill!.id, w.rental),
        ]) {
          assert.equal(both!.papers.invoice.number, bill!.name);
          assert.equal(both!.papers.invoice.state, 'issued');
          assert.equal(both!.papers.bill.state, 'draft');
          assert.equal(Number(both!.papers.bill.total), 314);
          assert.equal(both!.bill.recordId, bill!.id);
          assert.deepEqual(w.told(both), [], 'the two match');
        }
        assert.equal((await w.offer(first.recordId))!.stands, true);
      });

      await t.test('the same yes again, and a second one: told', async () => {
        const [bill] = await w.bills();
        assert.deepEqual(await w.confirm(first.recordId, read), {
          status: 'already',
          bill: bill!.id,
          billEntity: w.id('entity', BILL),
          buyer: w.rental,
          over: false,
        });
        assert.match(
          w.refusal((await w.review(first.recordId)).press),
          /has its bill in Quayside Rentals already/u,
        );
        assert.equal((await w.bills()).length, 1);
      });

      await t.test('two people at one moment make one bill', async () => {
        const next = await w.invoiceTo(customer, [
          { item: 'Labour', amount: '80.5' },
        ]);
        const forms = [
          await w.review(next.recordId),
          await w.review(next.recordId),
        ];
        const answers = await Promise.all(
          forms.map((form) => w.confirm(next.recordId, form)),
        );
        assert.deepEqual(
          (await w.bills()).map((b) => b.lines),
          [['Labour 200.00', 'Parts 114.00'], ['Labour 80.50']],
          'one invoice was billed twice',
        );
        assert.deepEqual(
          answers.map((a) => a?.status).sort(),
          ['made', 'stopped'],
          JSON.stringify(answers),
        );
      });

      await t.test('a yes to something else makes nothing', async () => {
        const count = (await w.bills()).length;
        const next = await w.invoiceTo(customer);
        const form = await w.review(next.recordId);
        const other = await w.confirm(
          next.recordId,
          form,
          w.shop,
          INVOICE,
          'a'.repeat(64),
        );
        assert.deepEqual(other, { status: 'changed' });
        // The supplier named there is another one now.
        await w.nameThem(w.rental, null, stranger);
        assert.deepEqual(await w.confirm(next.recordId, form), {
          status: 'changed',
        });
        assert.equal((await w.bills()).length, count, 'made what nobody read');
        await w.nameThem(w.rental, null, supplier);
      });

      await t.test(
        'refused in words: a draft, tax, another currency',
        async () => {
          const count = (await w.bills()).length;
          const said = async (recordId: string, words: RegExp) => {
            assert.match(w.refusal((await w.review(recordId)).press), words);
            assert.equal((await w.bills()).length, count);
          };
          const draft = await w.invoiceTo(customer, undefined, {
            issue: false,
          });
          assert.equal((await w.offer(draft.recordId))!.issued, false);
          await said(draft.recordId, /Only an issued invoice becomes a bill/u);
          await useOtherCurrencies(w.pool, w.shop, {
            USD: [[today(), '1.35']],
          });
          const usd = await w.invoiceTo(customer, undefined, {
            currency: 'USD',
          });
          await said(usd.recordId, /in another currency than the books/u);
          // An open one in dollars is no reason against one in the currency of the books.
          const plain = await w.invoiceTo(customer);
          assert.equal((await w.review(plain.recordId)).press?.status, 'ready');
          await w.press(INVOICE, plain.recordId, 'action_void');
          await w.press(INVOICE, usd.recordId, 'action_void');
          // What an older release assessed: a total above its lines is tax.
          const taxed = await w.invoiceTo(customer);
          const head = w.table(w.id('entity', INVOICE));
          await w.pool.query(
            `UPDATE ${head.name} SET ${head.column(w.id('field', `${INVOICE}_total`))} = 329.70 WHERE record_id=$1`,
            [taxed.recordId],
          );
          await said(
            taxed.recordId,
            /worked out for tax.*for your accountant/su,
          );
        },
      );

      await t.test(
        'a customer who is no company of ours: nothing',
        async () => {
          const plain = await w.invoiceTo(stranger);
          await nothing(plain.recordId, 'an ordinary customer got a bill');
        },
      );

      await t.test('who holds only one company is told nothing', async () => {
        const [bill] = await w.bills();
        await w.worksOnlyIn(w.shop, async () => {
          await nothing(first.recordId, 'the other company was told');
          assert.equal(
            await w.papers(INVOICE, first.recordId, w.shop),
            null,
            'the seller was told of the bill',
          );
          const names = await w.companies(w.shop);
          assert.ok(
            !JSON.stringify(names).includes(w.rental),
            'the other company was named',
          );
          assert.deepEqual(
            await w.pairs(w.shop),
            { pairs: [], more: false },
            'it was told that there is something',
          );
          // What this person's own form did is told whatever closed since.
          const did = await w.did(first.recordId, read.key);
          assert.equal(did?.bill, bill!.id);
          assert.equal(
            await w.did(first.recordId, '9d3c1a34-51f7-4a4b-9d41-6f1f3a5e2c11'),
            null,
          );
          assert.equal(await w.owed(w.shop, w.rental), null);
        });
        await w.worksOnlyIn(w.rental, async () => {
          assert.equal(
            await w.papers(BILL, bill!.id, w.rental),
            null,
            'the seller was told',
          );
          assert.deepEqual((await w.pairs(w.rental)).pairs, []);
        });
      });

      await t.test('who may make no bill there gets nothing', async () => {
        const count = (await w.bills()).length;
        const next = await w.invoiceTo(customer);
        const form = await w.review(next.recordId);
        for (const right of [`${BILL}_create`, `${BILL}_lines_create`])
          await w.without(w.id('permission', right), async () => {
            await nothing(next.recordId, right);
            assert.equal(
              await w.confirm(next.recordId, form),
              null,
              'made without the right',
            );
          });
        assert.equal((await w.bills()).length, count);
      });

      await t.test(
        'it is not merged away while it stands for one',
        async () => {
          const kept = await w.supplier('Quayside Ltd');
          const guards = () =>
            w.as(async (view) => {
              const answer = await w.app.runtime.recordMerges.preview(view, {
                entityId: w.id('entity', 'party'),
                duplicateId: customer,
                keepId: kept,
              } as never);
              assert.ok(answer.kind === 'preview', JSON.stringify(answer));
              return answer.guards;
            });
          assert.ok(
            (await guards()).includes('ownCompany'),
            'the record of our own company was merged away',
          );
          await w.nameThem(w.shop, null, null);
          assert.ok(!(await guards()).includes('ownCompany'));
          // Papers that were linked stay so; the next one makes no bill.
          assert.deepEqual(
            w.told(await w.papers(INVOICE, first.recordId, w.shop)),
            [],
          );
          const next = await w.invoiceTo(customer);
          await nothing(next.recordId, 'it is offered after it was taken off');
          await w.nameThem(w.shop, customer, null);
        },
      );

      await t.test('a naming that nobody read is not overwritten', async () => {
        try {
          await assert.rejects(
            w.as((view) =>
              w.app.runtime.ownCompanyBills.name(
                view,
                w.shop,
                [
                  {
                    company: w.rental,
                    side: 'customer',
                    entity: w.id('entity', 'party'),
                    record: stranger,
                    shown: null,
                  },
                ],
                '3c1b1f5e-9d0c-4f52-8f43-0d0a5e0a7c55',
              ),
            ),
            /intercompany\.changed/u,
            'the naming of somebody else was overwritten',
          );
        } finally {
          await w.nameThem(w.shop, customer, null);
        }
      });

      await t.test('one record stands for one company', async () => {
        const third = '6f0f5a54-0d5c-4c8e-9f43-2f7a1f0c9d11';
        await w.company(third, 'Lakeside Storage');
        await w.openBooks(third);
        await assert.rejects(
          w.nameThem(w.shop, customer, null, third),
          /intercompany\.partyTaken/u,
          'one customer became two companies',
        );
        const { others } = (await w.companies(w.shop))!;
        assert.deepEqual(
          others.map((o) => [o.company === third, o.named.length]).sort(),
          [
            [false, 1],
            [true, 0],
          ],
        );
      });

      await t.test('the same on types a company made up', async () => {
        const berth = await w.paper(BERTH, w.shop, { customer }, [
          { item: 'Berth 4, two nights', amount: '96' },
          { item: 'Water', amount: '7.5' },
        ]);
        const form = await w.review(berth.recordId, w.shop, BERTH);
        assert.equal(
          (await w.confirm(berth.recordId, form, w.shop, BERTH))?.status,
          'made',
        );
        const [cost, ...more] = await w.bills(HARBOUR_COST);
        assert.equal(more.length, 0);
        assert.deepEqual(cost!.lines, [
          'Berth 4, two nights 96.00',
          'Water 7.50',
        ]);
        assert.equal(cost!.state, 'draft');
        const both = await w.papers(HARBOUR_COST, cost!.id, w.rental);
        assert.equal(both!.invoice.recordId, berth.recordId);
        assert.deepEqual(w.told(both), []);
        assert.match(
          w.refusal((await w.review(berth.recordId, w.shop, BERTH)).press),
          /It is made once/u,
        );
      });

      await t.test('who may not set up the books names nobody', async () => {
        await w.without(
          'northstar.ledger:permission.books_configure',
          async () => {
            assert.equal(
              await w.companies(w.shop),
              null,
              'read without the right',
            );
            await assert.rejects(
              w.nameThem(w.shop, stranger, null),
              /intercompany\.unavailable/u,
              'named without the right',
            );
          },
        );
        const { others } = (await w.companies(w.shop))!;
        assert.deepEqual(
          others
            .find((o) => o.company === w.rental)
            ?.named.map((n) => n.record),
          [customer],
        );
      });

      await t.test('the button of a made-up type, as pressed', async () => {
        const berth = await w.paper(BERTH, w.shop, { customer }, [
          { item: 'Berth 9', amount: '64' },
        ]);
        const button = w.button('makeBillThere', BERTH, berth.recordId, w.shop);
        assert.equal(await button.there(), true);
        const form = await button.open();
        assert.match(form.html, /Company that gets the bill/u);
        assert.match(form.html, /Quayside Rentals/u);
        const count = (await w.bills(HARBOUR_COST)).length;
        const elsewhere = await button.review({ company: w.shop });
        assert.match(
          elsewhere.html,
          /cannot become a bill in another company/u,
        );
        const read = await button.review({ company: w.rental });
        assert.equal(read.status, 200, read.html.slice(0, 900));
        for (const words of [
          /Harbour Repairs/u,
          /Berth 9/u,
          /CAD 64\.00/u,
          /Nothing is posted or paid now, and no stock moves/u,
          /they would be owed twice/u,
        ])
          assert.match(read.html, words);
        assert.equal((await w.bills(HARBOUR_COST)).length, count);
        const done = await button.yes(read);
        assert.match(done.html, /The draft stands in Quayside Rentals/u);
        // The answer was lost: the same form is sent again.
        const again = await button.yes(read);
        assert.match(again.html, /done already by this very form/u);
        assert.equal((await w.bills(HARBOUR_COST)).length, count + 1);
        assert.equal(await button.there(), false, 'offered a second time');
      });

      await t.test('no button to who may not do both', async () => {
        const berth = await w.paper(BERTH, w.shop, { customer }, [
          { item: 'Berth 10', amount: '64' },
        ]);
        const button = w.button('makeBillThere', BERTH, berth.recordId, w.shop);
        const nothing = async (why: string) => {
          assert.equal(await button.there(), false, why);
          const read = await button.review({ company: w.rental });
          assert.doesNotMatch(read.html, /Quayside Rentals|Berth 10/u, why);
        };
        await w.worksOnlyIn(w.shop, () => nothing('the button told of it'));
        await w.without(w.id('permission', `${HARBOUR_COST}_create`), () =>
          nothing('a button gave a right'),
        );
        assert.equal(await button.there(), true);
      });

      await t.test('“This is our own company”, as pressed', async () => {
        const other = await w.supplier('Quayside again');
        const button = w.button('nameOwnCompany', 'party', other, w.shop);
        assert.equal(await button.there(), true);
        const answers = { books: w.shop, is: w.rental, as: 'customer' };
        const read = await button.review(answers);
        assert.match(read.html, /Quayside Rentals as a customer/u);
        assert.match(read.html, /Quayside again/u);
        // Somebody else names another record meanwhile.
        await w.nameThem(w.shop, stranger, null);
        const late = await button.yes(read);
        assert.match(late.html, /Something changed|named another record/u);
        const now = await button.review(answers);
        assert.match((await button.yes(now)).html, /It is saved/u);
        assert.match(
          (await button.yes(now)).html,
          /done already by this very form/u,
        );
        const off = await button.review({ ...answers, is: 'none' });
        assert.match(off.html, /Nobody/u);
        await button.yes(off);
        const { others } = (await w.companies(w.shop))!;
        assert.deepEqual(others.find((o) => o.company === w.rental)?.named, []);
        await w.without(
          'northstar.ledger:permission.books_configure',
          async () => assert.equal(await button.there(), false),
        );
      });
    }),
);
