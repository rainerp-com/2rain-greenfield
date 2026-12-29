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
import test, { mock } from 'node:test';

import pg from 'pg';

import { setTrustedIdentity } from '../../packages/postgres-provider/src/request-context.js';
import { commitConfirmedSteps } from '../../packages/postgres-provider/src/record-writer-transaction.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  BILL,
  INVOICE,
  today,
  withOwnBills,
} from '../helpers/own-company-bills-world.js';

const { connect } = pg.Pool.prototype;
/** The pool the application itself writes with. */
async function poolOf(use: () => Promise<unknown>): Promise<pg.Pool> {
  const found = new Set<pg.Pool>();
  const spy = mock.method(pg.Pool.prototype, 'connect', function (
    this: pg.Pool,
    ...args: unknown[]
  ): unknown {
    if (
      this.options.max === 6 &&
      String(this.options.connectionString).includes('north_star_runtime@')
    )
      found.add(this);
    return Reflect.apply(connect, this, args);
  } as never);
  try {
    await use();
  } finally {
    spy.mock.restore();
  }
  const [pool, ...more] = found;
  assert.ok(pool && !more.length, `not one pool but ${String(found.size)}`);
  return pool;
}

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
        const form = await w.review(invoice.recordId);
        w.drafted(await w.confirm(invoice.recordId, form));
        const first = (await w.bills()).at(-1)!.id;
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
        // The first yes, sent again because its answer was lost.
        assert.deepEqual(
          await w.confirm(invoice.recordId, form),
          {
            status: 'already',
            bill: first,
            billEntity: w.id('entity', BILL),
            buyer: w.rental,
            over: true,
          },
          'a yes that was given before made something',
        );
        assert.equal((await standing(invoice.recordId)).length, 1);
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
          const owed = (day: string) => w.owed(w.shop, w.rental, day);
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
        'a part of the links is never told as all of them',
        async () => {
          const third = '0d5d8a5e-6a8e-4c55-9d0e-5a4a4d7c2f10';
          await w.company(third, 'Lakeside Storage');
          await w.openBooks(third);
          const lakeside = await w.supplier('Lakeside');
          await w.nameThem(w.shop, lakeside, null, third);
          await w.nameThem(third, null, supplier, w.shop);
          const ours = (await w.pairs(w.shop)).pairs.length;
          assert.ok(ours > 3);
          /** What the papers of the two owe; the ledger's totals hold the third
           * company's papers as well. */
          const between = async () =>
            (await w.owed(w.shop, w.rental))?.map(
              ({ currency, owedToSeller, owedByBuyer }) => ({
                currency,
                owedToSeller,
                owedByBuyer,
              }),
            );
          const whole = await between();
          assert.ok(whole?.length);
          const there = await w.invoiceTo(lakeside);
          w.drafted(
            await w.confirm(there.recordId, await w.review(there.recordId)),
          );
          assert.deepEqual(
            [
              (await w.pairs(w.shop)).pairs.length,
              (await w.pairs(w.shop)).more,
            ],
            [ours + 1, false],
          );
          const two = await w.pairs(w.shop, 2);
          assert.deepEqual([two.pairs.length, two.more], [2, true]);
          // Who holds two of the three.
          await w.worksInBoth(w.shop, w.rental, async () => {
            const some = await w.pairs(w.shop);
            assert.deepEqual(
              [some.pairs.length, some.more],
              [ours, true],
              'what was left out was not said',
            );
            const last = await w.pairs(w.shop, 2);
            assert.deepEqual([last.pairs.length, last.more], [1, true]);
            // The links with a third company are no part of this pair.
            assert.deepEqual(await between(), whole);
            assert.equal(await w.owed(w.shop, third), null);
          });
          // A bill type that is not in the part any more, with 314.00 open.
          const link = await w.pool.connect();
          const as = async (type: string) => {
            await link.query('BEGIN');
            await link.query("SET LOCAL session_replication_role='replica'");
            await link.query(
              'UPDATE platform.intercompany_bills SET bill_entity_id=$2 WHERE invoice_record_id=$1',
              [there.recordId, w.id('entity', type)],
            );
            await link.query('COMMIT');
          };
          try {
            await as('custom_no_longer_in_it');
            assert.equal(
              await w.owed(w.shop, third),
              null,
              '314.00 of a bill was told as nothing owed',
            );
            const left = await w.pairs(w.shop);
            assert.deepEqual([left.pairs.length, left.more], [ours, true]);
            assert.deepEqual(await between(), whole);
          } finally {
            await as(BILL);
            link.release();
          }
          assert.equal((await w.owed(w.shop, third))?.length, 1);
        },
      );

      await t.test('one form pressed twice at once: both say it', async () => {
        const invoice = await w.invoiceTo(customer);
        const form = await w.review(invoice.recordId);
        const answers = await Promise.all([
          w.confirm(invoice.recordId, form),
          w.confirm(invoice.recordId, form),
        ]);
        assert.deepEqual(
          answers.map((a) => a?.status).sort(),
          ['already', 'made'],
          JSON.stringify(answers),
        );
        assert.equal((await standing(invoice.recordId)).length, 1);
      });

      await t.test('the act names the lock its press takes', async () => {
        const invoice = await w.invoiceTo(customer);
        const press = await w.review(invoice.recordId);
        const read = await w.as((view) =>
          w.app.runtime.engines.of('makeBillThere')!.read(
            view,
            {
              entityId: w.id('entity', INVOICE),
              company: w.shop,
              recordId: invoice.recordId,
              rowId: null,
            },
            { company: w.rental },
            { filled: true, search: {} },
          ),
        );
        assert.ok(read.kind === 'review' && read.locks);
        const [first] = read.locks;
        assert.ok(first?.kind === 'key', 'a key comes before every row');
        const holder = await w.pool.connect();
        let done = false;
        try {
          await holder.query('BEGIN');
          await holder.query(
            'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
            [first.key],
          );
          const waiting = w.confirm(invoice.recordId, press).then((answer) => {
            done = true;
            return answer;
          });
          // It waits for this very lock, and for nothing else.
          for (let turn = 0; ; turn += 1) {
            const { rows } = await w.pool.query<{ n: number }>(
              "SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND wait_event = 'advisory'",
            );
            if (rows[0]!.n === 1) break;
            assert.ok(!done && turn < 100, 'the press took another lock');
            await new Promise((resolve) => setTimeout(resolve, 50));
          }
          await holder.query('COMMIT');
          assert.equal((await waiting)?.status, 'made');
        } finally {
          await holder.query('ROLLBACK');
          holder.release();
        }
      });

      await t.test(
        'a wait that ran out is not called “nothing was done”',
        async () => {
          const invoice = await w.invoiceTo(customer);
          const button = w.button(
            'makeBillThere',
            INVOICE,
            invoice.recordId,
            w.shop,
          );
          const read = await button.review({ company: w.rental });
          const holder = await w.pool.connect();
          try {
            await holder.query('BEGIN');
            await holder.query(
              'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
              [
                `intercompany-bill:${w.tenantId}:${w.environmentId}:${invoice.recordId}`,
              ],
            );
            const busy = await button.yes(read);
            assert.match(busy.html, /not known yet whether this was done/u);
            assert.doesNotMatch(busy.html, /Nothing was made/u);
          } finally {
            await holder.query('ROLLBACK');
            holder.release();
          }
          // The same yes again, under its own key.
          assert.match((await button.yes(read)).html, /The draft stands in/u);
          assert.equal((await standing(invoice.recordId)).length, 1);
        },
      );

      await t.test(
        'the bill is made, and whether it was cannot be asked: not “no”',
        async () => {
          const invoice = await w.invoiceTo(customer);
          const button = w.button(
            'makeBillThere',
            INVOICE,
            invoice.recordId,
            w.shop,
          );
          const read = await button.review({ company: w.rental });
          assert.match((await button.yes(read)).html, /The draft stands in/u);
          // The answer was lost, and the question itself fails now.
          const asked =
            'platform.intercompany_bill_did(uuid,uuid,text,uuid,uuid)';
          await w.pool.query(`ALTER FUNCTION ${asked} RENAME TO bill_did_away`);
          try {
            const { html } = await button.yes(read);
            assert.match(html, /not known yet whether this was done/u);
            assert.doesNotMatch(html, /Nothing was made/u);
          } finally {
            await w.pool.query(
              `ALTER FUNCTION ${asked.replace('intercompany_bill_did', 'bill_did_away')} RENAME TO intercompany_bill_did`,
            );
          }
          assert.match(
            (await button.yes(read)).html,
            /done already by this very form/u,
          );
          assert.equal((await standing(invoice.recordId)).length, 1);
        },
      );

      await t.test('inside a list that is written as a whole', async () => {
        const invoice = await w.invoiceTo(customer);
        const own = w.app.runtime.ownCompanyBills;
        const on = {
          entityId: w.id('entity', INVOICE),
          recordId: invoice.recordId,
        };
        const { digest } = w.drafted((await w.review(invoice.recordId)).press);
        const pool = await poolOf(() => w.offer(invoice.recordId));
        const count = (await w.bills()).length;
        const list = (with_: string, more?: () => Promise<unknown>) =>
          w.as((view) =>
            commitConfirmedSteps(
              pool,
              trustedContextForRequestRuntimeView(view),
              randomUUID(),
              async () => {
                await more?.();
                return own.make(view, w.shop, on, randomUUID(), with_);
              },
            ),
          );
        await assert.rejects(
          list('a'.repeat(64)),
          'the list went on after a refused bill was written',
        );
        assert.equal((await w.bills()).length, count);
        await assert.rejects(
          w.as((view) =>
            commitConfirmedSteps(
              pool,
              trustedContextForRequestRuntimeView(view),
              randomUUID(),
              () => own.review(view, w.shop, on),
            ),
          ),
          /would not be undone/u,
        );
        assert.equal((await w.bills()).length, count);
        assert.equal((await list(digest))?.status, 'made');
        assert.equal((await w.bills()).length, count + 1);
      });

      await t.test('two hundred links are read in time', async () => {
        const { pairs } = await w.pairs(w.shop);
        const one = pairs.find((p) => p.invoice.company === w.shop)!;
        const client = await w.pool.connect();
        const copy = async (type: string, record: string, ids: string[]) => {
          const at = w.table(w.id('entity', type));
          const number = at.column(w.id('field', `${type}_number`));
          // Every column that the database does not work out itself.
          const { rows } = await client.query<{ cells: string }>(
            `SELECT string_agg(quote_ident(attname), ',') AS cells FROM pg_attribute
              WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = ''`,
            [at.name],
          );
          const { cells } = rows[0]!;
          await client.query(
            `INSERT INTO ${at.name} (${cells}) SELECT ${cells} FROM (SELECT (jsonb_populate_record(h, jsonb_build_object('record_id', n.id, $3::text, 'COPY-' || n.id))).*
               FROM ${at.name} h CROSS JOIN unnest($2::uuid[]) n(id) WHERE h.record_id = $1) x`,
            [record, ids, number.replaceAll('"', '')],
          );
        };
        const make = () => Array.from({ length: 200 }, () => randomUUID());
        const [invoices, bills] = [make(), make()];
        try {
          await client.query('BEGIN');
          await client.query("SET LOCAL session_replication_role='replica'");
          await copy(INVOICE, one.invoice.recordId, invoices);
          await copy(BILL, one.bill.recordId, bills);
          await client.query(
            `INSERT INTO platform.intercompany_bills SELECT (jsonb_populate_record(b, jsonb_build_object('invoice_record_id', n.i, 'bill_record_id', n.j,
                 'request_key', n.j, 'made_at', clock_timestamp()))).*
               FROM platform.intercompany_bills b CROSS JOIN unnest($2::uuid[], $3::uuid[]) n(i, j) WHERE b.bill_record_id = $1`,
            [one.bill.recordId, invoices, bills],
          );
          await client.query('COMMIT');
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
        // Whatever the database knows of its tables by now.
        for (const known of ['nothing new', 'all']) {
          if (known === 'all') await w.pool.query('ANALYZE');
          const from = performance.now();
          const read = await w.pairs(w.shop);
          const middle = performance.now();
          const owed = await w.owed(w.shop, w.rental);
          const end = performance.now();
          t.diagnostic(
            `200 links, ${known}: pairs ${String(Math.round(middle - from))} ms, owedOnDay ${String(Math.round(end - middle))} ms`,
          );
          assert.deepEqual([read.pairs.length, read.more], [200, true]);
          assert.ok(owed);
          assert.ok(end - from < 5_000, `too slow for one page: ${known}`);
        }
      });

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
