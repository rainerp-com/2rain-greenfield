// postgres-suite: postgres-790 (estimate 110 s)
/**
 * INTERCO-BILL-1 on PostgreSQL, the design read's points: one invoice never has
 * two standing bills, whatever is removed, voided or brought back; sales tax
 * anywhere stops it; what is read is the draft itself; two companies that bill
 * each other at one moment both finish; and who holds both sees every pair that
 * no longer matches.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { setTrustedIdentity } from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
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
      // Both ways, in both companies.
      assert.equal(await w.nameThem(w.shop, customer, customer), 2);
      assert.equal(await w.nameThem(w.rental, supplier, supplier), 2);
      const make = async (invoice: { readonly recordId: string }) => {
        w.drafted(
          await w.confirm(invoice.recordId, await w.review(invoice.recordId)),
        );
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
          assert.deepEqual(
            w
              .drafted(read.press)
              .lines.map(
                (line) =>
                  line.cells.find((c) => c.label === 'Approved at once')?.value,
              ),
            ['100', '57'],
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
          const draft = w.drafted(read.press);
          assert.equal(Number(draft.invoice.credited), 114);
          assert.equal(Number(draft.total), 314);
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
            w.refusal((await w.review(invoice.recordId)).press),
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
        assert.match(
          w.told(await w.papers(INVOICE, invoice.recordId, w.shop))!.join(' '),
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
          assert.equal(Number(w.drafted(b.press).total), 500);
          const answers = await Promise.all([
            w.confirm(ours.recordId, a),
            w.confirm(theirs.recordId, b, w.rental),
          ]);
          assert.deepEqual(
            answers.map((x) => x?.status),
            ['made', 'made'],
            JSON.stringify(answers),
          );
        }
      });

      await t.test(
        'sales tax in either company, or assessed at 0.00',
        async () => {
          const invoice = await w.invoiceTo(customer);
          const count = (await w.bills()).length;
          const said = async (why: string) => {
            const { press } = await w.review(invoice.recordId);
            assert.equal(press?.status, 'stopped', why);
            assert.match(w.refusal(press), /registered for sales tax/u, why);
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
        'every pair that does not match, for who holds both',
        async () => {
          const invoice = await w.invoiceTo(customer);
          const bill = await make(invoice);
          await w.press(INVOICE, invoice.recordId, 'action_void');
          for (const at of [w.shop, w.rental]) {
            const { pairs, more } = await w.pairs(at);
            assert.equal(more, false);
            const apart = pairs.filter((one) => w.told(one)!.length);
            assert.match(
              w.told(apart.find((one) => one.bill.recordId === bill)!)![0]!,
              /This draft bill is not owed any more: remove it in Quayside Rentals/u,
            );
            assert.ok(
              apart.length < pairs.length,
              'a pair that matches is told',
            );
          }
          // The same is known of the bill alone, for the yes to its Issue.
          assert.match(
            w.told(await w.papers(BILL, bill, w.rental))![0]!,
            /The invoice was voided in/u,
            'it is issued without a word',
          );
          await w.worksOnlyIn(w.rental, async () => {
            assert.deepEqual((await w.pairs(w.rental)).pairs, []);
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
          // One without a bill is no part of it.
          await w.invoiceTo(customer, [{ item: 'Labour', amount: '55' }]);
          assert.deepEqual(of(await owed(today())), [to! + 31400, by!]);
          await w.issue(BILL, bill, undefined, w.rental);
          assert.deepEqual(of(await owed(today())), [to! + 31400, by! + 31400]);
          assert.deepEqual(of(await owed('2020-01-01')), [0, 0]);
          await w.worksOnlyIn(w.shop, async () => {
            assert.equal(await owed(today()), null);
          });
        },
      );

      await t.test(
        'the database links no draft that says something else',
        async () => {
          const invoice = await w.invoiceTo(customer);
          const head = w.table(w.id('entity', BILL));
          /** The link alone, as if this transaction had made that draft. */
          const link = async (parts: string) => {
            const { recordId } = await w.paper(
              BILL,
              w.rental,
              { supplier },
              [
                { item: 'Labour', amount: '200' },
                { item: 'Parts', amount: parts },
              ],
              { issue: false },
            );
            return w.as(async (view) => {
              const client = await w.pool.connect();
              try {
                await client.query('BEGIN');
                await setTrustedIdentity(
                  client,
                  trustedContextForRequestRuntimeView(view),
                );
                await client.query(
                  "SET LOCAL session_replication_role='replica'",
                );
                await client.query(
                  `UPDATE ${head.name} SET revision=revision WHERE record_id=$1`,
                  [recordId],
                );
                await client.query(
                  "SET LOCAL session_replication_role='origin'",
                );
                await client.query(
                  'SELECT platform.intercompany_bill_link($1,$2,$3,$4,$5,$6)',
                  [
                    view.release.releaseId,
                    w.shop,
                    w.id('entity', INVOICE),
                    invoice.recordId,
                    recordId,
                    randomUUID(),
                  ],
                );
                return 'linked';
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
            });
          };
          await assert.rejects(
            link('100'),
            /intercompany\.billDiffers/u,
            'a bill of 300.00 was linked to an invoice of 314.00',
          );
          assert.equal(await link('114'), 'linked');
        },
      );
    }),
);
