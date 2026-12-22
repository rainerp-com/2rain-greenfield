// postgres-suite: postgres-119 (estimate 275 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { VALIDATION_NODE_VERSION } from '../../packages/canonical-model/src/formula-validation.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';

test(
  'X30 validates approved moves against the stored company',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'x30-approval-validation',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'x30-approval-validation',
        };
        // G13 fix round 4: a rule reads a total only in a composition that
        // states it narrows nothing; this fixture deployment says so
        // (startRuntime), where an unconfigured server fails closed.
        const runtime = await startRuntime(
          options.databaseUrl,
          options.tenantSlug,
        );
        const app = { runtime, close: () => runtime.close() };
        const opened = await openCustomizeService(options);
        const runtimePool = new pg.Pool({
          ...connection,
          user: 'north_star_runtime',
        });
        try {
          const { service } = opened;
          const world = worldOver(app.runtime, String(connection.database));
          const activate = async (patches: unknown[]) => {
            const draft = await service.draft(
              (patches.length === 1
                ? patches[0]
                : { kind: 'changeSet', patches }) as Parameters<
                typeof service.draft
              >[0],
              'declarativeEditor',
            );
            assert.ok(draft.status === 'drafted', JSON.stringify(draft));
            await service.approve(draft.patchId);
            await service.activate(draft.patchId);
          };
          const approvals = new PostgresMoveApprovalService(runtimePool);
          const managerView = <T>(
            work: (view: RequestRuntimeView) => Promise<T>,
          ) =>
            app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              work,
            );
          const [tenantId, environmentId, managerId] = await managerView(
            async (view) => [
              view.tenantId,
              view.environmentId,
              view.principalId,
            ],
          );
          const contextFor = (principalId: string) =>
            new AuthenticatedRequestEntryAdapter(async () => ({
              tenantId,
              environmentId,
              principalId,
            })).enter({});
          const otherCompany = randomUUID();
          const company = await world.invoke('legal_entity_create', {
            recordId: otherCompany,
            values: {
              [`${NS}:field.legal_entity_code`]: 'X30-B',
              [`${NS}:field.legal_entity_name`]: 'Second company',
              [`${NS}:field.legal_entity_is_default`]: false,
              [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
            },
          });
          assert.equal(company.outcome, 'succeeded');
          const releaseOrder = `${NS}:operation.custom_validation_order_action_release`;
          const approvalDate = `${NS}:field.custom_validation_order_approval_date`;
          const allowance = `${NS}:field.custom_validation_order_approval_allowance`;
          const lineCount = `${NS}:field.custom_validation_order_approval_line_count`;
          const updateOrder = `${NS}:operation.custom_validation_order_update`;
          const validationOrder = `${NS}:entity.custom_validation_order`;
          const orderRelation = `${NS}:relation.custom_validation_order_lines_parent`;
          await activate([
            {
              kind: 'addRecordType',
              label: 'Validation order',
              companyOwnership: 'entityOwned',
              fields: [
                { label: 'Name', type: 'text' },
                { label: 'Approval date', type: 'date' },
                { label: 'Approval allowance', type: 'number' },
              ],
            },
            {
              kind: 'addLineTable',
              entity: validationOrder,
              label: 'Validation lines',
              fields: [{ label: 'Part', type: 'text' }],
            },
            {
              kind: 'declareLifecycle',
              entity: validationOrder,
              initial: 'Draft',
              states: [{ label: 'Draft' }, { label: 'Released' }],
              transitions: [
                { label: 'Release', from: 'Draft', to: 'Released' },
              ],
            },
            {
              kind: 'requireApproval',
              entity: validationOrder,
              action: 'Release',
              argumentFields: [allowance],
            },
            {
              kind: 'addDerivedValue',
              schemaVersion: VALIDATION_NODE_VERSION,
              entity: validationOrder,
              value: {
                kind: 'total',
                label: 'Approval line count',
                relationId: orderRelation,
                operator: 'count',
              },
            },
          ]);
          const decider = randomUUID();
          const roleId = randomUUID();
          await pool.query(
            `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
               VALUES ($1, $2, $3, 'x30-validation-decider')`,
            [tenantId, environmentId, roleId],
          );
          await pool.query(
            `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
               VALUES ($1, $2, $3, $4, $5)`,
            [
              tenantId,
              environmentId,
              roleId,
              `${NS}:permission.custom_validation_order_approve_release`,
              validationOrder,
            ],
          );
          await pool.query(
            `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id)
               VALUES ($1, $2, $3, $4, $5)`,
            [tenantId, environmentId, randomUUID(), decider, roleId],
          );
          const node = (value: Record<string, unknown>) => ({
            schemaVersion: VALIDATION_NODE_VERSION,
            ...value,
          });
          const operand = (fieldId: string) =>
            node({ kind: 'field', fieldId, select: 'value' });
          const addValidation = (
            operationId: string,
            anchor: string,
            right: ReturnType<typeof node>,
            message: string,
          ) =>
            activate([
              {
                kind: 'addValidation',
                rule: node({
                  kind: 'validationRule',
                  ruleId: `${NS}:rule.${anchor.split(':field.')[1]}_guard`,
                  targetId: validationOrder,
                  boundOperationIds: [operationId],
                  trigger: node({ kind: 'afterDefaultsOrChangedFields' }),
                  absence: node({ kind: 'validationThreeValued' }),
                  effect: 'refuse',
                  existingRecords: 'grandfather',
                  message,
                  fieldAnchors: [anchor],
                  predicate: node({
                    kind: 'comparison',
                    operator: 'greaterThanOrEqual',
                    left: operand(anchor),
                    right,
                  }),
                }),
              },
            ]);
          const approveMatchingOrders = async (
            dates: readonly [string, string],
            counts: readonly [number, number],
            argumentsToApprove?: Readonly<Record<string, string>>,
          ) => {
            const recordId = randomUUID();
            const lineIds = Array.from({ length: Math.max(...counts) }, () =>
              randomUUID(),
            );
            for (const [companyId, date, count] of [
              [otherCompany, dates[0], counts[0]],
              [COMPANY, dates[1], counts[1]],
            ] as const) {
              const created = await world.invoke(
                'custom_validation_order_create',
                {
                  recordId,
                  legalEntityId: companyId,
                  values: {
                    [`${NS}:field.custom_validation_order_name`]:
                      'Scoped validation',
                    [approvalDate]: date,
                    [allowance]: '3',
                  },
                },
              );
              assert.equal(created.outcome, 'succeeded');
              for (const [index, lineId] of lineIds.slice(0, count).entries()) {
                const line = await world.invoke(
                  'custom_validation_order_lines_create',
                  {
                    recordId: lineId,
                    legalEntityId: companyId,
                    values: {
                      [`${NS}:field.custom_validation_order_lines_part`]:
                        'Valve',
                      [`${NS}:field.custom_validation_order_lines_line_number`]:
                        String(index + 1),
                    },
                    relations: { [orderRelation]: recordId },
                  },
                );
                assert.equal(line.outcome, 'succeeded');
              }
              const input = {
                recordId,
                expectedRevision: created.readBack!.revision,
                ...(argumentsToApprove
                  ? { arguments: argumentsToApprove }
                  : {}),
              };
              await managerView(async (view) => {
                const selection = {
                  ...input,
                  operationId: releaseOrder,
                  companyId,
                };
                const approvalId = await approvals.request(
                  view,
                  await contextFor(managerId),
                  selection,
                );
                assert.equal(
                  await approvals.decide(view, await contextFor(decider), {
                    ...selection,
                    approvalId,
                    decision: 'APPROVED',
                  }),
                  'decided',
                );
              });
            }
            return (companyId: string) =>
              managerView(async (view) => {
                const runtime = app.runtime;
                const input = {
                  recordId,
                  expectedRevision: 1,
                  ...(argumentsToApprove
                    ? { arguments: argumentsToApprove }
                    : {}),
                };
                const definition = parsePinnedOperationCatalog(
                  view.projections.operation.payload,
                ).find((operation) => operation.operationId === releaseOrder)!;
                return runtime.operationGateway.invoke(
                  view,
                  {
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId: releaseOrder,
                    input,
                    idempotencyKey: randomUUID(),
                    confirmationGrant:
                      definition.confirmation === 'humanRequired'
                        ? runtime.operationMediation.issueConfirmationGrant(
                            view,
                            releaseOrder,
                            input,
                          )
                        : null,
                  },
                  runtime.operationMediation.issueInvocation(
                    view,
                    'UI',
                    companyId,
                  ),
                );
              });
          };

          await t.test(
            'an approved move validates its own company date when record IDs match',
            async () => {
              const message = 'Check the order approval date.';
              await addValidation(
                releaseOrder,
                approvalDate,
                node({
                  kind: 'literal',
                  scalar: { kind: 'date', value: '2027-02-01' },
                }),
                message,
              );
              const release = await approveMatchingOrders(
                ['2027-01-01', '2027-03-01'],
                [0, 0],
              );
              await assert.rejects(release(otherCompany), {
                code: 'MODULE_TRANSITION_GUARD_REFUSED',
                message,
              });
              assert.equal((await release(COMPANY)).outcome, 'succeeded');
            },
          );

          await t.test(
            'an approved move validates its own company total when record IDs match',
            async () => {
              const message = 'The allowance must cover the order lines.';
              await addValidation(
                updateOrder,
                allowance,
                operand(lineCount),
                message,
              );
              const release = await approveMatchingOrders(
                ['2027-03-01', '2027-03-01'],
                [2, 1],
                { [allowance]: '1' },
              );
              await assert.rejects(release(otherCompany), {
                code: 'MODULE_VALIDATION_REFUSED',
                message,
              });
              assert.equal((await release(COMPANY)).outcome, 'succeeded');
            },
          );

          // X30 merge ruling 1.5, T2-T4: one owner resolver for every
          // non-create effect. Every twin sits at its shadow's revision.
          const orderName = `${NS}:field.custom_validation_order_name`;
          const orderTable = `north_star_module."${physicalNameFor('table', validationOrder)}"`;
          const attempt = async (
            local: string,
            input: Record<string, unknown>,
            options: Parameters<typeof world.invoke>[2] = {},
          ) => {
            try {
              const result = await world.invoke(
                local,
                input as Parameters<typeof world.invoke>[1],
                options,
              );
              return `accepted:${String(result.outcome)}`;
            } catch (error) {
              return String((error as { code?: unknown }).code ?? error);
            }
          };
          const rowsOf = async (recordId: string) =>
            Object.fromEntries(
              (
                await pool.query<{
                  legal_entity_id: string;
                  row: Record<string, unknown>;
                }>(
                  `SELECT legal_entity_id, to_jsonb(o) AS row FROM ${orderTable} o WHERE record_id = $1`,
                  [recordId],
                )
              ).rows.map((row) => [row.legal_entity_id, row.row]),
            );
          /** One record ID in A and B; with `archivedA`, A is archived before B exists. */
          const twin = async (archivedA = false) => {
            const recordId = randomUUID();
            const make = async (companyId: string) => {
              const created = await world.invoke(
                'custom_validation_order_create',
                {
                  recordId,
                  legalEntityId: companyId,
                  values: {
                    [orderName]: 'Reused ID',
                    [approvalDate]: '2027-03-01',
                    [allowance]: '3',
                  },
                },
              );
              assert.equal(created.outcome, 'succeeded');
              return created.readBack!.revision;
            };
            const revisionA = await make(COMPANY);
            if (archivedA) {
              const archived = await world.invoke(
                'custom_validation_order_archive',
                { recordId, expectedRevision: revisionA },
              );
              assert.equal(archived.outcome, 'succeeded');
            }
            const revisionB = await make(otherCompany);
            return { recordId, revisionB };
          };

          await t.test(
            'an edit by ID reaches only the unique live row',
            async () => {
              // (i) Two live rows: neither is the target.
              const both = await twin();
              const before = await rowsOf(both.recordId);
              assert.equal(
                await attempt('custom_validation_order_update', {
                  recordId: both.recordId,
                  expectedRevision: both.revisionB,
                  patch: { [orderName]: 'Ambiguous edit' },
                }),
                'MODULE_RECORD_NOT_FOUND',
                'X30 merge unique live: an ambiguous edit was accepted',
              );
              assert.deepEqual(await rowsOf(both.recordId), before);
              // (ii) A archived, B live: B is the target.
              const shadowed = await twin(true);
              const archivedA = (await rowsOf(shadowed.recordId))[COMPANY];
              assert.equal(
                await attempt('custom_validation_order_update', {
                  recordId: shadowed.recordId,
                  expectedRevision: shadowed.revisionB,
                  patch: { [orderName]: 'Live edit' },
                }),
                'accepted:succeeded',
                'X30 merge unique live: the sole live row was not edited',
              );
              const after = await rowsOf(shadowed.recordId);
              assert.deepEqual(after[COMPANY], archivedA);
              assert.equal(
                Object.values(after[otherCompany] ?? {}).includes('Live edit'),
                true,
              );
            },
          );

          await t.test(
            'a replayed edit is not disclosed across a reused ID',
            async () => {
              const buyerId = await app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=buyer' } },
                async (view) => view.principalId,
              );
              // The buyer's own roles (which grant this record type) are
              // confined to B; its authority in A comes from one membership
              // in A that is revoked before the replay.
              const confined = await pool.query(
                `UPDATE platform.current_policy_memberships SET legal_entity_id = $4
                  WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3
                    AND revoked_at IS NULL`,
                [tenantId, environmentId, buyerId, otherCompany],
              );
              assert.ok(confined.rowCount);
              const managerGrants = await pool.query<{
                permission_id: string;
              }>(
                `SELECT DISTINCT g.permission_id
                   FROM platform.current_policy_memberships m
                   JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
                  WHERE m.tenant_id = $1 AND m.environment_id = $2 AND m.principal_id = $3
                    AND g.resource_id = $4 AND m.revoked_at IS NULL AND g.revoked_at IS NULL`,
                [tenantId, environmentId, managerId, validationOrder],
              );
              const editor = randomUUID();
              await pool.query(
                `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
                   VALUES ($1, $2, $3, 'x30-merge-replay-editor')`,
                [tenantId, environmentId, editor],
              );
              for (const { permission_id } of managerGrants.rows)
                await pool.query(
                  `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
                     VALUES ($1, $2, $3, $4, $5)`,
                  [
                    tenantId,
                    environmentId,
                    editor,
                    permission_id,
                    validationOrder,
                  ],
                );
              const membershipIn = async (legalEntity: string) => {
                const membershipId = randomUUID();
                await pool.query(
                  `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
                     VALUES ($1, $2, $3, $4, $5, $6)`,
                  [
                    tenantId,
                    environmentId,
                    membershipId,
                    buyerId,
                    editor,
                    legalEntity,
                  ],
                );
                return membershipId;
              };
              const inA = await membershipIn(COMPANY);
              const shadowed = await twin(true);
              const key = randomUUID();
              const edit = {
                recordId: shadowed.recordId,
                expectedRevision: shadowed.revisionB,
                patch: { [orderName]: 'Buyer edit' },
              };
              assert.equal(
                await attempt('custom_validation_order_update', edit, {
                  actor: 'buyer',
                  idempotencyKey: key,
                }),
                'accepted:succeeded',
              );
              await pool.query(
                `UPDATE platform.current_policy_memberships SET revoked_at = clock_timestamp()
                  WHERE tenant_id = $1 AND environment_id = $2 AND membership_id = $3`,
                [tenantId, environmentId, inA],
              );
              assert.notEqual(
                await attempt('custom_validation_order_update', edit, {
                  actor: 'buyer',
                  idempotencyKey: key,
                }),
                'accepted:succeeded',
                'X30 merge replay owners: the replay disclosed the image past another owner',
              );
            },
          );

          await t.test(
            'a move, archive or restore by ID refuses on a same-ID collision, and a pinned move validates only its own company',
            async () => {
              // (i) An unpinned archive with two rows names no target.
              const both = await twin();
              const before = await rowsOf(both.recordId);
              const archived = await attempt(
                'custom_validation_order_archive',
                {
                  recordId: both.recordId,
                  expectedRevision: both.revisionB,
                },
              );
              assert.equal(
                archived,
                'MODULE_RECORD_NOT_FOUND',
                `X30 merge non-update collision: an ambiguous archive was accepted (${archived})`,
              );
              assert.deepEqual(await rowsOf(both.recordId), before);
              // (ii) A declared move with arguments, pinned to A, where A's
              // and B's line counts differ for the allowance validation.
              const release = await approveMatchingOrders(
                ['2027-03-01', '2027-03-01'],
                [3, 1],
                { [allowance]: '1' },
              );
              const outcome = await release(COMPANY).then(
                (result) => `accepted:${String(result.outcome)}`,
                (error: unknown) =>
                  String((error as { code?: unknown }).code ?? error),
              );
              assert.equal(
                outcome,
                'accepted:succeeded',
                `X30 merge transition scope: the pinned approved move did not run (${outcome})`,
              );
            },
          );
        } finally {
          await runtimePool.end();
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
