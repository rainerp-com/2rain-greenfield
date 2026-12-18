// postgres-suite: postgres-64 (estimate 15 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { PoolClient } from 'pg';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import { readValetObservations } from '../helpers/dated-factor-oracle.js';
import {
  convertEntry,
  homeAmount,
  type OracleLine,
  type Side,
} from '../helpers/ledger-fx-oracle.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// FX-1 (db/migrations/0185_ledger_home_amounts.sql). Every entry carries its
// company's home currency and a frozen rate, every line a home amount; the one
// writer converts and the deferred trigger checks both units. Writer checks go
// through north_star_internal.ledger_write_entry; storage checks insert as the
// table owner, bypassing the writer. Home amounts are compared to the BigInt
// oracle (test/helpers/ledger-fx-oracle.ts), never to the SQL that made them.

const role = (name: string) => `northstar.ledger:role.${name}`;
const WRITE =
  'SELECT north_star_internal.ledger_write_entry(gen_random_uuid(),$1,$2,$3,$4,$5,$6,$7) AS id';
const RECORD =
  "SELECT factor_id FROM north_star_internal.dated_factor_record(NULL,'currency',$1,$2,$3,$4,'owner',NULL,$5)";
const fixture = readValetObservations(
  JSON.parse(
    readFileSync('test/fixtures/bank-of-canada/valet-fx-2026-01.json', 'utf8'),
  ) as unknown,
);

interface Company {
  id: string;
  cash: string;
  bank: string;
  revenue: string;
  rounding: string | null;
}
interface StoredLine {
  line_number: number;
  account_id: string;
  side: Side;
  amount: string;
  home_amount: string;
  line_kind: string;
  role_id: string;
}
interface StoredEntry {
  currency_code: string;
  home_currency: string;
  rate: string;
  rate_source: string | null;
  rate_date: string | null;
  rate_factor_id: string | null;
  inputs_digest: string;
}

/** The refusal text, or "admitted", so a red names what happened. */
const settled = (pending: Promise<unknown>) =>
  pending.then(
    () => 'admitted',
    (error: unknown) => String((error as Error).message),
  );

test('FX-1: the writer converts every entry into its home currency, checked in both units', async (t) => {
  await withEphemeralPostgres('ledger-home-amounts', async ({ pool }) => {
    const tenant = randomUUID(),
      environment = randomUUID(),
      recorder = randomUUID();
    const sessions: PoolClient[] = [];
    const session = async () => {
      const client = await pool.connect();
      sessions.push(client);
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
        [tenant, environment],
      );
      return client;
    };
    try {
      const admin = await session();
      await runMigrations(admin, await loadMigrations('db/migrations'));
      await admin.query(
        "INSERT INTO platform.tenants(id,slug) VALUES ($1,'home-amounts')",
        [tenant],
      );
      await admin.query(
        "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'home-amounts')",
        [tenant, environment],
      );
      await seedBusinessCalendar(admin, {
        tenantId: tenant,
        timeZone: 'America/Vancouver',
        boundary: '00:00',
      });
      const [w1, w2, w3] = [await session(), await session(), await session()];

      const company = async (
        options: {
          source?: 'owner' | 'default';
          rounding?: number;
        } = {},
      ): Promise<Company> => {
        const c: Company = {
          id: randomUUID(),
          cash: randomUUID(),
          bank: randomUUID(),
          revenue: randomUUID(),
          rounding: null,
        };
        await admin.query(
          'SELECT north_star_internal.ledger_provision_company($1)',
          [c.id],
        );
        if ((options.source ?? 'owner') === 'owner')
          await admin.query(
            "SELECT north_star_internal.ledger_set_home_currency($1,'CAD','owner')",
            [c.id],
          );
        await admin.query(
          "SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')",
          [c.id],
        );
        const accounts: [string, string, string][] = [
          [c.cash, '1000', 'cash'],
          [c.bank, '1010', 'cash'],
          [c.revenue, '4000', 'revenue'],
        ];
        for (let i = 0; i < (options.rounding ?? 1); i++) {
          const id = randomUUID();
          c.rounding ??= id;
          accounts.push([id, `69${i}0`, 'rounding_difference']);
        }
        for (const [account, code, kind] of accounts)
          await admin.query(
            'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
            [c.id, account, code, role(kind), `Account ${code}`],
          );
        return c;
      };
      const rate = async (
        from: string,
        day: string,
        factor: string,
        to = 'CAD',
      ) =>
        (
          await admin.query<{ factor_id: string }>(RECORD, [
            from,
            to,
            day,
            factor,
            recorder,
          ])
        ).rows[0]!.factor_id;
      const manualProvenance = () => ({
        operationReceiptId: randomUUID(),
        entryOrdinal: 1,
      });
      const write = async (
        c: Company,
        day: string,
        currency: string,
        lines: object[],
        options: {
          client?: PoolClient;
          kind?: string;
          provenance?: object;
          original?: string;
        } = {},
      ): Promise<string> =>
        (
          await (options.client ?? w1).query<{ id: string }>(WRITE, [
            c.id,
            options.kind ?? 'manual',
            JSON.stringify({ civil: day }),
            currency,
            options.original ? null : JSON.stringify(lines),
            JSON.stringify(options.provenance ?? manualProvenance()),
            options.original ?? null,
          ])
        ).rows[0]!.id;
      const pair = (c: Company, amount: number) => [
        { accountId: c.cash, side: 'D', amount },
        { accountId: c.revenue, side: 'C', amount },
      ];
      /** Dr cash 0.01, Dr bank 0.01, Cr revenue 0.02: at 1.35 the homes are 1, 1, 3. */
      const residueLines = (c: Company) => [
        { accountId: c.cash, side: 'D', amount: 1 },
        { accountId: c.bank, side: 'D', amount: 1 },
        { accountId: c.revenue, side: 'C', amount: 2 },
      ];
      /**
       * An issued invoice: Dr cash 100.01, Dr bank 0.01, Cr revenue 100.02. At
       * 1.35 the homes are 135.01, 0.01, 135.03 and a 0.01 debit rounding line;
       * at 1.40 every home amount differs (140.01, 0.01, 140.03).
       */
      const invoiceLines = (c: Company) => [
        { accountId: c.cash, side: 'D', amount: 10001, roleId: role('cash') },
        { accountId: c.bank, side: 'D', amount: 1, roleId: role('cash') },
        {
          accountId: c.revenue,
          side: 'C',
          amount: 10002,
          roleId: role('revenue'),
        },
      ];
      const entry = async (id: string): Promise<StoredEntry> =>
        (
          await admin.query<StoredEntry>(
            `SELECT x.currency_code, x.home_currency, x.rate::text, x.rate_source,
                    to_char(x.rate_date,'YYYY-MM-DD') AS rate_date, x.rate_factor_id, x.inputs_digest
               FROM platform.ledger_entries x WHERE x.entry_id=$1`,
            [id],
          )
        ).rows[0]!;
      /** The digest before FX-1, recomputed from stored rows and the caller's provenance. */
      const preFxDigest = async (id: string, provenance: object) =>
        (
          await admin.query<{ digest: string }>(
            `SELECT encode(sha256(convert_to(jsonb_build_object('company',x.company_id,'kind',x.entry_kind,
                      'currency',x.currency_code,'accountingDate',to_char(x.accounting_date,'YYYY-MM-DD'),
                      'provenance',$2::jsonb,
                      'lines',(SELECT jsonb_agg(jsonb_build_object('n',l.line_number,'accountId',l.account_id,
                        'roleId',l.role_id,'qualifier',NULL,'side',l.side,'amount',l.amount) ORDER BY l.line_number)
                        FROM platform.ledger_lines l WHERE l.entry_id=x.entry_id))::text,'UTF8')),'hex') AS digest
               FROM platform.ledger_entries x WHERE x.entry_id=$1`,
            [id, JSON.stringify(provenance)],
          )
        ).rows[0]!.digest;
      const lines = async (id: string) =>
        (
          await admin.query<StoredLine>(
            `SELECT line_number, account_id, side, amount::text, home_amount::text, line_kind, role_id
               FROM platform.ledger_lines WHERE entry_id=$1 ORDER BY line_number`,
            [id],
          )
        ).rows;
      const balances = async (c: Company, currency: string) =>
        (
          await admin.query<{
            account_id: string;
            debit: string;
            credit: string;
            home_debit: string;
            home_credit: string;
          }>(
            `SELECT account_id, sum(debit_total)::text AS debit, sum(credit_total)::text AS credit,
                    sum(home_debit_total)::text AS home_debit, sum(home_credit_total)::text AS home_credit
               FROM platform.ledger_balances WHERE company_id=$1 AND currency_code=$2
               GROUP BY account_id ORDER BY account_id`,
            [c.id, currency],
          )
        ).rows;
      const entryCount = async (c: Company) =>
        Number(
          (
            await admin.query<{ n: string }>(
              'SELECT count(*) AS n FROM platform.ledger_entries WHERE company_id=$1',
              [c.id],
            )
          ).rows[0]!.n,
        );
      /** The stored lines must equal the oracle's conversion, rounding line included. */
      const assertOracle = (
        stored: StoredLine[],
        input: OracleLine[],
        factor: string,
        message: string,
        exponent = 0,
      ) => {
        const converted = convertEntry(input, factor, exponent);
        const ordinary = stored.filter((l) => l.line_kind === 'ordinary');
        assert.deepEqual(
          ordinary.map((l) => [
            l.side,
            BigInt(l.amount),
            BigInt(l.home_amount),
          ]),
          input.map((l, i) => [l.side, l.amount, converted.homes[i]]),
          `${message}: an ordinary line's home amount is not the oracle's`,
        );
        const rounding = stored.filter((l) => l.line_kind === 'rounding');
        assert.deepEqual(
          rounding.map((l) => ({
            side: l.side,
            home: BigInt(l.home_amount),
            amount: l.amount,
          })),
          converted.rounding === null
            ? []
            : [{ ...converted.rounding, amount: '0' }],
          `${message}: the rounding line is not the oracle's`,
        );
      };
      /** One storage transaction as the owner, bypassing the writer. */
      const direct = async (
        c: Company,
        rows: {
          accountId: string;
          side: Side;
          amount: number;
          home: number;
          kind?: string;
          role?: string;
        }[],
        header: Record<string, unknown> = {},
      ) => {
        const entryId = randomUUID();
        const h = {
          currency: 'USD',
          home: 'CAD',
          rate: '1.35',
          source: 'owner',
          date: '2026-02-02',
          ...header,
        };
        // A foreign entry names its stored rate row (ruling 7): the 1.35 row
        // unless the header names another; an entry without a source has none.
        const factor =
          'factor' in header
            ? header.factor
            : h.source === null
              ? null
              : usdFactor;
        await w3.query('BEGIN');
        try {
          await w3.query(
            `INSERT INTO platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code,accounting_date,
               recorded_at,entry_kind,operation_receipt_id,entry_ordinal,entry_number,inputs_digest,home_currency,rate,
               rate_source,rate_date,rate_factor_id)
             VALUES ($1,$2,$3,$4,$5,'2026-02-03',clock_timestamp(),'manual',gen_random_uuid(),1,$6,repeat('b',64),$7,
               $8::numeric,$9,$10::date,$11::uuid)`,
            [
              tenant,
              environment,
              entryId,
              c.id,
              h.currency,
              800000 + Math.floor(Math.random() * 99999),
              h.home,
              h.rate,
              h.source,
              h.date,
              factor,
            ],
          );
          let n = 0;
          for (const row of rows) {
            n++;
            await w3.query(
              `INSERT INTO platform.ledger_lines(tenant_id,environment_id,entry_id,line_number,company_id,account_id,role_id,
                 side,currency_code,amount,home_amount,line_kind)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
              [
                tenant,
                environment,
                entryId,
                n,
                c.id,
                row.accountId,
                row.role ?? role('cash'),
                row.side,
                h.currency,
                row.amount,
                row.home,
                row.kind ?? 'ordinary',
              ],
            );
          }
          await w3.query('COMMIT');
        } catch (error) {
          await w3.query('ROLLBACK');
          throw error;
        }
      };

      const usdFactor = await rate('USD', '2026-02-02', '1.35');
      const usd = await company();

      // ------------------------------------------------------------- home unit
      await t.test(
        'a home-currency entry keeps rate 1, home = amount, and its pre-FX-1 digest',
        async () => {
          const provenance = manualProvenance();
          const id = await write(usd, '2026-02-03', 'CAD', pair(usd, 10500), {
            provenance,
          });
          const stored = await entry(id);
          assert.deepEqual(
            [
              stored.home_currency,
              stored.rate,
              stored.rate_source,
              stored.rate_date,
              stored.rate_factor_id,
            ],
            ['CAD', '1.000000000000', null, null, null],
            'a home-currency entry carries a rate',
          );
          assert.deepEqual(
            (await lines(id)).map((l) => [
              l.amount,
              l.home_amount,
              l.line_kind,
            ]),
            [
              ['10500', '10500', 'ordinary'],
              ['10500', '10500', 'ordinary'],
            ],
            'a home-currency line was converted',
          );
          assert.equal(
            stored.inputs_digest,
            await preFxDigest(id, provenance),
            'a home-currency entry digest changed',
          );
          // An entry of the residue shape in the home currency has no rounding line.
          const exact = await write(
            usd,
            '2026-02-03',
            'CAD',
            residueLines(usd),
          );
          assert.deepEqual(
            (await lines(exact)).map((l) => l.line_kind),
            ['ordinary', 'ordinary', 'ordinary'],
            'a home-currency entry got a rounding line',
          );
        },
      );

      // ---------------------------------------------------------- conversion
      await t.test(
        'a USD entry converts at the recorded rate of its date, frozen with its row',
        async () => {
          const factorId = (
            await admin.query<{ id: string }>(
              "SELECT factor_id AS id FROM platform.dated_factors WHERE from_unit='USD' AND factor_date='2026-02-02'",
            )
          ).rows[0]!.id;
          const provenance = manualProvenance();
          const id = await write(usd, '2026-02-03', 'USD', pair(usd, 10000), {
            provenance,
          });
          const stored = await entry(id);
          assert.deepEqual(
            [
              stored.home_currency,
              stored.rate,
              stored.rate_source,
              stored.rate_date,
              stored.rate_factor_id,
            ],
            ['CAD', '1.350000000000', 'owner', '2026-02-02', factorId],
            'the entry did not freeze the rate of its date and its row',
          );
          assert.deepEqual(
            (await lines(id)).map((l) => [l.amount, l.home_amount]),
            [
              ['10000', '13500'],
              ['10000', '13500'],
            ],
            'USD 100.00 at 1.35 is not CAD 135.00',
          );
          // FX-LANDING-1: the digest is the one shared derivation (0146) that
          // claim issuers recompute; the rate lives on the entry's own columns.
          assert.equal(
            stored.inputs_digest,
            await preFxDigest(id, provenance),
            'a foreign entry digest is not the shared ledger_entry_digest',
          );
          const cash = (await balances(usd, 'USD')).find(
            (b) => b.account_id === usd.cash,
          );
          assert.deepEqual(
            cash && [cash.debit, cash.home_debit],
            ['10000', '13500'],
            'the balance row does not carry the home total',
          );
        },
      );

      await t.test(
        'every line of fixture-rate entries equals the oracle, rounding line included',
        async () => {
          for (const row of fixture) await rate(row.from, row.date, row.factor);
          const c = await company();
          let seed = 7n;
          const next = (bound: bigint) => {
            seed = (seed * 1_103_515_245n + 12_345n) % 2_147_483_648n;
            return seed % bound;
          };
          const days = [
            ...new Set(
              fixture.filter((o) => o.from === 'USD').map((o) => o.date),
            ),
          ].slice(0, 6);
          for (const currency of ['USD', 'EUR'])
            for (const day of days) {
              const factor = fixture.find(
                (o) => o.from === currency && o.date === day,
              )!.factor;
              const a = next(90_000n) + 1n,
                b = next(90_000n) + 1n;
              const input: OracleLine[] = [
                { side: 'D', amount: a },
                { side: 'D', amount: b },
                { side: 'C', amount: a + b },
              ];
              const id = await write(c, day, currency, [
                { accountId: c.cash, side: 'D', amount: Number(a) },
                { accountId: c.bank, side: 'D', amount: Number(b) },
                { accountId: c.revenue, side: 'C', amount: Number(a + b) },
              ]);
              const stored = await entry(id);
              assert.equal(
                BigInt(stored.rate.replace('.', '')),
                BigInt(
                  (factor.split('.')[0] ?? '') +
                    (factor.split('.')[1] ?? '').padEnd(12, '0'),
                ),
                `${currency} ${day}: the entry did not freeze the fixture rate`,
              );
              assertOracle(
                await lines(id),
                input,
                factor,
                `${currency} ${day}`,
              );
            }
        },
      );

      await t.test(
        'conversion rounds half to even, never half up',
        async () => {
          const c = await company();
          await rate('USD', '2026-07-01', '2.5');
          // 0.01 x 2.5 = 0.025 -> 0.02; 0.03 x 2.5 = 0.075 -> 0.08; 0.04 -> 0.10.
          const id = await write(c, '2026-07-01', 'USD', [
            { accountId: c.cash, side: 'D', amount: 1 },
            { accountId: c.bank, side: 'D', amount: 3 },
            { accountId: c.revenue, side: 'C', amount: 4 },
          ]);
          const stored = await lines(id);
          assert.deepEqual(
            stored.map((l) => l.home_amount),
            ['2', '8', '10'],
            'a half minor unit was not rounded to even',
          );
          assertOracle(
            stored,
            [
              { side: 'D', amount: 1n },
              { side: 'D', amount: 3n },
              { side: 'C', amount: 4n },
            ],
            '2.5',
            'half-even',
          );
        },
      );

      await t.test(
        'the rounding residue goes on one line to the mapped rounding account',
        async () => {
          const id = await write(usd, '2026-02-03', 'USD', residueLines(usd));
          const stored = await lines(id);
          assertOracle(
            stored,
            [
              { side: 'D', amount: 1n },
              { side: 'D', amount: 1n },
              { side: 'C', amount: 2n },
            ],
            '1.35',
            'residue',
          );
          assert.deepEqual(
            stored.at(-1) && [
              stored.at(-1)!.line_number,
              stored.at(-1)!.account_id,
              stored.at(-1)!.role_id,
            ],
            [4, usd.rounding, role('rounding_difference')],
            'the rounding line is not the last line on the rounding account',
          );
          // A map binding for the currency wins over the sole account of the kind.
          const bound = await company({ rounding: 1 });
          const other = randomUUID();
          await admin.query(
            'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
            [
              bound.id,
              other,
              '6990',
              role('rounding_difference'),
              'FX rounding',
            ],
          );
          await admin.query(
            `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,qualifier,currency_code,account_id)
             VALUES ($1,$2,$3,$4,NULL,'USD',$5)`,
            [tenant, environment, bound.id, role('rounding_difference'), other],
          );
          const mapped = await lines(
            await write(bound, '2026-02-03', 'USD', residueLines(bound)),
          );
          assert.equal(
            mapped.at(-1)?.account_id,
            other,
            'the map binding was not used',
          );
          // Two accounts and no binding: ambiguous; none: unmapped. Nothing is written.
          const two = await company({ rounding: 2 });
          assert.equal(
            await settled(write(two, '2026-02-03', 'USD', residueLines(two))),
            'ledger.ambiguousRole: northstar.ledger:role.rounding_difference',
          );
          const none = await company({ rounding: 0 });
          assert.equal(
            await settled(write(none, '2026-02-03', 'USD', residueLines(none))),
            'ledger.unmappedRole: northstar.ledger:role.rounding_difference',
            'an entry with a residue posted without a rounding account',
          );
          assert.equal(await entryCount(none), 0);
          // No residue, no account needed.
          assert.equal(
            await settled(write(none, '2026-02-03', 'USD', pair(none, 10000))),
            'admitted',
          );
        },
      );

      await t.test(
        'the rounding account joins the ascending account lock',
        async () => {
          const c = await company();
          await w2.query('BEGIN');
          await w2.query(
            'SELECT FROM platform.ledger_accounts WHERE account_id=$1 FOR NO KEY UPDATE',
            [c.rounding],
          );
          const pid = (
            await w1.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
          ).rows[0]!.pid;
          const pending = settled(
            write(c, '2026-02-03', 'USD', residueLines(c)),
          );
          let waited = false;
          for (let attempt = 0; attempt < 200 && !waited; attempt++) {
            waited = (
              await admin.query<{ waiting: boolean }>(
                'SELECT cardinality(pg_blocking_pids($1)) > 0 AS waiting',
                [pid],
              )
            ).rows[0]!.waiting;
            if (!waited) await new Promise((r) => setTimeout(r, 25));
          }
          await w2.query('COMMIT');
          assert.equal(await pending, 'admitted');
          assert.ok(
            waited,
            'the writer never waited for the rounding account lock',
          );
        },
      );

      // ------------------------------------------------------------- storage
      await t.test(
        'storage refuses home amounts that do not balance or do not convert',
        async () => {
          const r = usd.rounding!;
          assert.equal(
            await settled(
              direct(usd, [
                { accountId: usd.cash, side: 'D', amount: 1, home: 1 },
                { accountId: usd.bank, side: 'D', amount: 1, home: 1 },
                { accountId: usd.revenue, side: 'C', amount: 2, home: 3 },
              ]),
            ),
            'ledger.homeUnbalanced',
            'an entry with home debits 2 and credits 3 committed',
          );
          assert.equal(
            await settled(
              direct(usd, [
                { accountId: usd.cash, side: 'D', amount: 10000, home: 13500 },
                {
                  accountId: usd.revenue,
                  side: 'C',
                  amount: 10000,
                  home: 13500,
                },
                {
                  accountId: r,
                  side: 'C',
                  amount: 0,
                  home: 100,
                  kind: 'rounding',
                  role: role('rounding_difference'),
                },
              ]),
            ),
            'ledger.roundingResidue',
            'a rounding line of 1.00 on a two-line entry committed',
          );
          assert.equal(
            await settled(
              direct(usd, [
                { accountId: usd.cash, side: 'D', amount: 10000, home: 13501 },
                {
                  accountId: usd.revenue,
                  side: 'C',
                  amount: 10000,
                  home: 13500,
                },
                {
                  accountId: r,
                  side: 'C',
                  amount: 0,
                  home: 1,
                  kind: 'rounding',
                  role: role('rounding_difference'),
                },
              ]),
            ),
            'ledger.homeAmountMismatch',
            'a caller-supplied home amount off by 0.01 committed',
          );
          assert.match(
            await settled(
              direct(
                usd,
                [
                  { accountId: usd.cash, side: 'D', amount: 100, home: 100 },
                  { accountId: usd.revenue, side: 'C', amount: 100, home: 100 },
                ],
                { currency: 'CAD', rate: '1.35', source: null, date: null },
              ),
            ),
            /ledger_entries_home_rate/u,
            'a home-currency entry stored a rate other than 1',
          );
          assert.match(
            await settled(
              direct(
                usd,
                [
                  { accountId: usd.cash, side: 'D', amount: 100, home: 100 },
                  { accountId: usd.revenue, side: 'C', amount: 100, home: 100 },
                ],
                {
                  currency: 'USD',
                  home: 'USD',
                  rate: '1',
                  source: null,
                  date: null,
                },
              ),
            ),
            /ledger_entries_home_currency/u,
            "an entry named a home currency that is not its company's",
          );
          assert.match(
            await settled(
              direct(usd, [
                { accountId: usd.cash, side: 'D', amount: 10000, home: 13500 },
                {
                  accountId: usd.revenue,
                  side: 'C',
                  amount: 10000,
                  home: 13500,
                },
                {
                  accountId: r,
                  side: 'C',
                  amount: 5,
                  home: 1,
                  kind: 'rounding',
                  role: role('rounding_difference'),
                },
              ]),
            ),
            /ledger_lines_amount_positive/u,
            'a rounding line carried a transaction amount',
          );
          // The key: once an entry names it, the company's home currency is fixed
          // even for a statement that bypasses the setter.
          assert.match(
            await settled(
              admin.query(
                "UPDATE platform.ledger_companies SET home_currency='USD' WHERE company_id=$1",
                [usd.id],
              ),
            ),
            /ledger_entries_home_currency/u,
            'the home currency changed under posted entries',
          );
        },
      );

      await t.test(
        'home-only lines exist only on the FX kinds; a rounding line only on a foreign entry',
        async () => {
          const r = usd.rounding!;
          assert.equal(
            await settled(
              direct(
                usd,
                [
                  { accountId: usd.cash, side: 'D', amount: 100, home: 100 },
                  { accountId: usd.revenue, side: 'C', amount: 100, home: 100 },
                  {
                    accountId: usd.cash,
                    side: 'D',
                    amount: 0,
                    home: 5,
                    kind: 'homeOnly',
                  },
                  {
                    accountId: usd.revenue,
                    side: 'C',
                    amount: 0,
                    home: 5,
                    kind: 'homeOnly',
                  },
                ],
                { currency: 'CAD', rate: '1', source: null, date: null },
              ),
            ),
            'ledger.homeOnlyRefused',
            'a home-only line was accepted on a manual entry',
          );
          assert.equal(
            await settled(
              direct(
                usd,
                [
                  { accountId: usd.cash, side: 'D', amount: 100, home: 100 },
                  { accountId: usd.revenue, side: 'C', amount: 100, home: 100 },
                  {
                    accountId: r,
                    side: 'D',
                    amount: 0,
                    home: 1,
                    kind: 'rounding',
                    role: role('rounding_difference'),
                  },
                ],
                { currency: 'CAD', rate: '1', source: null, date: null },
              ),
            ),
            'ledger.homeOnlyRefused',
            'a rounding line was accepted on a home-currency entry',
          );
          // The writer takes neither FX kind yet (FX-3b, FX-4), and no caller home amount.
          assert.equal(
            await settled(
              write(usd, '2026-02-03', 'USD', pair(usd, 100), {
                kind: 'revaluation',
              }),
            ),
            'ledger.invalidEntry',
          );
          assert.equal(
            await settled(
              write(usd, '2026-02-03', 'USD', [
                {
                  accountId: usd.cash,
                  side: 'D',
                  amount: 100,
                  homeAmount: 999,
                },
                {
                  accountId: usd.revenue,
                  side: 'C',
                  amount: 100,
                  homeAmount: 999,
                },
              ]),
            ),
            'ledger.invalidEntry',
            'a caller supplied a home amount',
          );
        },
      );

      await t.test('the reserved FX kinds keep one entry per key', async () => {
        const record = randomUUID();
        const exchange = async () =>
          w3.query(
            `INSERT INTO platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code,accounting_date,
                 recorded_at,entry_kind,source_type_id,record_id,source_header_revision,source_line_set_version,rule_id,
                 rule_version,entry_number,inputs_digest,home_currency,rate,rate_source,rate_date,rate_factor_id)
               VALUES ($1,$2,gen_random_uuid(),$3,'USD','2026-02-03',clock_timestamp(),'exchange','example.sales:entity.invoice',
                 $4,3,1,'example.sales:posting.settled',1,700000 + (random()*99999)::int,repeat('c',64),'CAD',1.35,
                 'owner','2026-02-02',$5)`,
            [tenant, environment, usd.id, record, usdFactor],
          );
        const revaluation = async () =>
          w3.query(
            `INSERT INTO platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code,accounting_date,
                 recorded_at,entry_kind,operation_receipt_id,entry_ordinal,entry_number,inputs_digest,home_currency,rate,
                 rate_source,rate_date,rate_factor_id)
               VALUES ($1,$2,gen_random_uuid(),$3,'USD','2026-02-03',clock_timestamp(),'revaluation',$4,1,
                 700000 + (random()*99999)::int,repeat('c',64),'CAD',1.35,'owner','2026-02-02',$5)`,
            [tenant, environment, usd.id, record, usdFactor],
          );
        for (const [insert, key] of [
          [exchange, 'ledger_entries_exchange_key'],
          [revaluation, 'ledger_entries_revaluation_key'],
        ] as const) {
          await w3.query('BEGIN');
          try {
            await insert();
            assert.match(
              await settled(insert()),
              new RegExp(key, 'u'),
              `a second ${key} entry was stored`,
            );
          } finally {
            await w3.query('ROLLBACK');
          }
        }
      });

      // ---------------------------------------------- fix round (FX-1-review)
      await t.test(
        'the conversion is exact at non-zero exponents (test currencies of 0 and 3 decimals)',
        async () => {
          // Test-only catalog rows: every shipped currency has 2 decimals, so
          // without these every PostgreSQL test runs exponent 0 (finding 3).
          await admin.query(
            "INSERT INTO platform.ledger_currencies(currency_code,minor_unit) VALUES ('XTA',0),('XTB',3)",
          );
          const exponentOf = async (from: string, to: string) =>
            (
              await admin.query<{ exponent: number }>(
                `SELECT h.minor_unit - c.minor_unit AS exponent FROM platform.ledger_currencies h, platform.ledger_currencies c
                  WHERE (h.currency_code, c.currency_code) = ($1, $2)`,
                [to, from],
              )
            ).rows[0]!.exponent;
          const cases: [string, string, number, string, bigint][] = [
            // from, to, amount, rate, the home amount by hand
            ['XTA', 'CAD', 100, '0.0093', 93n], // 0.93
            ['CAD', 'XTA', 1250, '3', 38n], // 37.5 -> 38
            ['CAD', 'XTA', 1150, '3', 34n], // 34.5 -> 34
            ['CAD', 'XTA', 50, '1', 0n], // 0.5 -> 0, the half at -2
            ['CAD', 'XTA', 150, '1', 2n], // 1.5 -> 2
            ['XTB', 'CAD', 12345, '1', 1234n], // 1234.5 -> 1234
            ['XTB', 'CAD', 12355, '1', 1236n], // 1235.5 -> 1236
            ['XTB', 'XTA', 2500, '1', 2n], // 2.5 -> 2
            ['XTB', 'XTA', 3500, '1', 4n], // 3.5 -> 4
          ];
          for (const [from, to, amount, factor, byHand] of cases) {
            const exponent = await exponentOf(from, to);
            const stored = (
              await admin.query<{ home: string }>(
                'SELECT north_star_internal.ledger_home_amount($1,$2::numeric,$3)::text AS home',
                [amount, factor, exponent],
              )
            ).rows[0]!.home;
            assert.deepEqual(
              [exponent, BigInt(stored)],
              [exponent, homeAmount(BigInt(amount), factor, exponent)],
              `${from} ${amount} at ${factor} into ${to} (exponent ${exponent}) is not the oracle's`,
            );
            assert.equal(BigInt(stored), byHand);
          }
          // The writer end to end at exponent 2: XTA 100, 1250 and 1350 at 0.0093.
          await rate('XTA', '2026-02-02', '0.0093');
          const c = await company();
          const id = await write(c, '2026-02-03', 'XTA', [
            { accountId: c.cash, side: 'D', amount: 100 },
            { accountId: c.bank, side: 'D', amount: 1250 },
            { accountId: c.revenue, side: 'C', amount: 1350 },
          ]);
          assertOracle(
            await lines(id),
            [
              { side: 'D', amount: 100n },
              { side: 'D', amount: 1250n },
              { side: 'C', amount: 1350n },
            ],
            '0.0093',
            'XTA at exponent 2',
            2,
          );
        },
      );

      await t.test(
        'every posted line carries a nonzero home amount',
        async () => {
          const c = await company();
          await rate('USD', '2026-08-03', '0.4');
          // 0.01 x 0.4 = 0.004 CAD -> 0: refused, never stored at 0 (ruling 5).
          assert.equal(
            await settled(
              write(c, '2026-08-03', 'USD', [
                { accountId: c.cash, side: 'D', amount: 1 },
                { accountId: c.bank, side: 'D', amount: 10000 },
                { accountId: c.revenue, side: 'C', amount: 10001 },
              ]),
            ),
            'ledger.homeAmountZero',
            'a line whose home amount rounds to 0 was posted',
          );
          assert.equal(await entryCount(c), 0);
          assert.match(
            await settled(
              direct(usd, [
                { accountId: usd.cash, side: 'D', amount: 10000, home: 0 },
                { accountId: usd.revenue, side: 'C', amount: 10000, home: 0 },
              ]),
            ),
            /ledger_lines_amount_positive/u,
            'storage admitted an ordinary line with home amount 0',
          );
        },
      );

      await t.test(
        'a foreign entry names its stored rate row, by key',
        async () => {
          const c = await company();
          const balanced = [
            {
              accountId: c.cash,
              side: 'D' as const,
              amount: 10000,
              home: 13500,
            },
            {
              accountId: c.revenue,
              side: 'C' as const,
              amount: 10000,
              home: 13500,
            },
          ];
          assert.match(
            await settled(direct(c, balanced, { factor: null })),
            /ledger_entries_home_rate/u,
            'a foreign entry was stored without its rate row',
          );
          assert.match(
            await settled(direct(c, balanced, { factor: randomUUID() })),
            /ledger_entries_rate_factor/u,
            'a foreign entry named a rate row that does not exist',
          );
          // The same rows with the stored 1.35 row commit (the refusals above are the key's).
          assert.equal(await settled(direct(c, balanced)), 'admitted');
        },
      );

      // ------------------------------------------------------------- refusals
      await t.test(
        'a provisional or owed home currency converts nothing',
        async () => {
          const defaulted = await company({ source: 'default' });
          assert.equal(
            await settled(
              write(defaulted, '2026-02-03', 'CAD', pair(defaulted, 100)),
            ),
            'admitted',
            'a home-currency entry was refused in a defaulted company',
          );
          assert.equal(
            await settled(
              write(defaulted, '2026-02-03', 'USD', pair(defaulted, 100)),
            ),
            'ledger.homeCurrencyProvisional',
            'a USD entry converted into a home currency nobody chose',
          );
          const backfilled = await company({ source: 'default' });
          await admin.query(
            "UPDATE platform.ledger_companies SET home_currency_source='backfill' WHERE company_id=$1",
            [backfilled.id],
          );
          assert.equal(
            await settled(
              write(backfilled, '2026-02-03', 'USD', pair(backfilled, 100)),
            ),
            'ledger.homeCurrencyProvisional',
            'a USD entry converted into a backfilled home currency',
          );
          const owed = randomUUID();
          // As ME-1a's backfill left a company whose entries were in two currencies.
          await admin.query(
            `INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start,home_currency_owed)
             VALUES ($1,$2,$3,'2026-01-01',true)`,
            [tenant, environment, owed],
          );
          await admin.query(
            'SELECT north_star_internal.ledger_provision_company($1)',
            [owed],
          );
          const owedCompany: Company = {
            id: owed,
            cash: randomUUID(),
            bank: randomUUID(),
            revenue: randomUUID(),
            rounding: null,
          };
          for (const [account, code, kind] of [
            [owedCompany.cash, '1000', 'cash'],
            [owedCompany.revenue, '4000', 'revenue'],
          ] as const)
            await admin.query(
              'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
              [owed, account, code, role(kind), `Account ${code}`],
            );
          assert.equal(
            await settled(
              write(owedCompany, '2026-02-03', 'CAD', pair(owedCompany, 100)),
            ),
            'ledger.homeCurrencyOwed',
            'an entry posted while the home currency is owed',
          );
          assert.equal(await entryCount(owedCompany), 0);
        },
      );

      await t.test(
        'a missing or stale rate refuses and writes nothing; it is never 1',
        async () => {
          const c = await company();
          // The first EUR row is 2026-01-02: New Year's Day has none on or before it.
          assert.equal(
            await settled(write(c, '2026-01-01', 'EUR', pair(c, 100))),
            'ledger.rateMissing',
            'a EUR entry converted with no EUR rate',
          );
          await rate('EUR', '2026-04-01', '1.5');
          assert.equal(
            await settled(write(c, '2026-04-15', 'EUR', pair(c, 100))),
            'ledger.rateStale',
            'a EUR entry converted at a 14-day-old rate',
          );
          assert.equal(await entryCount(c), 0);
        },
      );

      // ------------------------------------------------------------- frozen
      const issueProvenance = (
        record: string,
        revision: number,
        reason: string,
      ) => ({
        sourceTypeId: 'example.sales:entity.invoice',
        recordId: record,
        sourceHeaderRevision: revision,
        sourceLineSetVersion: 1,
        ruleId: 'example.sales:posting.issued',
        ruleVersion: 1,
        reasonCode: reason,
      });
      await t.test(
        'a rate correction after posting changes nothing posted',
        async () => {
          const c = await company();
          const first = await rate('USD', '2026-05-04', '1.35');
          const record = randomUUID();
          const id = await write(c, '2026-05-04', 'USD', invoiceLines(c), {
            kind: 'posting',
            provenance: issueProvenance(record, 1, 'openItem.issue'),
          });
          const before = {
            entry: await entry(id),
            lines: await lines(id),
            balances: await balances(c, 'USD'),
          };
          const corrected = await rate('USD', '2026-05-04', '1.40');
          assert.notEqual(corrected, first);
          assert.deepEqual(
            {
              entry: await entry(id),
              lines: await lines(id),
              balances: await balances(c, 'USD'),
            },
            before,
            'a rate correction changed a posted entry',
          );
          assert.equal(before.entry.rate_factor_id, first);
          const later = await entry(
            await write(c, '2026-05-04', 'USD', pair(c, 100)),
          );
          assert.deepEqual(
            [later.rate, later.rate_factor_id],
            ['1.400000000000', corrected],
            'a new entry did not take the corrected rate',
          );
          // Withdrawing the corrected-rate posting restores 1.35, not 1.40.
          const voided = await write(c, '2026-05-05', 'USD', [], {
            kind: 'posting',
            provenance: issueProvenance(record, 2, 'openItem.void'),
            original: id,
          });
          assert.deepEqual(
            (await lines(voided)).map((l) => l.home_amount),
            before.lines.map((l) => l.home_amount),
            'the withdrawal re-converted at the corrected rate',
          );
        },
      );

      await t.test(
        "an open-item void mirrors the original's rate, home amounts and rounding line",
        async () => {
          const c = await company();
          await rate('USD', '2026-06-01', '1.35');
          await rate('USD', '2026-06-03', '1.40');
          const record = randomUUID();
          const issued = await write(c, '2026-06-01', 'USD', invoiceLines(c), {
            kind: 'posting',
            provenance: issueProvenance(record, 1, 'openItem.issue'),
          });
          const voided = await write(c, '2026-06-03', 'USD', [], {
            kind: 'posting',
            provenance: issueProvenance(record, 2, 'openItem.void'),
            original: issued,
          });
          const [original, mirror] = [await entry(issued), await entry(voided)];
          assert.deepEqual(
            (await lines(issued)).map((l) => [l.line_kind, l.home_amount]),
            [
              ['ordinary', '13501'],
              ['ordinary', '1'],
              ['ordinary', '13503'],
              ['rounding', '1'],
            ],
            'the invoice did not convert at 1.35 with its rounding line',
          );
          assert.deepEqual(
            [mirror.rate, mirror.rate_date, mirror.rate_factor_id],
            [original.rate, original.rate_date, original.rate_factor_id],
            'the void of a 1.35 invoice took the 1.40 rate of its own date',
          );
          const flip = (side: string) => (side === 'D' ? 'C' : 'D');
          assert.deepEqual(
            (await lines(voided)).map((l) => [
              l.account_id,
              l.side,
              l.amount,
              l.home_amount,
              l.line_kind,
            ]),
            (await lines(issued)).map((l) => [
              l.account_id,
              flip(l.side),
              l.amount,
              l.home_amount,
              l.line_kind,
            ]),
            'the void of a 1.35 invoice changed CAD',
          );
          for (const b of await balances(c, 'USD'))
            assert.equal(
              BigInt(b.home_debit) - BigInt(b.home_credit),
              0n,
              `account ${b.account_id} kept a CAD balance after the void`,
            );
        },
      );

      // FX-LANDING-1 (design read amendment 14, owed at the re-cut): a scheduled
      // reversal (REVERSE-1) of a foreign manual journal is a mirror too.
      await t.test(
        "a scheduled reversal mirrors the original's rate, home amounts and rounding line",
        async () => {
          const c = await company();
          await rate('USD', '2026-07-01', '1.35');
          await rate('USD', '2026-07-06', '1.40');
          const original = await write(c, '2026-07-01', 'USD', invoiceLines(c));
          await admin.query(
            `INSERT INTO platform.ledger_scheduled_reversals
               (tenant_id,environment_id,company_id,original_entry_id,currency_code,reverse_on,state)
             VALUES ($1,$2,$3,$4,'USD','2026-07-06','due')`,
            [tenant, environment, c.id, original],
          );
          const reversed = await write(c, '2026-07-06', 'USD', [], {
            kind: 'reversal',
            provenance: {},
            original,
          });
          const [first, mirror] = [
            await entry(original),
            await entry(reversed),
          ];
          assert.deepEqual(
            [mirror.rate, mirror.rate_date, mirror.rate_factor_id],
            [first.rate, first.rate_date, first.rate_factor_id],
            'the reversal of a 1.35 journal took the 1.40 rate of its own date',
          );
          const flip = (side: string) => (side === 'D' ? 'C' : 'D');
          assert.deepEqual(
            (await lines(reversed)).map((l) => [
              l.account_id,
              l.side,
              l.amount,
              l.home_amount,
              l.line_kind,
            ]),
            (await lines(original)).map((l) => [
              l.account_id,
              flip(l.side),
              l.amount,
              l.home_amount,
              l.line_kind,
            ]),
            'the reversal of a 1.35 journal changed CAD',
          );
          assert.ok(
            (await lines(original)).some((l) => l.line_kind === 'rounding'),
            'the journal carried no rounding line to mirror',
          );
          for (const b of await balances(c, 'USD'))
            assert.equal(
              BigInt(b.home_debit) - BigInt(b.home_credit),
              0n,
              `account ${b.account_id} kept a CAD balance after the reversal`,
            );
        },
      );

      // FX-LANDING-1 (FOREIGN-CURRENCY-1 ruling 5): a foreign entry that carries
      // tax is refused until the accountant says which rate tax converts at.
      await t.test(
        'an entry in another currency that carries tax is refused; in the home currency it posts',
        async () => {
          const c = await company();
          await rate('USD', '2026-09-01', '1.35');
          const tax = randomUUID();
          await admin.query(
            'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
            [c.id, tax, '2200', role('tax_payable'), 'Account 2200'],
          );
          const taxed = [
            {
              accountId: c.cash,
              side: 'D',
              amount: 11300,
              roleId: role('cash'),
            },
            {
              accountId: c.revenue,
              side: 'C',
              amount: 10000,
              roleId: role('revenue'),
            },
            {
              accountId: tax,
              side: 'C',
              amount: 1300,
              roleId: role('tax_payable'),
            },
          ];
          assert.equal(
            await settled(write(c, '2026-09-01', 'USD', taxed)),
            'ledger.foreignTaxRefused',
            'a taxed USD entry was accepted',
          );
          assert.equal(
            await settled(
              write(c, '2026-09-01', 'USD', taxed, {
                kind: 'posting',
                provenance: issueProvenance(randomUUID(), 1, 'openItem.issue'),
              }),
            ),
            'ledger.foreignTaxRefused',
            'a taxed USD invoice was accepted',
          );
          assert.equal(await entryCount(c), 0);
          assert.equal(
            await settled(write(c, '2026-09-01', 'CAD', taxed)),
            'admitted',
            'a taxed home-currency entry was refused',
          );
        },
      );

      await t.test(
        'the in-transaction projection check covers the home totals',
        async () => {
          const c = await company();
          await write(c, '2026-02-03', 'USD', pair(c, 10000));
          await admin.query(
            `UPDATE platform.ledger_balances SET home_debit_total = home_debit_total + 1
               WHERE company_id=$1 AND account_id=$2`,
            [c.id, c.cash],
          );
          assert.equal(
            await settled(write(c, '2026-02-03', 'USD', pair(c, 10000))),
            'ledger.projectionMismatch',
            'a drifted home balance passed the projection check',
          );
        },
      );
    } finally {
      for (const client of sessions) client.release();
    }
  });
});

test('FX-1: the backfill reproduces every home-currency entry and stops on the rest', async (t) => {
  await withEphemeralPostgres(
    'ledger-home-amounts-backfill',
    async ({ pool }) => {
      const admin = await pool.connect();
      try {
        const migrations = await loadMigrations('db/migrations');
        const index = migrations.findIndex((m) =>
          m.name.endsWith('_ledger_home_amounts.sql'),
        );
        assert.ok(index > 0, 'the FX-1 migration is missing');
        await runMigrations(admin, migrations.slice(0, index));
        const tenant = randomUUID(),
          environment = randomUUID();
        await admin.query(
          "INSERT INTO platform.tenants(id,slug) VALUES ($1,'home-backfill')",
          [tenant],
        );
        await admin.query(
          "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'home-backfill')",
          [tenant, environment],
        );
        let number = 0;
        /** A company with one stored entry of `currency`, as the writer left it before FX-1. */
        const seeded = async (home: string | null, currency: string) => {
          const company = randomUUID(),
            entry = randomUUID(),
            cash = randomUUID(),
            revenue = randomUUID();
          number += 1;
          await admin.query(
            `INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start,home_currency,
             home_currency_owed,home_currency_source) VALUES ($1,$2,$3,'2026-01-01',$4,$5,$6)`,
            [
              tenant,
              environment,
              company,
              home,
              home === null,
              home === null ? null : 'backfill',
            ],
          );
          await admin.query("SET session_replication_role = 'replica'");
          try {
            for (const [account, code, kind] of [
              [cash, '1000', 'cash'],
              [revenue, '4000', 'revenue'],
            ])
              await admin.query(
                `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label)
               VALUES ($1,$2,$3,$4,$5,$6,$5)`,
                [tenant, environment, company, account, code, role(kind!)],
              );
            await admin.query(
              `INSERT INTO platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code,accounting_date,
               recorded_at,entry_kind,operation_receipt_id,entry_ordinal,entry_number,inputs_digest)
             VALUES ($1,$2,$3,$4,$5,'2026-01-15',clock_timestamp(),'manual',gen_random_uuid(),1,$6,repeat('a',64))`,
              [tenant, environment, entry, company, currency, number],
            );
            for (const [n, account, side] of [
              [1, cash, 'D'],
              [2, revenue, 'C'],
            ] as const)
              await admin.query(
                `INSERT INTO platform.ledger_lines(tenant_id,environment_id,entry_id,line_number,company_id,account_id,role_id,
                 side,currency_code,amount) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,1234)`,
                [
                  tenant,
                  environment,
                  entry,
                  n,
                  company,
                  account,
                  role('cash'),
                  side,
                  currency,
                ],
              );
            await admin.query(
              `INSERT INTO platform.ledger_balances(tenant_id,environment_id,company_id,account_id,currency_code,
               accounting_month,debit_total,credit_total,recorded_horizon)
             VALUES ($1,$2,$3,$4,$6,'2026-01-01',1234,0,clock_timestamp()),($1,$2,$3,$5,$6,'2026-01-01',0,1234,clock_timestamp())`,
              [tenant, environment, company, cash, revenue, currency],
            );
          } finally {
            await admin.query("SET session_replication_role = 'origin'");
          }
          return company;
        };
        const cad = await seeded('CAD', 'CAD');
        const usd = await seeded('CAD', 'USD');
        const owed = await seeded(null, 'EUR');

        await t.test(
          'an entry without a rate into its home currency stops the migration and is listed',
          async () => {
            const refused = await settled(runMigrations(admin, migrations));
            assert.match(
              refused,
              /^ledger\.homeAmountBackfill: /u,
              'the backfill converted an entry with no rate',
            );
            for (const listed of [
              `${usd} USD (home CAD)`,
              `${owed} EUR (home owed)`,
            ])
              assert.ok(
                refused.includes(listed),
                `the refusal does not list ${listed}`,
              );
            assert.ok(
              !refused.includes(cad),
              'the refusal lists a home-currency company',
            );
          },
        );

        await t.test(
          'every home-currency entry backfills at rate 1 with home = amount, balances included',
          async () => {
            await admin.query("SET session_replication_role = 'replica'");
            try {
              for (const company of [usd, owed]) {
                await admin.query(
                  'DELETE FROM platform.ledger_lines WHERE company_id=$1',
                  [company],
                );
                await admin.query(
                  'DELETE FROM platform.ledger_balances WHERE company_id=$1',
                  [company],
                );
                await admin.query(
                  'DELETE FROM platform.ledger_entries WHERE company_id=$1',
                  [company],
                );
              }
            } finally {
              await admin.query("SET session_replication_role = 'origin'");
            }
            await runMigrations(admin, migrations);
            const stored = await admin.query<{
              home_currency: string;
              rate: string;
              amounts: string;
              balances: string;
            }>(
              `SELECT x.home_currency, x.rate::text,
                    (SELECT string_agg(l.amount || '=' || l.home_amount || ':' || l.line_kind, ',' ORDER BY l.line_number)
                       FROM platform.ledger_lines l WHERE l.entry_id=x.entry_id) AS amounts,
                    (SELECT string_agg(b.debit_total || '/' || b.credit_total || '=' || b.home_debit_total || '/' || b.home_credit_total,
                       ',' ORDER BY b.debit_total) FROM platform.ledger_balances b WHERE b.company_id=x.company_id) AS balances
               FROM platform.ledger_entries x WHERE x.company_id=$1`,
              [cad],
            );
            assert.deepEqual(
              stored.rows,
              [
                {
                  home_currency: 'CAD',
                  rate: '1.000000000000',
                  amounts: '1234=1234:ordinary,1234=1234:ordinary',
                  balances: '0/1234=0/1234,1234/0=1234/0',
                },
              ],
              'the backfill did not reproduce a home-currency entry exactly',
            );
          },
        );
      } finally {
        admin.release();
      }
    },
  );
});
