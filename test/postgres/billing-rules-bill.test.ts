// postgres-suite: postgres-89 (estimate 360 s)
/**
 * BILLING-RULES slice 1 on PostgreSQL, through the Customize service a person
 * uses (`docs/design-notes/BILLING-RULES.md` §0, §4, §9): a work order with a
 * Bill button and a rule set (no charge when Warranty is ticked; the
 * customer's Discount % off every line).
 *
 * - C1: the discount nets each line once; tax is on the net; issue posts the
 *   nets with no discount leg; the evidence keeps gross, steps and net.
 * - C2, C15 (A1): a warranty job drafts 0.00 lines, issues with no entry and
 *   lands Settled; when warranty is denied, void posts nothing and releases
 *   the lines, and the next press bills them.
 * - C4: the customer's Discount % edited after drafting holds the invoice
 *   (a fence cell on the customer); the next press re-drafts it.
 * - C5: a rule set edited after drafting makes the draft stale (digest); the
 *   issued invoice is untouched.
 *
 * Work orders, clients and warranties are a test case only (rule 17).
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
import {
  DOCGEN_BILL,
  billWorkOrder,
  docgenBillPosting,
  docgenBillTypes,
} from '../helpers/docgen-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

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
  'BILLING-RULES slice 1: rules turn billed gross into nets, rule-zeroed lines are consumed and released by void, and every read field holds the draft',
  { timeout: 1_500_000 },
  async (t) => {
    await withEphemeralPostgres(
      'billing-rules-bill',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'billing-rules-bill',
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
          };
          // Tax on a published invoice type would backfill its lines' tax
          // code, so the invoice is created taxed, in one change.
          // The posting pins the invoice's live shape, so it follows.
          const [posting, tax] = docgenBillPosting();
          await ship({
            kind: 'changeSet',
            patches: [
              ...docgenBillTypes().patches,
              {
                kind: 'addField',
                entity: b.invoiceLines,
                field: { label: 'Rule', type: 'text' },
              },
              {
                kind: 'addField',
                entity: b.invoiceLines,
                field: { label: 'Gross', type: 'text' },
              },
              {
                kind: 'addField',
                entity: b.order,
                field: { label: 'Warranty', type: 'yesNo' },
              },
              {
                kind: 'addField',
                entity: b.client,
                field: { label: 'Discount', type: 'decimal', scale: 4 },
              },
              {
                kind: 'addField',
                entity: b.order,
                field: { label: 'Promo', type: 'decimal', scale: 4 },
              },
              tax,
            ],
          });
          await ship(posting);
          await ship(billWorkOrder());
          const ruleSet = (percentLabel = 'Customer discount') => ({
            kind: 'declareBillingRules',
            schemaVersion: 'v6',
            source: b.order,
            counterparty: b.orderClient,
            rules: [
              {
                kind: 'noCharge',
                label: 'Warranty — no charge',
                scope: { kind: 'allLines' },
                when: {
                  kind: 'checked',
                  operand: { on: 'header', fieldId: f('work_order_warranty') },
                },
              },
              {
                kind: 'percentOff',
                label: percentLabel,
                scope: { kind: 'allLines' },
                rate: { counterpartyFieldId: f('client_discount') },
              },
            ],
            show: {
              gross: f('invoice_lines_gross'),
              note: f('invoice_lines_rule'),
            },
          });
          await ship(ruleSet());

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

          // The company and one account per role (open-item posting's
          // setup). Books are NOT started yet: the first case issues before
          // books start (booksNotStarted), then starts them; every later
          // case posts.
          await pool.query(
            'INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
            [tenant, environment, COMPANY],
          );
          const startBooks = () =>
            pool.query(
              `UPDATE platform.ledger_companies SET books_start = $4
                WHERE (tenant_id,environment_id,company_id) = ($1,$2,$3) AND books_start IS NULL`,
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
          const setDiscount = async (id: string, percent: string | null) =>
            succeeded(
              await world.invoke('custom_client_update', {
                recordId: id,
                expectedRevision: await revision(b.client, id),
                patch: { [f('client_discount')]: percent },
              }),
            );
          await setDiscount(acme, '10');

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
          const press = async (id: string) => {
            const result = await world.invoke(
              'custom_work_order_invoice_generate',
              {
                recordId: id,
                expectedRevision: await revision(b.order, id),
              },
            );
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
                rule: string | null;
                gross: string | null;
              }>(
                `SELECT record_id::text AS id, revision::int AS revision,
                        ${col(b.invoiceLines, f('invoice_lines_rule'))} AS rule,
                        ${col(b.invoiceLines, f('invoice_lines_gross'))} AS gross,
                        ${col(b.invoiceLines, f('invoice_lines_item'))} AS item,
                        ${col(b.invoiceLines, f('invoice_lines_amount'))}::text AS amount,
                        ${col(b.invoiceLines, f('invoice_lines_posting_role'))}::text AS role,
                        ${col(b.invoiceLines, f('invoice_lines_tax_code'))}::text AS tax
                   FROM ${tableOf(b.invoiceLines)}
                  WHERE tenant_id=$1 AND ${rel(b.invoiceLinesParent)}=$2 AND archived_at IS NULL
                  ORDER BY 6`,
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
                  ORDER BY l.role_id, l.side`,
                [tenant, environment, invoiceId],
              )
            ).rows.map((r) => [r.role, r.side, r.amount]);
          // Days are kept in the past: the company's calendar day may be
          // behind UTC, and a document dated ahead of it is refused.
          const yesterday = day(-3);

          const updateWarranty = async (id: string, on: boolean) =>
            succeeded(
              await world.invoke('custom_work_order_update', {
                recordId: id,
                expectedRevision: await revision(b.order, id),
                patch: { [f('work_order_warranty')]: on } as never,
              }),
            );
          const voidInvoice = async (invoiceId: string) => {
            try {
              const result = await world.invoke('custom_invoice_action_void', {
                recordId: invoiceId,
                expectedRevision: await revision(b.invoice, invoiceId),
                arguments: {},
              });
              return result.outcome;
            } catch (error) {
              return `${String((error as { code?: string }).code)} ${(error as Error).message}`;
            }
          };
          const stateColumn = () =>
            escapeIdentifier(
              (
                entity(b.invoice).derivedStateFields[0] ??
                entity(b.invoice).columns.find((c) =>
                  c.canonicalFieldId.includes(':derived_state_field.'),
                )!
              ).physicalName,
            );
          const invoiceState = async (invoiceId: string) =>
            (
              await pool.query<{ state: string }>(
                `SELECT ${stateColumn()}::text AS state FROM ${tableOf(b.invoice)}
                  WHERE tenant_id=$1 AND record_id=$2`,
                [tenant, invoiceId],
              )
            ).rows[0]!.state;
          const evidence = async (invoiceId: string) =>
            (
              await pool.query<{ adjustments: unknown }>(
                `SELECT adjustments FROM platform.open_item_supplied_lines
                  WHERE tenant_id=$1 AND item_id=$2 AND released_at IS NULL
                  ORDER BY (adjustments->>'grossCents')::numeric`,
                [tenant, invoiceId],
              )
            ).rows.map((r) => r.adjustments);
          const entries = async (invoiceId: string) =>
            Number(
              (
                await pool.query<{ n: string }>(
                  `SELECT count(*)::text AS n FROM platform.ledger_entries
                    WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
                  [tenant, environment, invoiceId],
                )
              ).rows[0]!.n,
            );

          const dispositions = async (invoiceId: string) =>
            (
              await pool.query<{ reason: string; not_posted: string | null }>(
                `SELECT reason_code AS reason, not_posted FROM platform.open_item_post_dispositions
                  WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 ORDER BY reason_code`,
                [tenant, environment, invoiceId],
              )
            ).rows.map((r) => [r.reason, r.not_posted]);

          await t.test(
            'A1 pre-books: a 0.00 warranty invoice issued before books start is voided after they start, posts nothing, and the next press drafts 220.00; a non-zero one still refuses voidBeforeBooks',
            async () => {
              // No discount: the re-drafted lines are the gross, 220.00.
              await setDiscount(acme, null);
              try {
                const rp = await workOrder(
                  'RP-3 warranty before books',
                  [
                    ['Hose', 'parts', '85.00', yesterday],
                    ['Labour 1.5 h', 'labour', '135.00', yesterday],
                  ],
                  true,
                );
                await updateWarranty(rp.id, true);
                const zero = (await press(rp.id)).documentId!;
                assert.equal(await issue(zero, '0'), 'succeeded');
                assert.equal(
                  await invoiceState(zero),
                  b.state('invoice_settled'),
                );
                assert.deepEqual(await dispositions(zero), [
                  ['openItem.issue', 'booksNotStarted'],
                ]);
                const charged = await workOrder('RP-3b before books', [
                  ['Hose', 'parts', '100.00', yesterday],
                ]);
                const open = (await press(charged.id)).documentId!;
                assert.equal(await issue(open, '105'), 'succeeded');
                assert.deepEqual(await dispositions(open), [
                  ['openItem.issue', 'booksNotStarted'],
                ]);
                await startBooks();
                // Every other voidBeforeBooks case is unchanged.
                assert.match(
                  await voidInvoice(open),
                  /openItemPost\.voidBeforeBooks/u,
                  'a non-zero item issued before books start still refuses',
                );
                // The supplier denies the warranty after books start.
                await updateWarranty(rp.id, false);
                assert.equal(await voidInvoice(zero), 'succeeded');
                assert.equal(await invoiceState(zero), b.state('invoice_void'));
                assert.equal(await entries(zero), 0, 'the void posts nothing');
                assert.deepEqual(await dispositions(zero), [
                  ['openItem.issue', 'booksNotStarted'],
                  ['openItem.void', 'zeroTotal'],
                ]);
                const again = await press(rp.id);
                assert.equal(again.drafted, 2);
                assert.deepEqual(
                  (await invoiceLines(again.documentId!))
                    .map((l) => l.amount)
                    .sort(),
                  ['135.00', '85.00'],
                  'the next press drafts 220.00',
                );
              } finally {
                await startBooks();
                await setDiscount(acme, '10');
              }
            },
          );

          await t.test(
            'C1: the customer discount nets each line once, tax is on the net, and issue posts the nets with no discount leg',
            async () => {
              const rp = await workOrder('RP-4 excavator EX-7', [
                ['Hose', 'parts', '85.00', yesterday],
                ['Labour 1.5 h', 'labour', '135.00', yesterday],
              ]);
              const result = await press(rp.id);
              assert.equal(result.drafted, 2);
              assert.match(
                result.notes.join(' '),
                /Customer discount applied to 2 lines \(−22\.00\)\./u,
              );
              const invoice = result.documentId!;
              assert.deepEqual(
                (await invoiceLines(invoice)).map((l) => [
                  l.item,
                  l.amount,
                  l.gross,
                  l.rule,
                ]),
                [
                  ['Labour 1.5 h', '121.50', '135.00', 'Customer discount'],
                  ['Hose', '76.50', '85.00', 'Customer discount'],
                ],
              );
              assert.deepEqual(await evidence(invoice), [
                {
                  grossCents: '8500',
                  netCents: '7650',
                  steps: [
                    {
                      ruleId: `${NS}billing_rule.custom_work_order_customer_discount`,
                      kind: 'percentOff',
                      rate: '10',
                      cents: '850',
                    },
                  ],
                  companionOf: null,
                },
                {
                  grossCents: '13500',
                  netCents: '12150',
                  steps: [
                    {
                      ruleId: `${NS}billing_rule.custom_work_order_customer_discount`,
                      kind: 'percentOff',
                      rate: '10',
                      cents: '1350',
                    },
                  ],
                  companionOf: null,
                },
              ]);
              // 5% on 198.00 = 9.90; total 207.90.
              assert.equal(await issue(invoice, '207.90'), 'succeeded');
              const posted = await journal(invoice);
              assert.deepEqual(
                posted.sort(),
                [
                  [role('other_income'), 'C', '12150'],
                  [role('receivable'), 'D', '20790'],
                  [role('revenue'), 'C', '7650'],
                  [role('tax_payable'), 'C', '990'],
                ].sort(),
                'issue posts the nets, the tax on the nets, and no discount leg',
              );
            },
          );

          await t.test(
            'C2, C15 (A1): a warranty job drafts 0.00 lines and issues Settled with no entry; when warranty is denied, void posts nothing and the next press bills the lines',
            async () => {
              // A Customize record is edited in its first state (Open), where
              // the Bill button is also offered.
              const rp = await workOrder(
                'RP-5 warranty',
                [
                  ['Hose', 'parts', '85.00', yesterday],
                  ['Labour 1.5 h', 'labour', '135.00', yesterday],
                ],
                true,
              );
              await updateWarranty(rp.id, true);
              const result = await press(rp.id);
              assert.equal(result.drafted, 2, JSON.stringify(result));
              assert.match(
                result.notes.join(' '),
                /Hose on RP-5 warranty: Warranty — no charge: 0\.00 \(was 85\.00\)\./u,
              );
              const invoice = result.documentId!;
              assert.deepEqual(
                (await invoiceLines(invoice))
                  .map((l) => [l.amount, l.gross])
                  .sort(),
                [
                  ['0.00', '135.00'],
                  ['0.00', '85.00'],
                ],
              );
              assert.equal(await issue(invoice, '0'), 'succeeded');
              assert.equal(
                await invoiceState(invoice),
                b.state('invoice_settled'),
                'a zero-total issue lands Settled',
              );
              assert.equal(await entries(invoice), 0, 'zeroTotal: no entry');
              // The supplier denies the warranty.
              await updateWarranty(rp.id, false);
              assert.match(
                await refusal(rp.id),
                /Nothing new to bill on RP-5 warranty\./u,
                'a rule-zeroed line is consumed (door R10)',
              );
              assert.equal(
                await voidInvoice(invoice),
                'succeeded',
                'A1: a settled 0.00 invoice with nothing applied is voided',
              );
              assert.equal(
                await invoiceState(invoice),
                b.state('invoice_void'),
              );
              assert.equal(await entries(invoice), 0, 'the void posts nothing');
              const again = await press(rp.id);
              assert.equal(again.drafted, 2);
              assert.deepEqual(
                (await invoiceLines(again.documentId!)).map((l) => l.amount),
                ['121.50', '76.50'],
                'the denied warranty bills 220.00 less 10%',
              );
            },
          );

          await t.test(
            'C4: the customer Discount % edited after drafting holds the invoice; the next press re-drafts at the new percent',
            async () => {
              const rp = await workOrder('RP-6', [
                ['Hose', 'parts', '100.00', yesterday],
              ]);
              const first = await press(rp.id);
              const invoice = first.documentId!;
              await setDiscount(acme, '20');
              try {
                assert.match(
                  await issue(invoice, '94.50'),
                  /openItem\.lineSourceChanged/u,
                  'a moved customer cell holds the drafted line',
                );
                const second = await press(rp.id);
                assert.equal(second.withdrawn, 1);
                assert.deepEqual(
                  (await invoiceLines(second.documentId!)).map((l) => l.amount),
                  ['80.00'],
                );
              } finally {
                await setDiscount(acme, '10');
              }
            },
          );

          await t.test(
            'C4 (W1): a Discount % committed while the press waits on the customer lock refuses the press; nothing is drafted at the old percent',
            async () => {
              const rp = await workOrder('RP-6b', [
                ['Hose', 'parts', '100.00', yesterday],
              ]);
              // Another writer holds the customer row while the press reads
              // it; the press's FOR SHARE waits, then sees a new revision.
              const blocker = await pool.connect();
              try {
                await blocker.query('BEGIN');
                await blocker.query(
                  `UPDATE ${tableOf(b.client)} SET ${col(b.client, f('client_discount'))} = 20, revision = revision + 1
                    WHERE tenant_id=$1 AND record_id=$2`,
                  [tenant, acme],
                );
                const pressing = refusal(rp.id);
                for (let waited = 0; ; waited++) {
                  const blocked = await pool.query<{ n: number }>(
                    `SELECT count(*)::int AS n FROM pg_stat_activity
                      WHERE datname = current_database() AND wait_event_type = 'Lock'`,
                  );
                  if (blocked.rows[0]!.n > 0) break;
                  assert.ok(
                    waited < 600,
                    'the press never waited on the customer',
                  );
                  await new Promise((resolve) => setTimeout(resolve, 50));
                }
                await blocker.query('COMMIT');
                assert.match(
                  await pressing,
                  /Something changed while you were billing; try again\./u,
                  'a customer cell moved under the lock refuses the press',
                );
              } finally {
                await blocker.query('ROLLBACK').catch(() => undefined);
                blocker.release();
                await setDiscount(acme, '10');
              }
              const second = await press(rp.id);
              assert.deepEqual(
                (await invoiceLines(second.documentId!)).map((l) => l.amount),
                ['90.00'],
              );
            },
          );

          await t.test(
            'C5: a rule set edited after drafting makes the draft stale; the issued invoice is untouched',
            async () => {
              const issued = await workOrder('RP-7', [
                ['Hose', 'parts', '100.00', yesterday],
              ]);
              const kept = (await press(issued.id)).documentId!;
              assert.equal(await issue(kept, '94.50'), 'succeeded');
              const drafted = await workOrder('RP-8', [
                ['Hose', 'parts', '100.00', yesterday],
              ]);
              const draft = (await press(drafted.id)).documentId!;
              await ship(ruleSet('Loyalty discount'));
              void draft;
              const again = await press(drafted.id);
              assert.equal(again.withdrawn, 1, 'the digest moved: re-drafted');
              assert.deepEqual(
                (await invoiceLines(again.documentId!)).map((l) => l.rule),
                ['Loyalty discount'],
              );
              assert.deepEqual(
                (await invoiceLines(kept)).map((l) => [l.amount, l.rule]),
                [['90.00', 'Customer discount']],
                'issued rows are never touched',
              );
              assert.match(await refusal(issued.id), /Nothing new to bill/u);
            },
          );

          await t.test(
            'claim 6: any settled item other than a 0.00 one with nothing applied still refuses void (notOpen)',
            async () => {
              const rp = await workOrder('RP-9', [
                ['Hose', 'parts', '100.00', yesterday],
              ]);
              const invoice = (await press(rp.id)).documentId!;
              assert.equal(await issue(invoice, '94.50'), 'succeeded');
              // Settled with a 94.50 total and nothing applied: this fixture
              // has no payment, so the test owner moves the state.
              await pool.query(
                `UPDATE ${tableOf(b.invoice)} SET ${stateColumn()} = $3 WHERE tenant_id=$1 AND record_id=$2`,
                [tenant, invoice, b.state('invoice_settled')],
              );
              assert.match(
                await voidInvoice(invoice),
                /openItem\.notOpen/u,
                'a settled item with a total is not voided',
              );
              assert.equal(await entries(invoice), 1, 'only the issue entry');
            },
          );

          await t.test(
            '0140: supplied-line evidence must be an object with grossCents, netCents and steps; anything else is refused, never stored as NULL',
            async () => {
              const columns = (
                await pool.query<{ name: string }>(
                  `SELECT column_name AS name FROM information_schema.columns
                    WHERE table_schema = 'platform' AND table_name = 'open_item_supplied_lines'
                    ORDER BY ordinal_position`,
                )
              ).rows.map((r) => r.name);
              const select = columns
                .map((c) =>
                  c === 'adjustments'
                    ? '$2::jsonb'
                    : c === 'line_id'
                      ? 'gen_random_uuid()'
                      : c === 'supply_key'
                        ? `s.supply_key || '-copy'`
                        : `s.${escapeIdentifier(c)}`,
                )
                .join(', ');
              /** A copy of a drafted row with other evidence, rolled back. */
              const copy = async (adjustments: string) => {
                const client = await pool.connect();
                try {
                  await client.query('BEGIN');
                  await client.query(
                    `INSERT INTO platform.open_item_supplied_lines (${columns.map((c) => escapeIdentifier(c)).join(', ')})
                     SELECT ${select} FROM platform.open_item_supplied_lines s
                      WHERE s.tenant_id = $1 AND s.adjustments IS NOT NULL LIMIT 1`,
                    [tenant, adjustments],
                  );
                  return 'stored';
                } catch (error) {
                  return String((error as { code?: string }).code);
                } finally {
                  await client.query('ROLLBACK');
                  client.release();
                }
              };
              assert.equal(
                await copy('{"grossCents":"100","netCents":"90","steps":[]}'),
                'stored',
                'well-formed evidence is stored',
              );
              for (const [name, value] of [
                ['an empty object', '{}'],
                ['no steps', '{"grossCents":"100","netCents":"90"}'],
                ['no netCents', '{"grossCents":"100","steps":[]}'],
                ['no grossCents', '{"netCents":"90","steps":[]}'],
                ['a JSON null', 'null'],
                ['a string', '"evidence"'],
                ['an array', '[]'],
              ] as const)
                assert.equal(await copy(value), '23514', `${name} is refused`);
              // Through the supplier function: a present non-object is
              // refused (23514), not coerced to NULL.
              const through = async (adjustments: string) => {
                const client = await pool.connect();
                try {
                  await client.query('BEGIN');
                  const receipt = (
                    await client.query<{
                      principal: string;
                      action: string;
                      key: string;
                    }>(
                      `INSERT INTO platform.semantic_operation_receipts
                       SELECT r.tenant_id, r.environment_id, r.principal_id, r.release_id, r.release_content_hash,
                              r.action_id, gen_random_uuid(), r.input_digest, r.mutation_result, gen_random_uuid(),
                              r.correlation_id, r.change_document_id, r.domain_event_id, r.outbox_id, r.recorded_at
                         FROM platform.semantic_operation_receipts r JOIN platform.open_item_supplied_lines s
                           ON (s.tenant_id, s.environment_id, s.invocation_id) = (r.tenant_id, r.environment_id, r.invocation_id)
                        WHERE s.tenant_id = $1 AND s.adjustments IS NOT NULL LIMIT 1
                       RETURNING principal_id::text AS principal, action_id AS action, idempotency_key::text AS key`,
                      [tenant],
                    )
                  ).rows[0]!;
                  await client.query(
                    `SELECT set_config('north_star.tenant_id', $1, true), set_config('north_star.environment_id', $2, true),
                            set_config('north_star.principal_id', $3, true)`,
                    [tenant, environment, receipt.principal],
                  );
                  await client.query(
                    `SELECT platform.open_item_supply_lines(s.supplier, $2, $3::uuid,
                       jsonb_build_array(jsonb_build_object('legalEntityId', s.legal_entity_id, 'itemId', s.item_id,
                         'lineId', gen_random_uuid(), 'lineRevision', 1, 'counterpartyId', s.counterparty_id,
                         'currency', s.currency, 'supplyKey', s.supply_key || '-fn', 'sources', s.sources,
                         'earnedThrough', s.earned_through::text, 'adjustments', $4::jsonb)), '{}'::uuid[])
                       FROM platform.open_item_supplied_lines s WHERE s.tenant_id = $1 AND s.adjustments IS NOT NULL LIMIT 1`,
                    [tenant, receipt.action, receipt.key, adjustments],
                  );
                  return 'stored';
                } catch (error) {
                  return `${String((error as { code?: string }).code)} ${(error as Error).message}`;
                } finally {
                  await client.query('ROLLBACK');
                  client.release();
                }
              };
              assert.equal(
                await through(
                  '{"grossCents":"100","netCents":"90","steps":[]}',
                ),
                'stored',
              );
              for (const value of ['{}', 'null', '"evidence"'])
                assert.match(
                  await through(value),
                  /^23514 /u,
                  `${value} through the supplier function is refused`,
                );
            },
          );

          await t.test(
            'rules through the press: omit drafts nothing, 100% from a header field zeroes one line beside a charged line on one invoice, and a percent literal edited by a shipped change re-drafts',
            async () => {
              const labour = `${NS}option.custom_work_order_lines_kind_labour`;
              const parts = `${NS}option.custom_work_order_lines_kind_parts`;
              const kindField = f('work_order_lines_kind');
              const promoSet = (loyalty: string) => ({
                kind: 'declareBillingRules',
                schemaVersion: 'v6',
                source: b.order,
                counterparty: b.orderClient,
                rules: [
                  {
                    kind: 'noCharge',
                    label: 'Warranty labour — left off',
                    scope: {
                      kind: 'choice',
                      fieldId: kindField,
                      optionIds: [labour],
                    },
                    when: {
                      kind: 'checked',
                      operand: {
                        on: 'header',
                        fieldId: f('work_order_warranty'),
                      },
                    },
                    show: 'omit',
                  },
                  {
                    kind: 'percentOff',
                    label: 'Parts promo',
                    scope: {
                      kind: 'choice',
                      fieldId: kindField,
                      optionIds: [parts],
                    },
                    rate: { fieldId: f('work_order_promo') },
                  },
                  {
                    kind: 'percentOff',
                    label: 'Loyalty',
                    scope: { kind: 'allLines' },
                    rate: { value: loyalty },
                  },
                ],
                show: {
                  gross: f('invoice_lines_gross'),
                  note: f('invoice_lines_rule'),
                },
              });
              await ship(promoSet('5'));
              const setPromo = async (id: string, percent: string) =>
                succeeded(
                  await world.invoke('custom_work_order_update', {
                    recordId: id,
                    expectedRevision: await revision(b.order, id),
                    patch: { [f('work_order_promo')]: percent },
                  }),
                );

              // 100% from a field: the Hose is zeroed beside the charged Labour.
              const promo = await workOrder(
                'RP-10 promo',
                [
                  ['Hose', 'parts', '85.00', yesterday],
                  ['Labour 1.5 h', 'labour', '135.00', yesterday],
                ],
                true,
              );
              await setPromo(promo.id, '100');
              const promoted = await press(promo.id);
              assert.equal(promoted.drafted, 2, JSON.stringify(promoted));
              const invoice = promoted.documentId!;
              assert.deepEqual(
                (await invoiceLines(invoice)).map((l) => [
                  l.item,
                  l.amount,
                  l.gross,
                ]),
                [
                  ['Hose', '0.00', '85.00'],
                  ['Labour 1.5 h', '128.25', '135.00'],
                ],
                '135.00 less 5% beside a parts line at 100% off',
              );
              assert.deepEqual(
                (await evidence(invoice)).map(
                  (e) =>
                    (e as { netCents: string; steps: { rate: string }[] })
                      .netCents +
                    ' ' +
                    (e as { steps: { rate: string }[] }).steps
                      .map((x) => x.rate)
                      .join(','),
                ),
                ['0 100,5', '12825 5'],
                'the 100% step zeroes the line; the loyalty step after it is 0',
              );
              // 128.25 + 5% tax 6.41 = 134.66; one leg of other income only.
              assert.equal(await issue(invoice, '134.66'), 'succeeded');
              assert.deepEqual(
                (await journal(invoice)).sort(),
                [
                  [role('other_income'), 'C', '12825'],
                  [role('receivable'), 'D', '13466'],
                  [role('tax_payable'), 'C', '641'],
                ].sort(),
                'the zeroed line posts nothing; the charged line posts its net',
              );

              // Omit: warranty labour is left off the invoice; the Hose bills.
              const omitted = await workOrder(
                'RP-11 warranty labour',
                [
                  ['Hose', 'parts', '100.00', yesterday],
                  ['Labour 1.5 h', 'labour', '135.00', yesterday],
                ],
                true,
              );
              await updateWarranty(omitted.id, true);
              const left = await press(omitted.id);
              assert.equal(left.drafted, 1, JSON.stringify(left));
              assert.deepEqual(
                (await invoiceLines(left.documentId!)).map((l) => [
                  l.item,
                  l.amount,
                  l.rule,
                ]),
                [['Hose', '95.00', 'Loyalty']],
                'the omitted labour line is not on the invoice',
              );

              // C5 with a percent literal: 5% becomes 7% by a shipped change.
              await ship(promoSet('7'));
              const redrafted = await press(omitted.id);
              assert.equal(redrafted.withdrawn, 1, 'the digest moved');
              assert.deepEqual(
                (await invoiceLines(redrafted.documentId!)).map((l) => [
                  l.item,
                  l.amount,
                ]),
                [['Hose', '93.00']],
                'the edited literal re-drafts at 7%',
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
