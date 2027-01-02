// postgres-suite: postgres-765 (estimate 10 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const role = (name: string) => 'northstar.ledger:role.' + name;
const day = '2026-02-10';
const instant = day + 'T12:00:00Z';

test('X22 stock-to-ledger admission', async (t) => {
  await withEphemeralPostgres('stock-ledger-gates', async ({ pool }) => {
    const db = await pool.connect();
    const tenant = randomUUID(),
      env = randomUUID(),
      company = randomUUID(),
      released = randomUUID();
    const asset = randomUUID(),
      clearing = randomUUID(),
      cash = randomUUID(),
      receivable = randomUUID();
    const scope = [tenant, env, company];
    const journal = () => ({
      operationReceiptId: randomUUID(),
      entryOrdinal: 1,
    });
    const document = () => ({
      recordId: randomUUID(),
      sourceTypeId: 'example.parts:entity.document',
      sourceHeaderRevision: 1,
      sourceLineSetVersion: 1,
      ruleId: 'example.parts:rule.post',
      ruleVersion: 1,
    });
    const leg = (accountId: string, kind: string, side: 'D' | 'C') => ({
      accountId,
      roleId: role(kind),
      amount: 8000,
      side,
    });
    const lines = [leg(asset, 'inventory_asset', 'D'), leg(cash, 'cash', 'C')];
    const write = (
      kind: string,
      basis: object,
      legs: unknown[] | null,
      provenance: object,
      original: string | null = null,
    ) =>
      db.query<{ entry: string }>(
        'SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,$5,$6,$7,$8) AS entry',
        [
          released,
          company,
          kind,
          basis,
          'CAD',
          legs && JSON.stringify(legs),
          JSON.stringify(provenance),
          original,
        ],
      );
    // Every attempted entry starts in a fresh transaction, including a mutant
    // which unexpectedly writes. It cannot contaminate a sibling assertion.
    const attempt = async <T>(fn: () => Promise<T>) => {
      await db.query('BEGIN');
      try {
        return await fn();
      } finally {
        await db.query('ROLLBACK');
      }
    };
    const plan = (
      direction: string,
      counter: string,
      base = '80.00',
      side = 'debit',
    ) => {
      const item = {
        direction,
        scale: 2,
        entityId: 'example.parts:entity.document',
        side,
        posting: { counterRole: { allowedRoleIds: [role(counter)] } },
      };
      return db.query<{ plan: { legs: unknown[]; disposition: string } }>(
        "SELECT north_star_internal.open_item_post_plan($1,$2,$3,$4,'[]') AS plan",
        [
          JSON.stringify({ item }),
          company,
          randomUUID(),
          JSON.stringify({
            currency: 'CAD',
            day,
            lines: [{ lineId: randomUUID(), role: role(counter), base }],
          }),
        ],
      );
    };
    try {
      await runMigrations(db, await loadMigrations('db/migrations'));
      await db.query(
        "INSERT INTO platform.tenants(id,slug) VALUES ($1,'gates')",
        [tenant],
      );
      await db.query(
        "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'gates')",
        [tenant, env],
      );
      await seedBusinessCalendar(db, { tenantId: tenant, timeZone: 'UTC' });
      await db.query(
        "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
        [tenant, env],
      );
      await db.query(
        'SELECT north_star_internal.ledger_provision_company($1)',
        [company],
      );
      await db.query(
        'SELECT north_star_internal.ledger_set_books_start($1,$2)',
        [company, day],
      );
      for (const [id, code, kind] of [
        [cash, '1000', 'cash'],
        [asset, '1200', 'inventory_asset'],
        [clearing, '2400', 'accrued_liability'],
        [receivable, '1100', 'receivable'],
        [randomUUID(), '2000', 'payable'],
        [randomUUID(), '5000', 'cost_of_sales'],
        [randomUUID(), '6000', 'expense'],
      ] as const)
        await db.query(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
          [company, id, code, role(kind), kind],
        );

      for (const counter of ['inventory_asset', 'cost_of_sales']) {
        await t.test(
          'a payable cannot select ' + counter + ' in the shared plan',
          async () => {
            assert.equal(
              (await plan('payable', 'expense')).rows[0]!.plan.disposition,
              'posted',
            );
            for (const [amount, side] of [
              ['80.00', 'debit'],
              ['80.00', 'credit'],
              ['0', 'debit'],
            ] as const)
              await assert.rejects(
                plan('payable', counter, amount, side),
                /openItemPost\.directStockCounter/u,
                'a payable admitted ' + counter,
              );
          },
        );
      }

      // Record a real unprotected journal and its exact X21 digest, then seed
      // designations as the migration owner. No enrolment operation exists.
      const original = (await write('manual', { civil: day }, lines, journal()))
        .rows[0]!.entry;
      const evidence = document();
      const digest = await attempt(async () => {
        const entry = (await write('posting', { instant }, lines, evidence))
          .rows[0]!.entry;
        return (
          await db.query<{ digest: string }>(
            'SELECT inputs_digest AS digest FROM platform.ledger_entries WHERE entry_id=$1',
            [entry],
          )
        ).rows[0]!.digest;
      });
      await db.query(
        'INSERT INTO platform.ledger_origin_accounts VALUES ($1,$2,$3,$4),($1,$2,$3,$5)',
        [...scope, asset, clearing],
      );

      await t.test(
        'all journal kinds and stored mirrors require an origin on either side',
        async () => {
          for (const kind of [
            'manual',
            'opening',
            'reclass',
            'recognition',
            'repost',
            'posting',
          ]) {
            const provenance =
              kind === 'recognition'
                ? { ...document(), recognizedThrough: day }
                : kind === 'posting'
                  ? document()
                  : journal();
            for (const legs of [
              lines,
              [leg(cash, 'cash', 'D'), leg(clearing, 'accrued_liability', 'C')],
            ]) {
              // OO-1: an opening entry is dated the cut-over day, books start - 1.
              const basis =
                kind === 'opening' ? { civil: '2026-02-09' } : { instant };
              await assert.rejects(
                attempt(() => write(kind, basis, legs, provenance)),
                /ledger\.originClaimRequired/u,
                'unclaimed ' + kind + ' reached a designated account',
              );
            }
          }
          await assert.rejects(
            attempt(() =>
              write(
                'posting',
                { civil: day },
                null,
                { ...document(), reasonCode: 'openItem.void' },
                original,
              ),
            ),
            /ledger\.originClaimRequired/u,
            'a stored mirror reached a designated account',
          );
        },
      );
      await t.test(
        'receivable counters require a claim even on a released posting route',
        async () => {
          for (const [name, account] of [
            ['inventory_asset', asset],
            ['accrued_liability', clearing],
          ] as const) {
            for (const side of ['credit', 'debit']) {
              const { legs } = (await plan('receivable', name, '80.00', side))
                .rows[0]!.plan;
              assert.deepEqual(
                legs.map((l) => (l as { accountId: string }).accountId).sort(),
                [account, receivable].sort(),
              );
              await assert.rejects(
                attempt(() =>
                  write('posting', { civil: day }, legs, {
                    ...document(),
                    reasonCode: 'openItem.issue',
                  }),
                ),
                /ledger\.originClaimRequired/u,
                'a receivable counter reached a designated account',
              );
            }
          }
        },
      );
      await t.test(
        'a stock reason code cannot stand in for an origin claim',
        async () => {
          await assert.rejects(
            attempt(() =>
              write('manual', { civil: day }, lines, {
                ...journal(),
                reasonCode: 'stock.receipt',
              }),
            ),
            /ledger\.originClaimRequired/u,
            'a reason code authorized an unclaimed journal',
          );
        },
      );
      await t.test(
        'a matching origin from an earlier transaction cannot authorize this writer',
        async () => {
          // Model a future obligation projection inside this rolled-back test
          // transaction only. The production view has no rows and no issuer.
          const prior = (
            await db.query<{ xid: string }>(
              'SELECT pg_current_xact_id()::text AS xid',
            )
          ).rows[0]!.xid;
          const withClaim = (xid: string | null, planDigest: string) =>
            attempt(async () => {
              await db.query(
                'CREATE TABLE north_star_internal.fixture_origin (LIKE north_star_internal.ledger_claimed_origins)',
              );
              await db.query(
                'INSERT INTO north_star_internal.fixture_origin VALUES ($1,$2,$3,$4,coalesce($5::xid8,pg_current_xact_id()),NULL,$6)',
                [...scope, released, xid, planDigest],
              );
              await db.query(
                'CREATE OR REPLACE VIEW north_star_internal.ledger_claimed_origins AS SELECT * FROM north_star_internal.fixture_origin',
              );
              return write('posting', { instant }, lines, evidence);
            });
          await assert.rejects(
            withClaim(prior, digest),
            /ledger\.originClaimRequired/u,
            'the writer accepted a prior transaction claim',
          );
          await assert.rejects(
            withClaim(null, '0'.repeat(64)),
            /ledger\.originClaimRequired/u,
            'the writer accepted a claim for different legs',
          );
          assert.equal((await withClaim(null, digest)).rowCount, 1);
        },
      );
      assert.deepEqual(
        (
          await db.query(
            'SELECT entry_id FROM platform.ledger_entries WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)',
            scope,
          )
        ).rows,
        [{ entry_id: original }],
      );
    } finally {
      db.release();
    }
  });
});
