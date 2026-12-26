// postgres-suite: postgres-594 (estimate 150 s)
/**
 * CREDIT-FREES-1 on PostgreSQL: a credit of all of a billed line says whether
 * its work is billed again (PROOF-2, HIRE S38). 270.00 credited whole is billed
 * again once; 60.00 of it frees nothing.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { CreditAgainChoiceNeeded } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { CREDIT, withCredits } from '../helpers/credit-frees-world.js';
import { BILL, JOB } from '../helpers/money-asks-design.js';
import { formsOf, MANAGER } from '../helpers/money-asks-world.js';

const RENT = [['Three days', '270.00']] as const;

test('a whole credit gives back what it credits', { timeout: 900_000 }, (t) =>
  withCredits('credit-frees', async (w, c) => {
    const billed = async (
      name: string,
      lines: readonly (readonly [string, string])[] = RENT,
    ) => {
      const job = await w.priced(JOB, name, lines);
      const bill = await w.billAndIssue(JOB, job.id);
      return { job, bill, lines: await c.lines(bill) };
    };

    await t.test(
      'all of 270.00: one press drafts 270.00 again, once',
      async () => {
        const before = await w.booked('revenue');
        const { job, bill, lines } = await billed('Whole');
        assert.equal(await c.pressed(job.id), null);
        const credit = await c.draft(bill, { [lines['270.00']!]: '270.00' });
        await assert.rejects(
          c.review(credit, 'ask'),
          (error: unknown) =>
            error instanceof CreditAgainChoiceNeeded &&
            error.invoiceId === bill &&
            error.lineIds.join() === lines['270.00'],
        );
        assert.match(
          await c.issued(credit, 'bill'),
          /One billed line is credited in full and becomes due to be billed again\./u,
        );
        assert.equal(await w.booked('revenue'), before);
        const again = await c.pressed(job.id);
        assert.deepEqual(again?.amounts, ['270.00'], 'the days were not free');
        await w.issue(again.bill);
        assert.equal(await w.booked('revenue'), before - 270);
        assert.equal(await c.pressed(job.id), null, 'billed a third time');
      },
    );

    await t.test(
      '60.00 of 270.00 frees nothing, and the review says so',
      async () => {
        const { job, bill, lines } = await billed('Too high');
        const credit = await c.draft(bill, { [lines['270.00']!]: '60.00' });
        // Nothing is asked, for nothing is credited in full.
        assert.match(
          await c.issued(credit, 'ask'),
          /The credited lines stay billed.+Only a credit of all of a line/u,
        );
        assert.equal(await c.pressed(job.id), null, 'a part freed the whole');
        // The rest credited later makes it whole.
        const rest = await c.draft(bill, { [lines['270.00']!]: '210.00' });
        await c.issued(rest, 'bill');
        const again = await c.pressed(job.id);
        assert.deepEqual(again?.amounts, ['270.00']);
        // Without the first credit the line is billed again: it waits too.
        await w.issue(again.bill);
        assert.match(
          await c.voidCredit(credit),
          /is billed on issued bill B-/u,
        );
      },
    );

    await t.test('a credit of one line frees only that line', async () => {
      const { job, bill, lines } = await billed('Two lines', [
        ...RENT,
        ['Delivery', '40.00'],
      ]);
      const credit = await c.draft(bill, {
        [lines['270.00']!]: '270.00',
        [lines['40.00']!]: '15.00',
      });
      await c.issued(credit, 'bill');
      assert.deepEqual(
        (await c.pressed(job.id))?.amounts,
        ['270.00'],
        'a line credited in part was freed',
      );
    });

    await t.test(
      '“Do not bill it again”, or no answer: it stays billed',
      async () => {
        for (const answer of ['notBilled', undefined] as const) {
          const { job, bill, lines } = await billed(
            `Goodwill ${String(answer)}`,
          );
          const credit = await c.draft(bill, { [lines['270.00']!]: '270.00' });
          assert.match(
            await c.issued(credit, answer),
            /stays billed: no button bills it again/u,
          );
          assert.equal(await c.pressed(job.id), null, 'billed without a yes');
          assert.equal(await c.voidCredit(credit), 'done');
          assert.equal(await c.pressed(job.id), null);
        }
      },
    );

    await t.test(
      'the credit is voided: billed as it was; refused once it was billed again',
      async () => {
        const { job, bill, lines } = await billed('Undone');
        const line = lines['270.00']!;
        const first = await c.draft(bill, { [line]: '270.00' });
        await c.issued(first, 'bill');
        assert.equal(await c.voidCredit(first), 'done');
        assert.equal(
          await c.pressed(job.id),
          null,
          'billed twice after the void',
        );
        assert.match(
          await w.tried(
            `${BILL}_action_void`,
            await w.onRecord(BILL, bill, {}),
          ),
          /succeeded/u,
        );
        // Again, and this time the work is billed before the void.
        const two = await billed('Undone late');
        const credit = await c.draft(two.bill, {
          [two.lines['270.00']!]: '270.00',
        });
        await c.issued(credit, 'bill');
        const again = await c.pressed(two.job.id);
        assert.match(
          await c.voidCredit(credit),
          /creditVoidBilledAgain/u,
          'a drafted bill was not seen',
        );
        await w.issue(again!.bill);
        assert.match(
          await c.voidCredit(credit),
          /is billed on issued bill B-\S+, so it would be billed twice\. Void that bill first/u,
        );
        assert.equal(
          await w.tried(
            `${BILL}_action_void`,
            await w.onRecord(BILL, again!.bill, {}),
          ),
          'succeeded',
        );
        assert.equal(await c.voidCredit(credit), 'done');
        assert.equal(
          await c.pressed(two.job.id),
          null,
          'billed twice after the void',
        );
      },
    );

    await t.test(
      'a removed draft does not hold the void of the credit',
      async () => {
        const { job, bill, lines } = await billed('Draft removed');
        const credit = await c.draft(bill, { [lines['270.00']!]: '270.00' });
        await c.issued(credit, 'bill');
        const again = await c.pressed(job.id);
        for (const { recordId } of await w.linesOf(again!.bill))
          await w.press(
            `${BILL}_lines_archive`,
            await w.onRecord(`${BILL}_lines`, recordId),
          );
        await w.press(`${BILL}_archive`, await w.onRecord(BILL, again!.bill));
        assert.equal(await c.voidCredit(credit), 'done');
        assert.equal(
          await c.pressed(job.id),
          null,
          'billed twice after the void',
        );
      },
    );

    await t.test('two people press the button at once: one bill', async () => {
      const { job, bill, lines } = await billed('Both');
      const credit = await c.draft(bill, { [lines['270.00']!]: '270.00' });
      await c.issued(credit, 'bill');
      await Promise.allSettled([w.bill(JOB, job.id), w.bill(JOB, job.id)]);
      const { rows } = await w.pool.query(
        `SELECT 1 FROM platform.open_item_supplied_lines WHERE released_at IS NULL AND sources @> $1::jsonb`,
        [JSON.stringify([{ recordId: job.lines[0] }])],
      );
      assert.equal(rows.length, 1, 'the work stands on two bills');
    });

    await t.test(
      'the void of the credit and the button at once: billed once',
      async () => {
        for (let k = 0; k < 4; k += 1) {
          const { job, bill, lines } = await billed(`Crossing ${String(k)}`);
          const credit = await c.draft(bill, { [lines['270.00']!]: '270.00' });
          await c.issued(credit, 'bill');
          await Promise.allSettled([c.voidCredit(credit), w.bill(JOB, job.id)]);
          const { rows } = await w.pool.query(
            `SELECT 1 FROM platform.open_item_supplied_lines WHERE released_at IS NULL AND sources @> $1::jsonb`,
            [JSON.stringify([{ recordId: job.lines[0] }])],
          );
          assert.equal(rows.length, 1, 'the work stands on two bills');
        }
      },
    );

    await t.test(
      'the page asks before the yes, and tells it afterwards',
      async () => {
        const { job, bill, lines } = await billed('On its page', [
          ...RENT,
          ['Delivery', '40.00'],
        ]);
        const credit = await c.draft(bill, { [lines['270.00']!]: '270.00' });
        const page = await w.visit(w.urlOf(CREDIT, credit));
        const issue = formsOf(page.html).find((one) =>
          one.operationId?.endsWith(`${CREDIT}_action_issue`),
        );
        assert.ok(issue, 'no Issue on the page');
        const asked = await w.visit(w.urlOf(CREDIT, credit), issue);
        assert.equal(asked.status, 200, asked.text);
        assert.match(asked.text, /Nothing is issued yet\./u);
        assert.match(asked.text, /Three days\s*CAD 270\.00/u);
        assert.doesNotMatch(asked.text, /Delivery|typed by hand/u);
        assert.match(asked.text, /Bill it again.+Do not bill it again/u);
        assert.doesNotMatch(asked.html, /confirmationGrant/u);
        const review = await w.goOn(CREDIT, credit, asked.html, {
          voidAgain: 'bill',
        });
        assert.match(review.text, /becomes due to be billed again/u);
        assert.match(review.text, /Three days\s*CAD 270\.00/u);
        const done = await w.goOn(CREDIT, credit, review.html);
        assert.match(done.text, /Issue complete/u);
        assert.deepEqual((await c.pressed(job.id))?.amounts, ['270.00']);
        assert.match(
          await w.page(CREDIT, credit),
          /Billed again\s*What this credit takes back whole, one line, became due to be billed again on/u,
        );
        // A part: no question, and the page says that nothing is freed.
        const part = await billed('Part on its page');
        const small = await c.draft(part.bill, {
          [part.lines['270.00']!]: '60.00',
        });
        const own = await w.visit(w.urlOf(CREDIT, small));
        const said = await w.visit(
          w.urlOf(CREDIT, small),
          formsOf(own.html).find((one) =>
            one.operationId?.endsWith(`${CREDIT}_action_issue`),
          )!,
        );
        assert.match(said.text, /Only a credit of all of a line can say/u);
        assert.match(said.html, /confirmationGrant/u);
        assert.doesNotMatch(
          said.html,
          /data-void-due/u,
          'a credit of a part says that work becomes due again',
        );
      },
    );

    await t.test(
      'only the credit confirmed now frees, and only its own company reads it',
      async () => {
        const { job, bill, lines } = await billed('Doors');
        const credit = await c.draft(bill, { [lines['270.00']!]: '270.00' });
        const { tenantId, environmentId } = w.runtime.identity;
        /** A function of the database as the application's own login calls it. */
        const called = async (sql: string, values: readonly unknown[]) => {
          const client = await w.pool.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
              [tenantId, environmentId],
            );
            await client.query('SET LOCAL ROLE north_star_runtime');
            return await client.query(sql, [...values]).then(
              () => 'accepted',
              (error: Error) => error.message,
            );
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        };
        await c.issued(credit, 'notBilled');
        const { rows } = await w.pool.query<{ id: string }>(
          `SELECT grant_id::text AS id FROM platform.open_item_approval_grants
          WHERE input->>'recordId'=$1 AND consumed_xact IS NOT NULL`,
          [credit],
        );
        // Its confirmation is spent: nothing is freed with it afterwards.
        assert.equal(
          await called('SELECT platform.open_item_credit_free($1,$2)', [
            rows[0]!.id,
            credit,
          ]),
          'openItem.supplyUnbound',
          'a spent confirmation freed work',
        );
        assert.equal(await c.pressed(job.id), null);
        assert.equal(await c.voidCredit(credit), 'done');
        const again = await c.draft(bill, { [lines['270.00']!]: '270.00' });
        await c.issued(again, 'bill');
        const told = (company: string) =>
          w.runtime.entry.run(MANAGER, (view) =>
            w.runtime.itemVoids.freed(view, company, again),
          );
        assert.equal((await told(COMPANY))?.lineIds.length, 1);
        assert.equal(
          await told(randomUUID()),
          null,
          'another company read what a credit freed',
        );
      },
    );

    await t.test(
      'two credits voided one after the other never bill it twice',
      async () => {
        const { job, bill, lines } = await billed('Two credits');
        const first = await c.draft(bill, { [lines['270.00']!]: '270.00' });
        await c.issued(first, 'bill');
        const again = (await c.pressed(job.id))!.bill;
        await w.issue(again);
        const second = await c.draft(again, {
          [(await c.lines(again))['270.00']!]: '270.00',
        });
        await c.issued(second, 'bill');
        // Nothing is billed now: the first may go, the second no more.
        assert.equal(await c.voidCredit(first), 'done');
        assert.match(
          await c.voidCredit(second),
          /is billed on issued bill B-\S+, so it would be billed twice/u,
          'the same work was billed twice',
        );
        assert.equal(await c.pressed(job.id), null);
      },
    );

    await t.test(
      'billed again on a bill that was voided and is not to be billed: the way out is said',
      async () => {
        const { job, bill, lines } = await billed('Waived since');
        const credit = await c.draft(bill, { [lines['270.00']!]: '270.00' });
        await c.issued(credit, 'bill');
        const again = (await c.pressed(job.id))!.bill;
        await w.issue(again);
        await w.press(
          `${BILL}_action_void`,
          await w.onRecord(BILL, again, {
            reason: 'A favour',
            again: 'notBilled',
          }),
        );
        assert.match(
          await c.voidCredit(credit),
          /on bill B-\S+, which was voided and answered with “Do not bill it again”.+Choose “Bill it again” on that bill first/u,
        );
        await w.press(
          `${BILL}_action_void.bill_again`,
          await w.onRecord(BILL, again, { reason: 'They pay' }),
        );
        assert.equal(await c.voidCredit(credit), 'done');
        assert.equal(
          await c.pressed(job.id),
          null,
          'billed twice after the void',
        );
      },
    );

    await t.test(
      'two parts make the whole: 270.00 is due once, and the question says so',
      async () => {
        const { job, bill, lines } = await billed('Two parts');
        const line = lines['270.00']!;
        await c.issued(await c.draft(bill, { [line]: '60.00' }), 'ask');
        const rest = await c.draft(bill, { [line]: '210.00' });
        await assert.rejects(
          c.review(rest, 'ask'),
          (error: unknown) =>
            error instanceof CreditAgainChoiceNeeded &&
            /^CAD 60\.00 of it was credited before this credit/u.test(
              error.earlier,
            ),
        );
        await c.issued(rest, 'bill');
        assert.deepEqual((await c.pressed(job.id))?.amounts, ['270.00']);
      },
    );

    await t.test(
      'a part when it was read, the whole when it is issued: read again',
      async () => {
        const { job, bill, lines } = await billed('Part first');
        const line = lines['270.00']!;
        const mine = await c.draft(bill, { [line]: '210.00' });
        const read = await c.review(mine, 'ask');
        await c.issued(await c.draft(bill, { [line]: '60.00' }), 'ask');
        await assert.rejects(
          c.confirm(read),
          // Where the books started, the entry's own review says it first.
          /creditDueChanged|previewChanged/u,
          'a whole credit was never asked about',
        );
        await c.issued(mine, 'bill');
        assert.deepEqual((await c.pressed(job.id))?.amounts, ['270.00']);
      },
    );

    await t.test('what was shown is what is freed', async () => {
      const { job, bill, lines } = await billed('Changed since');
      const line = lines['270.00']!;
      const part = await c.draft(bill, { [line]: '60.00' });
      await c.issued(part, undefined);
      const rest = await c.draft(bill, { [line]: '210.00' });
      const reviewed = await c.review(rest, 'bill');
      // The first credit goes meanwhile: the line is no longer whole.
      assert.equal(await c.voidCredit(part), 'done');
      await assert.rejects(c.confirm(reviewed));
      assert.equal(await c.pressed(job.id), null, 'a part freed the whole');
      const input = reviewed.review.input;
      assert.match(
        await w.tried(`${CREDIT}_action_issue`, {
          ...input,
          arguments: { ...(input.arguments as object), dueLines: [] },
        }),
        /invalidOperation/u,
      );
    });
  }),
);
