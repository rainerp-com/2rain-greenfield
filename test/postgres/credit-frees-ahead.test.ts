// postgres-suite: postgres-596 (estimate 160 s)
/**
 * CREDIT-FREES-1 on PostgreSQL: rent of 1,000.00 and its waiver of 12 %,
 * 120.00, stand on two lines of one invoice. A credit of one line frees only
 * that line, and what is due for it now is billed.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { AHEAD, withAheadHires } from '../helpers/credit-ahead-world.js';
import { answering, type Answer } from '../helpers/credit-frees-world.js';
import { readyPages } from '../helpers/ready-to-bill.js';

const NS = 'northstar.app:';
const CREDIT = 'custom_hire_credit';

test('a repeating bill of two lines', { timeout: 900_000 }, (t) =>
  withAheadHires('credit-frees-ahead', AHEAD, async (w) => {
    const { issued } = answering(w.hires.app.runtime, CREDIT);
    const credit = async (
      on: Awaited<ReturnType<typeof w.late>>,
      takes: readonly (readonly [line: string, amount: string])[],
      answer: Answer,
    ) => {
      const id = randomUUID();
      const field = (name: string) => `${NS}field.${CREDIT}_${name}`;
      await w.books.invoke(CREDIT + '_create', {
        recordId: id,
        legalEntityId: COMPANY,
        values: {
          [field('name')]: 'Wrong',
          [field('currency')]: 'CAD',
          [field('document_date')]: '2026-06-02',
        },
        relations: {
          [`${NS}relation.${CREDIT}_customer`]: on.customerId,
          [`${NS}relation.${CREDIT}_invoice`]: on.invoice,
        },
      });
      for (const [k, [line, amount]] of takes.entries())
        await w.books.invoke(CREDIT + '_lines_create', {
          recordId: randomUUID(),
          legalEntityId: COMPANY,
          values: {
            [field('lines_amount')]: amount,
            [field('lines_line_number')]: String(k + 1),
          },
          relations: {
            [`${NS}relation.${CREDIT}_lines_parent`]: id,
            [`${NS}relation.${CREDIT}_lines_invoice_line`]: line,
          },
        });
      await issued(id, answer);
      return id;
    };
    /** What stands billed: lines a void or a credit freed are left out. */
    const standing = async (on: Awaited<ReturnType<typeof w.late>>) => {
      const lines = await on.lines();
      const { rows } = await w.hires.pool.query<{ id: string }>(
        `SELECT line_id::text AS id FROM platform.open_item_supplied_lines
          WHERE released_at IS NULL AND line_id = ANY($1::uuid[])`,
        [lines.map(({ line }) => line)],
      );
      return lines.filter(({ line }) => rows.some(({ id }) => id === line));
    };
    const billed = async (on: Awaited<ReturnType<typeof w.late>>) =>
      (await standing(on)).map((line) => line.cents).sort();

    await t.test('both lines: 1,000.00 and 120.00 again', async () => {
      const on = await w.late(AHEAD, 27);
      await credit(
        on,
        [
          [on.time.line, '1000'],
          [on.fee.line, '120'],
        ],
        'bill',
      );
      const { rowOf } = readyPages(w.hires, AHEAD.local);
      const row = await rowOf(on as never);
      assert.equal(row?.title, 'Held', 'credited work is billed by a list');
      assert.match(row.says, /Invoice HI-\d+ was credited on \d+ \w+/u);
      await on.generate();
      assert.deepEqual(await billed(on), ['100000', '12000']);
      assert.match(await on.generate(), /Nothing|same|already/iu);
      assert.deepEqual(await billed(on), ['100000', '12000']);
    });

    await t.test('only the rent: the waiver stays billed', async () => {
      const on = await w.late(AHEAD, 27);
      await credit(on, [[on.time.line, '1000']], 'bill');
      assert.deepEqual(await billed(on), ['12000']);
      await on.generate();
      assert.deepEqual(await billed(on), ['100000', '12000']);
      const lines = await standing(on);
      assert.equal(lines.find((l) => l.cents === '12000')!.invoice, on.invoice);
    });

    await t.test(
      'back after 10 days: only what is due now, 700.00',
      async () => {
        const on = await w.late(AHEAD, 10);
        await credit(
          on,
          [
            [on.time.line, '1000'],
            [on.fee.line, '120'],
          ],
          'bill',
        );
        await on.generate();
        assert.deepEqual(await billed(on), ['70000', '8400']);
      },
    );

    await t.test(
      '300.00 by the button, 700.00 by hand: 700.00 is due again, not 1,000.00',
      async () => {
        const on = await w.late(AHEAD, 10);
        const { confirm } = await w.review(on);
        await confirm();
        await w.issueCredit(on);
        await credit(
          on,
          [
            [on.time.line, '700'],
            [on.fee.line, '84'],
          ],
          'bill',
        );
        await on.generate();
        assert.deepEqual(await billed(on), ['70000', '8400']);
      },
    );

    await t.test(
      'two periods billed, the first credited and never billed again: its credit may go',
      async () => {
        const on = await w.late(AHEAD, 55, undefined, { periods: 2 });
        const lines = (await on.lines()).filter(
          ({ invoice }) => invoice === on.invoices[0],
        );
        const id = await credit(
          on,
          lines.map(({ line, cents }) => [line, String(Number(cents) / 100)]),
          'bill',
        );
        assert.deepEqual(await billed(on), ['100000', '12000']);
        await w.voidUnused(id);
        assert.deepEqual(await billed(on), [
          '100000',
          '100000',
          '12000',
          '12000',
        ]);
      },
    );
  }),
);
