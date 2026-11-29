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
    const f = stockIssueApplication(true),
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
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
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
            selfCost = false,
          ) => {
            const id = await createHeader(),
              line = randomUUID();
            const rows = [
              { id: line, quantity: qty, cost: selfCost ? id : cost },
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
          const review = (
            record: string,
            operationId = f.operation.operationId,
          ) =>
            runtime.entry.run(manager, (view) =>
              runtime.operationGateway.prepareIssueConfirmation(
                view,
                operationId,
                record,
                COMPANY,
              ),
            );
          type Review = Awaited<ReturnType<typeof review>>;
          const post = (
            reviewed: Review,
            key = randomUUID(),
            grant: string | null = reviewed.grant,
            operationId = f.operation.operationId,
          ) =>
            runtime.entry.run(manager, (view) =>
              runtime.operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId,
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
          const returned = f.fullReturn!;
          const returnOp: string = returned.operation.operationId;
          const createReturn = async (original: string) => {
            const recordId = randomUUID();
            const created = await world.invoke(returned.name + '_create', {
              recordId,
              legalEntityId: COMPANY,
              relations: { [returned.block.roles.originalIssue]: original },
              values: {
                [field(returned.name + '_kind')]:
                  ns + 'option.' + returned.name + '_kind_manual',
                [field(returned.name + '_currency')]: 'CAD',
                [field(returned.name + '_date')]: effective.slice(0, 10),
                [returned.block.roles.effectiveAt]: new Date().toISOString(),
              },
            });
            assert.equal(created.outcome, 'succeeded');
            assert.equal(
              (
                await world.invoke(returned.name + '_ready', {
                  recordId,
                  expectedRevision: 1,
                })
              ).outcome,
              'succeeded',
            );
            return recordId;
          };
          const refused = {
            code: 'INVENTORY_DOCUMENT_UNAVAILABLE',
            message: 'Unavailable',
            details: {},
          };
          const unposted = await createReturn(fresh.id);
          await t.test(
            'a ready issue cannot supply a full return',
            async () => {
              await assert.rejects(review(unposted, returnOp), refused);
            },
          );
          const source = await draft('1.25', {
            quantity: '2',
            cost: await createHeader(),
          });
          const issueConfirmation = await review(source.id);
          await post(issueConfirmation);
          const r1 = await createReturn(source.id),
            r2 = await createReturn(source.id);
          const column = (entity: string, id: string) =>
            escapeIdentifier(
              f.storage.entities
                .find((e) => e.entityId === entity)!
                .columns.find((c) => c.canonicalFieldId === id)!.physicalName,
            );
          await t.test(
            'the issue must still be posted in the stored company',
            async () => {
              const state = column(f.block.header.entity, f.block.state.field);
              const setState = (value: string) =>
                pool.query(
                  `UPDATE ${table(f.block.header.entity)} SET ${state}=$1 WHERE record_id=$2`,
                  [value, source.id],
                );
              await setState(f.block.state.from);
              try {
                await assert.rejects(
                  review(r1, returnOp),
                  refused,
                  'a non-posted original was returned',
                );
              } finally {
                await setState(f.block.state.to);
              }
            },
          );
          await t.test(
            'the full return reviews stored quantity and attribution after an edit',
            async () => {
              const entity = f.storage.relations.find(
                (r) => r.relationId === f.block.lines.relation,
              )!.sourceEntityId;
              await pool.query(
                `UPDATE ${lineTable} SET ${column(entity, f.block.roles.quantity)}=$1,${link(f.block.roles.costObject)}=$2,revision=revision+1 WHERE record_id=$3`,
                ['9', source.id, source.line],
              );
              const reviewed = await review(r1, returnOp);
              assert.deepEqual(
                reviewed.review.rows.map((r) => [r[2], r[4]]).sort(),
                source.rows.map((r) => [r.quantity, r.cost]).sort(),
                'return used edited source operands',
              );
            },
          );
          const first = await review(r1, returnOp),
            second = await review(r2, returnOp);
          const executeReturn = (approval: Review, key = randomUUID()) =>
            post(approval, key, approval.grant, returnOp);
          await t.test(
            'a full return requires a separate reviewed grant',
            async () => {
              await assert.rejects(
                post(first, randomUUID(), null, returnOp),
                /confirmation grant/i,
              );
              await assert.rejects(
                post(first, randomUUID(), issueConfirmation.grant, returnOp),
              );
              await runtime.entry.run(manager, async (view) => {
                assert.throws(
                  () =>
                    runtime.operationMediation.issueConfirmationGrant(
                      view,
                      returnOp,
                      first.review.input,
                    ),
                  { code: 'SEMANTIC_OPERATION_CONFIRMATION_REQUIRED' },
                  'unreviewed return grant was minted',
                );
              });
            },
          );
          await t.test(
            'an inaccessible original location withholds the entire return',
            async () => {
              const principal = (
                await pool.query(
                  'SELECT principal_id FROM platform.inventory_document_grants WHERE source_record_id=$1 LIMIT 1',
                  [source.id],
                )
              ).rows[0].principal_id;
              const client = await pool.connect();
              try {
                await client.query('BEGIN');
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                  [scope.t, scope.e, principal],
                );
                const basis = async (company: string) =>
                  (
                    await client.query(
                      'SELECT north_star_internal.inventory_return_basis($1,$2,$3) AS basis',
                      [returnOp, company, source.id],
                    )
                  ).rows[0].basis;
                assert.equal((await basis(COMPANY)).length, 2);
                assert.equal(
                  await basis(randomUUID()),
                  null,
                  'foreign company saw original movements',
                );
                await client.query(
                  'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3',
                  [scope.t, scope.e, ns + 'permission.location_read'],
                );
                assert.equal(
                  await basis(COMPANY),
                  null,
                  'unreadable location exposed the return basis',
                );
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
            },
          );
          await t.test(
            'an archived original location refuses without spending the return',
            async () => {
              const locationTable = table(ns + 'entity.location');
              await pool.query(
                `UPDATE ${locationTable} SET archived_at=clock_timestamp() WHERE record_id=$1`,
                [location],
              );
              try {
                await assert.rejects(executeReturn(first), refused);
              } finally {
                await pool.query(
                  `UPDATE ${locationTable} SET archived_at=NULL WHERE record_id=$1`,
                  [location],
                );
              }
            },
          );
          await t.test(
            'competing full returns and retries restore every movement exactly once',
            async () => {
              const requests = [first, second],
                keys = [randomUUID(), randomUUID()];
              const race = await Promise.allSettled(
                requests.map((r, i) => executeReturn(r, keys[i])),
              );
              const wins = race.flatMap((r, i) =>
                r.status === 'fulfilled' ? [i] : [],
              );
              assert.equal(
                wins.length,
                1,
                'two return records compensated one issue',
              );
              const i = wins[0]!,
                originalResult = race[i]!;
              assert.ok(originalResult.status === 'fulfilled');
              for (const key of [keys[i], randomUUID()])
                assert.deepEqual(
                  (await executeReturn(requests[i]!, key)).trust,
                  originalResult.value.trust,
                );
              const facts = await pool.query(
                `SELECT r.source_line_id AS line,trim_scale(r.quantity_delta)::text AS qty,r.cost_object_record_id AS cost,
              i.movement_id=r.reversal_of_movement_id AND i.quantity_delta=-r.quantity_delta AND (i.item_id,i.location_id,i.base_unit_id,i.cost_object_entity_id,i.cost_object_record_id)=
                (r.item_id,r.location_id,r.base_unit_id,r.cost_object_entity_id,r.cost_object_record_id) AS mirrored
              FROM platform.inventory_movement_facts r JOIN platform.inventory_movement_facts i ON i.movement_id=r.reversal_of_movement_id
              WHERE r.effect='return' AND i.source_record_id=$1 ORDER BY line`,
                [source.id],
              );
              assert.deepEqual(
                facts.rows,
                source.rows
                  .map((r) => ({
                    line: r.id,
                    qty: r.quantity,
                    cost: r.cost,
                    mirrored: true,
                  }))
                  .sort((a, b) => a.line.localeCompare(b.line)),
              );
              assert.equal(
                (
                  await pool.query(
                    "SELECT count(*)::int AS n FROM platform.record_creation_occurrences WHERE action_id=$1 AND kind='transitioned'",
                    [returnOp],
                  )
                ).rows[0].n,
                1,
              );
              const client = await pool.connect();
              try {
                await client.query('BEGIN');
                await assert.rejects(
                  client.query(
                    `INSERT INTO platform.inventory_document_grants
                SELECT (jsonb_populate_record(NULL::platform.inventory_document_grants,to_jsonb(a)||jsonb_build_object(
                'grant_id',gen_random_uuid(),'invocation_id',gen_random_uuid(),'transaction_id',gen_random_uuid(),'source_record_id',gen_random_uuid()))).*
                FROM platform.inventory_document_grants a WHERE operation_id=$1 AND consumed_at IS NOT NULL`,
                    [returnOp],
                  ),
                  { code: '23505', constraint: 'inventory_full_return_source' },
                  'full-return source uniqueness was lost',
                );
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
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
