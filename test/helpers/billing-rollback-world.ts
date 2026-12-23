/**
 * BILLING-FOLLOWUPS-1: service orders billed onto invoices, built, rolled
 * back and changed again through the Customize service a person uses
 * (`apps/api/scripts/examples/service-billing.json`), with the reads and
 * writes the rollback cases share. A test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { escapeIdentifier } from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { BillingPlanSchema } from '../../packages/canonical-model/src/billing.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import * as customization from '../../packages/customization/src/index.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { civil, outcome } from './billing-drafts-world.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';

export type Json = Record<string, unknown>;
const NS = 'northstar.app:';
export const orderField = (local: string) =>
  `${NS}field.custom_service_order_${local}`;
const INVOICE = `${NS}entity.custom_invoice`;
const LINES = `${NS}entity.custom_invoice_lines`;
const ORDER = `${NS}entity.custom_service_order`;
const example = JSON.parse(
  readFileSync('apps/api/scripts/examples/service-billing.json', 'utf8'),
) as { patches: Json[] };
const bindTime = example.patches.at(-1)!;
const timePlan = (example.patches.at(-2)! as { ratePlan: Json }).ratePlan;
const quantity = orderField('seats');

/** The record types alone, with a required quantity on the service order. */
export const recordTypes: Json[] = example.patches.slice(0, -2).map((patch) =>
  patch.label === 'Service order'
    ? {
        ...patch,
        fields: [
          ...(patch.fields as Json[]),
          { label: 'Seats', type: 'number', required: true },
        ],
      }
    : patch,
);
/** A time plan (a daily price per seat) as its own version. */
export const addTime = (id: string, more: Json = {}): Json => ({
  kind: 'addRatePlanVersion',
  schemaVersion: 'v6',
  ratePlan: { ...timePlan, id, ...more },
});
/** A plan with one one-off fee at the start, under component `feeId`. */
export const addFee = (id: string, feeId = 'cleaning', more: Json = {}): Json =>
  addTime(id, {
    slots: [{ kind: 'money', id: 'fee', currency: 'CAD', scale: 2 }],
    components: [
      {
        id: feeId,
        kind: 'fixed',
        base: 'enrollment',
        stage: 'afterCapBeforeTax',
        taxClassification: 'standard',
        amount: 'fee',
        occurrence: { kind: 'oneOff', at: 'serviceStart' },
      },
    ],
    ...more,
  });
/** One flat price for every week of the service, charged when it is over. */
export const addWeeklyFee = (
  id: string,
  feeId = 'weekly-price',
  more: Json = {},
  occurrence: Json = {},
): Json =>
  addFee(id, feeId, {
    schedule: { kind: 'fixedDays', days: 7 },
    components: [
      {
        id: feeId,
        kind: 'fixed',
        base: 'enrollment',
        stage: 'afterCapBeforeTax',
        taxClassification: 'standard',
        amount: 'fee',
        timing: { when: 'arrears' },
        occurrence: {
          kind: 'recurring',
          cadence: { kind: 'fixedDays', days: 7 },
          ...occurrence,
        },
      },
    ],
    ...more,
  });
/** Bind a plan to the service order; drafts onto the invoice unless told. */
export const bind = (
  id: string,
  {
    name,
    version = '1',
    drafts = true,
    slotId,
    timing,
  }: {
    name?: string;
    version?: string;
    drafts?: boolean;
    /** Billed from hand-over to return of this booked role. */
    slotId?: string;
    /** When a component is charged, by component ID. */
    timing?: Json;
  } = {},
): Json => ({
  ...Object.fromEntries(
    Object.entries(bindTime).filter(([key]) => drafts || key !== 'drafts'),
  ),
  roles: {
    ...(bindTime.roles as Json),
    ...(slotId === undefined && { quantity }),
  },
  ...(slotId !== undefined && {
    source: { kind: 'bookingPossession', slotId },
  }),
  ...(timing !== undefined && { timing }),
  plan: { id, version },
  ...(name !== undefined && { binding: name }),
});

/** The members that let a service order hand over and take back a unit of
 * equipment, drafted as Customize drafts them. */
export const EQUIPMENT_SLOT = `${NS}slot.custom_service_order_equipment`;
export function equipmentRole(maxBackdateDays: number): Json[] {
  const type = {
    kind: 'addRecordType',
    label: 'Equipment',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
  };
  const applied = customization.applyCustomizationPatches(
    JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Json,
    [
      customization.preparePatchForRecording(
        customization.CustomizationPatchSchema.parse({
          kind: 'changeSet',
          patches: [...recordTypes, type],
        }),
      ),
    ],
  );
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const resources = customization.bookableResourceTargets(
    applied.authored as never,
  );
  const resource = customization.draftBookableResource(resources, {
    kind: 'declareBookableResource',
    bookableResource: {
      action: 'declare',
      entityId: `${NS}entity.custom_equipment`,
    },
  });
  const slot = customization.draftBookingSlot(
    resources,
    customization.bookingOwnerTargets(applied.authored as never),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: ORDER,
        resourceEntityId: `${NS}entity.custom_equipment`,
        role: 'equipment',
        roleLabel: 'Equipment',
        fulfilment: 'tracked',
        maxBackdateDays,
      },
    },
    [resource],
  );
  return [type, resource as unknown as Json, slot as unknown as Json];
}

export type RollbackWorld = Parameters<
  Parameters<typeof withRollbackWorld>[1]
>[0];

export async function withRollbackWorld(
  slug: string,
  body: (w: Awaited<ReturnType<typeof open>>) => Promise<void>,
) {
  await withEphemeralPostgres(
    slug,
    async ({ connection, pool }) => {
      const w = await open(slug, connection, pool);
      try {
        await body(w);
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

type Ephemeral = Parameters<Parameters<typeof withEphemeralPostgres>[1]>[0];

async function open(
  slug: string,
  connection: Ephemeral['connection'],
  pool: Ephemeral['pool'],
) {
  const options = {
    databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
    tenantSlug: slug,
  };
  const app = await startComposedApplication({ ...options, port: 0 });
  const opened = await openCustomizeService(options);
  const world = worldOver(app.runtime, String(connection.database));
  const tenant = app.runtime.identity.tenantId;
  /** Every change that is live, in order: what a price is published for. */
  const live: Json[][] = [];
  const ship = async (patches: Json[]) => {
    const drafted = await opened.service.draft(
      { kind: 'changeSet', patches },
      'visualBuilder',
    );
    assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
    await opened.service.approve(drafted.patchId);
    const activated = await opened.service.activate(drafted.patchId);
    assert.equal(activated.status, 'activated', JSON.stringify(activated));
    live.push(patches);
  };
  const rollback = async () => {
    assert.equal((await opened.service.rollback()).status, 'rolledBack');
    live.pop();
  };
  const succeeded = (result: {
    outcome: string;
    readBack?: { recordId: string; revision: number } | null;
  }) => {
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return result.readBack!;
  };
  const storage = async () =>
    (
      await pool.query<{
        plan: {
          entities: {
            entityId: string;
            physicalTableName: string;
            columns: { canonicalFieldId: string; physicalName: string }[];
          }[];
          relations: {
            relationId: string;
            relationColumn: { physicalName: string };
          }[];
        };
      }>(
        `SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
           FROM platform.active_release_pointers p
           JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
           JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
           JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
            AND blob.artifact_kind = 'projectionChunk'
          WHERE p.tenant_id = $1
            AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`,
        [tenant],
      )
    ).rows[0]!.plan;
  const table = async (entityId: string) =>
    `north_star_module.${escapeIdentifier((await storage()).entities.find((e) => e.entityId === entityId)!.physicalTableName)}`;
  const revisionOf = async (entityId: string, recordId: string) =>
    Number(
      (
        await pool.query<{ revision: string }>(
          `SELECT revision::text FROM ${await table(entityId)} WHERE (tenant_id, record_id) = ($1,$2)`,
          [tenant, recordId],
        )
      ).rows[0]!.revision,
    );
  /** Every live invoice line addressed to a client. */
  const linesOf = async (client: string) => {
    const plan = await storage();
    const relation = (id: string) =>
      escapeIdentifier(
        plan.relations.find((r) => r.relationId === id)!.relationColumn
          .physicalName,
      );
    const amount = escapeIdentifier(
      plan.entities
        .find((e) => e.entityId === LINES)!
        .columns.find(
          (c) =>
            c.canonicalFieldId === `${NS}field.custom_invoice_lines_amount`,
        )!.physicalName,
    );
    return (
      await pool.query<{
        recordId: string;
        revision: number;
        invoice: string;
        amount: string;
      }>(
        `SELECT l.record_id::text AS "recordId", l.revision::int AS revision,
                n.record_id::text AS invoice, l.${amount}::text AS amount
           FROM ${await table(LINES)} l JOIN ${await table(INVOICE)} n
             ON (n.tenant_id, n.environment_id, n.record_id)
              = (l.tenant_id, l.environment_id, l.${relation(`${NS}relation.custom_invoice_lines_parent`)})
          WHERE l.tenant_id = $1 AND l.archived_at IS NULL
            AND n.${relation(`${NS}relation.custom_invoice_client`)} = $2
          ORDER BY l.${amount}, l.record_id`,
        [tenant, client],
      )
    ).rows;
  };
  /** A client's service order; 30 a day from day `starts` to day `ends`. */
  const order = async (
    name: string,
    {
      starts = -10,
      ends = -3,
      seats = '1',
      more = {},
    }: {
      starts?: number;
      ends?: number | null;
      seats?: string;
      more?: Json;
    } = {},
  ) => {
    const client = succeeded(
      await world.invoke('custom_client_create', {
        recordId: randomUUID(),
        relations: {},
        values: { [`${NS}field.custom_client_name`]: name },
      }),
    ).recordId;
    const { recordId } = succeeded(
      await world.invoke('custom_service_order_create', {
        recordId: randomUUID(),
        legalEntityId: COMPANY,
        values: {
          [orderField('name')]: 'Call-out',
          [orderField('currency')]: 'CAD',
          [quantity]: seats,
          [orderField('starts_at')]: civil(starts, true),
          ...(ends !== null && { [orderField('ends_at')]: civil(ends, true) }),
          ...more,
        } as never,
        relations: { [`${NS}relation.custom_service_order_client`]: client },
      }),
    );
    return {
      client,
      recordId,
      amounts: async () => (await linesOf(client)).map((l) => l.amount),
    };
  };
  const edit = async (recordId: string, patch: Json) => {
    succeeded(
      await world.invoke('custom_service_order_update', {
        recordId,
        expectedRevision: await revisionOf(ORDER, recordId),
        patch: patch as never,
      }),
    );
  };
  const generate = async (recordId: string) =>
    outcome(
      world.invoke('custom_service_order_billing_generate', {
        recordId,
        expectedRevision: await revisionOf(ORDER, recordId),
      }),
    );
  /** The days each standing charge line of a record is kept with, counted
   * from the record's first charged day. */
  const daysCharged = async (recordId: string) => {
    const { rows } = await pool.query<{ cents: string; covers: string[][] }>(
      `SELECT l.cents::text, l.covers
         FROM platform.billing_charge_lines l
         JOIN platform.billing_charge_sets s USING (tenant_id, environment_id, charge_set_id)
         JOIN platform.open_item_supplied_lines i USING (tenant_id, environment_id, line_id)
        WHERE s.tenant_id = $1 AND s.service_record = $2 AND i.released_at IS NULL`,
      [tenant, recordId],
    );
    const at = (instant: string) => Date.parse(instant);
    const first = Math.min(
      ...rows.flatMap((r) => r.covers.map((c) => at(c[0]!))),
    );
    return rows
      .map((r) => ({
        cents: r.cents,
        days: r.covers.map((c) =>
          c.map((instant) => Math.round((at(instant) - first) / 86_400_000)),
        ),
      }))
      .sort((a, b) => a.days[0]![0]! - b.days[0]![0]!);
  };
  const asManager = { headers: { cookie: 'northstar-demo-actor=manager' } };
  /** What Generate charges would do now, as the review page asks it. */
  const preview = async (recordId: string) => {
    const expectedRevision = await revisionOf(ORDER, recordId);
    return app.runtime.entry.run(asManager, (view) =>
      app.runtime.operationGateway.previewTaskStep(
        view,
        `${NS}operation.custom_service_order_billing_generate`,
        { recordId, expectedRevision, company: COMPANY },
      ),
    );
  };
  /** The record's "charge so far", as its page asks it. */
  const chargeSoFar = async (recordId: string) => {
    const revision = await revisionOf(ORDER, recordId);
    const read = await app.runtime.entry.run(asManager, (view) =>
      app.runtime.chargesSoFar.read(view, {
        quoteQueryId: app.runtime.chargesSoFar.quoteFor(view, ORDER)!,
        records: [{ recordId, revision }],
        company: COMPANY,
      }),
    );
    assert.ok(read.status === 'read', JSON.stringify(read));
    return read.cells[recordId]!;
  };
  /** Publish a plan's prices through its own (named) binding's action. */
  const publish = async (
    planId: string,
    values: Record<string, string>,
    name?: string,
    version = 'a',
  ) => {
    const applied = customization.applyCustomizationPatches(
      JSON.parse(
        readFileSync('apps/web/release/app.authored.json', 'utf8'),
      ) as Json,
      live.map((patches) =>
        customization.preparePatchForRecording(
          customization.CustomizationPatchSchema.parse({
            kind: 'changeSet',
            patches,
          }),
        ),
      ),
    );
    assert.ok(applied.status === 'applied', JSON.stringify(applied));
    const plan = BillingPlanSchema.parse(
      (applied.authored.billingPlans as { id: string; bindings?: unknown }[])
        .filter((p) => p.id === planId && p.bindings)
        .at(-1),
    );
    const stem = name === undefined ? '' : `${name}_`;
    const holder = await order('Price holder', {
      more: {
        [orderField(`${stem}billing_proposal`)]: JSON.stringify({
          schemaVersion: 'northstar.billing-rate-table/v1',
          version,
          currency: 'CAD',
          selector: { kind: 'base' },
          planDigest: compileRatePlan(plan).digest,
          effectiveFrom: '2020-01-01T00:00:00.000Z',
          values,
        }),
      },
    });
    succeeded(
      await world.invoke(`custom_service_order_${stem}billing_publish`, {
        recordId: holder.recordId,
        expectedRevision: await revisionOf(ORDER, holder.recordId),
      }),
    );
  };
  /** Issue one of the client's drafts at `total`; its outcome in words. */
  const issue = async (client: string, invoice: string, total: string) => {
    succeeded(
      await world.invoke('custom_invoice_update', {
        recordId: invoice,
        expectedRevision: await revisionOf(INVOICE, invoice),
        patch: {
          [`${NS}field.custom_invoice_document_date`]: new Date(
            Date.now() - 86_400_000,
          )
            .toISOString()
            .slice(0, 10),
        },
      }),
    );
    return outcome(
      world.invoke('custom_invoice_action_issue', {
        recordId: invoice,
        expectedRevision: await revisionOf(INVOICE, invoice),
        arguments: {
          total,
          lineSetDigest: openItemLineSetDigest(
            (await linesOf(client))
              .filter((l) => l.invoice === invoice)
              .map(({ recordId, revision }) => ({ recordId, revision })),
          ),
        },
      }),
    );
  };
  const voidInvoice = async (invoice: string) =>
    outcome(
      world.invoke('custom_invoice_action_void', {
        recordId: invoice,
        expectedRevision: await revisionOf(INVOICE, invoice),
        arguments: {},
      }),
    );
  return {
    pool,
    world,
    revisionOf: (recordId: string) => revisionOf(ORDER, recordId),
    service: opened.service,
    ship,
    rollback,
    order,
    edit,
    generate,
    preview,
    chargeSoFar,
    daysCharged,
    publish,
    issue,
    voidInvoice,
    linesOf,
    close: async () => {
      await opened.close();
      await app.close();
    },
  };
}
