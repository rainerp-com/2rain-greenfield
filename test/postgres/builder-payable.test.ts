// postgres-suite: postgres-66 (estimate 130 s)
/**
 * Feasibility probe for the AP half of Builder billing. X5 v1 rejects the
 * incoming-request mapping. The bill is entered separately, through the
 * operation gateway, to isolate the capability of the payable engine.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { payableApplication } from '../helpers/builder-payable.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ns = 'northstar.app:';
const table = (type: string) =>
  'north_star_module.' + physicalNameFor('table', ns + 'entity.custom_' + type);
const column = (name: string) =>
  physicalNameFor('column', ns + 'field.custom_' + name);
const link = (name: string) =>
  physicalNameFor(
    'column',
    ns + 'relation.custom_' + name + '/target-record-id',
  );
const role = (name: string) => 'northstar.ledger:role.' + name;
const cash = role('cash');
const expense = role('expense');
const payable = role('payable');
const total = '32.47';
const day = '2026-01-03';

test(
  'a separately entered supplier bill and payment use the payable ledger and settle once',
  { timeout: 900_000 },
  async () => {
    const compiledApplication = payableApplication();
    await withEphemeralPostgres(
      'builder-payable',
      async ({ pool, connection }) => {
        const runtime = await createComposedApplicationRuntime({
          compiledApplication,
          databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
          tenantSlug: 'builder-payable',
          migrationsDirectory,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          localDemoIdentity: true,
          queryPolicyNarrowing: 'none',
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const scope = await runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            async (view) => {
              const operations = parsePinnedOperationCatalog(
                view.projections.operation.payload,
              );
              for (const [name, side] of [
                ['bill', 'debit'],
                ['payment', 'credit'],
              ] as const) {
                const operation = operations.find(
                  (op) =>
                    op.operationId ===
                    ns + 'operation.custom_supplier_' + name + '_action_issue',
                );
                assert.ok(
                  operation && 'openItem' in operation && operation.openItem,
                );
                const binding = operation.openItem;
                assert.equal(binding.bindingVersion, 'openItem.issue/v2');
                assert.equal(binding.item.direction, 'payable');
                assert.equal(binding.item.side, side);
              }
              return [view.tenantId, view.environmentId, COMPANY];
            },
          );
          await pool.query(
            "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
            scope,
          );
          await pool.query(
            'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
            scope,
          );
          for (const [code, account] of [
            ['1000', cash],
            ['2000', payable],
            ['5000', expense],
          ])
            await pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
              [...scope, code, account],
            );
          const invoke = async (...args: Parameters<typeof world.invoke>) => {
            const result = await world.invoke(...args);
            assert.equal(
              result.outcome,
              'succeeded',
              args[0] + ' ' + JSON.stringify(result),
            );
          };
          const supplier = randomUUID();
          await invoke('party_create', {
            recordId: supplier,
            values: {
              [ns + 'field.party_number']: 'S-1',
              [ns + 'field.party_name']: 'Supplier A',
              [ns + 'field.party_contact_summary']: 'Agreed terms',
            },
          });
          const bill = await world.create(
            'custom_supplier_bill',
            { name: 'SB-1', document_date: day, currency: 'CAD' },
            { account: supplier },
          );
          const line = await world.create(
            'custom_supplier_bill_lines',
            { line_number: '1', item: 'Inspection', amount: total },
            { parent: bill.recordId },
          );
          const payment = await world.create(
            'custom_supplier_payment',
            {
              name: 'SP-1',
              document_date: day,
              currency: 'CAD',
              amount: total,
            },
            { account: supplier },
          );
          const ledger = async () =>
            (
              await pool.query(
                `SELECT x.entry_id AS entry, x.record_id AS id,x.currency_code AS currency,
           l.account_id AS account,l.role_id AS role,l.side,l.amount::text AS cents
           FROM platform.ledger_entries x LEFT JOIN platform.ledger_lines l USING(tenant_id,environment_id,entry_id)
           WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.company_id=$3
           ORDER BY x.entry_number,l.role_id`,
                scope,
              )
            ).rows;
          const checkItem = async (
            kind: 'supplier_bill' | 'supplier_payment',
            id: string,
            settled: boolean,
          ) => {
            const { rows } = await pool.query(
              `SELECT record_id AS id, ${link(kind + '_account')} AS supplier, ${column(kind + '_currency')} AS currency,
           trim_scale(${column(kind + '_total')})::text AS total, trim_scale(${column(kind + '_applied')})::text AS applied,
           trim_scale(${column(kind + '_balance')})::text AS balance
           FROM ${table(kind)} WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND archived_at IS NULL`,
              scope,
            );
            assert.deepEqual(rows, [
              {
                id,
                supplier,
                currency: 'CAD',
                total,
                applied: settled ? total : '0',
                balance: settled ? '0' : total,
              },
            ]);
          };
          assert.deepEqual(await ledger(), [], 'drafts wrote journal entries');
          for (const [kind, draft] of [
            ['supplier_bill', bill],
            ['supplier_payment', payment],
          ] as const) {
            const op = 'custom_' + kind + '_action_issue';
            const preview = await previewPosting(
              pool,
              world,
              op,
              draft.recordId,
            );
            const input = {
              recordId: draft.recordId,
              expectedRevision: draft.revision,
              arguments: {
                total,
                postingDigest: preview.postingDigest,
                ...(draft === bill && {
                  lineSetDigest: openItemLineSetDigest([
                    { recordId: line.recordId, revision: line.revision },
                  ]),
                }),
              },
            };
            const key = { idempotencyKey: randomUUID() };
            await invoke(op, input, key);
            const posted = await ledger();
            const legs = posted.filter((r) => r.id === draft.recordId);
            assert.equal(new Set(legs.map((r) => r.entry)).size, 1);
            assert.deepEqual(
              legs.map((r) => [r.role, r.side, r.cents, r.currency]),
              draft === bill
                ? [
                    [expense, 'D', '3247', 'CAD'],
                    [payable, 'C', '3247', 'CAD'],
                  ]
                : [
                    [cash, 'C', '3247', 'CAD'],
                    [payable, 'D', '3247', 'CAD'],
                  ],
            );
            await checkItem(kind, draft.recordId, false);
            await invoke(op, input, key);
            await checkItem(kind, draft.recordId, false);
            assert.deepEqual(await ledger(), posted, 'retry changed ledger');
          }
          const posted = await ledger();
          assert.equal(posted.length, 4);
          assert.equal(
            posted[1].account,
            posted[3].account,
            'the control accounts differ',
          );
          const allocation = randomUUID();
          const apply = 'custom_supplier_allocation_create';
          const input = (amount: string) => ({
            recordId: payment.recordId,
            expectedRevision: 2,
            arguments: {
              lines: [
                { applicationId: allocation, target: bill.recordId, amount },
              ],
            },
          });
          const applications = async () =>
            (
              await pool.query(
                `SELECT record_id AS id,${link('supplier_allocation_payment')} AS payment,
           ${link('supplier_allocation_bill')} AS bill,trim_scale(${column('supplier_allocation_amount')})::text AS amount
           FROM ${table('supplier_allocation')} WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND archived_at IS NULL`,
                scope,
              )
            ).rows;
          await assert.rejects(
            () => invoke(apply, input('32.48')),
            /openItem\.exceedsBalance/u,
          );
          assert.deepEqual(await applications(), []);
          await checkItem('supplier_bill', bill.recordId, false);
          await checkItem('supplier_payment', payment.recordId, false);
          assert.deepEqual(await ledger(), posted);
          const key = { idempotencyKey: randomUUID() };
          for (const attempt of ['initial application', 'same-key replay']) {
            await invoke(apply, input(total), key);
            assert.deepEqual(
              await applications(),
              [
                {
                  id: allocation,
                  payment: payment.recordId,
                  bill: bill.recordId,
                  amount: total,
                },
              ],
              attempt,
            );
            await checkItem('supplier_bill', bill.recordId, true);
            await checkItem('supplier_payment', payment.recordId, true);
            assert.deepEqual(await ledger(), posted, attempt);
          }
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
