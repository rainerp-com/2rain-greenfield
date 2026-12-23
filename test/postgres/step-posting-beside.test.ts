// postgres-suite: postgres-902 (estimate 180 s)
/**
 * LEDGER-ENTRIES-1: a list that writes two journal entries, beside the real
 * postings of other people at that very moment. Each of them stands at the
 * books with all its rows, and then the list comes: nobody is ended by the
 * database, each posting is done, and the list is done. And the one pair that
 * cannot both go on, Issue by hand of the draft the list bills onto: one of the
 * two reads that he may try again.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { submitSurfaceRuntimeIntent } from '../../apps/web/src/surface-runtime.js';
import { NS } from '../agent/agent-world.js';
import { withReceiptBooks } from '../helpers/builder-stock-books.js';
import { docgenBillPosting } from '../helpers/docgen-fixture.js';
import { seedInventoryValuation } from '../helpers/inventory-valuation-fixture.js';
import {
  dateInvoice,
  ISSUE,
  postingBefore,
  postingRelease,
  settleSteps,
} from '../helpers/step-posting-fixture.js';
import { stepPostingWorld, textOf } from '../helpers/step-posting-world.js';

test('a list with two journal entries, beside the postings of other people', async (t) => {
  const [posting, tax] = docgenBillPosting();
  const before = postingBefore([tax!, posting!], { costed: true, ways: true });
  const s = await stepPostingWorld(
    'step-posting-beside',
    postingRelease(
      before,
      [dateInvoice(before), ...settleSteps(before)],
      withReceiptBooks,
    ),
  );
  await s.books();
  await s.costedStock();
  const { admin, company, confirm, item, review, van, world } = s;
  const parts = { kind: `${NS}:option.custom_work_order_lines_kind_parts` };
  const order = async (label: string) =>
    (await s.newOrder(label, [['1', '20']], parts)).id;
  const finish = (id: string) => review('work_order', 'finish', id);
  const deadlocks = () =>
    s.count(
      'SELECT deadlocks AS n FROM pg_stat_database WHERE datname=current_database()',
    );
  const entries = () =>
    s.count('SELECT count(*) AS n FROM platform.ledger_entries');
  /** Until so many connections wait for a lock of another one. */
  const waiting = async (wanted: number) => {
    for (let at = 0; at < 400; at += 1) {
      const blocked = await s.count(
        'SELECT count(*) AS n FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid))>0',
      );
      if (blocked >= wanted) return;
      await new Promise((next) => setTimeout(next, 10));
    }
    assert.fail(`never ${String(wanted)} connections waiting`);
  };
  /** Holds the books of the company until it is told to let go. */
  const atTheBooks = async () => {
    const gate = await admin.connect();
    await gate.query('BEGIN');
    await gate.query(
      'SELECT 1 FROM platform.ledger_companies WHERE company_id=$1 FOR UPDATE',
      [company],
    );
    return async () => {
      await gate.query('ROLLBACK');
      gate.release();
    };
  };
  const supplier = (
    await admin.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${s.table(`${NS}:entity.party`)} LIMIT 1`,
    )
  ).rows[0]!.id;

  /** A receipt with a cost, ordered and typed; the press that posts it. */
  const receipt = async () => {
    let post: (() => Promise<unknown>) | undefined;
    const stop = new Error('typed');
    await seedInventoryValuation(
      {
        item,
        location: van,
        customer: supplier,
        scope: company,
        create: (local, values, relations) =>
          world.create(local, values, relations),
        invoke: (local, input) => {
          if (local !== 'goods_receipt_post') return world.invoke(local, input);
          post = () => world.invoke(local, input);
          throw stop;
        },
      },
      { costs: ['10'] },
    ).catch((error: unknown) => {
      if (error !== stop) throw error;
    });
    return post!;
  };

  const others: readonly {
    readonly who: string;
    /** What the press leaves in the journal. */
    readonly writes: number;
    readonly ready: () => Promise<() => Promise<unknown>>;
  }[] = [
    {
      who: 'Issue by hand of another job',
      writes: 1,
      ready: async () => {
        const issue = await s.draftByHand('B-issue', await order('B-issue'));
        return async () => assert.equal(await issue(), 'done');
      },
    },
    {
      who: 'Void of an invoice',
      writes: 1,
      ready: async () => {
        const id = await order('B-void');
        assert.equal(await (await s.draftByHand('B-void', id))(), 'done');
        const invoice = await s.invoiceOf('B-void');
        return () =>
          s.press('invoice', 'action_void', invoice, { arguments: {} });
      },
    },
    {
      who: 'a slip by hand of the same item',
      writes: 1,
      ready: async () => {
        const id = await order('B-slip');
        return () => s.takeByHand(id);
      },
    },
    {
      who: 'a goods receipt of the same item, with its cost',
      writes: 1,
      ready: receipt,
    },
  ];
  for (const [at, { who, writes, ready }] of others.entries())
    await t.test(
      `B${String(at + 1)}: beside ${who}: both are done, and the database ended nobody`,
      async () => {
        const press = await ready();
        const id = await order(`B${String(at)}`);
        const prepared = await finish(id);
        assert.ok(prepared.grant);
        const [ended, held] = [await deadlocks(), await entries()];
        const letGo = await atTheBooks();
        let finallyLetGo = letGo;
        try {
          const single = press();
          await waiting(1);
          const list = confirm('work_order', 'finish', prepared);
          await waiting(2);
          await letGo();
          finallyLetGo = () => Promise.resolve();
          await single;
          let done = await list;
          // The other took or brought the same item: its cost is another one
          // now, and the person reads it before he says yes again.
          if (done.outcome === 'MODULE_LINKED_STEP_REFUSED:stale')
            done = await confirm('work_order', 'finish', await finish(id));
          assert.equal(done.outcome, 'done', done.why);
        } finally {
          await finallyLetGo();
        }
        assert.equal(await deadlocks(), ended);
        assert.equal(await entries(), held + writes + 2);
      },
    );

  /** Issue on the page of an invoice: its review, or the answer to the yes. */
  const issuePage = async (
    recordId: string,
    more: Record<string, string> = {},
  ) => {
    const { entry, queryGateway, operationGateway, operationMediation } =
      world.runtime;
    const query = new URLSearchParams({
      surface: `${NS}:surface.custom_invoice_detail`,
      recordId,
      [`${NS}:parameter.custom_invoice_get_legal_entity_scope`]: company,
    });
    const { html } = await entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) =>
        submitSurfaceRuntimeIntent(
          view,
          `/?${query.toString()}`,
          {
            recordId,
            operationId: ISSUE,
            idempotencyKey: randomUUID(),
            ...more,
          },
          { queryGateway, operationGateway, operationMediation },
        ),
    );
    return html;
  };
  for (const victim of ['the list', 'the person at the invoice'] as const)
    await t.test(
      `B5: Issue by hand of the draft that the list bills onto: only one can go on. Here ${victim} reads “try again”, and nothing of his is written`,
      async () => {
        const label = victim === 'the list' ? 'B5a' : 'B5b';
        const id = await order(label);
        const invoice = await s.billByHand(label, id);
        // A line that is not on the draft yet: the list puts it there.
        await s.create(
          'work_order_lines',
          {
            line_number: '2',
            part: `${label} 2`,
            qty: '1',
            amount: '5',
            done_on: '2026-01-05',
            ...parts,
          },
          { parent: id, item },
        );
        const prepared = await finish(id);
        assert.ok(prepared.grant);
        const grant = await issuePage(invoice);
        const field = (name: string) =>
          new RegExp(`name="${name}" value="([^"]+)"`, 'u').exec(grant)![1]!;
        const yes = {
          confirmationGrant: field('confirmationGrant'),
          idempotencyKey: field('idempotencyKey'),
        };
        const [ended, held] = [await deadlocks(), await entries()];
        const letGo = await atTheBooks();
        const list = confirm('work_order', 'finish', prepared);
        await waiting(1);
        const byHand = issuePage(invoice, yes);
        await waiting(2);
        // The database asks after a second of waiting who waits for whom.
        if (victim === 'the list')
          await new Promise((next) => setTimeout(next, 1_500));
        await letGo();
        const [done, page] = await Promise.all([list, byHand]);
        const said = textOf(page);
        assert.equal(await deadlocks(), ended + 1);
        if (victim === 'the list') {
          assert.equal(
            done.outcome,
            'MODULE_LINKED_STEP_REFUSED:tryAgain',
            done.why,
          );
          assert.equal(await entries(), held + 1);
          assert.equal(await s.stateOf('work_order', id), 'open');
        } else {
          assert.equal(done.outcome, 'done', done.why);
          assert.match(
            said,
            /Issue: not done This changed while you confirmed it, so nothing was done here\..*try again\./u,
          );
          assert.equal(await entries(), held + 2);
          assert.equal(await s.stateOf('work_order', id), 'done');
        }
      },
    );
});
