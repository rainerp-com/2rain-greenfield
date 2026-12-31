import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { escapeIdentifier, type Pool } from 'pg';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { composedApplicationSeed } from '../../packages/domain/src/app/seed.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import {
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { migrationsDirectory } from './customization-fixture.js';
import { stockIssueApplication } from './document-stock-fixture.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';

export async function withStockDocuments(
  withReturn: boolean | 'part' | 'partNumbered',
  run: (
    world: Awaited<ReturnType<typeof prepareStockDocuments>>,
  ) => Promise<void>,
  valued = false,
  /** 'returns' enrols too, and the release also books goods sent back. */
  rails: false | 'enrol' | 'unmanaged' | 'returns' | 'purchases' = false,
  effect: 'issue' | 'receive' = 'issue',
  /** TASKS-SURVIVE-2: the runtime's confirmation grant setting. */
  confirmationGrantRows?: 'issue',
  /** STOCK-BOOKS-CARRY-2: the priced receipt declares a second price. */
  prices?: { readonly second: 'declared' },
  design?: Parameters<typeof stockIssueApplication>[5],
) {
  const f = stockIssueApplication(
      withReturn,
      valued,
      rails === 'returns' || rails === 'purchases' ? rails : !!rails,
      effect,
      prices,
      design,
    ),
    slug =
      effect === 'receive'
        ? 'document-stock-receive'
        : withReturn
          ? 'document-stock-return'
          : 'document-stock';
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
        ...(confirmationGrantRows ? { confirmationGrantRows } : {}),
      });
      try {
        await run(
          await prepareStockDocuments(
            f,
            runtime,
            pool,
            databaseUrl,
            String(connection.database),
            slug,
            effect === 'issue' && (!rails || rails === 'unmanaged'),
          ),
        );
      } finally {
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

async function prepareStockDocuments(
  f: ReturnType<typeof stockIssueApplication>,
  runtime: Awaited<ReturnType<typeof createComposedApplicationRuntime>>,
  pool: Pool,
  databaseUrl: string,
  database: string,
  slug: string,
  seedOpening: boolean,
) {
  const world = worldOver(runtime, database, databaseUrl, slug);
  const ns = 'northstar.app:';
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
  if (f.block.effect === 'issue') {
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
  }
  const scope = (
    await pool.query<{ t: string; e: string }>(
      'SELECT tenant_id AS t,environment_id AS e FROM platform.active_release_pointers LIMIT 1',
    )
  ).rows[0]!;
  const createHeader = async (
    company: string = COMPANY,
    at = new Date().toISOString(),
    id: string = randomUUID(),
  ) => {
    const res = await world.invoke(f.name + '_create', {
      recordId: id,
      legalEntityId: company,
      relations: {},
      values: {
        [field(f.name + '_kind')]: ns + 'option.' + f.name + '_kind_manual',
        [field(f.name + '_currency')]: 'CAD',
        [field(f.name + '_date')]: effective.slice(0, 10),
        [f.block.roles.effectiveAt]: at,
      },
    });
    assert.equal(res.outcome, 'succeeded');
    return id;
  };
  const createReturn = async (
    original: string,
    instant = new Date().toISOString(),
    /** RETURN-PART-1: the original line and quantity of each return line. */
    lines: readonly { line: string; quantity: string }[] = [],
  ) => {
    const returned = f.fullReturn!;
    const recordId = randomUUID();
    const created = await world.invoke(returned.name + '_create', {
      recordId,
      legalEntityId: COMPANY,
      relations: {
        [returned.block.roles.originalIssue ??
        returned.block.roles.originalReceipt]: original,
      },
      values: {
        [field(returned.name + '_kind')]:
          ns + 'option.' + returned.name + '_kind_manual',
        [field(returned.name + '_currency')]: 'CAD',
        [field(returned.name + '_date')]: effective.slice(0, 10),
        [returned.block.roles.effectiveAt]: instant,
      },
    });
    assert.equal(created.outcome, 'succeeded');
    for (const [index, { line, quantity }] of lines.entries())
      assert.equal(
        (
          await world.invoke(returned.name + '_line_create', {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [field(returned.name + '_line_number')]: String(index + 1),
              [field(returned.name + '_line_side')]:
                ns + 'option.' + returned.name + '_line_side_debit',
              // Required by the cloned line type; the return reads no unit.
              [f.block.roles.unit.replaceAll(f.name, returned.name)]: 'EA',
              [returned.block.lines.quantity]: quantity,
            },
            relations: {
              [returned.block.lines.relation]: recordId,
              [returned.block.lines.originalLine]: line,
            },
          })
        ).outcome,
        'succeeded',
      );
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
  const cost = await createHeader();
  const draft = async (
    qty: string,
    second?: { quantity: string; cost: string },
    selfCost = false,
    itemId = item,
    costRecord = cost,
    /** LOT-SERIAL-2: the lot or serial of the first line and of the second. */
    numbers: readonly string[] = [],
    /** FREIGHT-COST-1: the moment the goods left, when not now. */
    at?: string,
    /** BULK-1: its id, where the order of the ids matters. */
    ownId?: string,
  ) => {
    const id = await createHeader(COMPANY, at, ownId),
      line = randomUUID();
    const rows = [
      { id: line, quantity: qty, cost: selfCost ? id : costRecord },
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
          ...(numbers[index] !== undefined && {
            [f.block.roles.trackingNumber]: numbers[index],
          }),
        },
        relations: {
          [f.block.lines.relation]: id,
          [f.block.roles.item]: itemId,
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
    company: string = COMPANY,
  ) =>
    runtime.entry.run(manager, (view) =>
      runtime.operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        record,
        company,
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
  if (seedOpening) {
    const op = ns + 'operation.inventory_transaction_post';
    const needsReview = await runtime.entry.run(manager, async (view) =>
      requiresIssueReview(view, op),
    );
    const reviewed = needsReview ? await review(stock, op) : null;
    const result = reviewed
      ? await post(reviewed, randomUUID(), reviewed.grant, op)
      : await world.invoke('inventory_transaction_post', {
          recordId: stock,
          expectedRevision: 1,
        });
    assert.equal(result.outcome, 'succeeded');
  }
  const table = (entity: string) =>
    'north_star_module.' +
    escapeIdentifier(
      f.storage.entities.find((e) => e.entityId === entity)!.physicalTableName,
    );
  const lineTable = table(f.block.header.entity + '_line');
  const link = (id: string) =>
    escapeIdentifier(
      f.storage.relations.find((r) => r.relationId === id)!.relationColumn
        .physicalName,
    );
  return {
    f,
    runtime,
    world,
    manager,
    field,
    ns,
    scope,
    pool,
    item,
    location,
    effective,
    createHeader,
    createReturn,
    master,
    cost,
    draft,
    review,
    post,
    table,
    lineTable,
    link,
    databaseUrl,
    slug,
  };
}
