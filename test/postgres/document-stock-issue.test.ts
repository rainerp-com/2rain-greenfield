// postgres-suite: postgres-commercial
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { escapeIdentifier } from 'pg';
import {
  documentStockBinding,
  readDocumentStock,
} from '../../packages/postgres-provider/src/document-stock.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { composedApplicationSeed } from '../../packages/domain/src/app/seed.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import { stockIssueApplication } from '../helpers/document-stock-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'a reviewed declared stock issue is one terminal effect',
  { timeout: 600_000 },
  async (t) => {
    const f = stockIssueApplication(),
      ns = 'northstar.app:',
      slug = 'document-stock';
    await withEphemeralPostgres(
      slug,
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await createComposedApplicationRuntime({
          compiledApplication: f.application,
          databaseUrl,
          tenantSlug: slug,
          migrationsDirectory,
          localDemoIdentity: true,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          capabilityOperationExecutorFactories:
            CAPABILITY_EXECUTOR_FACTORIES.map((factory) =>
              factory.capabilityId !== f.block.engine
                ? factory
                : {
                    ...factory,
                    create(context) {
                      const executor = factory.create(context);
                      return {
                        ...executor,
                        async execute(request) {
                          try {
                            return await executor.execute(request);
                          } catch (error) {
                            // The public gateway redacts untyped errors. Keep the provider's
                            // original diagnostic in the disposable fixture's test output.
                            t.diagnostic(
                              String(
                                error instanceof Error ? error.stack : error,
                              ),
                            );
                            throw error;
                          }
                        },
                      };
                    },
                  },
            ),
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
        });
        try {
          const world = worldOver(
            runtime,
            String(connection.database),
            databaseUrl,
            slug,
          );
          const field = (name: string) => ns + 'field.' + name;
          const manager = {
            headers: { cookie: 'northstar-demo-actor=manager' },
          };
          const seed = composedApplicationSeed('distributor');
          const master = async (kind: string) => {
            const record = seed.find(
              (r) => r.operationId === ns + 'operation.' + kind + '_create',
            )!;
            const res = await world.invoke(kind + '_create', {
              recordId: record.recordId,
              values: record.values,
              relations: {},
            });
            assert.equal(res.outcome, 'succeeded');
            return record.recordId;
          };
          const item = await master('item'),
            location = await master('location');
          const stock = randomUUID(),
            effective = new Date().toISOString();
          await world.create(
            'inventory_transaction',
            {
              actor_id: 'fixture',
              effective_at: effective,
              recorded_at: effective,
              reason_code: 'SETUP',
              reason_narrative: 'Opening balance for the issue',
              source_id: stock,
              source_type: 'inventoryTransaction',
              state: ns + 'option.inventory_transaction_state_draft',
              type: ns + 'option.inventory_transaction_type_adjustment',
            },
            {},
            stock,
          );
          await world.create(
            'inventory_transaction_line',
            {
              item_id: item,
              to_location_id: location,
              line_number: '1',
              quantity: '12',
              unit_id: 'EA',
            },
            { transaction: stock },
          );
          assert.equal(
            (
              await world.invoke('inventory_transaction_post', {
                recordId: stock,
                expectedRevision: 1,
              })
            ).outcome,
            'succeeded',
          );
          const scope = (
            await pool.query<{ t: string; e: string }>(
              'SELECT tenant_id AS t,environment_id AS e FROM platform.active_release_pointers LIMIT 1',
            )
          ).rows[0]!;
          const createHeader = async (company: string = COMPANY) => {
            const id = randomUUID();
            const res = await world.invoke(f.name + '_create', {
              recordId: id,
              legalEntityId: company,
              relations: {},
              values: {
                [field(f.name + '_kind')]:
                  ns + 'option.' + f.name + '_kind_manual',
                [field(f.name + '_currency')]: 'CAD',
                [field(f.name + '_date')]: effective.slice(0, 10),
                [f.block.roles.effectiveAt]: new Date().toISOString(),
              },
            });
            assert.equal(res.outcome, 'succeeded');
            return id;
          };
          const cost = await createHeader();
          const draft = async (
            qty: string,
            second?: { quantity: string; cost: string },
          ) => {
            const id = await createHeader(),
              line = randomUUID();
            const rows = [
              { id: line, quantity: qty, cost },
              ...(second ? [{ id: randomUUID(), ...second }] : []),
            ];
            for (const [index, row] of rows.entries()) {
              const r = await world.invoke(f.name + '_line_create', {
                recordId: row.id,
                legalEntityId: COMPANY,
                values: {
                  [field(f.name + '_line_number')]: String(index + 1),
                  [field(f.name + '_line_side')]:
                    ns + 'option.' + f.name + '_line_side_debit',
                  [f.block.roles.quantity]: row.quantity,
                  [f.block.roles.unit]: 'EA',
                },
                relations: {
                  [f.block.lines.relation]: id,
                  [f.block.roles.item]: item,
                  [f.block.roles.location]: location,
                  [f.block.roles.costObject]: row.cost,
                },
              });
              assert.equal(r.outcome, 'succeeded');
            }
            assert.equal(
              (
                await world.invoke(f.name + '_ready', {
                  recordId: id,
                  expectedRevision: 1,
                })
              ).outcome,
              'succeeded',
            );
            return { id, line, rows };
          };
          const review = (record: string) =>
            runtime.entry.run(manager, (view) =>
              runtime.operationGateway.prepareIssueConfirmation(
                view,
                f.operation.operationId,
                record,
                COMPANY,
              ),
            );
          type Review = Awaited<ReturnType<typeof review>>;
          const post = (
            reviewed: Review,
            key = randomUUID(),
            grant: string | null = reviewed.grant,
          ) =>
            runtime.entry.run(manager, (view) =>
              runtime.operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: f.operation.operationId,
                  input: reviewed.review.input,
                  confirmationGrant: grant,
                  idempotencyKey: key,
                },
                runtime.operationMediation.issueInvocation(view, 'UI'),
              ),
            );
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
          const d = await draft('2'),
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
              assert.equal(fact?.cost_object_record_id, cost);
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
          const table = (entity: string) =>
            'north_star_module.' +
            escapeIdentifier(
              f.storage.entities.find((e) => e.entityId === entity)!
                .physicalTableName,
            );
          const lineTable = table(f.block.header.entity + '_line');
          const link = (id: string) =>
            escapeIdentifier(
              f.storage.relations.find((r) => r.relationId === id)!
                .relationColumn.physicalName,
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
              await client.query(
                "SET LOCAL session_replication_role='replica'",
              );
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
                [
                  scope.t,
                  scope.e,
                  ns + 'permission.location_read',
                  locationRole,
                ],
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
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
