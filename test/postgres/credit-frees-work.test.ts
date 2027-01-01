// postgres-suite: postgres-595 (estimate 200 s)
/**
 * CREDIT-FREES-1 on PostgreSQL, for clocked hours and shares of an agreed
 * price: whatever a void frees, a credit "billed again" frees, and nothing is
 * billed twice when that credit is voided.
 */
import '../helpers/use-books-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CREDIT,
  REPAIR,
  STANDS_STEPS,
} from '../helpers/billed-stands-fixture.js';
import { standsWorld } from '../helpers/billed-stands-world.js';
import { answering } from '../helpers/credit-frees-world.js';
import { field } from '../helpers/proof-names.js';
import { BILL } from '../helpers/proof2-make-contract.js';
import { day } from '../helpers/proof2-make-deal.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';

const said = (run: Promise<unknown>) =>
  run.then(
    () => 'done',
    (error: Error & { sentence?: string }) => error.sentence ?? error.message,
  );

test('hours and shares of a price', { timeout: 900_000 }, (t) =>
  withMakeWorld('credit-frees-work', STANDS_STEPS, async (w) => {
    const o = await standsWorld(w);
    const { issued } = answering(w.app.runtime as never, CREDIT);
    const opened = async (...asked: Parameters<typeof o.repair>) => {
      const one = await o.repair(...asked);
      await o.move(REPAIR, one.id, 'open');
      return one;
    };
    /** All of a bill taken back, line by line, billed again. */
    const credited = async (bill: string, answer: 'bill' | 'notBilled') => {
      const id = await w.create(
        CREDIT,
        { name: 'Credit', currency: 'CAD', document_date: day() },
        { customer: o.customer, invoice: bill },
      );
      for (const [k, line] of (
        await w.linesOf(`${BILL}_lines`, bill)
      ).entries())
        await w.create(
          `${CREDIT}_lines`,
          {
            line_number: String(k + 1),
            item: 'Back',
            amount: String(Number(line.values[field(`${BILL}_lines_amount`)])),
          },
          { parent: id, invoice_line: line.recordId },
        );
      const words = await said(issued(id, answer));
      return { id, words };
    };
    const voidCredit = async (id: string) =>
      said(w.press(`${CREDIT}_action_void`, await w.onRecord(CREDIT, id, {})));
    const live = async (record: string) =>
      (
        await w.pool.query(
          `SELECT 1 FROM platform.open_item_supplied_lines
            WHERE released_at IS NULL AND sources @> $1::jsonb`,
          [JSON.stringify([{ recordId: record }])],
        )
      ).rowCount;

    await t.test(
      'hours: 128.00 again, with what was clocked since',
      async () => {
        const { id } = await opened('Hours', []);
        await o.clocked(id, 120);
        const first = await o.issue((await o.billTime(id)).documentId);
        assert.equal(await o.draftTotal(first), '128.00');
        const credit = await credited(first, 'bill');
        assert.equal(credit.words, 'done');
        await o.clocked(id, 60);
        const again = (await o.billTime(id)).documentId;
        assert.equal(
          await o.draftTotal(again),
          '192.00',
          'the hours were not free',
        );
        await o.issue(again);
        // Three hours are on the new bill, two of them on the credited one.
        assert.match(await voidCredit(credit.id), /would be billed twice/u);
        assert.equal(await o.voidSaid(again), 'done');
        assert.equal(await voidCredit(credit.id), 'done');
        const rest = (await o.billTime(id)).documentId;
        assert.equal(await o.draftTotal(rest), '64.00', 'hours billed twice');
      },
    );

    await t.test(
      'hours: the button and the void of the credit at once',
      async () => {
        for (let k = 0; k < 4; k += 1) {
          const { id } = await opened(`Hours ${String(k)}`, []);
          await o.clocked(id, 120);
          const bill = await o.issue((await o.billTime(id)).documentId);
          const credit = await credited(bill, 'bill');
          // More is clocked, so the new line has another key than the old one.
          await o.clocked(id, 60);
          const [undone] = await Promise.allSettled([
            voidCredit(credit.id),
            o.billTime(id),
          ]);
          const total = (
            await w.pool.query<{ hours: string }>(
              `SELECT coalesce(sum(jsonb_array_length(jsonb_path_query_array(sources, '$[0].entries.keyvalue()'))),0)::text AS hours
               FROM platform.open_item_supplied_lines
              WHERE released_at IS NULL AND sources @> $1::jsonb`,
              [JSON.stringify([{ recordId: id }])],
            )
          ).rows[0]!.hours;
          assert.ok(
            Number(total) <= 2,
            `hours stand on two bills: ${total} ${JSON.stringify(undone)}`,
          );
        }
      },
    );

    await t.test(
      'hours: two credits voided one after the other, with one entry more on the second bill',
      async () => {
        const { id } = await opened('Two credits', []);
        await o.clocked(id, 120);
        const first = await o.issue((await o.billTime(id)).documentId);
        const one = await credited(first, 'bill');
        await o.clocked(id, 60);
        const second = await o.issue((await o.billTime(id)).documentId);
        assert.equal(await o.draftTotal(second), '192.00');
        const two = await credited(second, 'bill');
        assert.equal(two.words, 'done');
        assert.equal(await voidCredit(one.id), 'done');
        assert.match(
          await voidCredit(two.id),
          /would be billed twice/u,
          'two hours stand on two bills',
        );
        assert.equal(
          await o.draftTotal((await o.billTime(id)).documentId),
          '64.00',
        );
      },
    );

    await t.test(
      'shares: the last one is free again; an earlier one waits',
      async () => {
        const one = await opened('Shares', [], '1000');
        const first = await o.issue((await o.billAgreed(one, '40')).documentId);
        const rest = await o.issue((await o.billAgreed(one, '100')).documentId);
        const early = await credited(first, 'bill');
        assert.match(
          early.words,
          /^A later part of the agreed price of .+ is billed on .+\. Parts are taken back last first/u,
          'an earlier share was freed under a later one',
        );
        const late = await credited(rest, 'bill');
        assert.equal(late.words, 'done');
        const again = (await o.billAgreed(one, '100')).documentId;
        assert.equal(await o.draftTotal(again), '600.00');
        await o.issue(again);
        assert.match(await voidCredit(late.id), /would be billed twice/u);
        assert.equal(await live(one.line!), 2);
      },
    );

    await t.test(
      'credited whole and free: the repair can be cancelled either way',
      async () => {
        const { id } = await opened('Cancelled', ['182']);
        const bill = await o.issue((await o.billCosts(id)).documentId);
        assert.equal((await credited(bill, 'bill')).words, 'done');
        assert.equal(
          await o.draftTotal((await o.billCosts(id)).documentId),
          '182.00',
        );
      },
    );
  }),
);
