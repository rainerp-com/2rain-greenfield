// postgres-suite: postgres-560 (estimate 200 s)
/**
 * CUSTOMER-TERMS-1 on PostgreSQL: when an invoice made by a button is due.
 * The company gives 30 days, the client Mills 14, order 77 of Mills 45. The
 * day is worked out when a person issues, from what the review said, and
 * stays. Every press goes through the operation its page sends.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billing,
  CLIENT,
  INVOICE,
  office,
  ORDER,
  refusal,
  terms,
} from '../helpers/customer-terms-world.js';
import { withProofWorld, words } from '../helpers/proof-world.js';
import { COMPANY } from '../agent/agent-world.js';

const END = 'due_at_the_end_of_the_next_month';

test('days to pay on an invoice', { timeout: 900_000 }, (t) =>
  withProofWorld('customer-terms', [...billing(), terms()], async (w) => {
    await w.books();
    const o = office(w);

    const mills = await o.client('Mills', { days_to_pay: '14' });
    const other = await o.client('Other');

    let first = '';
    await t.test('30, 14 and 45 days from 3 June', async () => {
      const plain = await o.issue(
        await o.bill(await o.job(other, 'Order 5')),
        '2026-06-03',
      );
      assert.equal(plain.due, '2026-07-03');
      assert.match(
        plain.read.summary,
        /Due 2026-07-03: 30 days, as the company says\. Asked in this order: the date typed on the draft itself, else the Job or Charge it is made from, else the Client, else the company \(30 days\)\./u,
      );
      first = await o.bill(await o.job(mills, 'Order 76'));
      const agreed = await o.issue(first, '2026-06-03');
      assert.equal(agreed.due, '2026-06-17');
      assert.match(agreed.read.summary, /14 days, as the Client says/u);
      const own = await o.issue(
        await o.bill(await o.job(mills, 'Order 77', { days_to_pay: '45' })),
        '2026-06-03',
      );
      assert.equal(own.due, '2026-07-18');
      assert.match(own.read.summary, /45 days, as the Job says/u);
    });

    await t.test('60 days from 10 June move nothing issued', async () => {
      const read = await (async () => {
        const invoice = await o.bill(await o.job(mills, 'Order 78'));
        await w.edit(INVOICE, invoice, { document_date: '2026-06-10' });
        return { invoice, review: await o.review(invoice) };
      })();
      await w.edit(CLIENT, mills, { days_to_pay: '60' });
      assert.equal(await o.due(first), '2026-06-17');
      // Read with 14, confirmed after the change: refused, then read again.
      assert.match(
        await refusal(o.confirm(read.review)),
        /it is due 2026-08-09 now, not 2026-06-24/u,
      );
      assert.equal(await o.due(read.invoice), null);
      await o.confirm(await o.review(read.invoice));
      assert.equal(await o.due(read.invoice), '2026-08-09');
      await assert.rejects(w.edit(INVOICE, first, { due_date: '2026-12-31' }));
      assert.equal(await o.due(first), '2026-06-17');
      await w.edit(CLIENT, mills, { days_to_pay: '14' });
    });

    await t.test('0 is an answer, empty is none', async () => {
      const cash = await o.client('Cash', { days_to_pay: '0' });
      const now = await o.issue(
        await o.bill(await o.job(cash, 'Order 80')),
        '2026-06-03',
      );
      assert.equal(now.due, '2026-06-03');
    });

    await t.test('the last day of the next month', async () => {
      const month = await o.client('Month', { [END]: true });
      for (const [day, due] of [
        ['2026-06-03', '2026-07-31'],
        ['2026-01-31', '2026-02-28'],
      ] as const) {
        const { due: stored } = await o.issue(
          await o.bill(await o.job(month, `Order of ${day}`)),
          day,
        );
        assert.equal(stored, due);
      }
      const both = await o.client('Both', { days_to_pay: '14', [END]: true });
      const invoice = await o.bill(await o.job(both, 'Order 81'));
      await w.edit(INVOICE, invoice, { document_date: '2026-06-03' });
      assert.match(
        await refusal(o.review(invoice)),
        /The Client says two things/u,
      );
      // The way out: a date typed on the draft.
      await w.edit(INVOICE, invoice, { due_date: '2026-06-20' });
      const read = await o.review(invoice);
      assert.match(read.summary, /Due 2026-06-20, as typed on the draft/u);
      await o.confirm(read);
      assert.equal(await o.due(invoice), '2026-06-20');
    });

    const amounts = async (invoice: string) =>
      (await w.linesOf(INVOICE, invoice))
        .map(({ values }) =>
          String(values[`northstar.app:field.${INVOICE}_lines_item`]),
        )
        .sort();
    await t.test('several orders: one draft for each answer', async () => {
      const acme = await o.client('Acme', { days_to_pay: '14' });
      const a = await o.order(acme, 'A', '2026-05-02');
      await o.order(acme, 'B', '2026-05-03', { days_to_pay: '45' });
      await o.order(acme, 'C', '2026-05-04');
      await o.order(acme, 'D', '2026-05-05', { days_to_pay: '45' });
      const invoice = await o.invoice(acme, 'May');
      const { notes } = await o.collect(invoice);
      assert.deepEqual(await amounts(invoice), ['A', 'C']);
      const said = (notes ?? []).join(' ');
      assert.match(
        said,
        /The days to pay differ, so there is a draft for each\. This one is due after 14 days: A \(charge\), C \(charge\)\. Another draft with the same period is due after 45 days: B \(charge\), D \(charge\)\./u,
      );
      const { rows } = await w.pool.query<{ item: string; lines: string }>(
        `SELECT item_id::text AS item, count(*)::text AS lines FROM platform.open_item_supplied_lines
          WHERE counterparty_id=$1 AND released_at IS NULL GROUP BY 1`,
        [acme],
      );
      assert.equal(rows.length, 2);
      const second = rows.find((row) => row.item !== invoice)!.item;
      assert.deepEqual(await amounts(second), ['B', 'D']);
      assert.equal(await o.value(INVOICE, second, 'name'), 'May');
      assert.equal(await o.value(INVOICE, second, 'period_to'), '2026-05-31');
      // Pressed again nothing moves.
      assert.match(
        await refusal(o.collect(invoice)),
        /Nothing new to collect/u,
      );
      // Agreed anew on A: only A goes to a draft of its own.
      await w.edit(ORDER, a, { days_to_pay: '7' });
      await o.collect(invoice);
      assert.deepEqual(await amounts(invoice), ['C']);
      assert.equal((await o.issue(invoice, '2026-06-03')).due, '2026-06-17');
      assert.equal((await o.issue(second, '2026-06-03')).due, '2026-07-18');
    });

    await t.test(
      'one draft whose orders say different days is not issued',
      async () => {
        const zeta = await o.client('Zeta');
        await o.order(zeta, 'E', '2026-05-02');
        await o.order(zeta, 'F', '2026-05-03', { days_to_pay: '45' });
        const invoice = await o.invoice(zeta, 'May');
        // A date typed on it holds for all of it; taken off, nothing is guessed.
        await w.edit(INVOICE, invoice, { due_date: '2026-06-30' });
        await o.collect(invoice);
        assert.deepEqual(await amounts(invoice), ['E', 'F']);
        await w.edit(INVOICE, invoice, {
          due_date: null,
          document_date: '2026-06-03',
        });
        assert.match(
          await refusal(o.review(invoice)),
          /different days to pay: due 2026-07-03 and 2026-07-18\. Make a draft for each/u,
        );
        await o.collect(invoice);
        assert.deepEqual(await amounts(invoice), ['E']);
      },
    );

    await t.test('who owes us counts from the stored date', async () => {
      const page = words(
        await (
          await fetch(
            new URL(
              `/?openAccounts=receivable&company=${COMPANY}&account=${mills}&day=2026-06-20`,
              w.app.baseUrl,
            ),
            { headers: { cookie: 'northstar-demo-actor=manager' } },
          )
        ).text(),
      );
      assert.match(page, /2026-06-17/u, page.slice(0, 1500));
    });
  }),
);
