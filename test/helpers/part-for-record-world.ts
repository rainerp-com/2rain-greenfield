import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolConfig } from 'pg';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  CustomizationPatchSchema,
  deriveLineStockIds,
  draftLinkedDocument,
  draftRecordAdditions,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import {
  createComposedApplicationRuntime,
  parseCompiledApplication,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { projectionPayload } from '../compiler/helpers.js';
import {
  firstPartyAuthored,
  migrationsDirectory,
} from './customization-fixture.js';
import { rentalApplication } from './line-totals-fixture.js';

/**
 * PART-FOR-JOB-1: the designs an owner makes with the Builder's own forms and
 * a runtime over them: jobs whose parts are taken from stock at cost, orders
 * whose lines count as On order, arrivals matched to them, and the box that
 * lets an order be made for a job. The names are test cases only.
 */
export const ns = 'northstar.app:';
export const JOB = 'custom_jobs';
export const ORDER = 'custom_orders';
export const ARRIVAL = 'custom_arrivals';
export const entity = (local: string) => `${ns}entity.${local}`;
export const field = (local: string) => `${ns}field.${local}`;
export const relation = (local: string) => `${ns}relation.${local}`;
export const FOR_JOB = `${ORDER}_lines_for_jobs`;
export type Json = Record<string, unknown>;
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

/** The next release: one Builder change on top of `authored`. */
export function changed(authored: unknown, patch: unknown): Json {
  const applied = applyCustomizationPatches(
    authored as Record<string, unknown>,
    [preparePatchForRecording(CustomizationPatchSchema.parse(patch))],
    undefined,
    true,
  );
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return applied.authored as Json;
}

/** A day of the company's calendar, `days` from today. */
export const companyDay = (days = 0) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-CA', {
    timeZone: 'America/Edmonton',
  });

const drafted = (
  authored: unknown,
  label: string,
  document: Parameters<typeof draftLinkedDocument>[4],
) =>
  changed(
    authored,
    draftLinkedDocument(
      authored,
      entity('location'),
      label,
      'exactDecimal',
      document,
    ),
  );
const product = { label: 'Product', target: entity('item') };

/** Jobs, orders and arrivals, before anything is ordered for a job. */
export function withoutOrderingFor(holding = false): Json {
  const jobs = drafted(firstPartyAuthored, 'Jobs', {
    linesLabel: 'Parts',
    valueLabel: 'Needed',
    headerReference: { label: 'Customer', target: entity('party') },
    reference: product,
    stock: 'demandAndTakeWithCost',
    recordCost: true,
  });
  // This owner lets an open job go back to draft to change its lines.
  const reopened = changed(jobs, {
    kind: 'extendLifecycle',
    entity: entity(JOB),
    states: [],
    transitions: [{ label: 'Reopen', from: 'Open', to: 'Draft' }],
  });
  // An owner who also holds stock when a job is opened, as before.
  const held = holding
    ? changed(reopened, {
        kind: 'extendLifecycle',
        entity: entity(JOB),
        states: [],
        transitions: [],
        stock: {
          lines: relation(`${JOB}_lines_parent`),
          moves: [
            { action: 'Open', does: 'holds' },
            { action: 'Close', does: 'releases' },
            { action: 'Cancel', does: 'releases' },
          ],
          takeIn: ['Open'],
        },
      })
    : reopened;
  const orders = drafted(held, 'Orders', {
    linesLabel: 'Entries',
    valueLabel: 'Requested',
    columns: [
      { label: 'Unit', format: 'shortCode' },
      { label: 'Unit rate', format: 'exactDecimal' },
      { label: 'Amount', format: 'money' },
    ],
    headerReference: { label: 'Supplier', target: entity('party') },
    reference: product,
    stock: 'supply',
  });
  return drafted(orders, 'Arrivals', {
    linesLabel: 'Entries',
    valueLabel: 'Arrived',
    headerReference: { label: 'Source', target: entity(ORDER) },
    reference: product,
    stock: 'receiveAgainstSupplyWithCost',
  });
}

/** The same with the box ticked: an order can be made for a job. */
export function withOrderingFor(holding = false): Json {
  const base = withoutOrderingFor(holding);
  const change = draftRecordAdditions(base, entity(JOB), {
    orderedOn: { recordType: entity(ORDER), expected: true },
  });
  assert.ok(change, 'the box is not offered');
  return changed(base, change);
}

const STOCK = deriveLineStockIds(entity(JOB + '_lines'));

/** A runtime over `authored` with small steps a person would press. */
export async function partForRecordWorld(
  authored: Json,
  tenantSlug: string,
  connection: PoolConfig,
  pool: Pool,
) {
  const compiledApplication = rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
  const storage = projectionPayload<StorageTargetPayloadV1>(
    parseCompiledApplication(compiledApplication).application.compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  const runtime = await createComposedApplicationRuntime({
    compiledApplication,
    databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
    tenantSlug,
    migrationsDirectory,
    inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
    localDemoIdentity: true,
    queryPolicyNarrowing: 'none',
    capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
    providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
    writeInvariants: INVENTORY_WRITE_INVARIANTS,
  });
  const world = worldOver(runtime, String(connection.database));
  const scope = await runtime.entry.run(manager, async (v) => [
    v.tenantId,
    v.environmentId,
    COMPANY,
  ]);
  for (const sql of [
    "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
    'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
  ])
    await pool.query(sql, scope);

  const succeeded = (r: Awaited<ReturnType<typeof world.invoke>>) => {
    assert.equal(r.outcome, 'succeeded', JSON.stringify(r));
    return r.readBack!;
  };
  const made = async (local: string, values: Json) => {
    const recordId = randomUUID();
    succeeded(
      await world.invoke(local + '_create', {
        recordId,
        relations: {},
        values: Object.fromEntries(
          Object.entries(values).map(([k, v]) => [field(`${local}_${k}`), v]),
        ) as never,
      }),
    );
    return recordId;
  };
  const move = async (type: string, recordId: string, local: string) =>
    succeeded(
      await world.invoke(`${type}_action_${local}`, {
        recordId,
        expectedRevision: (await world.read(type, recordId)).revision,
      }),
    );
  /** Review one stock action and confirm it, as the page does. */
  const post = async (operationId: string, id: string) => {
    const reviewed = await runtime.entry.run(manager, (view) =>
      runtime.operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        id,
        COMPANY,
      ),
    );
    return runtime.entry.run(manager, (view) =>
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
  };
  const posted = async (operationId: string, id: string) => {
    const result = await post(operationId, id);
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
  };
  const table = (entityId: string) => {
    const found = storage.entities.find((e) => e.entityId === entityId)!;
    return {
      name: `north_star_module.${found.physicalTableName}`,
      column: (fieldId: string) =>
        found.columns.find((c) => c.canonicalFieldId === fieldId)!.physicalName,
      link: (relationId: string) =>
        storage.relations.find((r) => r.relationId === relationId)!
          .relationColumn.physicalName,
    };
  };

  const place = (code: string) =>
    made('location', { code, name: code, type: ns + 'option.warehouse' });
  const item = (sku: string) =>
    made('item', { sku, name: `Sample ${sku}`, base_unit: 'EA' });
  const supplier = await made('party', {
    number: 'S-10',
    name: 'Supplier A',
    contact_summary: 'Agreed terms',
  });
  const customer = await made('party', {
    number: 'C-10',
    name: 'Customer A',
    contact_summary: 'Agreed terms',
  });
  const main = await place('MAIN');

  /** A job with its lines (item, needed), opened unless `draft`. */
  const job = async (
    name: string,
    parts: readonly (readonly [string, string])[],
    draft = false,
  ) => {
    const { recordId } = await world.create(
      JOB,
      { name },
      { customer, location: main },
    );
    const lines: string[] = [];
    for (const [k, [productId, needed]] of parts.entries())
      lines.push(
        (
          await world.create(
            `${JOB}_lines`,
            { line_number: String(k + 1), description: 'Part', needed },
            { parent: recordId, product: productId },
          )
        ).recordId,
      );
    if (!draft) await move(JOB, recordId, 'open');
    return { recordId, lines };
  };
  /** An order with its lines, each for a job's line or for the shelf. */
  const order = async (
    name: string,
    entries: readonly {
      readonly item: string;
      readonly quantity: string;
      readonly for?: string;
      readonly rate?: string;
    }[],
    draft = false,
  ) => {
    const { recordId } = await world.create(
      ORDER,
      { name, currency: 'CAD' },
      { supplier, location: main },
    );
    const lines: string[] = [];
    for (const [k, entry] of entries.entries())
      lines.push(
        (
          await world.create(
            `${ORDER}_lines`,
            {
              line_number: String(k + 1),
              description: 'Entry',
              requested: entry.quantity,
              unit: 'EA',
              unit_rate: entry.rate ?? '1',
              amount: String(Number(entry.quantity) * Number(entry.rate ?? 1)),
            },
            {
              parent: recordId,
              product: entry.item,
              ...(entry.for && { for_jobs: entry.for }),
            },
          )
        ).recordId,
      );
    if (!draft) await move(ORDER, recordId, 'open');
    return { recordId, lines };
  };
  /** An arrival made ready, not yet received. */
  const arrival = async (
    name: string,
    source: string,
    entries: readonly {
      readonly item: string;
      readonly quantity: string;
      readonly origin: string;
      readonly cost: string;
      readonly at?: string;
    }[],
  ) => {
    const { recordId } = await world.create(
      ARRIVAL,
      {
        name,
        currency: 'CAD',
        // Yesterday noon of the company's own day.
        received_at: {
          schemaVersion: 'northstar.date-time-value/v1',
          civil: `${companyDay(-1)}T12:00`,
        },
      },
      { source, location: main },
    );
    for (const [k, entry] of entries.entries())
      await world.create(
        `${ARRIVAL}_lines`,
        {
          line_number: String(k + 1),
          description: 'Entry',
          arrived: entry.quantity,
          unit: 'EA',
          unit_cost: entry.cost,
        },
        {
          parent: recordId,
          product: entry.item,
          origin: entry.origin,
          stock_location: entry.at ?? main,
        },
      );
    await move(ARRIVAL, recordId, 'mark_ready');
    return recordId;
  };
  const RECEIVE = `${ns}operation.${ARRIVAL}_action_receive_stock`;
  /** Every live hold: whose line, how much, where. */
  const holds = async () => {
    const r = table(entity('reservation'));
    const c = (name: string) => r.column(field(`reservation_${name}`));
    const { rows } = await pool.query<{
      line: string;
      record: string;
      quantity: string;
      location: string;
    }>(
      `SELECT ${c('held_for_line')} AS line, ${c('held_for_record')} AS record,
              trim_scale(${c('quantity')})::text AS quantity,
              ${c('location_id')} AS location
         FROM ${r.name} WHERE ${c('state')} = $1 AND archived_at IS NULL
         ORDER BY 1, 3`,
      [`${ns}option.reservation_state_active`],
    );
    return rows;
  };
  const heldFor = async (line: string) =>
    (await holds())
      .filter((h) => h.line === line)
      .reduce((sum, h) => sum + Number(h.quantity), 0);
  const press = (operationId: string, input: Json) =>
    world.invoke(
      operationId.slice((ns + 'operation.').length),
      input as Record<string, ImmutableJsonValue>,
    );
  /** Take prepares a slip of what is owed; returns its ID or the refusal. */
  const takeSlip = async (recordId: string) =>
    succeeded(await press(STOCK.takeOperationId, { recordId })).recordId;
  return {
    runtime,
    storage,
    world,
    scope,
    manager,
    main,
    supplier,
    customer,
    place,
    item,
    made,
    move,
    post,
    posted,
    table,
    job,
    order,
    arrival,
    receive: (id: string) => posted(RECEIVE, id),
    tryReceive: (id: string) => post(RECEIVE, id),
    holds,
    heldFor,
    press,
    succeeded,
    takeSlip,
    confirmTake: (slip: string) => posted(STOCK.issueOperationId, slip),
    tryTake: (slip: string) => post(STOCK.issueOperationId, slip),
    setNeeded: async (line: string, needed: string) =>
      succeeded(
        await world.invoke(`${JOB}_lines_update`, {
          recordId: line,
          expectedRevision: (await world.read(`${JOB}_lines`, line)).revision,
          patch: { [field(`${JOB}_lines_needed`)]: needed },
        }),
      ),
  };
}
export type PartForRecordWorld = Awaited<ReturnType<typeof partForRecordWorld>>;
