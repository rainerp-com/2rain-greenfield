// postgres-suite: postgres-119 (estimate 170 s)
/**
 * COST-OBJECT-SOURCES-1: a part taken from stock counts on the record it was
 * taken for. An owner-built record type, marked as a cost object, takes its
 * lines from stock with cost and declares `costObjectLink: 'record'`. The
 * take's cost-of-sales line stores the record (at the cost the inventory
 * engine froze), a put back reverses it on the same record, and the record's
 * own panel shows it once, as parts. Without stock accounting nothing posts
 * and the panel counts the part as not included.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Pool } from 'pg';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { renderRecordProfitability } from '../../apps/web/src/component-registry.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  CustomizationPatchSchema,
  draftLinkedDocument,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { fulfillRequest } from '../helpers/builder-fulfillment.js';
import {
  enrolBuilderBooks,
  withReceiptBooks,
} from '../helpers/builder-stock-books.js';
import {
  firstPartyAuthored,
  migrationsDirectory,
} from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ns = 'northstar.app:';
const source = 'custom_outgoing_requests';
const entity = ns + 'entity.' + source;
const party = ns + 'entity.party';
type Json = Record<string, unknown>;

/** The Builder's "lines take stock with cost" record type, marked as a cost
 * object, whose take records its cost on the record. */
function application(enrolled: boolean) {
  const drafted = CustomizationPatchSchema.parse(
    draftLinkedDocument(
      firstPartyAuthored,
      ns + 'entity.location',
      'Outgoing requests',
      'number',
      {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        columns: [{ label: 'Charge', format: 'money' }],
        headerReference: { label: 'Customer', target: party },
        reference: { label: 'Product', target: ns + 'entity.item' },
        stock: 'demandAndTakeWithCost',
      },
    ),
  ) as Json;
  assert.equal(drafted.kind, 'changeSet');
  const members = drafted.patches as Json[];
  const at = members.findIndex((m) => m.kind === 'declareLineStock');
  assert.ok(at > 0, 'the Builder drafted no line stock');
  assert.equal(members[at]!.costing, 'withCost');
  const change = CustomizationPatchSchema.parse({
    ...drafted,
    patches: [
      ...members.slice(0, at),
      {
        kind: 'declareJournalCostObject',
        entityId: entity,
        scope: 'line',
        relationId: ns + 'relation.custom_journal_outgoing_request',
        operationId: ns + 'operation.bookkeeping_draft_post',
      },
      { ...members[at], costObjectLink: 'record' },
      ...members.slice(at + 1),
    ],
  });
  const configured = applyCustomizationPatches(
    firstPartyAuthored,
    [preparePatchForRecording(change)],
    undefined,
    true,
  );
  assert.ok(
    configured.status === 'applied',
    JSON.stringify(configured.status === 'applied' ? null : configured),
  );
  const issue = (configured.authored.operations as Json[]).find(
    (o) =>
      (o.documentPosting as Json | undefined)?.effect === 'issue' &&
      String(o.operationId).includes(source),
  )?.documentPosting as Json | undefined;
  assert.ok(issue?.costObjectLink, 'the issue does not name its record');
  assert.equal(issue.costObjectLink, (issue.roles as Json).costObject);
  return rentalApplication(
    enrolled ? withReceiptBooks(configured.authored) : configured.authored,
    customPermissionBindings(configured.authored),
  );
}

async function journey(
  enrolled: boolean,
  run: (ctx: {
    pool: Pool;
    scope: string[];
    recordId: string;
    panel: () => Promise<Json>;
    returnStock: () => Promise<unknown>;
  }) => Promise<void>,
) {
  const compiledApplication = application(enrolled);
  await withEphemeralPostgres(
    'stock-issue-cost-object',
    async ({ pool, connection }) => {
      const runtime = await createComposedApplicationRuntime({
        compiledApplication,
        databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
        tenantSlug: 'stock-issue-cost-object',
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
        const invoke = async (...args: Parameters<typeof world.invoke>) => {
          const r = await world.invoke(...args);
          assert.equal(r.outcome, 'succeeded', args[0] + JSON.stringify(r));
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
          { name: 'Job 1', currency: 'CAD' },
          { customer, location },
        );
        const { recordId: requestLine } = await world.create(
          source + '_lines',
          {
            line_number: '1',
            description: 'Part',
            requested: '6',
            charge: '33.06',
          },
          { parent: recordId, product },
        );
        await invoke(source + '_action_open', {
          recordId,
          expectedRevision: 1,
        });
        const books = enrolled
          ? await enrolBuilderBooks(pool, scope, false)
          : undefined;
        const { returnStock } = await fulfillRequest(
          world,
          pool,
          scope,
          source,
          recordId,
          requestLine,
          product,
          location,
          true,
          books,
          {
            product: 'Sample (UNIT-1)',
            location: 'Main (MAIN)',
            record: 'Job 1',
          },
        );
        const panel = async () =>
          (await world.read(source, recordId)).costObjectProfitAndLoss as Json;
        await run({ pool, scope, recordId, panel, returnStock });
      } finally {
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

/** Every stock journal line of the company, with the record it names. */
const stockLines = async (pool: Pool, scope: string[]) =>
  (
    await pool.query<{
      reason: string;
      role: string;
      side: string;
      amount: string;
      member: Json[] | null;
    }>(
      `SELECT x.reason_code AS reason,l.role_id AS role,l.side,l.amount::text AS amount,s.members AS member
         FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
         LEFT JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
           (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
        WHERE (x.tenant_id,x.environment_id,x.company_id)=($1,$2,$3) AND x.reason_code IN ('stock.shipment','stock.shipmentMirror')
        ORDER BY x.entry_number,l.line_number`,
      scope,
    )
  ).rows;

test(
  'a take with stock accounting records its cost on its record, once, and a put back reverses it there',
  { timeout: 900_000 },
  async (t) => {
    await journey(
      true,
      async ({ pool, scope, recordId, panel, returnStock }) => {
        const member = [
          { dimensionId: 'costObject', entityId: entity, recordId },
        ];
        const asset = 'northstar.ledger:role.inventory_asset';
        const cost = 'northstar.ledger:role.cost_of_sales';
        await t.test(
          'the take stores its record on the cost line',
          async () => {
            assert.deepEqual(
              await stockLines(pool, scope),
              [
                {
                  reason: 'stock.shipment',
                  role: cost,
                  side: 'D',
                  amount: '1500',
                  member,
                },
                {
                  reason: 'stock.shipment',
                  role: asset,
                  side: 'C',
                  amount: '1500',
                  member: null,
                },
              ],
              'the cost line lost its record',
            );
          },
        );
        await t.test('the panel counts the part once, as parts', async () => {
          const pl = await panel();
          assert.equal(pl.status, 'available', JSON.stringify(pl));
          assert.deepEqual(
            [pl.totals, pl.partsNotIncluded, pl.sources],
            [
              [
                {
                  currency: 'CAD',
                  revenue: '0.00',
                  parts: '15.00',
                  otherCost: '0.00',
                  cost: '15.00',
                  margin: '-15.00',
                },
              ],
              0,
              ['stock'],
            ],
            'the panel counted a part twice or left it out',
          );
          const html = renderRecordProfitability(pl as never);
          assert.match(html, /the cost of parts taken from stock for it/u);
          assert.match(
            html,
            /<td>CAD<\/td><td>0\.00<\/td><td>15\.00<\/td><td>0\.00<\/td><td>15\.00<\/td><td>-15\.00<\/td>/u,
          );
          assert.match(html, /<td>Stock taken<\/td>/u);
        });
        await t.test(
          'a put back reverses the cost on the same record',
          async () => {
            await returnStock();
            assert.deepEqual(
              (await stockLines(pool, scope)).slice(2),
              [
                {
                  reason: 'stock.shipmentMirror',
                  role: cost,
                  side: 'C',
                  amount: '1500',
                  member,
                },
                {
                  reason: 'stock.shipmentMirror',
                  role: asset,
                  side: 'D',
                  amount: '1500',
                  member: null,
                },
              ],
              'the return credited another record',
            );
            const pl = await panel();
            assert.deepEqual(
              [
                (pl.totals as Json[]).map((x) => [x.parts, x.cost]),
                (pl.postings as Json[]).map((p) => [
                  p.source,
                  p.side,
                  p.amount,
                ]),
                pl.partsNotIncluded,
              ],
              [
                [['0.00', '0.00']],
                [
                  ['stock', 'debit', '15.00'],
                  ['stock', 'credit', '15.00'],
                ],
                0,
              ],
              'the put back did not net the part on its record',
            );
          },
        );
      },
    );
  },
);

test(
  'without stock accounting a take posts nothing and the panel says its part cost is not included',
  { timeout: 900_000 },
  async () => {
    await journey(false, async ({ pool, scope, panel }) => {
      assert.deepEqual(await stockLines(pool, scope), [], 'a take posted');
      const pl = await panel();
      assert.equal(pl.status, 'available', JSON.stringify(pl));
      assert.deepEqual(
        [pl.totals, pl.partsNotIncluded],
        [[], 1],
        'the panel did not count the part as not included',
      );
      assert.match(
        renderRecordProfitability(pl as never),
        /1 part line taken from stock for this record has no cost here/u,
      );
    });
  },
);
