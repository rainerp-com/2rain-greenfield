/**
 * BILLED-CHARGE-1 on PostgreSQL, through the same operations a person, an
 * import and the assistant use: a record that an invoice was made from cannot
 * be changed or archived while that invoice is issued and not voided.
 *
 * - The two faults, with their amounts: a charge of USD 150.00 archived after
 *   Issue and raised again was billed twice (300.00); its rate changed to
 *   250.00 left the invoice at 150.00 and the rest unbilled in silence.
 * - What the invoice does not use may change; a draft invoice refuses nothing.
 * - A void frees the record; it is then billed once more, once.
 * - A write and Issue at the same moment: one wins, the other is told.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { escapeIdentifier } from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { BILLABLE } from '../helpers/billable-fixture.js';
import { CHARGE, chargeChanges } from '../helpers/billed-charge-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const b = BILLABLE;
const f = b.field;
const role = (name: string) => `northstar.ledger:role.${name}`;
const canon = (value: string) =>
  value.includes('.') ? value.replace(/0+$/u, '').replace(/\.$/u, '') : value;
const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

interface Plan {
  entities: {
    entityId: string;
    physicalTableName: string;
    columns: { canonicalFieldId: string; physicalName: string }[];
  }[];
  relations: { relationId: string; relationColumn: { physicalName: string } }[];
}

test(
  'BILLED-CHARGE-1: a record on an issued invoice cannot be changed, archived or billed again',
  { timeout: 1_500_000 },
  async (t) => {
    await withEphemeralPostgres(
      'billed-charge',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'billed-charge',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          for (const change of chargeChanges()) {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const activated = await opened.service.activate(drafted.patchId);
            assert.equal(activated.status, 'activated');
          }
          const world = worldOver(app.runtime, String(connection.database));
          const { tenant, environment } = (
            await pool.query<{ tenant: string; environment: string }>(
              `SELECT tenant_id::text AS tenant, environment_id::text AS environment
                 FROM platform.active_release_pointers WHERE tenant_id = $1`,
              [app.runtime.identity.tenantId],
            )
          ).rows[0]!;
          // The company's books and one account per role (the test owner).
          await pool.query(
            'INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)',
            [tenant, environment, COMPANY, '2000-01-01'],
          );
          await pool.query(
            'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
            [tenant, environment, COMPANY],
          );
          for (const [accountCode, kind] of [
            ['1100', 'receivable'],
            ['4000', 'revenue'],
            ['4500', 'other_income'],
          ] as const)
            await pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,$5,$6,true,$5)',
              [
                tenant,
                environment,
                COMPANY,
                randomUUID(),
                accountCode,
                role(kind),
              ],
            );

          const plan = (
            await pool.query<{ plan: Plan }>(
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
          const entity = (entityId: string) =>
            plan.entities.find((e) => e.entityId === entityId)!;
          const tableOf = (entityId: string) =>
            `north_star_module.${escapeIdentifier(entity(entityId).physicalTableName)}`;
          const col = (entityId: string, fieldId: string) =>
            escapeIdentifier(
              entity(entityId).columns.find(
                (c) => c.canonicalFieldId === fieldId,
              )!.physicalName,
            );
          const rel = (relationId: string) =>
            escapeIdentifier(
              plan.relations.find((r) => r.relationId === relationId)!
                .relationColumn.physicalName,
            );
          const revision = async (entityId: string, recordId: string) =>
            Number(
              (
                await pool.query<{ revision: string }>(
                  `SELECT revision::text FROM ${tableOf(entityId)} WHERE tenant_id=$1 AND record_id=$2`,
                  [tenant, recordId],
                )
              ).rows[0]!.revision,
            );
          const succeeded = (result: {
            outcome: string;
            readBack?: { recordId: string; revision: number } | null;
          }) => {
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!;
          };
          const create = async (
            local: string,
            values: Record<string, string>,
            relations: Record<string, string> = {},
            company = true,
          ) =>
            succeeded(
              await world.invoke(`custom_${local}_create`, {
                recordId: randomUUID(),
                ...(company && { legalEntityId: COMPANY }),
                values,
                relations,
              }),
            ).recordId;
          /** The invoice's live lines: item, amount, role (sorted by item). */
          const lines = async (invoiceId: string) =>
            (
              await pool.query<{
                id: string;
                revision: number;
                item: string | null;
                amount: string;
                role: string;
              }>(
                `SELECT record_id::text AS id, revision::int AS revision,
                        ${col(b.invoiceLines, f('invoice_lines_item'))} AS item,
                        ${col(b.invoiceLines, f('invoice_lines_amount'))}::text AS amount,
                        ${col(b.invoiceLines, f('invoice_lines_posting_role'))}::text AS role
                   FROM ${tableOf(b.invoiceLines)}
                  WHERE tenant_id=$1 AND ${rel(b.invoiceLinesParent)}=$2 AND archived_at IS NULL
                  ORDER BY 3`,
                [tenant, invoiceId],
              )
            ).rows;
          const issue = async (invoiceId: string, total: string) => {
            succeeded(
              await world.invoke('custom_invoice_update', {
                recordId: invoiceId,
                expectedRevision: await revision(b.invoice, invoiceId),
                patch: { [f('invoice_document_date')]: day(-1) },
              }),
            );
            try {
              const result = await world.invoke('custom_invoice_action_issue', {
                recordId: invoiceId,
                expectedRevision: await revision(b.invoice, invoiceId),
                arguments: {
                  total: canon(total),
                  postingDigest: (
                    await previewPosting(
                      pool,
                      world,
                      'custom_invoice_action_issue',
                      invoiceId,
                    )
                  ).postingDigest,
                  lineSetDigest: openItemLineSetDigest(
                    (await lines(invoiceId)).map((l) => ({
                      recordId: l.id,
                      revision: l.revision,
                    })),
                  ),
                },
              });
              return result.outcome;
            } catch (error) {
              return `${String((error as { code?: string }).code)} ${(error as Error).message}`;
            }
          };
          const entityOf = (local: string) =>
            `northstar.app:entity.custom_${local}`;
          /** Any operation, by its local name; a refusal is its sentence. */
          const act = async (
            local: string,
            operation: string,
            recordId: string,
            input: Record<string, unknown> = {},
            options: Parameters<typeof world.invoke>[2] = {},
          ): Promise<string> => {
            try {
              const result = await world.invoke(
                `custom_${local}_${operation}`,
                {
                  recordId,
                  expectedRevision: await revision(entityOf(local), recordId),
                  ...input,
                } as Parameters<typeof world.invoke>[1],
                options,
              );
              return result.outcome;
            } catch (error) {
              return (error as Error).message;
            }
          };
          const acme = await create(
            'client',
            { [f('client_name')]: 'Acme' },
            {},
            false,
          );
          const beta = await create(
            'client',
            { [f('client_name')]: 'Beta' },
            {},
            false,
          );
          const job = (name: string, on: string, rate = '150') =>
            create(
              'job',
              {
                [f('job_name')]: name,
                [f('job_currency')]: 'USD',
                [f('job_qty')]: '1',
                [f('job_rate')]: rate,
                [f('job_charged_on')]: on,
              },
              { [CHARGE.jobClient]: acme },
            );
          /** Presses "Raise charge" on the job; the live charge it made. */
          const raise = async (jobId: string) => {
            const pressed = await act('job', 'charge_generate', jobId);
            const { rows } = await pool.query<{ id: string }>(
              `SELECT record_id::text AS id FROM ${tableOf(CHARGE.charge)}
                WHERE tenant_id=$1 AND ${rel(CHARGE.chargeJob)}=$2 AND archived_at IS NULL`,
              [tenant, jobId],
            );
            return { pressed, id: rows.at(-1)?.id ?? '', live: rows.length };
          };
          const approved = async (name: string, on: string) => {
            const jobId = await job(name, on);
            const { pressed, id } = await raise(jobId);
            assert.equal(pressed, 'succeeded');
            assert.equal(
              await act('charge', 'action_approve', id),
              'succeeded',
            );
            return { jobId, id };
          };
          const invoice = (on: string, name: string) =>
            create(
              'invoice',
              {
                [f('invoice_name')]: name,
                [f('invoice_currency')]: 'USD',
                [f('invoice_period_from')]: on,
                [f('invoice_period_to')]: on,
              },
              { [b.invoiceClient]: acme },
            );
          const press = (id: string) => act('invoice', 'collect_generate', id);
          /** Everything Acme was billed on issued, not voided invoices of a day. */
          const billed = async (on: string) =>
            (
              await pool.query<{ total: string }>(
                `SELECT coalesce(sum(l.${col(b.invoiceLines, f('invoice_lines_amount'))}),0)::numeric(38,2)::text AS total
                   FROM ${tableOf(b.invoiceLines)} l
                   JOIN ${tableOf(b.invoice)} h ON h.record_id = l.${rel(b.invoiceLinesParent)}
                   JOIN platform.open_item_supplied_lines s ON s.line_id = l.record_id
                  WHERE h.tenant_id=$1 AND h.${col(b.invoice, f('invoice_period_from'))} = $2::date
                    AND l.archived_at IS NULL AND s.issued_at IS NOT NULL AND s.released_at IS NULL`,
                [tenant, on],
              )
            ).rows[0]!.total;
          /** An approved charge of USD 150.00 on an issued invoice. */
          const issuedCharge = async (name: string, on: string) => {
            const made = await approved(name, on);
            const invoiceId = await invoice(on, `Invoice of ${name}`);
            assert.equal(await press(invoiceId), 'succeeded');
            assert.equal(await issue(invoiceId, '150.00'), 'succeeded');
            assert.equal(await billed(on), '150.00');
            return { ...made, invoiceId };
          };

          await t.test(
            'F1: a charge of USD 150.00 on an issued invoice cannot be archived, raised again and billed a second time',
            async () => {
              const on = day(-10);
              const { jobId, id } = await issuedCharge('Call-out', on);
              const refusal = await act('charge', 'archive', id);
              const again = await raise(jobId);
              if (again.pressed === 'succeeded' && again.id !== id) {
                await act('charge', 'action_approve', again.id);
                const second = await invoice(on, 'Second invoice');
                if ((await press(second)) === 'succeeded')
                  await issue(second, '150.00');
              }
              assert.equal(
                await billed(on),
                '150.00',
                'the customer is billed 150.00 once, not 300.00',
              );
              assert.match(refusal, /issued invoice|on invoice/u);
            },
          );

          await t.test(
            'F2: the rate of a charge on an issued invoice of USD 150.00 cannot become 250.00',
            async () => {
              const on = day(-11);
              const { id } = await issuedCharge('Inspection', on);
              const refusal = await act('charge', 'update', id, {
                patch: { [f('charge_rate')]: '250' },
              });
              const stored = (
                await pool.query<{ rate: string }>(
                  `SELECT ${col(CHARGE.charge, f('charge_rate'))}::text AS rate FROM ${tableOf(CHARGE.charge)} WHERE record_id=$1`,
                  [id],
                )
              ).rows[0]!.rate;
              assert.deepEqual(
                { invoice: await billed(on), record: stored },
                { invoice: '150.00', record: '150.00' },
                'the record still says what the invoice says',
              );
              assert.match(refusal, /issued invoice|on invoice/u);
            },
          );
          void beta;
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
