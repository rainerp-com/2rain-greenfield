// postgres-suite: postgres-807 (estimate 150 s)
/**
 * TAX-BOXES-1, how much it can hold: 10,000 papers of two taxes in one period,
 * and a small period after three filed years of 500 papers a quarter. A form
 * opens within what a report may take, and a return is filed. Copies of one paper.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { taxBoxesWorld } from '../helpers/tax-boxes-world.js';

const OWED = 'Owed; with a minus, to get back';

test('TAX-BOXES-1: many papers', { timeout: 900_000 }, async (t) => {
  const slug = 'tax-boxes-size';
  await withEphemeralPostgres(
    slug,
    async ({ pool, connection: c }) => {
      const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
      const w = await taxBoxesWorld(pool, databaseUrl, slug);
      /** The sums the ledger keeps beside its lines, made again for the copies. */
      const summed = async (company: string) => {
        await w.planted(
          'DELETE FROM platform.ledger_balances WHERE company_id = $1',
          [company],
        );
        await w.planted(
          `INSERT INTO platform.ledger_balances (tenant_id, environment_id, company_id, account_id, currency_code, accounting_month, debit_total, credit_total, recorded_horizon, home_debit_total, home_credit_total)
           SELECT l.tenant_id, l.environment_id, l.company_id, l.account_id, l.currency_code, date_trunc('month', x.accounting_date)::date,
               coalesce(sum(l.amount) FILTER (WHERE l.side = 'D'), 0), coalesce(sum(l.amount) FILTER (WHERE l.side = 'C'), 0), max(x.recorded_at),
               coalesce(sum(l.home_amount) FILTER (WHERE l.side = 'D'), 0), coalesce(sum(l.home_amount) FILTER (WHERE l.side = 'C'), 0)
             FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
            WHERE l.company_id = $1 GROUP BY 1, 2, 3, 4, 5, 6`,
          [company],
        );
      };
      const timed = async <T>(work: () => Promise<T>) => {
        const began = performance.now();
        const answer = await work();
        return { answer, took: Math.round(performance.now() - began) };
      };
      const filed = async (
        company: string,
        days: readonly [string, string],
      ) => {
        const review = await timed(() =>
          w.filing().review({
            company,
            form: w.form,
            box: 'owed',
            office: 'place-1',
            from: days[0],
            through: days[1],
            account: '2300',
            day: '',
          }),
        );
        assert.equal(review.answer.status, 200, review.answer.text);
        const done = await timed(() => w.filing().yes(review.answer));
        assert.match(done.answer.text, /is filed and kept/u, done.answer.text);
        return [review.took, done.took];
      };
      try {
        await t.test('10,000 papers in one period', async () => {
          const { id } = await w.company('Many');
          await w.owedAccount(id);
          const seed = await w.issue(
            'fee_note',
            '2025-01-01',
            [{ amount: '100' }],
            { company: id },
          );
          await w.copies(id, seed, [2, 10_000], {
            from: '2025-01-01',
            perDay: 100,
          });
          await summed(id);
          const days = ['2025-01-01', '2025-12-31'] as const;
          const form = await timed(() => w.boxes(id, ...days));
          assert.equal(form.answer[OWED], '140,000.00');
          const [review, yes] = await filed(id, days);
          assert.equal((await w.books(id))['2300'], '-14000000');
          t.diagnostic(
            `10,000 papers, in ms: form ${String(form.took)}, review ${String(review)}, filing ${String(yes)}`,
          );
        });
        await t.test('a small period after three filed years', async () => {
          const { id } = await w.company('Years');
          await w.owedAccount(id);
          const seed = await w.issue(
            'fee_note',
            '2022-10-01',
            [{ amount: '100' }],
            { company: id },
          );
          // Twelve quarters of 500 papers, and three weeks after them.
          await w.copies(id, seed, [2, 6000], {
            from: '2022-10-01',
            perDay: 6,
          });
          await summed(id);
          const quarters = Array.from({ length: 12 }, (_, at) => {
            const first = new Date(Date.UTC(2022, 9 + at * 3, 1));
            const last = new Date(Date.UTC(2022, 12 + at * 3, 0));
            return [first, last].map((d) =>
              d.toISOString().slice(0, 10),
            ) as unknown as readonly [string, string];
          });
          for (const quarter of quarters) await filed(id, quarter);
          const next = ['2025-10-01', '2025-10-21'] as const;
          await w.issue('fee_note', '2025-10-02', [{ amount: '10' }], {
            company: id,
          });
          await w.issue('fee_note', '2024-02-02', [{ amount: '1' }], {
            company: id,
          });
          const form = await timed(() => w.boxes(id, ...next));
          assert.equal(form.answer[OWED], '1.54');
          const [review, yes] = await filed(id, next);
          t.diagnostic(
            `after three filed years, in ms: form ${String(form.took)}, review ${String(review)}, filing ${String(yes)}`,
          );
          assert.ok(form.took < 2_000, `the form took ${String(form.took)} ms`);
        });
      } finally {
        await w.app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
