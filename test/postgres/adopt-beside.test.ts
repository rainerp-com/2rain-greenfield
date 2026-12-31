// postgres-suite: postgres-688 (estimate 80 s)
/**
 * ADOPT-1, slice 2, on PostgreSQL: older papers beside balances somebody typed, in
 * another currency, and where the account holds something else than the papers say.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { NO_TAX, withOlderPapersAct } from '../helpers/older-papers-act.js';
import { EVE, INVOICE, PAYMENT } from '../helpers/older-papers-world.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';

test(
  'older papers beside what is in the books already',
  { timeout: 600_000 },
  async (t) => {
    await withOlderPapersAct('adopt-beside', async (w) => {
      const party = await w.supplier('Party A');
      /** Balances of the day before, on two accounts and what is left of them. */
      const balances = async (
        at: string,
        code: string,
        kind: string,
        cents: number,
      ) => {
        const account = randomUUID();
        await w.asOwner(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
          [
            at,
            account,
            code,
            `northstar.ledger:role.${kind}`,
            'Still to come from customers',
          ],
        );
        const line = (accountId: string, side: string) => ({
          accountId,
          roleId: null,
          side,
          amount: cents,
        });
        await w.asOwner(
          `SELECT north_star_internal.ledger_write_entry($1,$2,'opening',$3,'CAD',$4,$5,NULL)`,
          [
            w.releaseId,
            at,
            JSON.stringify({ civil: EVE }),
            JSON.stringify([
              line(account, 'D'),
              line(w.accounts.get(`${at} 3900`)!, 'C'),
            ]),
            JSON.stringify({
              sourceTypeId: 'northstar.app:entity.bookkeeping_draft',
              recordId: randomUUID(),
              sourceHeaderRevision: 1,
              sourceLineSetVersion: 0,
              reasonCode: 'opening.balances',
              operationReceiptId: randomUUID(),
              entryOrdinal: 1,
            }),
          ],
        );
      };

      await t.test(
        'typed balances may hold the same debt: it is shown and asked',
        async () => {
          const at = await w.company('SAME');
          const invoice = await w.paper(at, INVOICE, party, '100');
          assert.ok(invoice);
          await w.begin(at);
          await balances(at, '1300', 'other_current_asset', 10_000);
          const opened = await w.look(at, null);
          assert.ok(opened.kind === 'ask');
          assert.deepEqual(
            opened.asks.map(({ id }) => id),
            ['tax', 'same'],
          );
          assert.match(
            opened.lines.join('\n'),
            /1300 Still to come from customers \| CAD 100\.00/u,
          );
          const unsaid = await w.look(at, NO_TAX);
          assert.equal(unsaid.kind, 'ask', 'nobody was asked about the double');
          const same = await w.look(at, { tax: 'no', same: 'yes' });
          assert.ok(same.kind === 'refused' && same.reason === 'same');
          assert.equal(await w.entriesOf(at), 1);
          const answers = { tax: 'no', same: 'no' };
          const { done } = await w.bringAll(at, answers);
          assert.equal(done.kind, 'done', JSON.stringify(done));
          await w.stands(at, 10_000, 'beside balances');
        },
      );

      await t.test(
        'the account holds something else than the papers: both figures, and nothing enters',
        async () => {
          const at = await w.company('APART');
          await w.paper(at, INVOICE, party, '100');
          await w.begin(at);
          // Nothing in the program can do this; the row is changed by hand.
          await w.pool.query(
            `INSERT INTO platform.ledger_balances(tenant_id,environment_id,company_id,account_id,currency_code,accounting_month,debit_total,credit_total,
                 recorded_horizon,home_debit_total,home_credit_total) VALUES ($1,$2,$3,$4,'CAD',date_trunc('month',$5::date),1200,0,now(),1200,0)`,
            [
              w.tenantId,
              w.environmentId,
              at,
              w.accounts.get(`${at} 1100`),
              EVE,
            ],
          );
          const seen = await w.look(at);
          assert.equal(seen.kind, 'nothing', JSON.stringify(seen));
          assert.match(
            seen.kind === 'nothing' ? seen.says : '',
            /CAD 0\.00 on the papers that are in the books, but CAD 12\.00 on the account/u,
          );
        },
      );

      await t.test(
        'another currency: its rate is read, and a use in it keeps the papers out',
        async () => {
          const at = await w.company('ABROAD');
          await w.paper(at, INVOICE, party, '100', { currency: 'USD' });
          const used = await w.paper(at, INVOICE, party, '50', {
            currency: 'USD',
          });
          const money = await w.paper(at, PAYMENT, party, '20', {
            currency: 'USD',
          });
          await w.use([PAYMENT, money], [used, '20']);
          await w.begin(at);
          const without = await w.look(at);
          assert.equal(without.kind, 'refused', 'no currency was set up');
          assert.match(without.lines.join('\n'), /USD/u);
          await useOtherCurrencies(w.pool, at, { USD: [[EVE, '1.35']] });
          const review = await w.look(at);
          const all = review.lines.join('\n');
          assert.match(all, /One USD counts as 1\.35 CAD/u);
          assert.match(all, /Take that use off, bring both in/u);
          const { done } = await w.bringAll(at);
          assert.equal(done.kind, 'done', JSON.stringify(done));
          assert.deepEqual(await w.tie(at, '1100', 'USD'), {
            papers: 10_000,
            account: 10_000,
          });
        },
      );
    });
  },
);
