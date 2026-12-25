/**
 * BILL-TAKEN-1: a company with stock, a customer, two items and books, and the
 * commands of an order that is billed for what its slips took: each through
 * the operations a person's pages use. `taken-billing-fixture.ts` designs it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  customPermissionBindings,
  deriveLineStockIds,
} from '../../packages/customization/src/index.js';
import { submitCompositionAction } from '../../apps/web/src/surface-composition.js';
import { linePositionWords } from '../../apps/web/src/line-position.js';
import {
  createComposedApplicationRuntime,
  type ComposedApplicationRuntime,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { lineStockPositionRead } from '../../packages/postgres-provider/src/line-stock-position-read.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from './billing-drafts-world.js';
import { migrationsDirectory } from './customization-fixture.js';
import { rentalApplication } from './line-totals-fixture.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import { BILL, NS, ORDER } from './taken-billing-fixture.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const STOCK = deriveLineStockIds(`${NS}entity.${ORDER}_lines`);
const local = (operationId: string) =>
  operationId.slice(`${NS}operation.`.length);
const role = (name: string) => `northstar.ledger:role.${name}`;

/** Installs `authored` and arranges the company; everything closes after `run`. */
export async function withTakenBilling<T>(
  name: string,
  authored: Record<string, unknown>,
  run: (world: Awaited<ReturnType<typeof arranged>>) => Promise<T>,
): Promise<void> {
  const compiledApplication = rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
  await withEphemeralPostgres(
    name,
    async ({ pool, connection }) => {
      const runtime = await createComposedApplicationRuntime({
        compiledApplication,
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: name,
        migrationsDirectory,
        inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
        localDemoIdentity: true,
        queryPolicyNarrowing: 'none',
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
      });
      // The page reads what bills claim as the application's own login.
      const reader = new Pool({
        ...connection,
        user: 'north_star_runtime',
        max: 1,
      });
      try {
        await run(
          await arranged(
            runtime,
            pool,
            reader,
            String(connection.database),
            authored,
          ),
        );
      } finally {
        await reader.end();
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

async function arranged(
  runtime: ComposedApplicationRuntime,
  pool: Pool,
  /** The page reads as the application's own login. */
  reader: Pool,
  database: string,
  authored: Record<string, unknown>,
) {
  const world = worldOver(runtime, database);
  const scope = await runtime.entry.run(MANAGER, async (v) => [
    v.tenantId,
    v.environmentId,
    COMPANY,
  ]);
  await pool.query(
    "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
    scope,
  );
  await pool.query(
    'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
    scope,
  );
  for (const [code, kind] of [
    ['1100', 'receivable'],
    ['4000', 'revenue'],
  ] as const)
    await pool.query(
      'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
      [...scope, code, role(kind)],
    );
  const invoke = async (
    operation: string,
    input: Record<string, ImmutableJsonValue>,
  ) => {
    const r = await world.invoke(operation, input);
    assert.equal(r.outcome, 'succeeded', operation + JSON.stringify(r));
    return r;
  };
  const master = async (
    kind: string,
    values: Record<string, string>,
    relations = true,
  ) => {
    const recordId = randomUUID();
    await invoke(`${kind}_create`, {
      recordId,
      ...(relations && { relations: {} }),
      values: Object.fromEntries(
        Object.entries(values).map(([k, v]) => [`${NS}field.${kind}_${k}`, v]),
      ),
    });
    return recordId;
  };
  const location = await master('location', {
    code: 'MAIN',
    name: 'Main',
    type: `${NS}option.warehouse`,
  });
  const customer = await master(
    'party',
    { number: 'C-01', name: 'Account A', contact_summary: 'Terms' },
    false,
  );
  const product = await master('item', {
    sku: 'UNIT-1',
    name: 'Sample',
    base_unit: 'EA',
  });
  const work = await master('item', {
    sku: 'WORK-1',
    name: 'Service',
    base_unit: 'EA',
    inventory_policy: `${NS}option.item_inventory_policy_non_stocked`,
  });

  const table = (entity: string) =>
    `north_star_module.${physicalNameFor('table', `${NS}entity.${entity}`)}`;
  const col = (field: string) =>
    physicalNameFor('column', `${NS}field.${field}`);
  const link = (relation: string) =>
    physicalNameFor('column', `${NS}relation.${relation}/target-record-id`);
  const revision = async (entity: string, id: string) =>
    (
      await pool.query<{ revision: number }>(
        `SELECT revision::int FROM ${table(entity)} WHERE tenant_id=$1 AND record_id=$2`,
        [scope[0], id],
      )
    ).rows[0]!.revision;

  const confirm = async (operationId: string, id: string) => {
    const reviewed = await runtime.entry.run(MANAGER, (view) =>
      runtime.operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        id,
        COMPANY,
      ),
    );
    const result = await runtime.entry.run(MANAGER, (view) =>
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
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
  };
  /** So many of an item come into stock at the place every order takes from. */
  const stockUp = async (item: string, quantity: string) => {
    const opening = randomUUID();
    const at = new Date().toISOString();
    await world.create(
      'inventory_transaction',
      {
        actor_id: 'fixture',
        effective_at: at,
        recorded_at: at,
        reason_code: 'SETUP',
        reason_narrative: 'Opening balance',
        source_id: opening,
        source_type: 'inventoryTransaction',
        state: `${NS}option.inventory_transaction_state_draft`,
        type: `${NS}option.inventory_transaction_type_adjustment`,
      },
      {},
      opening,
    );
    await world.create(
      'inventory_transaction_line',
      {
        item_id: item,
        to_location_id: location,
        line_number: '1',
        quantity,
        unit_id: 'EA',
      },
      { transaction: opening },
    );
    const post = `${NS}operation.inventory_transaction_post`;
    if (
      await runtime.entry.run(MANAGER, async (view) =>
        requiresIssueReview(view, post),
      )
    )
      await confirm(post, opening);
    else
      await invoke('inventory_transaction_post', {
        recordId: opening,
        expectedRevision: 1,
      });
  };
  await stockUp(product, '1000');

  const order = async (
    name: string,
    lines: readonly {
      readonly quantity: string;
      readonly price: string;
      /** Left out where the line works it out. */
      readonly total?: string;
      readonly percent?: string;
      readonly agreed?: string;
      readonly perSlip: string;
      readonly item?: string;
      readonly name?: string;
    }[],
    buyer = customer,
    kind = ORDER,
    currency = 'CAD',
    /** What else is written while it is a draft. */
    asDraft?: (recordId: string) => Promise<unknown>,
  ) => {
    const { recordId } = await world.create(
      kind,
      { name, currency },
      { customer: buyer, location },
    );
    const ids: string[] = [];
    for (const [k, line] of lines.entries())
      ids.push(
        (
          await world.create(
            `${kind}_lines`,
            {
              line_number: String(k + 1),
              description:
                line.name ?? (k ? `Kit ${String(k + 1)}` : 'Seal kit'),
              requested: line.quantity,
              quote: line.price,
              ...(line.total !== undefined && { charge: line.total }),
              ...(line.percent !== undefined && {
                percent_off: line.percent,
              }),
              ...(line.agreed !== undefined && {
                agreed_total: line.agreed,
              }),
              batch_size: line.perSlip,
            },
            { parent: recordId, product: line.item ?? product },
          )
        ).recordId,
      );
    await asDraft?.(recordId);
    await invoke(`${kind}_action_open`, {
      recordId,
      expectedRevision: 1,
    });
    return { id: recordId, lines: ids };
  };
  /** Take what the order's limit lets out, and confirm the slip. */
  const ship = async (recordId: string, kind = ORDER) => {
    const stock = deriveLineStockIds(`${NS}entity.${kind}_lines`);
    const slips = stock.slipEntityId.split(':entity.')[1]!;
    await invoke(local(stock.takeOperationId), { recordId });
    const slip = (
      await pool.query<{ id: string }>(
        `SELECT record_id::text AS id FROM ${table(slips)}
          WHERE tenant_id=$1 AND ${link(`${slips}_${kind.replace('custom_', '')}`)}=$2
          ORDER BY ${col(`${slips}_taken_at`)} DESC LIMIT 1`,
        [scope[0], recordId],
      )
    ).rows[0]!.id;
    await confirm(stock.issueOperationId, slip);
    return slip;
  };
  const putBack = async (slip: string) => {
    const made = await invoke(local(STOCK.putBackOperationId), {
      recordId: slip,
    });
    await confirm(STOCK.returnOperationId, made.readBack!.recordId);
  };
  /**
   * `quantity` of a slip's only line back, by a return with a line of its own
   * (`withPartReturns`): made by hand and readied as the draft step will.
   */
  const partBack = async (order: string, slip: string, quantity: string) => {
    const operations = authored.operations as readonly {
      readonly operationId: string;
      readonly lineStock?: { readonly return: { readonly host: string } };
      readonly documentPosting?: {
        readonly state: { readonly field: string; readonly from: string };
        readonly roles: Record<string, string>;
        readonly lines: Record<string, string>;
      };
    }[];
    const { state, roles, lines } = operations.find(
      (o) => o.operationId === STOCK.returnOperationId,
    )!.documentPosting!;
    const { host } = operations.find(
      (o) => o.operationId === STOCK.takeOperationId,
    )!.lineStock!.return;
    const entity = (id: string) => id.split(':entity.')[1]!;
    const back = entity(STOCK.returnEntityId);
    const slipLines = entity(STOCK.slipLineEntityId);
    const { rows } = await pool.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${table(slipLines)} WHERE tenant_id=$1 AND ${link(`${slipLines}_parent`)}=$2`,
      [scope[0], slip],
    );
    const recordId = randomUUID();
    await invoke(`${back}_create`, {
      recordId,
      legalEntityId: COMPANY,
      values: {
        [`${NS}field.${back}_name`]: 'Return',
        [roles.effectiveAt!]: new Date().toISOString(),
      },
      relations: { [roles.originalIssue!]: slip, [host]: order },
    });
    await invoke(`${entity(lines.entity!)}_create`, {
      recordId: randomUUID(),
      legalEntityId: COMPANY,
      values: {
        [`${NS}field.${entity(lines.entity!)}_line_number`]: '1',
        [lines.quantity!]: quantity,
      },
      relations: {
        [lines.relation!]: recordId,
        [lines.originalLine!]: rows[0]!.id,
      },
    });
    await pool.query(
      `UPDATE ${table(back)} SET ${physicalNameFor('column', state.field)}=$3 WHERE tenant_id=$1 AND record_id=$2`,
      [scope[0], recordId, state.from],
    );
    await confirm(STOCK.returnOperationId, recordId);
  };
  const press = async (recordId: string, kind = ORDER) =>
    (
      await invoke(`${kind}_customer_bill_generate`, {
        recordId,
        expectedRevision: await revision(kind, recordId),
      })
    ).capabilityResult as {
      documentId: string | null;
      drafted: number;
      withdrawn: number;
      notes: string[];
    };
  const positions = lineStockPositionRead(runtime.queryGateway, reader);
  /** The record page's own button: what is read before and after it. */
  const pressPage = async (recordId: string, kind = ORDER) => {
    const billing = `${NS}operation.${kind}_customer_bill_generate`;
    let token = '';
    const post = (submission: Record<string, string>) =>
      runtime.entry.run(MANAGER, async (view) => {
        const surface = readCompiledSurfaceManifest(view).surfaces.find(
          (s) =>
            s.surfaceRole === 'record' &&
            s.composition?.actions.some((a) =>
              a.steps.some((x) => x.operation.targetId === billing),
            ),
        )!;
        const action = surface.composition!.actions.find((a) =>
          a.steps.some((x) => x.operation.targetId === billing),
        )!;
        const { html } = await submitCompositionAction(
          view,
          surface,
          `/?surface=${encodeURIComponent(surface.surfaceId)}&record=${recordId}&${encodeURIComponent(`${NS}parameter.${kind}_get_legal_entity_scope`)}=${COMPANY}`,
          {
            compositionAction: action.actionId,
            ...(token && { taskToken: token }),
            ...submission,
          },
          {
            queryGateway: runtime.queryGateway,
            operationGateway: runtime.operationGateway,
            operationMediation: runtime.operationMediation,
            lineStockPosition: positions,
          },
          (html, _data, statusCode) => ({ html, statusCode }),
        );
        token = /name="taskToken" value="([^"]+)"/u.exec(html)?.[1] ?? token;
        return html;
      });
    await post({});
    const review = await post({ taskStage: 'prepare' });
    const preparedId = /name="preparedId" value="([^"]+)"/u.exec(review)?.[1];
    assert.ok(preparedId, review.slice(-1500));
    return {
      review,
      result: () => post({ taskStage: 'confirm', preparedId }),
    };
  };
  /** What the record page says under its table of owed stock. */
  const pageNotes = async (recordId: string, kind = ORDER) => {
    const [table] = await runtime.entry.run(MANAGER, (view) =>
      positions(view, COMPANY, {
        entityId: `${NS}entity.${kind}`,
        recordId,
      }),
    );
    return linePositionWords(table!)?.notes ?? [];
  };
  // The Builder's order closes its lines once it is Open; an owner's own
  // lifecycle may not. The stored edit is made here directly.
  const editLine = (lineId: string, patch: Record<string, string>) =>
    pool.query(
      `UPDATE ${table(`${ORDER}_lines`)} SET revision=revision+1, ${Object.keys(
        patch,
      )
        .map((k, n) => `${col(`${ORDER}_lines_${k}`)}=$${String(n + 3)}`)
        .join(', ')} WHERE tenant_id=$1 AND record_id=$2`,
      [scope[0], lineId, ...Object.values(patch)],
    );
  const refusal = async (run: Promise<unknown>) => {
    try {
      await run;
    } catch (error) {
      return (error as Error).message;
    }
    return 'accepted';
  };
  const billLines = async (bill: string) =>
    (
      await pool.query<{
        id: string;
        revision: number;
        item: string;
        amount: string;
      }>(
        `SELECT record_id::text AS id, revision::int, ${col(`${BILL}_lines_item`)} AS item,
                ${col(`${BILL}_lines_amount`)}::text AS amount
           FROM ${table(`${BILL}_lines`)}
          WHERE tenant_id=$1 AND ${link(`${BILL}_lines_parent`)}=$2 AND archived_at IS NULL
          ORDER BY 3`,
        [scope[0], bill],
      )
    ).rows;
  const shown = async (bill: string) =>
    (await billLines(bill)).map((l) => [l.item, l.amount]);
  const today = (
    await pool.query<{ day: string }>(
      'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
      [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
    )
  ).rows[0]!.day;
  const issue = async (bill: string, total: string) => {
    await invoke(`${BILL}_update`, {
      recordId: bill,
      expectedRevision: await revision(BILL, bill),
      patch: { [`${NS}field.${BILL}_document_date`]: today },
    });
    const operation = `${BILL}_action_issue`;
    await invoke(operation, {
      recordId: bill,
      expectedRevision: await revision(BILL, bill),
      arguments: {
        total,
        postingDigest: (await previewPosting(pool, world, operation, bill))
          .postingDigest,
        lineSetDigest: openItemLineSetDigest(
          (await billLines(bill)).map((l) => ({
            recordId: l.id,
            revision: l.revision,
          })),
        ),
      },
    });
  };
  const revenue = async () =>
    (
      await pool.query<{ net: string }>(
        `SELECT coalesce(sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END),0)::text AS net
           FROM platform.ledger_lines l WHERE l.tenant_id=$1 AND l.role_id=$2`,
        [scope[0], role('revenue')],
      )
    ).rows[0]!.net;
  const ten = {
    quantity: '10',
    price: '5',
    total: '50',
    perSlip: '7',
  };

  return {
    runtime,
    pool,
    /** The application's own login, one connection. */
    reader,
    world,
    scope,
    invoke,
    master,
    stockUp,
    location,
    customer,
    product,
    work,
    table,
    col,
    link,
    revision,
    confirm,
    order,
    ship,
    putBack,
    partBack,
    press,
    positions,
    pressPage,
    pageNotes,
    editLine,
    refusal,
    billLines,
    shown,
    today,
    issue,
    revenue,
    ten,
  };
}
