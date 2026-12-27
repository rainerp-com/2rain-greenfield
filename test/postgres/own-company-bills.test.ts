// postgres-suite: postgres-788 (estimate 120 s)
/**
 * INTERCO-BILL-1 on PostgreSQL, through the pages: a repair shop bills the
 * rental company of the same owner 314.00 (labour 200.00, parts 114.00). A
 * person names who is who, reads the bill, says yes once, and one draft stands
 * in the other company. Whoever may not do both sees nothing of it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BILL,
  INVOICE,
  today,
  withOwnBills,
} from '../helpers/own-company-bills-world.js';

const OWN = /Between your own companies/u;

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
        const page = await w.invoicePage(recordId);
        assert.equal(page.status, 200, page.text.slice(0, 600));
        assert.doesNotMatch(page.html, OWN, why);
        assert.doesNotMatch(page.text, /Quayside Rentals/u, why);
        const pressed = await w.review(recordId);
        assert.equal(pressed.status, 404, why);
        assert.doesNotMatch(pressed.text, /Quayside Rentals/u, why);
      };

      await t.test('nobody was named: the pages say nothing', () =>
        nothing(first.recordId, 'a company was guessed from a name'),
      );

      await t.test('a person names both, reads it, and says yes', async () => {
        const list = await w.visit(w.listUrl(INVOICE, {}, w.shop));
        assert.match(list.text, /Our own companies/u);
        const form = await w.visit(w.namesUrl(w.shop));
        assert.match(
          form.text,
          new RegExp(`Quayside Rentals as a customer of ${w.shopName}`, 'u'),
        );
        const unknown = await w.nameThem(w.shop, 'Quay', '');
        assert.equal(unknown.read.status, 422);
        assert.match(unknown.read.text, /nothing is called “Quay”/u);
        const { read, done } = await w.nameThem(w.shop, 'quayside', '');
        assert.equal(read.status, 200, read.text);
        assert.match(
          read.text,
          /the customer “quayside” is your own company Quayside Rentals/u,
        );
        await nothing(first.recordId, 'it counted before the yes');
        const saved = await done();
        assert.match(saved.text, /Saved\./u, saved.text.slice(0, 600));
        assert.match(saved.html, /value="Quayside"/u);
      });

      await t.test(
        'without the supplier over there it is refused in words',
        async () => {
          const page = await w.invoicePage(first.recordId);
          assert.match(page.text, /Make the bill in Quayside Rentals/u);
          const stopped = await w.review(first.recordId);
          assert.equal(stopped.status, 422, stopped.text);
          assert.match(
            stopped.text,
            /Nobody has said yet which supplier in Quayside Rentals stands for this company/u,
          );
          const { done } = await w.nameThem(w.rental, '', 'Harbour Repairs');
          assert.match((await done()).text, /Saved\./u);
        },
      );

      const read = await w.review(first.recordId);
      await t.test('the preview is the bill, and makes nothing', async () => {
        assert.equal(read.status, 200, read.text.slice(0, 1200));
        for (const words of [
          /Company Quayside Rentals/u,
          /Supplier Harbour Repairs/u,
          /Labour 100 CAD 200\.00/u,
          /Parts 57 CAD 114\.00/u,
          /Total CAD 314\.00/u,
          new RegExp(`Date ${today()}`, 'u'),
          /Nothing is posted or paid now, and no stock moves/u,
          /Goods that went to Quayside Rentals as a move of stock .* would be owed twice/u,
        ])
          assert.match(read.text, words);
        assert.deepEqual(await w.bills(), [], 'reading alone made a bill');
      });

      await t.test('one yes makes one draft, and posts nothing', async () => {
        const entries = await w.entries();
        const done = await w.confirm(first.recordId, read);
        assert.equal(done.status, 200, done.text.slice(0, 1200));
        assert.match(done.text, /The draft stands in Quayside Rentals/u);
        const [bill, ...more] = await w.bills();
        assert.equal(more.length, 0);
        assert.deepEqual(bill!.lines, ['Labour 200.00', 'Parts 114.00']);
        assert.equal(bill!.supplier, supplier);
        assert.equal(bill!.state, 'draft');
        assert.equal(bill!.date, today());
        const invoice = await w.invoicePage(first.recordId);
        const number = /Reference (\S+)/u.exec(read.text)![1]!;
        assert.equal(bill!.name, number);
        assert.match(
          invoice.text,
          new RegExp(`Invoice of .* ${number} Issued CAD 314\\.00`, 'u'),
        );
        assert.equal(await w.entries(), entries, 'something was posted');
        assert.match(
          invoice.text,
          /Bill in Quayside Rentals Draft CAD 314\.00/u,
        );
        assert.match(invoice.text, /The two match\./u);
        assert.doesNotMatch(invoice.text, /Make the bill in/u);
        const there = await w.billPage(bill!.id);
        assert.match(there.text, /The two match\./u);
      });

      await t.test('the same yes again, and a second one: told', async () => {
        for (const again of [
          await w.confirm(first.recordId, read),
          await w.review(first.recordId),
        ]) {
          assert.equal(again.status, 422, again.text);
          assert.match(again.text, /has its bill in Quayside Rentals already/u);
        }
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
          answers.map((a) => a.status).sort(),
          [200, 422],
          answers.map((a) => a.text).join('\n'),
        );
        assert.deepEqual(
          (await w.bills()).map((b) => b.lines),
          [['Labour 200.00', 'Parts 114.00'], ['Labour 80.50']],
          'one invoice was billed twice',
        );
      });

      await t.test('a yes to something else makes nothing', async () => {
        const next = await w.invoiceTo(customer);
        const form = await w.review(next.recordId);
        const other = await w.confirm(next.recordId, form, {
          ownBillDigest: 'a'.repeat(64),
        });
        assert.equal(other.status, 422);
        assert.match(other.text, /changed since you read it/u);
        // The supplier named there is another one now.
        const { done } = await w.nameThem(w.rental, '', 'Birch and Sons');
        await done();
        const moved = await w.confirm(next.recordId, form);
        assert.equal(moved.status, 422);
        assert.equal((await w.bills()).length, 2, 'made what nobody read');
        await (await w.nameThem(w.rental, '', 'Harbour Repairs')).done();
      });

      await t.test(
        'refused in words: a draft, tax, another currency',
        async () => {
          const said = async (recordId: string, words: RegExp) => {
            const page = await w.review(recordId);
            assert.equal(page.status, 422, page.text);
            assert.match(page.text, words);
            assert.equal((await w.bills()).length, 2);
          };
          const draft = await w.invoiceTo(customer, undefined, {
            issue: false,
          });
          assert.doesNotMatch((await w.invoicePage(draft.recordId)).html, OWN);
          await said(draft.recordId, /Only an issued invoice becomes a bill/u);
          const usd = await w.invoiceTo(customer, undefined, {
            currency: 'USD',
          });
          await said(usd.recordId, /in another currency than the books/u);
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
          await nothing(plain.recordId, 'an ordinary customer got the button');
        },
      );

      await t.test('who holds only one company sees nothing', async () => {
        const [bill] = await w.bills();
        await w.worksOnlyIn(w.shop, async () => {
          await nothing(first.recordId, 'the other company was told');
          assert.equal((await w.billPage(bill!.id)).status === 200, false);
          const names = await w.visit(w.namesUrl(w.shop));
          assert.doesNotMatch(names.text, /Quayside Rentals/u);
          const list = await w.visit(w.listUrl(INVOICE, {}, w.shop));
          assert.equal(list.status, 200);
        });
        await w.worksOnlyIn(w.rental, async () => {
          const page = await w.billPage(bill!.id);
          assert.equal(page.status, 200, page.text.slice(0, 500));
          assert.doesNotMatch(page.html, OWN, 'the seller was told');
        });
      });

      await t.test('who may make no bill there sees no button', async () => {
        const next = await w.invoiceTo(customer);
        const form = await w.review(next.recordId);
        for (const right of [`${BILL}_create`, `${BILL}_lines_create`])
          await w.without(w.id('permission', right), async () => {
            await nothing(next.recordId, right);
            const pressed = await w.confirm(next.recordId, form);
            assert.equal(pressed.status, 404, 'made without the right');
          });
        assert.equal((await w.bills()).length, 2);
        await w.without(
          'northstar.ledger:permission.books_configure',
          async () => {
            const names = await w.visit(w.namesUrl(w.shop));
            assert.equal(names.status, 404, 'named without the right');
            await assert.rejects(
              w.app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                (view) =>
                  w.app.runtime.ownCompanyBills.name(view, w.shop, [
                    {
                      company: w.rental,
                      side: 'customer',
                      entity: w.id('entity', 'party'),
                      record: stranger,
                    },
                  ]),
              ),
              /intercompany\.unavailable/u,
            );
          },
        );
      });

      await t.test(
        'it is not merged away while it stands for one',
        async () => {
          const kept = await w.supplier('Quayside Ltd');
          const guards = () =>
            w.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              async (view) => {
                const answer = await w.app.runtime.recordMerges.preview(view, {
                  entityId: w.id('entity', 'party'),
                  duplicateId: customer,
                  keepId: kept,
                } as never);
                assert.ok(answer.kind === 'preview', JSON.stringify(answer));
                return answer.guards;
              },
            );
          assert.ok(
            (await guards()).includes('ownCompany'),
            'the record of our own company was merged away',
          );
          await (await w.nameThem(w.shop, '', '')).done();
          assert.ok(!(await guards()).includes('ownCompany'));
          // Papers that were linked stay so; the next one makes no bill.
          assert.match((await w.invoicePage(first.recordId)).text, /match/u);
          const next = await w.invoiceTo(customer);
          await nothing(next.recordId, 'it is offered after it was taken off');
          await (await w.nameThem(w.shop, 'Quayside', '')).done();
        },
      );

      await t.test('one record stands for one company', async () => {
        const third = '6f0f5a54-0d5c-4c8e-9f43-2f7a1f0c9d11';
        await w.company(third, 'Lakeside Storage');
        await w.openBooks(third);
        const page = await w.visit(w.namesUrl(w.shop));
        const at = [...page.html.matchAll(/<label class="field">([^<]*)/gu)]
          .map(([, label]) => label!)
          .findIndex((label) =>
            label.startsWith('Lakeside Storage as a customer'),
          );
        assert.ok(at >= 0, page.text);
        const typed = Object.fromEntries(
          [...page.html.matchAll(/name="(ownName_\d)" value="([^"]*)"/gu)].map(
            ([, name, value]) => [name!, value!],
          ),
        );
        const again = await w.visit(w.namesUrl(w.shop), {
          ...typed,
          ownNamesStep: 'read',
          [`ownName_${String(at)}`]: 'Quayside',
        });
        const taken = await w.visit(
          w.namesUrl(w.shop),
          w.formOf(again, 'name'),
        );
        assert.equal(taken.status, 422, 'one customer became two companies');
        assert.match(
          taken.text,
          /stands for another of your companies already/u,
        );
      });
    }),
);
