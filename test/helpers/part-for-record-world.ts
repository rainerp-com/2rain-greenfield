import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolConfig } from 'pg';
import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';
import {
  customPermissionBindings,
  deriveLineStockIds,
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
import { migrationsDirectory } from './customization-fixture.js';
import { closingOnFailure } from './closing-on-failure.js';
import { rentalApplication } from './line-totals-fixture.js';
import {
  ns,
  JOB,
  ORDER,
  ARRIVAL,
  entity,
  field,
  type Json,
  companyDay,
  AGAIN,
  SENT,
} from './part-for-record-designs.js';

/** PART-FOR-JOB-1: a runtime over those designs, with a person's steps. */
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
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
  return partForRecordSteps(runtime, storage, connection, pool);
}

/** The same steps in a business on `authored` whose owner publishes a change
 * through Customize, so that it can be rolled back and made again. */
export async function partForRecordService(
  authored: Json,
  /** Put live in the open business first; undefined: it is in the design. */
  change: unknown,
  tenantSlug: string,
  connection: PoolConfig,
  pool: Pool,
) {
  const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
  const compiledApplication = rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
  const app = await startComposedApplication({
    databaseUrl,
    tenantSlug,
    port: 0,
    compiledApplication,
  });
  return closingOnFailure(
    () => app.close(),
    async () => {
      const opened = await openCustomizeService({
        databaseUrl,
        tenantSlug,
        compiledApplication,
      });
      return closingOnFailure(
        () => opened.close(),
        async () => {
          const { service } = opened;
          const publish = async (change: unknown) => {
            const drafted = await service.draft(change, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await service.approve(drafted.patchId);
            const live = await service.activate(drafted.patchId);
            assert.equal(live.status, 'activated', JSON.stringify(live));
            return drafted;
          };
          if (change !== undefined) await publish(change);
          const { rows } = await pool.query<{ plan: StorageTargetPayloadV1 }>(
            `SELECT north_star_internal.booking_projection(tenant_id, environment_id, release_id, 'storageTargetPayload') AS plan
               FROM platform.active_release_pointers WHERE tenant_id = $1`,
            [app.runtime.identity.tenantId],
          );
          const steps = await partForRecordSteps(
            app.runtime,
            rows[0]!.plan,
            connection,
            pool,
          );
          return {
            ...steps,
            service,
            publish,
            origin: app.baseUrl,
            close: async () => {
              await opened.close();
              await app.close();
            },
          };
        },
      );
    },
  );
}

/** The same steps on a runtime that serves a release already. */
export async function partForRecordStepsOf(
  runtime: Runtime,
  connection: PoolConfig,
  pool: Pool,
) {
  const { rows } = await pool.query<{ plan: StorageTargetPayloadV1 }>(
    `SELECT north_star_internal.booking_projection(tenant_id, environment_id, release_id, 'storageTargetPayload') AS plan
       FROM platform.active_release_pointers WHERE tenant_id = $1`,
    [runtime.identity.tenantId],
  );
  return partForRecordSteps(runtime, rows[0]!.plan, connection, pool);
}

type Runtime = Awaited<ReturnType<typeof createComposedApplicationRuntime>>;
async function partForRecordSteps(
  runtime: Runtime,
  storage: StorageTargetPayloadV1,
  connection: PoolConfig,
  pool: Pool,
) {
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
  const item = (sku: string, more: Json = {}) =>
    made('item', { sku, name: `Sample ${sku}`, base_unit: 'EA', ...more });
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
    description = 'Part',
    /** DROP-SHIP-1: a price for each unit, where the design bills its lines. */
    price?: string,
  ) => {
    const { recordId } = await world.create(
      JOB,
      { name, ...(price && { currency: 'CAD' }) },
      { customer, location: main },
    );
    const lines: string[] = [];
    for (const [k, [productId, needed]] of parts.entries())
      lines.push(
        (
          await world.create(
            `${JOB}_lines`,
            {
              line_number: String(k + 1),
              description,
              needed,
              ...(price && {
                price,
                charge: String(Number(price) * Number(needed)),
              }),
            },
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
    at = main,
  ) => {
    const { recordId } = await world.create(
      ORDER,
      { name, currency: 'CAD' },
      { supplier, location: at },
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
  /** A saved order line for `line`, or the refusal it met. */
  const orderLine = (
    parent: string,
    number: number,
    productId: string,
    quantity: string,
    line: string,
  ) =>
    world.create(
      `${ORDER}_lines`,
      {
        line_number: String(number),
        description: 'Entry',
        requested: quantity,
        unit: 'EA',
        unit_rate: '1',
        amount: quantity,
      },
      { parent, product: productId, for_jobs: line },
    );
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
    // Yesterday noon of the company's own day.
    received: { readonly schemaVersion: string; readonly civil: string } = {
      schemaVersion: 'northstar.date-time-value/v1',
      civil: `${companyDay(-1)}T12:00`,
    },
  ) => {
    const { recordId } = await world.create(
      ARRIVAL,
      {
        name,
        currency: 'CAD',
        received_at: received,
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
  /** Lines of one arrival, or of one return, in the order they were made. */
  const linesOf = async (type: string, parent: string) =>
    (
      await pool.query<{ id: string }>(
        `SELECT record_id::text AS id FROM ${table(entity(`${type}_lines`)).name}
          WHERE ${table(entity(`${type}_lines`)).link(`${ns}relation.${type}_lines_parent`)} = $1
          ORDER BY ${table(entity(`${type}_lines`)).column(field(`${type}_lines_line_number`))}`,
        [parent],
      )
    ).rows.map(({ id }) => id);
  const now = (ago = 60_000) => ({
    schemaVersion: 'northstar.date-time-value/v1',
    // A minute ago by the company's own clock.
    civil: new Date(
      new Date(
        new Date(Date.now() - ago).toLocaleString('en-US', {
          timeZone: 'America/Edmonton',
        }) + ' UTC',
      ).valueOf(),
    )
      .toISOString()
      .slice(0, 16),
  });
  /** A ready return of quantities of an arrival's lines to the supplier. */
  const sendBack = async (
    arrived: string,
    orderLines: readonly string[],
    quantities: readonly (string | null)[],
    at = now(),
  ) => {
    const received = await linesOf(ARRIVAL, arrived);
    const { recordId } = await world.create(
      SENT,
      { name: 'Return', sent_back_at: at },
      { arrival: arrived },
    );
    for (const [k, quantity] of quantities.entries())
      if (quantity !== null)
        await world.create(
          `${SENT}_lines`,
          {
            line_number: String(k + 1),
            description: 'Entry',
            quantity,
            unit: 'EA',
          },
          {
            parent: recordId,
            arrival_line: received[k]!,
            order_line: orderLines[k]!,
          },
        );
    await move(SENT, recordId, 'mark_ready');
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
    pool,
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
    orderLine,
    arrival,
    /** One line's holds let go as on the reservation's own page. */
    letGo: async (line: string) => {
      const found = await pool.query<{ id: string }>(
        `SELECT record_id::text AS id FROM ${table(entity('reservation')).name}
          WHERE ${table(entity('reservation')).column(field('reservation_held_for_line'))} = $1
            AND ${table(entity('reservation')).column(field('reservation_state'))} = $2`,
        [line, `${ns}option.reservation_state_active`],
      );
      for (const { id } of found.rows)
        succeeded(
          await world.invoke('reservation_release', {
            recordId: id,
            expectedRevision: (await world.read('reservation', id)).revision,
          }),
        );
      return found.rows.length;
    },
    linesOf,
    now,
    sendBack,
    confirmSent: (id: string) =>
      posted(`${ns}operation.${SENT}_action_move_goods`, id),
    trySent: (id: string) =>
      post(`${ns}operation.${SENT}_action_move_goods`, id),
    confirmAgain: (id: string) =>
      posted(`${ns}operation.${AGAIN}_action_move_goods`, id),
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
