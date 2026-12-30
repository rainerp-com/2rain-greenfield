// postgres-suite: postgres-235 (estimate 405 s)
/**
 * INVENTORY-FOR-CUSTOM-APPS-2: entered units end to end. A priced receipt
 * drafted by the Builder form (its own "Entered unit cost" field, not a
 * hand-built one) takes one case of 12 at 10.00, stores 12 each at
 * 0.833333333333333333 and posts 12 each valued 10.00; a shipment line in
 * cases is taken by its slip in each.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Pool } from 'pg';
import { draftLinkedDocument } from '../../packages/customization/src/linked-document-draft.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  ensureScope,
  parseCompiledApplication,
  provisionLocalDemoAuthorization,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { releasePolicyBindings } from '../../packages/postgres-provider/src/serving-gateways.js';
import {
  applyCustomizationPatches,
  preparePatchForRecording,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { lineStockPositionRead } from '../../packages/postgres-provider/src/line-stock-position-read.js';
import { LINE_STOCK_DRAFT_FACTORY } from '../../packages/postgres-provider/src/line-stock-draft.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  ENTERED,
  patch,
  pricedReceiptFixture,
} from '../helpers/entered-units-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ns = 'northstar.app:';
const field = (local: string) => `${ns}field.custom_${local}`;
const relation = (local: string) => `${ns}relation.custom_${local}`;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
type Json = Record<string, unknown>;
type World = Awaited<ReturnType<typeof setup>>;

/** The priced receipt exactly as the Builder form drafts it in any unit,
 * and with `shipment` a record whose lines take stock, drafted by the same
 * form in any unit. */
function formApplication(shipment = false) {
  const { authored, source, receipt } = pricedReceiptFixture(undefined, {
    enteredUnits: true,
  });
  const chain: CustomizationPatch[] = [source, receipt];
  if (shipment) {
    const before = applyCustomizationPatches(authored, chain, undefined, true);
    assert.ok(before.status === 'applied', JSON.stringify(before));
    const drafted = draftLinkedDocument(
      before.authored as Json,
      ns + 'entity.location',
      'Shipment',
      'exactDecimal',
      {
        linesLabel: 'Entries',
        valueLabel: 'Shipped',
        reference: { target: ns + 'entity.item', label: 'Product' },
        stock: true,
        enteredUnits: true,
      },
    );
    chain.push(preparePatchForRecording(patch(drafted)));
  }
  const applied = applyCustomizationPatches(authored, chain, undefined, true);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return {
    authored: applied.authored as Json,
    bindings: applied.permissionBindings,
  };
}

async function withWorld(
  tenantSlug: string,
  application: { authored: Json; bindings: unknown },
  body: (w: Awaited<ReturnType<typeof setup>>) => Promise<void>,
) {
  const compiledApplication = rentalApplication(
    application.authored as never,
    application.bindings as never,
  );
  await withEphemeralPostgres(
    tenantSlug,
    async ({ pool, connection }) => {
      const client = await pool.connect();
      try {
        await runMigrations(client, await loadMigrations('db/migrations'));
      } finally {
        client.release();
      }
      const scope = await ensureScope(pool, tenantSlug, 'production');
      const parsed = parseCompiledApplication(compiledApplication);
      await provisionLocalDemoAuthorization(
        pool,
        scope.runtime,
        releasePolicyBindings(
          parsed.application.normalizedDefinitionBytes,
          true,
        ),
      );
      const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
      const runtime = await startRuntime(databaseUrl, tenantSlug, {
        compiledApplication,
        capabilityOperationExecutorFactories: [
          INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
          RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
          LINE_STOCK_DRAFT_FACTORY,
        ],
      });
      try {
        await body(await setup(runtime, pool, String(connection.database)));
      } finally {
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

async function setup(
  runtime: Parameters<typeof worldOver>[0],
  pool: Pool,
  database: string,
) {
  const world = worldOver(runtime, database);
  const create = async (
    operation: string,
    values: Record<string, ImmutableJsonValue>,
    relations: Record<string, string> = {},
    company: boolean = true,
  ) => {
    const recordId = randomUUID();
    const result = await world.invoke(operation, {
      recordId,
      ...(company ? { legalEntityId: COMPANY } : {}),
      values,
      relations,
    });
    assert.equal(
      result.outcome,
      'succeeded',
      operation + ' ' + JSON.stringify(result),
    );
    return recordId;
  };
  const invoke = async (
    operation: string,
    input: Record<string, ImmutableJsonValue>,
  ) => {
    const result = await world.invoke(operation, input);
    assert.equal(
      result.outcome,
      'succeeded',
      operation + ' ' + JSON.stringify(result),
    );
    return result;
  };
  /** Prepare the kernel's review of a stock document and confirm it. */
  const confirm = async (local: string, recordId: string) => {
    const operationId = ns + 'operation.' + local;
    const reviewed = await runtime.entry.run(MANAGER, (view) =>
      runtime.operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        recordId,
        COMPANY,
      ),
    );
    const posted = await runtime.entry.run(MANAGER, (view) =>
      runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: reviewed.review.input,
          confirmationGrant: reviewed.grant,
          idempotencyKey: randomUUID(),
        },
        runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
    assert.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
    return reviewed;
  };
  const location = await create(
    'location_create',
    {
      [ns + 'field.location_code']: 'EU-MAIN',
      [ns + 'field.location_name']: 'Main',
      [ns + 'field.location_type']: ns + 'option.warehouse',
    },
    {},
    false,
  );
  const item = await create(
    'item_create',
    {
      [ns + 'field.item_sku']: 'EU-GLOVE',
      [ns + 'field.item_name']: 'Gloves',
      [ns + 'field.item_base_unit']: 'EA',
      [ns + 'field.item_inventory_policy']:
        ns + 'option.item_inventory_policy_stocked',
    },
    {},
    false,
  );
  const unit = (code: string) =>
    create(
      'custom_unit_create',
      {
        [field('unit_code')]: code,
        [field('unit_name')]: code,
        [field('unit_places')]: '0',
      },
      {},
      false,
    );
  const each = await unit('EA');
  const caseUnit = await unit('CS');
  const packUnit = await unit('PK');
  const conversion = (perCase: string, from = caseUnit) =>
    create(
      'custom_unit_conversion_create',
      {
        [field('unit_conversion_name')]: 'Pack of ' + perCase,
        [field('unit_conversion_stock_units')]: perCase,
        [field('unit_conversion_entered_units')]: '1',
      },
      {
        [relation('unit_conversion_from_unit')]: from,
        [relation('unit_conversion_to_unit')]: each,
        [relation('unit_conversion_item')]: item,
      },
    );
  /** The stock movements a document posted, from the kernel's facts. */
  const movements = async (recordId: string) =>
    (
      await pool.query(
        `SELECT m.effect, m.base_unit_id AS unit, trim_scale(m.quantity_delta)::text AS quantity,
                c.minor_delta::text AS minor, c.unit_cost, c.value_delta
           FROM platform.inventory_movement_facts m
           LEFT JOIN platform.inventory_cost_components c USING (tenant_id,environment_id,company_id,movement_id)
          WHERE m.source_record_id=$1 AND m.item_id=$2`,
        [recordId, item],
      )
    ).rows;
  /** What the record page shows of its stock lines. */
  const figures = (entityId: string, recordId: string) =>
    runtime.entry.run(MANAGER, (view) =>
      lineStockPositionRead(runtime.queryGateway)(view, COMPANY, {
        entityId,
        recordId,
      }),
    );
  return {
    world,
    figures,
    pool,
    create,
    invoke,
    confirm,
    location,
    item,
    conversion,
    packUnit,
    movements,
  };
}

/** Receive one case of 12 at 10.00 through the form-drafted receipt and
 * post it: 12 each, valued 10.00. */
async function receiveCase(w: World) {
  await w.conversion('12');
  const request = await w.create(
    'custom_source_requests_create',
    { [field('source_requests_name')]: 'Request 1' },
    { [relation('source_requests_location')]: w.location },
  );
  const requestLine = await w.create(
    'custom_source_requests_lines_create',
    {
      [field('source_requests_lines_line_number')]: '1',
      [field('source_requests_lines_description')]: 'Gloves',
      [field('source_requests_lines_requested')]: '24',
      [field('source_requests_lines_unit')]: 'EA',
    },
    {
      [relation('source_requests_lines_parent')]: request,
      [relation('source_requests_lines_product')]: w.item,
    },
  );
  await w.invoke('custom_source_requests_action_open', {
    recordId: request,
    expectedRevision: 1,
  });
  const day = new Date();
  day.setUTCDate(day.getUTCDate() - 1);
  const arrival = () =>
    w.create(
      'custom_arrivals_create',
      {
        [field('arrivals_name')]: 'Arrival',
        [field('arrivals_currency')]: 'CAD',
        [field('arrivals_received_at')]: {
          schemaVersion: 'northstar.date-time-value/v1',
          civil: day.toISOString().slice(0, 10) + 'T12:00',
          zone: 'America/Edmonton',
        },
      },
      {
        [relation('arrivals_location')]: w.location,
        [relation('arrivals_source')]: request,
      },
    );
  const line = (receipt: string, values: Record<string, ImmutableJsonValue>) =>
    w.create(
      'custom_arrivals_lines_create',
      {
        [field('arrivals_lines_line_number')]: '1',
        [field('arrivals_lines_description')]: 'Gloves',
        ...values,
      },
      {
        [relation('arrivals_lines_parent')]: receipt,
        [relation('arrivals_lines_product')]: w.item,
        [relation('arrivals_lines_stock_location')]: w.location,
        [relation('arrivals_lines_origin')]: requestLine,
      },
    );
  const column = (id: string) => '"' + physicalNameFor('column', id) + '"';
  const stored = async (recordId: string) =>
    (
      await w.pool.query(
        `SELECT trim_scale(${column(ENTERED.stockQuantity)})::text AS quantity,
          ${column(ENTERED.stockUnit)} AS unit,
          trim_scale(${column(ENTERED.stockCost)})::text AS cost,
          trim_scale(${column(ENTERED.quantity)})::text AS entered,
          trim_scale(${column(ENTERED.unitCost)})::text AS price
        FROM north_star_module."${physicalNameFor('table', ENTERED.line)}" WHERE record_id=$1`,
        [recordId],
      )
    ).rows[0];

  // A line typed directly in each, then saved with a new stock
  // quantity and the entered pair cleared, keeps its price per each.
  const draft = await arrival();
  const direct = await line(draft, {
    [ENTERED.stockQuantity]: '5',
    [ENTERED.unitCost]: '1.25',
  });
  assert.deepEqual(await stored(direct), {
    quantity: '5',
    unit: 'EA',
    cost: '1.25',
    entered: null,
    price: '1.25',
  });
  await w.invoke('custom_arrivals_lines_update', {
    recordId: direct,
    expectedRevision: 1,
    patch: {
      [ENTERED.quantity]: null,
      [ENTERED.unit]: null,
      [ENTERED.stockQuantity]: '6',
    },
  });
  assert.deepEqual(
    await stored(direct),
    {
      quantity: '6',
      unit: 'EA',
      cost: '1.25',
      entered: null,
      price: '1.25',
    },
    'a direct line lost its typed price when saved again',
  );

  // One case of 12 at 10.00, through the form's own price field.
  const receipt = await arrival();
  const cased = await line(receipt, {
    [ENTERED.quantity]: '1',
    [ENTERED.unit]: 'CS',
    [ENTERED.unitCost]: '10',
  });
  assert.deepEqual(
    await stored(cased),
    {
      quantity: '12',
      unit: 'EA',
      cost: '0.833333333333333333',
      entered: '1',
      price: '10',
    },
    'the form-drafted receipt did not convert one case of 12 at 10.00',
  );
  await w.invoke('custom_arrivals_action_mark_ready', {
    recordId: receipt,
    expectedRevision: 1,
  });
  const reviewed = await w.confirm(
    'custom_arrivals_action_receive_stock',
    receipt,
  );
  assert.equal(reviewed.review.rows[0]?.[2], '12');
  assert.equal(reviewed.review.rows[0]?.[3], 'EA');
  // 12 x 0.833333333333333333 = 9.999999999999999996 stays in the
  // exact value fact; the receipt's one rounding books 10.00.
  assert.deepEqual(
    await w.movements(receipt),
    [
      {
        effect: 'receive',
        unit: 'EA',
        quantity: '12',
        minor: '1000',
        unit_cost: {
          n: '833333333333333333',
          d: '1000000000000000000',
        },
        value_delta: {
          n: '2499999999999999999',
          d: '250000000000000000',
        },
      },
    ],
    'the receipt did not post 12 each valued 10.00',
  );
}

test(
  'a form-drafted receipt of one case of 12 at 10.00 stores 12 each and posts them valued 10.00',
  { timeout: 900_000 },
  async () => {
    await withWorld('entered-units-post', formApplication(), receiveCase);
  },
);

test(
  'stock received in cases leaves by a slip of a shipment entered in packs, in each',
  { timeout: 900_000 },
  async () => {
    await withWorld('entered-units-slip', formApplication(true), async (w) => {
      await receiveCase(w);
      await w.conversion('4', w.packUnit);
      const shipment = await w.create(
        'custom_shipment_create',
        { [field('shipment_name')]: 'Shipment 1' },
        { [relation('shipment_location')]: w.location },
      );
      await w.create(
        'custom_shipment_lines_create',
        {
          [field('shipment_lines_line_number')]: '1',
          [field('shipment_lines_description')]: 'Gloves',
          [field('shipment_lines_entered_quantity')]: '2',
          [field('shipment_lines_entered_unit')]: 'PK',
        },
        {
          [relation('shipment_lines_parent')]: shipment,
          [relation('shipment_lines_product')]: w.item,
        },
      );
      // Two packs of 4 read 8 EA, never a bare 8 (TAKE-QUANTITY-1).
      const [table] = await w.figures(ns + 'entity.custom_shipment', shipment);
      assert.deepEqual(
        table?.status === 'ready' &&
          table.lines.map((line) => [line.unit, line.ordered, line.owed]),
        [['EA', '8', '8']],
        'the figures do not name the stock unit',
      );
      await w.invoke('custom_shipment_lines_stock_draft_take', {
        recordId: shipment,
      });
      const slips = await w.world.list(
        ns + 'query.custom_shipment_lines_stock_slip_list',
      );
      assert.equal(
        slips.length,
        1,
        'Take did not prepare one slip: ' +
          JSON.stringify(slips).slice(0, 2000),
      );
      const slipLines = await w.world.list(
        ns + 'query.custom_shipment_lines_stock_slip_lines_list',
      );
      assert.deepEqual(
        slipLines.map((row) => ({
          quantity:
            row.values[field('shipment_lines_stock_slip_lines_quantity')],
          unit: row.values[field('shipment_lines_stock_slip_lines_unit')],
        })),
        [{ quantity: '8.000000000', unit: 'EA' }],
        'the slip did not copy the converted quantity',
      );
      await w.confirm(
        'custom_shipment_lines_stock_slip_take',
        slips[0]!.recordId,
      );
      assert.deepEqual(
        (await w.movements(slips[0]!.recordId)).map((m) => ({
          effect: m.effect,
          unit: m.unit,
          quantity: m.quantity,
        })),
        [{ effect: 'issue', unit: 'EA', quantity: '-8' }],
        'the slip did not take 8 each for two packs of 4',
      );
    });
  },
);
