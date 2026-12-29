// postgres-suite: postgres-840 (estimate 130 s)
/**
 * BILL-CONTROL-1, point 4, through the pages: the payments of one press are one
 * file with the columns, the order and the days of the company's bank. A role
 * that pays and does not approve pays only approved bills, and is shown no
 * account number, on a page or in the file.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  bankControl,
  FILE_VIEW,
  PARTY_ACCOUNT,
  PAY_TO,
  PAYMENT_TYPE,
} from '../helpers/bank-file-designs.js';
import { formWith, withBillControl } from '../helpers/bill-control-world.js';
import { NS, today } from '../helpers/monthly-books-world.js';

const A = '00-1234567-89';
const B = '044 555 0001';

test(
  'BILL-CONTROL-1: the payments of one press are one file for the bank, and who may not read an account number gets none',
  { timeout: 900_000 },
  async (t) => {
    await withBillControl(
      'bank-file',
      async (w) => {
        const supplier = async (name: string, account: string) => {
          const recordId = await w.supplier(name);
          const done = await w.world.invoke('party_update', {
            recordId,
            expectedRevision: 1,
            patch: { [PARTY_ACCOUNT]: account },
          } as never);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          return recordId;
        };
        const a = await supplier('Supplier A', A);
        const b = await supplier('Supplier B', B);
        const c = await supplier('Supplier C', '+46 700 1');
        const bank = w.accounts.get(`${COMPANY} 1010`)!;
        const bills = w.listUrl('custom_office_bill');
        const payments = w.listUrl('custom_office_payment', {
          view: FILE_VIEW,
        });
        const issued = async (who: string, name: string, amount: string) => {
          const id = await w.draft({
            name,
            supplier: who,
            lines: [{ amount }],
          });
          await w.confirm(id, await w.pressIssue(id));
          return id;
        };
        const ticks = (html: string, ids: readonly string[]) =>
          Object.fromEntries(
            ids.map((id) => [
              `tick_${id}`,
              new RegExp(
                `name="tick_${id}" type="checkbox" value="([^"]+)"`,
                'u',
              ).exec(html)?.[1] ?? '1',
            ]),
          );
        // One day for the presses and for what is expected of them.
        const paid = today();
        const asked = {
          tickButton: 'Pay the ticked bills',
          ask_date: paid,
          ask_account: bank,
        };
        const payRun = async (...ids: string[]) => {
          const open = await w.visit(bills);
          const read = await w.visit(bills, {
            ...ticks(open.html, ids),
            ...asked,
            tickStep: 'review',
          });
          return w.visit(bills, { ...read.fields, tickStep: 'press' });
        };
        const linkIn = (html: string) =>
          /href="([^"]+)" data-made-file/u
            .exec(html)?.[1]
            ?.replaceAll('&amp;', '&');
        const download = async (at: string) => {
          const answer = await fetch(
            new URL(`${at}&export=csv`, w.app.baseUrl),
            { headers: { cookie: 'northstar-demo-actor=manager' } },
          );
          assert.match(answer.headers.get('content-type') ?? '', /text\/csv/u);
          return (await answer.text()).replace(/^\uFEFF/u, '');
        };
        const row = (account: string, amount: string) =>
          `${account},${amount},CAD,${paid.split('-').reverse().join('.')},Pay the ticked bills ${paid}\r\n`;
        const HEAD = 'Pay to account,Amount,Currency,Document date,Name\r\n';
        /** Where an account number stands outside the company's own records. */
        const written = async () =>
          (
            await w.asOwner<{ n: string }>(
              `SELECT sum((xpath('/row/n/text()', query_to_xml(format(
                 'SELECT count(*) AS n FROM %I.%I x WHERE strpos(x::text, %L) > 0', schemaname, tablename, $1::text), false, true, '')))[1]::text::bigint)::text AS n
                 FROM pg_tables WHERE schemaname IN ('platform','north_star_internal')`,
              [A],
            )
          )[0]!.n;

        let first = '';
        await t.test(
          'two suppliers in one press: the file has these two, in the bank’s order, days as it writes them',
          async () => {
            const done = await payRun(
              await issued(a, 'One', '100'),
              await issued(a, 'Two', '50.25'),
              await issued(b, 'Three', '25'),
            );
            assert.match(done.text, /Done: 3 rows, CAD 175\.25/u);
            first = linkIn(done.html)!;
            assert.ok(first, 'BILL-CONTROL-1 file: no file of what was made');
            const shown = await w.visit(
              new URL(first, w.app.baseUrl).toString(),
            );
            assert.match(shown.text, /Only the 2 records you chose/u);
            assert.match(shown.text, /Download the file \(2\)/u);
            const before = await written();
            assert.equal(
              await download(first),
              HEAD + row(A, '150.25') + row(B, '25.00'),
            );
            assert.equal(
              await written(),
              before,
              'BILL-CONTROL-1 file: an account number was written down',
            );
          },
        );

        await t.test(
          'a second press on the same day is a file of its own; ticked rows are one too',
          async () => {
            const done = await payRun(await issued(b, 'Four', '10'));
            const second = linkIn(done.html)!;
            assert.equal(await download(second), HEAD + row(B, '10.00'));
            assert.equal(
              await download(first),
              HEAD + row(A, '150.25') + row(B, '25.00'),
              'BILL-CONTROL-1 file: another press is in it',
            );
            const list = await w.visit(payments);
            assert.match(list.text, /Download the file \(3\)/u);
            assert.match(list.text, /Only the ticked rows/u);
            const all = (await w.documents(PAYMENT_TYPE)).filter(
              ({ total }) => total !== '25',
            );
            const only = new URL(payments);
            only.searchParams.set('onlyTicked', 'yes');
            for (const { id } of all) only.searchParams.append('recordId', id);
            const kept = await w.visit(only.toString());
            assert.match(kept.text, /Only the 2 records you chose/u);
            assert.match(kept.html, /only=[^"]*export=csv/u);
            assert.doesNotMatch(kept.html, /data-file-quotes/u);
            // A press with none ticked is no list of everything.
            const none = new URL(payments);
            none.searchParams.set('onlyTicked', 'yes');
            const nothing = await w.visit(none.toString());
            assert.match(nothing.text, /No row was ticked/u);
            assert.doesNotMatch(nothing.html, /export=csv/u);
            // A text that begins like a formula keeps its quote, and is named.
            const plus = linkIn(
              (await payRun(await issued(c, 'Plus', '5'))).html,
            )!;
            assert.match(
              (await w.visit(new URL(plus, w.app.baseUrl).toString())).text,
              /puts a ' in front of them: .*\(Pay to account\)/u,
            );
            assert.equal(
              await download(plus),
              HEAD + row("'+46 700 1", '5.00'),
            );
          },
        );

        await t.test(
          'who pays and does not approve: no yes to give, no unapproved bill to pay, no account number',
          async () => {
            const payer = w.people.also!;
            const waits = await w.draft({
              name: 'Large',
              supplier: a,
              lines: [{ amount: '1200' }],
            });
            await w.askFor(waits);
            assert.deepEqual(await w.waiting(payer, waits), []);
            const decided = await w.waiting(w.people.hana, waits);
            const said = await payer((view) =>
              w.app.runtime.recordApprovals.decide(
                view,
                decided[0]!.approvalId,
                'APPROVED',
                'By myself',
              ),
            );
            assert.notEqual(said, 'decided');
            assert.equal(
              (await w.waiting(w.people.hana, waits)).length,
              1,
              'BILL-CONTROL-1 pay: who only pays gave the yes',
            );
            assert.match(
              (await w.pressIssue(waits)).text,
              /waiting for approval/u,
            );
            const pressed = async (...ids: string[]) => {
              const open = await w.visitAs(payer, bills);
              assert.equal(open.status, 200);
              return w.visitAs(payer, bills, {
                ...ticks(open.html, ids),
                ...asked,
                tickStep: 'review',
              });
            };
            assert.doesNotMatch((await pressed(waits)).html, /1,200\.00/u);
            assert.equal(await w.stateOf(waits), 'none draft');
            const due = await issued(a, 'Five', '30');
            const read = await pressed(due);
            assert.match(read.html, /30\.00/u, 'the role that pays cannot pay');
            assert.ok(!read.html.includes(A));
            const done = await w.visitAs(payer, bills, {
              ...formWith(read.html, 'tickDigest'),
              tickStep: 'press',
            });
            assert.match(done.html, /Done: 1 row, CAD 30\.00/u);
            const link = linkIn(done.html)!;
            // The payments somebody else made have their account numbers.
            for (const at of [first, link]) {
              const page = await w.visitAs(payer, at);
              const file = await w.visitAs(payer, `${at}&export=csv`);
              assert.equal(page.status, 200);
              for (const said of [page.html, file.file ?? file.html])
                assert.ok(
                  !said.includes(A) && !said.includes(B),
                  'BILL-CONTROL-1 file: an account number is shown to who may not read it',
                );
            }
            // Paid by who may not read the number: it is not on the payment, and
            // the page of the file says so to who may.
            const gap = await w.visit(new URL(link, w.app.baseUrl).toString());
            assert.match(gap.text, /Pay to account \(1 row\)/u);
            assert.equal(await download(link), HEAD + row('', '30.00'));
          },
        );
        await t.test(
          'who may not read the agreement is told that a line waits, and not the figure it is compared with',
          async () => {
            const secret = await w.agreement('Secret loom', '7.77', '5');
            const over = await w.draft({
              name: 'Dear',
              supplier: a,
              lines: [
                { amount: '9', price: '9', quantity: '1', agreement: secret },
              ],
            });
            const page = await w.visitAs(w.people.also!, w.page(over));
            assert.match(page.html, /You may not read what these lines/u);
            assert.doesNotMatch(
              page.html,
              /7\.77/u,
              'BILL-CONTROL-1 hidden: the agreed price is told to who may not read it',
            );
            assert.match((await w.visit(w.page(over))).text, /CAD 7\.77/u);
          },
        );
        assert.ok(PAY_TO.startsWith(NS));
      },
      bankControl(),
      { name: 'Pia Payer', role: 'Payer' },
    );
  },
);
