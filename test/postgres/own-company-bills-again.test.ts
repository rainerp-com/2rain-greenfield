// postgres-suite: postgres-790 (estimate 110 s)
/**
 * INTERCO-BILL-1 on PostgreSQL, the design read's points: one invoice never has
 * two standing bills, whatever is removed, voided or brought back; sales tax
 * anywhere stops it; the preview is the draft itself; two companies that bill
 * each other at one moment both finish; and who holds both sees every pair that
 * no longer matches.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BILL,
  INVOICE,
  today,
  withOwnBills,
} from '../helpers/own-company-bills-world.js';

test(
  'INTERCO-BILL-1: one standing bill for each invoice, and nothing that nobody read',
  { timeout: 900_000 },
  async (t) =>
    withOwnBills('own-company-bills-again', async (w) => {
      const customer = await w.supplier('Quayside');
      const supplier = await w.supplier('Harbour Repairs');
      const succeeded = async (page: ReturnType<typeof w.visit>) => {
        const { status, text } = await page;
        assert.equal(status, 200, text.slice(0, 900));
      };
      // Both ways, in both companies.
      await succeeded(
        (await w.nameThem(w.shop, 'Quayside', 'Quayside')).done(),
      );
      await succeeded(
        (
          await w.nameThem(w.rental, 'Harbour Repairs', 'Harbour Repairs')
        ).done(),
      );
      const make = async (invoice: { readonly recordId: string }) => {
        const done = await w.confirm(
          invoice.recordId,
          await w.review(invoice.recordId),
        );
        assert.equal(done.status, 200, done.text.slice(0, 900));
        return (await w.bills()).at(-1)!.id;
      };
      /** The bills of one invoice that still stand, by the rows themselves. */
      const standing = async (recordId: string) => {
        const { rows } = await w.pool.query<{ id: string }>(
          'SELECT bill_record_id AS id FROM platform.intercompany_bills WHERE invoice_record_id=$1',
          [recordId],
        );
        const own = new Set(rows.map((r) => r.id));
        return (await w.bills()).filter(
          (b) => own.has(b.id) && !b.gone && b.state !== 'void',
        );
      };
      const restore = (bill: string) =>
        w.press(BILL, bill, 'restore').then(
          () => 'restored',
          (error: unknown) => String((error as Error).message),
        );

      await t.test(
        'what the design fills in is shown before the yes',
        async () => {
          const invoice = await w.invoiceTo(customer);
          const read = await w.review(invoice.recordId);
          assert.match(
            read.text,
            /Line Item Approved at once Amount 1 Labour 100 CAD 200\.00 2 Parts 57 CAD 114\.00/u,
            'the draft holds what nobody read',
          );
        },
      );

      await t.test(
        'what is credited already is said before the yes',
        async () => {
          const invoice = await w.invoiceTo(customer);
          await w.creditOf(customer, invoice, '114');
          const read = await w.review(invoice.recordId);
          assert.match(
            read.text,
            /CAD 114\.00 of this invoice is credited already.*The bill is made for the whole CAD 314\.00/u,
          );
        },
      );

      await t.test(
        'removed, made again: the first one cannot come back beside it',
        async () => {
          const invoice = await w.invoiceTo(customer);
          const first = await make(invoice);
          await w.remove(first);
          // Alone it may come back, and is the bill again.
          assert.equal(await restore(first), 'restored');
          assert.match(
            (await w.review(invoice.recordId)).text,
            /has its bill in Quayside Rentals already/u,
          );
          await w.press(BILL, first, 'archive');
          const second = await make(invoice);
          assert.match(
            await restore(first),
            /Another bill was made in its place since/u,
            'two bills of 314.00 stand for one invoice',
          );
          assert.deepEqual(
            (await standing(invoice.recordId)).map((b) => b.id),
            [second],
          );
        },
      );

      await t.test(
        'brought back and made again at one moment: one bill',
        async () => {
          const invoice = await w.invoiceTo(customer);
          const first = await make(invoice);
          await w.remove(first);
          const read = await w.review(invoice.recordId);
          await Promise.all([
            restore(first),
            w.confirm(invoice.recordId, read),
          ]);
          assert.equal(
            (await standing(invoice.recordId)).length,
            1,
            'both a restore and a press passed',
          );
        },
      );

      await t.test('issued, voided, made again: a second draft', async () => {
        const invoice = await w.invoiceTo(customer);
        const first = await make(invoice);
        await w.issue(BILL, first, undefined, w.rental);
        await w.press(BILL, first, 'action_void');
        const page = await w.invoicePage(invoice.recordId);
        assert.match(
          page.text,
          /The bill was voided in Quayside Rentals, but the invoice of CAD 314\.00 still stands/u,
        );
        const second = await make(invoice);
        assert.notEqual(second, first);
        assert.deepEqual(
          (await standing(invoice.recordId)).map((b) => [b.id, b.state]),
          [[second, 'draft']],
        );
        const { rows } = await w.pool.query<{ n: number }>(
          'SELECT count(*)::int AS n FROM platform.intercompany_bills WHERE invoice_record_id=$1',
          [invoice.recordId],
        );
        assert.equal(rows[0]!.n, 2, 'the old link was not kept');
      });

      await t.test('two companies bill each other at one moment', async () => {
        for (let round = 0; round < 3; round += 1) {
          const ours = await w.invoiceTo(customer);
          const theirs = await w.paper(
            INVOICE,
            w.rental,
            { customer: supplier },
            [{ item: 'Loader, one week', amount: '500' }],
          );
          const [a, b] = [
            await w.review(ours.recordId),
            await w.review(theirs.recordId, w.rental),
          ];
          assert.match(b.text, /Total CAD 500\.00/u);
          const answers = await Promise.all([
            w.confirm(ours.recordId, a),
            w.confirm(theirs.recordId, b, {}, w.rental),
          ]);
          assert.deepEqual(
            answers.map((x) => x.status),
            [200, 200],
            answers.map((x) => x.text.slice(0, 600)).join('\n'),
          );
        }
      });

      await t.test(
        'sales tax in either company, or assessed at 0.00',
        async () => {
          const invoice = await w.invoiceTo(customer);
          const count = (await w.bills()).length;
          const said = async (why: string) => {
            const page = await w.review(invoice.recordId);
            assert.equal(page.status, 422, why);
            assert.match(page.text, /registered for sales tax/u, why);
          };
          for (const at of [w.shop, w.rental]) {
            const undo = await w.register(at);
            await said('a registered company billed without its accountant');
            await undo();
          }
          await w.pool.query(
            `INSERT INTO platform.document_tax_assessments(tenant_id,environment_id,assessment_id,company_id,document_entity_id,record_id,
             invocation_id,direction,effect,currency_code,tax_point,tax_point_source,scale,subtotal,tax_total,grand_total)
           SELECT $1,$2,gen_random_uuid(),$3,$4,$5,i.invocation_id,'output','charge','CAD','2026-01-05','documentDate',2,314,0,314
             FROM platform.trust_action_invocations i WHERE i.tenant_id=$1 LIMIT 1`,
            [
              w.tenantId,
              w.environmentId,
              w.shop,
              w.id('entity', INVOICE),
              invoice.recordId,
            ],
          );
          await said('an invoice assessed at 0.00 made a bill');
          assert.equal((await w.bills()).length, count);
        },
      );

      await t.test(
        'every pair that does not match, and the same before Issue',
        async () => {
          const invoice = await w.invoiceTo(customer);
          const bill = await make(invoice);
          await w.press(INVOICE, invoice.recordId, 'action_void');
          for (const at of [w.shop, w.rental]) {
            const page = await w.visit(w.namesUrl(at));
            assert.match(page.text, /Papers that do not match/u);
            assert.match(
              page.text,
              /This draft bill is not owed any more: remove it in Quayside Rentals/u,
            );
          }
          const issue = await w.visit(w.url(BILL, bill, w.rental), {
            operationId: w.id('operation', `${BILL}_action_issue`),
            recordId: bill,
          });
          assert.equal(issue.status, 200, issue.text.slice(0, 900));
          assert.match(issue.text, /Confirm/u);
          assert.match(
            issue.text,
            /The invoice was voided in/u,
            'it is issued without a word',
          );
          await w.worksOnlyIn(w.rental, async () => {
            const alone = await w.visit(w.namesUrl(w.rental));
            assert.doesNotMatch(alone.text, /not owed any more/u);
          });
        },
      );

      await t.test(
        'what the linked papers owe on a day, for a page that adds up',
        async () => {
          const owed = (day: string) =>
            w.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                w.app.runtime.ownCompanyBills.owedOnDay(
                  view,
                  w.app.runtime.openAccounts,
                  w.shop,
                  w.rental,
                  day,
                ),
            );
          const before = await owed(today());
          const units = (text: string) => Math.round(Number(text) * 100);
          const of = (rows: Awaited<ReturnType<typeof owed>>) => [
            units(rows?.[0]?.owedToSeller ?? '0'),
            units(rows?.[0]?.owedByBuyer ?? '0'),
          ];
          const invoice = await w.invoiceTo(customer);
          const bill = await make(invoice);
          const [to, by] = of(before);
          assert.deepEqual(of(await owed(today())), [to! + 31400, by!]);
          await w.issue(BILL, bill, undefined, w.rental);
          assert.deepEqual(of(await owed(today())), [to! + 31400, by! + 31400]);
          assert.deepEqual(of(await owed('2020-01-01')), [0, 0]);
          await w.worksOnlyIn(w.shop, async () => {
            assert.equal(await owed(today()), null);
          });
        },
      );
    }),
);
