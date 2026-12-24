// postgres-suite: postgres-144 (estimate 316 s)
/**
 * X5-DOCGEN slice 2, Bill, on PostgreSQL through the Customize service a
 * person uses (`docs/design-notes/X5-DOCGEN.md` §2.1, §3, §5, §8 row 2):
 * a work order's Lines (Part, Kind, Amount, Done on) are billed by one press
 * onto a taxed invoice whose lines choose their account, and issued through
 * the open-item core's own posting.
 *
 * - D6: one press drafts parts and labour from the one Lines table (N7, route
 *   1) under their own roles and one tax code, and issue posts them.
 * - D4: a line is billed once across draft and issued: a second press names
 *   nothing new, and a row supplied under the same key with the review
 *   bypassed is refused by the consume-once index.
 * - D5: an amount changed after billing holds the invoice; the next press
 *   re-drafts it.
 * - D15: a line archived after billing: the next press withdraws it and the
 *   invoice issues without it. D15b (N2): a line whose re-draft refuses is
 *   refused by name and stays on its draft, which cannot issue until it is
 *   corrected (PRICED-SUPPLY-1). D15c (N2): beside such a line, a removed
 *   line's withdrawal still commits.
 * - D17: a line earned after the invoice day refuses at issue.
 * - D18: Closed (a hold state) after billing still issues; a changed currency
 *   or fenced header field holds it until the next press re-drafts;
 *   Cancelled (outside the hold states) holds it and the next press withdraws.
 * - N6: a zero line is skipped and named.
 * - Fix round 1: the tax code is read from the work order's header, so it is
 *   fenced (a changed code holds the invoice; a code outside the catalog is a
 *   named refusal that still withdraws); concurrent presses bill once; a void
 *   frees the lines; a negative amount refuses; the customer link and the
 *   company are fenced; a service call's `notOnInvoice` lock lifts when a
 *   person archives the invoice line.
 *
 * Work orders and invoices are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { escapeIdentifier } from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { CustomizationPatchSchema } from '../../packages/customization/src/index.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import {
  DOCGEN_BILL,
  billServiceCall,
  billWorkOrder,
  docgenBillPosting,
  docgenBillTypes,
  docgenServiceCallType,
} from '../helpers/docgen-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { onPoolOfOne } from '../helpers/pool-of-one.js';

const NS = 'northstar.app:';
const b = DOCGEN_BILL;
const f = b.field;
const role = (name: string) => `northstar.ledger:role.${name}`;
/** A decimal in the canonical input form (no trailing zeros). */
const canon = (value: string) =>
  value.includes('.') ? value.replace(/0+$/u, '').replace(/\.$/u, '') : value;
const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

interface Plan {
  entities: {
    entityId: string;
    physicalTableName: string;
    legalEntity?: { column: string };
    columns: { canonicalFieldId: string; physicalName: string }[];
    derivedStateFields: { fieldId: string; physicalName: string }[];
  }[];
  relations: { relationId: string; relationColumn: { physicalName: string } }[];
}

test(
  'X5-DOCGEN slice 2: a work order bills its lines onto a taxed invoice once, fenced, and issue posts them',
  { timeout: 1_500_000 },
  async (t) => {
    await withEphemeralPostgres(
      'docgen-bill',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'docgen-bill',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const ship = async (change: unknown) => {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const activated = await opened.service.activate(drafted.patchId);
            assert.equal(activated.status, 'activated');
            return drafted.patchId;
          };
          // Tax on a published invoice type would backfill its lines' tax
          // code, so the invoice is created taxed, in one change.
          // The posting target belongs to this change. Check the stored
          // payload independently of the later reads and actual posting.
          const [posting, tax] = docgenBillPosting();
          // STORAGE-RETIRE-2 (review F9): the invoice line's Item, which the
          // bill copies each work-order line's Part into, is required here, so
          // a blank Part is refused by the application before its column.
          const types = docgenBillTypes().patches.map((patch) =>
            (patch as { kind: string; entity?: string }).kind ===
              'addLineTable' &&
            (patch as { entity?: string }).entity === b.invoice
              ? {
                  ...patch,
                  fields: (patch as { fields: { label: string }[] }).fields.map(
                    (field) =>
                      field.label === 'Item'
                        ? { ...field, required: true }
                        : field,
                  ),
                }
              : patch,
          );
          const patchId = await ship({
            kind: 'changeSet',
            patches: [...types, tax, posting],
          });
          const {
            rows: [recorded],
          } = await pool.query<{ payload: Buffer }>(
            'SELECT payload FROM platform.customization_patches WHERE patch_id = $1',
            [patchId],
          );
          assert.ok(recorded);
          const stored = CustomizationPatchSchema.parse(
            JSON.parse(recorded.payload.toString('utf8')),
          );
          assert.equal(stored.kind, 'changeSet');
          const pinned = stored.patches.find(
            (m) => m.kind === 'declareOpenItemPosting',
          );
          assert.ok(pinned?.shape, 'Stored posting has no server pin');
          assert.equal(pinned.shape.lineEntityId, b.invoiceLines);
          assert.equal(
            pinned.shape.lineRoleFieldId,
            f('invoice_lines_posting_role'),
          );
          assert.equal(pinned.shape.side, 'debit');
          assert.equal(pinned.shape.direction, 'receivable');
          const forged = await opened.service.draft(stored, 'visualBuilder');
          assert.equal(forged.status, 'invalid');
          assert.equal(forged.message, 'The server binds the posting target.');
          // Fix round 1: the tax code comes from the work order's header.
          const declared = billWorkOrder();
          const target = declared.target as Record<string, unknown>;
          await ship({
            ...declared,
            target: {
              ...target,
              lines: {
                ...(target.lines as Record<string, unknown>),
                taxCode: { fieldId: f('work_order_tax_code') },
              },
            },
          });
          await ship(docgenServiceCallType());
          await ship(billServiceCall());

          const world = worldOver(app.runtime, String(connection.database));
          const { tenant, environment } = (
            await pool.query<{ tenant: string; environment: string }>(
              `SELECT tenant_id::text AS tenant, environment_id::text AS environment
                 FROM platform.active_release_pointers WHERE tenant_id = $1`,
              [app.runtime.identity.tenantId],
            )
          ).rows[0]!;
          // The tax catalog and the company's registration (TAX-2's setter).
          const receipt = async (action: string) => {
            const id = randomUUID();
            await pool.query(
              `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
               VALUES ($1,$2,$3,$4,$5,repeat('c',64),'{}')`,
              [tenant, environment, id, randomUUID(), action],
            );
            return id;
          };
          await pool.query(
            'SELECT north_star_internal.tax_put_code($1,$2,$3,$4)',
            [
              tenant,
              environment,
              JSON.stringify({
                code: 'TEST-GST',
                label: 'TEST-GST (fixture)',
                active: true,
                version: {
                  effectiveFrom: '2026-01-01',
                  components: [
                    {
                      componentId: 'ca.gst',
                      jurisdictionId: 'ca',
                      label: 'ca.gst',
                      ratePercent: '5',
                      recoverablePercent: '100',
                    },
                  ],
                },
              }),
              await receipt('putCode'),
            ],
          );
          await pool.query(
            `INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
               registration_number,effective_from,receipt_id) VALUES ($1,$2,gen_random_uuid(),$3,'ca','RT-0001','2026-01-01',$4)`,
            [tenant, environment, COMPANY, await receipt('putRegistration')],
          );

          // The company's books and one account per role (open-item
          // posting's setup), so issue posts instead of booksNotStarted.
          await pool.query(
            'INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)',
            [tenant, environment, COMPANY, '2000-01-01'],
          );
          await pool.query(
            'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
            [tenant, environment, COMPANY],
          );
          const taxAccount = randomUUID();
          for (const [code, kind] of [
            ['1100', 'receivable'],
            ['4000', 'revenue'],
            ['4500', 'other_income'],
            ['2100', 'tax_payable'],
          ] as const)
            await pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,$5,$6,true,$5)',
              [
                tenant,
                environment,
                COMPANY,
                kind === 'tax_payable' ? taxAccount : randomUUID(),
                code,
                role(kind),
              ],
            );
          // GST payable is bound to its account by component (the map the
          // owner keeps through Books; written here as the test owner).
          await pool.query(
            'INSERT INTO platform.ledger_account_maps(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
            [tenant, environment, COMPANY],
          );
          await pool.query(
            `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,qualifier,currency_code,account_id)
             VALUES ($1,$2,$3,$4,'ca.gst',NULL,$5)`,
            [tenant, environment, COMPANY, role('tax_payable'), taxAccount],
          );

          // Storage, read as the test owner (never through the runtime).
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
              )?.physicalName ??
                entity(entityId).derivedStateFields.find(
                  (d) => d.fieldId === fieldId,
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
          const client = async (name: string) =>
            succeeded(
              await world.invoke('custom_client_create', {
                recordId: randomUUID(),
                relations: {},
                values: { [f('client_name')]: name },
              }),
            ).recordId;
          const acme = await client('Acme');

          type Line = readonly [
            part: string,
            kind: 'parts' | 'labour' | null,
            amount: string | null,
            doneOn: string | null,
          ];
          const kind = (k: 'parts' | 'labour') =>
            `${NS}option.custom_work_order_lines_kind_${k}`;
          /** A work order with lines, moved to Done unless `open`. A
           * Customize line table is edited only while its record is in its
           * first state, so a case that edits after billing bills in Open. */
          const workOrder = async (
            name: string,
            lines: readonly Line[],
            open = false,
          ) => {
            const head = succeeded(
              await world.invoke('custom_work_order_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [f('work_order_name')]: name,
                  [f('work_order_currency')]: 'CAD',
                  [f('work_order_po_number')]: 'PO-1',
                  [f('work_order_tax_code')]: 'TEST-GST',
                },
                relations: { [b.orderClient]: acme },
              }),
            );
            const ids: string[] = [];
            let n = 0;
            for (const [part, k, amount, doneOn] of lines) {
              const line = succeeded(
                await world.invoke('custom_work_order_lines_create', {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: {
                    [f('work_order_lines_line_number')]: String(++n),
                    [f('work_order_lines_part')]: part,
                    ...(k && { [f('work_order_lines_kind')]: kind(k) }),
                    ...(amount !== null && {
                      [f('work_order_lines_amount')]: canon(amount),
                    }),
                    ...(doneOn && { [f('work_order_lines_done_on')]: doneOn }),
                  },
                  relations: { [b.orderLinesParent]: head.recordId },
                }),
              );
              ids.push(line.recordId);
            }
            if (!open) await move(head.recordId, 'finish');
            return { id: head.recordId, lines: ids };
          };
          const move = async (id: string, action: string) =>
            succeeded(
              await world.invoke(`custom_work_order_action_${action}`, {
                recordId: id,
                expectedRevision: await revision(b.order, id),
              }),
            );
          const updateOrder = async (
            id: string,
            patch: Record<string, string | null>,
          ) =>
            succeeded(
              await world.invoke('custom_work_order_update', {
                recordId: id,
                expectedRevision: await revision(b.order, id),
                patch,
              }),
            );
          const updateLine = async (
            id: string,
            patch: Record<string, string | null>,
          ) =>
            succeeded(
              await world.invoke('custom_work_order_lines_update', {
                recordId: id,
                expectedRevision: await revision(b.orderLines, id),
                patch,
              }),
            );
          const press = async (
            id: string,
            operation = 'custom_work_order_invoice_generate',
            entityId: string = b.order,
          ) => {
            const result = await world.invoke(operation, {
              recordId: id,
              expectedRevision: await revision(entityId, id),
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.capabilityResult as {
              documentId: string | null;
              drafted: number;
              withdrawn: number;
              notes: string[];
            };
          };
          const refusal = async (id: string) => {
            try {
              await press(id);
            } catch (error) {
              return (error as Error).message;
            }
            return 'pressed';
          };
          /** The invoice's live lines: item, amount, role, tax code. */
          const invoiceLines = async (invoiceId: string) =>
            (
              await pool.query<{
                id: string;
                revision: number;
                item: string | null;
                amount: string;
                role: string;
                tax: string;
              }>(
                `SELECT record_id::text AS id, revision::int AS revision,
                        ${col(b.invoiceLines, f('invoice_lines_item'))} AS item,
                        ${col(b.invoiceLines, f('invoice_lines_amount'))}::text AS amount,
                        ${col(b.invoiceLines, f('invoice_lines_posting_role'))}::text AS role,
                        ${col(b.invoiceLines, f('invoice_lines_tax_code'))}::text AS tax
                   FROM ${tableOf(b.invoiceLines)}
                  WHERE tenant_id=$1 AND ${rel(b.invoiceLinesParent)}=$2 AND archived_at IS NULL
                  ORDER BY 4`,
                [tenant, invoiceId],
              )
            ).rows;
          /** Date the invoice, then issue it at the given total. */
          const issue = async (
            invoiceId: string,
            total: string,
            documentDay = day(-1),
          ) => {
            succeeded(
              await world.invoke('custom_invoice_update', {
                recordId: invoiceId,
                expectedRevision: await revision(b.invoice, invoiceId),
                patch: { [f('invoice_document_date')]: documentDay },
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
                    (await invoiceLines(invoiceId)).map((l) => ({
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
          const journal = async (invoiceId: string) =>
            (
              await pool.query<{ role: string; side: string; amount: string }>(
                `SELECT l.role_id AS role, l.side, l.amount::text AS amount
                   FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
                  WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.record_id=$3
                    AND x.reason_code='openItem.issue' AND x.entry_kind='posting'
                  ORDER BY l.role_id, l.side`,
                [tenant, environment, invoiceId],
              )
            ).rows.map((r) => [r.role, r.side, r.amount]);
          // Days are kept in the past: the company's calendar day may be
          // behind UTC, and a document dated ahead of it is refused.
          const yesterday = day(-3);

          await t.test(
            'D6, D4: one press drafts parts and labour from one Lines table under their own roles and one tax code; issue posts Cr revenue 85.00, Cr other income 135.00 and the tax; the line is billed once',
            async () => {
              const rp = await workOrder('RP-4 excavator EX-7', [
                ['Hose', 'parts', '85.00', yesterday],
                ['Labour 1.5 h', 'labour', '135.00', yesterday],
                ['Warranty clamp', 'parts', '0.00', yesterday],
              ]);
              const result = await onPoolOfOne('billing lines', () =>
                press(rp.id),
              );
              assert.equal(result.drafted, 2);
              assert.match(
                result.notes.join(' '),
                /Warranty clamp on RP-4 excavator EX-7 is 0\.00 and was not billed\./u,
                'N6: a zero line is skipped and named',
              );
              const invoice = result.documentId!;
              assert.deepEqual(
                (await invoiceLines(invoice)).map((l) => [
                  l.item,
                  l.amount,
                  l.role,
                  l.tax,
                ]),
                [
                  ['Labour 1.5 h', '135.00', role('other_income'), 'TEST-GST'],
                  ['Hose', '85.00', role('revenue'), 'TEST-GST'],
                ],
                'each line carries the role its Kind maps to and the tax code (D6)',
              );
              assert.match(
                await refusal(rp.id),
                /Nothing new to bill on RP-4 excavator EX-7\./u,
                'a second press drafts nothing (D4, review)',
              );
              assert.equal(await issue(invoice, '231.00'), 'succeeded');
              // Exactly these four legs (fix round 1: the whole set).
              assert.deepEqual(
                await journal(invoice),
                [
                  [role('other_income'), 'C', '13500'],
                  [role('receivable'), 'D', '23100'],
                  [role('revenue'), 'C', '8500'],
                  [role('tax_payable'), 'C', '1100'],
                ],
                'the issue posts exactly Cr other income, Dr receivable, Cr revenue and Cr GST (D6)',
              );
              assert.match(
                await refusal(rp.id),
                /Nothing new to bill/u,
                'an issued line is consumed: never drafted again (D4)',
              );
              // D4: the same key supplied with the review bypassed.
              const row = (
                await pool.query<Record<string, unknown>>(
                  `SELECT * FROM platform.open_item_supplied_lines
                    WHERE tenant_id=$1 AND consume_once AND issued_at IS NOT NULL
                      AND supply_key LIKE '%' || $2 || '%' LIMIT 1`,
                  [tenant, rp.lines[0]],
                )
              ).rows[0]!;
              await assert.rejects(
                pool.query(
                  `INSERT INTO platform.open_item_supplied_lines (tenant_id, environment_id, legal_entity_id, item_id,
                     line_id, line_revision, counterparty_id, currency, supplier, supply_key, sources, invocation_id,
                     consume_once)
                   VALUES ($1,$2,$3,$4,$5,1,$6,$7,$8,$9,$10,$11,true)`,
                  [
                    row.tenant_id,
                    row.environment_id,
                    row.legal_entity_id,
                    randomUUID(),
                    randomUUID(),
                    row.counterparty_id,
                    row.currency,
                    row.supplier,
                    row.supply_key,
                    JSON.stringify(row.sources),
                    row.invocation_id,
                  ],
                ),
                /open_item_supplied_lines_consumed_key/u,
                'a second live row under an issued key is refused by the consume-once index (D4)',
              );
            },
          );

          await t.test(
            'D5, A7: an amount changed after billing holds the invoice; the next press re-drafts it at the new amount; once issued the line cannot be changed',
            async () => {
              const rp = await workOrder(
                'RP-5',
                [
                  ['Hose', 'parts', '85.00', yesterday],
                  ['Labour', 'labour', '135.00', yesterday],
                ],
                true,
              );
              const invoice = (await press(rp.id)).documentId!;
              await updateLine(rp.lines[1]!, {
                [f('work_order_lines_amount')]: '180',
              });
              assert.match(
                await issue(invoice, '231.00'),
                /lineSourceChanged/u,
                'a stale draft must not issue at the old amount',
              );
              const again = await press(rp.id);
              assert.equal(again.withdrawn, 1);
              assert.equal(again.documentId, invoice, 'onto the same draft');
              assert.deepEqual(
                (await invoiceLines(invoice)).map((l) => l.amount),
                ['180.00', '85.00'],
              );
              assert.equal(await issue(invoice, '278.25'), 'succeeded');
              // A7: the `invoiced` operand (notIssued) refuses an edit of a
              // line on an issued invoice; the feeding rule adds a line.
              await assert.rejects(
                updateLine(rp.lines[1]!, {
                  [f('work_order_lines_amount')]: '200',
                }),
                /This line is on an issued invoice; void that invoice before changing it\./u,
              );
              await assert.rejects(
                world.invoke('custom_work_order_lines_archive', {
                  recordId: rp.lines[1]!,
                  expectedRevision: await revision(b.orderLines, rp.lines[1]!),
                }),
                /This line is on an issued invoice; void that invoice before changing it\./u,
                'an issued line cannot be archived either (A7)',
              );
            },
          );

          await t.test(
            'D15: L1 archived after billing: the next press withdraws it and the invoice issues at 135.00 + tax',
            async () => {
              const rp = await workOrder(
                'RP-6',
                [
                  ['Hose', 'parts', '85.00', yesterday],
                  ['Labour', 'labour', '135.00', yesterday],
                ],
                true,
              );
              const invoice = (await press(rp.id)).documentId!;
              succeeded(
                await world.invoke('custom_work_order_lines_archive', {
                  recordId: rp.lines[0]!,
                  expectedRevision: await revision(b.orderLines, rp.lines[0]!),
                }),
              );
              assert.match(
                await issue(invoice, '231.00'),
                /lineSourceChanged/u,
              );
              const again = await press(rp.id);
              assert.equal(again.withdrawn, 1);
              assert.equal(again.drafted, 0);
              assert.deepEqual(
                (await invoiceLines(invoice)).map((l) => l.amount),
                ['135.00'],
              );
              assert.equal(await issue(invoice, '141.75'), 'succeeded');
            },
          );

          await t.test(
            'D15b: Kind blanked after billing: the press refuses by name and the line stays on its draft, which does not issue until it is corrected',
            async () => {
              const rp = await workOrder(
                'RP-7',
                [
                  ['Hose', 'parts', '85.00', yesterday],
                  ['Labour', 'labour', '135.00', yesterday],
                ],
                true,
              );
              const invoice = (await press(rp.id)).documentId!;
              await updateLine(rp.lines[0]!, {
                [f('work_order_lines_kind')]: null,
              });
              const drafted = await invoiceLines(invoice);
              assert.match(
                await refusal(rp.id),
                /Hose on RP-7 has no choice for its posting role\. Hose on RP-7 stays on its open invoice as it was\. That invoice cannot be issued/u,
              );
              assert.deepEqual(
                await invoiceLines(invoice),
                drafted,
                'a refused line was taken off its draft',
              );
              assert.match(
                await issue(invoice, '231.00'),
                /lineSourceChanged/u,
                'a draft with a refused line must not issue',
              );
              await updateLine(rp.lines[0]!, {
                [f('work_order_lines_kind')]: kind('parts'),
              });
              const again = await press(rp.id);
              assert.deepEqual([again.withdrawn, again.drafted], [1, 1]);
              assert.equal(await issue(invoice, '231.00'), 'succeeded');
            },
          );

          await t.test(
            'D15c (N2): one line removed and another refused after billing: the removal commits and is named, the refused line stays',
            async () => {
              const rp = await workOrder(
                'RP-7C',
                [
                  ['Hose', 'parts', '85.00', yesterday],
                  ['Labour', 'labour', '135.00', yesterday],
                ],
                true,
              );
              const invoice = (await press(rp.id)).documentId!;
              await updateLine(rp.lines[0]!, {
                [f('work_order_lines_kind')]: null,
              });
              succeeded(
                await world.invoke('custom_work_order_lines_archive', {
                  recordId: rp.lines[1]!,
                  expectedRevision: await revision(b.orderLines, rp.lines[1]!),
                }),
              );
              const again = await press(rp.id);
              assert.deepEqual([again.withdrawn, again.drafted], [1, 0]);
              assert.match(
                again.notes.join(' '),
                /Removed a line of RP-7C from its open invoice\. Hose on RP-7C has no choice for its posting role\. Hose on RP-7C stays on its open invoice/u,
              );
              assert.deepEqual(
                (await invoiceLines(invoice)).map((l) => l.amount),
                ['85.00'],
              );
            },
          );

          await t.test(
            'STORAGE-RETIRE-2 (review F9): a line whose Part, copied into the required invoice-line Item, is blank is refused by name before anything is drafted',
            async () => {
              const rp = await workOrder(
                'RP-31',
                [
                  ['Hose', 'parts', '85.00', yesterday],
                  ['Gasket', 'labour', '135.00', yesterday],
                ],
                true,
              );
              await updateLine(rp.lines[1]!, {
                [f('work_order_lines_part')]: null,
              });
              assert.match(
                await refusal(rp.id),
                /Line 2 on RP-31 has no value for [a-z ]*item, which the invoice line requires\./u,
                'a blank copied into a required invoice-line field was drafted',
              );
            },
          );

          await t.test(
            'D17: Done on after the invoice day: issue refuses',
            async () => {
              const rp = await workOrder('RP-8', [
                ['Hose', 'parts', '85.00', day(-1)],
              ]);
              const invoice = (await press(rp.id)).documentId!;
              assert.match(
                await issue(invoice, '89.25', day(-2)),
                /unearnedSuppliedLine/u,
                'a line earned after the invoice day must not issue',
              );
              assert.equal(await issue(invoice, '89.25', day(-1)), 'succeeded');
            },
          );

          await t.test(
            'D18: a header field outside the fence (Notes) edited after billing: issue succeeds',
            async () => {
              const rp = await workOrder(
                'RP-14',
                [['Hose', 'parts', '85.00', yesterday]],
                true,
              );
              const invoice = (await press(rp.id)).documentId!;
              await updateOrder(rp.id, { [f('work_order_notes')]: 'a note' });
              assert.equal(await issue(invoice, '89.25'), 'succeeded');
            },
          );

          await t.test(
            'D18: moved to Closed (a hold state) after billing: issue succeeds',
            async () => {
              const rp = await workOrder('RP-9', [
                ['Hose', 'parts', '85.00', yesterday],
              ]);
              const invoice = (await press(rp.id)).documentId!;
              await move(rp.id, 'close');
              assert.equal(await issue(invoice, '89.25'), 'succeeded');
            },
          );

          await t.test(
            'D18: currency changed after billing: issue refuses; the next press moves the line to a draft in the new currency',
            async () => {
              const rp = await workOrder(
                'RP-10',
                [['Hose', 'parts', '85.00', yesterday]],
                true,
              );
              const invoice = (await press(rp.id)).documentId!;
              await updateOrder(rp.id, { [f('work_order_currency')]: 'USD' });
              assert.match(await issue(invoice, '89.25'), /lineSourceChanged/u);
              const again = await press(rp.id);
              assert.equal(again.withdrawn, 1);
              assert.notEqual(again.documentId, invoice);
            },
          );

          await t.test(
            'D18: a fenced header field (PO number) corrected after billing: issue refuses; the next press re-drafts and it issues',
            async () => {
              const rp = await workOrder(
                'RP-11',
                [['Hose', 'parts', '85.00', yesterday]],
                true,
              );
              const invoice = (await press(rp.id)).documentId!;
              await updateOrder(rp.id, { [f('work_order_po_number')]: 'PO-2' });
              assert.match(await issue(invoice, '89.25'), /lineSourceChanged/u);
              const again = await press(rp.id);
              assert.deepEqual([again.withdrawn, again.drafted], [1, 1]);
              assert.equal(await issue(invoice, '89.25'), 'succeeded');
            },
          );

          await t.test(
            'D18: moved to Cancelled (outside the hold states): issue refuses, the next press withdraws',
            async () => {
              const rp = await workOrder('RP-12', [
                ['Hose', 'parts', '85.00', yesterday],
                ['Labour', 'labour', '135.00', yesterday],
              ]);
              const invoice = (await press(rp.id)).documentId!;
              await move(rp.id, 'cancel');
              assert.match(
                await issue(invoice, '231.00'),
                /lineSourceChanged/u,
              );
              const again = await press(rp.id);
              assert.deepEqual([again.withdrawn, again.drafted], [2, 0]);
              assert.deepEqual(await invoiceLines(invoice), []);
            },
          );

          await t.test(
            'a press outside the gate (Cancelled) with unbilled lines refuses and writes nothing',
            async () => {
              const rp = await workOrder('RP-13', [
                ['Hose', 'parts', '85.00', yesterday],
              ]);
              await move(rp.id, 'cancel');
              assert.match(
                await refusal(rp.id),
                /RP-13 is Cancelled; bill it once it is Open or Done\./u,
              );
            },
          );

          await t.test(
            'fix round 1 (MONEY tax): a header tax code changed after billing holds the invoice; the next press re-drafts under the new code; a code outside the catalog is named and the line stays on its draft',
            async () => {
              const rp = await workOrder(
                'RP-15',
                [['Hose', 'parts', '85.00', yesterday]],
                true,
              );
              const invoice = (await press(rp.id)).documentId!;
              await updateOrder(rp.id, {
                [f('work_order_tax_code')]: 'TEST-EXEMPT',
              });
              assert.match(
                await issue(invoice, '89.25'),
                /lineSourceChanged/u,
                'a header tax code changed after billing must not issue under the old code',
              );
              const again = await press(rp.id);
              assert.deepEqual([again.withdrawn, again.drafted], [1, 1]);
              assert.deepEqual(
                (await invoiceLines(invoice)).map((l) => l.tax),
                ['TEST-EXEMPT'],
              );
              // N2: a stored code outside the catalog grammar.
              await updateOrder(rp.id, {
                [f('work_order_tax_code')]: 'gst 5%',
              });
              assert.match(
                await refusal(rp.id),
                /Hose on RP-15 has tax code “gst 5%”, which is not a code in the tax catalog\./u,
              );
              assert.deepEqual(
                (await invoiceLines(invoice)).map((l) => l.tax),
                ['TEST-EXEMPT'],
              );
            },
          );

          await t.test(
            'fix round 1 (D4): two concurrent presses bill each line once',
            async () => {
              const rp = await workOrder('RP-16', [
                ['Hose', 'parts', '85.00', yesterday],
                ['Labour', 'labour', '135.00', yesterday],
              ]);
              const both = await Promise.allSettled([
                press(rp.id),
                press(rp.id),
              ]);
              const drafted = both.flatMap((r) =>
                r.status === 'fulfilled' ? [r.value.drafted] : [],
              );
              assert.deepEqual(
                drafted.filter((n) => n > 0),
                [2],
                `one press drafts both lines: ${JSON.stringify(both)}`,
              );
              for (const r of both)
                if (r.status === 'rejected')
                  assert.match(
                    String((r.reason as Error).message),
                    /Nothing new to bill on RP-16\.|Something changed while you were billing/u,
                  );
              const live = await pool.query<{ n: string }>(
                `SELECT count(*)::text AS n FROM platform.open_item_supplied_lines
                  WHERE tenant_id=$1 AND consume_once AND released_at IS NULL
                    AND supply_key LIKE '%' || $2 || '%'`,
                [tenant, rp.id],
              );
              assert.equal(live.rows[0]!.n, '2', 'each line is supplied once');
            },
          );

          await t.test(
            'fix round 1 (D4): a void frees the lines; the next press bills them onto a new draft',
            async () => {
              const rp = await workOrder('RP-17', [
                ['Hose', 'parts', '85.00', yesterday],
              ]);
              const invoice = (await press(rp.id)).documentId!;
              assert.equal(await issue(invoice, '89.25'), 'succeeded');
              assert.match(await refusal(rp.id), /Nothing new to bill/u);
              succeeded(
                await world.invoke('custom_invoice_action_void', {
                  recordId: invoice,
                  expectedRevision: await revision(b.invoice, invoice),
                  arguments: {},
                }),
              );
              const again = await press(rp.id);
              assert.equal(again.drafted, 1);
              assert.notEqual(again.documentId, invoice);
            },
          );

          await t.test(
            'fix round 1 (N6): a negative amount refuses the press and drafts nothing',
            async () => {
              const rp = await workOrder('RP-18', [
                ['Hose', 'parts', '85.00', yesterday],
                ['Credit', 'parts', '-10.00', yesterday],
              ]);
              assert.match(
                await refusal(rp.id),
                /Credit on RP-18 has a negative amount; a credit is not billed here\./u,
              );
              const live = await pool.query<{ n: string }>(
                `SELECT count(*)::text AS n FROM platform.open_item_supplied_lines
                  WHERE tenant_id=$1 AND supply_key LIKE '%' || $2 || '%'`,
                [tenant, rp.id],
              );
              assert.equal(live.rows[0]!.n, '0');
            },
          );

          await t.test(
            'D18: customer changed after billing: issue refuses',
            async () => {
              const rp = await workOrder(
                'RP-19',
                [['Hose', 'parts', '85.00', yesterday]],
                true,
              );
              const invoice = (await press(rp.id)).documentId!;
              const other = await client('Beta');
              await pool.query(
                `UPDATE ${tableOf(b.order)} SET ${rel(b.orderClient)}=$3, revision=revision+1
                  WHERE tenant_id=$1 AND record_id=$2`,
                [tenant, rp.id, other],
              );
              assert.match(
                await issue(invoice, '89.25'),
                /lineSourceChanged/u,
                'an invoice must not issue to the old customer',
              );
            },
          );

          await t.test(
            'A3 ($company): the stored company moved under a billed line: issue refuses',
            async () => {
              const rp = await workOrder(
                'RP-20',
                [['Hose', 'parts', '85.00', yesterday]],
                true,
              );
              const invoice = (await press(rp.id)).documentId!;
              // No write path moves a record's company (ruling iii); the
              // test owner moves it to prove the cell is fenced.
              const owner = await pool.connect();
              try {
                await owner.query('BEGIN');
                await owner.query(
                  'SET LOCAL session_replication_role = replica',
                );
                await owner.query(
                  `UPDATE ${tableOf(b.order)} SET ${escapeIdentifier(entity(b.order).legalEntity!.column)}=$3
                    WHERE tenant_id=$1 AND record_id=$2`,
                  [tenant, rp.id, randomUUID()],
                );
                await owner.query('COMMIT');
              } finally {
                owner.release();
              }
              assert.match(
                await issue(invoice, '89.25'),
                /lineSourceChanged/u,
                'an invoice must not issue for a record of another company',
              );
            },
          );

          await t.test(
            'A7 (notOnInvoice): a service call line on a draft invoice cannot be changed or archived; once a person archives the invoice line, it can, and the next press drafts the new amount',
            async () => {
              const call = succeeded(
                await world.invoke('custom_service_call_create', {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: {
                    [f('service_call_name')]: 'SC-1',
                    [f('service_call_currency')]: 'CAD',
                  },
                  relations: { [b.callClient]: acme },
                }),
              ).recordId;
              const line = succeeded(
                await world.invoke('custom_service_call_lines_create', {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: {
                    [f('service_call_lines_line_number')]: '1',
                    [f('service_call_lines_part')]: 'Filter',
                    [f('service_call_lines_amount')]: '40',
                  },
                  relations: { [b.callLinesParent]: call },
                }),
              ).recordId;
              const billCall = () =>
                press(call, 'custom_service_call_invoice_generate', b.call);
              const invoice = (await billCall()).documentId!;
              const edit = async () =>
                world.invoke('custom_service_call_lines_update', {
                  recordId: line,
                  expectedRevision: await revision(b.callLines, line),
                  patch: { [f('service_call_lines_amount')]: '55' },
                });
              await assert.rejects(
                edit(),
                /This line is on an open invoice; remove it from that invoice before changing it\./u,
                'a notOnInvoice line on a draft invoice must not change',
              );
              await assert.rejects(
                world.invoke('custom_service_call_lines_archive', {
                  recordId: line,
                  expectedRevision: await revision(b.callLines, line),
                }),
                /This line is on an open invoice; remove it from that invoice before changing it\./u,
              );
              // Ruling (i): the person archives the invoice line by hand.
              const [drafted] = await invoiceLines(invoice);
              succeeded(
                await world.invoke('custom_invoice_lines_archive', {
                  recordId: drafted!.id,
                  expectedRevision: await revision(b.invoiceLines, drafted!.id),
                }),
              );
              succeeded(await edit());
              const again = await billCall();
              assert.deepEqual([again.withdrawn, again.drafted], [1, 1]);
              assert.deepEqual(
                (await invoiceLines(again.documentId!)).map((l) => l.amount),
                ['55.00'],
              );
            },
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
