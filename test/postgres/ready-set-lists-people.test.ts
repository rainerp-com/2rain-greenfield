// postgres-suite: postgres-968 (estimate 230 s)
/**
 * BOOKS-START-1, slice 3: old books by month in their place after the balances,
 * every month end as the list says and no day since the start changed by a cent;
 * two presses of one yes count once; and what somebody gave for one company is
 * nothing to another company or another person.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import { withLists } from '../helpers/ready-set-lists-world.js';

const NS = 'northstar.app';
const DAY = '2026-04-01';
const typed = {
  day: DAY,
  ...Object.fromEntries(
    [
      ['1010', 'Bank', 'cash'],
      ['3000', 'Owner', 'owner_equity'],
      ['3900', 'Opening balance equity', 'opening_balance'],
      ['4000', 'Sales', 'revenue'],
    ].flatMap(([code, name, kind], at) => [
      [`accounts.${String(at)}.code`, code!],
      [`accounts.${String(at)}.name`, name!],
      [`accounts.${String(at)}.kind`, kind!],
    ]),
  ),
};
/** Where the accounts stood: bank, owner, sales. */
const month = (day: string, bank: string, sales: string) => [
  [day, '1010', bank, ''],
  [day, '3000', '', '1,000.00'],
  [day, '4000', '', sales],
];
const MONTHS = [
  ['Month', 'Account', 'Debit', 'Credit'],
  ...month('2026-01', '1,500.00', '500.00'),
  ...month('2026-02', '1,900.00', '900.00'),
  ...month('2026-03', '2,500.00', '1,500.00'),
];
const BALANCES = [
  ['Account', 'Debit', 'Credit'],
  ['1010', '2,500.00', ''],
  ['3000', '', '1,000.00'],
  ['4000', '', '1,500.00'],
];

test(
  'old months in their place, two presses, other companies and people',
  { timeout: 600_000 },
  async (t) =>
    withLists('ready-set-lists-people', async (w) => {
      const at = w.set();
      /** All accounts at the end of a day, in cents, by plain sums. */
      const on = async (day: string) =>
        Object.fromEntries(
          (
            await w.asOwner<{ code: string; net: number }>(
              `SELECT a.account_code AS code,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::float8 AS net
                 FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
                 JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(l.tenant_id,l.environment_id,l.company_id,l.account_id)
                WHERE l.company_id=$1 AND x.accounting_date<=$2 GROUP BY 1 HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)<>0 ORDER BY 1`,
              [COMPANY, day],
            )
          ).map(({ code, net }) => [code, net]),
        );
      const stood = (bank: number, sales: number) => ({
        '1010': bank,
        '3000': -100000,
        '4000': -sales,
      });

      await t.test(
        'the months wait for the balances in the review',
        async () => {
          const first = await at.save(await at.open(), typed);
          await w.give(at, first, 'balances', BALANCES);
          const given = await w.give(at, await at.open(), 'months', MONTHS, {
            way: 'stood',
          });
          assert.match(given.text, /old\.xlsx/u, given.text.slice(0, 1500));
          const review = await at.save(await at.open(), {}, 'review');
          assert.equal(review.status, 200, review.text.slice(0, 2500));
          const order = [
            ...review.html.matchAll(/data-ready-set-step="([a-z]+):/gu),
          ].map(([, step]) => step);
          assert.deepEqual(
            [...new Set(order)],
            ['start', 'accounts', 'balances', 'months'],
          );

          // Two presses of this one yes at once, and the pages go on beside each
          // other: every entry is there once.
          const [one, two] = await Promise.all([
            at.yes(review),
            at.yes(review),
          ]);
          await Promise.all([w.toEnd(at, one), w.toEnd(at, two)]);
          const done = await at.open();
          assert.match(
            done.text,
            /All of it is done/u,
            done.text.slice(0, 1500),
          );
          assert.deepEqual(await on('2026-01-31'), stood(150000, 50000));
          assert.deepEqual(await on('2026-02-28'), stood(190000, 90000));
          assert.deepEqual(await on('2026-03-31'), stood(250000, 150000));
          assert.deepEqual(await on('2026-04-30'), stood(250000, 150000));
          const reasons = (await w.openings())
            .map(({ reason }) => reason)
            .sort();
          assert.deepEqual(reasons, [
            'opening.balances',
            'opening.history',
            'opening.history',
            'opening.historyOut',
            'opening.historyOut',
          ]);
        },
      );

      await t.test('another company and another person', async () => {
        const other = randomUUID();
        const made = await w.world.invoke('legal_entity_create', {
          recordId: other,
          relations: {},
          values: {
            [`${NS}:field.legal_entity_name`]: 'Second Yard',
            [`${NS}:field.legal_entity_code`]: 'SECOND',
            [`${NS}:field.legal_entity_is_default`]: false,
            [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
          },
        } as never);
        assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
        const there = w.set('manager', other);
        const form = await there.open();
        assert.equal(form.status, 200, form.text.slice(0, 500));
        assert.doesNotMatch(form.text, /old\.xlsx|Somebody began/u);
        // The file that was given for the first company, sent for this one.
        const [{ job }] = (await w.asOwner<{ job: string }>(
          "SELECT job_id AS job FROM platform.bulk_jobs WHERE company_id=$1 AND state='gathering' LIMIT 1",
          [COMPANY],
        )) as [{ job: string }];
        const kept = await there.save(form, typed);
        const page = await w.listPage(there, kept, 'balances');
        const sent = await w.post(page, {
          importAction: 'check',
          importJob: job,
          fileName: 'old.xlsx',
          'column-1': 'ignore',
        });
        assert.doesNotMatch(sent.text, /2,500\.00/u);
        assert.ok([404, 409].includes(sent.status), sent.text.slice(0, 600));
        const after = await there.save(await there.open(), {}, 'review');
        assert.doesNotMatch(after.text, /old\.xlsx/u);
      });

      await t.test('all of it goes back, the months first', async () => {
        const asked = await at.press((await at.open()).form('reviewBack'));
        const order = [
          ...asked.html.matchAll(/data-ready-set-step="([a-z]+):/gu),
        ].map(([, step]) => step);
        assert.deepEqual(
          [...new Set(order)],
          ['months', 'balances', 'start', 'accounts'],
        );
        const gone = await w.toEnd(at, await at.yesBack(asked));
        assert.match(gone.text, /taken back/iu, gone.text.slice(0, 2500));
        for (const day of ['2026-01-31', '2026-02-28', '2026-03-31'])
          assert.deepEqual(await on(day), {}, day);
        assert.equal(await w.firstDay(), null);
      });

      await t.test('taken back, another first day, started again', async () => {
        // The accounts that entries stand on stayed, and are passed over.
        const later = { ...typed, day: '2026-05-01' };
        await w.give(
          at,
          await at.save(await at.open(), later),
          'balances',
          BALANCES,
        );
        const review = await at.save(await at.open(), {}, 'review');
        assert.equal(review.status, 200, review.text.slice(0, 2500));
        assert.match(
          review.text,
          /Account 1010 “Bank” is here already with this name and kind/u,
        );
        const done = await w.toEnd(at, await at.yes(review));
        assert.match(done.text, /All of it is done/u, done.text.slice(0, 1500));
        assert.equal(await w.firstDay(), '2026-05-01');
        assert.deepEqual(await on('2026-04-29'), {});
        assert.deepEqual(await on('2026-04-30'), stood(250000, 150000));
        const back = await at.press((await at.open()).form('reviewBack'));
        await w.toEnd(at, await at.yesBack(back));
        assert.equal(await w.firstDay(), null);
      });

      await t.test(
        'a second person, with all rights and with one less',
        async () => {
          const g = booksGaps({
            ...w,
            tenantId: w.scope[0],
            environmentId: w.scope[1],
          } as never);
          const theirs = w.set('buyer');
          await w.give(
            at,
            await at.save(await at.open(), typed),
            'balances',
            BALANCES,
          );
          await g.holds('buyer', null);
          const seen = await theirs.open();
          assert.match(seen.text, /old\.xlsx/u, seen.text.slice(0, 900));
          // The file is kept for who gave it, so its rows are nobody else's to read.
          const review = await theirs.save(seen, {}, 'review');
          assert.equal(review.status, 422);
          assert.match(review.text, /for the person who gave it/u);
          assert.doesNotMatch(review.text, /2,500\.00/u);
          await g.holds('buyer', null, [
            'northstar.ledger:permission.journal_post',
          ]);
          const lacks = await theirs.open();
          assert.notEqual(lacks.status, 200, lacks.text.slice(0, 900));
          assert.doesNotMatch(lacks.text, /old\.xlsx/u);
        },
      );
    }),
);
