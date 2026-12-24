// postgres-suite: postgres-125 (estimate 439 s)
/**
 * BILLABLE-SOURCES-1 on PostgreSQL through the Customize service a person
 * uses: a "Collect billable" button on a draft invoice gathers the open
 * billable records of three owner-built record types (Time entry: Hours x
 * Rate once Approved; Part use: Qty x the linked Part's Price once Consumed;
 * Delivery: Qty x Rate once Delivered) for the invoice's customer, currency,
 * company and period, one line per record, and issue posts exactly them.
 *
 * - C1: approved time entries and consumed parts land on one invoice;
 *   unapproved time, another customer's time and time outside the period do
 *   not; 1.25 h x 10.10 is 12.62 (half-even); issue posts the line total.
 * - C2: a collected record is billed once: a second invoice for the same
 *   customer and period collects nothing, and a second live row under the
 *   same key is refused by the consume-once index.
 * - C3: voiding the invoice frees its records; the next invoice collects them.
 * - C4: three deliveries in one month land on one invoice per customer.
 * - C5: a record changed after it was collected holds the invoice; the next
 *   press replaces its line and the invoice issues.
 * - C8 (RATED-SOURCES-2): two invoice types collect one record type; a
 *   record belongs to the first open draft that collected it, the other
 *   type's press says which draft holds it, and that draft still issues.
 *
 * Time entries, parts and deliveries are a test case only (rule 17).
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
  BILLABLE,
  billableTypes,
  collectBillable,
  collectProgress,
  progressInvoiceType,
} from '../helpers/billable-fixture.js';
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
    derivedStateFields: { fieldId: string; physicalName: string }[];
  }[];
  relations: { relationId: string; relationColumn: { physicalName: string } }[];
}

test(
  'BILLABLE-SOURCES-1: a draft invoice collects open billable records of several types for its customer and period, once each, and issue posts them',
  { timeout: 1_500_000 },
  async (t) => {
    await withEphemeralPostgres(
      'billable-sources',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'billable-sources',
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
          for (const change of billableTypes()) await ship(change);
          await ship(collectBillable());
          await ship(progressInvoiceType());
          await ship(collectProgress());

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
          const client = (name: string) =>
            create('client', { [f('client_name')]: name }, {}, false);
          const acme = await client('Acme');
          const beta = await client('Beta');
          const filter = await create(
            'part',
            { [f('part_name')]: 'Filter', [f('part_price')]: '12.5' },
            {},
            false,
          );
          const move = async (local: string, id: string, action: string) =>
            succeeded(
              await world.invoke(`custom_${local}_action_${action}`, {
                recordId: id,
                expectedRevision: await revision(
                  `northstar.app:entity.custom_${local}`,
                  id,
                ),
              }),
            );
          const time = async (
            name: string,
            who: string,
            hours: string,
            rate: string,
            on: string,
            approve = true,
          ) => {
            const id = await create(
              'time_entry',
              {
                [f('time_entry_name')]: name,
                [f('time_entry_currency')]: 'CAD',
                [f('time_entry_hours')]: canon(hours),
                [f('time_entry_rate')]: canon(rate),
                [f('time_entry_worked_on')]: on,
              },
              { [b.timeClient]: who },
            );
            if (approve) await move('time_entry', id, 'approve');
            return id;
          };
          const partUse = async (
            name: string,
            who: string,
            qty: string,
            on: string,
          ) => {
            const id = await create(
              'part_use',
              {
                [f('part_use_name')]: name,
                [f('part_use_currency')]: 'CAD',
                [f('part_use_qty')]: canon(qty),
                [f('part_use_used_on')]: on,
              },
              { [b.useClient]: who, [b.usePart]: filter },
            );
            await move('part_use', id, 'consume');
            return id;
          };
          const delivery = async (
            name: string,
            who: string,
            qty: string,
            rate: string,
            on: string,
          ) => {
            const id = await create(
              'delivery',
              {
                [f('delivery_name')]: name,
                [f('delivery_currency')]: 'CAD',
                [f('delivery_qty')]: canon(qty),
                [f('delivery_rate')]: canon(rate),
                [f('delivery_delivered_on')]: on,
              },
              { [b.deliveryClient]: who },
            );
            await move('delivery', id, 'deliver');
            return id;
          };
          const invoice = async (
            who: string,
            from: string,
            to: string,
            name = 'Statement',
          ) =>
            create(
              'invoice',
              {
                [f('invoice_name')]: name,
                [f('invoice_currency')]: 'CAD',
                [f('invoice_period_from')]: from,
                [f('invoice_period_to')]: to,
              },
              { [b.invoiceClient]: who },
            );
          const press = async (id: string) => {
            const result = await world.invoke(
              'custom_invoice_collect_generate',
              {
                recordId: id,
                expectedRevision: await revision(b.invoice, id),
              },
            );
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.capabilityResult as {
              documentId: string;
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
          const live = async (recordId: string) =>
            Number(
              (
                await pool.query<{ n: string }>(
                  `SELECT count(*)::text AS n FROM platform.open_item_supplied_lines
                    WHERE tenant_id=$1 AND released_at IS NULL AND supply_key LIKE '%' || $2 || '%'`,
                  [tenant, recordId],
                )
              ).rows[0]!.n,
            );

          // Records of the first period (all days in the past).
          const from = day(-40);
          const to = day(-2);
          const t1 = await time(
            'Survey 1.25 h',
            acme,
            '1.25',
            '10.10',
            day(-10),
          );
          const t2 = await time('Repair 2 h', acme, '2', '40', day(-9));
          const pending = await time(
            'Draft 3 h',
            acme,
            '3',
            '40',
            day(-9),
            false,
          );
          const old = await time('Old 1 h', acme, '1', '40', day(-60));
          const other = await time('Beta 4 h', beta, '4', '40', day(-9));
          const p1 = await partUse('Filter x2', acme, '2', day(-8));
          let first = '';

          await t.test(
            'C1: approved time entries and consumed parts land on one invoice for the customer and period; 1.25 h x 10.10 is 12.62; issue posts exactly the line total',
            async () => {
              first = await invoice(acme, from, to);
              const result = await press(first);
              assert.equal(result.drafted, 3, JSON.stringify(result));
              assert.deepEqual(
                (await lines(first)).map((l) => [l.item, l.amount, l.role]),
                [
                  ['Filter x2', '25.00', role('revenue')],
                  ['Repair 2 h', '80.00', role('other_income')],
                  ['Survey 1.25 h', '12.62', role('other_income')],
                ],
                'one line per approved or consumed Acme record in the period, half-even to the cent',
              );
              for (const id of [pending, old, other])
                assert.equal(await live(id), 0, 'not collected');
              assert.match(
                await refusal(first),
                /Nothing new to collect for this customer and period\./u,
              );
              assert.equal(await issue(first, '117.62'), 'succeeded');
              assert.deepEqual(
                await journal(first),
                [
                  [role('other_income'), 'C', '9262'],
                  [role('receivable'), 'D', '11762'],
                  [role('revenue'), 'C', '2500'],
                ],
                'the posting equals the collected lines, cent for cent',
              );
            },
          );

          await t.test(
            "C3b: another customer's records never reach this customer's invoice",
            async () => {
              const betaInvoice = await invoice(beta, from, to);
              const result = await press(betaInvoice);
              assert.equal(result.drafted, 1);
              assert.deepEqual(
                (await lines(betaInvoice)).map((l) => [l.item, l.amount]),
                [['Beta 4 h', '160.00']],
                "Beta's invoice holds only Beta's record",
              );
              assert.ok(
                !(await lines(first)).some((l) => l.item === 'Beta 4 h'),
                "Acme's invoice never holds Beta's record",
              );
            },
          );

          let second = '';
          await t.test(
            'C2: a collected record is billed once: a second invoice for the same customer and period collects nothing, and a second live row is refused',
            async () => {
              second = await invoice(acme, from, to, 'Statement again');
              assert.match(
                await refusal(second),
                /Nothing new to collect for this customer and period\./u,
              );
              assert.deepEqual(await lines(second), []);
              for (const id of [t1, t2, p1])
                assert.equal(await live(id), 1, 'each record is supplied once');
              const row = (
                await pool.query<Record<string, unknown>>(
                  `SELECT * FROM platform.open_item_supplied_lines
                    WHERE tenant_id=$1 AND consume_once AND released_at IS NULL
                      AND supply_key LIKE '%' || $2 || '%' LIMIT 1`,
                  [tenant, t1],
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
                    second,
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
                'a second live row under a billed key is refused by the consume-once index',
              );
            },
          );

          await t.test(
            'C3: voiding the invoice frees its records; the next invoice collects them again',
            async () => {
              succeeded(
                await world.invoke('custom_invoice_action_void', {
                  recordId: first,
                  expectedRevision: await revision(b.invoice, first),
                  arguments: {},
                }),
              );
              for (const id of [t1, t2, p1])
                assert.equal(await live(id), 0, 'the void released the row');
              const again = await press(second);
              assert.equal(again.drafted, 3, 'the freed records are collected');
              assert.deepEqual(
                (await lines(second)).map((l) => l.amount),
                ['25.00', '80.00', '12.62'],
              );
            },
          );

          await t.test(
            'C4: three deliveries in one month land on one invoice per customer',
            async () => {
              const start = day(-120);
              const end = day(-91);
              await delivery('D-1', acme, '3', '15.00', day(-118));
              await delivery('D-2', acme, '1.5', '15.00', day(-105));
              await delivery('D-3', acme, '10', '2.25', day(-92));
              await delivery('D-4 next month', acme, '1', '15.00', day(-80));
              await delivery('B-1', beta, '2', '15.00', day(-110));
              await delivery('B-2', beta, '1', '15.00', day(-100));
              const acmeMonth = await invoice(acme, start, end, 'Acme month');
              const betaMonth = await invoice(beta, start, end, 'Beta month');
              assert.equal((await press(acmeMonth)).drafted, 3);
              assert.equal((await press(betaMonth)).drafted, 2);
              assert.deepEqual(
                (await lines(acmeMonth)).map((l) => [l.item, l.amount]),
                [
                  ['D-1', '45.00'],
                  ['D-2', '22.50'],
                  ['D-3', '22.50'],
                ],
              );
              assert.deepEqual(
                (await lines(betaMonth)).map((l) => [l.item, l.amount]),
                [
                  ['B-1', '30.00'],
                  ['B-2', '15.00'],
                ],
              );
              assert.equal(await issue(acmeMonth, '90.00'), 'succeeded');
              assert.deepEqual(await journal(acmeMonth), [
                [role('receivable'), 'D', '9000'],
                [role('revenue'), 'C', '9000'],
              ]);
            },
          );

          await t.test(
            'C5: a record changed after it was collected holds the invoice until the next press replaces its line',
            async () => {
              const t3 = await time('Late 1 h', acme, '1', '50', day(-5));
              const late = await invoice(acme, day(-6), day(-4), 'Late');
              assert.equal((await press(late)).drafted, 1);
              succeeded(
                await world.invoke('custom_time_entry_update', {
                  recordId: t3,
                  expectedRevision: await revision(b.time, t3),
                  patch: { [f('time_entry_hours')]: '2' },
                }),
              );
              assert.match(
                await issue(late, '50.00'),
                /lineSourceChanged|changed/u,
                'the changed record holds the invoice',
              );
              const again = await press(late);
              assert.deepEqual([again.withdrawn, again.drafted], [1, 1]);
              assert.deepEqual(
                (await lines(late)).map((l) => l.amount),
                ['100.00'],
              );
              assert.equal(await issue(late, '100.00'), 'succeeded');
              // PRICED-SUPPLY-1: a line taken off and not drafted again is named.
              const zero = await time('Zeroed', acme, '1', '50', day(-9));
              const kept = await invoice(acme, day(-9), day(-9), 'Zeroed day');
              assert.equal((await press(kept)).drafted, 1);
              succeeded(
                await world.invoke('custom_time_entry_update', {
                  recordId: zero,
                  expectedRevision: await revision(b.time, zero),
                  patch: { [f('time_entry_hours')]: '0' },
                }),
              );
              const off = await press(kept);
              assert.deepEqual([off.withdrawn, off.drafted], [1, 0]);
              assert.match(
                off.notes.join(' '),
                /Zeroed.* comes to 0\.00 and was not billed\. .*Zeroed.* was taken off this invoice\./u,
              );
            },
          );

          await t.test(
            'C6: a record on a draft invoice that is later archived, or whose line is archived by hand, is released and collected by the next press; the restored draft bills nothing twice',
            async () => {
              const start = day(-170);
              const end = day(-141);
              const a1 = await delivery('A-1', acme, '2', '10.00', day(-165));
              const a2 = await delivery('A-2', acme, '3', '10.00', day(-160));
              const archived = await invoice(acme, start, end, 'Wrong ref');
              assert.equal((await press(archived)).drafted, 2);
              // The generic archive of a draft (an invoice type that
              // declares one): the document row is archived, nothing else.
              const archive = (on: boolean) =>
                pool.query(
                  `UPDATE ${tableOf(b.invoice)} SET archived_at = ${on ? 'clock_timestamp()' : 'NULL'}, revision = revision + 1
                    WHERE tenant_id=$1 AND record_id=$2`,
                  [tenant, archived],
                );
              await archive(true);
              const fresh = await invoice(acme, start, end, 'Starts over');
              const result = await press(fresh);
              assert.equal(
                result.drafted,
                2,
                `a record stranded on an archived draft is collected again: ${JSON.stringify(result)}`,
              );
              assert.deepEqual(
                (await lines(fresh)).map((l) => [l.item, l.amount]),
                [
                  ['A-1', '20.00'],
                  ['A-2', '30.00'],
                ],
              );
              for (const id of [a1, a2])
                assert.equal(await live(id), 1, 'exactly one live row each');
              await archive(false);
              assert.deepEqual(
                await lines(archived),
                [],
                'the restored draft holds none of its withdrawn lines: it cannot bill them a second time',
              );
              // A collected line archived by hand on another live draft.
              const a3 = await delivery('A-3', acme, '1', '10.00', day(-150));
              const hand = await invoice(acme, day(-151), day(-149), 'Hand');
              assert.equal((await press(hand)).drafted, 1);
              const [line] = await lines(hand);
              succeeded(
                await world.invoke('custom_invoice_lines_archive', {
                  recordId: line!.id,
                  expectedRevision: line!.revision,
                }),
              );
              const next = await invoice(acme, day(-151), day(-149), 'Next');
              assert.equal(
                (await press(next)).drafted,
                1,
                'a record whose line was archived by hand is collected again',
              );
              assert.equal(await live(a3), 1);
            },
          );

          await t.test(
            'C7: a record on an issued invoice is never billed again by a later invoice',
            async () => {
              const start = day(-230);
              const end = day(-201);
              const i1 = await delivery('I-1', acme, '4', '10.00', day(-220));
              const issued = await invoice(acme, start, end, 'Issued');
              assert.equal((await press(issued)).drafted, 1);
              assert.equal(await issue(issued, '40.00'), 'succeeded');
              const later = await invoice(acme, start, end, 'Later');
              assert.equal(
                await refusal(later),
                'Nothing new to collect for this customer and period.',
                'a record on an issued invoice is never billed again',
              );
              assert.equal(
                await live(i1),
                1,
                'a record on an issued invoice keeps one live row',
              );
            },
          );
          await t.test(
            "C8: two invoice types collecting one record type never take a record from each other's draft; the second press names the draft that holds it, and that draft issues",
            async () => {
              const start = day(-300);
              const end = day(-271);
              const progress = async (name: string, from = start, to = end) =>
                create(
                  'progress_invoice',
                  {
                    [f('progress_invoice_name')]: name,
                    [f('progress_invoice_currency')]: 'CAD',
                    [f('progress_invoice_period_from')]: from,
                    [f('progress_invoice_period_to')]: to,
                  },
                  { [b.progressClient]: acme },
                );
              const pressProgress = async (id: string) => {
                try {
                  const result = await world.invoke(
                    'custom_progress_invoice_collect_generate',
                    {
                      recordId: id,
                      expectedRevision: await revision(b.progress, id),
                    },
                  );
                  return result.outcome === 'succeeded'
                    ? (result.capabilityResult as { drafted: number })
                    : JSON.stringify(result);
                } catch (error) {
                  return (error as Error).message;
                }
              };
              const r1 = await delivery('X-1', acme, '2', '10.00', day(-290));
              const x = await invoice(acme, start, end, 'Draft X');
              assert.equal((await press(x)).drafted, 1);
              const y = await progress('Draft Y');
              assert.equal(
                await pressProgress(y),
                'Nothing new to collect for this customer and period. X-1 (delivery) is already on draft invoice “Draft X”; it stays there.',
                "the other invoice type's press says plainly which draft holds the record",
              );
              assert.equal(await live(r1), 1, 'one live row: still on draft X');
              assert.deepEqual(
                (await lines(x)).map((l) => [l.item, l.amount]),
                [['X-1', '20.00']],
              );
              assert.equal(
                await issue(x, '20.00'),
                'succeeded',
                'draft X issues: its row was never released',
              );
              assert.equal(
                await pressProgress(y),
                'Nothing new to collect for this customer and period.',
                'an issued record is not offered again',
              );
              // The other way round: a Progress invoice draft that is
              // archived does not strand its record; an Invoice collects it.
              const r2 = await delivery('X-2', acme, '1', '10.00', day(-280));
              const z = await progress('Draft Z');
              const onZ = await pressProgress(z);
              assert.equal(
                typeof onZ === 'string' ? onZ : onZ.drafted,
                1,
                'the archived-draft case starts from a Progress invoice draft',
              );
              await pool.query(
                `UPDATE ${tableOf(b.progress)} SET archived_at = clock_timestamp(), revision = revision + 1
                  WHERE tenant_id=$1 AND record_id=$2`,
                [tenant, z],
              );
              const w = await invoice(acme, start, end, 'Draft W');
              const result = await press(w);
              assert.equal(result.drafted, 1, JSON.stringify(result));
              assert.deepEqual(
                (await lines(w)).map((l) => [l.item, l.amount]),
                [['X-2', '10.00']],
                "a record on another type's archived draft is released and collected",
              );
              assert.equal(await live(r2), 1);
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
