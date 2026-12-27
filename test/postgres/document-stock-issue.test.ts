// postgres-suite: postgres-406 (estimate 306 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import test from 'node:test';
import { escapeIdentifier } from 'pg';
import {
  documentStockBinding,
  readDocumentStock,
} from '../../packages/postgres-provider/src/document-stock.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  canonical,
  q,
  salesOrder,
  ship,
  purchaseOrder,
  onHand as postedQuantity,
} from '../agent/arrange.js';
import { actualReceiptBooks } from '../helpers/actual-receipt-books.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { inventoryValueReader } from '../helpers/inventory-value-reader.js';
import { onPoolOfOne } from '../helpers/pool-of-one.js';

test(
  'a reviewed declared stock issue is one terminal effect',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      false,
      async ({
        f,
        runtime,
        world,
        manager,
        field,
        ns,
        scope,
        pool,
        location,
        createHeader,
        cost,
        draft,
        review,
        post,
        lineTable,
        link,
      }) => {
        const counts = async () =>
          (
            await pool.query(
              `SELECT
        (SELECT count(*)::int FROM platform.inventory_movement_facts) AS facts,
        (SELECT count(*)::int FROM platform.inventory_document_grants WHERE consumed_at IS NOT NULL) AS posts,
        (SELECT count(*)::int FROM platform.record_creation_occurrences WHERE action_id=$1 AND kind='transitioned') AS moves`,
              [f.operation.operationId],
            )
          ).rows[0];
        const d = await draft('2', undefined, true),
          ready = await review(d.id),
          key = randomUUID();
        await t.test(
          'a missing signed approval cannot issue stock',
          async () => {
            await assert.rejects(
              post(ready, key, null),
              /confirmation grant/i,
              'missing human approval posted',
            );
            assert.deepEqual(await counts(), {
              facts: 0,
              posts: 0,
              moves: 0,
            });
          },
        );
        await t.test(
          'two competing keys and a lost response have one effect',
          async () => {
            const pair = await Promise.allSettled([
              post(ready, key),
              post(ready),
            ]);
            const results = pair.flatMap((r) =>
              r.status === 'fulfilled' ? [r.value] : [],
            );
            assert.equal(
              results.length,
              2,
              'both competing keys must return the committed issue',
            );
            const first = results[0]!,
              second = results[1]!;
            assert.equal(first.outcome, 'succeeded');
            assert.deepEqual(
              second.trust,
              first.trust,
              'raced posts must share trust',
            );
            assert.deepEqual(
              (await post(ready, key)).trust,
              first.trust,
              'retry must share trust',
            );
            assert.deepEqual(
              await counts(),
              { facts: 1, posts: 1, moves: 1 },
              'one terminal issue and one occurrence',
            );
            const {
              rows: [fact],
            } = await pool.query(
              'SELECT * FROM platform.inventory_movement_facts',
            );
            assert.equal(fact?.quantity_delta, '-2.000000000000000000');
            assert.equal(fact?.cost_object_record_id, d.id);
            assert.equal(fact?.source_line_id, d.line);
            const movement = f.storage.entities.find((e) => e.factStorage)!;
            const columns = movement.factStorage!.fieldColumns;
            const ledger = await pool.query(
              `SELECT count(*)::int AS n, sum(${escapeIdentifier(columns.quantityDelta!)})::text AS delta
                FROM north_star_module.${escapeIdentifier(movement.physicalTableName)} WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND ${escapeIdentifier(columns.sourceType)}=$4`,
              [scope.t, scope.e, COMPANY, 'documentStock'],
            );
            assert.deepEqual(
              ledger.rows,
              [{ n: 1, delta: '-2.000000000000000000' }],
              'a raced issue and retry must subtract stock exactly once',
            );

            assert.equal(fact?.source_record_id, d.id);
            assert.equal(fact?.effect, 'issue');
            assert.equal(fact?.disposition, 'quantityOnly');
            assert.equal(
              first.readBack?.values[f.block.state.field],
              f.block.state.to,
            );
          },
        );
        await t.test(
          'the terminal source key survives a new operation and revision',
          async () => {
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await assert.rejects(
                client.query(`INSERT INTO platform.inventory_document_grants
            SELECT (jsonb_populate_record(NULL::platform.inventory_document_grants,to_jsonb(a)||jsonb_build_object(
            'grant_id',gen_random_uuid(),'invocation_id',gen_random_uuid(),'transaction_id',gen_random_uuid(),
            'source_revision',source_revision+1,'operation_id',operation_id||'_second'))).* FROM platform.inventory_document_grants a WHERE consumed_at IS NOT NULL`),
                {
                  code: '23505',
                  constraint: 'inventory_document_terminal_source',
                },
                'a terminal source was claimed twice',
              );
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          },
        );
        await t.test(
          'the kernel locks only the matching grant and cannot spend it twice',
          async () => {
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              const a = (
                await client.query(
                  'SELECT * FROM platform.inventory_document_grants WHERE consumed_at IS NOT NULL',
                )
              ).rows[0]!;
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true),set_config('north_star.creation_action',$4,true)",
                [scope.t, scope.e, a.principal_id, a.operation_id],
              );
              await client.query('SAVEPOINT absent');
              await assert.rejects(
                client.query(
                  'SELECT platform.inventory_lock_document_grant($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
                  [
                    randomUUID(),
                    a.release_id,
                    a.fence,
                    a.operation_id,
                    COMPANY,
                    a.source_entity_id,
                    a.source_record_id,
                    a.source_revision,
                    a.line_digest,
                    a.channel,
                    a.human_id,
                  ],
                ),
                /inventory.documentApprovalRequired/u,
                'a missing durable grant was accepted',
              );
              await client.query('ROLLBACK TO SAVEPOINT absent');
              await assert.rejects(
                client.query(
                  "SELECT platform.inventory_finish_document($1,$2,$3,'[]')",
                  [a.grant_id, randomUUID(), randomUUID()],
                ),
                /inventory.documentApprovalRequired/u,
                'spent grant was consumed again',
              );
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          },
        );
        const fresh = await draft('11');
        const changeLink = async (relation: string, id: string) => {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query("SET LOCAL session_replication_role='replica'");
            await client.query(
              `UPDATE ${lineTable} SET ${link(relation)}=$1 WHERE record_id=$2`,
              [id, fresh.line],
            );
            await client.query('COMMIT');
          } finally {
            client.release();
          }
        };
        await t.test(
          'a foreign cost object and an unknown object have identical refusals',
          async () => {
            const other = randomUUID();
            assert.equal(
              (
                await world.invoke('legal_entity_create', {
                  recordId: other,
                  relations: {},
                  values: {
                    [field('legal_entity_name')]: 'Other company',
                    [field('legal_entity_code')]: 'OTHER',
                    [field('legal_entity_is_default')]: false,
                    [field('legal_entity_status')]:
                      ns + 'option.legal_entity_status_active',
                  },
                })
              ).outcome,
              'succeeded',
            );
            const foreign = await createHeader(other);
            try {
              for (const id of [foreign, randomUUID()]) {
                await changeLink(f.block.roles.costObject, id);
                await runtime.entry.run(manager, async (view) => {
                  const definition = parsePinnedOperationCatalog(
                    view.projections.operation.payload,
                  ).find((op) => op.operationId === f.operation.operationId)!;
                  assert.ok('documentPosting' in definition);
                  const client = await pool.connect();
                  try {
                    await client.query('BEGIN');
                    await assert.rejects(
                      readDocumentStock(
                        client,
                        trustedContextForRequestRuntimeView(view),
                        documentStockBinding(f.storage, definition),
                        COMPANY,
                        fresh.id,
                        true,
                      ),
                      { code: 'INVENTORY_DOCUMENT_UNAVAILABLE' },
                      'locked cost object escaped its stored company',
                    );
                  } finally {
                    await client.query('ROLLBACK');
                    client.release();
                  }
                });
                await assert.rejects(
                  review(fresh.id),
                  {
                    code: 'INVENTORY_DOCUMENT_UNAVAILABLE',
                    message: 'Unavailable',
                    details: {},
                  },
                  'foreign and unknown cost objects must be unavailable',
                );
              }
            } finally {
              await changeLink(f.block.roles.costObject, cost);
            }
          },
        );
        await t.test(
          'an inaccessible location is indistinguishable from an absent one',
          async () => {
            const locationRole = randomUUID(),
              membership = randomUUID(),
              other = randomUUID();
            const principal = (
              await pool.query(
                'SELECT principal_id FROM platform.inventory_document_grants WHERE consumed_at IS NOT NULL LIMIT 1',
              )
            ).rows[0].principal_id;
            await pool.query(
              "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'document_location_reader')",
              [scope.t, scope.e, locationRole],
            );
            await pool.query(
              'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,$5)',
              [
                scope.t,
                scope.e,
                locationRole,
                ns + 'permission.location_read',
                ns + 'entity.location',
              ],
            );
            await pool.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,$3,$4,$5,$6)',
              [scope.t, scope.e, membership, principal, locationRole, other],
            );
            const perms = await pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
          WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL AND role_id<>$4 RETURNING role_id`,
              [scope.t, scope.e, ns + 'permission.location_read', locationRole],
            );
            assert.ok(perms.rowCount);
            try {
              await assert.rejects(
                review(fresh.id),
                {
                  code: 'INVENTORY_DOCUMENT_UNAVAILABLE',
                  message: 'Unavailable',
                  details: {},
                },
                'unreadable location was revealed',
              );
              await changeLink(f.block.roles.location, randomUUID());
              await assert.rejects(review(fresh.id), {
                code: 'INVENTORY_DOCUMENT_UNAVAILABLE',
                message: 'Unavailable',
                details: {},
              });
              await changeLink(f.block.roles.location, location);
              await pool.query(
                'UPDATE platform.current_policy_memberships SET legal_entity_id=$1 WHERE membership_id=$2',
                [COMPANY, membership],
              );
              assert.ok(
                await review(fresh.id),
                'the shared location is readable in the stored company',
              );
            } finally {
              await changeLink(f.block.roles.location, location);
              await pool.query(
                `UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND role_id=ANY($4::uuid[])`,
                [
                  scope.t,
                  scope.e,
                  ns + 'permission.location_read',
                  perms.rows.map((r) => r.role_id),
                ],
              );
            }
          },
        );
        await t.test(
          'a fact write collision rolls back stock and approval',
          async () => {
            const before = await counts();
            const small = await draft('1', {
                quantity: '0.5',
                cost: await createHeader(),
              }),
              signed = await review(small.id);
            await pool.query(`CREATE FUNCTION public.fail_issue_fact() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE unique_violation; END $$;
          CREATE TRIGGER fail_issue_fact BEFORE INSERT ON platform.inventory_movement_facts FOR EACH ROW WHEN (NEW.quantity_delta=-0.5) EXECUTE FUNCTION public.fail_issue_fact()`);
            try {
              await assert.rejects(post(signed));
              assert.deepEqual(
                await counts(),
                before,
                'a failed fact write leaked stock',
              );
            } finally {
              await pool.query(
                'DROP TRIGGER fail_issue_fact ON platform.inventory_movement_facts',
              );
            }
            assert.equal(
              (await post(signed)).outcome,
              'succeeded',
              'failed issue spent its approval',
            );
            const facts = await pool.query(
              'SELECT source_line_id, cost_object_record_id, trim_scale(quantity_delta)::text AS quantity FROM platform.inventory_movement_facts WHERE source_record_id=$1 ORDER BY source_line_id',
              [small.id],
            );
            assert.deepEqual(
              facts.rows,
              small.rows
                .map((row) => ({
                  source_line_id: row.id,
                  cost_object_record_id: row.cost,
                  quantity: '-' + row.quantity,
                }))
                .sort((a, b) =>
                  a.source_line_id.localeCompare(b.source_line_id),
                ),
            );
          },
        );
        await t.test(
          'a missing fact refuses stored and natural replay',
          async () => {
            // Disabling triggers here simulates a damaged store, including
            // the inverse case where a receipt and fact outlive their movement.
            const damaged = await pool.query(
              'SELECT movement_id FROM platform.inventory_movement_facts WHERE source_record_id=$1',
              [d.id],
            );
            const movement = f.storage.entities.find((e) => e.factStorage)!;
            const setArchived = async (value: string | null) => {
              const writer = await pool.connect();
              try {
                await writer.query('BEGIN');
                await writer.query(
                  "SET LOCAL session_replication_role='replica'",
                );
                await writer.query(
                  `UPDATE north_star_module.${escapeIdentifier(movement.physicalTableName)} SET archived_at=$1 WHERE record_id=$2`,
                  [value, damaged.rows[0]!.movement_id],
                );
                await writer.query('COMMIT');
              } finally {
                writer.release();
              }
            };
            await setArchived(new Date().toISOString());
            try {
              await assert.rejects(
                post(ready, key),
                { code: 'INVENTORY_DOCUMENT_FACT_INCOMPLETE' },
                'replay returned without its movement fact',
              );
            } finally {
              await setArchived(null);
            }
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SET LOCAL session_replication_role='replica'",
              );
              await client.query(
                'DELETE FROM platform.inventory_movement_facts WHERE source_record_id=$1',
                [d.id],
              );
              await client.query('COMMIT');
            } finally {
              client.release();
            }
            for (const retry of [key, randomUUID()])
              await assert.rejects(
                post(ready, retry),
                { code: 'INVENTORY_DOCUMENT_FACT_INCOMPLETE' },
                'replay returned without its movement fact',
              );
          },
        );
        await t.test(
          'negative stock rolls the entire document back',
          async () => {
            const before = await counts();
            const signed = await review(fresh.id);
            await assert.rejects(
              post(signed),
              { code: 'INVENTORY_STOCK_NEGATIVE' },
              'an uncovered issue committed',
            );
            assert.deepEqual(await counts(), before);
          },
        );
      },
    ),
);

test(
  'a declared unpriced receive adds five units once without a prior issue',
  { timeout: 600_000 },
  async () =>
    withStockDocuments(
      false,
      async ({
        f,
        runtime,
        manager,
        world,
        ns,
        scope,
        pool,
        item,
        location,
        cost,
        draft,
        review,
        post,
        table,
        link,
      }) => {
        const source = await draft('5');
        const ready = await review(source.id);
        assert.match(
          ready.review.summary,
          /^Receive stock without a cost effective /u,
          'the review did not describe a fresh unpriced receipt',
        );
        assert.deepEqual(ready.review.rows, [
          // UI-GAPS-1: the review names its records, never their ids.
          [
            'Field notebook (OFF-100)',
            'Calgary warehouse (CAL-WH)',
            '5',
            'EA',
            'a record with no title',
          ],
        ]);
        const movement = f.storage.entities.find((e) => e.factStorage)!;
        const columns = movement.factStorage!.fieldColumns;
        const qi = escapeIdentifier;
        const movements = () =>
          pool.query(
            `SELECT record_id, ${qi(columns.sourceType)} AS source,
             ${qi(columns.postingRole)} AS role,
             trim_scale(${qi(columns.quantityDelta!)})::text AS delta,
             ${link(ns + 'relation.inventory_movement_transaction_line')} AS companion_line
           FROM ${table(movement.entityId)}
           WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3`,
            [scope.t, scope.e, COMPANY],
          );
        const key = randomUUID();
        await assert.rejects(
          post(ready, key, null),
          /confirmation grant/i,
          'a receipt posted without a human decision',
        );
        assert.equal((await movements()).rowCount, 0);
        const first = await post(ready, key).catch((cause: unknown) => {
          throw new Error(
            'the declared receipt did not post five unpriced units',
            { cause },
          );
        });
        assert.equal(
          first.outcome,
          'succeeded',
          'the declared receipt did not post five unpriced units',
        );
        assert.equal(
          first.readBack?.values[f.block.state.field],
          f.block.state.to,
        );
        assert.ok(first.trust?.invocationId);
        for (const retry of [key, randomUUID()]) {
          const again = await post(ready, retry);
          assert.equal(again.outcome, 'succeeded');
          assert.deepEqual(
            again.trust,
            first.trust,
            'replay consumed a second grant',
          );
        }
        const ledger = await movements();
        assert.deepEqual(
          ledger.rows.map(({ source, role, delta }) => [source, role, delta]),
          [
            [
              'documentStock',
              ns + 'option.inventory_posting_role_receive',
              '5',
            ],
          ],
          'the declared receipt did not increase stock exactly once',
        );
        const { record_id: movementId, companion_line: companionLine } =
          ledger.rows[0]!;
        const facts = await pool.query(
          `SELECT movement_id, effect, disposition, source_entity_id, source_record_id, source_line_entity_id, source_line_id,
             cost_object_record_id, item_id, location_id, base_unit_id, trim_scale(quantity_delta)::text AS delta,
             reversal_of_movement_id, basis_digest
           FROM platform.inventory_movement_facts
           WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3`,
          [scope.t, scope.e, COMPANY],
        );
        assert.deepEqual(
          facts.rows,
          [
            {
              movement_id: movementId,
              effect: 'receive',
              disposition: 'quantityOnly',
              source_entity_id: f.block.header.entity,
              source_record_id: source.id,
              source_line_entity_id: f.block.header.entity + '_line',
              source_line_id: source.line,
              cost_object_record_id: cost,
              item_id: item,
              location_id: location,
              base_unit_id: 'EA',
              delta: '5',
              reversal_of_movement_id: null,
              basis_digest: null,
            },
          ],
          'a fresh receipt lost its typed origin or asserted a reversal or cost',
        );
        assert.equal(
          (
            await pool.query(
              'SELECT 1 FROM platform.inventory_cost_components WHERE movement_id=$1',
              [movementId],
            )
          ).rowCount,
          0,
        );
        assert.deepEqual(
          (
            await pool.query(
              'SELECT invocation_id FROM platform.inventory_document_grants WHERE consumed_at IS NOT NULL',
            )
          ).rows,
          [{ invocation_id: first.trust.invocationId }],
        );
        // Recheck the recorded proof without mutating historical facts. Removing
        // just the direction or adding a cost to the same facts must fail.
        const checked = await pool.query(
          `SELECT north_star_internal.inventory_reviewed_movements(g,g.transaction_id,jsonb_build_array(to_jsonb(m))) AS original,
            north_star_internal.inventory_reviewed_movements(
              jsonb_populate_record(g,jsonb_build_object('reviewed',g.reviewed-'effect')),
              g.transaction_id,jsonb_build_array(to_jsonb(m))) AS missing_direction,
            north_star_internal.inventory_reviewed_movements(g,g.transaction_id,
              jsonb_build_array(to_jsonb(m)||'{"cost_plan":{}}'::jsonb)) AS invented_cost
            FROM platform.inventory_document_grants g
            JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
            WHERE m.movement_id=$1`,
          [movementId],
        );
        assert.equal(checked.rowCount, 1);
        assert.equal(checked.rows[0].original, true);
        assert.equal(
          checked.rows[0].missing_direction,
          false,
          'a fresh receipt did not require a reviewed direction',
        );
        assert.equal(
          checked.rows[0].invented_cost,
          false,
          'a fresh unpriced receipt admitted a cost plan',
        );
        await assert.rejects(
          pool.query(
            'UPDATE platform.inventory_movement_facts SET quantity_delta=6 WHERE movement_id=$1',
            [movementId],
          ),
          /inventory.documentImmutable/u,
        );
        // The scoped aggregate is also the reconciliation anchor.
        const checkQuantity = async (expected: string) => {
          const horizon = new Date().toISOString();
          const onHand = await runtime.entry.run(manager, (view) =>
            runtime.queryGateway.invokeAggregate(view, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: q('inventory_movement_on_hand'),
              arguments: {
                [ns + 'parameter.on_hand_at_time']: horizon,
                [ns + 'parameter.on_hand_recorded_at_horizon']: horizon,
                [ns + 'parameter.on_hand_legal_entity_id']: COMPANY,
                [ns + 'parameter.on_hand_item_id']: item,
                [ns + 'parameter.on_hand_location_id']: location,
              },
            }),
          );
          assert.equal(canonical(String(onHand.value.value)), expected);
        };
        await checkQuantity('5');
        const value = await runtime.entry.run(manager, async (view) => {
          const query = registeredSemanticQueryFromPinnedView(
            view,
            q('inventory_value_get'),
          )!;
          return runtime.queryGateway.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: query.queryId,
            arguments: {
              recordId: item,
              includeArchived: false,
              [query.legalEntityScope!.operand.parameterId]: COMPANY,
            },
          });
        });
        const figures = value.records[0]!.values;
        assert.equal(figures[ns + 'metric.on_hand'], '5');
        assert.equal(
          figures[ns + 'metric.unvalued_quantity'],
          '5',
          'fresh stock acquired an invented value',
        );
        assert.equal(figures[ns + 'metric.average_cost'], null);
        // Exercise the ordinary reservation, shipment and purchase arms too.
        // With no opening stock this shipment can only use the declared inflow.
        const party = randomUUID();
        assert.equal(
          (
            await world.invoke('party_create', {
              recordId: party,
              values: {
                [ns + 'field.party_number']: 'P-X9',
                [ns + 'field.party_name']: 'Trading partner',
              },
              relations: {},
            })
          ).outcome,
          'succeeded',
        );
        for (const kind of ['customer', 'supplier']) {
          assert.equal(
            (
              await world.invoke('party_role_create', {
                recordId: randomUUID(),
                values: {
                  [ns + 'field.party_role_kind']: ns + 'option.' + kind,
                  [ns + 'field.party_role_status']: ns + 'option.active',
                },
                relations: { [ns + 'relation.party_role_party']: party },
              })
            ).outcome,
            'succeeded',
          );
        }
        const sale = await salesOrder(world, party, [
          { item, quantity: '3', price: '10' },
        ]);
        await ship(world, sale, item, '3', location);
        assert.equal(
          await postedQuantity(world, item, location),
          2,
          'shipment did not use the declared inflow',
        );
        const po = await purchaseOrder(
          world,
          party,
          [{ item, quantity: '1', price: '3' }],
          true,
          location,
        );
        const receipt = await world.create(
          'goods_receipt',
          {
            state: ns + 'option.goods_receipt_state_draft',
            kind: ns + 'option.goods_receipt_kind_initial',
            effective_at: new Date().toISOString(),
            location_id: location,
            reason_code: 'RECEIVE',
            reason_narrative: 'Separate order received in full',
          },
          { order: po.recordId },
        );
        await world.create(
          'goods_receipt_line',
          {
            line_number: '1',
            item_id: item,
            quantity: '1',
            unit_id: 'EA',
            cost_status: ns + 'option.goods_receipt_line_cost_status_absent',
            unit_cost: null,
            currency: null,
          },
          { receipt: receipt.recordId, order_line: po.lines[0]! },
        );
        const current = await world.read('goods_receipt', receipt.recordId);
        assert.equal(
          (
            await onPoolOfOne('receiving goods', () =>
              world.invoke('goods_receipt_post', {
                recordId: receipt.recordId,
                expectedRevision: current.revision,
              }),
            )
          ).outcome,
          'succeeded',
        );
        assert.equal(await postedQuantity(world, item, location), 3);
        // Each posting supersedes the previous aggregate generation.
        await checkQuantity('3');
        // Require the reconciler to have examined this very companion line.
        const url = new URL(world.databaseUrl);
        url.username = 'north_star_runtime';
        const { stdout } = await promisify(execFile)(
          process.execPath,
          [
            '--import',
            'tsx',
            'scripts/reconcile-inventory.ts',
            scope.t,
            scope.e,
            runtime.identity.principalId,
            COMPANY,
          ],
          { env: { ...process.env, DATABASE_URL: url.href } },
        );
        const report = JSON.parse(stdout.trim().split('\n').at(-1)!) as {
          outcome: string;
          arms: { armId: string; subjectIds: string[] }[];
          balances: { consistentSubjectIds: string[] };
          integrity: { consistentSubjectIds: string[] };
        };
        assert.equal(report.outcome, 'consistent');
        assert.ok(
          report.arms
            .find((a) => a.armId === 'sourceDocuments')
            ?.subjectIds.includes(companionLine),
        );
        assert.ok(report.balances.consistentSubjectIds.includes(companionLine));
        assert.ok(
          report.integrity.consistentSubjectIds.includes(companionLine),
        );
      },
      false,
      false,
      'receive',
    ),
);

function actualReceiptScenario(enrolled: boolean) {
  return async () =>
    withStockDocuments(
      false,
      async ({
        f,
        world,
        pool,
        ns,
        scope,
        item,
        location,
        field,
        review,
        post,
        runtime,
      }) => {
        const draft = async (
          { name, block }: Pick<typeof f, 'name' | 'block'>,
          quantity: string,
          unitCost = '4',
        ) => {
          const id = randomUUID();
          const line = randomUUID();
          const now = new Date().toISOString();
          const create = await world.invoke(name + '_create', {
            recordId: id,
            legalEntityId: COMPANY,
            relations: {},
            values: {
              [field(name + '_kind')]: ns + 'option.' + name + '_kind_manual',
              [field(name + '_currency')]: 'CAD',
              [field(name + '_date')]: now.slice(0, 10),
              [block.roles.effectiveAt]: now,
            },
          });
          assert.equal(create.outcome, 'succeeded');
          const add = await world.invoke(name + '_line_create', {
            recordId: line,
            legalEntityId: COMPANY,
            values: {
              [field(name + '_line_number')]: '1',
              [field(name + '_line_side')]:
                ns + 'option.' + name + '_line_side_debit',
              [block.roles.quantity]: quantity,
              [block.roles.unit]: 'EA',
              ...(block.roles.unitCost && { [block.roles.unitCost]: unitCost }),
            },
            relations: {
              [block.lines.relation]: id,
              [block.roles.item]: item,
              [block.roles.location]: location,
              [block.roles.costObject]: id,
            },
          });
          assert.equal(add.outcome, 'succeeded');
          const ready = await world.invoke(name + '_ready', {
            recordId: id,
            expectedRevision: 1,
          });
          assert.equal(ready.outcome, 'succeeded');
          return { id, line };
        };
        const source = await draft(f, '5');
        const books = enrolled
          ? await actualReceiptBooks(pool, scope)
          : undefined;
        if (books) {
          await assert.rejects(
            review(source.id),
            { code: 'INVENTORY_STOCK_ACTION_NOT_ENABLED' },
            'receipt review bypassed route setup',
          );
          await books.enable(f.operation.operationId);
        }
        const ready = await review(source.id);
        if (books) {
          assert.match(
            ready.review.summary,
            /Debit inventory and credit the accrued liability for goods received but not yet billed\. This creates no supplier bill\. Closed books or inactive accounts hold the journal\./u,
            'receipt review omitted the inventory debit and clearing credit',
          );
          assert.doesNotMatch(ready.review.summary, /cost of sales/iu);
        } else {
          assert.doesNotMatch(
            ready.review.summary,
            /Debit inventory|accrued liability/u,
          );
        }
        assert.match(
          ready.review.summary,
          /^Receive stock at actual cost effective /u,
          'the priced receipt did not disclose its cost basis',
        );
        assert.deepEqual(ready.review.columns.slice(-4), [
          'Unit cost',
          'Coverage',
          'Frozen value',
          'Uncovered quantity',
        ]);
        assert.deepEqual(
          ready.review.rows,
          [
            [
              'Field notebook (OFF-100)',
              'Calgary warehouse (CAL-WH)',
              '5',
              'EA',
              'a record with no title',
              'CAD 4',
              'complete',
              'CAD 20.00',
              '0/1',
            ],
          ],
          'receipt review omitted the actual price or frozen value',
        );
        const key = randomUUID();
        await assert.rejects(post(ready, key, null), /confirmation grant/i);
        assert.equal(await postedQuantity(world, item, location), 0);
        const first = await post(ready, key);
        assert.equal(
          first.outcome,
          'succeeded',
          'the confirmed priced receipt did not post',
        );
        assert.ok(first.trust?.invocationId);
        assert.equal(
          first.readBack?.values[f.block.state.field],
          f.block.state.to,
        );
        for (const retry of [key, randomUUID()]) {
          const replay = await post(ready, retry);
          assert.equal(replay.outcome, 'succeeded');
          assert.deepEqual(
            replay.trust,
            first.trust,
            'receipt replay consumed a second approval',
          );
        }
        assert.equal(
          await postedQuantity(world, item, location),
          5,
          'priced stock was not received exactly once',
        );
        const facts = await pool.query(
          `SELECT m.effect,m.disposition,m.source_record_id,m.source_line_id,m.item_id,m.location_id,m.base_unit_id,
              trim_scale(m.quantity_delta)::text AS delta, m.unvalued_quantity_delta AS uncovered,
              m.basis_digest=g.reviewed->>'costDigest' AS confirmed,
              g.reviewed#>>'{lines,0,unitCost}' AS reviewed_cost,
              g.reviewed#>>'{lines,0,currency}' AS reviewed_currency,
              c.currency,c.minor_scale,c.minor_delta::text,c.unit_cost,c.covered_quantity_delta,c.value_delta
            FROM platform.inventory_movement_facts m
            JOIN platform.inventory_document_grants g USING(tenant_id,environment_id,company_id,transaction_id)
            LEFT JOIN platform.inventory_cost_components c USING(tenant_id,environment_id,company_id,movement_id)
            WHERE (m.tenant_id,m.environment_id,m.company_id)=($1,$2,$3)`,
          [scope.t, scope.e, COMPANY],
        );
        assert.deepEqual(
          facts.rows,
          [
            {
              effect: 'receive',
              disposition: 'complete',
              source_record_id: source.id,
              source_line_id: source.line,
              item_id: item,
              location_id: location,
              base_unit_id: 'EA',
              delta: '5',
              uncovered: { n: '0', d: '1' },
              confirmed: true,
              reviewed_cost: '4',
              reviewed_currency: 'CAD',
              currency: 'CAD',
              minor_scale: 2,
              minor_delta: '2000',
              unit_cost: { n: '4', d: '1' },
              covered_quantity_delta: { n: '5', d: '1' },
              value_delta: { n: '20', d: '1' },
            },
          ],
          'the stored receipt did not freeze the reviewed quantity and actual cost',
        );
        const read = await world.read(f.name, source.id);
        assert.ok(
          read.postingFacts && read.postingFacts.length === 1,
          'priced receipt did not expose its confirmed value',
        );
        assert.deepEqual(read.postingFacts, first.readBack?.postingFacts);

        // OWNER-DISTRIBUTION-1: the Inventory value page. The release also has
        // a valued issue; its reads never vouch for the cost of this receipt.
        const costs = inventoryValueReader({ runtime, pool, ns, item });
        assert.deepEqual(
          await costs.shown(),
          ['CAD 20.00', 'CAD 4', '0'],
          'inventory value lost the cost of the posted receipt',
        );
        await costs.without(f.name + '_read', async () =>
          assert.deepEqual(
            await costs.shown(),
            ['0.00', null, '5'],
            'one readable action showed the cost another action posted',
          ),
        );
        await costs.without(f.take!.name + '_read', async () =>
          assert.deepEqual(
            await costs.shown(),
            ['CAD 20.00', 'CAD 4', '0'],
            'an unreadable action hid the cost of a readable one',
          ),
        );

        // Recheck the consumed grant without changing the immutable evidence.
        // Each change keeps the same reviewed figures and physical movement.
        const checked = await pool.query(
          `SELECT north_star_internal.inventory_reviewed_movements(g,g.transaction_id,x.facts) AS original,
             north_star_internal.inventory_reviewed_movements(
               jsonb_populate_record(g,jsonb_build_object('reviewed',jsonb_set(g.reviewed,'{lines,0,unitCost}','"7"'))),
               g.transaction_id,x.facts) AS wrong_cost,
             north_star_internal.inventory_reviewed_movements(
               jsonb_populate_record(g,jsonb_build_object('reviewed',jsonb_set(g.reviewed,'{lines,0,currency}','"USD"'))),
               g.transaction_id,x.facts) AS wrong_currency
           FROM platform.inventory_document_grants g
           JOIN platform.inventory_movement_facts m USING(tenant_id,environment_id,company_id,transaction_id)
           CROSS JOIN LATERAL (SELECT jsonb_build_array(to_jsonb(m)||jsonb_build_object('cost_plan',g.book_plan)) AS facts) x
           WHERE g.invocation_id=$1`,
          [first.trust.invocationId],
        );
        assert.equal(checked.rowCount, 1);
        assert.equal(
          checked.rows[0].original,
          true,
          'stored priced receipt evidence did not verify',
        );
        assert.equal(
          checked.rows[0].wrong_cost,
          false,
          'the grant accepted another unit cost',
        );
        assert.equal(
          checked.rows[0].wrong_currency,
          false,
          'the grant accepted another currency',
        );

        // No legacy purchase, opening balance or price list seeded this item.
        const issue = f.take!;
        const use = await draft(issue, '2');
        const op = issue.operation.operationId;
        if (books) {
          await books.check(source, item, f.block.header.entity);
          await books.enableIssue(op);
        }
        const reviewed = await review(use.id, op);
        assert.deepEqual(
          reviewed.review.rows[0]?.slice(-3),
          ['complete', 'CAD -8.00', '0/1'],
          'the next issue lost the confirmed receipt basis',
        );
        const result = await post(reviewed, randomUUID(), reviewed.grant, op);
        assert.equal(result.outcome, 'succeeded');
        assert.equal(await postedQuantity(world, item, location), 3);
        const net = await pool.query(
          `SELECT m.effect,trim_scale(m.quantity_delta)::text AS delta,c.currency,c.minor_delta::text
          FROM platform.inventory_movement_facts m
          LEFT JOIN platform.inventory_cost_components c USING(tenant_id,environment_id,company_id,movement_id)
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id)=($1,$2,$3,$4) ORDER BY m.effect`,
          [scope.t, scope.e, COMPANY, item],
        );
        assert.deepEqual(
          net.rows,
          [
            {
              effect: 'issue',
              delta: '-2',
              currency: 'CAD',
              minor_delta: '-800',
            },
            {
              effect: 'receive',
              delta: '5',
              currency: 'CAD',
              minor_delta: '2000',
            },
          ],
          'the remaining three units must carry exactly CAD 12',
        );

        assert.deepEqual(
          await costs.shown(),
          ['CAD 12.00', 'CAD 4', '0'],
          'inventory value differs from the stored cents',
        );
        // What was taken left at the receipt's cost: with either cost
        // withheld, the item's value is not stated at all.
        for (const name of [f.name, f.take!.name])
          await costs.without(name + '_read', async () =>
            assert.deepEqual(
              await costs.shown(),
              ['0.00', null, '3'],
              'an item with a withheld cost still stated a value',
            ),
          );
        if (books)
          await costs.withoutRoutes(async () =>
            assert.deepEqual(
              await costs.shown(),
              ['CAD 12.00', 'CAD 4', '0'],
              'an action not enabled in the company hid costs its reader may read',
            ),
          );

        if (books) {
          await books.check(source, item, f.block.header.entity, use);
          const free = await draft(f, '1', '0');
          const noValue = await review(free.id);
          assert.match(
            noValue.review.summary,
            /The rounded value is zero\. Record stock without a journal entry or supplier bill\./u,
            'a free receipt promised a journal',
          );
          assert.equal((await post(noValue)).outcome, 'succeeded');
          await books.checkUnposted(free, true);
          assert.equal(await postedQuantity(world, item, location), 4);
          await books.check(source, item, f.block.header.entity, use);
          await books.close();
          const held = await draft(f, '1');
          const pending = await review(held.id);
          assert.equal((await post(pending)).outcome, 'succeeded');
          await books.checkUnposted(held, false);
          assert.equal(await postedQuantity(world, item, location), 5);
          await books.check(source, item, f.block.header.entity, use, true);
        }
      },
      true,
      enrolled ? 'enrol' : false,
      'receive',
    );
}

test(
  'a fresh priced receipt freezes its reviewed cost and funds the next moving average issue',
  { timeout: 600_000 },
  actualReceiptScenario(false),
);

test(
  'an enabled priced receipt books one clearing credit and funds a reconciled issue',
  { timeout: 600_000 },
  actualReceiptScenario(true),
);
