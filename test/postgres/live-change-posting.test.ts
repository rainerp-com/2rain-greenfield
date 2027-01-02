// postgres-suite: postgres-549 (estimate 182 s)
/**
 * CHANGE-1: a posting rule ends from today by the general change, after
 * a record was posted under it. What it posted keeps its record as it was, and
 * its reverse step still turns it back: seen red before a kind had to say what
 * stays of it (the total went to 35.00 beside 30.00 in the books, and the undo
 * wrote nothing).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  commitRecordWrites,
  withRecordWriterChildRequest,
} from '../../packages/postgres-provider/src/record-writer-transaction.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  basePatches,
  deposit,
  endedTotalPatches,
  endedTotalRule,
  forfeitMember,
} from '../helpers/posting-rule-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ns = 'northstar.app:';
const role = (name: string) => `northstar.ledger:role.${name}`;

test(
  'a posting rule ends from today, and what it posted can still be turned back',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'live-posting',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'live-posting',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const { service } = opened;
          const world = worldOver(app.runtime, String(connection.database));
          const setUpMembers = [
            ...endedTotalPatches,
            endedTotalRule()[0],
            ...basePatches.filter(
              (p) =>
                (p.kind === 'addRecordType' && p.label === 'Deposit') ||
                (p.kind === 'declareLifecycle' &&
                  p.entity === forfeitMember.entity),
            ),
            forfeitMember,
          ];
          const setUp = await service.draft(
            {
              kind: 'changeSet',
              patches: setUpMembers,
            } as never,
            'declarativeEditor',
          );
          assert.ok(setUp.status === 'drafted', JSON.stringify(setUp));
          await service.approve(setUp.patchId);
          await service.activate(setUp.patchId);

          // Books, accounts and the two roles' designations.
          const { tenant, environment } = (
            await pool.query<{ tenant: string; environment: string }>(
              'SELECT p.tenant_id AS tenant,p.environment_id AS environment FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1',
              [options.tenantSlug],
            )
          ).rows[0]!;
          const trusted = async (sql: string, params: readonly unknown[]) => {
            const db = await pool.connect();
            try {
              await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
              await db.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                [tenant, environment],
              );
              const result = await db.query<Record<string, unknown>>(sql, [
                ...params,
              ]);
              await db.query('COMMIT');
              return result.rows;
            } catch (error) {
              await db.query('ROLLBACK');
              throw error;
            } finally {
              db.release();
            }
          };
          await trusted(
            'SELECT north_star_internal.ledger_provision_company($1)',
            [COMPANY],
          );
          await trusted(
            'SELECT north_star_internal.ledger_set_books_start($1,$2)',
            [COMPANY, '2026-01-01'],
          );
          for (const [code, kind] of [
            ['2300', 'other_current_liability'],
            ['4900', 'other_income'],
            ['2100', 'accrued_liability'],
            ['6100', 'expense'],
          ] as const) {
            const id = randomUUID();
            await trusted(
              'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
              [COMPANY, id, code, role(kind), `Account ${code}`],
            );
            await pool.query(
              'INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id) VALUES ($1,$2,$3,$4,$5)',
              [tenant, environment, COMPANY, role(kind), id],
            );
          }

          // Review R2 (BATCH-249C fix): a ticket that really posted under its
          // rule keeps the stored Total its rule read against a line move,
          // while the rule is in force (freeze by state) and after it ended
          // (the line branch asks posting_rule_holds), until its reverse step.
          await t.test('a ticket that was posted', async () => {
            const ticketField = (local: string) =>
              `${ns}field.custom_job_ticket_${local}`;
            const tried = (
              operation: string,
              body: Parameters<typeof world.invoke>[1],
            ) =>
              world.invoke(operation, body).then(
                (r) =>
                  r.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(r),
                (error: unknown) =>
                  `${String((error as { code?: string }).code ?? '')} ${String((error as Error).message)}`,
              );
            const ticket = randomUUID();
            assert.equal(
              await tried('custom_job_ticket_create', {
                recordId: ticket,
                legalEntityId: COMPANY,
                values: {
                  [ticketField('name')]: 'Ticket',
                  [ticketField('currency')]: 'CAD',
                  [ticketField('ticket_date')]: '2026-12-12',
                },
                relations: {},
              }),
              'succeeded',
            );
            const lines: string[] = [];
            for (const [index, amount] of ['10', '20'].entries()) {
              const line = randomUUID();
              lines.push(line);
              assert.equal(
                await tried('custom_job_ticket_lines_create', {
                  recordId: line,
                  legalEntityId: COMPANY,
                  values: {
                    [ticketField('lines_line_number')]: String(index + 1),
                    [ticketField('lines_amount')]: amount,
                  },
                  relations: {
                    [`${ns}relation.custom_job_ticket_lines_parent`]: ticket,
                  },
                }),
                'succeeded',
              );
            }
            const ticketRow = () => world.read('custom_job_ticket', ticket);
            const total = async () =>
              String((await ticketRow()).values[ticketField('total')]);
            const ticketStep = async (action: string) =>
              tried(`custom_job_ticket_action_${action}`, {
                recordId: ticket,
                expectedRevision: (await ticketRow()).revision,
              });
            const adjust = async () =>
              tried('custom_job_ticket_lines_action_adjust', {
                recordId: lines[0]!,
                expectedRevision: (
                  await world.read('custom_job_ticket_lines', lines[0]!)
                ).revision,
                arguments: { [ticketField('lines_amount')]: '15' },
              });
            const ticketJournal = async () =>
              (
                await pool.query<{ reason: string; amount: string }>(
                  `SELECT x.reason_code AS reason,
                            (SELECT sum(l.amount)::text FROM platform.ledger_lines l
                              WHERE (l.tenant_id,l.environment_id,l.entry_id)=(x.tenant_id,x.environment_id,x.entry_id) AND l.side='D') AS amount
                       FROM platform.ledger_entries x
                      WHERE (x.tenant_id,x.environment_id,x.record_id)=($1,$2,$3)
                      ORDER BY x.entry_number`,
                  [tenant, environment, ticket],
                )
              ).rows.map((row) => [row.reason, row.amount]);
            assert.equal(await total(), '30.00');
            assert.equal(await ticketStep('post'), 'succeeded');
            assert.deepEqual(await ticketJournal(), [
              ['postingRule.post', '3000'],
            ]);
            const inForce = await adjust();
            assert.match(
              inForce,
              /This record is posted\. Take its reverse step before changing it\./u,
              `a line move rewrote the stored total of a ticket posted under its rule in force: ${inForce}`,
            );
            assert.equal(await total(), '30.00');
            // The owner ends the ticket's rule (published).
            const endTicket = await service.draft(
              {
                kind: 'declareLiveChange',
                of: setUp.patchId,
                member: endedTotalPatches.length,
              } as never,
              'declarativeEditor',
            );
            assert.ok(
              endTicket.status === 'drafted',
              JSON.stringify(endTicket),
            );
            await service.approve(endTicket.patchId);
            assert.equal(
              (await service.activate(endTicket.patchId)).status,
              'activated',
            );

            const afterEnd = await adjust();
            assert.match(
              afterEnd,
              /This record is posted\. Take its reverse step before changing it\./u,
            );
            assert.equal(await total(), '30.00');
            assert.equal(await ticketStep('undo'), 'succeeded');
            assert.deepEqual(await ticketJournal(), [
              ['postingRule.post', '3000'],
              ['postingRule.reverse', '3000'],
            ]);
            assert.equal(await adjust(), 'succeeded');
            // It books nothing from today.
            assert.equal(await ticketStep('post'), 'succeeded');
            assert.equal((await ticketJournal()).length, 2);
          });
          await t.test(
            'the ended rule holds only the company that actually posted',
            async () => {
              const recordId = randomUUID();
              const other = randomUUID();
              const unbooked = randomUUID();
              const reversible = randomUUID();
              const run = async (
                company: string,
                operation: string,
                body: Record<string, Parameters<typeof world.invoke>[1]>,
                id: string = recordId,
              ) =>
                world
                  .invoke(
                    'custom_deposit_' + operation,
                    { ...body, recordId: id },
                    { recordCompanyId: company },
                  )
                  .then(
                    (result) =>
                      result.outcome === 'succeeded'
                        ? 'succeeded'
                        : JSON.stringify(result),
                    (error: unknown) => String((error as Error).message),
                  );
              const create = async (company: string, id: string = recordId) =>
                assert.equal(
                  await run(
                    company,
                    'create',
                    {
                      legalEntityId: company,
                      relations: {},
                      values: {
                        [deposit('name')]: 'Security',
                        [deposit('currency')]: 'CAD',
                        [deposit('received_on')]: '2026-12-12',
                        [deposit('kept')]: '30',
                        [deposit('amount')]: '30',
                      },
                    },
                    id,
                  ),
                  'succeeded',
                );
              // Give the reversal its own ID. Ordinary actions cannot select
              // between namesakes from a company supplied by the caller.
              for (const id of [recordId, reversible]) {
                await create(COMPANY, id);
                assert.equal(
                  await run(
                    COMPANY,
                    'action_forfeit',
                    { expectedRevision: 1 },
                    id,
                  ),
                  'succeeded',
                );
              }
              const end = await service.draft(
                {
                  kind: 'declareLiveChange',
                  of: setUp.patchId,
                  member: setUpMembers.length - 1,
                } as never,
                'declarativeEditor',
              );
              assert.ok(end.status === 'drafted', JSON.stringify(end));
              await service.approve(end.patchId);
              assert.equal(
                (await service.activate(end.patchId)).status,
                'activated',
              );

              const made = await world.invoke('legal_entity_create', {
                recordId: other,
                relations: {},
                values: {
                  [`${ns}field.legal_entity_name`]: 'Second company',
                  [`${ns}field.legal_entity_code`]: 'HOLD2',
                  [`${ns}field.legal_entity_is_default`]: false,
                  [`${ns}field.legal_entity_status`]: `${ns}option.legal_entity_status_active`,
                },
              });
              assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
              await trusted(
                'SELECT north_star_internal.ledger_provision_company($1)',
                [other],
              );
              await trusted(
                'SELECT north_star_internal.ledger_set_books_start($1,$2)',
                [other, '2026-01-01'],
              );
              // After the end the step can still change the stage but
              // records nothing. Give it a namesake only after that step.
              await create(other, unbooked);
              assert.equal(
                await run(
                  other,
                  'action_forfeit',
                  { expectedRevision: 1 },
                  unbooked,
                ),
                'succeeded',
              );
              await create(COMPANY, unbooked);
              await create(other);
              assert.match(
                await run(other, 'action_forfeit', { expectedRevision: 1 }),
                /module record was not found/u,
                'a free company name picked a record for a transition',
              );

              // Use the reviewed single-row writer for edits, as an
              // approved fill does. The two pairs put the selected owner
              // at the posted stage with and without an actual entry.
              const runtime = app.runtime;
              const operationId = ns + 'operation.custom_deposit_update';
              const edit = (
                company: string,
                id: string = recordId,
                expectedRevision = 2,
                patch = { [deposit('kept')]: '31' },
              ) =>
                runtime.entry
                  .run(
                    { headers: { cookie: 'northstar-demo-actor=manager' } },
                    (view) =>
                      commitRecordWrites(
                        runtime.bulkJobs!['pool'],
                        trustedContextForRequestRuntimeView(view),
                        randomUUID(),
                        () =>
                          withRecordWriterChildRequest(
                            view,
                            (child) =>
                              runtime.operationGateway.invoke(
                                child as never,
                                {
                                  schemaVersion:
                                    SEMANTIC_OPERATION_REQUEST_VERSION,
                                  operationId,
                                  input: {
                                    recordId: id,
                                    expectedRevision,
                                    patch,
                                  },
                                  idempotencyKey: randomUUID(),
                                  confirmationGrant: null,
                                },
                                runtime.operationMediation.issueInvocation(
                                  child as never,
                                  'UI',
                                  company,
                                ),
                              ),
                            'each',
                            { company, operationId, recordId: id },
                          ),
                      ),
                  )
                  .then(
                    (result) =>
                      result.outcome === 'succeeded'
                        ? 'succeeded'
                        : JSON.stringify(result),
                    (error: unknown) => String((error as Error).message),
                  );
              assert.equal(
                await edit(other, unbooked),
                'succeeded',
                'a valid edit lost its selected company after the rule ended',
              );
              // A real revision 2 receipt for the same ID but a different
              // company must not displace the first company's posting.
              assert.equal(
                await edit(other, recordId, 1),
                'succeeded',
                'an entry of one company held its namesake in another',
              );
              assert.match(
                await edit(COMPANY),
                /Kept.*is read by its posting rule/u,
                'the posted owner lost its field hold',
              );
              assert.deepEqual(
                (
                  await pool.query(
                    'SELECT company_id,reason_code FROM platform.ledger_entries WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
                    [tenant, environment, recordId],
                  )
                ).rows,
                [{ company_id: COMPANY, reason_code: 'postingRule.post' }],
              );

              // The two amounts happen to agree. If the edit is checked
              // against the replacement it can silently rewrite Kept, even
              // though that is what this entry actually booked.
              const replacement = await service.draft(
                {
                  ...forfeitMember,
                  legs: forfeitMember.legs.map((leg) => ({
                    ...leg,
                    amount: { kind: 'field', fieldId: deposit('amount') },
                  })),
                } as never,
                'declarativeEditor',
              );
              assert.ok(
                replacement.status === 'drafted',
                JSON.stringify(replacement),
              );
              await service.approve(replacement.patchId);
              assert.equal(
                (await service.activate(replacement.patchId)).status,
                'activated',
              );
              assert.match(
                await edit(COMPANY),
                /This record is posted\. Take its reverse step before changing it\./u,
                'a replacement let its equal amount cover a change to the old source',
              );
              assert.equal(
                await edit(COMPANY, recordId, 2, {
                  [deposit('name')]: 'Renamed',
                }),
                'succeeded',
                'a different transaction with the same record and revision stopped an unrelated edit',
              );
              // Ask as the test owner with deliberately incomplete evidence.
              // No entry or receipt is changed and neither login can ask.
              const proof = await trusted(
                `WITH proof AS (
                   SELECT x AS entry, rule AS candidate
                     FROM platform.ledger_entries x
                     JOIN platform.active_release_pointers p USING (tenant_id,environment_id)
                     CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(
                       p.release_id,'northstar.compiler:projection-family.query-catalog')#>'{postingRules,rules}') rule
                    WHERE (x.tenant_id,x.environment_id,x.company_id,x.record_id)=($1,$2,$3,$4)
                      AND rule->>'ruleId'=x.rule_id
                 ) SELECT
                    north_star_internal.posting_rule_source(entry, candidate)#>>'{legs,0,amount,fieldId}' AS amount,
                    north_star_internal.posting_rule_source(
                      jsonb_populate_record(entry,'{"written_xact":"0"}'), candidate) IS NULL AS missing,
                    north_star_internal.posting_rule_source(
                      jsonb_populate_record(entry,jsonb_build_object('rule_version',(entry).rule_version+1)), candidate) IS NULL AS crossed,
                    north_star_internal.posting_rule_source(
                      entry, jsonb_set(candidate,'{post,toStateId}','"elsewhere"')) IS NULL AS moved,
                    has_function_privilege('north_star_module_runtime',
                      'north_star_internal.posting_rule_source(platform.ledger_entries,jsonb)','EXECUTE') AS module,
                    has_function_privilege('north_star_runtime',
                      'north_star_internal.posting_rule_source(platform.ledger_entries,jsonb)','EXECUTE') AS app
                   FROM proof`,
                [tenant, environment, COMPANY, recordId],
              );
              // The kernel's own check, behind the guard that refuses first.
              assert.equal(
                proof[0]?.amount,
                deposit('kept'),
                'the earlier entry was checked against the rule of today',
              );
              assert.deepEqual(
                proof,
                [
                  {
                    amount: deposit('kept'),
                    missing: true,
                    crossed: true,
                    moved: true,
                    module: false,
                    app: false,
                  },
                ],
                'the old declaration was available without the transaction, version and stages of its entry',
              );

              // The original reversal is still usable. The replacement's
              // own next post now reads Amount and leaves Kept free.
              assert.equal(
                await run(
                  COMPANY,
                  'action_restore',
                  { expectedRevision: 2 },
                  reversible,
                ),
                'succeeded',
              );
              assert.equal(
                await run(
                  COMPANY,
                  'action_forfeit',
                  { expectedRevision: 3 },
                  reversible,
                ),
                'succeeded',
              );
              assert.equal(
                await run(
                  COMPANY,
                  'update',
                  {
                    expectedRevision: 4,
                    patch: { [deposit('kept')]: '31' },
                  },
                  reversible,
                ),
                'succeeded',
                'the previous rule still guarded a reversed entry',
              );
              assert.match(
                await run(
                  COMPANY,
                  'update',
                  {
                    expectedRevision: 5,
                    patch: { [deposit('amount')]: '31' },
                  },
                  reversible,
                ),
                /Amount.*is read by its posting rule/u,
              );
              assert.deepEqual(
                (
                  await pool.query(
                    'SELECT reason_code FROM platform.ledger_entries WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3 AND record_id=$4 ORDER BY source_line_set_version',
                    [tenant, environment, COMPANY, reversible],
                  )
                ).rows,
                [
                  { reason_code: 'postingRule.post' },
                  { reason_code: 'postingRule.reverse' },
                  { reason_code: 'postingRule.post' },
                ],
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
