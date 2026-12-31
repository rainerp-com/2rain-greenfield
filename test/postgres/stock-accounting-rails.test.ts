// postgres-suite: postgres-319 (estimate 125 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPANY, type AgentWorld } from '../agent/agent-world.js';
import { composedApplicationSeed } from '../../packages/domain/src/app/seed.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { stockReceipts } from '../helpers/stock-books-fixture.js';

test(
  'X22 company cutover and stock movement completeness',
  { timeout: 600_000 },
  async (t) => {
    await withStockDocuments(
      false,
      async (stockWorld) => {
        const {
          pool,
          scope,
          world,
          field,
          review,
          post,
          runtime,
          manager,
          ns,
          table,
          location,
          item,
          master,
        } = stockWorld;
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
          await db.query(
            'CREATE TABLE north_star_module.retained_reservations(record_id uuid PRIMARY KEY)',
          );
          await db.query(`CREATE TRIGGER reserve_effect AFTER INSERT ON north_star_module.retained_movements
            FOR EACH ROW EXECUTE FUNCTION north_star_internal.reserve_inventory_movement_effect('north_star_module.retained_reservations')`);
          await t.test(
            'cutover requires completeness on every retained movement table',
            () =>
              inTransaction(async () => {
                await db.query(
                  'DROP TRIGGER stock_movement_complete ON north_star_module.retained_movements',
                );
                await legacy(db);
                await assert.rejects(
                  enrol(),
                  /stockAccounting\.unavailable/u,
                  'a retained movement table escaped cutover',
                );
              }),
          );
          await t.test(
            'cutover refuses a disabled retained completeness trigger',
            () =>
              inTransaction(async () => {
                await db.query(
                  'ALTER TABLE north_star_module.retained_movements DISABLE TRIGGER stock_movement_complete',
                );
                await assert.rejects(
                  enrol(),
                  /stockAccounting\.unavailable/u,
                  'a disabled completeness trigger passed cutover',
                );
              }),
          );
          await t.test('enrolment rejects existing movements', () =>
            inTransaction(async () => {
              // A layout still carrying only the accounting constraint is also retained.
              await db.query(
                'DROP TRIGGER reserve_effect ON north_star_module.retained_movements',
              );
              await legacy(db);
              await assert.rejects(
                enrol(),
                /stockAccounting\.nonEmpty/u,
                'existing stock was enrolled',
              );
            }),
          );
          const writeDollar = (creditAsset: boolean) =>
            db.query(
              "SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)",
              [
                randomUUID(),
                COMPANY,
                { civil: '2026-01-01' },
                JSON.stringify([
                  {
                    accountId: asset,
                    roleId: 'northstar.ledger:role.inventory_asset',
                    amount: 100,
                    side: 'D',
                  },
                  {
                    accountId: creditAsset ? asset : clearing,
                    roleId:
                      'northstar.ledger:role.' +
                      (creditAsset ? 'inventory_asset' : 'accrued_liability'),
                    amount: 100,
                    side: 'C',
                  },
                ]),
                { operationReceiptId: randomUUID(), entryOrdinal: 1 },
              ],
            );
          await t.test(
            'enrolment rejects a CAD 1 balance against clearing',
            () =>
              inTransaction(async () => {
                await writeDollar(false);
                await assert.rejects(
                  enrol(),
                  /stockAccounting\.nonEmpty/u,
                  'a CAD 1 balance passed cutover',
                );
              }),
          );
          await t.test('enrolment rejects live net-zero entries', () =>
            inTransaction(async () => {
              await writeDollar(true);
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
          const op = ns + 'operation.inventory_transaction_post';
          const confirm = (record: string, company: string = COMPANY) =>
            review(record, op, company);
          const submit = (
            r: Awaited<ReturnType<typeof confirm>>,
            key = randomUUID(),
          ) => post(r, key, r.grant, op);
          // An enrolled company keeps negative stock refused (INV-BOOKS-RECEIVE): stock the source by a receipt.
          const stocked = await stockReceipts(
            stockWorld,
            await master('party'),
          ).receive([{ quantity: '100', unitCost: '1' }], COMPANY);
          assert.equal(stocked.result.outcome, 'succeeded');
          const { command, addLine } = stockDrafts(world, ns, item, location);
          const principal = await runtime.entry.run(manager, (view) =>
            Promise.resolve(view.principalId),
          );
          const asManager = (fn: () => Promise<void>) =>
            inTransaction(async () => {
              await db.query(
                "SELECT set_config('north_star.principal_id',$1,true)",
                [principal],
              );
              await fn();
            });
          /** What the check before every fresh posting says to it. */
          const asked = async (effect: string) => {
            await db.query('SAVEPOINT asked');
            try {
              await db.query(
                'SELECT north_star_internal.stock_check_fresh($1,$2,$3)',
                [COMPANY, effect, randomUUID()],
              );
              return 'allowed';
            } catch (error) {
              await db.query('ROLLBACK TO asked');
              return (error as Error).message;
            }
          };
          await t.test(
            'an enrolled company refuses a valued adjustment before append',
            async () => {
              // The booking behind it would refuse as well, once the movement is
              // written: that this comes first is asked of the check itself.
              await asManager(async () => {
                assert.match(
                  await asked('adjustment'),
                  /^stockDifference\./u,
                  'a valued adjustment reached the write path',
                );
              });
              const reviewed = await confirm(
                await command('adjustment', location),
              );
              const movementCount = async () =>
                (
                  await db.query(
                    `SELECT FROM ${table(ns + 'entity.inventory_movement')} WHERE legal_entity_id=$1`,
                    [COMPANY],
                  )
                ).rowCount;
              const before = await movementCount();
              await assert.rejects(
                submit(reviewed),
                /INVENTORY_STOCK_ACCOUNTING_REFUSED/u,
                'a valued adjustment reached the write path',
              );
              assert.equal(await movementCount(), before);
            },
          );
          await t.test(
            'goods that leave without a cost of sales account are refused where every writer passes',
            async () => {
              await asManager(async () => {
                const refused = 'stockAccounting.valuedRefused';
                assert.deepEqual(
                  {
                    receipt: await asked('receipt'),
                    transfer: await asked('transfer'),
                    shipment: await asked('shipment'),
                    supplierReturn: await asked('supplierReturn'),
                  },
                  {
                    receipt: 'allowed',
                    transfer: 'allowed',
                    shipment: refused,
                    supplierReturn: refused,
                  },
                );
                // With the account a shipment has where its cost goes.
                await db.query(
                  'INSERT INTO platform.stock_cost_of_sales_accounts VALUES ($1,$2,$3,$4)',
                  [...keys, clearing],
                );
                assert.equal(await asked('shipment'), 'allowed');
                assert.equal(await asked('supplierReturn'), refused);
              });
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

          await t.test(
            'a transfer with two facts and no outcome rolls back',
            async () => {
              const reviewed = await confirm(
                await command('transfer', second.recordId),
              );
              await db.query(
                'CREATE FUNCTION north_star_internal.test_skip_outcome() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$',
              );
              await db.query(
                'CREATE TRIGGER suppress_outcome BEFORE INSERT ON platform.stock_accounting_outcomes FOR EACH ROW EXECUTE FUNCTION north_star_internal.test_skip_outcome()',
              );
              try {
                await assert.rejects(
                  submit(reviewed),
                  { code: 'INVENTORY_STOCK_ACCOUNTING_INCOMPLETE' },
                  'a transfer committed without its outcome',
                );
                const result = await db.query(
                  'SELECT (SELECT count(*) FROM platform.inventory_legacy_posts WHERE transaction_id=$1) AS posts,(SELECT count(*) FROM platform.stock_accounting_obligations WHERE transaction_id=$1) AS obligations',
                  [reviewed.review.input.recordId],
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
              const reviewed = await confirm(
                await command('transfer', second.recordId),
              );
              const key = randomUUID();
              const [first, competing] = await Promise.all([
                submit(reviewed, key),
                submit(reviewed),
              ]);
              const retried = await submit(reviewed, key);
              assert.equal(first.outcome, 'succeeded');
              assert.ok(
                first.trust?.invocationId &&
                  first.trust.changeDocumentId &&
                  first.trust.domainEventId &&
                  first.trust.outboxId,
              );
              for (const result of [competing, retried]) {
                assert.equal(result.outcome, 'succeeded');
                assert.deepEqual(result.trust, first.trust);
              }
              const stored = await db.query(
                `SELECT
                (SELECT count(*)::int FROM platform.inventory_movement_facts WHERE transaction_id=$1) AS facts,
                (SELECT count(*)::int FROM platform.stock_accounting_obligations WHERE transaction_id=$1) AS obligations,
                (SELECT count(*)::int FROM platform.stock_accounting_outcomes WHERE transaction_id=$1) AS outcomes`,
                [reviewed.review.input.recordId],
              );
              assert.deepEqual(stored.rows, [
                { facts: 2, obligations: 1, outcomes: 1 },
              ]);
              const result = await db.query(
                `SELECT o.disposition,array_agg(m.effect ORDER BY m.effect) AS effects,sum(m.quantity_delta)=0 AS neutral
          FROM platform.inventory_movement_facts m JOIN platform.stock_accounting_obligations b USING(tenant_id,environment_id,company_id,transaction_id)
          JOIN platform.stock_accounting_outcomes o USING(tenant_id,environment_id,company_id,transaction_id)
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=($1,$2,$3,$4) GROUP BY o.transaction_id,o.disposition`,
                [...keys, reviewed.review.input.recordId],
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
                    'SELECT FROM platform.ledger_entries WHERE (tenant_id,environment_id,company_id,record_id)=($1,$2,$3,$4)',
                    [...keys, reviewed.review.input.recordId],
                  )
                ).rowCount,
                0,
              );
            },
          );
          await t.test(
            'confirmation refuses a transfer line added at the same header revision',
            async () => {
              const record = await command('transfer', second.recordId);
              const reviewed = await confirm(record);
              assert.deepEqual(reviewed.review.rows, [
                ['1', item, location, second.recordId, '1', 'EA'],
              ]);
              await runtime.entry.run(manager, async (reviewedView) =>
                assert.throws(
                  () =>
                    runtime.operationMediation.issueConfirmationGrant(
                      reviewedView,
                      op,
                      { recordId: record, expectedRevision: 1 },
                    ),
                  /confirmation/i,
                ),
              );
              await addLine(record, 'transfer', second.recordId, '2', '9');
              await assert.rejects(
                submit(reviewed),
                { code: 'INVENTORY_DOCUMENT_REVIEW_CHANGED' },
                'an unreviewed transfer line posted',
              );
              assert.equal(
                (
                  await db.query(
                    'SELECT FROM platform.inventory_movement_facts WHERE transaction_id=$1',
                    [record],
                  )
                ).rowCount,
                0,
              );
            },
          );
          await t.test(
            'a same-key retry refuses the earlier one-unit transfer confirmation',
            async () => {
              const record = await command('transfer', second.recordId);
              const one = await confirm(record);
              await addLine(record, 'transfer', second.recordId, '2', '9');
              const ten = await confirm(record);
              assert.equal(
                one.review.input.expectedRevision,
                ten.review.input.expectedRevision,
              );
              assert.deepEqual(
                one.review.rows.map((row) => row[4]),
                ['1'],
              );
              assert.deepEqual(
                ten.review.rows.map((row) => row[4]),
                ['1', '9'],
              );
              const key = randomUUID();
              const posted = await submit(ten, key);
              assert.equal(posted.outcome, 'succeeded');
              await assert.rejects(
                submit(one, key),
                { code: 'INVENTORY_DOCUMENT_REVIEW_CHANGED' },
                'a one-unit confirmation replayed the ten-unit receipt',
              );
              assert.deepEqual((await submit(ten, key)).trust, posted.trust);
              const otherKey = randomUUID();
              assert.deepEqual(
                (await submit(ten, otherKey)).trust,
                posted.trust,
              );
              await assert.rejects(submit(one, otherKey), {
                code: 'INVENTORY_DOCUMENT_REVIEW_CHANGED',
              });
              const matching = await db.query(
                `SELECT idempotency_key FROM platform.semantic_operation_receipts
                  WHERE idempotency_key=ANY($1::uuid[])
                    AND mutation_result->>'confirmedLineSetDigest' = ($2::jsonb)->>'lineSetDigest'`,
                [[key, otherKey], JSON.stringify(ten.review.input.arguments)],
              );
              assert.equal(matching.rowCount, 2);
            },
          );
          await t.test(
            'deferred completeness matches the signed quantity and stock identity of each fact',
            async () => {
              for (const change of [
                'NEW.quantity_delta := NEW.quantity_delta * 10',
                "NEW.item_id := '10000000-0000-4000-8000-000000000001'",
                "NEW.base_unit_id := 'other'",
                'NEW.location_id := gen_random_uuid()',
              ]) {
                const record = await command('transfer', second.recordId);
                const reviewed = await confirm(record);
                await db.query(
                  `CREATE OR REPLACE FUNCTION north_star_internal.test_change_transfer_fact() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN ${change}; RETURN NEW; END $$`,
                );
                await db.query(
                  'CREATE TRIGGER change_fact BEFORE INSERT ON platform.inventory_movement_facts FOR EACH ROW EXECUTE FUNCTION north_star_internal.test_change_transfer_fact()',
                );
                try {
                  await assert.rejects(
                    submit(reviewed),
                    { code: 'INVENTORY_STOCK_ACCOUNTING_INCOMPLETE' },
                    'a mismatched transfer fact committed',
                  );
                  assert.equal(
                    (
                      await db.query(
                        'SELECT FROM platform.stock_accounting_outcomes WHERE transaction_id=$1',
                        [record],
                      )
                    ).rowCount,
                    0,
                  );
                } finally {
                  await db.query(
                    'DROP TRIGGER change_fact ON platform.inventory_movement_facts',
                  );
                }
              }
            },
          );
          await t.test(
            'a transfer outside the permitted company and an unknown transfer are equally unavailable',
            async () => {
              const record = await command('transfer', second.recordId);
              const beforeRestriction = await confirm(record);
              const allowed = randomUUID();
              assert.equal(
                (
                  await world.invoke('legal_entity_create', {
                    recordId: allowed,
                    relations: {},
                    values: {
                      [field('legal_entity_name')]: 'Permitted company',
                      [field('legal_entity_code')]: 'PERMITTED',
                      [field('legal_entity_is_default')]: false,
                      [field('legal_entity_status')]:
                        ns + 'option.legal_entity_status_active',
                    },
                  })
                ).outcome,
                'succeeded',
              );
              const principal = await runtime.entry.run(
                manager,
                async (view) => view.principalId,
              );
              const changed = await db.query<{ membership_id: string }>(
                'UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND legal_entity_id IS NULL RETURNING membership_id',
                [scope.t, scope.e, principal, allowed],
              );
              assert.ok(changed.rowCount);
              try {
                // LOOK-ONLY-1: a press hears only that the right is missing.
                await assert.rejects(submit(beforeRestriction), {
                  code: 'SEMANTIC_OPERATION_POLICY_DENIED',
                });
                for (const id of [record, randomUUID()]) {
                  await assert.rejects(
                    async () => submit(await confirm(id, allowed)),
                    {
                      code: 'INVENTORY_DOCUMENT_UNAVAILABLE',
                      message: 'Unavailable',
                    },
                  );
                }
              } finally {
                await db.query(
                  'UPDATE platform.current_policy_memberships SET legal_entity_id=NULL WHERE membership_id=ANY($1::uuid[])',
                  [changed.rows.map((r) => r.membership_id)],
                );
              }
            },
          );
          await t.test(
            'a same-key transfer retry survives a later policy epoch',
            async () => {
              const record = await command('transfer', second.recordId);
              const reviewed = await confirm(record);
              const key = randomUUID();
              const posted = await submit(reviewed, key);
              assert.equal(posted.outcome, 'succeeded');
              const bumped = await db.query(
                'UPDATE platform.current_policy_epochs SET policy_version=policy_version+1 WHERE (tenant_id,environment_id)=($1,$2)',
                keys.slice(0, 2),
              );
              assert.equal(bumped.rowCount, 1);
              const retry = await submit(reviewed, key);
              assert.equal(retry.outcome, 'succeeded');
              assert.deepEqual(retry.trust, posted.trust);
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

function stockDrafts(
  world: AgentWorld,
  ns: string,
  item: string,
  location: string,
) {
  const now = new Date().toISOString();
  const addLine = (
    id: string,
    kind: 'adjustment' | 'transfer',
    to: string,
    number: string,
    quantity: string,
  ) =>
    world.create(
      'inventory_transaction_line',
      {
        item_id: item,
        ...(kind === 'transfer' ? { from_location_id: location } : {}),
        to_location_id: to,
        line_number: number,
        quantity,
        unit_id: 'EA',
      },
      { transaction: id },
    );
  const command = async (kind: 'adjustment' | 'transfer', to: string) => {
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
    await addLine(id, kind, to, '1', '1');
    return id;
  };

  return { command, addLine };
}

test(
  'an unenrolled adjustment refuses a line added at the same header revision',
  { timeout: 600_000 },
  async () =>
    withStockDocuments(
      false,
      async ({ world, ns, item, location, review, post, pool }) => {
        const { command, addLine } = stockDrafts(world, ns, item, location);
        const op = ns + 'operation.inventory_transaction_post';
        const record = await command('adjustment', location);
        const one = await review(record, op);
        assert.deepEqual(one.review.rows, [
          ['1', item, '', location, '1', 'EA'],
        ]);
        await addLine(record, 'adjustment', location, '2', '9');
        const ten = await review(record, op);
        assert.equal(
          one.review.input.expectedRevision,
          ten.review.input.expectedRevision,
        );
        assert.deepEqual(
          ten.review.rows.map((row) => row[4]),
          ['1', '9'],
        );
        const key = randomUUID();
        await assert.rejects(
          post(one, key, one.grant, op),
          { code: 'INVENTORY_DOCUMENT_REVIEW_CHANGED' },
          'an unreviewed adjustment line posted',
        );
        assert.equal(
          (
            await pool.query(
              'SELECT FROM platform.semantic_operation_receipts WHERE idempotency_key=$1',
              [key],
            )
          ).rowCount,
          0,
        );
        assert.equal(
          (await post(ten, key, ten.grant, op)).outcome,
          'succeeded',
        );
      },
      false,
      'unmanaged',
    ),
);
