// postgres-suite: postgres-177 (estimate 382 s)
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
import { billAgain, letGo } from '../helpers/let-go.js';
import { utcDay } from '../helpers/one-day.js';
import { sayHomeCurrency } from '../helpers/other-currency.js';

const b = BILLABLE;
const f = b.field;
const role = (name: string) => `northstar.ledger:role.${name}`;
const canon = (value: string) =>
  value.includes('.') ? value.replace(/0+$/u, '').replace(/\.$/u, '') : value;
const day = utcDay;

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
          await sayHomeCurrency(pool, COMPANY, 'USD');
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
          const set = (id: string, patch: Record<string, unknown>) =>
            act('charge', 'update', id, { patch });
          const cell = async (id: string, field: string) =>
            (
              await pool.query<{ value: string | null }>(
                `SELECT ${col(CHARGE.charge, f(`charge_${field}`))}::text AS value FROM ${tableOf(CHARGE.charge)} WHERE record_id=$1`,
                [id],
              )
            ).rows[0]!.value;
          const amounts = async (invoiceId: string) =>
            (await lines(invoiceId)).map((l) => l.amount);

          await t.test(
            'MONEY-ASKS-1: voided and not billed again, 150.00 stays off the next invoice and cannot be corrected; billed again and corrected, 200.00 is billed once',
            async () => {
              const on = day(-40);
              const { id, invoiceId } = await issuedCharge('Waived', on);
              await letGo(world, 'custom_invoice', invoiceId);
              const next = await invoice(on, 'After the void');
              assert.notEqual(await press(next), 'succeeded');
              const dearer = () => set(id, { [f('charge_rate')]: '200' });
              assert.match(
                await dearer(),
                /left it marked as not to be billed again\..*“Bill it again”/u,
              );
              await billAgain(world, 'custom_invoice', invoiceId);
              assert.equal(await dearer(), 'succeeded');
              assert.equal(await press(next), 'succeeded');
              assert.deepEqual(await amounts(next), ['200.00']);
              assert.equal(await issue(next, '200.00'), 'succeeded');
              assert.equal(await billed(on), '200.00');
            },
          );

          await t.test(
            'R1: rate, quantity, currency, day, name and stage stay for a form, the assistant, an action and a linked step, and the refusal names the invoice; a note and an unchanged value may be saved',
            async () => {
              const { id, invoiceId } = await issuedCharge('Survey', day(-12));
              const number = (
                await pool.query<{ number: string }>(
                  `SELECT ${col(b.invoice, f('invoice_number'))}::text AS number FROM ${tableOf(b.invoice)} WHERE record_id=$1`,
                  [invoiceId],
                )
              ).rows[0]!.number;
              for (const [label, patch] of [
                ['Rate', { [f('charge_rate')]: '250' }],
                ['Qty', { [f('charge_qty')]: '2' }],
                ['Currency', { [f('charge_currency')]: 'CAD' }],
                ['Charged on', { [f('charge_charged_on')]: day(-20) }],
                ['Name', { [f('charge_name')]: 'Another item' }],
              ] as const)
                assert.equal(
                  await set(id, patch),
                  `“${label}” cannot change: it is on issued invoice ${number}. Void that invoice first, or leave the record as it is and credit the invoice.`,
                );
              assert.match(
                await act(
                  'charge',
                  'update',
                  id,
                  { patch: { [f('charge_rate')]: '250' } },
                  { channel: 'AGENT' },
                ),
                /“Rate” cannot change/u,
                'the assistant is refused as a person is',
              );
              assert.equal(
                await act('charge', 'action_take_back', id),
                `This record cannot leave the stage it was billed in: it is on issued invoice ${number}. Void that invoice first, or leave the record as it is and credit the invoice.`,
              );
              const visit = await create(
                'visit',
                { [f('visit_name')]: 'V' },
                { [CHARGE.visitCharge]: id },
              );
              assert.notEqual(
                await act('visit', 'action_finish', visit),
                'succeeded',
                'a linked step cannot take the charge back',
              );
              // The value sent again as the form shows it, beside a new note.
              assert.equal(
                await set(id, {
                  [f('charge_rate')]: '150',
                  [f('charge_note')]: 'Paid by card',
                }),
                'succeeded',
              );
              assert.equal(await cell(id, 'note'), 'Paid by card');
              // Another stage Collect bills in; back again with values asked.
              assert.equal(
                await act('charge', 'action_check', id),
                'succeeded',
              );
              assert.match(
                await act('charge', 'action_adjust', id, {
                  arguments: { [f('charge_rate')]: '250' },
                }),
                /“Rate” cannot change/u,
                "an action's own values are refused as an edit is",
              );
              assert.equal(await cell(id, 'rate'), '150.00');
            },
          );

          await t.test(
            'R2: a time entry on an issued invoice keeps its hours and is not archived',
            async () => {
              const on = day(-13);
              const id = await create(
                'time_entry',
                {
                  [f('time_entry_name')]: 'Repair',
                  [f('time_entry_currency')]: 'USD',
                  [f('time_entry_hours')]: '1.5',
                  [f('time_entry_rate')]: '100',
                  [f('time_entry_worked_on')]: on,
                },
                { [b.timeClient]: acme },
              );
              assert.equal(
                await act('time_entry', 'action_approve', id),
                'succeeded',
              );
              const invoiceId = await invoice(on, 'Time');
              assert.equal(await press(invoiceId), 'succeeded');
              assert.equal(await issue(invoiceId, '150.00'), 'succeeded');
              assert.match(
                await act('time_entry', 'update', id, {
                  patch: { [f('time_entry_hours')]: '2.5' },
                }),
                /“Hours” cannot change: it is on issued invoice/u,
              );
              assert.match(
                await act('time_entry', 'archive', id),
                /cannot be archived: it is on issued invoice/u,
              );
            },
          );

          await t.test(
            'R3: on a draft invoice nothing is refused: a changed charge is drafted again at its new amount, an archived one is taken off, and the one raised instead is billed once',
            async () => {
              const on = day(-14);
              const { jobId, id } = await approved('Draft', on);
              const invoiceId = await invoice(on, 'Draft');
              assert.equal(await press(invoiceId), 'succeeded');
              assert.equal(
                await set(id, { [f('charge_rate')]: '250' }),
                'succeeded',
              );
              assert.notEqual(await issue(invoiceId, '150.00'), 'succeeded');
              assert.equal(await press(invoiceId), 'succeeded');
              assert.deepEqual(await amounts(invoiceId), ['250.00']);
              assert.equal(await act('charge', 'archive', id), 'succeeded');
              assert.notEqual(
                await issue(invoiceId, '250.00'),
                'succeeded',
                'an archived charge is not issued',
              );
              const again = await raise(jobId);
              assert.deepEqual([again.pressed, again.live], ['succeeded', 1]);
              assert.equal(
                await act('charge', 'action_approve', again.id),
                'succeeded',
              );
              assert.equal(await press(invoiceId), 'succeeded');
              assert.deepEqual(await amounts(invoiceId), ['150.00']);
              assert.equal(await issue(invoiceId, '150.00'), 'succeeded');
              assert.equal(await billed(on), '150.00');
              assert.notEqual(
                await act('charge', 'restore', id),
                'succeeded',
                'the charge raised instead stands: the first does not come back beside it',
              );
            },
          );

          await t.test(
            'R4: a void frees the charge: it may change, and is billed once more, once',
            async () => {
              const on = day(-15);
              const { jobId, id, invoiceId } = await issuedCharge('Voided', on);
              assert.match(
                await set(id, { [f('charge_rate')]: '250' }),
                /cannot change/u,
              );
              assert.equal(
                await act('invoice', 'action_void', invoiceId, {
                  arguments: {},
                }),
                'succeeded',
              );
              assert.equal(
                await set(id, { [f('charge_rate')]: '250' }),
                'succeeded',
                'after the void the charge is free',
              );
              const second = await invoice(on, 'Second');
              assert.equal(await press(second), 'succeeded');
              assert.deepEqual(await amounts(second), ['250.00']);
              assert.equal(await issue(second, '250.00'), 'succeeded');
              const third = await invoice(on, 'Third');
              assert.match(await press(third), /Nothing new to collect/u);
              assert.equal(await billed(on), '250.00');
              assert.match(
                await act('charge', 'archive', id),
                /cannot be archived/u,
              );
              assert.match((await raise(jobId)).pressed, /already raised one/u);
            },
          );

          /** Holds `lock` until `count` other sessions wait, then lets go. */
          const held = async (
            lock: string,
            parameters: unknown[],
            starts: readonly (() => Promise<string>)[],
          ) => {
            const holder = await pool.connect();
            const running: Promise<string>[] = [];
            try {
              await holder.query('BEGIN');
              await holder.query(lock, parameters);
              for (const [at, start] of starts.entries()) {
                running.push(start());
                const until = performance.now() + 20_000;
                for (;;) {
                  const { rows } = await pool.query<{ n: number }>(
                    "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'",
                  );
                  if (rows[0]!.n > at) break;
                  assert.ok(performance.now() < until, 'nobody waited');
                  await new Promise((done) => setTimeout(done, 20));
                }
              }
            } finally {
              await holder.query('ROLLBACK');
              holder.release();
            }
            return Promise.all(running);
          };

          await t.test(
            'R5: a change and Issue at the same moment: whoever is first wins and the other is told, never both',
            async () => {
              const race = async (name: string, on: string) => {
                const { id } = await approved(name, on);
                const invoiceId = await invoice(on, name);
                assert.equal(await press(invoiceId), 'succeeded');
                return { id, invoiceId };
              };
              const change = (id: string) => () =>
                set(id, { [f('charge_rate')]: '250' });
              // Issue has marked its lines and waits for its entry number.
              const first = await race('Issue first', day(-16));
              assert.deepEqual(
                (
                  await held(
                    'SELECT 1 FROM platform.ledger_entry_counters WHERE company_id=$1 FOR UPDATE',
                    [COMPANY],
                    [() => issue(first.invoiceId, '150.00'), change(first.id)],
                  )
                ).map((said) => said.replace(/ IN-?\d+/u, ' IN')),
                [
                  'succeeded',
                  '“Rate” cannot change: it is on issued invoice IN. Void that invoice first, or leave the record as it is and credit the invoice.',
                ],
                'Issue won: the change waits for it and is refused',
              );
              assert.equal(await cell(first.id, 'rate'), '150.00');
              // The change is written and waits to leave its evidence.
              const second = await race('Change first', day(-17));
              const [changed, issued] = await held(
                'LOCK TABLE platform.trust_business_change_documents IN SHARE MODE',
                [],
                [change(second.id), () => issue(second.invoiceId, '150.00')],
              );
              assert.equal(changed, 'succeeded');
              assert.match(issued!, /lineSourceChanged|changed/u);
              assert.equal(await billed(day(-17)), '0.00');
              assert.equal(await cell(second.id, 'rate'), '250.00');
            },
          );

          await t.test(
            'R6: a billed charge does not leave the stages it is billed in; one that is past them already moves on',
            async () => {
              const { id } = await issuedCharge('Filed', day(-19));
              assert.equal(
                await act('charge', 'action_check', id),
                'succeeded',
              );
              assert.match(
                await act('charge', 'action_file', id),
                /^This record cannot leave the stage it was billed in: it is on issued invoice/u,
              );
              // Moved on before this rule stood.
              const state = col(
                CHARGE.charge,
                'northstar.app:derived_state_field.machine.custom_charge',
              );
              const moved = await pool.query(
                `UPDATE ${tableOf(CHARGE.charge)} SET ${state}=$2 WHERE record_id=$1 AND ${state}=$3`,
                [id, b.state('charge_filed'), b.state('charge_checked')],
              );
              assert.equal(moved.rowCount, 1);
              assert.equal(
                await act('charge', 'action_store', id),
                'succeeded',
                'it leaves no billed stage',
              );
            },
          );

          await t.test(
            '"Bill lines" without a declared lock: a line on an issued invoice is not changed in what was billed and not archived, so it is billed once; after a void it is free',
            async () => {
              const on = day(-18);
              const jobId = await job('Unlocked lines', on);
              let n = 0;
              const line = (amount: string) =>
                create(
                  'job_lines',
                  {
                    [f('job_lines_line_number')]: String(++n),
                    [f('job_lines_item')]: 'Labour',
                    [f('job_lines_done_on')]: on,
                    [f('job_lines_amount')]: amount,
                  },
                  { [CHARGE.jobLinesParent]: jobId },
                );
              const bill = async () => {
                const result = await world.invoke(
                  'custom_job_invoice_generate',
                  {
                    recordId: jobId,
                    expectedRevision: await revision(CHARGE.job, jobId),
                  },
                );
                return result.capabilityResult as {
                  documentId: string;
                  notes: string[];
                };
              };
              const id = await line('150');
              const { documentId } = await bill();
              assert.equal(await issue(documentId, '150.00'), 'succeeded');
              assert.match(
                await act('job_lines', 'update', id, {
                  patch: { [f('job_lines_amount')]: '250' },
                }),
                /“Amount” cannot change: it is on issued invoice IN-?\d+\. Void that invoice first/u,
                'an amount on an issued invoice was changed on its line',
              );
              assert.match(
                await act('job_lines', 'archive', id),
                /This record cannot be archived: it is on issued invoice IN-?\d+\./u,
                'a billed line was archived, typed again and billed twice',
              );
              await line('10');
              const again = await bill();
              assert.deepEqual(await amounts(again.documentId), ['10.00']);
              assert.doesNotMatch(again.notes.join(' '), /issued invoice/u);
              assert.equal(
                await act('invoice', 'action_void', documentId, {
                  arguments: {},
                }),
                'succeeded',
              );
              assert.equal(await act('job_lines', 'archive', id), 'succeeded');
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
