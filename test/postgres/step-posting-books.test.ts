// postgres-suite: postgres-426 (estimate 236 s)
/**
 * STEPS-2 (c): the invoice a list issues posts to the books with its tax. The
 * list dates the invoice it makes, the person reads the tax and the accounts
 * before the yes, and the posting balances. A closed period and an account
 * changed since the review stop the whole list; and lists beside Issue by hand
 * neither wait for ever nor lose a number.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import { NS } from '../agent/agent-world.js';
import { docgenBillPosting } from '../helpers/docgen-fixture.js';
import { clicksOn } from '../helpers/happened-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import {
  dateInvoice,
  postingBefore,
  postingRelease,
} from '../helpers/step-posting-fixture.js';
import { stepPostingWorld } from '../helpers/step-posting-world.js';

test('a list issues into the books, or does nothing', async (t) => {
  const [posting, tax] = docgenBillPosting();
  const before = postingBefore([tax!, posting!]);
  const s = await stepPostingWorld(
    'step-posting-books',
    postingRelease(before, [dateInvoice(before)]),
  );
  await s.stock('100');
  await s.books();
  const { review, confirm, newOrder, left } = s;
  const parts = {
    kind: `${NS}:option.custom_work_order_lines_kind_parts`,
  };
  const finish = (id: string) => review('work_order', 'finish', id);
  /** What the books hold: each account's balance, in cents. */
  const books = async () => {
    const { rows } = await s.admin.query<{ code: string; amount: string }>(
      `SELECT a.account_code AS code,
              sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS amount
         FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,account_id)
        GROUP BY 1 ORDER BY 1`,
    );
    return Object.fromEntries(rows.map(({ code, amount }) => [code, amount]));
  };
  const unbalanced = () =>
    s.count(
      `SELECT count(*) AS n FROM (SELECT entry_id FROM platform.ledger_lines GROUP BY entry_id
         HAVING sum(CASE side WHEN 'D' THEN amount ELSE -amount END)<>0) odd`,
    );
  const nothing = (onHand: number) => ({
    stage: 'open',
    slips: [],
    invoices: [],
    onHand,
  });
  const why = (prepared: Awaited<ReturnType<typeof finish>>) =>
    JSON.stringify(
      prepared.review.actionLines?.map((line) => [
        line.outcome,
        String((line.refusal as Error | undefined)?.stack),
      ]),
    );

  await t.test(
    'B1: the person reads the tax and the accounts; exactly that is posted, balanced and dated today',
    async () => {
      const { id } = await newOrder('B1', [['2', '100']], parts);
      const prepared = await finish(id);
      assert.ok(prepared.grant, why(prepared));
      const lines = prepared.review.actionLines!;
      assert.ok(
        lines.some((line) => line.madeBy && line.sets?.today),
        'the date of the invoice is not shown',
      );
      const { summary, rows } = lines.at(-1)!.figures!;
      assert.match(summary, /CAD 105\.00/u);
      assert.match(JSON.stringify(rows), /4000/u, JSON.stringify(rows));
      const done = await confirm('work_order', 'finish', prepared);
      assert.equal(done.outcome, 'done', done.why);
      assert.deepEqual(await left('B1', id), {
        stage: 'done',
        slips: ['taken'],
        invoices: [['FN-000001', '105', 'open']],
        onHand: 98,
      });
      assert.deepEqual(await books(), {
        '1100': '10500',
        '2100': '-500',
        '4000': '-10000',
      });
      assert.equal(await unbalanced(), 0);
    },
  );

  await t.test(
    'B2: another account between the review and the press: nothing is posted, and the person reads the new one',
    async () => {
      const { id } = await newOrder('B2', [['1', '50']], parts);
      const prepared = await finish(id);
      assert.ok(prepared.grant, why(prepared));
      const held = await books();
      await s.admin.query(
        `UPDATE platform.ledger_accounts SET active=false WHERE account_code='4000'`,
      );
      await s.addAccount('4100', 'revenue');
      const refused = await confirm('work_order', 'finish', prepared);
      assert.deepEqual(
        await left('B2', id),
        nothing(98),
        'posted to an account nobody read',
      );
      assert.equal(
        refused.outcome,
        'MODULE_LINKED_STEP_REFUSED:stale',
        refused.why,
      );
      assert.deepEqual(await books(), held);
      const again = await finish(id);
      assert.match(
        JSON.stringify(again.review.actionLines!.at(-1)!.figures!.rows),
        /4100/u,
      );
      const done = await confirm('work_order', 'finish', again);
      assert.equal(done.outcome, 'done', done.why);
      assert.deepEqual((await left('B2', id)).invoices, [
        ['FN-000002', '52.5', 'open'],
      ]);
    },
  );

  await t.test(
    'B3: the period is closed between the review and the press: nothing is taken, no number is used, and the review says why',
    async () => {
      const { id } = await newOrder('B3', [['1', '10']], parts);
      const prepared = await finish(id);
      assert.ok(prepared.grant, why(prepared));
      const held = await books();
      const close = (through: string | null) =>
        setClosedThroughAsOwner(
          s.admin,
          'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
          [s.company, through],
        );
      await close('2099-12-31');
      const refused = await confirm('work_order', 'finish', prepared);
      assert.notEqual(refused.outcome, 'done');
      assert.deepEqual(
        await left('B3', id),
        nothing(97),
        'the parts are gone although the period is closed',
      );
      assert.deepEqual(await books(), held);
      const told = await finish(id);
      assert.equal(told.grant, undefined, 'a yes nobody can carry out');
      assert.match(
        (await s.page(id)).text,
        /Nothing was done\. The books are closed through 2099-12-31, and the invoice is dated in the closed period\..*ask your bookkeeper to open the period; then press “Finish” again\./u,
      );
      // Done as the sentence says: the period is open, and Finish is pressed.
      await close(null);
      const done = await confirm('work_order', 'finish', await finish(id));
      assert.equal(done.outcome, 'done', done.why);
      assert.deepEqual(
        (await left('B3', id)).invoices,
        [['FN-000003', '10.5', 'open']],
        'a refused list left a gap in the numbers',
      );
    },
  );

  await t.test(
    'B7: no active account, and no account for the tax: each refusal says which, and once it is set up the job is Done',
    async () => {
      const { id } = await newOrder('B7', [['1', '10']], parts);
      const set = (sql: string) => s.admin.query(sql);
      const active = (value: boolean) =>
        set(
          `UPDATE platform.ledger_accounts SET active=${String(value)} WHERE account_code='2100'`,
        );
      await active(false);
      assert.match(
        (await s.page(id)).text,
        /Nothing was done\. This posting needs an active account\. Ask your bookkeeper/u,
      );
      await active(true);
      const { rows } = await s.admin.query(
        `DELETE FROM platform.ledger_account_bindings WHERE qualifier='ca.gst' RETURNING *`,
      );
      const bound = rows[0] as Record<string, unknown>;
      assert.match(
        (await s.page(id)).text,
        /Nothing was done\. No account is set up for the tax ca\.gst\. Ask your bookkeeper to choose the account of that tax for this company; then press “Finish” again\./u,
      );
      const names = Object.keys(bound);
      await s.admin.query(
        `INSERT INTO platform.ledger_account_bindings(${names.join(',')}) VALUES (${names.map((_, at) => `$${String(at + 1)}`).join(',')})`,
        Object.values(bound),
      );
      const held = await s.count(
        'SELECT count(*) AS n FROM platform.ledger_entries',
      );
      // The very request twice at once, and once more: it is posted once.
      const prepared = await finish(id);
      const key = randomUUID();
      const press = () => confirm('work_order', 'finish', prepared, key);
      await Promise.all([press(), press()]);
      const last = await press();
      assert.equal(last.outcome, 'done', last.why);
      assert.equal(
        await s.count('SELECT count(*) AS n FROM platform.ledger_entries'),
        held + 1,
        'the same request posted twice',
      );
      assert.deepEqual((await left('B7', id)).invoices, [
        ['FN-000004', '10.5', 'open'],
      ]);
    },
  );

  await t.test(
    'B4: six lists, open reviews and three invoices issued by hand at once: each is done or told to try again, numbers run on without a gap, and every entry balances',
    async () => {
      const orders = await Promise.all(
        [1, 2, 3, 4, 5, 6].map((n) =>
          newOrder(`B4-${String(n)}`, [['1', String(n)]], parts),
        ),
      );
      const byHand: Awaited<ReturnType<typeof s.draftByHand>>[] = [];
      for (const n of [7, 8, 9]) {
        const { id } = await newOrder(
          `B4-${String(n)}`,
          [['1', String(n)]],
          parts,
        );
        byHand.push(await s.draftByHand(`B4-${String(n)}`, id));
      }
      const prepared = [];
      for (const { id } of orders) prepared.push(await finish(id));
      const began = Date.now();
      const [answers, issued] = await Promise.all([
        Promise.all(
          prepared.map((one) =>
            confirm('work_order', 'finish', one, randomUUID()),
          ),
        ),
        Promise.all(byHand.map((issue) => issue())),
        ...orders.map(({ id }) => finish(id).catch(() => null)),
      ]);
      const took = Date.now() - began;
      t.diagnostic(
        `six lists with six reviews beside them: ${String(took)} ms, ${JSON.stringify([answers.map(({ outcome }) => outcome), issued])}`,
      );
      assert.ok(took < 60_000, `waited ${String(took)} ms`);
      for (const [at, answer] of answers.entries())
        if (answer.outcome !== 'done')
          assert.deepEqual(
            {
              ...(await left(`B4-${String(at + 1)}`, orders[at]!.id)),
              onHand: 0,
            },
            nothing(0),
          );
      const numbers = [];
      for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9])
        for (const [number, , state] of await s.invoices(`B4-${String(n)}`))
          if (state === 'open') numbers.push(number);
      assert.deepEqual(
        numbers.sort(),
        numbers.map((_, at) => `FN-${String(at + 5).padStart(6, '0')}`),
      );
      assert.equal(
        numbers.length,
        [...answers.map(({ outcome }) => outcome), ...issued].filter(
          (outcome) => outcome === 'done',
        ).length,
      );
      assert.ok(numbers.length > 0);
      assert.equal(await unbalanced(), 0);
    },
  );

  await t.test(
    'B5: on the page: every step in order with the figures before the yes; the finished record says which button undoes which step',
    async () => {
      const { id } = await newOrder('B5', [['1', '20']], parts);
      const shown = await s.page(id);
      const text = (html: string) =>
        html
          .replace(/<(script|style)[^>]*>.*?<\/\1>/gsu, '')
          .replace(/<[^>]+>/gu, ' ')
          .replace(/\s+/gu, ' ');
      const dir = process.env.STEP_PAGES;
      const keep = (name: string, html: string) =>
        dir ? writeFileSync(`${dir}/${name}.html`, html) : undefined;
      keep('review', shown.html);
      const said = text(shown.html);
      const at = [
        /set Closed on on this work order to \d{4}-\d\d-\d\d \(today\), before everything else/u,
        /take the parts of that slip from stock/u,
        /set Document date on the invoice it makes to \d{4}-\d\d-\d\d \(today\)\./u,
        /also issue the Invoice \(Issue\): .*?CAD 21\.00/u,
      ].map((words) => words.exec(said)?.index ?? -1);
      assert.ok(!at.includes(-1), `${JSON.stringify(at)} ${said}`);
      assert.deepEqual(
        at,
        at.toSorted((a, b) => a - b),
      );
      assert.match(said, /Issue: what is posted/u);
      assert.doesNotMatch(
        said,
        /Nothing leaves stock|The draft is not issued/u,
        'the page denies what a later step does',
      );
      assert.equal(said.split('Invoice: Lines').length, 2, 'the lines twice');
      await shown.confirm();
      assert.equal((await left('B5', id)).stage, 'done');
      const { html } = await shown.record();
      keep('record', html);
      assert.match(
        text(html),
        /No button undoes all of it at once\..*Void the Invoice FN-\d{6}, on its own page, or credit it\..*Put the parts back that are still out/u,
      );
    },
  );

  await t.test(
    'B6: by clicking: a person opens the job, presses Finish, reads the figures and confirms once',
    async () => {
      const { id } = await newOrder('B6', [['1', '30']], parts);
      const { entry, queryGateway, operationGateway, operationMediation } =
        s.world.runtime;
      const server = createSurfaceRuntimeServer(entry, {
        queryGateway,
        operationGateway,
        operationMediation,
      });
      await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
      const { port } = server.address() as AddressInfo;
      const { o, close } = await clicksOn(`http://127.0.0.1:${String(port)}`);
      try {
        await o.home();
        await o.sidebar('Work order');
        await o.open('B6');
        await o.press('Finish');
        assert.match(await o.text(), /Total CAD 31\.50/u);
        assert.deepEqual((await left('B6', id)).slips, []);
        await o.press('Confirm Finish');
        assert.match(await o.text(), /Finish complete\./u);
        const done = await left('B6', id);
        assert.deepEqual(
          [done.stage, done.slips, done.invoices.map((row) => row.slice(1))],
          ['done', ['taken'], [['31.5', 'open']]],
        );
        o.assertClean('while the job is finished');
      } catch (error) {
        (error as Error).message += `\n${await o.text().catch(() => '')}`;
        throw error;
      } finally {
        await close();
        server.closeAllConnections();
        server.close();
      }
    },
  );

  await t.test(
    'B8: a list with one journal entry takes the turn of the number series before it touches the stock, as Issue by hand takes it before the books',
    async () => {
      const { id } = await newOrder('B8', [['1', '10']], parts);
      const prepared = await finish(id);
      assert.ok(prepared.grant, why(prepared));
      const issuing = await s.admin.connect();
      try {
        await issuing.query('BEGIN');
        await issuing.query(
          `SELECT pg_advisory_xact_lock(hashtextextended('northstar.openitem:number:' || tenant_id || ':' || environment_id || ':' || legal_entity_id || ':' || sequence_id,0))
             FROM platform.open_item_number_counters`,
        );
        const list = confirm('work_order', 'finish', prepared);
        let waits = 0;
        for (let at = 0; at < 400 && !waits; at += 1) {
          await new Promise((next) => setTimeout(next, 10));
          waits = await s.count(
            'SELECT count(*) AS n FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid))>0',
          );
        }
        assert.equal(waits, 1, 'the list never waited');
        const free = await s.admin.query(
          `SELECT 1 FROM ${s.table(`${NS}:entity.item`)} WHERE record_id=$1 FOR UPDATE SKIP LOCKED`,
          [s.item],
        );
        assert.equal(free.rowCount, 1, 'the list has the stock and waits');
        await issuing.query('COMMIT');
        const done = await list;
        assert.equal(done.outcome, 'done', done.why);
      } finally {
        issuing.release();
      }
    },
  );
});
