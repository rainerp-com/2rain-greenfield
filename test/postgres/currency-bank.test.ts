// postgres-suite: postgres-170 (estimate 20 s)
/**
 * CURRENCY-1 beside the bank, on PostgreSQL: on an account in dollars a
 * difference is booked at the rate of its day and goes back at the cents it was
 * booked with, whatever the rate is since. Money that changed its currency is
 * matched on each of its two accounts, is not taken back while a half of it is
 * matched, and taken back nets on both accounts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';

import { withBankMatchWorld } from '../helpers/bank-match-world.js';
import {
  sayAccountCurrency,
  setUpOtherCurrencies,
  typeRate,
} from '../helpers/other-currency.js';

const DAY = '2026-03-10';

test('an account in another currency beside the bank', async (t) => {
  await withBankMatchWorld('currency-bank', async (w) => {
    const c = await w.company();
    const between = randomUUID();
    await w.flow(async (client) => {
      await setUpOtherCurrencies(client, c.id, {
        USD: [
          [DAY, '1.35'],
          ['2026-03-12', '1.5'],
        ],
      });
      await sayAccountCurrency(client, c.bank, 'USD');
      await client.query(
        "SELECT north_star_internal.ledger_put_account($1,$2,'1950','northstar.ledger:role.currency_clearing','In between',true)",
        [c.id, between],
      );
    }, 'COMMIT');
    const write = async (
      client: PoolClient,
      currency: string,
      day: string,
      lines: readonly (readonly [string, 'D' | 'C', number])[],
      provenance: Record<string, unknown> = {},
    ) =>
      (
        await client.query<{ id: string }>(
          `SELECT north_star_internal.ledger_write_entry((SELECT release_id FROM platform.active_release_pointers),$1,'manual',$2,$3,$4,$5,NULL) AS id
             FROM set_config('north_star.ledger_entry_written','',true)`,
          [
            c.id,
            JSON.stringify({ civil: day }),
            currency,
            JSON.stringify(
              lines.map(([accountId, side, amount]) => ({
                accountId,
                side,
                amount,
              })),
            ),
            JSON.stringify({
              operationReceiptId: randomUUID(),
              entryOrdinal: 1,
              ...provenance,
            }),
          ],
        )
      ).rows[0]!.id;
    /** Account, side, amount and worth at home of each line. */
    const worth = async (client: PoolClient, entry: unknown) =>
      (
        await client.query<{ one: string }>(
          `SELECT a.account_code||l.side||l.amount||'='||l.home_amount AS one FROM platform.ledger_lines l
             JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
            WHERE l.entry_id=$1 ORDER BY l.line_number`,
          [entry],
        )
      ).rows.map(({ one }) => one);

    await t.test(
      'a difference in dollars goes back at the cents it was booked with',
      async () => {
        const entryId = await w.flow(
          (client) =>
            write(client, 'USD', DAY, [
              [c.bank, 'D', 50_000],
              [c.revenue, 'C', 50_000],
            ]),
          'COMMIT',
        );
        const [line] = await w.lines(c, [[DAY, 49_750]], 'USD');
        await w.flow(async (client) => {
          await w.rule(client, {
            account: null,
            before: 5,
            after: 5,
            difference: { most: '2.50', account: '6100' },
          });
          const done = await w.match(client, c, [
            { lineId: line!, entryId, lineNumber: 1, amount: '500.00' },
          ]);
          assert.equal(done.outcome, 'admitted');
          // 2.50 at 1.35 is 3.375, and halves go to the even cent.
          assert.deepEqual(await worth(client, done.made.entryId), [
            '1000C250=338',
            '6100D250=338',
          ]);
          const today = (
            await client.query<{ day: string }>(
              'SELECT north_star_internal.ledger_business_day($1, now())::text AS day',
              [c.id],
            )
          ).rows[0]!.day;
          await typeRate(client, c.id, 'USD', today, '1.9');
          const undone = await w.undo(client, c, done.made.matchSet);
          assert.equal(undone.outcome, 'admitted');
          assert.deepEqual(await worth(client, undone.made.entryId), [
            '1000D250=338',
            '6100C250=338',
          ]);
        });
      },
    );

    await t.test(
      'changed money is taken back only when no half of it is matched, and nets on both accounts',
      async () => {
        const exchange = randomUUID();
        const [left, arrived] = await w.flow(async (client) => {
          await client.query(
            `INSERT INTO platform.currency_exchanges (tenant_id,environment_id,company_id,exchange_id,moved_on,from_account_id,to_account_id,between_account_id,
                 from_currency,to_currency,left_amount,arrived_amount,home_amount,principal_id,invocation_id)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'CAD','USD',139240,100000,139240,gen_random_uuid(),gen_random_uuid())`,
            [
              w.tenant,
              w.environment,
              c.id,
              exchange,
              DAY,
              c.bank2,
              c.bank,
              between,
            ],
          );
          const told = {
            reasonCode: 'currency.exchange',
            exchangeId: exchange,
          };
          const first = await write(
            client,
            'CAD',
            DAY,
            [
              [between, 'D', 139_240],
              [c.bank2, 'C', 139_240],
            ],
            told,
          );
          const second = await write(
            client,
            'USD',
            DAY,
            [
              [c.bank, 'D', 100_000],
              [between, 'C', 100_000],
            ],
            told,
          );
          await client.query(
            'UPDATE platform.currency_exchanges SET from_entry=$2,to_entry=$3 WHERE exchange_id=$1',
            [exchange, first, second],
          );
          return [first, second] as const;
        }, 'COMMIT');
        const [line] = await w.lines(c, [[DAY, 100_000]], 'USD');
        const takeBack = async (client: PoolClient) => {
          const invocation = randomUUID();
          await client.query(
            `UPDATE platform.currency_exchanges SET undone_on='2026-03-12',undo_invocation=$2,undo_xact=pg_current_xact_id() WHERE exchange_id=$1`,
            [exchange, invocation],
          );
          const told = (entry: string) => ({
            entryOrdinal: entry === left ? 1 : 2,
            reasonCode: 'currency.exchangeVoid',
            exchangeId: exchange,
            takesBackEntry: entry,
            operationReceiptId: invocation,
          });
          const first = await write(
            client,
            'CAD',
            '2026-03-12',
            [
              [between, 'C', 139_240],
              [c.bank2, 'D', 139_240],
            ],
            told(left),
          );
          const second = await write(
            client,
            'USD',
            '2026-03-12',
            [
              [c.bank, 'C', 100_000],
              [between, 'D', 100_000],
            ],
            told(arrived),
          );
          await client.query(
            'UPDATE platform.currency_exchanges SET undo_from_entry=$2,undo_to_entry=$3 WHERE exchange_id=$1',
            [exchange, first, second],
          );
          return [first, second];
        };
        await w.flow(async (client) => {
          const done = await w.match(client, c, [
            {
              lineId: line!,
              entryId: arrived,
              lineNumber: 1,
              amount: '1000.00',
            },
          ]);
          assert.equal(done.outcome, 'admitted');
          await assert.rejects(
            takeBack(client),
            /bank\.entryMatched/u,
            'a matched half was taken back',
          );
        });
        await w.flow(async (client) => {
          const [first, second] = await takeBack(client);
          assert.deepEqual(await worth(client, second), [
            '1000C100000=139240',
            '1950D100000=139240',
          ]);
          const { rows } = await client.query<{ id: string }>(
            "SELECT n.id FROM north_star_internal.bank_netted($1,'2026-12-31') n(id) ORDER BY 1",
            [c.id],
          );
          assert.deepEqual(
            rows.map(({ id }) => id),
            [left, arrived, first, second].sort(),
            'a half of what was taken back stays open',
          );
        });
      },
    );
  });
});
