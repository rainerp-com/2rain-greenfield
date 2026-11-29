// postgres-suite: postgres-6 (estimate 341 s)
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { applicationBeforeStockCountWorkflow } from '../helpers/application-before-stock-count-workflow.js';
import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { escapeIdentifier } from 'pg';
import { PostgresModuleRuntimeInterpreter } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import {
  PostgresReleaseVerificationService,
  verificationEvidenceIdForCandidate,
} from '../../packages/postgres-provider/src/release-verification-service.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import type { FormulaRulePayload } from '../../packages/compiler/src/formula-validation-plan.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import type { SemanticOperationExecutionRequest } from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryExecutionRequest } from '../../packages/runtime/src/semantic-query-gateway.js';
import { projectionPayload } from '../compiler/helpers.js';
import {
  contactDate,
  datedPartyDefinition,
} from '../fixtures/g2/party/validation.js';
import { PARTY_IDS } from '../fixtures/g2/party/definition.js';
import {
  withRealPartyRuntime,
  invokePartyOperation,
  humanActorIssuer,
} from '../fixtures/g2/party/runtime-harness.js';
import { literalValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/session.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  archivedRuntimeRead,
  assertArchivedTenantEnvelope,
  withArchivedCustomizationRuntime,
} from '../helpers/archived-customization-runtime.js';
import { archivedStockCountQuery } from '../helpers/archived-runtime-process.js';
import { readReportsPredecessor } from '../helpers/reports-preceding-release.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';

test(
  'literal validation checks changed values, keeps old records and refuses an older serving reader',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'customize-validation',
      async ({ connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'customize-validation',
          compiledApplication: applicationBeforeStockCountWorkflow().release,
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const world = worldOver(app.runtime, String(connection.database));
          const entityId = 'northstar.app:entity.item';
          const price = 'northstar.app:field.item_price_cad';
          const name = 'northstar.app:field.item_name';
          const issue = (sku: string, value: string, recordId = randomUUID()) =>
            world.invoke(
              'item_create',
              {
                recordId,
                relations: {},
                values: {
                  [name]: `Validation ${sku}`,
                  [price]: value,
                  'northstar.app:field.item_sku': sku,
                  'northstar.app:field.item_base_unit': 'EA',
                },
              },
              { actor: 'buyer' },
            );
          const apply = (
            recordId: string,
            expectedRevision: number,
            patch: Record<string, string>,
          ) =>
            world.invoke(
              'item_update',
              { recordId, expectedRevision, patch },
              { actor: 'buyer' },
            );
          const recordId = randomUUID();
          const baseline = await issue('GUARD-OLD', '1', recordId);
          assert.equal(baseline.outcome, 'succeeded');
          const target = (
            await opened.service.targets()
          ).validationTargets?.find(
            (candidate) => candidate.entityId === entityId,
          );
          assert.ok(target);
          const message = 'Enter a price of at least $10.';
          const patch = literalValidationDraft(target, {
            fieldId: price,
            check: 'minimum',
            limit: '10',
            message,
          });
          const draft = await opened.service.draft(patch, 'visualBuilder');
          assert.ok(draft.status === 'drafted', JSON.stringify(draft));
          assert.match(draft.renderedDiff, /Enter a price of at least/u);
          await opened.service.approve(draft.patchId);

          await withArchivedCustomizationRuntime(
            'bae7e49e88bfde2257b4a0cb499af9fb9f121e74',
            async (run) => {
              await assertArchivedTenantEnvelope(run);
              const read = () =>
                archivedRuntimeRead(run, {
                  databaseUrl: options.databaseUrl,
                  identity: app.runtime.identity,
                });
              assert.equal((await read()).outcome, 'loaded');
              await opened.service.activate(draft.patchId);
              const refused = await read();
              assert.equal(refused.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
              assert.match(
                refused.message ?? '',
                /operation-catalog requires version 3/u,
              );
            },
          );

          await assert.rejects(() => issue('GUARD-NEW', '9.9999'), {
            code: 'MODULE_VALIDATION_REFUSED',
            message,
          });
          const agent = new OperationsAgentSession({
            immediateEdits: firstPartyImmediateEdits(),
            runtime: app.runtime,
            companyId: COMPANY,
            personHeaders: { cookie: 'northstar-demo-actor=manager' },
            approve: () => Promise.resolve(true),
          });
          const discover = () =>
            agent.call('erp_discover', {
              mode: 'contracts',
              canonicalIds: ['northstar.app:operation.item_create'],
            });
          assert.match(
            JSON.stringify((await discover()).content),
            /Enter a price of at least/u,
          );
          const unrelated = await apply(recordId, 1, {
            [name]: 'An unrelated edit',
          });
          assert.equal(unrelated.outcome, 'succeeded');
          const sameValue = await apply(recordId, 2, { [price]: '1' });
          assert.equal(sameValue.outcome, 'succeeded');
          await assert.rejects(() => apply(recordId, 3, { [price]: '5' }), {
            code: 'MODULE_VALIDATION_REFUSED',
            message,
          });
          assert.equal((await world.read('item', recordId)).revision, 3);
          assert.equal(
            (await apply(recordId, 3, { [price]: '10' })).outcome,
            'succeeded',
          );
          await opened.service.rollback();
          assert.doesNotMatch(
            JSON.stringify((await discover()).content),
            /Enter a price of at least/u,
          );
          assert.equal((await issue('GUARD-BACK', '5')).outcome, 'succeeded');
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test('live date validation uses the tenant business period under the module role', async () => {
  await withRealPartyRuntime(
    'live-validation-date',
    async (runtime) => {
      const { tenantId } = runtime.contexts.a;
      // Put the tenant boundary twelve hours from now, on the previous
      // UTC day. This keeps both sample dates stable throughout the test.
      await seedBusinessCalendar(runtime.adminPool, {
        tenantId,
        timeZone: 'Etc/GMT+12',
        boundary: (
          await runtime.adminPool.query<{ boundary: string }>(
            "SELECT ((transaction_timestamp() AT TIME ZONE 'UTC')::time)::text AS boundary",
          )
        ).rows[0]!.boundary,
      });
      const {
        rows: [dates],
      } = await runtime.adminPool.query<{ today: string; tomorrow: string }>(
        `SELECT d::text AS today,(d+1)::text AS tomorrow FROM north_star_internal.inventory_business_period($1,transaction_timestamp()) d`,
        [tenantId],
      );
      assert.ok(dates);
      const create = (date: string) =>
        invokePartyOperation(runtime, runtime.views.a, 'party_create', {
          recordId: randomUUID(),
          values: {
            [PARTY_IDS.fieldIds.name]: 'Contact',
            [PARTY_IDS.fieldIds.number]: randomUUID(),
            [contactDate]: date,
          },
        });
      assert.equal((await create(dates.today)).outcome, 'succeeded');
      await assert.rejects(create(dates.tomorrow), {
        code: 'MODULE_VALIDATION_REFUSED',
        message: 'Use today or an earlier contact date.',
      });
    },
    datedPartyDefinition(),
  );
});

test('verification creates use the compiled fixture overrides even when generated values would pass', async () => {
  await withRealPartyRuntime(
    'compiled-formula-fixtures',
    async (runtime) => {
      const party = runtime.storage.entities.find(
        (entity) => entity.entityId === PARTY_IDS.entityIds.party,
      )!;
      const column = party.columns.find(
        (field) => field.canonicalFieldId === contactDate,
      )!;
      const { witnesses } = projectionPayload<FormulaRulePayload>(
        runtime.compiled,
        PROJECTION_FAMILY_IDS.formulaRule,
      );
      const expected = new Set(
        witnesses.map(
          ({ satisfying }) => satisfying.values[contactDate]?.value,
        ),
      );
      const { rows } = await runtime.adminPool.query<{ day: string }>(
        `SELECT ${escapeIdentifier(column.physicalName)}::text AS day FROM north_star_module.${escapeIdentifier(party.physicalTableName)}
         WHERE tenant_id=$1`,
        [runtime.contexts.a.tenantId],
      );
      assert.ok(rows.length > witnesses.length);
      assert.deepEqual(new Set(rows.map((row) => row.day)), expected);
    },
    datedPartyDefinition(),
  );
});

for (const action of ['create', 'update'] as const)
  test(`verification detects a formula ${action} that changed its target before reporting refusal`, async (t) => {
    await withRealPartyRuntime(
      `formula-refused-${action}`,
      async (runtime) => {
        const interpreter = new PostgresModuleRuntimeInterpreter(
          runtime.runtimePool,
          humanActorIssuer(),
          [],
          undefined,
          undefined,
          { documentNumbers: 'verificationSentinel' },
        );
        const execute = interpreter.execute.bind(interpreter);
        const view = runtime.views.a;
        t.mock.method(
          interpreter,
          'execute',
          async (
            request:
              SemanticOperationExecutionRequest | SemanticQueryExecutionRequest,
          ) => {
            if ('arguments' in request) return execute(request);
            try {
              return await execute(request);
            } catch (error) {
              if (
                request.definition.operationId !==
                  `${PARTY_IDS.namespace}:operation.party_${action}` ||
                !(
                  error instanceof Error &&
                  'code' in error &&
                  error.code === 'MODULE_VALIDATION_REFUSED'
                )
              )
                throw error;
              const { recordId } = request.input as { recordId: string };
              // Simulate a committed partial write behind the matching error.
              // The update leaves the revision untouched so a revision-only
              // readback would miss it.
              const entity = runtime.storage.entities.find(
                (e) => e.entityId === PARTY_IDS.entityIds.party,
              )!;
              const table =
                'north_star_module.' +
                escapeIdentifier(entity.physicalTableName);
              const col = (id: string) =>
                escapeIdentifier(
                  entity.columns.find((c) => c.canonicalFieldId === id)!
                    .physicalName,
                );
              const sql =
                action === 'create'
                  ? `INSERT INTO ${table} (tenant_id, environment_id, record_id, ${col(PARTY_IDS.fieldIds.name)}, ${col(PARTY_IDS.fieldIds.number)})
                   VALUES ($1,$2,$3::uuid,'Fault fixture',($3::uuid)::text)`
                  : `UPDATE ${table} SET ${col(PARTY_IDS.fieldIds.contactSummary)}='Changed by fault fixture'
                    WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`;
              const written = await runtime.adminPool.query(sql, [
                view.tenantId,
                view.environmentId,
                recordId,
              ]);
              assert.equal(written.rowCount, 1);
              throw error;
            }
          },
        );
        const context = runtime.contexts.a;
        const releaseId = view.release.releaseId as MintedUuid;
        const command = {
          releaseId,
          compiledRelease: runtime.compiled,
          evidenceId: verificationEvidenceIdForCandidate(
            context,
            releaseId,
            runtime.compiled.releaseRoot,
          ),
        };
        await assert.rejects(
          new PostgresReleaseVerificationService(
            runtime.runtimePool,
          ).executeSemanticCandidateWithExecutor(context, command, {
            execute: interpreter.execute.bind(interpreter),
            recordNonAccepted: interpreter.recordNonAccepted.bind(interpreter),
          }),
          { code: 'VERIFICATION_FORMULA_TARGET_CHANGED' },
        );
      },
      datedPartyDefinition(),
    );
  });

test(
  'layout revisions admit the current reader, reproduce tenant bytes and refuse the preceding serving reader',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'customize-layout-reader',
      async ({ connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'customize-layout-reader',
          compiledApplication: applicationBeforeStockCountWorkflow().release,
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const document = await opened.service.draft(
            {
              kind: 'addDocumentField',
              schemaVersion: 'northstar.document-field/v1',
              entityId: 'northstar.app:entity.item',
              fieldId: 'northstar.app:field.custom_item_evidence',
              label: 'Evidence',
              type: 'files',
              maxCount: 1,
              required: false,
              allowedCategoryIds: [],
            },
            'visualBuilder',
          );
          assert.ok(document.status === 'drafted', JSON.stringify(document));
          await opened.service.approve(document.patchId);
          await opened.service.activate(document.patchId);
          const { layoutCommand } =
            await import('../../packages/customization/src/layout-revision.js');
          const surfaceId = 'northstar.app:surface.item_detail';
          const target = (await opened.service.targets()).layouts?.find(
            (t) => t.body.surfaceId === surfaceId && t.body.mode === 'detail',
          );
          assert.ok(target);
          const layout = layoutCommand(target, {
            action: 'rename',
            member: target.body.sections[0]!.id,
            label: 'Item identification',
          });
          const draft = await opened.service.draft(layout, 'visualBuilder');
          assert.ok(draft.status === 'drafted', JSON.stringify(draft));
          await opened.service.approve(draft.patchId);
          await withArchivedCustomizationRuntime(
            '60451569e92ffe9aad3fc2c67bfa326a978b1f3c',
            async (run) => {
              await assertArchivedTenantEnvelope(
                run,
                'northstar.app:entity.purchase_order',
              );
              const read = () =>
                archivedRuntimeRead(run, {
                  databaseUrl: options.databaseUrl,
                  identity: app.runtime.identity,
                });
              assert.equal((await read()).outcome, 'loaded');
              await opened.service.activate(draft.patchId);
              const refused = await read();
              assert.equal(refused.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
              assert.match(
                refused.message ?? '',
                /surface-manifest requires version 28 and this runtime supports 27/u,
              );
              const item = app.seededRecords.find(
                (row) =>
                  row.operationId === 'northstar.app:operation.item_create',
              );
              assert.ok(item);
              const url = new URL('/', app.baseUrl);
              url.searchParams.set(
                'surface',
                'northstar.app:surface.item_detail',
              );
              url.searchParams.set('record', item.recordId);
              const page = await fetch(url);
              assert.equal(page.status, 200);
              const html = await page.text();
              assert.match(html, /<h2>Item identification<\/h2>/u);
              assert.match(
                html,
                /data-document-field="northstar.app:field.custom_item_evidence"/u,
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

test(
  'the archived 39 reader answers a query on the pre-REPORTS base, then refuses a released record button by name',
  { timeout: 600_000 },
  async () => {
    await withArchivedCustomizationRuntime(
      'a7e5accd5aab0269cb7a60beacf8e208eb783463',
      async (run) => {
        await assertArchivedTenantEnvelope(run);
        await withEphemeralPostgres(
          'customize-popup-reader',
          async ({ connection }) => {
            const options = {
              databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
              tenantSlug: 'customize-popup-reader',
              // The first-party release before REPORTS-1 sits below the
              // pop-up rung, so the archived 39 reader answers first.
              compiledApplication: readReportsPredecessor(
                'apps/web/release/app.compiled.json',
              ),
            };
            const app = await startComposedApplication({ ...options, port: 0 });
            const opened = await openCustomizeService(options);
            try {
              const surface = 'northstar.app:surface.item_detail';
              const target = (
                await opened.service.targets()
              ).popupActions?.find(
                (o) => o.surface === surface && o.target.kind === 'update',
              );
              assert.ok(target, 'Customize offers the Item update Task');
              const { popupCommand, popupOptionId } =
                await import('../../packages/customization/src/popup-revision.js');
              const draft = await opened.service.draft(
                popupCommand([target], {
                  option: popupOptionId(target),
                  label: 'Edit item note',
                  inputs: [
                    {
                      binding: 'northstar.app:field.item_description',
                      source: 'entry',
                    },
                  ],
                }),
                'visualBuilder',
              );
              assert.ok(draft.status === 'drafted', JSON.stringify(draft));
              await opened.service.approve(draft.patchId);
              const record = app.seededRecords.find((r) =>
                r.operationId.endsWith(':operation.item_create'),
              );
              assert.ok(record);
              const historicalRead = async () =>
                (await run(archivedStockCountQuery, {
                  databaseUrl: options.databaseUrl,
                  identity: app.runtime.identity,
                  queryId: 'northstar.app:query.item_get',
                  args: { includeArchived: false, recordId: record.recordId },
                })) as {
                  outcome: string;
                  code?: string;
                  message?: string;
                  records?: { recordId: string }[];
                };
              const served = await historicalRead();
              assert.equal(served.outcome, 'queried', JSON.stringify(served));
              assert.deepEqual(
                served.records?.map((row) => row.recordId),
                [record.recordId],
              );
              await opened.service.activate(draft.patchId);
              const refusal = await historicalRead();
              assert.equal(refusal.outcome, 'refused');
              assert.equal(refusal.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
              assert.match(
                refusal.message ?? '',
                /surface-manifest requires version 40 and this runtime supports 39/u,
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
  },
);
