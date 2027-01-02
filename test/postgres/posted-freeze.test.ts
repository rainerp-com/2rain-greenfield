// postgres-suite: postgres-153 (estimate 400 s)
/**
 * POSTED-FREEZE-1: once a document is issued, no value its posting or its
 * open item was computed from changes, on any route (orchestrator ruling 1).
 * Owner-built documents only, every change made through the Customize
 * service (test/helpers/posted-freeze-fixture.ts).
 *
 * Each route the CALCULATIONS-JOINT-1 review (B1) named is built and
 * pressed on an issued document:
 * - door 1, a line's own move whose argument is the line amount;
 * - door 1 through a calculation that sets the line amount on such a move;
 * each is refused by the field's name and nothing stored or posted moves.
 * Door 2 (an approved change of a line while the bill is Open) is refused
 * when it is drafted. A value nothing bills (the line's Item) stays
 * editable on the line's move.
 * F1: an approved line change refreshes its header's stored total although
 * the header's own edits need an approval in that state.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import {
  field,
  ns,
  unpricedApplication,
} from '../helpers/line-pricing-fixture.js';
import {
  CHARGE_BLOCK,
  CHARGE_BLOCK_REVISED,
  billLineApproval,
  chargeLineStages,
  chargeNote,
  invoiceLineStages,
  job,
  pieceNote,
  serviceInvoice,
  serviceLineStages,
} from '../helpers/posted-freeze-fixture.js';
import { frozenValueComputations } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const FROZEN = 'MODULE_POSTED_VALUE_FROZEN';
const role = (name: string) => 'northstar.ledger:role.' + name;
const table = (type: string) =>
  'north_star_module.' + physicalNameFor('table', ns + 'entity.custom_' + type);
const column = (name: string) =>
  physicalNameFor('column', ns + 'field.custom_' + name);
const day = '2026-01-03';

test(
  'an issued document keeps every value it was issued from on a line move and a calculation, and refuses an approval of its line edits; an unbilled value stays editable; a line change refreshes a header total whose edits need approval',
  { timeout: 1_200_000 },
  async () => {
    const compiledApplication = unpricedApplication([
      'priced_bill',
      'priced_invoice',
    ]);
    await withEphemeralPostgres(
      'posted-freeze',
      async ({ pool, connection }) => {
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const tenantSlug = 'posted-freeze';
        const runtime = await createComposedApplicationRuntime({
          compiledApplication,
          databaseUrl,
          tenantSlug,
          migrationsDirectory,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          localDemoIdentity: true,
          queryPolicyNarrowing: 'none',
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
        });
        const runtimePool = new pg.Pool({
          ...connection,
          max: 4,
          user: 'north_star_runtime',
        });
        try {
          const saveWith = async (
            service: Awaited<
              ReturnType<typeof openCustomizeService>
            >['service'],
            change: unknown,
          ) => {
            const drafted = await service.draft(
              change as Parameters<typeof service.draft>[0],
              'visualBuilder',
            );
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await service.approve(drafted.patchId);
            const activated = await service.activate(drafted.patchId);
            assert.equal(
              activated.status,
              'activated',
              JSON.stringify(activated),
            );
          };
          const opened = await openCustomizeService({
            databaseUrl,
            tenantSlug,
            compiledApplication: compiledApplication as never,
          });
          try {
            const service = opened.service;
            const save = async (change: unknown) => {
              const drafted = await service.draft(
                change as Parameters<typeof service.draft>[0],
                'visualBuilder',
              );
              assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
              await service.approve(drafted.patchId);
              const activated = await service.activate(drafted.patchId);
              assert.equal(
                activated.status,
                'activated',
                JSON.stringify(activated),
              );
            };
            for (const patches of [
              chargeNote(),
              invoiceLineStages(),
              chargeLineStages(),
              job(),
              serviceInvoice(),
              serviceLineStages(),
            ])
              await save(
                patches.length === 1
                  ? patches[0]
                  : { kind: 'changeSet', patches },
              );
            await save({ kind: 'saveLogicBlock', block: CHARGE_BLOCK });
            // Door 2 is closed where it would open: an approval of line
            // edits while the bill is Open is refused, because the bill's
            // lifecycle is moved by the open-item engine.
            const door2 = await service.draft(
              billLineApproval()[0] as Parameters<typeof service.draft>[0],
              'visualBuilder',
            );
            assert.equal(
              door2.status,
              'rejected',
              'POSTED-FREEZE-1 door 2: an approval of issued line edits was admitted',
            );
            assert.match(
              JSON.stringify(door2),
              /no other writer moves undeclared/u,
            );
            // The same of the bill itself: only its Issue can wait for a yes
            // (BILL-CONTROL-1), never edits of what is already issued.
            const [ofLines] = billLineApproval();
            const ofHeader = await service.draft(
              {
                ...ofLines,
                entity: ns + 'entity.custom_priced_bill',
              } as Parameters<typeof service.draft>[0],
              'visualBuilder',
            );
            assert.equal(
              ofHeader.status,
              'rejected',
              'POSTED-FREEZE-1 door 2: an approval of edits of an issued bill was admitted',
            );
            assert.match(
              JSON.stringify(ofHeader),
              /no other writer moves undeclared/u,
            );
            // Ruling 3's posted total is refused where it would be built: a
            // billed amount that is a stored total of the document's lines.
            const total = await service.draft(
              { kind: 'changeSet', patches: pieceNote() } as Parameters<
                typeof service.draft
              >[0],
              'visualBuilder',
            );
            assert.equal(
              total.status,
              'rejected',
              'POSTED-FREEZE-1 ruling 3: a billed amount totalling lines was admitted',
            );
            assert.match(
              JSON.stringify(total),
              /cannot read a total of lines the server/u,
            );
          } finally {
            await opened.close();
          }

          const world = worldOver(runtime, String(connection.database));
          const [tenantId, environmentId, managerId] = await runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            async (view) => [
              view.tenantId,
              view.environmentId,
              view.principalId,
            ],
          );
          const scope = [tenantId, environmentId, COMPANY];
          await pool.query(
            "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
            scope,
          );
          await pool.query(
            'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
            scope,
          );
          for (const [code, account] of [
            ['1200', role('receivable')],
            ['2000', role('payable')],
            ['4000', role('revenue')],
            ['5000', role('expense')],
            ['2200', role('deferred_revenue')],
            ['4100', role('other_income')],
          ])
            await pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
              [...scope, code, account],
            );
          const party = randomUUID();
          const created = await world.invoke('party_create', {
            recordId: party,
            values: {
              [ns + 'field.party_number']: 'P-1',
              [ns + 'field.party_name']: 'Counterparty A',
              [ns + 'field.party_contact_summary']: 'Agreed terms',
            },
          });
          assert.equal(created.outcome, 'succeeded', JSON.stringify(created));

          const ledger = async () =>
            (
              await pool.query(
                `SELECT x.record_id AS id,l.role_id AS role,l.side,l.amount::text AS cents
                   FROM platform.ledger_entries x
                   JOIN platform.ledger_lines l USING(tenant_id,environment_id,entry_id)
                  WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.company_id=$3
                  ORDER BY x.entry_number,l.role_id`,
                scope,
              )
            ).rows;
          const lineRow = async (kind: string, id: string) =>
            (
              await pool.query(
                `SELECT ${column(kind + '_lines_item')} AS item,
                        trim_scale(${column(kind + '_lines_quantity')})::text AS quantity,
                        trim_scale(${column(kind + '_lines_amount')})::text AS amount
                   FROM ${table(kind + '_lines')} WHERE record_id=$1`,
                [id],
              )
            ).rows[0] as { item: string; quantity: string; amount: string };
          const headerRow = async (kind: string, id: string) =>
            (
              await pool.query(
                `SELECT trim_scale(${column(kind + '_total')})::text AS total,
                        trim_scale(${column(kind + '_balance')})::text AS balance
                   FROM ${table(kind)} WHERE record_id=$1`,
                [id],
              )
            ).rows[0] as { total: string; balance: string };

          /** A document with one line, issued at the line's amount. */
          const issued = async (
            kind: string,
            line: Record<string, string>,
            total: string,
          ) => {
            const document = await world.create(
              'custom_' + kind,
              { name: kind + '-1', document_date: day, currency: 'CAD' },
              { account: party },
            );
            const created = await world.create(
              `custom_${kind}_lines`,
              { line_number: '1', ...line },
              { parent: document.recordId },
            );
            const op = `custom_${kind}_action_issue`;
            const preview = await previewPosting(
              pool,
              world,
              op,
              document.recordId,
            );
            const result = await world.invoke(op, {
              recordId: document.recordId,
              expectedRevision: document.revision,
              arguments: {
                total,
                postingDigest: preview.postingDigest,
                lineSetDigest: openItemLineSetDigest([
                  { recordId: created.recordId, revision: created.revision },
                ]),
              },
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            assert.deepEqual(await headerRow(kind, document.recordId), {
              total,
              balance: total,
            });
            return { document, line: created };
          };
          const move = (
            local: string,
            line: { recordId: string; revision: number },
            args: Record<string, string>,
          ) =>
            world.invoke(local, {
              recordId: line.recordId,
              expectedRevision: line.revision,
              arguments: args,
            });

          // Door 1: the line's own move carries a new amount (typed).
          const invoice = await issued(
            'priced_invoice',
            { item: 'A', quantity: '1', unit_price: '1000', amount: '1000' },
            '1000',
          );
          const posted = await ledger();
          await assert.rejects(
            () =>
              move('custom_priced_invoice_lines_action_deliver', invoice.line, {
                [field('priced_invoice_lines_amount')]: '900',
              }),
            (error: { code?: string; subjectId?: string; message?: string }) =>
              error.code === FROZEN &&
              error.subjectId === field('priced_invoice_lines_amount') &&
              /void it and issue it again, or issue a credit/u.test(
                String(error.message),
              ),
            'POSTED-FREEZE-1 line move: an issued line amount changed',
          );
          assert.equal(
            (await lineRow('priced_invoice', invoice.line.recordId)).amount,
            '1000',
          );
          assert.deepEqual(
            await headerRow('priced_invoice', invoice.document.recordId),
            { total: '1000', balance: '1000' },
          );
          assert.deepEqual(await ledger(), posted);
          // A value nothing bills moves with the line's own move.
          const noted = await move(
            'custom_priced_invoice_lines_action_note',
            invoice.line,
            { [field('priced_invoice_lines_item')]: 'Renamed' },
          ).catch((error: { code?: string }) => ({ outcome: error.code }));
          assert.equal(
            noted.outcome,
            'succeeded',
            'POSTED-FREEZE-1 unbilled value: an unbilled line value was refused',
          );
          assert.deepEqual(
            await lineRow('priced_invoice', invoice.line.recordId),
            { item: 'Renamed', quantity: '1', amount: '1000' },
          );

          // Door 1 through a calculation: the move carries a quantity, the
          // calculation would set a new amount.
          const charge = await issued(
            'charge_note',
            { item: 'B', quantity: '2', unit_price: '10' },
            '20',
          );
          assert.equal(
            (await lineRow('charge_note', charge.line.recordId)).amount,
            '20',
          );
          const chargePosted = await ledger();
          await assert.rejects(
            () =>
              move('custom_charge_note_lines_action_recount', charge.line, {
                [field('charge_note_lines_quantity')]: '3',
              }),
            (error: { code?: string; subjectId?: string }) =>
              // The quantity the move carries: the calculation computes the
              // issued amount from it, so it is frozen with the amount.
              error.code === FROZEN &&
              error.subjectId === field('charge_note_lines_quantity'),
            'POSTED-FREEZE-1 calculation: a calculation changed an issued line amount',
          );
          assert.deepEqual(await lineRow('charge_note', charge.line.recordId), {
            item: 'B',
            quantity: '2',
            amount: '20',
          });
          assert.deepEqual(
            await headerRow('charge_note', charge.document.recordId),
            { total: '20', balance: '20' },
          );
          assert.deepEqual(await ledger(), chargePosted);

          // Approved line changes, for F1 below.
          const approvals = new PostgresMoveApprovalService(runtimePool);
          const context = () =>
            new AuthenticatedRequestEntryAdapter(async () => ({
              tenantId: tenantId!,
              environmentId: environmentId!,
              principalId: managerId!,
            })).enter({});
          const managerView = <T>(
            run: Parameters<typeof runtime.entry.run>[1],
          ) =>
            runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              run,
            ) as Promise<T>;
          const approvedChange = async (
            local: string,
            headerId: string,
            line: { recordId: string; revision: number },
            patch: Record<string, string>,
          ) => {
            const operationId = `${ns}operation.${local}_update`;
            const approvalId = await managerView<string>(async (view) =>
              approvals.proposeChange(view, await context(), {
                operationId,
                input: {
                  recordId: line.recordId,
                  expectedRevision: line.revision,
                  patch,
                },
              }),
            );
            return managerView<{ outcome: string }>(async (view) =>
              approvals.applyChange(
                view,
                await context(),
                { operationId, recordId: headerId, approvalId },
                (id, input, key) =>
                  world.invoke(id.split(':operation.')[1]!, input, {
                    idempotencyKey: key,
                  }),
              ),
            );
          };
          // F1: an approved line change refreshes the header's stored total
          // although the header's own edits need approval In progress.
          const jobRecord = await world.create('custom_freeze_job', {
            name: 'Job 1',
          });
          const task = await world.create(
            'custom_freeze_job_lines',
            { line_number: '1', task: 'Fit', hours: '2' },
            { parent: jobRecord.recordId },
          );
          const hoursDone = async () =>
            (
              await pool.query(
                `SELECT trim_scale(${column('freeze_job_hours_done')})::text AS hours
                   FROM ${table('freeze_job')} WHERE record_id=$1`,
                [jobRecord.recordId],
              )
            ).rows[0]?.hours as string;
          assert.equal(await hoursDone(), '2');
          const started = await world.invoke('custom_freeze_job_action_start', {
            recordId: jobRecord.recordId,
            expectedRevision: (
              await world.read('custom_freeze_job', jobRecord.recordId)
            ).revision,
          });
          assert.equal(started.outcome, 'succeeded', JSON.stringify(started));
          const refreshed = await approvedChange(
            'custom_freeze_job_lines',
            jobRecord.recordId,
            task,
            { [field('freeze_job_lines_hours')]: '5' },
          ).catch((error: { code?: string }) => ({
            outcome: String(error.code),
          }));
          assert.equal(
            refreshed.outcome,
            'decided',
            'POSTED-FREEZE-1 F1: a totals refresh obeyed the header edit approval',
          );
          assert.equal(await hoursDone(), '5');

          // Review R1: every value the issue and its recognition schedule
          // read from a line is frozen: its account role and its dates.
          const service = await issued(
            'service_invoice',
            {
              item: 'Support',
              quantity: '1',
              unit_price: '900',
              amount: '900',
              posting_role: role('revenue'),
              recognize_from: '2026-01-01',
              recognize_until: '2026-03-31',
            },
            '900',
          );
          const servicePosted = await ledger();
          const schedule = async () =>
            (
              await pool.query(
                `SELECT * FROM platform.ledger_recognition_schedule
                  WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
                [tenantId, environmentId, service.document.recordId],
              )
            ).rows;
          const servicePlan = await schedule();
          assert.ok(servicePlan.length > 0, 'the issue built a schedule');
          const serviceLine = async () =>
            (
              await pool.query(
                `SELECT ${column('service_invoice_lines_posting_role')} AS role,
                        ${column('service_invoice_lines_recognize_until')}::text AS until
                   FROM ${table('service_invoice_lines')} WHERE record_id=$1`,
                [service.line.recordId],
              )
            ).rows[0] as { role: string; until: string };
          const refusedBy = async (
            local: string,
            args: Record<string, string>,
          ) =>
            move(local, service.line, args).then(
              (result) => ({ code: result.outcome }) as Record<string, string>,
              (error: Record<string, string>) => error,
            );
          const retyped = await refusedBy(
            'custom_service_invoice_lines_action_retype',
            {
              [field('service_invoice_lines_posting_role')]:
                role('other_income'),
            },
          );
          assert.ok(
            retyped.code === FROZEN &&
              retyped.subjectId === field('service_invoice_lines_posting_role'),
            `POSTED-FREEZE-1 R1 role: an issued line's account role changed ${JSON.stringify(retyped)}`,
          );
          // Review L1: the refusal names the field by its label, on a type
          // no calculation is used on.
          assert.match(
            String(retyped.message),
            /^“Posting role” was issued and cannot change\. To correct it, void it and issue it again, or issue a credit\.$/u,
            "POSTED-FREEZE-1 L1: the refusal does not name the field's label",
          );
          // Review L2: a second write on the same release and calculation
          // version computes no frozen set.
          const computed = frozenValueComputations.count;
          const extended = await refusedBy(
            'custom_service_invoice_lines_action_extend',
            { [field('service_invoice_lines_recognize_until')]: '2026-06-30' },
          );
          assert.ok(
            extended.code === FROZEN &&
              extended.subjectId ===
                field('service_invoice_lines_recognize_until'),
            `POSTED-FREEZE-1 R1 dates: an issued line's recognition end changed ${JSON.stringify(extended)}`,
          );
          assert.match(
            String(extended.message),
            /^“Recognize until” was issued/u,
          );
          assert.equal(
            frozenValueComputations.count,
            computed,
            'POSTED-FREEZE-1 L2: the frozen set was computed again for the same release and calculation version',
          );
          assert.deepEqual(await serviceLine(), {
            role: role('revenue'),
            until: '2026-03-31',
          });
          assert.deepEqual(await ledger(), servicePosted);
          assert.deepEqual(await schedule(), servicePlan);

          // Review M1: the charge calculation is revised after the note was
          // issued. A move that touches none of its inputs goes through and
          // the issued amount stands; one that touches an input is refused
          // by that input's label.
          const reopened = await openCustomizeService({
            databaseUrl,
            tenantSlug,
            compiledApplication: compiledApplication as never,
          });
          try {
            await saveWith(reopened.service, {
              kind: 'saveLogicBlock',
              block: CHARGE_BLOCK_REVISED,
            });
          } finally {
            await reopened.close();
          }
          const chargeLedger = await ledger();
          const chargeLine = await world.read(
            'custom_charge_note_lines',
            charge.line.recordId,
          );
          const renamed = await move(
            'custom_charge_note_lines_action_rename',
            chargeLine,
            { [field('charge_note_lines_item')]: 'B renamed' },
          ).catch((error: { code?: string; message?: string }) => ({
            outcome: `${String(error.code)} ${String(error.message)}`,
          }));
          assert.equal(
            renamed.outcome,
            'succeeded',
            'POSTED-FREEZE-1 M1: a revised calculation blocked an unrelated change of an issued line',
          );
          assert.deepEqual(await lineRow('charge_note', charge.line.recordId), {
            item: 'B renamed',
            quantity: '2',
            amount: '20',
          });
          // POSTING-RULES-2 (review M-b): the kept calculation keeps ALL it
          // set: its handling stays the issued version's, never the revised
          // one's beside the issued amount.
          assert.equal(
            (
              await pool.query<{ handling: string }>(
                `SELECT trim_scale(${column('charge_note_lines_handling')})::text AS handling
                   FROM ${table('charge_note_lines')} WHERE record_id=$1`,
                [charge.line.recordId],
              )
            ).rows[0]!.handling,
            '2',
            'POSTED-FREEZE-1 M-b: a revised calculation showed two versions on an issued line',
          );
          assert.deepEqual(
            await headerRow('charge_note', charge.document.recordId),
            { total: '20', balance: '20' },
          );
          assert.deepEqual(await ledger(), chargeLedger);
          // A second issued note, its line still Planned: a recount touches
          // the calculation's input and is refused by its label.
          const second = await issued(
            'charge_note',
            { item: 'C', quantity: '1', unit_price: '10' },
            '20',
          );
          const recount = await move(
            'custom_charge_note_lines_action_recount',
            second.line,
            { [field('charge_note_lines_quantity')]: '3' },
          ).then(
            (result) => ({ code: result.outcome }) as Record<string, string>,
            (error: Record<string, string>) => error,
          );
          assert.ok(
            recount.code === FROZEN &&
              recount.subjectId === field('charge_note_lines_quantity'),
            `POSTED-FREEZE-1 M1 input: ${JSON.stringify(recount)}`,
          );
          assert.match(String(recount.message), /^“Quantity” was issued/u);
          assert.deepEqual(await lineRow('charge_note', second.line.recordId), {
            item: 'C',
            quantity: '1',
            amount: '20',
          });
        } finally {
          await runtimePool.end();
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
