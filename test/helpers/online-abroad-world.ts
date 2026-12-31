/**
 * BATCH-301: the harbour of `online-payout-world.ts` with dollars beside the money of its books,
 * a bank account in dollars, and what its books hold in both.
 */
import { randomUUID } from 'node:crypto';

import { COMPANY } from '../agent/agent-world.js';
import type { OnlinePaymentWorld } from './online-payment-world.js';
import { today } from './online-payout-world.js';
import { correctRate, useOtherCurrencies } from './other-currency.js';

const longAgo = new Date(Date.now() - 20 * 86_400_000)
  .toISOString()
  .slice(0, 10);

/** 1.30 when the papers are dated, 1.40 today; account 1020 takes dollars alone. */
export async function dollarsBeside(w: OnlinePaymentWorld) {
  const dollars = randomUUID();
  await useOtherCurrencies(
    w.pool,
    COMPANY,
    {
      USD: [
        [longAgo, '1.30'],
        [today(), '1.40'],
      ],
    },
    { accounts: { '1020': [dollars, 'USD'] } },
  );
  return {
    dollars,
    rate: (to: string) => correctRate(w.pool, COMPANY, 'USD', today(), to),
    entries: async () =>
      Number(
        (
          await w.asOwner<{ n: string }>(
            'SELECT count(*)::text AS n FROM platform.ledger_entries WHERE company_id=$1',
            [COMPANY],
          )
        )[0]!.n,
      ),
    /** What an account holds, in dollars and at home. */
    holds: async (code: string) =>
      (
        await w.asOwner<{ own: string; home: string }>(
          `SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text AS own,
                  coalesce(sum(CASE l.side WHEN 'D' THEN l.home_amount ELSE -l.home_amount END),0)::text AS home
             FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
             JOIN platform.ledger_accounts a ON (a.company_id,a.account_id)=(l.company_id,l.account_id)
            WHERE x.company_id=$1 AND a.account_code=$2 AND x.currency_code='USD'`,
          [COMPANY, code],
        )
      ).map(({ own, home }) => [Number(own), Number(home)])[0]!,
    /** The entries that do not come out even at home: there is none, ever. */
    uneven: () =>
      w.asOwner(
        `SELECT l.entry_id FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id) WHERE x.company_id=$1
           GROUP BY l.entry_id HAVING sum(CASE l.side WHEN 'D' THEN l.home_amount ELSE -l.home_amount END) <> 0`,
        [COMPANY],
      ),
  };
}
