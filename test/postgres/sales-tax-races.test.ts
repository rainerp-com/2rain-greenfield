// postgres-suite: postgres-470 (estimate 60 s)
/**
 * SALES-TAX-T3A, from the join review of BATCH-269: an invoice over time WITH
 * sales tax, voided and credited at the same moment, in both orders. The void
 * and the credit note take the invoice's schedule rows first (0294), and each
 * its own tax evidence; none of the two may be ended by the database. Rates
 * are invented: tax A 10 %, tax B 4 %. 90.00 is 102.60 with tax, 30.00 is
 * 34.20.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { LEDGER_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/ledger-capability-executor.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import { openItemApplication } from '../helpers/open-item-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { atOnce, taxCatalog } from '../helpers/sales-tax-world.js';

const NS = 'northstar.app:';
const INVOICE = 'custom_fee_note';
const CREDIT = 'custom_credit_note';
const role = (name: string) => `northstar.ledger:role.${name}`;

test(
  'a taxed invoice over time is voided and credited at once: one waits for the other',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'sales-tax-races',
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const tenantSlug = 'sales-tax-races';
        const app = await createComposedApplicationRuntime({
          capabilityOperationExecutorFactories: [
            INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
            ...LEDGER_CAPABILITY_EXECUTOR_FACTORIES,
          ],
          compiledApplication: openItemApplication({
            posting: true,
            tax: 'receivable',
            recognition: 'endDate',
          }),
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
            app,
            String(c.database),
            databaseUrl,
            tenantSlug,
          );
          const scope = await app.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              Promise.resolve([
                view.tenantId,
                view.environmentId,
                COMPANY,
              ] as const),
          );
          await pool.query(
            "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
            [...scope],
          );
          await pool.query(
            'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
            [...scope],
          );
          for (const [code, kind] of [
            ['1100', 'receivable'],
            ['2200', 'deferred_revenue'],
            ['4000', 'revenue'],
          ] as const)
            await pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
              [...scope, code, role(kind)],
            );
          await taxCatalog(pool, scope);
          const invoke = async (
            operation: string,
            input: Record<string, unknown>,
          ) => {
            const result = await world.invoke(operation, input as never);
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          };
          const party = randomUUID();
          await invoke('custom_account_create', {
            recordId: party,
            values: { [`${NS}field.custom_account_name`]: 'Customer' },
            relations: {},
          });
          /** One document with one taxed line, drafted; how it is issued. */
          const drafted = async (
            type: string,
            day: string,
            line: Record<string, string>,
            header: Record<string, string> = {},
            relations: Record<string, string> = {},
          ) => {
            const field = (name: string) => `${NS}field.${type}_${name}`;
            const values = (of: Record<string, string>) =>
              Object.fromEntries(
                Object.entries(of).map(([name, value]) => [field(name), value]),
              );
            const recordId = randomUUID();
            const lineId = randomUUID();
            await invoke(`${type}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: values({
                name: 'Taxed',
                currency: 'CAD',
                document_date: day,
                ...header,
              }),
              relations: {
                [`${NS}relation.${type}_account`]: party,
                ...relations,
              },
            });
            await invoke(`${type}_lines_create`, {
              recordId: lineId,
              legalEntityId: COMPANY,
              values: values({
                lines_line_number: '1',
                lines_tax_code: 'BOTH',
                ...line,
              }),
              relations: { [`${NS}relation.${type}_lines_parent`]: recordId },
            });
            const operation = `${type}_action_issue`;
            const { postingDigest } = await previewPosting(
              pool,
              world,
              operation,
              recordId,
            );
            return {
              recordId,
              issue: (total: string) =>
                invoke(operation, {
                  recordId,
                  expectedRevision: 1,
                  arguments: {
                    total,
                    postingDigest,
                    lineSetDigest: openItemLineSetDigest([
                      { recordId: lineId, revision: 1 },
                    ]),
                  },
                }),
              voided: () =>
                invoke(`${type}_action_void`, {
                  recordId,
                  expectedRevision: 2,
                  arguments: {},
                }),
            };
          };
          /** A credit note of 30.00 and its tax, drafted; how it is issued. */
          const against = async (invoiceId: string) => {
            const credit = await drafted(
              CREDIT,
              '2026-02-10',
              { lines_amount: '30', lines_item: 'Credit' },
              { tax_point: '2026-01-15' },
              { [`${NS}relation.${CREDIT}_credits_invoice`]: invoiceId },
            );
            return () => credit.issue('34.20');
          };
          const pair = async () => {
            const invoice = await drafted(INVOICE, '2026-01-15', {
              lines_amount: '90',
              lines_item: role('revenue'),
              lines_recognize_from: '2026-01-01',
              lines_recognize_until: '2026-03-31',
            });
            await invoice.issue('102.60');
            const { recordId } = invoice;
            return { invoice, recordId, credit: await against(recordId) };
          };

          await t.test('the credit note first, then the void', async () => {
            const { invoice, credit } = await pair();
            const [issued, refused, deadlocks] = await atOnce(
              pool,
              scope,
              credit,
              invoice.voided,
            );
            assert.equal(deadlocks, 0, 'ended in a deadlock (40P01)');
            assert.equal(issued, 'done');
            assert.match(refused, /recognition\.creditStands/u);
          });

          await t.test('the void first, then the credit note', async () => {
            const { invoice, credit } = await pair();
            const [voided, refused, deadlocks] = await atOnce(
              pool,
              scope,
              invoice.voided,
              credit,
            );
            assert.equal(deadlocks, 0, 'ended in a deadlock (40P01)');
            assert.equal(voided, 'done');
            assert.notEqual(refused, 'done', 'a voided invoice was credited');
          });

          await t.test('two credit notes, either one first', async () => {
            const { recordId, credit } = await pair();
            const other = await against(recordId);
            for (const [first, second] of [
              [credit, other],
              [await against(recordId), await against(recordId)],
            ] as const) {
              const [one, , deadlocks] = await atOnce(
                pool,
                scope,
                second,
                first,
              );
              assert.equal(deadlocks, 0, 'ended in a deadlock (40P01)');
              assert.equal(one, 'done');
            }
          });
        } finally {
          await app.close();
        }
      },
    );
  },
);
