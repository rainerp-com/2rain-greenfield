// postgres-suite: postgres-686 (estimate 11 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import pg, { type PoolClient } from 'pg';

import {
  depreciationSchedule,
  straightLinePeriod,
} from '../../packages/canonical-model/src/fixed-asset-depreciation.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { PostgresFixedAssetService } from '../../packages/postgres-provider/src/fixed-asset-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// FIXED-ASSETS-1. One tenant and environment, two companies. Cost lines are
// posted through the journal writer as the owner (a cash purchase); every
// fixed-asset call runs as north_star_runtime with a principal whose published
// role grants exactly the permissions under test.

const role = (name: string) => `northstar.ledger:role.${name}`;
const RESOURCE = 'northstar.ledger:capability.fixed_assets';
const permission = (name: string) => `northstar.ledger:permission.${name}`;
const ENTITY = 'example.office:entity.equipment';

interface Company {
  id: string;
  cash: string;
  equipment: string;
  accumulated: string;
  expense: string;
  disposal: string;
  revenue: string;
  equipment2: string;
  clearing: string;
  payable: string;
  accumulated2: string;
}

test('fixed assets and depreciation', async (t) => {
  await withEphemeralPostgres('fixed-assets', async ({ pool, connection }) => {
    const tenant = randomUUID(),
      environment = randomUUID(),
      owner = randomUUID(),
      clerk = randomUUID(),
      releaseId = randomUUID(),
      revision = randomUUID();
    const runtime = new pg.Pool({
      ...connection,
      user: 'north_star_runtime',
      max: 3,
    });
    const admin = await pool.connect();
    try {
      await admin.query(
        "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
        [tenant, environment],
      );
      await runMigrations(admin, await loadMigrations('db/migrations'));
      await admin.query(
        "INSERT INTO platform.tenants(id,slug) VALUES ($1,'assets')",
        [tenant],
      );
      await admin.query(
        "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'assets')",
        [tenant, environment],
      );
      await seedBusinessCalendar(admin, {
        tenantId: tenant,
        timeZone: 'America/Vancouver',
        boundary: '00:00',
      });
      await admin.query(
        `INSERT INTO platform.app_package_revisions(tenant_id,revision_id,schema_version,language_version,normalization_profile_version,
          canonicalization_profile_version,hash_algorithm,content_hash,desired_state,provenance,created_by)
          VALUES($1,$2,'v6','v6','v1','v1','sha256',repeat('d',64),convert_to('{}','UTF8'),'firstParty',$3)`,
        [tenant, revision, owner],
      );
      await admin.query(
        `INSERT INTO platform.release_artifact_blobs VALUES(repeat('a',64),'releaseManifest','fixture',
          'application/vnd.northstar.canonical+json',convert_to('{}','UTF8'),2)`,
      );
      await admin.query(
        `INSERT INTO platform.tenant_releases(tenant_id,environment_id,release_id,app_package_revision_id,compiler_version,
          compiler_semantic_profile_version,output_protocol_version,content_hash,compiler_attestation_digest,verification_evidence_id,created_by)
          VALUES($1,$2,$3,$4,'compiler/v1','profile/v1','protocol/v1',repeat('a',64),repeat('b',64),gen_random_uuid(),$5)`,
        [tenant, environment, releaseId, revision, owner],
      );
      await admin.query(
        'UPDATE platform.active_release_pointers SET release_id=$3,fence=fence+1 WHERE tenant_id=$1 AND environment_id=$2',
        [tenant, environment, releaseId],
      );

      const company = async (): Promise<Company> => {
        const c: Company = {
          id: randomUUID(),
          cash: randomUUID(),
          equipment: randomUUID(),
          accumulated: randomUUID(),
          expense: randomUUID(),
          disposal: randomUUID(),
          revenue: randomUUID(),
          equipment2: randomUUID(),
          clearing: randomUUID(),
          payable: randomUUID(),
          accumulated2: randomUUID(),
        };
        await admin.query(
          'SELECT north_star_internal.ledger_provision_company($1)',
          [c.id],
        );
        await admin.query(
          "SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')",
          [c.id],
        );
        for (const [account, code, kind] of [
          [c.cash, '1000', 'cash'],
          [c.equipment, '1500', 'fixed_asset'],
          [c.accumulated, '1590', 'accumulated_depreciation'],
          [c.equipment2, '1510', 'fixed_asset'],
          [c.clearing, '1050', 'undeposited_funds'],
          [c.payable, '2000', 'payable'],
          [c.accumulated2, '1591', 'accumulated_depreciation'],
          [c.revenue, '4000', 'revenue'],
          [c.expense, '6100', 'expense'],
          [c.disposal, '6900', 'other_expense'],
        ] as const)
          await admin.query(
            'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
            [c.id, account, code, role(kind), `Account ${code}`],
          );
        return c;
      };
      const a = await company();
      const b = await company();

      // A purchase already in the books: Dr equipment / Cr cash.
      const purchase = async (c: Company, day: string, amount: number) =>
        (
          await admin.query<{ id: string }>(
            "SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL) AS id",
            [
              releaseId,
              c.id,
              JSON.stringify({ civil: day }),
              JSON.stringify([
                { accountId: c.equipment, side: 'D', amount },
                { accountId: c.cash, side: 'C', amount },
              ]),
              JSON.stringify({
                operationReceiptId: randomUUID(),
                entryOrdinal: 1,
              }),
            ],
          )
        ).rows[0]!.id;
      // The writer allows one entry per transaction; each purchase is its own.
      const newPurchase = async (c: Company, day: string, amount: number) => {
        await admin.query('BEGIN');
        try {
          const id = await purchase(c, day, amount);
          await admin.query('COMMIT');
          return id;
        } catch (error) {
          await admin.query('ROLLBACK');
          throw error;
        }
      };

      // Published roles: the owner holds all three permissions in both
      // companies; the clerk may depreciate in company A only.
      const grant = async (
        principal: string,
        permissions: readonly string[],
        legalEntity: string | null,
      ) => {
        const policyRole = randomUUID();
        await admin.query(
          'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
          [tenant, environment, policyRole, `role-${policyRole}`],
        );
        for (const p of permissions)
          await admin.query(
            'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
            [tenant, environment, policyRole, permission(p), RESOURCE],
          );
        await admin.query(
          'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
          [tenant, environment, principal, policyRole, legalEntity],
        );
      };
      await grant(
        owner,
        ['assets_configure', 'assets_depreciate', 'assets_dispose'],
        null,
      );
      await grant(clerk, ['assets_depreciate'], a.id);

      const as = async <T>(
        principal: string,
        work: (client: PoolClient) => Promise<T>,
      ): Promise<T> => {
        const client = await runtime.connect();
        try {
          await client.query(
            "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
            [tenant, environment, principal],
          );
          return await work(client);
        } finally {
          client.release();
        }
      };
      const call = (principal: string, sql: string, params: unknown[]) =>
        as(principal, async (client) => {
          const row = (
            await client.query<{ r: Record<string, unknown> }>(
              `SELECT ${sql} AS r`,
              params,
            )
          ).rows[0]!;
          return row.r;
        });
      const service = new PostgresFixedAssetService(runtime);
      const ownerContext = await new AuthenticatedRequestEntryAdapter(
        async () => ({
          tenantId: tenant,
          environmentId: environment,
          principalId: owner,
        }),
      ).enter({});
      const terms = (c: Company, entry: string, extra: object = {}) => ({
        entityId: ENTITY,
        recordId: randomUUID(),
        sourceEntryId: entry,
        sourceLineNumber: 1,
        residual: '0',
        inService: '2026-03-15',
        lifeMonths: 3,
        method: 'straightLine',
        accumulatedAccountId: c.accumulated,
        expenseAccountId: c.expense,
        disposalAccountId: c.disposal,
        ...extra,
      });
      const register = (
        c: Company,
        asset: string,
        body: object,
        principal = owner,
      ) =>
        call(principal, 'platform.fixed_asset_register($1,$2,$3)', [
          c.id,
          asset,
          JSON.stringify(body),
        ]);
      const depreciate = (
        c: Company,
        asset: string,
        month: string,
        amount: number | string,
        principal = owner,
      ) =>
        call(principal, 'platform.fixed_asset_depreciate($1,$2,$3,$4)', [
          c.id,
          asset,
          month,
          amount,
        ]);
      const reverse = (c: Company, asset: string, month: string) =>
        call(owner, 'platform.fixed_asset_reverse_depreciation($1,$2,$3)', [
          c.id,
          asset,
          month,
        ]);
      const dispose = (c: Company, asset: string, body: object) =>
        call(owner, 'platform.fixed_asset_dispose($1,$2,$3)', [
          c.id,
          asset,
          JSON.stringify(body),
        ]);
      const balance = async (c: Company, account: string) =>
        Number(
          (
            await admin.query<{ net: string }>(
              `SELECT coalesce(sum(CASE side WHEN 'D' THEN amount ELSE -amount END),0) AS net
                 FROM platform.ledger_lines WHERE company_id=$1 AND account_id=$2`,
              [c.id, account],
            )
          ).rows[0]!.net,
        );
      const entryCount = async (c: Company) =>
        Number(
          (
            await admin.query<{ n: string }>(
              'SELECT count(*) AS n FROM platform.ledger_entries WHERE company_id=$1',
              [c.id],
            )
          ).rows[0]!.n,
        );
      const linesOf = async (entry: string) =>
        (
          await admin.query<{
            account_id: string;
            side: string;
            amount: string;
          }>(
            'SELECT account_id, side, amount FROM platform.ledger_lines WHERE entry_id=$1 ORDER BY line_number',
            [entry],
          )
        ).rows.map((l) => [l.account_id, l.side, Number(l.amount)]);

      // DOOR-1: the login that answers a company's programs may run none of these
      // functions. Let it run them all, for a person who holds the right, and it is
      // refused at the books; the pages' login does the same and is not.
      await t.test(
        'the answering login of a program books nothing for a person who may',
        async () => {
          const c = await company();
          // One connection: what it names is set once, for all of them.
          const program = new pg.Client({
            ...connection,
            user: 'north_star_program',
          });
          await program.connect();
          const forklift = randomUUID();
          const body = terms(c, await newPurchase(c, '2026-03-10', 90_000));
          const steps: readonly (readonly [string, unknown[]])[] = [
            [
              'platform.fixed_asset_register($1,$2,$3)',
              [c.id, forklift, JSON.stringify(body)],
            ],
            [
              'platform.fixed_asset_depreciate($1,$2,$3,$4)',
              [c.id, forklift, '2026-03', 30_000],
            ],
            [
              'platform.fixed_asset_reverse_depreciation($1,$2,$3)',
              [c.id, forklift, '2026-03'],
            ],
            [
              'platform.fixed_asset_dispose($1,$2,$3)',
              [
                c.id,
                forklift,
                JSON.stringify({
                  date: '2026-03-20',
                  proceeds: '0',
                  proceedsAccountId: null,
                  expectedGain: '-90000',
                }),
              ],
            ],
          ];
          try {
            await program.query(
              "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
              [tenant, environment, owner],
            );
            for (const [sql, values] of steps)
              await assert.rejects(
                program.query(`SELECT ${sql} AS r`, values),
                /permission denied/u,
                sql,
              );
            await admin.query(
              'GRANT north_star_runtime TO north_star_program WITH INHERIT TRUE',
            );
            for (const [sql, values] of steps) {
              const before = await entryCount(c);
              await assert.rejects(
                program.query(`SELECT ${sql} AS r`, values),
                /program\.needsAPerson/u,
                `the answering login ran ${sql}`,
              );
              assert.equal(await entryCount(c), before);
              await call(owner, sql, values);
            }
          } finally {
            await program.end();
            await admin.query(
              'REVOKE north_star_runtime FROM north_star_program',
            );
          }
        },
      );

      const costA = await newPurchase(a, '2026-03-10', 100_000);
      const assetA = randomUUID();

      await t.test(
        'the SQL schedule and the canonical schedule agree to the minor unit',
        async () => {
          for (const [depreciable, life] of [
            [100_000, 3],
            [20_000, 3],
            [4, 6],
            [1, 3],
            [123_457, 36],
            [9_999_999, 121],
            [7, 4],
          ] as const) {
            const sql = (
              await admin.query<{ amounts: string[] }>(
                'SELECT array_agg(north_star_internal.fixed_asset_straight_line($1,$2,k) ORDER BY k) AS amounts FROM generate_series(1,$2) k',
                [depreciable, life],
              )
            ).rows[0]!.amounts.map(BigInt);
            assert.deepEqual(
              sql,
              Array.from({ length: life }, (_, i) =>
                straightLinePeriod(BigInt(depreciable), life, i + 1),
              ),
            );
            assert.equal(
              sql.reduce((x, y) => x + y, 0n),
              BigInt(depreciable),
            );
          }
        },
      );

      await t.test(
        'registration links an already posted cost line and posts nothing',
        async () => {
          const before = await entryCount(a);
          await assert.rejects(
            register(a, assetA, terms(a, costA), clerk),
            /fixedAsset.permissionDenied/u,
          );
          // The credit line of the purchase is not a cost.
          await assert.rejects(
            register(a, randomUUID(), {
              ...terms(a, costA),
              sourceLineNumber: 2,
            }),
            /fixedAsset.costLineRefused/u,
          );
          // The accumulated account must be a fixed-asset account of the company.
          await assert.rejects(
            register(a, randomUUID(), {
              ...terms(a, costA),
              accumulatedAccountId: b.accumulated,
            }),
            /fixedAsset.accountRefused/u,
          );
          await assert.rejects(
            register(a, randomUUID(), {
              ...terms(a, costA),
              residual: '100000',
            }),
            /fixedAsset.invalidTerms/u,
          );
          const body = terms(a, costA);
          const result = await register(a, assetA, body);
          assert.deepEqual(result, {
            assetId: assetA,
            cost: '100000',
            replayed: false,
          });
          assert.deepEqual(await register(a, assetA, body), {
            assetId: assetA,
            cost: '100000',
            replayed: true,
          });
          // The same cost line never becomes a second asset.
          await assert.rejects(
            register(a, randomUUID(), terms(a, costA)),
            /fixedAsset.costLineRegistered/u,
          );
          assert.equal(
            await entryCount(a),
            before,
            'registration posted an entry',
          );
          assert.equal(await balance(a, a.equipment), 100_000);
        },
      );

      await t.test(
        'a period posts once, in order, at the previewed amount, and replays',
        async () => {
          const preview = await service.preview(
            ownerContext,
            a.id,
            '2026-03',
            'depreciate',
          );
          assert.deepEqual(
            preview.assets.map((row) => [
              row.assetId,
              row.periodIndex,
              row.amount,
              row.status,
            ]),
            [[assetA, 1, '33333', 'due']],
          );
          await assert.rejects(
            depreciate(a, assetA, '2026-03', 33_334),
            /fixedAsset.previewChanged/u,
          );
          await assert.rejects(
            depreciate(a, assetA, '2026-04', 33_333),
            /fixedAsset.periodSkipped/u,
          );
          await assert.rejects(
            depreciate(a, assetA, '2026-02', 0),
            /fixedAsset.notInService/u,
          );
          const first = await depreciate(a, assetA, '2026-03', 33_333, clerk);
          assert.equal(first.replayed, false);
          assert.deepEqual(await linesOf(String(first.entryId)), [
            [a.expense, 'D', 33_333],
            [a.accumulated, 'C', 33_333],
          ]);
          const count = await entryCount(a);
          const again = await depreciate(a, assetA, '2026-03', 33_333);
          assert.equal(again.replayed, true);
          assert.equal(again.entryId, first.entryId);
          assert.equal(await entryCount(a), count, 'a replay wrote an entry');
          const date = (
            await admin.query<{ d: string }>(
              "SELECT to_char(accounting_date,'YYYY-MM-DD') AS d FROM platform.ledger_entries WHERE entry_id=$1",
              [first.entryId],
            )
          ).rows[0]!.d;
          assert.equal(date, '2026-03-31');
        },
      );

      await t.test(
        'two concurrent runs of one asset and period post exactly once',
        async () => {
          const results = await Promise.all([
            depreciate(a, assetA, '2026-04', 33_333),
            depreciate(a, assetA, '2026-04', 33_333),
          ]);
          assert.deepEqual(results.map((r) => r.replayed).sort(), [
            false,
            true,
          ]);
          assert.equal(results[0]!.entryId, results[1]!.entryId);
          assert.equal(await balance(a, a.accumulated), -66_666);
        },
      );

      await t.test(
        'the final period absorbs the remainder and nothing posts past the life',
        async () => {
          const last = await depreciate(a, assetA, '2026-05', 33_334);
          assert.equal(last.amount, '33334');
          await assert.rejects(
            depreciate(a, assetA, '2026-06', 0),
            /fixedAsset.fullyDepreciated/u,
          );
          assert.equal(await balance(a, a.accumulated), -100_000);
          assert.equal(await balance(a, a.expense), 100_000);
          const read = await service.read(ownerContext, a.id);
          assert.equal(read[0]!.netBookValue, '0');
          assert.equal(read[0]!.periodsPosted, 3);
        },
      );

      await t.test(
        'a reversing run mirrors the newest period and the period can post again',
        async () => {
          await assert.rejects(
            reverse(a, assetA, '2026-04'),
            /fixedAsset.laterPeriodPosted/u,
          );
          const original = (
            await admin.query<{ entry_id: string }>(
              'SELECT entry_id FROM platform.fixed_asset_depreciations WHERE asset_id=$1 AND period_index=3',
              [assetA],
            )
          ).rows[0]!.entry_id;
          const run = await service.runReversal(ownerContext, a.id, '2026-05');
          assert.deepEqual(run.refused, []);
          assert.equal(run.posted.length, 1);
          const mirror = String(run.posted[0]!.reversalEntryId);
          assert.deepEqual(await linesOf(mirror), [
            [a.expense, 'C', 33_334],
            [a.accumulated, 'D', 33_334],
          ]);
          assert.notEqual(mirror, original);
          assert.equal(await balance(a, a.accumulated), -66_666);
          // A second reversing run finds nothing to reverse.
          const rerun = await service.runReversal(
            ownerContext,
            a.id,
            '2026-05',
          );
          assert.equal(rerun.posted.length, 0);
          const redo = await service.runDepreciation(
            ownerContext,
            a.id,
            '2026-05',
          );
          assert.equal(redo.posted.length, 1);
          assert.equal(await balance(a, a.accumulated), -100_000);
          const generations = (
            await admin.query<{ generation: number; live: boolean }>(
              'SELECT generation, reversed_at IS NULL AS live FROM platform.fixed_asset_depreciations WHERE asset_id=$1 AND period_index=3 ORDER BY generation',
              [assetA],
            )
          ).rows;
          assert.deepEqual(generations, [
            { generation: 1, live: false },
            { generation: 2, live: true },
          ]);
        },
      );

      await t.test(
        'a closed period refuses depreciation and its reversal',
        async () => {
          const cost = await newPurchase(a, '2026-01-05', 120_000);
          const asset = randomUUID();
          await register(
            a,
            asset,
            terms(a, cost, {
              inService: '2026-01-05',
              lifeMonths: 12,
              residual: '0',
            }),
          );
          await depreciate(a, asset, '2026-01', 10_000);
          await setClosedThroughAsOwner(
            admin,
            "UPDATE platform.ledger_companies SET closed_through='2026-02-28' WHERE company_id=$1",
            [a.id],
          );
          try {
            await assert.rejects(
              depreciate(a, asset, '2026-02', 10_000),
              /ledger.closedBooks/u,
            );
            await assert.rejects(
              reverse(a, asset, '2026-01'),
              /ledger.closedBooks/u,
            );
            assert.equal(
              (
                await admin.query(
                  'SELECT 1 FROM platform.fixed_asset_depreciations WHERE asset_id=$1 AND reversed_at IS NULL',
                  [asset],
                )
              ).rowCount,
              1,
            );
          } finally {
            await setClosedThroughAsOwner(
              admin,
              'UPDATE platform.ledger_companies SET closed_through=NULL WHERE company_id=$1',
              [a.id],
            );
          }
        },
      );

      await t.test(
        'disposal removes cost and accumulated depreciation and books the loss',
        async () => {
          const cost = await newPurchase(a, '2026-01-10', 120_000);
          const asset = randomUUID();
          await register(
            a,
            asset,
            terms(a, cost, { inService: '2026-01-10', lifeMonths: 12 }),
          );
          await depreciate(a, asset, '2026-01', 10_000);
          const sale = {
            date: '2026-03-20',
            proceeds: '90000',
            proceedsAccountId: a.cash,
            expectedGain: '-20000',
          };
          // February is not depreciated yet.
          await assert.rejects(
            dispose(a, asset, sale),
            /fixedAsset.periodSkipped/u,
          );
          // A reversed February stays in history and never counts.
          await depreciate(a, asset, '2026-02', 10_000);
          await reverse(a, asset, '2026-02');
          await depreciate(a, asset, '2026-02', 10_000);
          await assert.rejects(
            dispose(a, asset, sale),
            /fixedAsset.previewChanged/u,
          );
          const done = await dispose(a, asset, {
            ...sale,
            expectedGain: '-10000',
          });
          assert.equal(done.accumulated, '20000');
          assert.deepEqual(await linesOf(String(done.entryId)), [
            [a.equipment, 'C', 120_000],
            [a.accumulated, 'D', 20_000],
            [a.cash, 'D', 90_000],
            [a.disposal, 'D', 10_000],
          ]);
          // Nothing of this asset is left on the asset or accumulated accounts.
          const left = (
            await admin.query<{ net: string }>(
              `SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0) AS net
                 FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
                WHERE l.company_id=$1 AND l.account_id IN ($2,$3) AND (x.entry_id=$4 OR x.record_id=$5)`,
              [
                a.id,
                a.equipment,
                a.accumulated,
                cost,
                (
                  await admin.query<{ record_id: string }>(
                    'SELECT record_id FROM platform.fixed_assets WHERE asset_id=$1',
                    [asset],
                  )
                ).rows[0]!.record_id,
              ],
            )
          ).rows[0]!.net;
          assert.equal(Number(left), 0);
          await assert.rejects(
            depreciate(a, asset, '2026-03', 10_000),
            /fixedAsset.disposed/u,
          );
          await assert.rejects(
            reverse(a, asset, '2026-02'),
            /fixedAsset.disposed/u,
          );
          const replay = await dispose(a, asset, {
            ...sale,
            expectedGain: '-10000',
          });
          assert.equal(replay.replayed, true);
          assert.equal(replay.entryId, done.entryId);
        },
      );

      await t.test(
        'a small amount over many periods posts zeros and stops at residual',
        async () => {
          // A cost of 0.05 with residual 0.01 over six months: 0.04 to spread.
          const cost = await newPurchase(a, '2026-01-02', 5);
          const asset = randomUUID();
          await register(
            a,
            asset,
            terms(a, cost, {
              inService: '2026-01-02',
              lifeMonths: 6,
              residual: '1',
            }),
          );
          // Each month runs the whole company: preview, then post what is due.
          const amounts = [];
          for (const month of ['01', '02', '03', '04', '05', '06']) {
            const run = await service.runDepreciation(
              ownerContext,
              a.id,
              `2026-${month}`,
            );
            assert.deepEqual(run.refused, []);
            amounts.push(
              run.posted.find((row) => row.assetId === asset)!.amount,
            );
          }
          assert.deepEqual(amounts, ['1', '1', '1', '1', '0', '0']);
          const read = (await service.read(ownerContext, a.id)).find(
            (r) => r.assetId === asset,
          )!;
          assert.equal(read.netBookValue, '1');
          assert.equal(
            (
              await admin.query(
                'SELECT 1 FROM platform.fixed_asset_depreciations WHERE asset_id=$1 AND entry_id IS NOT NULL',
                [asset],
              )
            ).rowCount,
            4,
          );
        },
      );

      await t.test(
        'the database admits one live depreciation per asset and period',
        async () => {
          const live = (
            await admin.query<Record<string, unknown>>(
              'SELECT * FROM platform.fixed_asset_depreciations WHERE asset_id=$1 AND period_index=1',
              [assetA],
            )
          ).rows[0]!;
          await assert.rejects(
            admin.query(
              `INSERT INTO platform.fixed_asset_depreciations (tenant_id, environment_id, company_id, asset_id, period_index,
                 generation, period_end, currency_code, amount, entry_id, posted_by, posted_at)
               VALUES ($1,$2,$3,$4,1,99,$5,'CAD',$6,$7,$8,now())`,
              [
                tenant,
                environment,
                a.id,
                assetA,
                live.period_end,
                live.amount,
                live.entry_id,
                owner,
              ],
            ),
            /fixed_asset_depreciations_live/u,
          );
        },
      );

      await t.test(
        'a company-scoped grant does not reach another company',
        async () => {
          const cost = await newPurchase(b, '2026-03-01', 30_000);
          const asset = randomUUID();
          await register(b, asset, terms(b, cost));
          await assert.rejects(
            depreciate(b, asset, '2026-03', 10_000, clerk),
            /fixedAsset.permissionDenied/u,
          );
          // A cost line of company B is refused in company A.
          await assert.rejects(
            register(a, randomUUID(), terms(a, cost)),
            /fixedAsset.costLineRefused/u,
          );
          // An asset of company B is not found through company A.
          await assert.rejects(
            depreciate(a, asset, '2026-03', 10_000),
            /fixedAsset.unavailable/u,
          );
          await assert.rejects(
            call(clerk, 'platform.fixed_asset_preview($1,$2,$3)', [
              b.id,
              '2026-03',
              'depreciate',
            ]),
            /fixedAsset.permissionDenied/u,
          );
        },
      );

      // One journal entry in its own transaction, as the owner.
      const writeEntry = async (
        c: Company,
        kind: string,
        dateBasis: object,
        lines: object[] | null,
        provenance: object,
        original: string | null = null,
      ) => {
        await admin.query('BEGIN');
        try {
          const id = (
            await admin.query<{ id: string }>(
              "SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,'CAD',$5,$6,$7) AS id",
              [
                releaseId,
                c.id,
                kind,
                JSON.stringify(dateBasis),
                lines === null ? null : JSON.stringify(lines),
                JSON.stringify(provenance),
                original,
              ],
            )
          ).rows[0]!.id;
          await admin.query('COMMIT');
          return id;
        } catch (error) {
          await admin.query('ROLLBACK');
          throw error;
        }
      };
      // A supplier bill as the open-item engine posts it, and its void (the
      // writer's exact mirror on the same source record).
      const BILL = 'example.office:entity.bill';
      const bill = (c: Company, record: string, day: string, amount: number) =>
        writeEntry(
          c,
          'posting',
          { civil: day },
          [
            {
              accountId: c.equipment,
              roleId: role('fixed_asset'),
              side: 'D',
              amount,
            },
            {
              accountId: c.payable,
              roleId: role('payable'),
              side: 'C',
              amount,
            },
          ],
          {
            sourceTypeId: BILL,
            recordId: record,
            sourceHeaderRevision: 1,
            sourceLineSetVersion: 0,
            ruleId: 'example.office:rule.bill',
            ruleVersion: 1,
            reasonCode: 'openItem.issue',
          },
        );
      const voidBill = (
        c: Company,
        record: string,
        day: string,
        issue: string,
      ) =>
        writeEntry(
          c,
          'posting',
          { civil: day },
          null,
          {
            sourceTypeId: BILL,
            recordId: record,
            sourceHeaderRevision: 2,
            sourceLineSetVersion: 0,
            ruleId: 'example.office:rule.bill',
            ruleVersion: 1,
            reasonCode: 'openItem.void',
          },
          issue,
        );

      await t.test(
        'a voided bill line is not a cost and cannot be registered',
        async () => {
          const record = randomUUID();
          const issue = await bill(a, record, '2026-04-02', 100_000);
          await voidBill(a, record, '2026-04-03', issue);
          await assert.rejects(
            register(
              a,
              randomUUID(),
              terms(a, issue, { inService: '2026-04-05' }),
            ),
            /fixedAsset.costLineRefused/u,
          );
        },
      );

      await t.test(
        'a manual purchase reversed by a scheduled reversal cannot be registered',
        async () => {
          const cost = await newPurchase(a, '2026-04-06', 50_000);
          await admin.query(
            `INSERT INTO platform.ledger_scheduled_reversals (tenant_id, environment_id, company_id, original_entry_id,
               currency_code, reverse_on, state) VALUES ($1,$2,$3,$4,'CAD','2026-04-07','due')`,
            [tenant, environment, a.id, cost],
          );
          const undone = await writeEntry(
            a,
            'reversal',
            { civil: '2026-04-07' },
            null,
            { reversesEntryId: cost },
            cost,
          );
          // Done, as the run that posts it says (0154): nothing waits any more,
          // so only the reversal in the books refuses this cost.
          await admin.query(
            `UPDATE platform.ledger_scheduled_reversals SET state='posted', reversal_entry_id=$4
               WHERE (tenant_id, environment_id, company_id, original_entry_id) = ($1,$2,$3,$5)`,
            [tenant, environment, a.id, undone, cost],
          );
          await assert.rejects(
            register(
              a,
              randomUUID(),
              terms(a, cost, { inService: '2026-04-08' }),
            ),
            /fixedAsset.costLineRefused/u,
          );
        },
      );

      await t.test(
        'the bill of an asset cannot be voided, in service or disposed of',
        async () => {
          const record = randomUUID();
          const issue = await bill(a, record, '2026-04-02', 60_000);
          const asset = randomUUID();
          await register(
            a,
            asset,
            terms(a, issue, { inService: '2026-04-02', lifeMonths: 6 }),
          );
          const before = await entryCount(a);
          await assert.rejects(
            voidBill(a, record, '2026-04-03', issue),
            /fixedAsset.sourceCapitalized/u,
          );
          assert.equal(await entryCount(a), before, 'the void was written');
          // Its cost left the books with the disposal; a void would take it out again.
          await dispose(a, asset, {
            date: '2026-04-03',
            proceeds: '0',
            expectedGain: '-60000',
          });
          const kept = await balance(a, a.equipment);
          await assert.rejects(
            voidBill(a, record, '2026-04-04', issue),
            /fixedAsset.sourceDisposed/u,
          );
          assert.equal(await balance(a, a.equipment), kept);
          // The same for a journal entry and a reversal scheduled behind the
          // register's back (it takes no entry that waits for one).
          const typed = await newPurchase(a, '2026-04-05', 12_000);
          const machine = randomUUID();
          await register(
            a,
            machine,
            terms(a, typed, { inService: '2026-04-05', lifeMonths: 6 }),
          );
          await dispose(a, machine, {
            date: '2026-04-05',
            proceeds: '0',
            expectedGain: '-12000',
          });
          await admin.query(
            `INSERT INTO platform.ledger_scheduled_reversals (tenant_id, environment_id, company_id, original_entry_id,
               currency_code, reverse_on, state) VALUES ($1,$2,$3,$4,'CAD','2026-04-06','due')`,
            [tenant, environment, a.id, typed],
          );
          // Books in that state stop the migration, instead of a month that
          // can never be closed.
          const stop = /^DO \$\$[\s\S]*?END \$\$;/mu.exec(
            readFileSync('db/migrations/0344_asset_void_guard.sql', 'utf8'),
          );
          assert.ok(stop);
          await assert.rejects(
            admin.query(stop[0]),
            /fixedAsset\.reversalWaits: 1 asset/u,
          );
          await assert.rejects(
            writeEntry(
              a,
              'reversal',
              { civil: '2026-04-06' },
              null,
              { reversesEntryId: typed },
              typed,
            ),
            /fixedAsset.sourceDisposed/u,
          );
          assert.equal(await balance(a, a.equipment), kept);
        },
      );

      await t.test(
        'an accumulated-depreciation line is never a cost',
        async () => {
          // A manual journal that debits accumulated depreciation (no
          // fixed-asset rule): only the account kind refuses it.
          const entry = await writeEntry(
            a,
            'manual',
            { civil: '2026-04-09' },
            [
              { accountId: a.accumulated2, side: 'D', amount: 33_334 },
              { accountId: a.cash, side: 'C', amount: 33_334 },
            ],
            { operationReceiptId: randomUUID(), entryOrdinal: 1 },
          );
          await assert.rejects(
            register(
              a,
              randomUUID(),
              terms(a, entry, { inService: '2026-04-09' }),
            ),
            /fixedAsset.accountRefused/u,
          );
          // The Dr-accumulated line of a depreciation reversal of this block.
          const reversal = (
            await admin.query<{ reversal_entry_id: string }>(
              'SELECT reversal_entry_id FROM platform.fixed_asset_depreciations WHERE asset_id=$1 AND reversal_entry_id IS NOT NULL',
              [assetA],
            )
          ).rows[0]!.reversal_entry_id;
          await assert.rejects(
            register(
              a,
              randomUUID(),
              terms(a, reversal, {
                sourceLineNumber: 2,
                inService: '2026-05-31',
              }),
            ),
            /fixedAsset.costLineRefused/u,
          );
          // An accumulated account must be of the accumulated-depreciation kind.
          const cost = await newPurchase(a, '2026-04-10', 10_000);
          await assert.rejects(
            register(
              a,
              randomUUID(),
              terms(a, cost, {
                inService: '2026-04-10',
                accumulatedAccountId: a.equipment2,
              }),
            ),
            /fixedAsset.accountRefused/u,
          );
        },
      );

      await t.test(
        'disposal proceeds never land on an asset account',
        async () => {
          const cost = await newPurchase(a, '2026-01-12', 120_000);
          const asset = randomUUID();
          await register(
            a,
            asset,
            terms(a, cost, { inService: '2026-01-12', lifeMonths: 12 }),
          );
          await depreciate(a, asset, '2026-01', 10_000);
          await depreciate(a, asset, '2026-02', 10_000);
          const sale = {
            date: '2026-03-20',
            proceeds: '90000',
            expectedGain: '-10000',
          };
          const before = await entryCount(a);
          // Its own cost account, its own accumulated account, and another
          // fixed-asset account (a trade-in) are all refused.
          for (const account of [a.equipment, a.accumulated, a.equipment2])
            await assert.rejects(
              dispose(a, asset, { ...sale, proceedsAccountId: account }),
              /fixedAsset.accountRefused/u,
            );
          assert.equal(await entryCount(a), before, 'a disposal was written');
          // A clearing account is accepted; a retry with other terms is refused.
          const done = await dispose(a, asset, {
            ...sale,
            proceedsAccountId: a.clearing,
          });
          assert.equal(done.replayed, false);
          assert.equal(await balance(a, a.equipment2), 0);
          await assert.rejects(
            dispose(a, asset, { ...sale, proceedsAccountId: a.cash }),
            /fixedAsset.disposed/u,
          );
          await assert.rejects(
            dispose(a, asset, {
              ...sale,
              proceedsAccountId: a.clearing,
              expectedGain: '-9999',
            }),
            /fixedAsset.disposed/u,
          );
          const replay = await dispose(a, asset, {
            ...sale,
            proceedsAccountId: a.clearing,
          });
          assert.equal(replay.replayed, true);
          // A disposed asset has no book value left.
          const read = (await service.read(ownerContext, a.id)).find(
            (r) => r.assetId === asset,
          )!;
          assert.equal(read.netBookValue, '0');
          assert.equal(read.disposedOn, '2026-03-20');
        },
      );

      await t.test(
        'terms and dates outside the books are refused with a name',
        async () => {
          const cost = await newPurchase(a, '2026-04-15', 12_000);
          // In service before the cost was booked.
          await assert.rejects(
            register(
              a,
              randomUUID(),
              terms(a, cost, { inService: '2026-04-14' }),
            ),
            /fixedAsset.inServiceBeforeCost/u,
          );
          const body = terms(a, cost, {
            inService: '2026-04-15',
            lifeMonths: 120,
          });
          const asset = randomUUID();
          await register(a, asset, body);
          // The same record a second time.
          const other = await newPurchase(a, '2026-04-15', 12_000);
          await assert.rejects(
            register(a, randomUUID(), {
              ...terms(a, other, { inService: '2026-04-15' }),
              recordId: body.recordId,
            }),
            /fixedAsset.recordRegistered/u,
          );
          // A month after the current business month.
          const now = new Date();
          const ahead = new Date(
            Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 2, 1),
          );
          const month = `${ahead.getUTCFullYear()}-${String(ahead.getUTCMonth() + 1).padStart(2, '0')}`;
          await assert.rejects(
            depreciate(a, asset, month, 100),
            /fixedAsset.futurePeriod/u,
          );
          await depreciate(a, asset, '2026-04', 100);
          // A disposal dated after today.
          await assert.rejects(
            dispose(a, asset, {
              date: `${ahead.getUTCFullYear()}-${String(ahead.getUTCMonth() + 1).padStart(2, '0')}-02`,
              proceeds: '0',
              expectedGain: '0',
            }),
            /fixedAsset.invalidDisposal/u,
          );
        },
      );

      await t.test(
        'a zero period in a closed month is refused like any posting',
        async () => {
          // 0.02 over six months: the second month rounds to zero.
          const cost = await newPurchase(a, '2026-01-03', 2);
          const asset = randomUUID();
          await register(
            a,
            asset,
            terms(a, cost, { inService: '2026-01-03', lifeMonths: 6 }),
          );
          await depreciate(a, asset, '2026-01', 0);
          await setClosedThroughAsOwner(
            admin,
            "UPDATE platform.ledger_companies SET closed_through='2026-02-28' WHERE company_id=$1",
            [a.id],
          );
          try {
            await assert.rejects(
              depreciate(a, asset, '2026-02', 0),
              /ledger.closedBooks/u,
            );
          } finally {
            await setClosedThroughAsOwner(
              admin,
              'UPDATE platform.ledger_companies SET closed_through=NULL WHERE company_id=$1',
              [a.id],
            );
          }
        },
      );

      await t.test(
        'the schema refuses a cost line of another company whatever writes it',
        async () => {
          const cost = await newPurchase(b, '2026-03-02', 30_000);
          await assert.rejects(
            admin.query(
              `INSERT INTO platform.fixed_assets (tenant_id, environment_id, company_id, asset_id, entity_id, record_id,
                 currency_code, cost, residual, in_service, life_months, method, asset_account_id, accumulated_account_id,
                 expense_account_id, disposal_account_id, source_entry_id, source_line_number, registered_by, registered_at)
               VALUES ($1,$2,$3,gen_random_uuid(),$4,gen_random_uuid(),'CAD',30000,0,'2026-03-02',3,'straightLine',
                 $5,$6,$7,$8,$9,1,$10,now())`,
              [
                tenant,
                environment,
                a.id,
                ENTITY,
                a.equipment,
                a.accumulated,
                a.expense,
                a.disposal,
                cost,
                owner,
              ],
            ),
            /foreign key/u,
          );
        },
      );

      await t.test(
        'the register and its history refuse update and delete',
        async () => {
          await assert.rejects(
            admin.query(
              'UPDATE platform.fixed_assets SET residual=1 WHERE asset_id=$1',
              [assetA],
            ),
            /fixedAsset.immutable/u,
          );
          await assert.rejects(
            admin.query(
              'DELETE FROM platform.fixed_asset_depreciations WHERE asset_id=$1',
              [assetA],
            ),
            /fixedAsset.immutable/u,
          );
          await assert.rejects(
            as(owner, (client) =>
              client.query('SELECT * FROM platform.fixed_assets'),
            ),
            /permission denied/u,
          );
        },
      );

      const withDifference = async () => {
        const c = await company();
        const difference = randomUUID();
        await admin.query(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
          [
            c.id,
            difference,
            '5100',
            role('purchase_price_variance'),
            'Price difference',
          ],
        );
        return { c, difference };
      };

      await t.test(
        'SUPPLIER-CREDIT-1: depreciation never reaches Price difference',
        async () => {
          const { c, difference } = await withDifference();
          const cost = await newPurchase(c, '2026-03-10', 30_000);
          // An asset cannot even be set up to depreciate there.
          await assert.rejects(
            register(
              c,
              randomUUID(),
              terms(c, cost, { expenseAccountId: difference }),
            ),
            /fixedAsset\.accountRefused/u,
            'depreciation may reach Price difference',
          );
        },
      );

      await t.test(
        'SUPPLIER-CREDIT-1: an opening entry never reaches Price difference',
        async () => {
          const { c, difference } = await withDifference();
          const before = await entryCount(c);
          await assert.rejects(
            admin.query(
              "SELECT north_star_internal.ledger_write_entry($1,$2,'opening',$3,'CAD',$4,$5,NULL)",
              [
                releaseId,
                c.id,
                JSON.stringify({ civil: '2025-12-31' }),
                JSON.stringify([
                  { accountId: difference, side: 'D', amount: 500 },
                  { accountId: c.cash, side: 'C', amount: 500 },
                ]),
                JSON.stringify({
                  operationReceiptId: randomUUID(),
                  entryOrdinal: 1,
                }),
              ],
            ),
            /ledger\.originClaimRequired/u,
            'an opening entry reached Price difference',
          );
          assert.equal(await entryCount(c), before);
          assert.equal(await balance(c, difference), 0);
        },
      );

      await t.test(
        'the canonical schedule matches the posted history',
        async () => {
          const posted = (
            await admin.query<{ amount: string }>(
              'SELECT amount FROM platform.fixed_asset_depreciations WHERE asset_id=$1 AND reversed_at IS NULL ORDER BY period_index',
              [assetA],
            )
          ).rows.map((r) => BigInt(r.amount));
          assert.deepEqual(
            posted,
            depreciationSchedule({
              cost: 100_000n,
              residual: 0n,
              lifeMonths: 3,
              method: 'straightLine',
              inService: '2026-03-15',
            }),
          );
        },
      );
    } finally {
      admin.release();
      await runtime.end();
    }
  });
});
