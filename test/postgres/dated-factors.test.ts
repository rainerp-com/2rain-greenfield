// postgres-suite: postgres-128 (estimate 16 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import pg, { type PoolClient } from 'pg';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  civilFromDay,
  civilDay,
  type FactorRow,
  lookupFactor,
  readValetObservations,
} from '../helpers/dated-factor-oracle.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// FX-RATES (0142_dated_factors.sql). The dated factor table converts nothing:
// these tests prove what the lookup answers, what it refuses, and that a
// recorded row never changes. The Bank of Canada fixture is never fetched.

const RECORD =
  'SELECT * FROM north_star_internal.dated_factor_record($1,$2,$3,$4,$5,$6,$7,$8,$9)';
const ON =
  'SELECT * FROM north_star_internal.dated_factor_on($1,$2,$3,$4,$5,$6)';
const BY_ID = 'SELECT * FROM north_star_internal.dated_factor_by_id($1,$2)';
const FUNCTIONS = [
  'north_star_internal.dated_factor_record(uuid,text,text,text,date,numeric,text,text,uuid)',
  'north_star_internal.dated_factor_on(uuid,text,text,text,date,text)',
  'north_star_internal.dated_factor_by_id(uuid,uuid)',
];

interface Stored {
  factor_id: string;
  company_id: string | null;
  from_unit: string;
  to_unit: string;
  factor_date: string;
  factor: string;
  source: string;
  revision: number;
}

const fixture = readValetObservations(
  JSON.parse(
    readFileSync('test/fixtures/bank-of-canada/valet-fx-2026-01.json', 'utf8'),
  ) as unknown,
);

async function refusal(
  promise: Promise<unknown>,
  code: string,
  message: string,
): Promise<void> {
  try {
    await promise;
  } catch (error) {
    assert.equal((error as Error).message, code, message);
    return;
  }
  assert.fail(message);
}

test('dated factors: lookup, refusals, frozen rows and boundaries', async (t) => {
  await withEphemeralPostgres('dated-factors', async ({ pool, connection }) => {
    const tenant = randomUUID(),
      environment = randomUUID(),
      otherEnvironment = randomUUID(),
      recorder = randomUUID(),
      companyA = randomUUID(),
      companyB = randomUUID(),
      otherTenant = randomUUID();
    const sessions: PoolClient[] = [];
    const session = async (env = environment, owner = tenant) => {
      const client = await pool.connect();
      sessions.push(client);
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
        [owner, env],
      );
      return client;
    };
    // Two more sessions for the concurrent-correction test (the suite pool
    // holds four).
    const racers = new pg.Pool({ ...connection, max: 2 });
    const runtime = new pg.Pool({
      ...connection,
      user: 'north_star_runtime',
      max: 1,
    });
    try {
      const admin = await session();
      await runMigrations(admin, await loadMigrations('db/migrations'));
      await admin.query(
        "INSERT INTO platform.tenants(id,slug) VALUES ($1,'factors')",
        [tenant],
      );
      await admin.query(
        "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'factors'),($1,$3,'other')",
        [tenant, environment, otherEnvironment],
      );
      const other = await session(otherEnvironment);

      const record = async (
        client: PoolClient,
        company: string | null,
        from: string,
        to: string,
        day: string,
        value: string,
        source = 'bankOfCanada',
      ): Promise<Stored> =>
        (
          await client.query<Stored>(RECORD, [
            company,
            'currency',
            from,
            to,
            day,
            value,
            source,
            source === 'bankOfCanada' ? 'valet:FX' + from + to : null,
            recorder,
          ])
        ).rows[0]!;
      const on = async (
        client: PoolClient,
        company: string | null,
        from: string,
        to: string,
        day: string,
        source = 'bankOfCanada',
      ): Promise<Stored> =>
        (
          await client.query<Stored>(ON, [
            company,
            'currency',
            from,
            to,
            day,
            source,
          ])
        ).rows[0]!;
      await admin.query("SET TIME ZONE 'UTC'");
      await admin.query('SET datestyle = ISO');
      pg.types.setTypeParser(1082, (value: string) => value);

      const oracleRows: FactorRow[] = [];
      for (const o of fixture) {
        const stored = await record(
          admin,
          null,
          o.from,
          o.to,
          o.date,
          o.factor,
        );
        oracleRows.push({
          id: stored.factor_id,
          company: null,
          kind: 'currency',
          from: o.from,
          to: o.to,
          date: o.date,
          factor: o.factor,
          source: 'bankOfCanada',
          revision: stored.revision,
        });
      }

      await t.test(
        'the lookup equals the TypeScript oracle on every day',
        async () => {
          for (
            let day = civilDay('2025-12-28');
            day <= civilDay('2026-01-25');
            day++
          )
            for (const from of ['USD', 'EUR']) {
              const query = {
                company: companyA,
                kind: 'currency' as const,
                from,
                to: 'CAD',
                day: civilFromDay(day),
                source: 'bankOfCanada',
              };
              const expected = lookupFactor(oracleRows, query);
              let actual: Record<string, unknown>;
              try {
                const row = await on(admin, companyA, from, 'CAD', query.day);
                actual = {
                  row: {
                    id: row.factor_id,
                    date: row.factor_date,
                    factor: row.factor,
                  },
                };
              } catch (error) {
                actual = { refusal: (error as Error).message };
              }
              assert.deepEqual(
                actual,
                'row' in expected
                  ? {
                      row: {
                        id: expected.row.id,
                        date: expected.row.date,
                        factor: expected.row.factor,
                      },
                    }
                  : expected,
                `SQL and oracle disagree on ${from} ${query.day}`,
              );
            }
        },
      );

      await t.test('a weekend reads the last business day', async () => {
        const saturday = await on(admin, companyA, 'USD', 'CAD', '2026-01-03');
        assert.equal(
          saturday.factor_date,
          '2026-01-02',
          'a weekend did not read the last business day',
        );
        assert.equal(saturday.factor, '1.374100000000');
      });

      await t.test('a stale rate is refused, never converted', async () => {
        const fresh = await on(admin, companyA, 'USD', 'CAD', '2026-01-21');
        assert.equal(fresh.factor_date, '2026-01-16');
        await refusal(
          on(admin, companyA, 'USD', 'CAD', '2026-01-22'),
          'ledger.rateStale',
          'a six-day-old rate answered the lookup',
        );
      });

      await t.test('a missing rate is refused, never 1', async () => {
        await refusal(
          on(admin, companyA, 'USD', 'CAD', '2026-01-01'),
          'ledger.rateMissing',
          'a day before the first rate answered the lookup',
        );
        await refusal(
          on(admin, companyA, 'CAD', 'USD', '2026-01-05'),
          'ledger.rateMissing',
          'an inverse rate was implied',
        );
        await refusal(
          on(admin, companyA, 'USD', 'CAD', '2026-01-05', 'manual'),
          'ledger.rateMissing',
          'another source answered the lookup',
        );
        await refusal(
          on(admin, companyA, 'CAD', 'CAD', '2026-01-05'),
          'ledger.rateInvalid',
          'a same-unit lookup answered 1',
        );
        await refusal(
          admin.query(BY_ID, [companyA, randomUUID()]),
          'ledger.rateMissing',
          'an unknown row ID answered',
        );
      });

      await t.test('recording refuses rather than rounds', async () => {
        for (const [from, to, value] of [
          ['USD', 'CAD', '1.3741000000001'],
          ['USD', 'CAD', '0'],
          ['USD', 'CAD', '-1.37'],
          ['CAD', 'CAD', '1'],
          ['GBP', 'CAD', '1.7'],
          ['USD', 'CAD', 'NaN'],
          ['USD', 'CAD', 'Infinity'],
          ['USD', 'CAD', '-Infinity'],
          ['USD', 'CAD', '1000000000000'],
        ] as const)
          await refusal(
            record(admin, companyA, from, to, '2026-01-30', value),
            'ledger.rateInvalid',
            `recorded ${from}/${to} ${value}`,
          );
        const direct = (src: string, ref: string) =>
          admin.query(RECORD, [
            companyA,
            'currency',
            'USD',
            'CAD',
            '2026-01-30',
            '1.37',
            src,
            ref,
            recorder,
          ]);
        await refusal(
          direct('Manual!', 'ok'),
          'ledger.rateInvalid',
          'recorded source Manual!',
        );
        await refusal(
          direct('manual', 'r'.repeat(501)),
          'ledger.rateInvalid',
          'recorded a 501-character source ref',
        );
        // The table refuses NaN for a writer that is not the definer.
        let stored = true;
        try {
          await admin.query(
            `INSERT INTO platform.dated_factors (tenant_id, environment_id, unit_kind, from_unit, to_unit,
               factor_date, factor, source, revision, recorded_by)
             VALUES ($1, $2, 'currency', 'USD', 'CAD', '2026-01-30', 'NaN', 'manual', 1, $3)`,
            [tenant, environment, recorder],
          );
        } catch (error) {
          stored = false;
          assert.equal((error as { code?: string }).code, '23514');
        }
        assert.equal(stored, false, 'the table stored a NaN factor');
        const none = await admin.query(
          "SELECT 1 FROM platform.dated_factors WHERE factor_date = '2026-01-30'",
        );
        assert.equal(none.rowCount, 0, 'a refused factor was stored');
      });

      await t.test(
        'a correction is a new revision and the pinned row never changes',
        async () => {
          const pinned = await on(admin, companyB, 'EUR', 'CAD', '2026-01-07');
          assert.equal(pinned.revision, 1);
          const corrected = await record(
            admin,
            null,
            'EUR',
            'CAD',
            '2026-01-07',
            '1.5020',
          );
          assert.equal(corrected.revision, 2);
          const now = await on(admin, companyB, 'EUR', 'CAD', '2026-01-08');
          assert.equal(
            now.factor_date,
            '2026-01-08',
            'the lookup did not answer the latest date on or before the day',
          );
          const sameDay = await on(admin, companyB, 'EUR', 'CAD', '2026-01-07');
          assert.equal(
            sameDay.factor_id,
            corrected.factor_id,
            'the lookup kept answering the uncorrected rate',
          );
          assert.equal(sameDay.factor, '1.502000000000');
          for (const statement of [
            `UPDATE platform.dated_factors SET factor = 9 WHERE factor_id = '${pinned.factor_id}'`,
            `DELETE FROM platform.dated_factors WHERE factor_id = '${pinned.factor_id}'`,
          ])
            await refusal(
              admin.query(statement),
              'ledger.appendOnly',
              `a recorded factor changed: ${statement.slice(0, 6)}`,
            );
          const again = (
            await admin.query<Stored>(BY_ID, [companyB, pinned.factor_id])
          ).rows[0]!;
          assert.equal(again.factor, pinned.factor, 'the pinned row changed');
          assert.equal(again.revision, 1);
        },
      );

      await t.test(
        'a company never reads another company or environment',
        async () => {
          await record(
            admin,
            companyA,
            'USD',
            'CAD',
            '2026-01-22',
            '1.4000',
            'manual',
          );
          await record(
            other,
            null,
            'USD',
            'CAD',
            '2026-01-23',
            '1.5000',
            'manual',
          );
          const own = await on(
            admin,
            companyA,
            'USD',
            'CAD',
            '2026-01-23',
            'manual',
          );
          assert.equal(
            own.factor,
            '1.400000000000',
            "another environment's rate answered the lookup",
          );
          await refusal(
            on(admin, companyB, 'USD', 'CAD', '2026-01-23', 'manual'),
            'ledger.rateMissing',
            "company B read company A's rate",
          );
          await refusal(
            on(other, companyA, 'USD', 'CAD', '2026-01-22', 'manual'),
            'ledger.rateMissing',
            "an environment read another environment's rate",
          );
          await refusal(
            other.query(BY_ID, [companyA, own.factor_id]),
            'ledger.rateMissing',
            'a pinned ID crossed environments',
          );
          // On the same date a company's own row precedes the shared row.
          await record(
            admin,
            null,
            'USD',
            'CAD',
            '2026-01-22',
            '1.3900',
            'manual',
          );
          const precedence = await on(
            admin,
            companyA,
            'USD',
            'CAD',
            '2026-01-22',
            'manual',
          );
          assert.equal(
            precedence.factor,
            '1.400000000000',
            "the shared row preceded the company's own row",
          );
          const shared = await on(
            admin,
            companyB,
            'USD',
            'CAD',
            '2026-01-22',
            'manual',
          );
          assert.equal(shared.factor, '1.390000000000');
          // A later correction of the shared row (revision 2) does not
          // outrank the company's own revision-1 row on the same date.
          const sharedFix = await record(
            admin,
            null,
            'USD',
            'CAD',
            '2026-01-22',
            '1.3800',
            'manual',
          );
          assert.equal(sharedFix.revision, 2);
          const stillOwn = await on(
            admin,
            companyA,
            'USD',
            'CAD',
            '2026-01-22',
            'manual',
          );
          assert.equal(
            stillOwn.factor,
            '1.400000000000',
            "the shared row preceded the company's own row",
          );
          const sharedNow = await on(
            admin,
            companyB,
            'USD',
            'CAD',
            '2026-01-22',
            'manual',
          );
          assert.equal(
            sharedNow.factor_id,
            sharedFix.factor_id,
            'the lookup kept answering the uncorrected shared rate',
          );
        },
      );

      await t.test(
        'by ID a company reads only its own or the shared rows',
        async () => {
          const own = await record(
            admin,
            companyA,
            'USD',
            'CAD',
            '2026-01-22',
            '1.4100',
            'pin',
          );
          const mine = (
            await admin.query<Stored>(BY_ID, [companyA, own.factor_id])
          ).rows[0]!;
          assert.equal(mine.factor_id, own.factor_id);
          await refusal(
            admin.query(BY_ID, [companyB, own.factor_id]),
            'ledger.rateMissing',
            "company B read company A's row by ID",
          );
          await refusal(
            admin.query(BY_ID, [null, own.factor_id]),
            'ledger.rateMissing',
            "a caller without a company read company A's row by ID",
          );
          const shared = await record(
            admin,
            null,
            'USD',
            'CAD',
            '2026-01-22',
            '1.4200',
            'pin',
          );
          const sharedById = (
            await admin.query<Stored>(BY_ID, [companyA, shared.factor_id])
          ).rows[0]!;
          assert.equal(sharedById.factor_id, shared.factor_id);
        },
      );

      await t.test(
        'a tenant never reads another tenant with the same environment ID',
        async () => {
          await admin.query(
            "INSERT INTO platform.tenants(id,slug) VALUES ($1,'factors-two')",
            [otherTenant],
          );
          await admin.query(
            "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'factors')",
            [otherTenant, environment],
          );
          const second = await session(environment, otherTenant);
          const theirs = await record(
            second,
            null,
            'USD',
            'CAD',
            '2026-01-23',
            '1.5000',
            'probe',
          );
          assert.equal(theirs.revision, 1);
          const ownView = await on(
            second,
            null,
            'USD',
            'CAD',
            '2026-01-23',
            'probe',
          );
          assert.equal(ownView.factor_id, theirs.factor_id);
          await refusal(
            on(admin, companyA, 'USD', 'CAD', '2026-01-23', 'probe'),
            'ledger.rateMissing',
            "another tenant's rate answered the lookup",
          );
          await refusal(
            admin.query(BY_ID, [null, theirs.factor_id]),
            'ledger.rateMissing',
            'a pinned ID crossed tenants',
          );
        },
      );

      await t.test(
        'two simultaneous corrections take consecutive revisions',
        async () => {
          const racer = async () => {
            const client = await racers.connect();
            sessions.push(client);
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
              [tenant, environment],
            );
            return client;
          };
          const first = await racer();
          const second = await racer();
          const key = ['USD', 'CAD', '2026-01-29'] as const;
          const base = await record(
            admin,
            companyA,
            ...key,
            '1.3600',
            'manual',
          );
          assert.equal(base.revision, 1);
          await first.query('BEGIN');
          const held = await record(
            first,
            companyA,
            ...key,
            '1.3610',
            'manual',
          );
          assert.equal(held.revision, 2);
          const pid = (
            await second.query<{ pid: number }>(
              'SELECT pg_backend_pid() AS pid',
            )
          ).rows[0]!.pid;
          const racing = record(
            second,
            companyA,
            ...key,
            '1.3620',
            'manual',
          ).then(
            (row) => ({ row }),
            (error: unknown) => ({ error: (error as Error).message }),
          );
          // Commit only once the second correction is waiting on the first.
          let waiting = false;
          for (let attempt = 0; attempt < 500 && !waiting; attempt++) {
            const { rows } = await admin.query<{ wait: string | null }>(
              'SELECT wait_event_type AS wait FROM pg_stat_activity WHERE pid = $1',
              [pid],
            );
            waiting = rows[0]?.wait === 'Lock';
            if (!waiting) await new Promise((done) => setImmediate(done));
          }
          assert.equal(waiting, true, 'the second correction never waited');
          await first.query('COMMIT');
          const outcome = await racing;
          assert.deepEqual(
            'row' in outcome ? outcome.row.revision : outcome,
            3,
            'two corrections took one revision',
          );
        },
      );

      await t.test(
        'the runtime role has no path to the table or the definers',
        async () => {
          const client = await runtime.connect();
          try {
            await assert.rejects(
              client.query('SELECT count(*) FROM platform.dated_factors'),
              /permission denied/u,
            );
            for (const fn of FUNCTIONS) {
              const { rows } = await admin.query<{ granted: boolean }>(
                "SELECT has_function_privilege('north_star_runtime', $1, 'EXECUTE') AS granted",
                [fn],
              );
              assert.equal(
                rows[0]!.granted,
                false,
                `${fn} is executable by runtime`,
              );
            }
          } finally {
            client.release();
          }
        },
      );
    } finally {
      for (const client of sessions) client.release();
      await racers.end();
      await runtime.end();
    }
  });
});
