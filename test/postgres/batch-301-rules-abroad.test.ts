// postgres-suite: postgres-869 (estimate 110 s)
/**
 * BATCH-301: a rule for rows (BANK-RULES-1) on a line in another currency than that of the books
 * (CURRENCY-1). At the row the rate and the worth stand before the yes, and the yes is to them;
 * where many rows go at once nobody would read them, so the row stays. A journal whose lines carry
 * marks, one whose lines carry none, and a record that a posting rule of the company posts. An
 * invented harbour; the names and figures are made up.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { posting } from '../helpers/card-posting-types.js';
import {
  NS,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { correctRate, useOtherCurrencies } from '../helpers/other-currency.js';
import { rowMakePages, second } from '../helpers/row-make-pages.js';
import {
  engineButton,
  LINES,
  LOG_COSTS,
  MADE,
  rowRuleChain,
} from '../helpers/row-rule-designs.js';

const DUES: Json = {
  kind: 'declareRowRule',
  source: 'northstar.bank:source.lines',
  make: `${NS}:entity.bookkeeping_draft`,
  label: 'Harbour dues',
  direction: 'out',
  words: 'DUES',
  currency: 'USD',
  parts: '6000',
};
const TOLL = 'custom_canal_toll';
const TOLLS: Json = {
  kind: 'declareRowRule',
  source: 'northstar.bank:source.lines',
  make: `${NS}:entity.${TOLL}`,
  label: 'Canal toll',
  direction: 'out',
  words: 'TOLL',
  currency: 'USD',
  fields: 'Name = Words\nCurrency = Currency\nBought on = Day\nAmount = Amount',
  then: 'Book',
};

for (const [marks, costs] of [
  ['with marks on its lines', [LOG_COSTS]],
  ['without marks', []],
] as const)
  test(
    `a rule for a line in dollars, on a journal ${marks}`,
    { timeout: 600_000 },
    async (t) => {
      const tolls = costs.length ? [] : posting('Canal toll', TOLL, 'loan');
      const chain = rowRuleChain(costs.length ? [DUES] : [DUES, TOLLS], [
        ...costs,
        ...tolls,
      ]);
      const book = engineButton(chain, LINES, 'makeFromRow');
      const undo = engineButton(chain, MADE, 'undoMake');
      const all = engineButton(chain, LINES, 'bookByRules');
      await withMonthlyBooks(
        `rules-abroad-${costs.length ? 'marks' : 'plain'}`,
        [...chain, ...([book, undo, all] as unknown as Json[])],
        async (w) => {
          const p = await rowMakePages(w, { book, undo });
          const day = second(-1);
          const dollars = '5d0e6f1a-7b2c-4d3e-8f40-516273849501';
          await useOtherCurrencies(
            w.pool,
            COMPANY,
            { USD: [[day, '1.40']] },
            { accounts: { '1020': [dollars, 'USD'] } },
          );
          w.accounts.set(`${COMPANY} 1020`, dollars);
          const rate = (to: string) =>
            correctRate(w.pool, COMPANY, 'USD', day, to);
          const line = (amount: number, words: string) =>
            p.line(day, amount, words, COMPANY, '1020', { currency: 'USD' });
          /** What an account holds, in dollars and at home. */
          const holds = async (code: string) =>
            (
              await w.asOwner<{ own: string; home: string }>(
                `SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text AS own,
                        coalesce(sum(CASE l.side WHEN 'D' THEN l.home_amount ELSE -l.home_amount END),0)::text AS home
                   FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
                  WHERE l.company_id=$1 AND a.account_code=$2 AND l.currency_code='USD'`,
                [COMPANY, code],
              )
            ).map(({ own, home }) => [Number(own), Number(home)])[0]!;

          const at = await line(-50000, 'HARBOUR DUES');
          await t.test(
            `of many rows it is left out, with the rate, and nothing of it stays, ${marks}`,
            async () => {
              const { html } = await p.http().post(p.lines, {
                stepButton: all.actionId,
                stepStage: 'review',
              });
              const seen = p.text(html);
              const said = /data-step-review/u.test(html)
                ? await p.yes(p.lines, html)
                : seen;
              assert.match(
                said,
                /A person has to read a warning first\. USD 500\.00 at 1\.4 of \S+: CAD 700\.00/u,
                said.slice(-1500),
              );
              assert.deepEqual(await p.entries(), []);
            },
          );

          await t.test(
            `at the row the worth stands before the yes, and another rate books nothing, ${marks}`,
            async () => {
              const typed = { rule: p.ruleId('harbour_dues'), day };
              const seen = await p.review(at, typed);
              assert.match(
                seen.text,
                /USD 500\.00 at 1\.4 of \S+: CAD 700\.00/u,
                seen.text.slice(-1500),
              );
              await rate('1.45');
              const late = await p.yes(p.lines, seen.html);
              assert.match(late, /changed since you/iu, late.slice(-900));
              assert.deepEqual(await p.entries(), []);
              const { seen: now, said } = await p.bookAs(
                at,
                'harbour_dues',
                day,
              );
              assert.match(
                now.text,
                /USD 500\.00 at 1\.45 of \S+: CAD 725\.00/u,
              );
              assert.match(said, /It is made and booked/u, said.slice(-900));
              assert.deepEqual(await holds('6000'), [50000, 72500]);
              assert.deepEqual(await holds('1020'), [-50000, -72500]);
            },
          );

          await t.test(
            `taken back, it goes at the worth it was booked at, ${marks}`,
            async () => {
              await rate('1.60');
              const [made] = await p.newest();
              const asked = await p.undoOf(made!);
              await p.yes(p.made, asked.html);
              assert.deepEqual(await holds('6000'), [0, 0]);
              assert.deepEqual(await holds('1020'), [0, 0]);
            },
          );

          if (!costs.length)
            await t.test(
              'a record that a posting rule posts says its worth too, and is booked at it alone',
              async () => {
                await w.asOwner(
                  `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id)
                     SELECT p.tenant_id,p.environment_id,$1,r.role,r.account::uuid FROM platform.active_release_pointers p,
                       (VALUES ('northstar.ledger:role.expense',$2),('northstar.ledger:role.loan',$3)) r(role,account)`,
                  [
                    COMPANY,
                    w.accounts.get(`${COMPANY} 6000`),
                    w.accounts.get(`${COMPANY} 2500`),
                  ],
                );
                const toll = await line(-10000, 'CANAL TOLL');
                const typed = { rule: p.ruleId('canal_toll'), day };
                const seen = await p.review(toll, typed);
                assert.match(
                  seen.text,
                  /USD 100\.00 at 1\.6 of \S+: CAD 160\.00/u,
                  seen.text.slice(-1500),
                );
                await rate('1.70');
                const late = await p.yes(p.lines, seen.html);
                assert.match(late, /changed since you/iu, late.slice(-900));
                assert.deepEqual(await holds('6000'), [0, 0]);
                const { said } = await p.bookAs(toll, 'canal_toll', day);
                assert.match(said, /It is made/u, said.slice(-900));
                assert.deepEqual(await holds('6000'), [10000, 17000]);
              },
            );
        },
      );
    },
  );
