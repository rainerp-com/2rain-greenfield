// postgres-suite: postgres-648 (estimate 138 s)
/**
 * TICK-ACT-1 on PostgreSQL: rows done each by itself. Three drafts of 100.00,
 * 50.00 and 25.00 are issued with one yes, each an entry of its own; one that
 * cannot be issued is named and the others stand. Two people who tick the same
 * rows in opposite order get one result and no deadlock.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  BILL_TYPE,
  booksAuthored,
  NS,
  supplierTypes,
  today,
  withMonthlyBooks,
  type Json,
  type Page,
} from '../helpers/monthly-books-world.js';
import { tickedButton } from '../helpers/ticked-buttons.js';

const LIST = `${NS}:surface.custom_office_bill_list`;
const FIELD = (local: string) => `${NS}:field.custom_office_bill_${local}`;
const chain = (): Json[] => {
  const office = booksAuthored([supplierTypes()]);
  return [
    supplierTypes(),
    tickedButton(office, {
      list: LIST,
      label: 'Issue them',
      action: `${NS}:operation.custom_office_bill_action_issue`,
      together: 'each',
    }),
    tickedButton(office, {
      list: LIST,
      label: 'Date them',
      action: `${NS}:operation.custom_office_bill_update`,
      together: 'all',
      askOnce: [FIELD('document_date')],
    }),
  ];
};

test(
  'TICK-ACT-1: rows issued each by itself, a refused one named, and two people in opposite order',
  { timeout: 900_000 },
  async (t) => {
    await withMonthlyBooks('ticked-rows', chain(), async (w) => {
      const page = w.listUrl('custom_office_bill');
      const supplier = await w.supplier('Supplier A');
      const draft = async (name: string, amount: string, date?: string) => {
        const recordId = randomUUID();
        const made = await w.world.invoke('custom_office_bill_create', {
          recordId,
          legalEntityId: COMPANY,
          values: {
            [FIELD('name')]: name,
            [FIELD('currency')]: 'CAD',
            ...(date && { [FIELD('document_date')]: date }),
          },
          relations: {
            [`${NS}:relation.custom_office_bill_supplier`]: supplier,
          },
        } as never);
        assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
        const line = await w.world.create(
          'custom_office_bill_lines',
          { line_number: '1', item: name, amount },
          { parent: recordId },
        );
        assert.ok(line.recordId);
        return recordId;
      };
      const tick = async (...ids: string[]) => {
        const open = await w.visit(page);
        return Object.fromEntries(
          ids.map((id) => [
            `tick_${id}`,
            new RegExp(
              `name="tick_${id}" type="checkbox" value="([^"]+)"`,
              'u',
            ).exec(open.html)![1]!,
          ]),
        );
      };
      const press = (read: Page) =>
        w.visit(page, { ...read.fields, tickStep: 'press' });
      const states = async () =>
        Object.fromEntries(
          (await w.documents(BILL_TYPE)).map((one) => [one.name, one.state]),
        );

      await t.test(
        'two of three can be issued: both are, each with its own entry; the third is named and stays a draft',
        async () => {
          const ids = [
            await draft('One', '100', today()),
            await draft('Two', '50', today()),
            await draft('Three', '25'),
          ];
          const read = await w.visit(page, {
            tickButton: 'Issue them',
            ...(await tick(...ids)),
          });
          assert.equal(read.status, 200, read.text.slice(0, 900));
          assert.match(read.text, /2 rows, CAD 150\.00/u);
          assert.match(read.text, /Left out Three ?: /u);
          assert.match(read.text, /what one uses up, the next no longer has/u);
          assert.equal(await w.entries(), 0, 'reading the review issued one');
          const done = await press(read);
          assert.match(done.text, /Done: 2 rows, CAD 150\.00/u);
          assert.equal(await w.entries(), 2);
          const now = await states();
          assert.deepEqual([now.One, now.Two], ['open', 'open']);
          assert.notEqual(now.Three, 'open');
          assert.deepEqual(await w.books(), {
            '2000': '-15000',
            '6000': '15000',
          });
          // The same form once more.
          assert.match((await press(read)).text, /this form did it before/u);
          assert.equal(await w.entries(), 2, 'a bill was issued twice');
        },
      );

      await t.test(
        'two people date the same rows in opposite order: one result, no deadlock, the other is told',
        async () => {
          const ids: string[] = [];
          for (const name of ['P', 'Q', 'R', 'S'])
            ids.push(await draft(name, '10'));
          const day = `once_0`;
          const reviewed = async (order: string[], date: string) => {
            const ticks = await tick(...ids);
            return w.visit(page, {
              tickButton: 'Date them',
              ...Object.fromEntries(
                order.map((id) => [`tick_${id}`, ticks[`tick_${id}`]!]),
              ),
              [day]: date,
              tickStep: 'review',
            });
          };
          const [mine, theirs] = [
            await reviewed(ids, '2031-05-06'),
            await reviewed([...ids].reverse(), '2031-05-07'),
          ];
          assert.match(mine.text, /4 rows/u);
          const both = await Promise.all([press(mine), press(theirs)]);
          const said = both.map((one) => one.text);
          assert.equal(
            said.filter((one) => /Done: 4 rows/u.test(one)).length,
            1,
            said.join(' | '),
          );
          assert.equal(
            said.filter((one) => /it changed, was done/u.test(one)).length,
            1,
            said.join(' | '),
          );
          const days = new Set();
          for (const id of ids)
            days.add(
              (await w.world.read('custom_office_bill', id)).values[
                FIELD('document_date')
              ],
            );
          assert.equal(days.size, 1, 'a part of each was done');
        },
      );

      await t.test(
        'an answer that got lost: not known yet; to look does nothing, the same yes does it once; a right that went away since still tells what was done',
        async () => {
          const ids = [
            await draft('Lost', '11', today()),
            await draft('Kept', '12', today()),
          ];
          const read = await w.visit(page, {
            tickButton: 'Issue them',
            ...(await tick(...ids)),
          });
          assert.equal(read.status, 200, read.text.slice(0, 900));
          const before = await w.entries();
          // Somebody holds the first bill for longer than a press waits.
          const holds = await w.pool.connect();
          let lost: Page;
          try {
            await holds.query('BEGIN');
            await holds.query(
              `SELECT 1 FROM ${w.table(BILL_TYPE).name} FOR UPDATE`,
            );
            lost = await press(read);
          } finally {
            await holds.query('ROLLBACK');
            holds.release();
          }
          assert.equal(lost.status, 409, lost.text.slice(0, 900));
          assert.match(lost.text, /It is not known yet whether this was done/u);
          assert.doesNotMatch(lost.text, /Nothing was done/u);
          assert.equal(await w.entries(), before);
          // The same yes, under the same key.
          assert.equal(lost.fields.tickKey, read.fields.tickKey);
          const looked = await w.visit(page, {
            ...lost.fields,
            tickStep: 'look',
          });
          assert.equal(looked.status, 409, looked.text.slice(0, 900));
          assert.equal(await w.entries(), before, 'to look issued a bill');
          const done = await press(looked);
          assert.match(done.text, /Done: 2 rows, CAD 23\.00/u);
          assert.equal(await w.entries(), before + 2);
          const again = await w.visit(page, {
            ...lost.fields,
            tickStep: 'look',
          });
          assert.equal(again.status, 200, again.text.slice(0, 900));
          assert.match(again.text, /Lost ?: done\./u);
          await w.pool.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
              WHERE permission_id LIKE '%custom_office_bill%issue%'`,
          );
          try {
            const told = await press(looked);
            assert.equal(told.status, 200, told.text.slice(0, 900));
            assert.match(told.text, /it was done then: 2 rows/u);
          } finally {
            await w.pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at = NULL
                WHERE permission_id LIKE '%custom_office_bill%issue%'`,
            );
          }
          assert.equal(
            await w.entries(),
            before + 2,
            'a bill was issued twice',
          );
        },
      );

      await t.test(
        'a long press stops in time, and the same yes goes on: each row is done once',
        async () => {
          const ids = [
            await draft('Long 1', '1', today()),
            await draft('Long 2', '2', today()),
            await draft('Long 3', '3', today()),
          ];
          const read = await w.visit(page, {
            tickButton: 'Issue them',
            ...(await tick(...ids)),
          });
          const before = await w.entries();
          // Each look at the clock is fifteen seconds later.
          const real = performance.now.bind(performance);
          let looks = 0;
          const slow = t.mock.method(
            performance,
            'now',
            () => real() + 15_000 * looks++,
          );
          let part: Page;
          try {
            part = await press(read);
          } finally {
            slow.mock.restore();
          }
          assert.match(part.text, /Done: [12] rows?, CAD/u);
          assert.match(part.text, /Not done yet: [12] rows?/u);
          const made = (await w.entries()) - before;
          assert.ok(made > 0 && made < 3, String(made));
          const rest = await press(part);
          assert.match(
            rest.text,
            new RegExp(`Done: ${String(3 - made)} rows?, CAD`, 'u'),
          );
          assert.doesNotMatch(rest.text, /Not done yet/u);
          assert.equal((await w.entries()) - before, 3);
          // The first form again: nothing is done a second time.
          assert.match((await press(read)).text, /this form did it before/u);
          assert.equal((await w.entries()) - before, 3);
        },
      );

      await t.test(
        'the button changed between reading and pressing: nothing is done',
        async () => {
          const id = await draft('T', '10', today());
          const read = await w.visit(page, {
            tickButton: 'Issue them',
            ...(await tick(id)),
          });
          const swapped = await w.visit(page, {
            ...read.fields,
            tickButton: 'Date them',
            once_0: '2031-05-06',
            tickStep: 'press',
          });
          assert.equal(swapped.status, 422);
          assert.match(swapped.text, /changed since you read it/u);
          assert.notEqual((await states()).T, 'open');
        },
      );
    });
  },
);
