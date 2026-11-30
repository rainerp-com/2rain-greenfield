// postgres-suite: postgres-commercial
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import { composedApplicationSeed } from '../../packages/domain/src/app/seed.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';

test(
  'X22 company cutover and stock movement completeness',
  { timeout: 600_000 },
  async (t) => {
    await withStockDocuments(
      false,
      async ({ pool, scope, world, ns, table, location, item }) => {
        const db = await pool.connect(),
          writer = await pool.connect();
        const asset = randomUUID(),
          clearing = randomUUID(),
          keys = [scope.t, scope.e, COMPANY];
        const enrol = () =>
          db.query('SELECT north_star_internal.stock_enrol_company($1,$2,$3)', [
            COMPANY,
            asset,
            clearing,
          ]);
        const inTransaction = async (fn: () => Promise<void>) => {
          await db.query('BEGIN');
          try {
            await fn();
          } finally {
            await db.query('ROLLBACK');
          }
        };
        // A retained layout with the same row identity as the generated movement table.
        // Its legacy INSERT has no grant or application-side accounting check.
        const legacy = (client: typeof db) =>
          client.query(
            'INSERT INTO north_star_module.retained_movements VALUES ($1,$2,$3,gen_random_uuid(),current_date)',
            keys,
          );
        try {
          await db.query(
            "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
            keys.slice(0, 2),
          );
          await db.query(
            'SELECT north_star_internal.ledger_provision_company($1)',
            [COMPANY],
          );
          await db.query(
            "SELECT north_star_internal.ledger_set_books_start($1,'2020-01-01')",
            [COMPANY],
          );
          for (const [id, kind] of [
            [asset, 'inventory_asset'],
            [clearing, 'accrued_liability'],
          ])
            await db.query(
              'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,true)',
              [COMPANY, id, kind, 'northstar.ledger:role.' + kind],
            );
          await db.query(
            'CREATE TABLE north_star_module.retained_movements(tenant_id uuid,environment_id uuid,legal_entity_id uuid,record_id uuid,business_period date)',
          );
          await db.query(
            'CREATE CONSTRAINT TRIGGER stock_movement_complete AFTER INSERT ON north_star_module.retained_movements DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.stock_movement_complete()',
          );
          await t.test('enrolment rejects existing movements', () =>
            inTransaction(async () => {
              await legacy(db);
              await assert.rejects(
                enrol(),
                /stockAccounting\.nonEmpty/u,
                'existing stock was enrolled',
              );
            }),
          );
          await t.test('enrolment rejects live net-zero entries', () =>
            inTransaction(async () => {
              const lines = ['D', 'C'].map((side) => ({
                accountId: asset,
                roleId: 'northstar.ledger:role.inventory_asset',
                amount: 100,
                side,
              }));
              await db.query(
                "SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)",
                [
                  randomUUID(),
                  COMPANY,
                  { civil: '2026-01-01' },
                  JSON.stringify(lines),
                  { operationReceiptId: randomUUID(), entryOrdinal: 1 },
                ],
              );
              await assert.rejects(
                enrol(),
                /stockAccounting\.liveEntry/u,
                'a live net-zero journal was stranded',
              );
            }),
          );
          await t.test(
            'cutover waits for a stock writer holding the period row',
            async () => {
              await writer.query('BEGIN');
              try {
                await writer.query(
                  `SELECT FROM ${table(ns + 'entity.inventory_period_lock')} WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3) FOR NO KEY UPDATE`,
                  keys,
                );
                await db.query('BEGIN');
                await db.query("SET LOCAL lock_timeout='200ms'");
                await assert.rejects(
                  enrol(),
                  { code: '55P03' },
                  'cutover crossed the stock writer',
                );
              } finally {
                await db.query('ROLLBACK');
                await writer.query('ROLLBACK');
              }
            },
          );
          await t.test(
            'an older company snapshot cannot write across cutover',
            async () => {
              await writer.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
              try {
                const guard =
                  'SELECT FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)';
                assert.equal((await writer.query(guard, keys)).rowCount, 1);
                await enrol();
                await assert.rejects(
                  writer.query(guard + ' FOR SHARE', keys),
                  { code: '40001' },
                  'a stale company snapshot survived designation',
                );
              } finally {
                await writer.query('ROLLBACK');
              }
            },
          );
          await t.test(
            'a legacy movement without its facts and outcome cannot commit',
            async () => {
              await db.query('BEGIN');
              try {
                await legacy(db);
                await assert.rejects(
                  db.query('COMMIT'),
                  /stockAccounting\.incomplete/u,
                  'an uncovered movement committed',
                );
              } finally {
                await db.query('ROLLBACK');
              }
            },
          );
          const now = new Date().toISOString();
          const command = async (
            kind: 'adjustment' | 'transfer',
            to: string,
          ) => {
            const id = randomUUID();
            await world.create(
              'inventory_transaction',
              {
                actor_id: 'fixture',
                effective_at: now,
                recorded_at: now,
                reason_code: 'SETUP',
                reason_narrative: 'Accounting rails',
                source_id: id,
                source_type: 'inventoryTransaction',
                state: ns + 'option.inventory_transaction_state_draft',
                type: ns + 'option.inventory_transaction_type_' + kind,
              },
              {},
              id,
            );
            await world.create(
              'inventory_transaction_line',
              {
                item_id: item,
                ...(kind === 'transfer' ? { from_location_id: location } : {}),
                to_location_id: to,
                line_number: '1',
                quantity: '1',
                unit_id: 'EA',
              },
              { transaction: id },
            );
            return () =>
              world.invoke('inventory_transaction_post', {
                recordId: id,
                expectedRevision: 1,
              });
          };
          await t.test(
            'an enrolled company refuses a valued adjustment before append',
            async () => {
              const post = await command('adjustment', location);
              await assert.rejects(
                post(),
                /INVENTORY_STOCK_ACCOUNTING_REFUSED/u,
                'a valued adjustment reached the write path',
              );
              assert.equal(
                (
                  await db.query(
                    `SELECT FROM ${table(ns + 'entity.inventory_movement')} WHERE legal_entity_id=$1`,
                    [COMPANY],
                  )
                ).rowCount,
                0,
              );
            },
          );
          const second = composedApplicationSeed('distributor').find(
            (r) =>
              r.operationId === ns + 'operation.location_create' &&
              r.recordId !== location,
          )!;
          assert.equal(
            (
              await world.invoke('location_create', {
                recordId: second.recordId,
                values: second.values,
                relations: {},
              })
            ).outcome,
            'succeeded',
          );
          await db.query(
            "UPDATE platform.inventory_posting_configurations SET negative_stock='allowWithFlag',revision=revision+1 WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)",
            keys,
          );

          await t.test(
            'a transfer with two facts and no outcome rolls back',
            async () => {
              const post = await command('transfer', second.recordId);
              await db.query(
                'CREATE FUNCTION north_star_internal.test_skip_outcome() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$',
              );
              await db.query(
                'CREATE TRIGGER suppress_outcome BEFORE INSERT ON platform.stock_accounting_outcomes FOR EACH ROW EXECUTE FUNCTION north_star_internal.test_skip_outcome()',
              );
              try {
                await assert.rejects(
                  post(),
                  { code: 'INVENTORY_STOCK_ACCOUNTING_INCOMPLETE' },
                  'a transfer committed without its outcome',
                );
                const result = await db.query(
                  'SELECT (SELECT count(*) FROM platform.inventory_legacy_posts) AS posts,(SELECT count(*) FROM platform.stock_accounting_obligations) AS obligations',
                );
                assert.deepEqual(result.rows, [
                  { posts: '0', obligations: '0' },
                ]);
              } finally {
                await db.query(
                  'DROP TRIGGER suppress_outcome ON platform.stock_accounting_outcomes',
                );
              }
            },
          );
          await t.test(
            'a confirmed internal transfer has two facts and one neutral outcome',
            async () => {
              const post = await command('transfer', second.recordId);
              assert.equal((await post()).outcome, 'succeeded');
              assert.equal((await post()).outcome, 'succeeded');
              const result = await db.query(
                `SELECT o.disposition,array_agg(m.effect ORDER BY m.effect) AS effects,sum(m.quantity_delta)=0 AS neutral
          FROM platform.inventory_movement_facts m JOIN platform.stock_accounting_obligations b USING(tenant_id,environment_id,company_id,transaction_id)
          JOIN platform.stock_accounting_outcomes o USING(tenant_id,environment_id,company_id,transaction_id)
          WHERE (m.tenant_id,m.environment_id,m.company_id)=($1,$2,$3) GROUP BY o.transaction_id,o.disposition`,
                keys,
              );
              assert.deepEqual(result.rows, [
                {
                  disposition: 'neutralTransfer',
                  effects: ['transferIn', 'transferOut'],
                  neutral: true,
                },
              ]);
              assert.equal(
                (
                  await db.query(
                    'SELECT FROM platform.ledger_entries WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)',
                    keys,
                  )
                ).rowCount,
                0,
              );
            },
          );
        } finally {
          db.release();
          writer.release();
        }
      },
      false,
      'enrol',
    );
  },
);
