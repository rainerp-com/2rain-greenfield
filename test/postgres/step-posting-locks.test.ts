// postgres-suite: postgres-183 (estimate 180 s)
/**
 * STEPS-2, S2: a company that keeps its stock in the books. A slip at its cost
 * and an invoice each write a journal entry, and the journal takes one in a
 * transaction (ADR-0093), so a list that does both is refused here, in words
 * that lead to the job being Done. And opening its review never stops Issue by
 * hand: both take the number series before the books, whatever is posted first.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { NS } from '../agent/agent-world.js';
import { withReceiptBooks } from '../helpers/builder-stock-books.js';
import { docgenBillPosting } from '../helpers/docgen-fixture.js';
import {
  dateInvoice,
  postingBefore,
  postingRelease,
  settleSteps,
} from '../helpers/step-posting-fixture.js';
import { stepPostingWorld } from '../helpers/step-posting-world.js';

test('a list with a costed slip and an invoice, beside Issue by hand', async (t) => {
  const [posting, tax] = docgenBillPosting();
  const before = postingBefore([tax!, posting!], { costed: true, ways: true });
  const s = await stepPostingWorld(
    'step-posting-locks',
    postingRelease(
      before,
      [dateInvoice(before), ...settleSteps(before)],
      withReceiptBooks,
    ),
  );
  await s.books();
  await s.costedStock();
  const { review, newOrder, left } = s;
  const parts = { kind: `${NS}:option.custom_work_order_lines_kind_parts` };
  const entries = () =>
    s.count('SELECT count(*) AS n FROM platform.ledger_entries');
  /** Until so many connections wait for a lock of another one. */
  const waiting = async (wanted: number) => {
    for (let at = 0; at < 200; at += 1) {
      const blocked = await s.count(
        `SELECT count(*) AS n FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid))>0`,
      );
      if (blocked >= wanted) return;
      await new Promise((next) => setTimeout(next, 50));
    }
    assert.fail(`never ${String(wanted)} connections waiting`);
  };

  await t.test(
    'L1: the cost of the parts and the invoice are two journal entries: the page says so, nothing of either stays, and by their own buttons the job is Done',
    async () => {
      const { id } = await newOrder('L1', [['1', '20']], parts);
      const [held, had] = [await entries(), await s.onHand()];
      const shown = await s.page(id);
      assert.match(
        shown.text,
        /Nothing was done\. “Finish” takes parts at their cost and issues the invoice, and this company books both\. The books take one entry at a time, so “Finish” can never do both here\./u,
      );
      assert.doesNotMatch(shown.text, /Confirm Finish/u);
      assert.deepEqual(
        [await entries(), await s.onHand(), await left('L1', id)],
        [held, had, { stage: 'open', slips: [], invoices: [], onHand: had }],
        'the stock engine kept what the list gave back',
      );
      assert.equal(await (await s.draftByHand('L1', id))(), 'done');
      await s.press('work_order', 'action_write_off', id);
      await s.takeByHand(id);
      assert.equal(await entries(), held + 2);
      assert.deepEqual(await left('L1', id), {
        stage: 'done',
        slips: ['taken'],
        invoices: [['FN-000001', '21', 'open']],
        onHand: had - 1,
      });
    },
  );

  await t.test(
    'L2: somebody opens the review of such a list while another person issues an invoice of the same customer: the invoice is issued, and the review answers',
    async () => {
      const { id: other } = await newOrder('L2b', [['1', '20']], parts);
      const issueByHand = await s.draftByHand('L2b', other);
      const { id } = await newOrder('L2a', [['1', '30']], parts);
      const gate = await s.admin.connect();
      try {
        await gate.query('BEGIN');
        await gate.query(
          'SELECT 1 FROM platform.open_item_number_counters FOR UPDATE',
        );
        const byHand = issueByHand();
        await waiting(1);
        const opened = review('work_order', 'finish', id);
        await waiting(2);
        await gate.query('COMMIT');
        const [issued, prepared] = await Promise.all([byHand, opened]);
        const answer = prepared.review.actionLines!.at(-1)!;
        assert.deepEqual(
          [issued, answer.outcome],
          ['done', 'rule'],
          'the review and Issue by hand stopped each other',
        );
        assert.match(
          (answer.refusal as Error).message,
          /oneEntryPerTransaction/u,
        );
      } finally {
        gate.release();
      }
    },
  );
});
