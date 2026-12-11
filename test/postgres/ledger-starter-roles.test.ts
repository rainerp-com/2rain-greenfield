// postgres-suite: postgres-64 (estimate 15 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// LEDGER-STARTER-3: ten new core roles, starter v3, and the work-in-progress
// designation slot. The database first migrates to the migration before this
// packet's, a company is set up on starter v2 and posts; then the packet's
// migration runs and the same company must be unchanged and keep posting.

const MIGRATION = '0141_ledger_starter_roles';
const role = (name: string) => 'northstar.ledger:role.' + name;
const day = '2026-02-10';
const NEW_ROLES = [
  'work_in_progress asset D',
  'accumulated_depreciation asset C',
  'asset_disposal income either',
  'purchase_price_variance expense either',
  'labour_applied expense C',
  'production_variance expense either',
  'inventory_adjustment expense either',
  'depreciation_expense expense D',
  'exchange_realized expense either',
  'exchange_unrealized expense either',
];
// The ten starter v3 rows the migration adds: code, role, label (all 'CA').
const NEW_ACCOUNTS = [
  '1250 work_in_progress Work in progress',
  '1590 accumulated_depreciation Accumulated depreciation',
  '4600 asset_disposal Gain or loss on asset disposal',
  '5100 purchase_price_variance Purchase price variance',
  '5200 labour_applied Labour applied',
  '5300 production_variance Production variance',
  '5400 inventory_adjustment Inventory adjustments',
  '6200 depreciation_expense Depreciation',
  '6800 exchange_realized Realized exchange gain or loss',
  '6810 exchange_unrealized Unrealized exchange gain or loss',
];
const NEW_CODES = NEW_ACCOUNTS.map((row) => row.split(' ')[0]!);

test('LEDGER-STARTER-3 roles, starter v3 and the WIP designation', async (t) => {
  await withEphemeralPostgres('ledger-starter-roles', async ({ pool }) => {
    const db = await pool.connect();
    const tenant = randomUUID(),
      env = randomUUID(),
      older = randomUUID(),
      enrolled = randomUUID(),
      plain = randomUUID();
    const attempt = async <T>(fn: () => Promise<T>) => {
      await db.query('BEGIN');
      try {
        return await fn();
      } finally {
        await db.query('ROLLBACK');
      }
    };
    const starterRows = async () =>
      (
        await db.query<{ row: string }>(
          `SELECT starter_version||' '||account_code||' '||kind_role_id||' '||default_label||' '||jurisdiction AS row
             FROM platform.ledger_chart_starter_accounts WHERE starter_version IN (1,2)
             ORDER BY starter_id, starter_version, account_code`,
        )
      ).rows.map((r) => r.row);
    const chartOf = async (company: string) =>
      (
        await db.query(
          `SELECT account_id, account_code, kind_role_id, active, label FROM platform.ledger_accounts
             WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) ORDER BY account_code`,
          [tenant, env, company],
        )
      ).rows;
    const put = (company: string, id: string, code: string, kind: string) =>
      db.query(
        'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
        [company, id, code, role(kind), kind],
      );
    const manual = (company: string, debit: string, credit: string) =>
      db.query<{ entry: string }>(
        'SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,$5,$6,$7,$8) AS entry',
        [
          randomUUID(),
          company,
          'manual',
          { civil: day },
          'CAD',
          JSON.stringify([
            { accountId: debit, side: 'D', amount: 500 },
            { accountId: credit, side: 'C', amount: 500 },
          ]),
          JSON.stringify({ operationReceiptId: randomUUID(), entryOrdinal: 1 }),
          null,
        ],
      );
    const start = async (company: string) => {
      await db.query(
        'SELECT north_star_internal.ledger_provision_company($1)',
        [company],
      );
      await db.query(
        'SELECT north_star_internal.ledger_set_books_start($1,$2)',
        [company, day],
      );
    };
    try {
      const all = await loadMigrations('db/migrations');
      const at = all.findIndex((m) => m.name.startsWith(MIGRATION));
      assert.ok(at > 0, 'the packet migration is missing');
      await runMigrations(db, all.slice(0, at));
      await db.query(
        "INSERT INTO platform.tenants(id,slug) VALUES ($1,'starter')",
        [tenant],
      );
      await db.query(
        "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'starter')",
        [tenant, env],
      );
      await seedBusinessCalendar(db, { tenantId: tenant, timeZone: 'UTC' });
      await db.query(
        "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
        [tenant, env],
      );
      // A company set up on starter v2 before the packet: every v2 account.
      await start(older);
      const v2 = (
        await db.query<{ account_code: string; kind_role_id: string }>(
          `SELECT account_code, kind_role_id FROM platform.ledger_chart_starter_accounts
             WHERE starter_version=2 AND jurisdiction='CA' ORDER BY account_code`,
        )
      ).rows;
      const ids = new Map<string, string>();
      for (const row of v2) {
        ids.set(row.account_code, randomUUID());
        await put(
          older,
          ids.get(row.account_code)!,
          row.account_code,
          row.kind_role_id.replace('northstar.ledger:role.', ''),
        );
      }
      await manual(older, ids.get('1010')!, ids.get('3000')!);
      const before = {
        starters: await starterRows(),
        chart: await chartOf(older),
      };
      // Role counts are derived, not pinned: a later role migration must not
      // red this file (LEDGER-STARTER-3 review finding 7).
      const rolesBefore = (
        await db.query<{ role_id: string }>(
          'SELECT role_id FROM platform.ledger_core_roles',
        )
      ).rows.map((r) => r.role_id);
      assert.ok(rolesBefore.length > 0, 'no core roles before the packet');

      await runMigrations(db, all);

      await t.test(
        'the ten new core roles carry their designed class and sign',
        async () => {
          const rows = (
            await db.query<{
              row: string;
              control_subledger_id: string | null;
            }>(
              `SELECT substr(role_id,23)||' '||role_class||' '||normal_balance AS row, control_subledger_id
               FROM platform.ledger_core_roles WHERE role_id = ANY($1) ORDER BY array_position($1, role_id)`,
              [NEW_ROLES.map((r) => role(r.split(' ')[0]!))],
            )
          ).rows;
          assert.deepEqual(
            rows.map((r) => r.row),
            NEW_ROLES,
            'a new core role has the wrong class or normal balance',
          );
          assert.ok(rows.every((r) => r.control_subledger_id === null));
          // Exactly these ten are new (this migration adds no other role).
          const added = (
            await db.query<{ role_id: string }>(
              `SELECT role_id FROM platform.ledger_core_roles
                WHERE role_id <> ALL($1) ORDER BY role_id`,
              [rolesBefore],
            )
          ).rows.map((r) => r.role_id.replace('northstar.ledger:role.', ''));
          assert.deepEqual(
            added,
            NEW_ROLES.map((r) => r.split(' ')[0]!).sort(),
            'the migration added a core role outside the ten',
          );
        },
      );

      await t.test(
        'starter v1 and v2 are byte-identical across the migration',
        async () => {
          assert.deepEqual(
            await starterRows(),
            before.starters,
            'the migration changed a v1 or v2 starter row',
          );
        },
      );

      await t.test(
        'starter v3 is v2 plus one account per new role',
        async () => {
          const rowsOf = async (version: number) =>
            (
              await db.query<{ row: string; account_code: string }>(
                `SELECT account_code, account_code||' '||substr(kind_role_id,23)||' '||default_label||' '||jurisdiction AS row
                   FROM platform.ledger_chart_starter_accounts
                  WHERE starter_id='northstar.ledger:starter.canada' AND starter_version=$1
                  ORDER BY account_code, jurisdiction`,
                [version],
              )
            ).rows;
          const v3 = await rowsOf(3);
          const v2 = await rowsOf(2);
          assert.deepEqual(
            v3
              .filter((r) => NEW_CODES.includes(r.account_code))
              .map((r) => r.row),
            NEW_ACCOUNTS.map((row) => row + ' CA'),
            'starter v3 does not add exactly one account per new role',
          );
          // Every copied v2 row keeps its code, role, label and jurisdiction.
          assert.deepEqual(
            v3
              .filter((r) => !NEW_CODES.includes(r.account_code))
              .map((r) => r.row),
            v2.map((r) => r.row),
            'starter v3 did not copy starter v2 unchanged',
          );
          assert.ok(
            !v2.some((r) => NEW_CODES.includes(r.account_code)),
            'a new starter v3 code collides with a v2 code',
          );
        },
      );

      await t.test(
        'a company on starter v2 is unchanged, keeps posting and maps a new role by adding an account',
        async () => {
          assert.deepEqual(await chartOf(older), before.chart);
          await attempt(async () => {
            assert.equal(
              (await manual(older, ids.get('6000')!, ids.get('1010')!))
                .rowCount,
              1,
            );
          });
          await attempt(async () => {
            const wip = randomUUID();
            await put(older, wip, '1250', 'work_in_progress');
            assert.equal(
              (await manual(older, wip, ids.get('1010')!)).rowCount,
              1,
              'an added work-in-progress account in a non-enrolled company refused a journal',
            );
          });
        },
      );

      // Enrolled company: designations seeded as the migration owner (no
      // enrolment or production operation designates a WIP account yet).
      await start(enrolled);
      await start(plain);
      const acct = {
        asset: randomUUID(),
        clearing: randomUUID(),
        wip: randomUUID(),
        cash: randomUUID(),
        cos: randomUUID(),
        plainWip: randomUUID(),
        plainCash: randomUUID(),
        plainCos: randomUUID(),
      };
      await put(enrolled, acct.cash, '1000', 'cash');
      await put(enrolled, acct.asset, '1200', 'inventory_asset');
      await put(enrolled, acct.wip, '1250', 'work_in_progress');
      await put(enrolled, acct.clearing, '2400', 'accrued_liability');
      await put(enrolled, acct.cos, '5000', 'cost_of_sales');
      await put(plain, acct.plainCash, '1000', 'cash');
      await put(plain, acct.plainWip, '1250', 'work_in_progress');
      await put(plain, acct.plainCos, '5000', 'cost_of_sales');
      const scope = [tenant, env, enrolled];
      await db.query(
        'INSERT INTO platform.ledger_origin_accounts VALUES ($1,$2,$3,$4),($1,$2,$3,$5)',
        [...scope, acct.asset, acct.clearing],
      );
      await db.query(
        'INSERT INTO platform.stock_accounting_companies VALUES ($1,$2,$3,$4,$5,$6)',
        [...scope, acct.asset, acct.clearing, randomUUID()],
      );
      const designateWip = (account: string, company = enrolled) =>
        db.query(
          'INSERT INTO platform.stock_wip_accounts VALUES ($1,$2,$3,$4)',
          [tenant, env, company, account],
        );

      await t.test(
        'a WIP designation names a designated work-in-progress account of an enrolled company',
        async () => {
          await assert.rejects(
            attempt(() => designateWip(acct.wip)),
            /foreign key/u,
            'a WIP account was designated without its origin designation',
          );
          await assert.rejects(
            attempt(() => designateWip(acct.asset)),
            /stockAccounting\.wipAccountKind/u,
            'an inventory account was designated as work in progress',
          );
          await assert.rejects(
            attempt(async () => {
              await db.query(
                'INSERT INTO platform.ledger_origin_accounts VALUES ($1,$2,$3,$4)',
                [tenant, env, plain, acct.plainWip],
              );
              return designateWip(acct.plainWip, plain);
            }),
            /foreign key/u,
            'a non-enrolled company designated a WIP account',
          );
        },
      );

      await t.test(
        'a designated WIP account refuses an unclaimed journal; a non-enrolled company still posts',
        async () => {
          await attempt(async () => {
            await db.query(
              'INSERT INTO platform.ledger_origin_accounts VALUES ($1,$2,$3,$4)',
              [...scope, acct.wip],
            );
            await designateWip(acct.wip);
            await assert.rejects(
              manual(enrolled, acct.wip, acct.cash),
              /ledger\.originClaimRequired/u,
              'an unclaimed manual journal reached a designated WIP account',
            );
          });
          await attempt(async () => {
            assert.equal(
              (await manual(plain, acct.plainCos, acct.plainCash)).rowCount,
              1,
              'a non-enrolled company refused a manual journal to cost of sales',
            );
          });
          await attempt(async () => {
            assert.equal(
              (await manual(plain, acct.plainWip, acct.plainCash)).rowCount,
              1,
              'a non-enrolled company refused a manual journal to work in progress',
            );
          });
        },
      );

      await t.test(
        'a WIP designation is insert-only: update, delete and truncate refuse',
        async () => {
          await attempt(async () => {
            await db.query(
              'INSERT INTO platform.ledger_origin_accounts VALUES ($1,$2,$3,$4)',
              [...scope, acct.wip],
            );
            await designateWip(acct.wip);
            for (const statement of [
              'UPDATE platform.stock_wip_accounts SET account_id=account_id',
              'DELETE FROM platform.stock_wip_accounts',
              'TRUNCATE platform.stock_wip_accounts',
            ]) {
              await db.query('SAVEPOINT change');
              await assert.rejects(
                db.query(statement),
                /inventory\.documentImmutable/u,
                'a WIP designation was changed: ' + statement,
              );
              await db.query('ROLLBACK TO SAVEPOINT change');
            }
          });
        },
      );

      await t.test(
        'the WIP designation table forces row-level security and grants no role',
        async () => {
          const { rows } = await db.query<{ entry: string }>(
            `SELECT r.rolname || ' ' || p.privilege AS entry
               FROM pg_roles r CROSS JOIN pg_class c
              CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p(privilege)
              WHERE c.oid = 'platform.stock_wip_accounts'::regclass
                AND NOT r.rolsuper AND r.oid <> c.relowner
                -- PostgreSQL's predefined pg_* roles are reached only by membership,
                -- and every member is itself a row of pg_roles checked here.
                AND (r.rolcanlogin OR r.rolname !~ '^pg_')
                AND has_table_privilege(r.oid, c.oid, p.privilege)
              ORDER BY 1`,
          );
          assert.deepEqual(
            rows.map((row) => row.entry),
            [],
            'a non-owner role holds a privilege on the WIP designation table',
          );
          const rls = await db.query<{ forced: boolean }>(
            `SELECT relrowsecurity AND relforcerowsecurity AS forced
               FROM pg_class WHERE oid = 'platform.stock_wip_accounts'::regclass`,
          );
          assert.equal(
            rls.rows[0]?.forced,
            true,
            'the WIP designation table does not force row-level security',
          );
        },
      );
    } finally {
      db.release();
    }
  });
});
