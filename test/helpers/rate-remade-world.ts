/**
 * A company whose billing rules are bound, rolled back and bound again through
 * the Customize service a person uses, with service orders and invoices to
 * bill. Moved here from billing-binding-rollback.test.ts (RATE-START-1).
 *
 * Service orders and invoices are a test case only (rule 17).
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
import type { EphemeralPostgres } from './postgres.js';
import { dayOf } from './supplier-credit-world.js';

export type Json = Record<string, unknown>;
const NS = 'northstar.app:';
export const field = (local: string) => `${NS}field.custom_${local}`;
const INVOICE = `${NS}entity.custom_invoice`;
const LINES = `${NS}entity.custom_invoice_lines`;
const ORDER = `${NS}entity.custom_service_order`;
export const example = JSON.parse(
  readFileSync('apps/api/scripts/examples/service-billing.json', 'utf8'),
) as { kind: 'changeSet'; patches: Json[] };
export const bindFirst = example.patches.at(-1)!;
const addFirst = example.patches.at(-2)!;
/** The first binding's terms without its invoice: quotes only. */
const bindOnly = Object.fromEntries(
  Object.entries(bindFirst).filter(([key]) => key !== 'drafts'),
);
export const FIRST = 'service-day';
export const SECOND = 'service-day-2';
export const THIRD = 'service-day-3';
/**
 * A plan without time, bound for quotes only under the name "cleaning". Every
 * change below that binds a time plan carries one, so each has the same
 * stored fields: a new one is refused after a rollback (filed in BATCH-251).
 */
export const cleaning = (
  id: string,
  version: string,
  bind: Json = bindOnly,
): Json[] => [
  {
    ...addFirst,
    ratePlan: {
      ...(addFirst.ratePlan as Json),
      id,
      version,
      slots: [{ kind: 'money', id: 'cleaning', currency: 'CAD', scale: 2 }],
      components: [
        {
          id: 'cleaning',
          kind: 'fixed',
          base: 'enrollment',
          stage: 'afterCapBeforeTax',
          taxClassification: 'standard',
          amount: 'cleaning',
          occurrence: { kind: 'oneOff', at: 'serviceStart' },
        },
      ],
    },
  },
  { ...bind, binding: 'cleaning', plan: { id, version } },
];
export const WEEK = 'service-week';
export const OTHER_WEEK = 'service-week-2';
/** A time plan billed every seven days, drafting onto the invoice. */
export const weekly = (
  id: string,
  version: string,
  schedule: Json = { kind: 'fixedDays', days: 7 },
): Json[] => [
  {
    ...addFirst,
    ratePlan: {
      ...(addFirst.ratePlan as Json),
      id,
      version,
      schedule,
    },
  },
  { ...bindFirst, plan: { id, version } },
];
/** The owner's other terms: a second time plan, bound like the first. */
export const second = [
  { ...addFirst, ratePlan: { ...(addFirst.ratePlan as Json), id: SECOND } },
  { ...bindFirst, plan: { id: SECOND, version: '1' } },
  ...cleaning('service-cleaning', '1'),
];
/** A third time plan, drafting onto the invoice as the first two did. */
export const third = [
  { ...addFirst, ratePlan: { ...(addFirst.ratePlan as Json), id: THIRD } },
  { ...bindFirst, plan: { id: THIRD, version: '1' } },
];
export const changeSet = (patches: readonly Json[]) => ({
  kind: 'changeSet',
  patches,
});

/** The application, the Customize service and what the cases below press. */
export async function openRollbackWorld({
  connection,
  pool,
}: EphemeralPostgres) {
  const options = {
    databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
    tenantSlug: 'billing-binding-rollback',
  };
  const app = await startComposedApplication({ ...options, port: 0 });
  const opened = await openCustomizeService(options);
  const close = async () => {
    await opened.close();
    await app.close();
  };
  try {
    const ship = async (change: unknown) => {
      const drafted = await opened.service.draft(change, 'visualBuilder');
      assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
      await opened.service.approve(drafted.patchId);
      const activated = await opened.service.activate(drafted.patchId);
      assert.equal(activated.status, 'activated');
    };
    // Release 1 lists the plan; release 2 binds it.
    await ship(changeSet(example.patches.slice(0, -1)));
    await ship(changeSet([bindFirst, ...cleaning('service-cleaning', '1')]));

    const world = worldOver(app.runtime, String(connection.database));
    const succeeded = (result: {
      outcome: string;
      readBack?: { recordId: string; revision: number } | null;
    }) => {
      assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
      return result.readBack!;
    };
    const storage = (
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
        [app.runtime.identity.tenantId],
      )
    ).rows[0]!.plan;
    const entity = (entityId: string) =>
      storage.entities.find((e) => e.entityId === entityId)!;
    const table = (entityId: string) =>
      `north_star_module.${escapeIdentifier(entity(entityId).physicalTableName)}`;
    const relation = (relationId: string) =>
      escapeIdentifier(
        storage.relations.find((r) => r.relationId === relationId)!
          .relationColumn.physicalName,
      );
    const amount = escapeIdentifier(
      entity(LINES).columns.find(
        (c) => c.canonicalFieldId === field('invoice_lines_amount'),
      )!.physicalName,
    );
    const revisionOf = async (entityId: string, recordId: string) =>
      Number(
        (
          await pool.query<{ revision: string }>(
            `SELECT revision::text FROM ${table(entityId)} WHERE (tenant_id, record_id) = ($1,$2)`,
            [app.runtime.identity.tenantId, recordId],
          )
        ).rows[0]!.revision,
      );
    /** Every live invoice line addressed to a client. */
    const linesOf = async (client: string) =>
      (
        await pool.query<{
          recordId: string;
          revision: number;
          invoice: string;
          amount: string;
        }>(
          `SELECT l.record_id::text AS "recordId", l.revision::int AS revision,
                        n.record_id::text AS invoice, l.${amount}::text AS amount
                   FROM ${table(LINES)} l JOIN ${table(INVOICE)} n
                     ON (n.tenant_id, n.environment_id, n.record_id)
                      = (l.tenant_id, l.environment_id, l.${relation(`${NS}relation.custom_invoice_lines_parent`)})
                  WHERE l.tenant_id = $1 AND l.archived_at IS NULL
                    AND n.${relation(`${NS}relation.custom_invoice_client`)} = $2
                  ORDER BY l.record_id`,
          [app.runtime.identity.tenantId, client],
        )
      ).rows;
    /** A client's service order over an agreed week, 210.00 at 30 a day. */
    const order = async (name: string, more: Json = {}) => {
      const client = succeeded(
        await world.invoke('custom_client_create', {
          recordId: randomUUID(),
          relations: {},
          values: { [field('client_name')]: name },
        }),
      ).recordId;
      const { recordId } = succeeded(
        await world.invoke('custom_service_order_create', {
          recordId: randomUUID(),
          legalEntityId: COMPANY,
          values: {
            [field('service_order_name')]: 'Call-out',
            [field('service_order_currency')]: 'CAD',
            [field('service_order_starts_at')]: civil(-10, true),
            [field('service_order_ends_at')]: civil(-3, true),
            ...more,
          } as never,
          relations: {
            [`${NS}relation.custom_service_order_client`]: client,
          },
        }),
      );
      return { client, recordId };
    };
    const generate = async (recordId: string) =>
      outcome(
        world.invoke('custom_service_order_billing_generate', {
          recordId,
          expectedRevision: await revisionOf(ORDER, recordId),
        }),
      );
    /** Publish CAD 30 a day for the plan the live release binds. */
    const publish = async (
      patches: readonly Json[],
      planId: string,
      binding = '',
      values: Json = { daily: '30' },
      version = 'a',
    ) => {
      const applied = customization.applyCustomizationPatches(
        JSON.parse(
          readFileSync('apps/web/release/app.authored.json', 'utf8'),
        ) as Json,
        [
          customization.preparePatchForRecording(
            customization.CustomizationPatchSchema.parse(changeSet(patches)),
          ),
        ],
      );
      assert.ok(applied.status === 'applied', JSON.stringify(applied));
      const plan = BillingPlanSchema.parse(
        (applied.authored.billingPlans as { id: string }[]).find(
          (p) => p.id === planId,
        ),
      );
      const publisher = await order('Price holder', {
        [field(`service_order${binding}_billing_proposal`)]: JSON.stringify({
          schemaVersion: 'northstar.billing-rate-table/v1',
          version,
          currency: 'CAD',
          selector: { kind: 'base' },
          planDigest: compileRatePlan(plan).digest,
          effectiveFrom: `${version === 'a' ? '2020' : '2021'}-01-01T00:00:00.000Z`,
          values,
        }),
      });
      succeeded(
        await world.invoke(`custom_service_order${binding}_billing_publish`, {
          recordId: publisher.recordId,
          expectedRevision: await revisionOf(ORDER, publisher.recordId),
        }),
      );
    };
    /** The agreed start of a service order, an hour later. */
    const startLater = async (recordId: string) => {
      const start = civil(-10, true) as { readonly civil: string };
      succeeded(
        await world.invoke('custom_service_order_update', {
          recordId,
          expectedRevision: await revisionOf(ORDER, recordId),
          patch: {
            [field('service_order_starts_at')]: {
              ...start,
              civil: new Date(Date.parse(`${start.civil}:00.000Z`) + 3_600_000)
                .toISOString()
                .slice(0, 16),
            },
          } as never,
        }),
      );
    };
    /** Issue the client's one invoice, dated yesterday. */
    const issue = async (client: string, total = '210.00') => {
      const lines = await linesOf(client);
      const invoice = lines[0]!.invoice;
      succeeded(
        await world.invoke('custom_invoice_update', {
          recordId: invoice,
          expectedRevision: await revisionOf(INVOICE, invoice),
          patch: {
            [field('invoice_document_date')]: dayOf(
              new Date(Date.now() - 86_400_000),
            ),
          },
        }),
      );
      assert.equal(
        await outcome(
          world.invoke('custom_invoice_action_issue', {
            recordId: invoice,
            expectedRevision: await revisionOf(INVOICE, invoice),
            arguments: {
              total,
              lineSetDigest: openItemLineSetDigest(
                lines.map(({ recordId, revision }) => ({
                  recordId,
                  revision,
                })),
              ),
            },
          }),
        ),
        'succeeded',
      );
      return invoice;
    };
    /** Void it, press Generate twice: what the client is billed anew. */
    const voidAndBillAgain = async (
      { client, recordId }: { client: string; recordId: string },
      invoice: string,
    ) => {
      assert.equal(
        await outcome(
          world.invoke('custom_invoice_action_void', {
            recordId: invoice,
            expectedRevision: await revisionOf(INVOICE, invoice),
            arguments: {},
          }),
        ),
        'succeeded',
      );
      assert.equal(await generate(recordId), 'succeeded');
      assert.equal(await generate(recordId), 'succeeded');
      return (await linesOf(client))
        .filter((l) => l.invoice !== invoice)
        .map((l) => l.amount);
    };
    return {
      opened,
      close,
      ship,
      order,
      linesOf,
      generate,
      publish,
      startLater,
      issue,
      voidAndBillAgain,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
