// postgres-suite: postgres-64 (estimate 30 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// ME-1a HOME-CURRENCY. The migration's backfill and the one setter, below the
// gateway (ledger-books-by-hand.test.ts drives books start with the field).
// The database stops at the migration before 0184_ledger_home_currency, holds
// the companies an existing tenant can have (no entry, entries in one currency,
// entries in two), then applies it. Entries are seeded as rows the writer
// would have left, with triggers off: the backfill reads only their currency.

const MIGRATION = '_ledger_home_currency.sql';

test(
  'home currency: the backfill never guesses, and the setter freezes it at the first entry',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres('home-currency', async ({ pool }) => {
      const admin = await pool.connect();
      try {
        const migrations = await loadMigrations('db/migrations');
        const index = migrations.findIndex((m) => m.name.endsWith(MIGRATION));
        assert.ok(index > 0, 'the home-currency migration is missing');
        await runMigrations(admin, migrations.slice(0, index));

        const tenant = randomUUID(),
          environment = randomUUID();
        await admin.query(
          "INSERT INTO platform.tenants(id,slug) VALUES ($1,'home-currency')",
          [tenant],
        );
        await admin.query(
          "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'home-currency')",
          [tenant, environment],
        );
        let number = 0;
        /** One stored entry of `company` in `currency`, as the writer leaves it. */
        const entry = async (
          client: PoolClient,
          company: string,
          currency: string,
        ) => {
          number += 1;
          await client.query("SET session_replication_role = 'replica'");
          await client.query(
            `INSERT INTO platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code,
               accounting_date, recorded_at, entry_kind, operation_receipt_id, entry_ordinal, entry_number, inputs_digest)
             VALUES ($1,$2,gen_random_uuid(),$3,$4,'2026-01-15',clock_timestamp(),'manual',gen_random_uuid(),1,$5,repeat('a',64))`,
            [tenant, environment, company, currency, number],
          );
          await client.query("SET session_replication_role = 'origin'");
        };
        const company = async (
          booksStart: string | null,
          currencies: readonly string[],
        ) => {
          const id = randomUUID();
          await admin.query(
            'INSERT INTO platform.ledger_companies (tenant_id, environment_id, company_id, books_start) VALUES ($1,$2,$3,$4)',
            [tenant, environment, id, booksStart],
          );
          for (const currency of currencies) await entry(admin, id, currency);
          return id;
        };
        // The default company of an existing tenant: CAD books, CAD entries.
        const cadBooks = await company('2026-01-01', ['CAD', 'CAD']);
        const usdOnly = await company('2026-01-01', ['USD']);
        const noEntries = await company('2026-01-01', []);
        const notStarted = await company(null, []);
        const twoCurrencies = await company('2026-01-01', ['CAD', 'EUR']);

        // Up to FX-1 (0143): its backfill refuses the owed company's entries,
        // which have no rate into a home currency (FX-1's own test covers that).
        const fx1 = migrations.findIndex((m) =>
          m.name.endsWith('_ledger_home_amounts.sql'),
        );
        assert.ok(fx1 > index, 'the FX-1 migration is missing');
        await runMigrations(admin, migrations.slice(0, fx1));

        const stored = async (id: string) =>
          (
            await admin.query<{ home: string | null; owed: boolean }>(
              'SELECT home_currency AS home, home_currency_owed AS owed FROM platform.ledger_companies WHERE (tenant_id, environment_id, company_id) = ($1,$2,$3)',
              [tenant, environment, id],
            )
          ).rows[0]!;
        const settled = (pending: Promise<unknown>) =>
          pending.then(
            () => 'admitted',
            (error: unknown) => String((error as Error).message),
          );
        /** Where each stored home currency came from (backfill, owner or default). */
        const source = async (id: string) =>
          (
            await admin.query<{ source: string | null }>(
              'SELECT home_currency_source AS source FROM platform.ledger_companies WHERE (tenant_id, environment_id, company_id) = ($1,$2,$3)',
              [tenant, environment, id],
            )
          ).rows[0]!.source;
        /** The setter as a definer caller, in a transaction it commits. */
        const set = async (
          id: string,
          currency: string | null,
          by = 'owner',
        ) => {
          const client = await pool.connect();
          try {
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
              [tenant, environment],
            );
            return await settled(
              client.query(
                'SELECT north_star_internal.ledger_set_home_currency($1,$2,$3)',
                [id, currency, by],
              ),
            );
          } finally {
            client.release();
          }
        };

        await t.test(
          'an existing company with entries in one currency gets that currency, and one with none gets CAD',
          async () => {
            assert.deepEqual(await stored(cadBooks), {
              home: 'CAD',
              owed: false,
            });
            assert.deepEqual(
              await stored(usdOnly),
              { home: 'USD', owed: false },
              'a USD-only company was not given its one currency',
            );
            assert.deepEqual(await stored(noEntries), {
              home: 'CAD',
              owed: false,
            });
            assert.deepEqual(await stored(notStarted), {
              home: 'CAD',
              owed: false,
            });
          },
        );
        await t.test(
          'a company with entries in two currencies is not auto-filled',
          async () => {
            assert.deepEqual(
              await stored(twoCurrencies),
              { home: null, owed: true },
              'the backfill guessed a home currency for a two-currency company',
            );
          },
        );
        await t.test(
          'the backfill records its values as backfilled, never as chosen by the owner',
          async () => {
            // Two assertions, one per control (ME-1a confirm2 ruling 2).
            assert.deepEqual(
              await Promise.all(
                [cadBooks, usdOnly, noEntries, notStarted].map(source),
              ),
              ['backfill', 'backfill', 'backfill', 'backfill'],
              'a backfilled home currency reads as chosen by the owner',
            );
            assert.equal(
              await source(twoCurrencies),
              null,
              'the two-currency company has a source but no home currency',
            );
          },
        );
        await t.test(
          'books start without a home currency is refused, except for the owed company',
          async () => {
            const fresh = randomUUID();
            const outcome = await settled(
              admin.query(
                "INSERT INTO platform.ledger_companies (tenant_id, environment_id, company_id, books_start) VALUES ($1,$2,$3,'2026-01-01')",
                [tenant, environment, fresh],
              ),
            );
            assert.match(outcome, /ledger_companies_home_currency_set/u);
            const owed = await settled(
              admin.query(
                "INSERT INTO platform.ledger_companies (tenant_id, environment_id, company_id, home_currency, home_currency_owed) VALUES ($1,$2,$3,'CAD',true)",
                [tenant, environment, fresh],
              ),
            );
            assert.match(owed, /ledger_companies_home_currency_owed/u);
          },
        );
        await t.test(
          'before the first entry the home currency changes; an unknown currency refuses by name',
          async () => {
            assert.equal(await set(noEntries, 'EUR'), 'admitted');
            assert.equal((await stored(noEntries)).home, 'EUR');
            assert.equal(await set(noEntries, 'CAD'), 'admitted');
            assert.match(
              await set(noEntries, 'GBP'),
              /ledger\.unknownCurrency/u,
            );
            assert.match(
              await set(noEntries, null),
              /ledger\.unknownCurrency/u,
            );
            assert.equal((await stored(noEntries)).home, 'CAD');
            assert.equal(await source(noEntries), 'owner');
          },
        );
        await t.test(
          'naming the stored value keeps its source; a changed value records who changed it',
          async () => {
            assert.equal(
              await source(notStarted),
              'backfill',
              'the not-started company lost its backfill source before anyone named it',
            );
            assert.equal(await set(notStarted, 'CAD', 'default'), 'admitted');
            assert.equal(await source(notStarted), 'backfill');
            assert.equal(await set(notStarted, 'CAD'), 'admitted');
            assert.equal(
              await source(notStarted),
              'backfill',
              'naming the stored home currency changed its source',
            );
            assert.equal(await set(notStarted, 'EUR'), 'admitted');
            assert.equal(await source(notStarted), 'owner');
            assert.equal(await set(notStarted, 'EUR', 'default'), 'admitted');
            assert.equal(await source(notStarted), 'owner');
            assert.match(
              await set(notStarted, 'CAD', 'backfill'),
              /ledger\.invalidOperation/u,
            );
          },
        );
        await t.test(
          'after the first entry a change refuses ledger.homeCurrencyFrozen; the stored value is a no-op',
          async () => {
            assert.match(
              await set(usdOnly, 'CAD'),
              /ledger\.homeCurrencyFrozen/u,
              'a home currency changed after the first entry',
            );
            assert.equal((await stored(usdOnly)).home, 'USD');
            assert.equal(await set(usdOnly, 'USD'), 'admitted');
            await entry(admin, noEntries, 'CAD');
            assert.match(
              await set(noEntries, 'EUR'),
              /ledger\.homeCurrencyFrozen/u,
            );
          },
        );
        await t.test(
          'the owed company is set once by its owner, then frozen',
          async () => {
            assert.equal(
              await set(twoCurrencies, 'USD'),
              'admitted',
              'the owner could not set the owed company its home currency',
            );
            assert.deepEqual(await stored(twoCurrencies), {
              home: 'USD',
              owed: false,
            });
            assert.equal(await source(twoCurrencies), 'owner');
            assert.match(
              await set(twoCurrencies, 'EUR'),
              /ledger\.homeCurrencyFrozen/u,
              'the owed company changed its home currency a second time',
            );
          },
        );
        await t.test(
          'only the ledger definers can reach the setter',
          async () => {
            const { rows } = await admin.query<{ role: string }>(
              `SELECT r.rolname AS role FROM pg_roles r
                WHERE NOT r.rolsuper
                  AND r.oid <> (SELECT proowner FROM pg_proc WHERE oid = 'north_star_internal.ledger_set_home_currency(uuid,text,text)'::regprocedure)
                  AND has_function_privilege(r.oid, 'north_star_internal.ledger_set_home_currency(uuid,text,text)', 'EXECUTE')`,
            );
            assert.deepEqual(rows, []);
          },
        );
      } finally {
        admin.release();
      }
    });
  },
);
