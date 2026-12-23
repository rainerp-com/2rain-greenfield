/**
 * MANY-MAKERS-1: a company with books, a client and work orders, on the design
 * of `many-makers-fixture.ts`; each command is the operation a person's page
 * uses, and every figure is read as the test's own owner.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import type { Pool } from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import * as customization from '../../packages/customization/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from './billing-drafts-world.js';
import { migrationsDirectory } from './customization-fixture.js';
import { rentalApplication } from './line-totals-fixture.js';
import { manyMakersDesign, PRESS } from './many-makers-fixture.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';

type Json = Record<string, unknown>;
const NS = 'northstar.app:';
export const MANAGER = {
  headers: { cookie: 'northstar-demo-actor=manager' },
};

/** The design as the service records it, each change against the last. */
export function designed(
  members: readonly Json[],
  from: Json = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json,
): Json {
  let authored = from;
  for (const member of members) {
    const outcome = customization.applyCustomizationPatches(authored, [
      customization.preparePatchForRecording(
        customization.CustomizationPatchSchema.parse(member),
        authored as never,
      ),
    ]);
    assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
    authored = outcome.authored as Json;
  }
  return authored;
}

export type ManyMakersWorld = Awaited<ReturnType<typeof arranged>>;

export async function withManyMakers(
  name: string,
  run: (world: ManyMakersWorld) => Promise<void>,
  members: readonly Json[] = manyMakersDesign(),
): Promise<void> {
  const authored = designed(members);
  const compiledApplication = rentalApplication(
    authored as never,
    customization.customPermissionBindings(authored),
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
      try {
        await run(await arranged(runtime, pool, String(connection.database)));
      } finally {
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

async function arranged(
  runtime: Awaited<ReturnType<typeof createComposedApplicationRuntime>>,
  pool: Pool,
  database: string,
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
      [...scope, code, `northstar.ledger:role.${kind}`],
    );
  const table = (local: string) =>
    `north_star_module.${physicalNameFor('table', `${NS}entity.custom_${local}`)}`;
  const col = (local: string) =>
    physicalNameFor('column', `${NS}field.custom_${local}`);
  const link = (local: string) =>
    physicalNameFor('column', `${NS}relation.custom_${local}/target-record-id`);
  const revision = async (local: string, id: string) =>
    (
      await pool.query<{ revision: number }>(
        `SELECT revision::int FROM ${table(local)} WHERE tenant_id=$1 AND record_id=$2`,
        [scope[0], id],
      )
    ).rows[0]!.revision;
  const invoke = async (
    operation: string,
    input: Record<string, ImmutableJsonValue>,
    options: Parameters<typeof world.invoke>[2] = {},
  ) => {
    const result = await world.invoke(operation, input, options);
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return result;
  };
  const client = (
    await invoke('custom_client_create', {
      recordId: randomUUID(),
      relations: {},
      values: { [`${NS}field.custom_client_name`]: 'Acme' },
    })
  ).readBack!.recordId;

  /** A work order with its hours [worked, rate] and its costs. */
  const order = async (
    name: string,
    hours: readonly (readonly [worked: string, rate: string])[],
    costs: readonly string[],
  ) => {
    const { recordId } = await world.create(
      'custom_work_order',
      { name, currency: 'CAD' },
      { client },
    );
    const lines = { hours: [] as string[], costs: [] as string[] };
    for (const [k, [worked, rate]] of hours.entries())
      lines.hours.push(
        (
          await world.create(
            'custom_work_order_hours',
            {
              line_number: String(k + 1),
              work: `${name} work ${String(k + 1)}`,
              worked,
              rate,
            },
            { parent: recordId },
          )
        ).recordId,
      );
    for (const [k, amount] of costs.entries())
      lines.costs.push(
        (
          await world.create(
            'custom_work_order_costs',
            {
              line_number: String(k + 1),
              what: `${name} cost ${String(k + 1)}`,
              amount,
            },
            { parent: recordId },
          )
        ).recordId,
      );
    return { id: recordId, ...lines };
  };
  const pressed = async (
    button: keyof typeof PRESS,
    recordId: string,
    idempotencyKey: string = randomUUID(),
    expectedRevision?: number,
  ) =>
    invoke(
      PRESS[button],
      {
        recordId,
        expectedRevision:
          expectedRevision ?? (await revision('work_order', recordId)),
      },
      { idempotencyKey },
    );
  /** The refusal of a press in its own words, or "accepted". */
  const refusal = async (run: Promise<unknown>) => {
    try {
      await run;
    } catch (error) {
      return (error as Error).message;
    }
    return 'accepted';
  };
  /** Every live invoice with a line of this order, the hours' first: [stage, lines as [words, amount]]. */
  const invoices = async (name: string) => {
    const { rows } = await pool.query<{
      id: string;
      state: string;
      lines: [string, string][];
    }>(
      `SELECT i.record_id::text AS id,
              split_part(i.${physicalNameFor('column', `${NS}derived_state_field.machine.custom_invoice`)},'custom_invoice_',2) AS state,
              jsonb_agg(jsonb_build_array(l.${col('invoice_lines_item')}, l.${col('invoice_lines_amount')}::numeric(20,2)::text)
                ORDER BY l.${col('invoice_lines_item')}) AS lines
         FROM ${table('invoice')} i JOIN ${table('invoice_lines')} l
           ON (l.tenant_id,l.environment_id,l.${link('invoice_lines_parent')})=(i.tenant_id,i.environment_id,i.record_id)
        WHERE i.tenant_id=$1 AND i.archived_at IS NULL AND l.archived_at IS NULL
          AND EXISTS (SELECT FROM ${table('invoice_lines')} o WHERE o.${link('invoice_lines_parent')}=i.record_id
            AND o.archived_at IS NULL AND o.${col('invoice_lines_item')} LIKE $2)
        GROUP BY 1,2 ORDER BY min(l.${col('invoice_lines_item')}) DESC, 1`,
      [scope[0], `${name} %`],
    );
    return rows;
  };
  const shown = async (name: string) =>
    (await invoices(name)).map(({ state, lines }) => [state, ...lines]);
  const today = (
    await pool.query<{ day: string }>(
      'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
      [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
    )
  ).rows[0]!.day;
  const issue = async (id: string, total: string) => {
    await invoke('custom_invoice_update', {
      recordId: id,
      expectedRevision: await revision('invoice', id),
      patch: { [`${NS}field.custom_invoice_document_date`]: today },
    });
    const { rows } = await pool.query<{ id: string; revision: number }>(
      `SELECT record_id::text AS id, revision::int FROM ${table('invoice_lines')}
        WHERE tenant_id=$1 AND ${link('invoice_lines_parent')}=$2 AND archived_at IS NULL ORDER BY 1`,
      [scope[0], id],
    );
    const operation = 'custom_invoice_action_issue';
    await invoke(operation, {
      recordId: id,
      expectedRevision: await revision('invoice', id),
      arguments: {
        total,
        postingDigest: (await previewPosting(pool, world, operation, id))
          .postingDigest,
        lineSetDigest: openItemLineSetDigest(
          rows.map((l) => ({ recordId: l.id, revision: l.revision })),
        ),
      },
    });
  };
  const voidInvoice = async (id: string) =>
    invoke('custom_invoice_action_void', {
      recordId: id,
      expectedRevision: await revision('invoice', id),
      arguments: {},
    });
  /** What the books hold as revenue, in cents. */
  const revenue = async () =>
    (
      await pool.query<{ net: string }>(
        `SELECT coalesce(sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END),0)::text AS net
           FROM platform.ledger_lines l WHERE l.tenant_id=$1 AND l.role_id='northstar.ledger:role.revenue'`,
        [scope[0]],
      )
    ).rows[0]!.net;
  /** The live requests of a work order, each with its lines, the shorter first. */
  const requests = async (orderId: string) =>
    (
      await pool.query<{ id: string; lines: string[] }>(
        `SELECT r.record_id::text AS id,
                (SELECT coalesce(jsonb_agg(l.${col('supply_request_lines_what')} ORDER BY l.${col('supply_request_lines_what')}),'[]') FROM ${table('supply_request_lines')} l
                  WHERE l.${link('supply_request_lines_parent')}=r.record_id AND l.archived_at IS NULL) AS lines
           FROM ${table('supply_request')} r
          WHERE r.tenant_id=$1 AND r.archived_at IS NULL AND r.${link('supply_request_work_order')}=$2
          ORDER BY 2`,
        [scope[0], orderId],
      )
    ).rows;
  const edit = async (
    local: string,
    recordId: string,
    patch: Record<string, ImmutableJsonValue>,
  ) =>
    invoke(`custom_${local}_update`, {
      recordId,
      expectedRevision: await revision(local, recordId),
      patch: Object.fromEntries(
        Object.entries(patch).map(([key, value]) => [
          `${NS}field.custom_${local}_${key}`,
          value,
        ]),
      ),
    });
  const archive = async (local: string, recordId: string, restore = false) =>
    invoke(`custom_${local}_${restore ? 'restore' : 'archive'}`, {
      recordId,
      expectedRevision: await revision(local, recordId),
    });
  /** Takes a request away, its lines first, as its page asks. */
  const dropRequest = async (id: string) => {
    const { rows } = await pool.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${table('supply_request_lines')}
        WHERE tenant_id=$1 AND ${link('supply_request_lines_parent')}=$2 AND archived_at IS NULL`,
      [scope[0], id],
    );
    for (const line of rows) await archive('supply_request_lines', line.id);
    await archive('supply_request', id);
  };
  return {
    dropRequest,
    runtime,
    pool,
    world,
    scope,
    client,
    table,
    col,
    link,
    revision,
    invoke,
    order,
    pressed,
    refusal,
    invoices,
    shown,
    issue,
    voidInvoice,
    revenue,
    requests,
    edit,
    archive,
  };
}
