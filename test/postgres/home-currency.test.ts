// postgres-suite: postgres-818 (estimate 20 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import {
  setUpOtherCurrencies,
  typeRate,
  sayAccountCurrency,
} from '../helpers/other-currency.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

/*
 * CURRENCY-1 slice 1. The books know their currency: what was posted before is not touched, and an
 * entry in another currency carries what it is worth at home, turned once at the rate of its day.
 * Everything goes through the one writer; what the acts of the part do has its own test.
 */
const role = (name: string) => `northstar.ledger:role.${name}`;
const KINDS = {
  bank: 'cash',
  dollars: 'cash',
  revenue: 'revenue',
  costs: 'expense',
  loan: 'loan',
  stock: 'inventory_asset',
  tax: 'tax_payable',
  between: 'currency_clearing',
} as const;
type Accounts = Readonly<Record<keyof typeof KINDS, string>> & {
  readonly id: string;
};
type Leg = readonly [account: string, side: 'D' | 'C', amount: number];

async function booksWorld(client: PoolClient, tenant: string) {
  const environment = randomUUID();
  await client.query(
    "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
    [tenant, environment],
  );
  await client.query('INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)', [
    tenant,
    `t-${tenant.slice(0, 8)}`,
  ]);
  await client.query(
    "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'books')",
    [tenant, environment],
  );
  await seedBusinessCalendar(client, {
    tenantId: tenant,
    timeZone: 'America/Vancouver',
    boundary: '00:00',
  });
  const company = async (): Promise<Accounts> => {
    const id = randomUUID();
    await client.query(
      'SELECT north_star_internal.ledger_provision_company($1)',
      [id],
    );
    await client.query(
      "SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')",
      [id],
    );
    const made: Record<string, string> = { id };
    for (const [at, [name, kind]] of Object.entries(KINDS).entries()) {
      made[name] = randomUUID();
      await client.query(
        'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
        [id, made[name], String(1000 + at * 10), role(kind), name],
      );
    }
    return made as unknown as Accounts;
  };
  const write = async (
    { id }: Accounts,
    day: string,
    currency: string,
    legs: readonly Leg[],
    more: Record<string, unknown> = {},
    kind = 'manual',
    mirrors: string | null = null,
    by: PoolClient = client,
  ): Promise<string> =>
    (
      await by.query<{ entry: string }>(
        'SELECT north_star_internal.ledger_write_entry(gen_random_uuid(),$1,$2,$3,$4,$5,$6,$7) AS entry',
        [
          id,
          kind,
          JSON.stringify({ civil: day }),
          currency,
          mirrors
            ? null
            : JSON.stringify(
                legs.map(([accountId, side, amount]) => ({
                  accountId,
                  side,
                  amount,
                  ...(kind === 'posting' && { roleId: role('expense') }),
                })),
              ),
          JSON.stringify({
            ...(!mirrors && {
              operationReceiptId: randomUUID(),
              entryOrdinal: 1,
            }),
            ...more,
          }),
          mirrors,
        ],
      )
    ).rows[0]!.entry;
  const lines = async (entry: string) =>
    (
      await client.query<{ side: string; amount: string; home: string }>(
        `SELECT side, amount::text, home_amount::text AS home FROM platform.ledger_lines WHERE entry_id=$1 ORDER BY line_number`,
        [entry],
      )
    ).rows.map(({ side, amount, home }) => [side, +amount, +home]);
  return { tenant, environment, company, write, lines };
}
const refusal = (pending: Promise<unknown>) =>
  pending.then(
    () => 'admitted',
    (error: unknown) => (error as Error).message,
  );

test('a filled database keeps every posted entry, fingerprint and figure', async () => {
  await withEphemeralPostgres('home-currency-filled', async ({ pool }) => {
    const client = await pool.connect();
    try {
      const all = await loadMigrations('db/migrations');
      const at = all.findIndex(({ name }) =>
        name.endsWith('_home_currency.sql'),
      );
      assert.ok(at > 0);
      await runMigrations(client, all.slice(0, at));
      const w = await booksWorld(client, randomUUID());
      const [cad, usd, both, none] = [
        await w.company(),
        await w.company(),
        await w.company(),
        await w.company(),
      ];
      for (const [books, currencies] of [
        [cad, ['CAD']],
        [usd, ['USD']],
        [both, ['CAD', 'USD']],
      ] as const)
        for (const currency of currencies)
          for (const [day, amount] of [
            ['2026-02-03', 10_500],
            ['2026-02-20', 333],
            ['2026-03-05', 1],
          ] as const)
            await w.write(books, day, currency, [
              [books.costs, 'D', amount],
              [books.loan, 'D', 7],
              [books.bank, 'C', amount + 7],
            ]);
      const told = async () =>
        (
          await client.query<{ told: string }>(
            `SELECT jsonb_build_object(
              'entries', (SELECT jsonb_agg(to_jsonb(x) - ARRAY['rate','rate_day','rate_factor_id','rate_from','follows_entry','written_xact'] ORDER BY x.entry_id) FROM platform.ledger_entries x),
              'lines', (SELECT jsonb_agg(to_jsonb(l) - ARRAY['converted','home_amount'] ORDER BY l.entry_id, l.line_number) FROM platform.ledger_lines l),
              'balances', (SELECT jsonb_agg(to_jsonb(b) - ARRAY['home_debit_total','home_credit_total'] ORDER BY b.company_id, b.account_id, b.currency_code, b.accounting_month) FROM platform.ledger_balances b),
              'companies', (SELECT jsonb_agg(to_jsonb(c) - ARRAY['home_currency','home_currency_from'] ORDER BY c.company_id) FROM platform.ledger_companies c)
            )::text AS told`,
          )
        ).rows[0]!.told;
      const before = await told();
      await runMigrations(client, all.slice(0, at + 1));
      assert.equal(await told(), before);
      // And through the last one there is: the later ones change the same tables again.
      assert.ok(all.length > at + 1);
      await runMigrations(client, all);
      assert.equal(await told(), before);
      const count = async (sql: string) =>
        Number(
          (
            await client.query<{ n: string }>(
              `SELECT count(*) AS n FROM ${sql}`,
            )
          ).rows[0]!.n,
        );
      // 0519 stamps all older entries in the migration transaction.
      // None of those entries may count as written by a later request.
      assert.equal(
        await count(
          'platform.ledger_entries WHERE written_xact IS NULL OR written_xact = pg_current_xact_id()',
        ),
        0,
      );
      assert.equal(
        await count(
          '(SELECT DISTINCT written_xact FROM platform.ledger_entries) AS stamps',
        ),
        1,
      );
      assert.equal(
        await count(
          'platform.ledger_lines WHERE converted IS NOT NULL OR home_amount <> amount',
        ),
        0,
      );
      assert.equal(await count('platform.ledger_lines'), 36);
      assert.equal(
        await count(
          'platform.ledger_balances WHERE (home_debit_total,home_credit_total) IS DISTINCT FROM (debit_total,credit_total)',
        ),
        0,
      );
      assert.equal(
        await count(
          'platform.ledger_entries WHERE rate IS NOT NULL OR rate_from IS NOT NULL OR follows_entry IS NOT NULL',
        ),
        0,
      );
      const homes = new Map(
        (
          await client.query<{ company_id: string; home: string | null }>(
            'SELECT company_id, home_currency AS home FROM platform.ledger_companies',
          )
        ).rows.map((row) => [row.company_id, row.home]),
      );
      assert.deepEqual(
        [cad, usd, both, none].map(({ id }) => homes.get(id)),
        ['CAD', 'USD', null, 'CAD'],
      );
      // The books go on: at home as before, and the ones that stay apart in both.
      for (const [books, currency] of [
        [cad, 'CAD'],
        [usd, 'USD'],
        [both, 'CAD'],
        [both, 'USD'],
      ] as const)
        await w.write(books, '2026-03-09', currency, [
          [books.costs, 'D', 100],
          [books.bank, 'C', 100],
        ]);
      assert.equal(
        await refusal(
          w.write(usd, '2026-03-09', 'CAD', [
            [usd.costs, 'D', 100],
            [usd.bank, 'C', 100],
          ]),
        ),
        'ledger.currencyNotSetUp: USD, CAD',
      );
      for (const { id } of [cad, both])
        assert.match(
          await refusal(
            client.query(
              "UPDATE platform.ledger_companies SET home_currency='EUR' WHERE company_id=$1",
              [id],
            ),
          ),
          /^ledger\.homeCurrencyFrozen: (?:CAD|none)$/u,
        );
    } finally {
      client.release();
    }
  });
});

test('an entry in another currency carries what it is worth at home', async (t) => {
  await withEphemeralPostgres('home-currency-writer', async ({ pool }) => {
    const client = await pool.connect();
    try {
      await runMigrations(client, await loadMigrations('db/migrations'));
      const w = await booksWorld(client, randomUUID());
      const a = await w.company();
      await sayAccountCurrency(client, a.dollars, 'USD');
      const usd = (
        day: string,
        amount: number,
        more = {},
        debit = a.costs,
        credit = a.dollars,
      ) =>
        w.write(
          a,
          day,
          'USD',
          [
            [debit, 'D', amount],
            [credit, 'C', amount],
          ],
          more,
        );

      await t.test('without the set-up it is refused in words', async () => {
        assert.equal(
          await refusal(usd('2026-05-04', 100_000)),
          'ledger.currencyNotSetUp: CAD, USD',
        );
      });
      await setUpOtherCurrencies(client, a.id, {
        USD: [['2026-05-03', '1.35']],
      });
      await t.test('1,000.00 USD at 1.35 is 1,350.00 CAD', async () => {
        const entry = await usd('2026-05-04', 100_000);
        assert.deepEqual(await w.lines(entry), [
          ['D', 100_000, 135_000],
          ['C', 100_000, 135_000],
        ]);
        const { rows } = await client.query(
          `SELECT trim_scale(rate)::text AS rate, rate_day::text AS day, rate_from AS "from" FROM platform.ledger_entries WHERE entry_id=$1`,
          [entry],
        );
        assert.deepEqual(rows, [
          { rate: '1.35', day: '2026-05-03', from: 'rate' },
        ]);
      });
      await t.test(
        'a missing and an old rate refuse; five days are taken',
        async () => {
          assert.equal(
            await refusal(usd('2026-05-02', 100)),
            'ledger.rateMissing: USD, 2026-05-02',
          );
          assert.equal(await refusal(usd('2026-05-08', 100)), 'admitted');
          assert.equal(
            await refusal(usd('2026-05-09', 100)),
            'ledger.rateStale: USD, 2026-05-03, 2026-05-09',
          );
          assert.equal(
            await refusal(
              w.write(a, '2026-05-04', 'EUR', [
                [a.costs, 'D', 100],
                [a.bank, 'C', 100],
              ]),
            ),
            'ledger.currencyNotSetUp: CAD, EUR',
          );
        },
      );
      await t.test('a caller cannot send a home amount or a rate', async () => {
        for (const extra of [
          { converted: 1 },
          { home_amount: 1 },
          { rate: '2' },
        ])
          assert.equal(
            await refusal(
              client.query(
                "SELECT north_star_internal.ledger_write_entry(gen_random_uuid(),$1,'manual','{\"civil\":\"2026-05-04\"}','USD',$2,$3,NULL)",
                [
                  a.id,
                  JSON.stringify([
                    { accountId: a.costs, side: 'D', amount: 100, ...extra },
                    { accountId: a.dollars, side: 'C', amount: 100 },
                  ]),
                  JSON.stringify({
                    operationReceiptId: randomUUID(),
                    entryOrdinal: 1,
                  }),
                ],
              ),
            ),
            'ledger.invalidEntry',
          );
      });
      await t.test(
        'both sides share the one total, whatever the lines',
        async () => {
          await typeRate(client, a.id, 'USD', '2026-06-01', '1.3527');
          // Three thirds of 1,000.00 and one line of it whole: 1,352.70 on each side.
          const entry = await w.write(a, '2026-06-01', 'USD', [
            [a.costs, 'D', 33_333],
            [a.loan, 'D', 33_333],
            [a.costs, 'D', 33_334],
            [a.dollars, 'C', 100_000],
          ]);
          assert.deepEqual(await w.lines(entry), [
            ['D', 33_333, 45_090],
            ['D', 33_333, 45_089],
            ['D', 33_334, 45_091],
            ['C', 100_000, 135_270],
          ]);
          let seed = 7;
          const drawn = (most: number) =>
            (seed = (seed * 48_271) % 2_147_483_647) % most;
          for (let round = 0; round < 150; round += 1) {
            const many = Array.from(
              { length: 1 + drawn(9) },
              () => 1 + drawn(99_999),
            );
            const whole = many.reduce((sum, one) => sum + one, 0);
            const made = await w.lines(
              await w.write(a, '2026-06-02', 'USD', [
                ...many.map((amount): Leg => [a.costs, 'D', amount]),
                [a.dollars, 'C', whole],
              ]),
            );
            const home = made.at(-1)![2] as number;
            assert.ok(Math.abs(home - whole * 1.3527) <= 0.5 + 1e-6);
            assert.equal(
              made
                .slice(0, -1)
                .reduce((sum, [, , one]) => sum + (one as number), 0),
              home,
            );
          }
        },
      );
      await t.test(
        'half a cent goes to the even one, and nothing at home is refused',
        async () => {
          await typeRate(client, a.id, 'USD', '2026-06-10', '1.5');
          assert.deepEqual((await w.lines(await usd('2026-06-10', 1)))[0], [
            'D',
            1,
            2,
          ]);
          assert.deepEqual((await w.lines(await usd('2026-06-10', 3)))[0], [
            'D',
            3,
            4,
          ]);
          await typeRate(client, a.id, 'USD', '2026-06-20', '0.3');
          assert.equal(
            await refusal(usd('2026-06-20', 1)),
            'ledger.homeAmountZero',
          );
        },
      );
      await t.test(
        'tax, goods and what nobody thought about are refused',
        async () => {
          assert.equal(
            await refusal(usd('2026-06-10', 100, {}, a.costs, a.tax)),
            'ledger.currencyTax',
          );
          assert.equal(
            await refusal(usd('2026-06-10', 100, {}, a.stock)),
            'ledger.currencyKept: CAD, 1050 stock',
          );
          assert.equal(
            await refusal(usd('2026-06-10', 100, {}, a.between)),
            'ledger.currencyKept: CAD, 1070 between',
          );
          for (const reasonCode of ['fixedAsset.depreciation', 'made.today'])
            assert.equal(
              await refusal(usd('2026-06-10', 100, { reasonCode })),
              'ledger.currencyNotHere: CAD, USD',
            );
        },
      );
      await t.test(
        'what takes an entry back carries its cents, not the rate of today',
        async () => {
          await typeRate(client, a.id, 'USD', '2026-07-02', '1.35');
          const fee = await usd('2026-07-02', 555, { reasonCode: 'bank.fee' });
          await typeRate(client, a.id, 'USD', '2026-07-02', '1.5');
          const back = async (named: object) =>
            w.write(
              a,
              '2026-07-02',
              'USD',
              [
                [a.costs, 'C', 555],
                [a.dollars, 'D', 555],
              ],
              { reasonCode: 'bank.postReversal', ...named },
            );
          assert.equal(await refusal(back({})), 'ledger.takesBackUnnamed');
          assert.deepEqual(
            await w.lines(await back({ takesBackEntry: fee })),
            [
              ['C', 555, 749],
              ['D', 555, 749],
            ],
            'not its own cents',
          );
          assert.deepEqual(await w.lines(fee), [
            ['D', 555, 749],
            ['C', 555, 749],
          ]);
          // A scheduled turning back is a mirror: the same.
          const month = await usd('2026-07-02', 1_001);
          await client.query(
            `INSERT INTO platform.ledger_scheduled_reversals(tenant_id,environment_id,company_id,original_entry_id,currency_code,reverse_on,state)
             VALUES ($1,$2,$3,$4,'USD','2026-07-20','due')`,
            [w.tenant, w.environment, a.id, month],
          );
          assert.deepEqual(
            await w.lines(
              await w.write(
                a,
                '2026-07-20',
                'USD',
                [],
                { reversesEntryId: month },
                'reversal',
                month,
              ),
            ),
            [
              ['C', 1_001, 1_502],
              ['D', 1_001, 1_502],
            ],
          );
        },
      );
      await t.test(
        'a stored home amount that does not follow from its rate cannot commit',
        async () => {
          const [rate] = (
            await client.query<{ id: string }>(
              "SELECT factor_id AS id FROM platform.dated_factors WHERE factor_date='2026-05-03'",
            )
          ).rows;
          const stored = async (
            home: readonly [number | null, number | null],
          ) => {
            const entry = randomUUID();
            await client.query('BEGIN');
            try {
              await client.query(
                `INSERT INTO platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code,accounting_date,recorded_at,
                 entry_kind,operation_receipt_id,entry_ordinal,entry_number,inputs_digest,rate,rate_day,rate_factor_id,rate_from)
               VALUES ($1,$2,$3,$4,'USD','2026-05-04',clock_timestamp(),'manual',gen_random_uuid(),1,$5,repeat('a',64),1.35,'2026-05-03',$6,'rate')`,
                [
                  w.tenant,
                  w.environment,
                  entry,
                  a.id,
                  9_000_000 + Math.floor(Math.random() * 99_999),
                  rate!.id,
                ],
              );
              for (const [at, [account, side, converted]] of (
                [
                  [a.costs, 'D', home[0]],
                  [a.dollars, 'C', home[1]],
                ] as const
              ).entries())
                await client.query(
                  `INSERT INTO platform.ledger_lines(tenant_id,environment_id,entry_id,line_number,company_id,account_id,role_id,side,currency_code,amount,converted)
                   VALUES ($1,$2,$3,$4,$5,$6,'northstar.ledger:role.cash',$7,'USD',100,$8)`,
                  [
                    w.tenant,
                    w.environment,
                    entry,
                    at + 1,
                    a.id,
                    account,
                    side,
                    converted,
                  ],
                );
              await client.query('COMMIT');
              return 'admitted';
            } catch (error) {
              await client.query('ROLLBACK');
              return (error as Error).message;
            }
          };
          assert.equal(await stored([135, 134]), 'ledger.homeUnbalanced');
          assert.equal(await stored([136, 136]), 'ledger.homeAmountWrong');
          assert.equal(await stored([null, null]), 'ledger.homeAmountMissing');
        },
      );
      await t.test('the balances keep both sums', async () => {
        const { rows } = await client.query<{ off: string }>(
          `SELECT count(*) AS off FROM platform.ledger_balances b JOIN LATERAL (SELECT coalesce(sum(l.amount) FILTER (WHERE l.side='D'),0) AS d,
               coalesce(sum(l.amount) FILTER (WHERE l.side='C'),0) AS c, coalesce(sum(l.home_amount) FILTER (WHERE l.side='D'),0) AS hd,
               coalesce(sum(l.home_amount) FILTER (WHERE l.side='C'),0) AS hc
             FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
             WHERE (l.company_id,l.account_id,l.currency_code)=(b.company_id,b.account_id,b.currency_code)
               AND date_trunc('month',x.accounting_date)=b.accounting_month) s ON true
             WHERE (b.debit_total,b.credit_total,b.home_debit_total,b.home_credit_total) IS DISTINCT FROM (s.d,s.c,s.hd,s.hc)`,
        );
        assert.equal(rows[0]!.off, '0');
      });
      await t.test('a rate is of one company', async () => {
        const other = await w.company();
        await setUpOtherCurrencies(client, other.id, { USD: [] });
        assert.equal(
          await refusal(
            w.write(other, '2026-05-04', 'USD', [
              [other.costs, 'D', 100],
              [other.loan, 'C', 100],
            ]),
          ),
          'ledger.rateMissing: USD, 2026-05-04',
        );
      });
      await t.test('a bank account holds one currency', async () => {
        for (const [credit, currency, words] of [
          [a.bank, 'USD', 'ledger.accountCurrency: 1000 bank, CAD, USD'],
          [a.dollars, 'CAD', 'ledger.accountCurrency: 1010 dollars, USD, CAD'],
        ] as const)
          assert.equal(
            await refusal(
              w.write(a, '2026-05-04', currency, [
                [a.costs, 'D', 100],
                [credit, 'C', 100],
              ]),
            ),
            words,
          );
      });
    } finally {
      client.release();
    }
  });
});
