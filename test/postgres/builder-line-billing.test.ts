// postgres-suite: postgres-85 (estimate 130 s)
/**
 * Use the signed-in Builder's document constructor and the Customize billing
 * chooser. Install their output as a test release with explicit permissions
 * and empty books. This exercises the operation gateway, not staff publishing.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import {
  normalizeApplicationPackage,
  openItemLineSetDigest,
} from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  CustomizationPatchSchema,
  draftLinkedDocument,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import {
  draftLineBilling,
  lineBillingKey,
  lineBillingTargets,
} from '../../packages/customization/src/document-generation-draft.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import {
  firstPartyAuthored,
  migrationsDirectory,
} from '../helpers/customization-fixture.js';
import { DOCGEN_BILL, docgenBillTypes } from '../helpers/docgen-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ns = 'northstar.app:';
const revenue = 'northstar.ledger:role.revenue';
const receivable = 'northstar.ledger:role.receivable';
const party = ns + 'entity.party';
const source = 'custom_outgoing_requests';
const b = DOCGEN_BILL;

function application() {
  const request = preparePatchForRecording(
    CustomizationPatchSchema.parse(
      draftLinkedDocument(
        firstPartyAuthored,
        ns + 'entity.location',
        'Outgoing requests',
        'number',
        {
          linesLabel: 'Entries',
          valueLabel: 'Requested',
          columns: [
            { label: 'Unit rate', format: 'exactDecimal' },
            { label: 'Charge', format: 'money' },
            { label: 'Discount', format: 'money' },
          ],
          headerReference: { label: 'Customer', target: party },
          reference: { label: 'Product', target: ns + 'entity.item' },
          stock: 'demand',
        },
      ),
    ),
  );
  // Only the invoice definition from the fixture. Link it to the same
  // counterparty type as the request, with a single revenue account.
  const invoice = preparePatchForRecording(
    CustomizationPatchSchema.parse({
      kind: 'changeSet',
      patches: [
        ...docgenBillTypes()
          .patches.slice(1, 6)
          .map((member) =>
            member.kind === 'addLink' ? { ...member, target: party } : member,
          ),
        {
          kind: 'declareOpenItemPosting',
          entity: b.invoice,
          defaultRoleId: revenue,
          allowedRoleIds: [revenue],
        },
      ],
    }),
  );
  const prepared = applyCustomizationPatches(
    firstPartyAuthored,
    [request, invoice],
    undefined,
    true,
  );
  assert.ok(
    prepared.status === 'applied',
    JSON.stringify(prepared.status === 'applied' ? null : prepared),
  );
  const targets = lineBillingTargets(
    normalizeApplicationPackage(prepared.authored),
  );
  const charge = targets.find(
    (t) =>
      t.source === ns + 'entity.' + source &&
      t.amount === ns + 'field.' + source + '_lines_charge' &&
      t.document === b.invoice,
  );
  assert.ok(charge, 'the chosen monetary field was unavailable for invoicing');
  const { member } = draftLineBilling(
    targets,
    lineBillingKey(charge),
    'Bill charges',
  );
  const configured = applyCustomizationPatches(
    firstPartyAuthored,
    [
      request,
      invoice,
      preparePatchForRecording(CustomizationPatchSchema.parse(member)),
    ],
    undefined,
    true,
  );
  assert.ok(
    configured.status === 'applied',
    JSON.stringify(configured.status === 'applied' ? null : configured),
  );
  return rentalApplication(
    configured.authored,
    customPermissionBindings(configured.authored),
  );
}

test(
  'a Builder demand document bills its chosen charge once and posts the issued invoice',
  { timeout: 900_000 },
  async () => {
    const compiledApplication = application();
    await withEphemeralPostgres(
      'builder-line-billing',
      async ({ pool, connection }) => {
        const runtime = await createComposedApplicationRuntime({
          compiledApplication,
          databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
          tenantSlug: 'builder-line-billing',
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
            async (v) => [v.tenantId, v.environmentId, COMPANY],
          );
          await pool.query(
            "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
            scope,
          );
          await pool.query(
            'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
            scope,
          );
          for (const [code, role] of [
            ['1100', receivable],
            ['4000', revenue],
          ])
            await pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
              [...scope, code, role],
            );
          const invoke = async (...args: Parameters<typeof world.invoke>) => {
            const r = await world.invoke(...args);
            assert.equal(
              r.outcome,
              'succeeded',
              args[0] + ' ' + JSON.stringify(r),
            );
            return r;
          };
          const location = randomUUID();
          await invoke('location_create', {
            recordId: location,
            relations: {},
            values: {
              [ns + 'field.location_code']: 'MAIN',
              [ns + 'field.location_name']: 'Main',
              [ns + 'field.location_type']: ns + 'option.warehouse',
            },
          });
          const customer = randomUUID();
          await invoke('party_create', {
            recordId: customer,
            values: {
              [ns + 'field.party_number']: 'C-01',
              [ns + 'field.party_name']: 'Account A',
              [ns + 'field.party_contact_summary']: 'Agreed terms',
            },
          });
          const product = randomUUID();
          await invoke('item_create', {
            recordId: product,
            relations: {},
            values: {
              [ns + 'field.item_sku']: 'UNIT-1',
              [ns + 'field.item_name']: 'Sample',
              [ns + 'field.item_base_unit']: 'EA',
            },
          });
          const { recordId } = await world.create(
            source,
            { name: 'Order 1', currency: 'CAD' },
            { customer, location },
          );
          // The agreed charge differs both from units times rate and from the
          // second monetary column. Only the selected amount may reach the books.
          await world.create(
            source + '_lines',
            {
              line_number: '1',
              description: 'Batch A',
              requested: '6',
              unit_rate: '5.5',
              charge: '33.06',
              discount: '2.41',
            },
            { parent: recordId, product },
          );
          await invoke(source + '_action_open', {
            recordId,
            expectedRevision: 1,
          });
          const generate = source + '_invoice_generate';
          const request = { recordId, expectedRevision: 2 };
          const key = { idempotencyKey: randomUUID() };
          const drafted = await invoke(generate, request, key);
          const result = drafted.capabilityResult as {
            documentId: string;
            drafted: number;
          };
          assert.equal(result.drafted, 1);
          const invoice = result.documentId;
          assert.ok(invoice);
          await invoke(generate, request, key);
          await assert.rejects(
            () => invoke(generate, request),
            /Nothing new to bill/u,
          );
          const table = (entity: string) =>
            'north_star_module.' + physicalNameFor('table', entity);
          const field = (name: string) =>
            physicalNameFor('column', b.field(name));
          const link = (id: string) =>
            physicalNameFor('column', id + '/target-record-id');
          const billLines = async () =>
            (
              await pool.query<{
                recordId: string;
                revision: number;
                parent: string;
                amount: string;
              }>(
                `SELECT record_id AS "recordId",revision::int, ${link(b.invoiceLinesParent)} AS parent,
           trim_scale(${field('invoice_lines_amount')})::text AS amount
        FROM ${table(b.invoiceLines)}
        WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND archived_at IS NULL`,
                scope,
              )
            ).rows;
          const rows = await billLines();
          assert.equal(rows.length, 1, 'a repeat created an extra line');
          const line = rows[0]!;
          assert.equal(line.parent, invoice);
          assert.equal(
            line.amount,
            '33.06',
            'billing lost the selected charge',
          );
          const journals = async () =>
            (
              await pool.query(
                `SELECT l.role_id AS role, l.side, l.amount::text AS amount
          FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
          WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.company_id=$3 AND x.record_id=$4
            AND x.reason_code='openItem.issue' AND x.entry_kind='posting' ORDER BY l.role_id`,
                [...scope, invoice],
              )
            ).rows;
          assert.deepEqual(await journals(), [], 'draft posted a journal');
          const headers = async () =>
            (
              await pool.query(
                `SELECT record_id AS id, revision::int, ${link(b.invoiceClient)} AS customer,
          ${field('invoice_currency')} AS currency, trim_scale(${field('invoice_total')})::text AS total,
          trim_scale(${field('invoice_balance')})::text AS balance
         FROM ${table(b.invoice)}
         WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND archived_at IS NULL`,
                scope,
              )
            ).rows;
          const before = await headers();
          assert.equal(before.length, 1, 'a repeat created an extra invoice');
          assert.equal(before[0].id, invoice);
          assert.equal(before[0].customer, customer);
          assert.equal(before[0].currency, 'CAD');
          const {
            rows: [today],
          } = await pool.query(
            'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
            [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
          );
          const update = await invoke('custom_invoice_update', {
            recordId: invoice,
            expectedRevision: before[0].revision,
            patch: { [b.field('invoice_document_date')]: today.day },
          });
          const issue = 'custom_invoice_action_issue';
          const preview = await previewPosting(pool, world, issue, invoice);
          const confirmation = {
            recordId: invoice,
            expectedRevision: update.readBack!.revision,
            arguments: {
              total: '33.06',
              postingDigest: preview.postingDigest,
              lineSetDigest: openItemLineSetDigest([
                { recordId: line.recordId, revision: line.revision },
              ]),
            },
          };
          const issueKey = { idempotencyKey: randomUUID() };
          await invoke(issue, confirmation, issueKey);
          await invoke(issue, confirmation, issueKey);
          assert.deepEqual(
            await journals(),
            [
              { role: receivable, side: 'D', amount: '3306' },
              { role: revenue, side: 'C', amount: '3306' },
            ],
            'invoice and journal disagree or were repeated',
          );
          const issued = await headers();
          assert.equal(issued.length, 1);
          assert.equal(issued[0].total, '33.06');
          assert.equal(issued[0].balance, '33.06');
          assert.deepEqual(await billLines(), rows);
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
