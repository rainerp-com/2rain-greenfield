// postgres-suite: postgres-32 (estimate 300 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { escapeLiteral } from 'pg';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { CanonicalIdSchema } from '../../packages/canonical-model/src/index.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import { CanonicalIdSchema } from '../../packages/canonical-model/src/schemas.js';
import {
  rolePool,
  trustedContext,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { storeWorkflowBundle } from '../../packages/postgres-provider/src/workflow-bundle.js';
import { compileWorkflowBody } from '../../packages/postgres-provider/src/workflow-compile.js';
import { PostgresWorkflowConsumer } from '../../packages/postgres-provider/src/workflow-consumer.js';
import { generateWorkflowSdk } from '../../packages/postgres-provider/src/workflow-sdk.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import {
  openItemApplication,
  NOTE,
  RECEIPT,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ns = 'northstar.app:';
const state = (local: string) => CanonicalIdSchema.parse(ns + 'state.' + local);
const posting = { posting: ['receipt'] } as const;

test(
  'posting transitions use the verified workflow consumer',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-engine-transition',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const tenantSlug = 'workflow-engine-transition';
        const compiledApplication = openItemApplication(posting);
        const runtime = await openComposedApplicationRuntime({
          databaseUrl,
          tenantSlug,
          compiledApplication,
        });
        const worker = rolePool(databaseUrl, 'north_star_workflow_worker', 2);
        const writer = rolePool(databaseUrl, 'north_star_runtime', 2);
        const customization = await openCustomizeService({
          databaseUrl,
          tenantSlug,
          compiledApplication,
          sandboxWallClockMilliseconds: 300_000,
        });
        try {
          const { tenantId, environmentId } = runtime.identity;
          const scope = { tenant_id: tenantId, environment_id: environmentId };
          const world = worldOver(
            runtime,
            String(connection.database),
            databaseUrl,
            tenantSlug,
          );
          const context = await trustedContext(runtime.identity);
          const consumer = new PostgresWorkflowConsumer(worker);
          const grants = { operations: [], queries: [] };
          // A no-effect body isolates the start. Each definition still goes through
          // the production SDK, verification, approval and activation watermark.
          for (const [workflowId, entityId, from, to] of [
            [
              'fee-issued',
              NOTE,
              'custom_fee_note_draft',
              'custom_fee_note_open',
            ],
            [
              'receipt-issued',
              RECEIPT,
              'custom_receipt_draft',
              'custom_receipt_open',
            ],
            [
              'journal-posted',
              ns + 'entity.bookkeeping_draft',
              'bookkeeping_draft_state_ready',
              'bookkeeping_draft_state_posted',
            ],
          ] as const) {
            const recordTypeId = CanonicalIdSchema.parse(entityId);
            const trigger = {
              kind: 'recordTransitioned',
              triggerVersion: 'v1',
              recordTypeId: CanonicalIdSchema.parse(recordTypeId),
              fromStateId: CanonicalIdSchema.parse(state(from)),
              toStateId: CanonicalIdSchema.parse(state(to)),
            } as const;
            const body = 'return;';
            const executable = await runtime.entry.run(
              { headers: { authorization: 'local' } },
              async (view) =>
                compileWorkflowBody(
                  body,
                  generateWorkflowSdk(
                    view,
                    grants,
                    undefined,
                    undefined,
                    trigger,
                  ),
                ).executable,
            );
            const bodyDigest = await withTrustedRequestTransaction(
              writer,
              context,
              (client) =>
                storeWorkflowBundle(client, context, {
                  authoredBy: context.principalId,
                  body,
                  executable,
                  fixtures: [
                    {
                      event: {
                        type: 'recordTransitioned',
                        eventId: randomUUID(),
                        recordId: randomUUID(),
                        legalEntityId: COMPANY,
                        recordTypeId: trigger.recordTypeId,
                        fromStateId: trigger.fromStateId,
                        toStateId: trigger.toStateId,
                      },
                      effects: [],
                    },
                  ],
                }),
            );
            const proposed = await customization.service.draft(
              {
                kind: 'saveWorkflow',
                workflow: {
                  schemaVersion: 'v6',
                  workflowId,
                  trigger,
                  grants,
                  bodyDigest,
                },
              },
              'conversationalAi',
            );
            assert.ok(proposed.status === 'drafted', JSON.stringify(proposed));
            await customization.service.approve(
              proposed.patchId,
              proposed.workflowReviewDigest,
            );
            await customization.service.activate(proposed.patchId);
          }
          const ok = async (promise: ReturnType<typeof world.invoke>) => {
            const result = await promise;
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result;
          };
          const otherCompany = randomUUID(),
            party = randomUUID();
          await ok(
            world.invoke('legal_entity_create', {
              recordId: otherCompany,
              values: {
                [ns + 'field.legal_entity_code']: 'X2',
                [ns + 'field.legal_entity_name']: 'Other office',
                [ns + 'field.legal_entity_is_default']: false,
                [ns + 'field.legal_entity_status']:
                  ns + 'option.legal_entity_status_active',
              },
              relations: {},
            }),
          );
          await ok(
            world.invoke('custom_account_create', {
              recordId: party,
              values: { [ns + 'field.custom_account_name']: 'Client' },
              relations: {},
            }),
          );
          await pool.query(
            "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
            [tenantId, environmentId, COMPANY],
          );
          await pool.query(
            'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
            [tenantId, environmentId, COMPANY],
          );
          for (const [code, role] of [
            ['1000', 'cash'],
            ['3000', 'owner_equity'],
            ['1100', 'receivable'],
            ['1050', 'undeposited_funds'],
          ])
            await pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
              [
                tenantId,
                environmentId,
                COMPANY,
                code,
                'northstar.ledger:role.' + role,
              ],
            );

          const draft = async (
            kind: 'fee_note' | 'receipt' | 'credit_note',
            total: string,
            company: string = COMPANY,
          ) => {
            const id = randomUUID(),
              lineId = randomUUID();
            const field = (key: string) =>
              ns + 'field.custom_' + kind + '_' + key;
            await ok(
              world.invoke('custom_' + kind + '_create', {
                recordId: id,
                legalEntityId: company,
                values: {
                  [field('name')]: 'Follow-up',
                  [field('currency')]: 'CAD',
                  [field('document_date')]: '2026-01-15',
                  ...(kind === 'receipt' && { [field('amount')]: total }),
                },
                relations: {
                  [ns + 'relation.custom_' + kind + '_account']: party,
                },
              }),
            );
            if (kind !== 'receipt')
              await ok(
                world.invoke('custom_' + kind + '_lines_create', {
                  recordId: lineId,
                  legalEntityId: company,
                  values: {
                    [field('lines_line_number')]: '1',
                    [field('lines_item')]: 'Service',
                    [field('lines_amount')]: total,
                  },
                  relations: {
                    [ns + 'relation.custom_' + kind + '_lines_parent']: id,
                  },
                }),
              );
            const operation = 'custom_' + kind + '_action_issue';
            const args =
              kind !== 'receipt'
                ? {
                    lineSetDigest: openItemLineSetDigest([
                      { recordId: lineId, revision: 1 },
                    ]),
                  }
                : {
                    postingDigest: (
                      await previewPosting(pool, world, operation, id, company)
                    ).postingDigest,
                  };
            const idempotencyKey = randomUUID();
            return {
              id,
              issue: () =>
                world.invoke(
                  operation,
                  {
                    recordId: id,
                    expectedRevision: 1,
                    arguments: { total, ...args },
                  },
                  { idempotencyKey },
                ),
            };
          };
          const starts = async (id: string) =>
            (
              await pool.query(
                `SELECT i.workflow_id, i.legal_entity_id AS company, i.record_type, o.from_state, o.to_state
         FROM platform.workflow_instances i JOIN platform.workflow_runs r USING (tenant_id,environment_id,instance_id,workflow_id)
         JOIN platform.record_creation_occurrences o ON o.occurrence_id=i.creation_occurrence_id AND o.record_id=i.trigger_record_id
         WHERE (i.tenant_id,i.environment_id,i.trigger_record_id)=($1,$2,$3)`,
                [tenantId, environmentId, id],
              )
            ).rows;
          const moves = async (id: string) =>
            (
              await pool.query<{ from_state: string; to_state: string }>(
                "SELECT from_state,to_state FROM platform.record_creation_occurrences WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) AND kind='transitioned' ORDER BY from_state,to_state",
                [tenantId, environmentId, id],
              )
            ).rows;
          const issueRun = (kind: 'fee_note' | 'receipt', company: string) => ({
            workflow_id: kind === 'fee_note' ? 'fee-issued' : 'receipt-issued',
            company,
            record_type: kind === 'fee_note' ? NOTE : RECEIPT,
            from_state: state('custom_' + kind + '_draft'),
            to_state: state('custom_' + kind + '_open'),
          });
          await t.test(
            'a retried v1 issue starts once in the changed record company',
            async () => {
              for (const company of [COMPANY, otherCompany]) {
                const note = await draft('fee_note', '50', company);
                const first = await ok(note.issue());
                const replay = await note.issue().then(
                  (result) => result.trust,
                  (error: unknown) => String(error),
                );
                assert.deepEqual(
                  replay,
                  first.trust,
                  'replay must return the original receipt',
                );
                await Promise.all([
                  consumer.claim(scope),
                  consumer.claim(scope),
                ]);
                assert.deepEqual(
                  await starts(note.id),
                  [issueRun('fee_note', company)],
                  'one issue run in the stored company',
                );
                assert.equal(
                  (await moves(note.id)).length,
                  1,
                  'one occurrence after receipt replay',
                );
              }
            },
          );
          await t.test(
            'a v2 posting issue starts its own workflow',
            async () => {
              const receipt = await draft('receipt', '25');
              await ok(receipt.issue());
              await consumer.claim(scope);
              assert.deepEqual(
                await starts(receipt.id),
                [issueRun('receipt', COMPANY)],
                'missing v2 posting start',
              );
              assert.equal(
                (
                  await pool.query(
                    'SELECT FROM platform.ledger_entries WHERE record_id=$1',
                    [receipt.id],
                  )
                ).rowCount,
                1,
              );
            },
          );
          await t.test(
            'a deferred refusal after the issue rolls back the move and its start',
            async () => {
              const receipt = await draft('receipt', '15');
              // Lose this posting's disposition after the journal write. The
              // grant's deferred check runs at commit, after the move and seal.
              await pool.query(`CREATE FUNCTION public.x2_skip_disposition() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$;
                CREATE TRIGGER x2_skip_disposition BEFORE INSERT ON platform.open_item_post_dispositions
                FOR EACH ROW WHEN (NEW.record_id=${escapeLiteral(receipt.id)}::uuid) EXECUTE FUNCTION public.x2_skip_disposition()`);
              const outcome = await receipt.issue().then(
                (r) => JSON.stringify(r),
                (e: unknown) => String(e),
              );
              await consumer.claim(scope);
              assert.deepEqual(
                await starts(receipt.id),
                [],
                'rolled-back issue started a workflow',
              );
              assert.deepEqual(
                await moves(receipt.id),
                [],
                'rolled-back occurrence escaped',
              );
              assert.match(
                outcome,
                /openItemPost\.missingDisposition/u,
                'the issue reached the deferred refusal',
              );
              const untouched = await world.read('custom_receipt', receipt.id);
              assert.equal(untouched.revision, 1);
              assert.equal(
                untouched.values[
                  ns + 'derived_state_field.machine.custom_receipt'
                ],
                state('custom_receipt_draft'),
              );
              assert.equal(
                (
                  await pool.query(
                    'SELECT FROM platform.ledger_entries WHERE record_id=$1',
                    [receipt.id],
                  )
                ).rowCount,
                0,
              );
            },
          );
          await t.test(
            'void and zero-total issue report their real destinations',
            async () => {
              const note = await draft('fee_note', '12');
              await ok(note.issue());
              await ok(
                world.invoke('custom_fee_note_action_void', {
                  recordId: note.id,
                  expectedRevision: 2,
                  arguments: {},
                }),
              );
              const zero = await draft('fee_note', '0');
              await ok(zero.issue());
              await consumer.claim(scope);
              const open = issueRun('fee_note', COMPANY);
              assert.deepEqual(
                await starts(note.id),
                [open],
                'void must not start another issue run',
              );
              assert.deepEqual(
                await starts(zero.id),
                [],
                'a zero-total issue did not enter Open',
              );
              assert.deepEqual(
                await moves(note.id),
                [
                  { from_state: open.from_state, to_state: open.to_state },
                  {
                    from_state: open.to_state,
                    to_state: state('custom_fee_note_void'),
                  },
                ],
                'the actual void edge must be recorded',
              );
              assert.deepEqual(await moves(zero.id), [
                {
                  from_state: open.from_state,
                  to_state: state('custom_fee_note_settled'),
                },
              ]);
            },
          );
          await t.test(
            'a second part-payment commits without an equal-state occurrence',
            async () => {
              const note = await draft('fee_note', '100'),
                credit = await draft('credit_note', '60');
              await ok(note.issue());
              await ok(credit.issue());
              const applicationIds = [randomUUID(), randomUUID()];
              for (const [index, applicationId] of applicationIds.entries()) {
                const outcome = await world
                  .invoke('custom_credit_application_create', {
                    recordId: credit.id,
                    expectedRevision: index + 2,
                    arguments: {
                      lines: [
                        {
                          applicationId,
                          target: note.id,
                          amount: '10',
                        },
                      ],
                    },
                  })
                  .then(
                    (r) => r.outcome,
                    (e: unknown) => String(e),
                  );
                assert.equal(outcome, 'succeeded', 'part-payment must commit');
              }
              for (const id of [note.id, credit.id])
                assert.equal(
                  (await moves(id)).length,
                  2,
                  'only issue and the first part-payment changed state',
                );
              await ok(
                world.invoke('custom_credit_application_archive', {
                  recordId: credit.id,
                  expectedRevision: 4,
                  arguments: { applicationIds },
                }),
              );
              for (const [id, kind] of [
                [note.id, 'fee_note'],
                [credit.id, 'credit_note'],
              ] as const)
                assert.deepEqual(
                  (await moves(id)).filter(
                    (move) =>
                      move.from_state ===
                      state('custom_' + kind + '_partially_settled'),
                  ),
                  [
                    {
                      from_state: state(
                        'custom_' + kind + '_partially_settled',
                      ),
                      to_state: state('custom_' + kind + '_open'),
                    },
                  ],
                  'unapply reopens each affected item',
                );
              await consumer.claim(scope);
              assert.deepEqual(
                await starts(note.id),
                [issueRun('fee_note', COMPANY)],
                'reopening must not match the pinned issue source',
              );
            },
          );
          await t.test(
            'the document posting block starts a workflow from Ready to Posted',
            async () => {
              const id = randomUUID(),
                field = (suffix: string) =>
                  ns + 'field.bookkeeping_draft_' + suffix;
              await ok(
                world.invoke('bookkeeping_draft_create', {
                  recordId: id,
                  legalEntityId: COMPANY,
                  values: {
                    [field('kind')]:
                      ns + 'option.bookkeeping_draft_kind_manual',
                    [field('date')]: '2026-01-15',
                    [field('currency')]: 'CAD',
                  },
                  relations: {},
                }),
              );
              for (const [index, side, code] of [
                ['1', 'debit', '1000'],
                ['2', 'credit', '3000'],
              ] as const)
                await ok(
                  world.invoke('bookkeeping_draft_line_create', {
                    recordId: randomUUID(),
                    legalEntityId: COMPANY,
                    values: {
                      [field('line_number')]: index,
                      [field('line_side')]:
                        ns + 'option.bookkeeping_draft_line_side_' + side,
                      [field('line_account_code')]: code,
                      [field('line_amount')]: '10',
                    },
                    relations: {
                      [ns + 'relation.bookkeeping_draft_line_draft']: id,
                    },
                  }),
                );
              await ok(
                world.invoke('bookkeeping_draft_ready', {
                  recordId: id,
                  expectedRevision: 1,
                }),
              );
              await ok(
                world.invoke('bookkeeping_draft_post', {
                  recordId: id,
                  expectedRevision: 2,
                }),
              );
              await consumer.claim(scope);
              assert.deepEqual(
                await starts(id),
                [
                  {
                    workflow_id: 'journal-posted',
                    company: COMPANY,
                    record_type: ns + 'entity.bookkeeping_draft',
                    from_state: state('bookkeeping_draft_state_ready'),
                    to_state: state('bookkeeping_draft_state_posted'),
                  },
                ],
                'missing document posting start',
              );
            },
          );
        } finally {
          await Promise.all([
            customization.close(),
            runtime.close(),
            worker.end(),
            writer.end(),
          ]);
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
