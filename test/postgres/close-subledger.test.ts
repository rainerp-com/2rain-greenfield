// postgres-suite: postgres-66 (estimate 90 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { escapeIdentifier, type PoolClient } from 'pg';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import {
  openItemApplication,
  note,
  NOTE,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

// CLOSE-2 (CLOSE-1 review item 7, ruled to CLOSE-2): the receivables and
// payables tie-out the books close registers. Issued, posted open items of
// the fixture's receivable types (a fee note on the debit side, a receipt on
// the credit side) against the receivable control lines of the same company
// and currency, read by the check's own function in one snapshot.

test(
  'close subledger: customer and supplier balances tie out to their control accounts',
  { timeout: 1_800_000 },
  async (t) => {
    await withEphemeralPostgres(
      'close-subledger',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'close-subledger';
        const runtime = await createComposedApplicationRuntime({
          capabilityOperationExecutorFactories: [
            INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
          ],
          compiledApplication: openItemApplication({ posting: true }),
          databaseUrl,
          tenantSlug,
          migrationsDirectory,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          localDemoIdentity: true,
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
        });
        try {
          const world = worldOver(
            runtime,
            String(connection.database),
            databaseUrl,
            tenantSlug,
          );
          const { tenant, environment, release } = (
            await pool.query<{
              tenant: string;
              environment: string;
              release: string;
            }>(
              'SELECT p.tenant_id AS tenant,p.environment_id AS environment,p.release_id AS release FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1',
              [tenantSlug],
            )
          ).rows[0]!;
          const scope = [tenant, environment];
          const ns = 'northstar.app:';
          const role = (name: string) => `northstar.ledger:role.${name}`;
          const party = randomUUID();
          const second = randomUUID();
          const ok = async (pending: ReturnType<typeof world.invoke>) => {
            const result = await pending;
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result;
          };
          await ok(
            world.invoke('custom_account_create', {
              recordId: party,
              values: { [`${ns}field.custom_account_name`]: 'Account' },
              relations: {},
            }),
          );
          await ok(
            world.invoke('legal_entity_create', {
              recordId: second,
              relations: {},
              values: {
                [`${ns}field.legal_entity_name`]: 'Second company',
                [`${ns}field.legal_entity_code`]: 'TIE2',
                [`${ns}field.legal_entity_is_default`]: false,
                [`${ns}field.legal_entity_status`]: `${ns}option.legal_entity_status_active`,
              },
            }),
          );
          for (const company of [COMPANY, second]) {
            await pool.query(
              'INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)',
              [...scope, company, '2000-01-01'],
            );
            await pool.query(
              'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
              [...scope, company],
            );
            for (const [code, kind] of [
              ['1100', 'receivable'],
              ['1050', 'undeposited_funds'],
              ['2100', 'payable'],
              ['4000', 'revenue'],
            ] as const)
              await pool.query(
                'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
                [...scope, company, code, role(kind)],
              );
          }
          const draft = async (
            kind: 'receipt' | 'fee_note',
            amount: string,
            company: string = COMPANY,
          ) => {
            const field = (suffix: string) =>
              `${ns}field.custom_${kind}_${suffix}`;
            const recordId = randomUUID();
            await ok(
              world.invoke(`custom_${kind}_create`, {
                recordId,
                legalEntityId: company,
                values: {
                  [field('name')]: 'Document',
                  [field('currency')]: 'CAD',
                  [field('document_date')]: '2020-05-03',
                  ...(kind === 'receipt' && { [field('amount')]: amount }),
                },
                relations: { [`${ns}relation.custom_${kind}_account`]: party },
              }),
            );
            const ids: { recordId: string; revision: number }[] = [];
            if (kind === 'fee_note') {
              const id = randomUUID();
              await ok(
                world.invoke(`custom_${kind}_lines_create`, {
                  recordId: id,
                  legalEntityId: company,
                  values: {
                    [field('lines_line_number')]: '1',
                    [field('lines_amount')]: amount,
                    [field('lines_item')]: role('revenue'),
                  },
                  relations: {
                    [`${ns}relation.custom_${kind}_lines_parent`]: recordId,
                  },
                }),
              );
              ids.push({ recordId: id, revision: 1 });
            }
            await ok(
              world.invoke(`custom_${kind}_action_issue`, {
                recordId,
                expectedRevision: 1,
                arguments: {
                  total: amount,
                  postingDigest: (
                    await previewPosting(
                      pool,
                      world,
                      `custom_${kind}_action_issue`,
                      recordId,
                      company,
                    )
                  ).postingDigest,
                  ...(kind === 'fee_note' && {
                    lineSetDigest: openItemLineSetDigest(ids),
                  }),
                },
              }),
            );
            return recordId;
          };
          /** The tie-out of one direction, as the close check reads it. */
          const tieOut = async (
            direction: 'receivable' | 'payable',
            company: string = COMPANY,
          ) => {
            const client = await pool.connect();
            try {
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
                scope,
              );
              const answer = (
                await client.query<{
                  answer: {
                    status: string;
                    count: number;
                    exceptions: string[][];
                  };
                }>(
                  'SELECT north_star_internal.ledger_subledger_tieout($1,$2,$3) AS answer',
                  [company, release, direction],
                )
              ).rows[0]!.answer;
              return {
                status: answer.status,
                count: answer.count,
                exceptions: answer.exceptions,
              };
            } finally {
              client.release();
            }
          };
          const pass = { status: 'pass', count: 0, exceptions: [] };
          /** The note type's stored balance column, by the storage plan. */
          const balanceColumn = async () => {
            const plan = (
              await pool.query<{
                plan: {
                  entities: {
                    entityId: string;
                    physicalTableName: string;
                    columns: {
                      canonicalFieldId: string;
                      physicalName: string;
                    }[];
                  }[];
                };
              }>(
                `SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
                   FROM platform.tenant_release_projection_links projection
                   JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                   JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                     AND blob.artifact_kind = 'projectionChunk'
                  WHERE (projection.tenant_id, projection.environment_id, projection.release_id) = ($1,$2,$3)
                    AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`,
                [...scope, release],
              )
            ).rows[0]!.plan;
            const entity = plan.entities.find((e) => e.entityId === NOTE)!;
            return {
              table: `north_star_module.${escapeIdentifier(entity.physicalTableName)}`,
              column: escapeIdentifier(
                entity.columns.find(
                  (c) => c.canonicalFieldId === note('balance'),
                )!.physicalName,
              ),
            };
          };
          /** An owner statement past the record triggers, rolled back after `work`. */
          const tampered = async <T>(
            sql: string,
            values: unknown[],
            work: (client: PoolClient) => Promise<T>,
          ) => {
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                scope,
              );
              await client.query(
                "SET LOCAL session_replication_role = 'replica'",
              );
              await client.query(sql, values);
              await client.query(
                "SET LOCAL session_replication_role = 'origin'",
              );
              return await work(client);
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          };
          const tieOutIn = async (
            client: PoolClient,
            direction: 'receivable' | 'payable',
          ) =>
            (
              await client.query<{
                answer: {
                  status: string;
                  count: number;
                  exceptions: string[][];
                };
              }>(
                'SELECT north_star_internal.ledger_subledger_tieout($1,$2,$3) AS answer',
                [COMPANY, release, direction],
              )
            ).rows[0]!.answer;

          await t.test(
            'issued notes, receipts and their applications tie out per currency',
            async () => {
              assert.deepEqual(await tieOut('receivable'), pass);
              const fee = await draft('fee_note', '7');
              const paid = await draft('receipt', '5');
              assert.deepEqual(
                await tieOut('receivable'),
                pass,
                'a debit note and a credit receipt did not tie out to the control lines',
              );
              const { revision } = await world.read('custom_receipt', paid);
              await ok(
                world.invoke('custom_receipt_application_create', {
                  recordId: paid,
                  expectedRevision: revision,
                  arguments: {
                    lines: [
                      { applicationId: randomUUID(), target: fee, amount: '5' },
                    ],
                  },
                }),
              );
              assert.deepEqual(
                await tieOut('receivable'),
                pass,
                'an application broke the tie-out',
              );
              // Another company's documents never enter this company's figures.
              await draft('fee_note', '9', second);
              assert.deepEqual(
                await tieOut('receivable'),
                pass,
                "another company's documents entered this company's tie-out",
              );
              assert.deepEqual(await tieOut('receivable', second), pass);
              assert.deepEqual(
                await tieOut('payable'),
                pass,
                'no payable item and no payable line is not a pass',
              );
            },
          );
          await t.test(
            'a customer balance that differs from the receivables control account fails with the exact difference',
            async () => {
              const { table, column } = await balanceColumn();
              const answer = await tampered(
                `UPDATE ${table} SET ${column} = ${column} + 1.25 WHERE tenant_id=$1 AND environment_id=$2
                   AND ${column} > 0`,
                scope,
                (client) => tieOutIn(client, 'receivable'),
              );
              // Control: note 7.00 less receipt 5.00 = 2.00; the note's stored
              // balance (2.00 after the application) now reads 3.25.
              assert.deepEqual(
                [answer.status, answer.count, answer.exceptions],
                ['fail', 1, [['CAD', '200', '325']]],
                'a changed customer balance was not caught by the receivables tie-out',
              );
            },
          );
          await t.test(
            'a supplier control line with no supplier balance fails the payables tie-out, signed as a liability',
            async () => {
              const answer = await tampered(
                `WITH e AS (INSERT INTO platform.ledger_entries (tenant_id,environment_id,entry_id,company_id,currency_code,
                   accounting_date,recorded_at,entry_kind,operation_receipt_id,entry_ordinal,entry_number,inputs_digest)
                 VALUES ($1,$2,gen_random_uuid(),$3,'CAD','2020-05-03',clock_timestamp(),'manual',gen_random_uuid(),1,
                   999999,repeat('0',64)) RETURNING entry_id)
                 INSERT INTO platform.ledger_lines (tenant_id,environment_id,entry_id,line_number,company_id,
                   account_id,role_id,side,currency_code,amount)
                 SELECT $1,$2,e.entry_id,n,$3,a.account_id,a.kind_role_id,CASE n WHEN 1 THEN 'C' ELSE 'D' END,'CAD',
                   CASE n WHEN 1 THEN 300 ELSE 50 END
                   FROM e CROSS JOIN generate_series(1,2) n
                   JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)
                     = ($1,$2,$3,'northstar.ledger:role.payable')`,
                [...scope, COMPANY],
                (client) => tieOutIn(client, 'payable'),
              );
              assert.deepEqual(
                [answer.status, answer.exceptions],
                ['fail', [['CAD', '250', '0']]],
                'a payables control line with no supplier balance tied out',
              );
              assert.deepEqual(await tieOut('payable'), pass);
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
