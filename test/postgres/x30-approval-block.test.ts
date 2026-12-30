// postgres-suite: postgres-17 (estimate 833 s)
/**
 * X30-APPROVAL-BLOCK: approval as a general block on a lifecycle move and on
 * a staged change of a record type built in Customize (rulings X1-X7).
 *
 * The move needs a decision bound to the record, its stored company, the
 * operation and reviewed arguments, the release and the revision image
 * (header, lines, attachments), by a holder of the declared decider
 * permission in the RECORD's company under the effective policy rule. A
 * staged change is one immutable operation, applied only by its decision,
 * on one transaction. Each silent-harm claim has a case named in
 * test/evidence/X30-APPROVAL-BLOCK.expected-red.json.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { VALIDATION_NODE_VERSION } from '../../packages/canonical-model/src/formula-validation.js';
import { DATE_TIME_VALUE_VERSION } from '../../packages/canonical-model/src/date-time-field.js';
import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import {
  loadPinnedStorageTarget,
  withModuleRuntimeRole,
} from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { consumeMoveApproval } from '../../packages/postgres-provider/src/move-approval.js';
import {
  assertGatedWrite,
  assertRecordStateMove,
} from '../../packages/postgres-provider/src/record-state-move.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredOperationDefinition,
  type RegisteredTransitionOperationDefinition,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const expense = `${NS}:entity.custom_expense`;
const expenseName = `${NS}:field.custom_expense_name`;
const expenseReference = `${NS}:field.custom_expense_reference`;
const expenseDue = `${NS}:field.custom_expense_due`;
const expenseAmount = `${NS}:field.custom_expense_amount`;
const expenseState = `${NS}:derived_state_field.machine.custom_expense`;
const order = `${NS}:entity.custom_work_order`;
const orderLines = `${order}_lines`;
const pay = `${NS}:operation.custom_expense_action_pay`;
const voidMove = `${NS}:operation.custom_expense_action_void`;
const rush = `${NS}:operation.custom_expense_action_rush_pay`;
const rushDecider = `${NS}:permission.custom_expense_approve_rush_pay`;
const orderDue = `${NS}:field.custom_work_order_lines_due`;
const payDecider = `${NS}:permission.custom_expense_approve_pay`;
const voidDecider = `${NS}:permission.custom_expense_approve_void`;
const lineDecider = `${NS}:permission.custom_work_order_approve_line_changes`;
const REQUIRED = 'MODULE_MOVE_APPROVAL_REQUIRED';

async function outcomeOf(run: () => Promise<unknown>) {
  try {
    const result = (await run()) as { outcome?: unknown } | string;
    return typeof result === 'string'
      ? result
      : `accepted:${String(result.outcome)}`;
  } catch (error) {
    return String((error as { code?: unknown }).code ?? error);
  }
}

test(
  'a declared approval binds a decision to the record, its company, the move and its revision image (X30)',
  { timeout: 1_800_000 },
  async (t) => {
    await withEphemeralPostgres(
      'x30-approval-block',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'x30-approval-block',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        const runtimePool = new pg.Pool({
          ...connection,
          max: 6,
          user: 'north_star_runtime',
        });
        try {
          const { service } = opened;
          const world = worldOver(app.runtime, String(connection.database));
          const activate = async (patches: unknown[]) => {
            const drafted = await service.draft(
              (patches.length === 1
                ? patches[0]
                : { kind: 'changeSet', patches }) as Parameters<
                typeof service.draft
              >[0],
              'declarativeEditor',
            );
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await service.approve(drafted.patchId);
            await service.activate(drafted.patchId);
          };
          await activate([
            {
              kind: 'addRecordType',
              label: 'Expense',
              companyOwnership: 'entityOwned',
              fields: [
                { label: 'Name', type: 'text' },
                { label: 'Amount', type: 'number' },
                { label: 'Reference', type: 'text' },
              ],
            },
            {
              kind: 'addDateTimeField',
              schemaVersion: 'northstar.date-time-field/v1',
              target: { kind: 'tenantRecordType', recordTypeId: expense },
              fieldId: expenseDue,
              label: 'Due',
              required: false,
              zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
            },
            {
              kind: 'addLineTable',
              entity: expense,
              label: 'Items',
              fields: [
                { label: 'Description', type: 'text' },
                { label: 'Quantity', type: 'number' },
              ],
            },
            {
              kind: 'declareLifecycle',
              entity: expense,
              initial: 'Draft',
              states: [
                { label: 'Draft' },
                { label: 'Paid' },
                { label: 'Void' },
              ],
              transitions: [
                { label: 'Pay', from: 'Draft', to: 'Paid' },
                { label: 'Rush pay', from: 'Draft', to: 'Paid' },
                { label: 'Void', from: 'Draft', to: 'Void' },
              ],
            },
            { kind: 'requireApproval', entity: expense, action: 'Pay' },
            { kind: 'requireApproval', entity: expense, action: 'Rush pay' },
            {
              kind: 'requireApproval',
              entity: expense,
              action: 'Void',
              argumentFields: [expenseReference, expenseDue],
            },
            {
              kind: 'addRecordType',
              label: 'Work order',
              companyOwnership: 'entityOwned',
              fields: [{ label: 'Name', type: 'text' }],
            },
            {
              kind: 'addLineTable',
              entity: order,
              label: 'Lines',
              fields: [
                { label: 'Part', type: 'text' },
                { label: 'Quantity', type: 'number' },
              ],
            },
            {
              kind: 'addDateTimeField',
              schemaVersion: 'northstar.date-time-field/v1',
              target: { kind: 'tenantRecordType', recordTypeId: orderLines },
              fieldId: orderDue,
              label: 'Due',
              required: false,
              zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
            },
            {
              kind: 'declareLifecycle',
              entity: order,
              initial: 'Draft',
              states: [{ label: 'Draft' }, { label: 'Released' }],
              transitions: [
                { label: 'Release', from: 'Draft', to: 'Released' },
              ],
            },
            {
              kind: 'requireApproval',
              entity: orderLines,
              changes: true,
              whileIn: ['Released'],
            },
          ]);

          const approvals = new PostgresMoveApprovalService(runtimePool);
          const viewAs = <T>(
            actor: 'manager' | 'buyer',
            run: (view: RequestRuntimeView) => Promise<T>,
          ) =>
            app.runtime.entry.run(
              { headers: { cookie: `northstar-demo-actor=${actor}` } },
              run,
            );
          const managerView = <T>(
            run: (view: RequestRuntimeView) => Promise<T>,
          ) => viewAs('manager', run);
          const [tenantId, environmentId, managerId] = await managerView(
            async (view) => [
              view.tenantId,
              view.environmentId,
              view.principalId,
            ],
          );
          const buyerId = await viewAs(
            'buyer',
            async (view) => view.principalId,
          );
          const contextFor = (principalId: string) =>
            new AuthenticatedRequestEntryAdapter(async () => ({
              tenantId,
              environmentId,
              principalId,
            })).enter({});
          const catalog = await managerView(async (view) =>
            parsePinnedOperationCatalog(view.projections.operation.payload),
          );
          const operationOf = (local: string) =>
            catalog.find(
              (operation) =>
                operation.operationId === `${NS}:operation.${local}`,
            )!;
          /** A create's values: `given`, plus a value for every other required field. */
          const filled = (
            local: string,
            given: Record<string, string>,
          ): Record<string, string | boolean> => {
            const values: Record<string, string | boolean> = { ...given };
            for (const field of operationOf(local).inputContract!.fields)
              if (field.required && !(field.fieldId in values))
                values[field.fieldId] =
                  field.fieldKind === 'booleanFieldType'
                    ? false
                    : field.fieldKind === 'dateFieldType'
                      ? '2026-11-29'
                      : field.fieldKind === 'enumFieldType'
                        ? (field.enumOptionIds[0] ?? 'x')
                        : field.fieldKind === 'textFieldType'
                          ? 'x'
                          : '1';
            return values;
          };

          // A second company.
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
          assert.equal(company.outcome, 'succeeded', JSON.stringify(company));

          /** A principal holding `permissions` in `legalEntity` (null: all). */
          const principal = async (
            permissions: readonly [string, string][],
            legalEntity: string | null,
            principalId: string = randomUUID(),
          ) => {
            const roleId = randomUUID();
            const membershipId = randomUUID();
            await pool.query(
              `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
               VALUES ($1, $2, $3, $4)`,
              [tenantId, environmentId, roleId, `x30-${roleId.slice(0, 8)}`],
            );
            for (const [permissionId, resourceId] of permissions)
              await pool.query(
                `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
                 VALUES ($1, $2, $3, $4, $5)`,
                [tenantId, environmentId, roleId, permissionId, resourceId],
              );
            await pool.query(
              `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
               VALUES ($1, $2, $3, $4, $5, $6)`,
              [
                tenantId,
                environmentId,
                membershipId,
                principalId,
                roleId,
                legalEntity,
              ],
            );
            return { principalId, roleId, membershipId };
          };
          const deciderA = (
            await principal(
              [
                [payDecider, expense],
                [voidDecider, expense],
                [rushDecider, expense],
              ],
              COMPANY,
            )
          ).principalId;

          const createExpense = async (
            legalEntityId: string,
            amount: number,
            reference?: string,
          ) => {
            const result = await world.invoke('custom_expense_create', {
              recordId: randomUUID(),
              legalEntityId,
              values: {
                [expenseName]: `Expense ${amount}`,
                [expenseAmount]: String(amount),
                ...(reference === undefined
                  ? {}
                  : { [expenseReference]: reference }),
              },
            });
            assert.ok(result.readBack, JSON.stringify(result));
            return result.readBack;
          };
          const move = (
            record: { recordId: string; revision: number },
            operation = 'custom_expense_action_pay',
          ) =>
            outcomeOf(() =>
              world.invoke(operation, {
                recordId: record.recordId,
                expectedRevision: record.revision,
              }),
            );
          const stateOf = async (recordId: string) =>
            (await world.read('custom_expense', recordId)).values[expenseState];
          const submit = (
            record: { recordId: string; revision: number },
            operationId = pay,
            requester = managerId,
          ) =>
            managerView(async (view) =>
              approvals.request(view, await contextFor(requester), {
                operationId,
                recordId: record.recordId,
                expectedRevision: record.revision,
              }),
            );
          const decide = (
            principalId: string,
            recordId: string,
            approvalId: string,
            decision: 'APPROVED' | 'DECLINED' = 'APPROVED',
            operationId = pay,
          ) =>
            outcomeOf(() =>
              managerView(async (view) =>
                approvals.decide(view, await contextFor(principalId), {
                  operationId,
                  recordId,
                  approvalId,
                  decision,
                }),
              ),
            );

          // The buyer decides: the decider grant, and the line writes.
          const managerGrants = await pool.query<{
            permission_id: string;
            resource_id: string;
          }>(
            `SELECT DISTINCT g.permission_id, g.resource_id
                 FROM platform.current_policy_memberships m
                 JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
                WHERE m.principal_id = $1 AND g.revoked_at IS NULL AND m.revoked_at IS NULL
                  AND (g.resource_id = $2 OR g.resource_id = $3)`,
            [managerId, order, orderLines],
          );
          await principal(
            [
              ...managerGrants.rows
                .filter((row) => row.permission_id !== lineDecider)
                .map(
                  (row) =>
                    [row.permission_id, row.resource_id] as [string, string],
                ),
              [lineDecider, order],
            ],
            null,
            buyerId,
          );

          await t.test(
            'two approved moves on the same edge consume only the invoked transition',
            async () => {
              const record = await createExpense(COMPANY, 39);
              const id = await submit(record, rush);
              assert.equal(
                await decide(deciderA, record.recordId, id, 'APPROVED', rush),
                'decided',
              );
              assert.equal(
                await move(record, 'custom_expense_action_rush_pay'),
                'accepted:succeeded',
                'X30 same edge: Rush pay required the Standard pay approval',
              );
            },
          );

          await t.test(
            'staged changes bind the instant and zone reviewed before a calendar change',
            async () => {
              const calendar = (timeZone: string) =>
                seedBusinessCalendar(pool, { tenantId, timeZone });
              const header = await world.invoke('custom_work_order_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [`${NS}:field.custom_work_order_name`]: 'Calendar approval',
                },
              });
              const recordId = header.readBack!.recordId;
              const line = await world.invoke(
                'custom_work_order_lines_create',
                {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: filled('custom_work_order_lines_create', {
                    [`${NS}:field.custom_work_order_lines_part`]: 'Valve',
                    [`${NS}:field.custom_work_order_lines_quantity`]: '5',
                  }),
                  relations: {
                    [operationOf('custom_work_order_lines_create')
                      .inputContract!.relationInputs[0]!.relationId]: recordId,
                  },
                },
              );
              await world.invoke('custom_work_order_action_release', {
                recordId,
                expectedRevision: header.readBack!.revision,
              });
              const operationId = `${NS}:operation.custom_work_order_lines_update`;
              const readDue = async () =>
                (
                  await world.read(
                    'custom_work_order_lines',
                    line.readBack!.recordId,
                  )
                ).values[orderDue];
              const propose = () =>
                managerView(async (view) =>
                  approvals.proposeChange(view, await contextFor(managerId), {
                    operationId,
                    input: {
                      recordId: line.readBack!.recordId,
                      expectedRevision: line.readBack!.revision,
                      patch: {
                        [orderDue]: {
                          schemaVersion: DATE_TIME_VALUE_VERSION,
                          civil: '2027-01-12T09:00:00',
                        },
                      },
                    },
                  }),
                );
              const decider = buyerId;
              const apply = (approvalId: string) =>
                viewAs('buyer', async (view) =>
                  approvals.applyChange(
                    view,
                    await contextFor(decider),
                    { operationId, recordId, approvalId },
                    (id, input, key) =>
                      world.invoke(id.split(':operation.')[1]!, input, {
                        idempotencyKey: key,
                        actor: 'buyer',
                      }),
                  ),
                );
              await calendar('America/Toronto');
              try {
                const id = await propose();
                const reviewed = await managerView(async (view) =>
                  approvals.worklist(view, await contextFor(decider)),
                );
                const captured = reviewed.find((row) => row.approvalId === id)
                  ?.resolvedDateTimes?.[orderDue];
                await calendar('America/Edmonton');
                assert.equal(
                  (await apply(id)).outcome,
                  'stale',
                  'X30 calendar drift: applied a different instant from the proposal',
                );
                assert.equal(await readDue(), null);
                assert.equal(
                  (captured as { instant: string } | undefined)?.instant,
                  '2027-01-12T14:00:00.000Z',
                );
                assert.equal(
                  (captured as { zone: string } | undefined)?.zone,
                  'America/Toronto',
                );
                assert.equal(
                  await decide(decider, recordId, id, 'DECLINED', operationId),
                  'decided',
                );
                const replacement = await propose();
                assert.equal((await apply(replacement)).outcome, 'decided');
                // TIME-ZONE-DATA-1: 09:00 in Edmonton on 2027-01-12 is UTC-6
                // (Alberta stays on daylight time from 2026-11-01, IANA 2026c),
                // so 15:00Z; zone data 2025c gave 16:00Z.
                assert.equal(
                  ((await readDue()) as { instant: string }).instant,
                  '2027-01-12T15:00:00.000Z',
                );
              } finally {
                await calendar('America/Edmonton');
              }
            },
          );

          await t.test(
            'matching header and line IDs keep company images, pending changes, history and writes separate',
            async () => {
              const headerId = randomUUID();
              const lineId = randomUUID();
              const quantity = `${NS}:field.custom_work_order_lines_quantity`;
              const updateId = `${NS}:operation.custom_work_order_lines_update`;
              const relationId = operationOf('custom_work_order_lines_create')
                .inputContract!.relationInputs[0]!.relationId;
              for (const [company, count] of [
                [COMPANY, '5'],
                [otherCompany, '11'],
              ] as const) {
                const header = await world.invoke('custom_work_order_create', {
                  recordId: headerId,
                  legalEntityId: company,
                  values: {
                    [`${NS}:field.custom_work_order_name`]: 'Same order ID',
                  },
                });
                assert.ok(header.readBack);
                const line = await world.invoke(
                  'custom_work_order_lines_create',
                  {
                    recordId: lineId,
                    legalEntityId: company,
                    values: filled('custom_work_order_lines_create', {
                      [`${NS}:field.custom_work_order_lines_part`]:
                        company === COMPANY ? 'Valve' : 'Pump',
                      [quantity]: count,
                    }),
                    relations: { [relationId]: headerId },
                  },
                );
                assert.ok(line.readBack);
              }
              const storage = await managerView(async (view) => {
                const context = await contextFor(managerId);
                return withTrustedRequestTransaction(
                  runtimePool,
                  context,
                  (client) =>
                    loadPinnedStorageTarget(
                      client,
                      { view, context },
                      () => undefined,
                    ),
                );
              });
              const header = storage.entities.find(
                (entity) => entity.entityId === order,
              )!;
              const line = storage.entities.find(
                (entity) => entity.entityId === orderLines,
              )!;
              const release = operationOf(
                'custom_work_order_action_release',
              ).effect;
              assert.equal(release.kind, 'transitionStateEffect');
              const stateField = header.columns.find(
                (column) => column.canonicalFieldId === release.stateFieldId,
              )!.physicalName;
              const quantityColumn = line.columns.find(
                (column) => column.canonicalFieldId === quantity,
              )!.physicalName;
              // Put both headers in the gated state before proposing.
              const released = await pool.query(
                `UPDATE north_star_module."${header.physicalTableName}" SET "${stateField}" = $2 WHERE record_id = $1`,
                [headerId, release.toStateId],
              );
              assert.equal(released.rowCount, 2);
              const propose = (companyId: string, count: string) =>
                managerView(async (view) =>
                  approvals.proposeChange(view, await contextFor(managerId), {
                    operationId: updateId,
                    companyId,
                    input: {
                      recordId: lineId,
                      expectedRevision: 1,
                      patch: { [quantity]: count },
                    },
                  }),
                );
              const first = await propose(COMPANY, '8');
              // An authorized change in B must not stale A's proposal.
              await pool.query(
                `UPDATE north_star_module."${line.physicalTableName}" SET "${quantityColumn}" = $3 WHERE record_id = $1 AND legal_entity_id = $2`,
                [lineId, otherCompany, '12'],
              );
              const second = await propose(otherCompany, '15').catch(
                (error: unknown) => {
                  assert.fail(
                    `X30 company pending: both orders need independent pending proposals (${String(error)})`,
                  );
                },
              );
              const manager = buyerId;
              const history = await managerView(async (view) =>
                approvals.worklist(view, await contextFor(manager), {
                  entityId: order,
                  recordId: headerId,
                  companyId: COMPANY,
                }),
              );
              assert.deepEqual(
                history.map((row) => row.approvalId),
                [first],
                'X30 company history: A displayed B’s amendment',
              );
              assert.ok(second !== first);
              const apply = await viewAs('buyer', async (view) =>
                approvals.applyChange(
                  view,
                  await contextFor(manager),
                  {
                    operationId: updateId,
                    recordId: headerId,
                    companyId: COMPANY,
                    approvalId: first,
                  },
                  (id, input, key) =>
                    world.invoke(id.split(':operation.')[1]!, input, {
                      idempotencyKey: key,
                      actor: 'buyer',
                    }),
                ),
              ).catch((error: unknown) => {
                assert.fail(
                  `X30 company write: applying A’s amendment failed (${String(error)})`,
                );
              });
              assert.equal(
                apply.outcome,
                'decided',
                'X30 company image: B’s line changed A’s reviewed image',
              );
              const rows = await pool.query<{
                legal_entity_id: string;
                quantity: string;
              }>(
                `SELECT legal_entity_id, "${quantityColumn}"::text AS quantity FROM north_star_module."${line.physicalTableName}" WHERE record_id = $1`,
                [lineId],
              );
              assert.deepEqual(
                Object.fromEntries(
                  rows.rows.map((row) => [
                    row.legal_entity_id,
                    Number(row.quantity),
                  ]),
                ),
                { [COMPANY]: 8, [otherCompany]: 12 },
                'X30 company write: applying A’s amendment changed B’s quantity',
              );
            },
          );

          // X30 merge ruling 1.5, T1: the staged company is a selector the
          // resolver honours; without it an archived A leaves B as the only
          // live row and B's header is outside the gated states.
          await t.test(
            'an approved change applies only to the company it was staged in',
            async () => {
              const quantity = `${NS}:field.custom_work_order_lines_quantity`;
              const updateId = `${NS}:operation.custom_work_order_lines_update`;
              const relationId = operationOf('custom_work_order_lines_create')
                .inputContract!.relationInputs[0]!.relationId;
              const storage = await managerView(async (view) => {
                const context = await contextFor(managerId);
                return withTrustedRequestTransaction(
                  runtimePool,
                  context,
                  (client) =>
                    loadPinnedStorageTarget(
                      client,
                      { view, context },
                      () => undefined,
                    ),
                );
              });
              const header = storage.entities.find(
                (entity) => entity.entityId === order,
              )!;
              const line = storage.entities.find(
                (entity) => entity.entityId === orderLines,
              )!;
              const release = operationOf(
                'custom_work_order_action_release',
              ).effect;
              assert.equal(release.kind, 'transitionStateEffect');
              const stateField = header.columns.find(
                (column) => column.canonicalFieldId === release.stateFieldId,
              )!.physicalName;
              const quantityColumn = line.columns.find(
                (column) => column.canonicalFieldId === quantity,
              )!.physicalName;
              const lineTable = `north_star_module."${line.physicalTableName}"`;
              const twins = async () => {
                const headerId = randomUUID();
                const lineId = randomUUID();
                for (const [company, part] of [
                  [COMPANY, 'Valve'],
                  [otherCompany, 'Pump'],
                ] as const) {
                  const created = await world.invoke(
                    'custom_work_order_create',
                    {
                      recordId: headerId,
                      legalEntityId: company,
                      values: {
                        [`${NS}:field.custom_work_order_name`]: 'Staged pin',
                      },
                    },
                  );
                  assert.ok(created.readBack, JSON.stringify(created));
                  const made = await world.invoke(
                    'custom_work_order_lines_create',
                    {
                      recordId: lineId,
                      legalEntityId: company,
                      values: filled('custom_work_order_lines_create', {
                        [`${NS}:field.custom_work_order_lines_part`]: part,
                        [quantity]: '5',
                      }),
                      relations: { [relationId]: headerId },
                    },
                  );
                  assert.ok(made.readBack, JSON.stringify(made));
                }
                // Only A's header is in the gated state; B's stays outside.
                const released = await pool.query(
                  `UPDATE north_star_module."${header.physicalTableName}" SET "${stateField}" = $3 WHERE record_id = $1 AND legal_entity_id = $2`,
                  [headerId, COMPANY, release.toStateId],
                );
                assert.equal(released.rowCount, 1);
                return { headerId, lineId };
              };
              const rowOf = async (lineId: string, company: string) =>
                (
                  await pool.query<{ row: Record<string, unknown> }>(
                    `SELECT to_jsonb(l) AS row FROM ${lineTable} l WHERE record_id = $1 AND legal_entity_id = $2`,
                    [lineId, company],
                  )
                ).rows[0]?.row;
              const stage = (lineId: string) =>
                managerView(async (view) =>
                  approvals.proposeChange(view, await contextFor(managerId), {
                    operationId: updateId,
                    companyId: COMPANY,
                    input: {
                      recordId: lineId,
                      expectedRevision: 1,
                      patch: { [quantity]: '8' },
                    },
                  }),
                );
              // The buyer decides in every company (no company on its role).
              const apply = (headerId: string, approvalId: string) =>
                outcomeOf(async () =>
                  viewAs('buyer', async (view) => {
                    const applied = await approvals.applyChange(
                      view,
                      await contextFor(buyerId),
                      {
                        operationId: updateId,
                        recordId: headerId,
                        companyId: COMPANY,
                        approvalId,
                      },
                      (id, input, key) =>
                        world.invoke(id.split(':operation.')[1]!, input, {
                          idempotencyKey: key,
                          actor: 'buyer',
                        }),
                    );
                    return applied.outcome;
                  }),
                );

              // (ii) A archived after staging, B live at the same revision:
              // the staged change refuses and B is untouched.
              const gone = await twins();
              const staged = await stage(gone.lineId);
              const archived = await pool.query(
                `UPDATE ${lineTable} SET "${line.archive.archivedAtColumn}" = clock_timestamp() WHERE record_id = $1 AND legal_entity_id = $2`,
                [gone.lineId, COMPANY],
              );
              assert.equal(archived.rowCount, 1);
              const goneB = await rowOf(gone.lineId, otherCompany);
              assert.equal(goneB?.revision, 1);
              const outcome = await apply(gone.headerId, staged);
              assert.deepEqual(
                await rowOf(gone.lineId, otherCompany),
                goneB,
                'X30 merge staged pin: another company’s record took the staged change',
              );
              assert.notEqual(
                outcome,
                'decided',
                'X30 merge staged pin: a change staged on an archived row was applied',
              );

              // (i) Both live: A carries the change, B is untouched.
              const live = await twins();
              const liveB = await rowOf(live.lineId, otherCompany);
              assert.equal(
                await apply(live.headerId, await stage(live.lineId)),
                'decided',
                'X30 merge staged pin: the change staged in A did not apply to A',
              );
              assert.equal(
                Number((await rowOf(live.lineId, COMPANY))?.[quantityColumn]),
                8,
              );
              assert.deepEqual(
                await rowOf(live.lineId, otherCompany),
                liveB,
                'X30 merge staged pin: another company’s record took the staged change',
              );
            },
          );

          await t.test(
            'refused without a decision; nothing is written',
            async () => {
              const record = await createExpense(COMPANY, 40);
              assert.equal(await move(record), REQUIRED);
              const pending = await submit(record);
              assert.equal(
                await move(record),
                REQUIRED,
                'a pending request is no decision',
              );
              assert.equal(
                await decide(deciderA, record.recordId, pending, 'DECLINED'),
                'decided',
              );
              assert.equal(
                await move(record),
                REQUIRED,
                'a declined request is no decision',
              );
              assert.notEqual(
                await stateOf(record.recordId),
                `${NS}:state.custom_expense_paid`,
              );
            },
          );

          await t.test(
            'allowed with a decision, once; the requester cannot decide',
            async () => {
              const record = await createExpense(COMPANY, 50);
              const approval = await submit(record);
              assert.equal(
                await decide(managerId, record.recordId, approval),
                'selfRefused',
                'X30 self-approval: the requester decided their own request',
              );
              assert.equal(
                await decide(deciderA, record.recordId, approval),
                'decided',
              );
              assert.equal(await move(record), 'accepted:succeeded');
              assert.equal(
                await stateOf(record.recordId),
                `${NS}:state.custom_expense_paid`,
              );
              const row = await pool.query(
                'SELECT status, decided_by, requested_by, legal_entity_id FROM platform.record_move_approvals WHERE approval_id = $1',
                [approval],
              );
              assert.deepEqual(row.rows[0], {
                status: 'CONSUMED',
                decided_by: deciderA,
                requested_by: managerId,
                legal_entity_id: COMPANY,
              });
              // Only from the move's from-state (X10): the record is Paid now.
              const paid = await world.read('custom_expense', record.recordId);
              assert.equal(
                await outcomeOf(() => submit(paid)),
                'MODULE_OPERATION_PRECONDITION_REFUSED',
              );
            },
          );

          await t.test(
            'a move writes only its reviewed arguments (X19)',
            async () => {
              const record = await createExpense(COMPANY, 41);
              const args = { [expenseReference]: 'Reviewed reference' };
              const input = {
                recordId: record.recordId,
                expectedRevision: record.revision,
              };
              const approvalId = await managerView(async (view) =>
                approvals.request(view, await contextFor(managerId), {
                  ...input,
                  operationId: voidMove,
                  arguments: args,
                }),
              );
              const select = {
                recordId: record.recordId,
                approvalId,
                operationId: voidMove,
              };
              const review = await managerView(async (view) =>
                approvals.review(view, await contextFor(deciderA), select),
              );
              assert.deepEqual(review?.input, args);
              const changed = { [expenseReference]: 'Substitution' };
              const decideWith = (args: Record<string, string>) =>
                managerView(async (view) =>
                  approvals.decide(view, await contextFor(deciderA), {
                    ...select,
                    decision: 'APPROVED',
                    arguments: args,
                  }),
                );
              assert.equal(await decideWith(changed), 'stale');
              assert.equal(await decideWith(args), 'decided');
              const idempotencyKey = randomUUID();
              const place = (args: Record<string, string>) =>
                world.invoke(
                  'custom_expense_action_void',
                  {
                    ...input,
                    arguments: args,
                  },
                  { idempotencyKey },
                );
              assert.equal(
                await outcomeOf(() => place(changed)),
                REQUIRED,
                'X19 consumed different move arguments',
              );
              const placed = await place(args);
              assert.equal(
                placed.readBack?.values[expenseReference],
                args[expenseReference],
              );
              assert.equal(placed.readBack?.revision, record.revision + 1);
              assert.deepEqual(
                await place(args),
                placed,
                'ADR-0050 exact retry must return the original receipt',
              );
              assert.equal(
                await outcomeOf(() => place(changed)),
                'SEMANTIC_OPERATION_IDEMPOTENCY_CONFLICT',
                'ADR-0050 replay accepted changed arguments',
              );
            },
          );

          await t.test(
            'move replay distinguishes an omitted field from explicit null (ADR-0050)',
            async () => {
              const record = await createExpense(COMPANY, 43);
              const approval = await submit(record, voidMove);
              assert.equal(
                await decide(
                  deciderA,
                  record.recordId,
                  approval,
                  'APPROVED',
                  voidMove,
                ),
                'decided',
              );
              const input = {
                recordId: record.recordId,
                expectedRevision: record.revision,
              };
              const idempotencyKey = randomUUID();
              const receipt = await world.invoke(
                'custom_expense_action_void',
                input,
                { idempotencyKey },
              );
              assert.equal(receipt.outcome, 'succeeded');
              assert.equal(
                await outcomeOf(() =>
                  world.invoke(
                    'custom_expense_action_void',
                    {
                      ...input,
                      arguments: { [expenseReference]: null },
                    },
                    { idempotencyKey },
                  ),
                ),
                'SEMANTIC_OPERATION_IDEMPOTENCY_CONFLICT',
                'ADR-0050 replay equated an omitted field with explicit null',
              );
              assert.equal(
                await outcomeOf(() =>
                  world.invoke('custom_expense_action_void', input, {
                    idempotencyKey,
                    actor: 'buyer',
                  }),
                ),
                'SEMANTIC_OPERATION_IDEMPOTENCY_CONFLICT',
                'ADR-0050 replay returned another principal’s receipt',
              );
            },
          );

          await t.test(
            'an approval binds a resolved date and time to its business calendar (ADR-0050)',
            async () => {
              const calendar = (timeZone: string) =>
                seedBusinessCalendar(pool, { tenantId, timeZone });
              await calendar('America/Edmonton');
              const record = await createExpense(COMPANY, 42);
              const input = {
                recordId: record.recordId,
                expectedRevision: record.revision,
                arguments: {
                  [expenseDue]: {
                    schemaVersion: DATE_TIME_VALUE_VERSION,
                    civil: '2026-12-01T10:00:00',
                  },
                },
              };
              const submit = () =>
                managerView(async (view) =>
                  approvals.request(view, await contextFor(managerId), {
                    ...input,
                    operationId: voidMove,
                  }),
                );
              const decide = (approvalId: string) =>
                managerView(async (view) =>
                  approvals.decide(view, await contextFor(deciderA), {
                    ...input,
                    approvalId,
                    operationId: voidMove,
                    decision: 'APPROVED',
                  }),
                );
              const execute = () =>
                world.invoke('custom_expense_action_void', input);
              const original = await submit();
              assert.equal(await decide(original), 'decided');
              await calendar('America/Toronto');
              try {
                assert.equal(
                  await outcomeOf(execute),
                  REQUIRED,
                  'ADR-0050 consumed a decision after the resolved date and time changed',
                );
                assert.equal(
                  (await world.read('custom_expense', record.recordId))
                    .revision,
                  record.revision,
                );
                const fresh = await submit();
                assert.equal(await decide(fresh), 'decided');
                const result = await execute();
                assert.equal(result.readBack?.revision, record.revision + 1);
                assert.equal(
                  (result.readBack?.values[expenseDue] as { zone: string })
                    .zone,
                  'America/Toronto',
                );
                const decisions = await pool.query<{
                  approval_id: string;
                  status: string;
                }>(
                  'SELECT approval_id, status FROM platform.record_move_approvals WHERE approval_id = ANY($1::uuid[])',
                  [[original, fresh]],
                );
                assert.deepEqual(
                  Object.fromEntries(
                    decisions.rows.map(({ approval_id, status }) => [
                      approval_id,
                      status,
                    ]),
                  ),
                  { [original]: 'APPROVED', [fresh]: 'CONSUMED' },
                );
              } finally {
                await calendar('America/Edmonton');
              }
            },
          );

          await t.test('an edit after the decision voids it', async () => {
            const record = await createExpense(COMPANY, 60);
            const approval = await submit(record);
            assert.equal(
              await decide(deciderA, record.recordId, approval),
              'decided',
            );
            const edited = await world.invoke('custom_expense_update', {
              recordId: record.recordId,
              expectedRevision: record.revision,
              patch: { [expenseAmount]: '6000' },
            });
            assert.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
            assert.equal(
              await move({
                recordId: record.recordId,
                revision: edited.readBack!.revision,
              }),
              REQUIRED,
              'X30 reuse: an approval survived an edit of the record',
            );
            // A request made before the edit cannot be decided after it.
            const second = await createExpense(COMPANY, 70);
            const stale = await submit(second);
            const changed = await world.invoke('custom_expense_update', {
              recordId: second.recordId,
              expectedRevision: second.revision,
              patch: { [expenseAmount]: '7000' },
            });
            assert.equal(changed.outcome, 'succeeded', JSON.stringify(changed));
            assert.equal(
              await decide(deciderA, second.recordId, stale),
              'stale',
            );
            // A stale request can be declined, which clears it.
            assert.equal(
              await decide(deciderA, second.recordId, stale, 'DECLINED'),
              'decided',
            );
          });

          await t.test(
            'a line added after the decision voids it (the image covers lines)',
            async () => {
              const record = await createExpense(COMPANY, 65);
              const approval = await submit(record);
              assert.equal(
                await decide(deciderA, record.recordId, approval),
                'decided',
              );
              const lineCreate = operationOf('custom_expense_lines_create');
              const relationId =
                lineCreate.inputContract!.relationInputs[0]!.relationId;
              const line = await world.invoke('custom_expense_lines_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: filled('custom_expense_lines_create', {
                  [`${NS}:field.custom_expense_lines_description`]: 'Taxi',
                  [`${NS}:field.custom_expense_lines_quantity`]: '1',
                }),
                relations: { [relationId]: record.recordId },
              });
              assert.equal(line.outcome, 'succeeded', JSON.stringify(line));
              assert.equal(
                await move(record),
                REQUIRED,
                'X30 reuse: an approval survived a new line',
              );
            },
          );

          await t.test(
            'a decider from another company is refused, as an unknown request',
            async () => {
              const record = await createExpense(otherCompany, 80);
              const approval = await submit(record);
              const foreign = await decide(deciderA, record.recordId, approval);
              const unknown = await decide(
                deciderA,
                record.recordId,
                randomUUID(),
              );
              assert.equal(
                foreign,
                'notDecidable',
                'X30 cross-company: a decider in A decided B',
              );
              assert.equal(
                unknown,
                foreign,
                'a foreign request answers as an unknown one',
              );
              assert.equal(await move(record), REQUIRED);
            },
          );

          await t.test(
            'a forged approval of another company never moves the record (X1)',
            async () => {
              // A request of a B record, then a forged APPROVED row naming
              // company A, whose decider holds the grant in A only.
              const record = await createExpense(otherCompany, 85);
              const approval = await submit(record);
              await pool.query(
                `UPDATE platform.record_move_approvals
                  SET status = 'DECLINED', decided_by = $2, decided_at = clock_timestamp()
                WHERE approval_id = $1`,
                [approval, deciderA],
              );
              await pool.query(
                `INSERT INTO platform.record_move_approvals
                 SELECT tenant_id, environment_id, gen_random_uuid(), approval_kind, record_type,
                        record_id, $2::uuid, operation_id, transition_id, target_type, target_id,
                        target_digest, staged_input, arguments_digest, release_id, pointer_fence,
                        decider_permission_id, decider_resource_id, requester_may_decide,
                        image_digest, requested_by, requested_at, 'APPROVED', $3::uuid,
                        clock_timestamp(), NULL, NULL
                   FROM platform.record_move_approvals WHERE approval_id = $1`,
                [approval, COMPANY, deciderA],
              );
              assert.equal(
                await move(record),
                REQUIRED,
                'X30 cross-company consume: an approval of company A moved a company B record',
              );
            },
          );

          await t.test(
            'a decision on one move never moves another (X2)',
            async () => {
              const record = await createExpense(COMPANY, 90);
              const approval = await submit(record);
              assert.equal(
                await decide(deciderA, record.recordId, approval),
                'decided',
              );
              assert.equal(
                await move(record, 'custom_expense_action_void'),
                REQUIRED,
                'X30 transition reuse: a Pay approval moved the record by Void',
              );
              // The decider says what they reviewed: a Void decision on a Pay
              // request is stale.
              const other = await createExpense(COMPANY, 95);
              const payRequest = await submit(other);
              assert.equal(
                await decide(
                  deciderA,
                  other.recordId,
                  payRequest,
                  'APPROVED',
                  voidMove,
                ),
                'stale',
              );
              assert.equal(await move(record), 'accepted:succeeded');
            },
          );

          await t.test(
            'a revoked decider or one who lost the company consumes nothing; a replacement decision moves it (X3)',
            async () => {
              const revoked = await principal([[payDecider, expense]], COMPANY);
              const record = await createExpense(COMPANY, 100);
              const approval = await submit(record);
              assert.equal(
                await decide(revoked.principalId, record.recordId, approval),
                'decided',
              );
              await pool.query(
                `UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
                  WHERE role_id = $1`,
                [revoked.roleId],
              );
              assert.equal(
                await move(record),
                REQUIRED,
                'X30 revoked decider: an approval moved after its decider lost the grant',
              );
              // A replacement decision, the record unedited.
              const replacement = await principal(
                [[payDecider, expense]],
                COMPANY,
              );
              assert.equal(
                await decide(
                  replacement.principalId,
                  record.recordId,
                  approval,
                ),
                'decided',
              );
              assert.equal(await move(record), 'accepted:succeeded');
              // A decider whose company moved from A to B.
              const moved = await principal([[payDecider, expense]], COMPANY);
              const second = await createExpense(COMPANY, 110);
              const secondApproval = await submit(second);
              assert.equal(
                await decide(
                  moved.principalId,
                  second.recordId,
                  secondApproval,
                ),
                'decided',
              );
              await pool.query(
                `UPDATE platform.current_policy_memberships SET revoked_at = clock_timestamp()
                  WHERE membership_id = $1`,
                [moved.membershipId],
              );
              await principal(
                [[payDecider, expense]],
                otherCompany,
                moved.principalId,
              );
              assert.equal(
                await move(second),
                REQUIRED,
                'X30 revoked decider: an approval moved after its decider lost the company',
              );
            },
          );

          await t.test(
            'authority is decided before any other answer about the record (X3)',
            async () => {
              const requesterA = (
                await principal(
                  [[`${NS}:permission.custom_expense_action_pay`, expense]],
                  COMPANY,
                )
              ).principalId;
              const foreign = await createExpense(otherCompany, 120);
              const ask = (recordId: string, expectedRevision: number) =>
                managerView(async (view) =>
                  approvals
                    .request(view, await contextFor(requesterA), {
                      operationId: pay,
                      recordId,
                      expectedRevision,
                    })
                    .catch(
                      (error: Error & { code?: string }) =>
                        `${error.code}|${error.message}`,
                    ),
                );
              const wrongRevision = await ask(
                foreign.recordId,
                foreign.revision + 5,
              );
              const missing = await ask(randomUUID(), 1);
              assert.equal(
                wrongRevision,
                'MODULE_RECORD_NOT_FOUND|module record was not found',
                `X30 authority first: a foreign record was answered past authority (${String(wrongRevision)})`,
              );
              assert.equal(
                wrongRevision,
                missing,
                'a foreign record answers as a missing one',
              );
              // The same SQL authority answers a proposed change: a requester
              // scoped to A naming another company's line learns nothing.
              const lineRequester = (
                await principal(
                  [
                    [
                      `${NS}:permission.custom_work_order_lines_update`,
                      orderLines,
                    ],
                    [
                      `${NS}:permission.custom_work_order_lines_read`,
                      orderLines,
                    ],
                  ],
                  COMPANY,
                )
              ).principalId;
              const foreignOrder = await world.invoke(
                'custom_work_order_create',
                {
                  recordId: randomUUID(),
                  legalEntityId: otherCompany,
                  values: {
                    [`${NS}:field.custom_work_order_name`]: 'Foreign order',
                  },
                },
              );
              assert.ok(foreignOrder.readBack, JSON.stringify(foreignOrder));
              const foreignLine = await world.invoke(
                'custom_work_order_lines_create',
                {
                  recordId: randomUUID(),
                  legalEntityId: otherCompany,
                  values: filled('custom_work_order_lines_create', {
                    [`${NS}:field.custom_work_order_lines_part`]: 'Valve',
                    [`${NS}:field.custom_work_order_lines_quantity`]: '5',
                  }),
                  relations: {
                    [operationOf('custom_work_order_lines_create')
                      .inputContract!.relationInputs[0]!.relationId]:
                      foreignOrder.readBack!.recordId,
                  },
                },
              );
              assert.ok(foreignLine.readBack, JSON.stringify(foreignLine));
              const proposed = await managerView(async (view) =>
                approvals
                  .proposeChange(view, await contextFor(lineRequester), {
                    operationId: `${NS}:operation.custom_work_order_lines_update`,
                    companyId: otherCompany,
                    input: {
                      recordId: foreignLine.readBack!.recordId,
                      expectedRevision: foreignLine.readBack!.revision,
                      patch: {
                        [`${NS}:field.custom_work_order_lines_quantity`]: '9',
                      },
                    },
                  })
                  .catch((error: Error & { code?: string }) =>
                    String(error.code),
                  ),
              );
              assert.equal(
                proposed,
                'MODULE_RECORD_NOT_FOUND',
                `X30 authority first: a foreign line change was answered past authority (${proposed})`,
              );
            },
          );

          await t.test(
            'a staged line change is applied only by its decision, once, on one transaction (X6)',
            async () => {
              const header = await world.invoke('custom_work_order_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: { [`${NS}:field.custom_work_order_name`]: 'WO-1' },
              });
              assert.ok(header.readBack, JSON.stringify(header));
              const lineCreate = operationOf('custom_work_order_lines_create');
              const relationId =
                lineCreate.inputContract!.relationInputs[0]!.relationId;
              const quantity = `${NS}:field.custom_work_order_lines_quantity`;
              const line = await world.invoke(
                'custom_work_order_lines_create',
                {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: filled('custom_work_order_lines_create', {
                    [`${NS}:field.custom_work_order_lines_part`]: 'Valve',
                    [quantity]: '5',
                  }),
                  relations: { [relationId]: header.readBack!.recordId },
                },
              );
              assert.ok(line.readBack, JSON.stringify(line));
              const lineId = line.readBack!.recordId;
              const readLine = () =>
                world.read('custom_work_order_lines', lineId);
              const edit = async (value: string) =>
                outcomeOf(async () =>
                  world.invoke('custom_work_order_lines_update', {
                    recordId: lineId,
                    expectedRevision: (await readLine()).revision,
                    patch: { [quantity]: value },
                  }),
                );
              // In Draft the change is direct.
              assert.equal(await edit('6'), 'accepted:succeeded');
              const released = await world.invoke(
                'custom_work_order_action_release',
                {
                  recordId: header.readBack!.recordId,
                  expectedRevision: header.readBack!.revision,
                },
              );
              assert.equal(
                released.outcome,
                'succeeded',
                JSON.stringify(released),
              );
              assert.equal(await edit('7'), 'MODULE_CHANGE_APPROVAL_REQUIRED');
              const updateId = `${NS}:operation.custom_work_order_lines_update`;
              const propose = async (value: string) =>
                managerView(async (view) =>
                  approvals.proposeChange(view, await contextFor(managerId), {
                    operationId: updateId,
                    input: {
                      recordId: lineId,
                      expectedRevision: (await readLine()).revision,
                      patch: { [quantity]: value },
                    },
                  }),
                );
              const proposal = await propose('7');
              assert.equal(
                await outcomeOf(() => propose('8')),
                'MODULE_CHANGE_APPROVAL_ALREADY_PENDING',
                'one pending proposal per record',
              );
              const apply = (
                approvalId: string,
                actor: 'manager' | 'buyer' = 'buyer',
              ) =>
                viewAs(actor, async (view) =>
                  approvals.applyChange(
                    view,
                    await contextFor(view.principalId),
                    {
                      operationId: updateId,
                      recordId: header.readBack!.recordId,
                      approvalId,
                      reason: 'Supplier confirmed',
                    },
                    (operationId, input, idempotencyKey) =>
                      app.runtime.operationGateway.invoke(
                        view,
                        {
                          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                          operationId,
                          input: input as never,
                          idempotencyKey,
                          confirmationGrant: null,
                        },
                        app.runtime.operationMediation.issueInvocation(
                          view,
                          'UI',
                        ),
                      ),
                  ),
                );
              assert.equal(
                (await apply(proposal, 'manager')).outcome,
                'selfRefused',
                'X30 self-approval: the proposer applied their own change',
              );
              const applied = await apply(proposal);
              assert.equal(applied.outcome, 'decided', JSON.stringify(applied));
              assert.equal((await readLine()).values[quantity], '7');
              const row = await pool.query(
                'SELECT status, decided_by, decision_reason FROM platform.record_move_approvals WHERE approval_id = $1',
                [proposal],
              );
              assert.deepEqual(row.rows[0], {
                status: 'CONSUMED',
                decided_by: buyerId,
                decision_reason: 'Supplier confirmed',
              });
              // A replay answers with the same trust receipt.
              const replay = await apply(proposal);
              assert.deepEqual(
                (replay.result as { trust: unknown } | undefined)?.trust,
                (applied.result as { trust: unknown }).trust,
              );
              // Stale: the header changed after the proposal (another writer
              // of a released header: here its stored row, written directly).
              const stale = await propose('9');
              const headerTable = (
                await pool.query<{ table_name: string }>(
                  `SELECT c.relname AS table_name FROM pg_class c
                     JOIN pg_namespace n ON n.oid = c.relnamespace
                    WHERE n.nspname = 'north_star_module' AND c.relkind = 'r'
                      AND c.relname NOT LIKE '%lines%'
                      AND EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'record_id')
                      AND EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'revision')
                    ORDER BY c.relname`,
                )
              ).rows.map((row) => row.table_name);
              let bumped = 0;
              for (const table of headerTable)
                bumped +=
                  (
                    await pool.query(
                      `UPDATE north_star_module."${table}" SET revision = revision + 1 WHERE record_id = $1`,
                      [header.readBack!.recordId],
                    )
                  ).rowCount ?? 0;
              assert.equal(bumped, 1);
              assert.equal(
                (await apply(stale)).outcome,
                'stale',
                'X30 stale change: a proposal applied over a newer header',
              );
              assert.equal(
                (await readLine()).values[quantity],
                '7',
                'X30 stale change: the line changed',
              );
              // A stale proposal is declined to clear it; then a new one.
              assert.equal(
                await outcomeOf(() =>
                  viewAs('buyer', async (view) =>
                    approvals.decide(view, await contextFor(buyerId), {
                      operationId: updateId,
                      recordId: header.readBack!.recordId,
                      approvalId: stale,
                      decision: 'DECLINED',
                    }),
                  ),
                ),
                'decided',
              );
              const fresh = await propose('10');
              assert.equal((await apply(fresh)).outcome, 'decided');
              assert.equal((await readLine()).values[quantity], '10');
            },
          );

          await t.test(
            'line writers and the move serialize on the header: no stale image, no deadlock (X4)',
            async () => {
              const tables = await pool.query<{ table_name: string }>(
                `SELECT table_name FROM information_schema.tables
                WHERE table_schema = 'north_star_module' ORDER BY table_name`,
              );
              const tableFor = async (recordId: string) => {
                for (const { table_name } of tables.rows) {
                  const found = await pool
                    .query(
                      `SELECT 1 FROM north_star_module."${table_name}" WHERE record_id = $1`,
                      [recordId],
                    )
                    .catch(() => ({ rowCount: 0 }));
                  if (found.rowCount) return table_name;
                }
                throw new Error(`no table holds ${recordId}`);
              };
              const lineCreate = operationOf('custom_expense_lines_create');
              const relationId =
                lineCreate.inputContract!.relationInputs[0]!.relationId;
              const description = `${NS}:field.custom_expense_lines_description`;
              const approvedWithLine = async (amount: number) => {
                const record = await createExpense(COMPANY, amount);
                const line = await world.invoke('custom_expense_lines_create', {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: filled('custom_expense_lines_create', {
                    [description]: 'Hotel',
                    [`${NS}:field.custom_expense_lines_quantity`]: '2',
                  }),
                  relations: { [relationId]: record.recordId },
                });
                assert.ok(line.readBack, JSON.stringify(line));
                const approval = await submit(record);
                assert.equal(
                  await decide(deciderA, record.recordId, approval),
                  'decided',
                );
                return { record, lineId: line.readBack!.recordId };
              };
              const first = await approvedWithLine(130);
              const headerTable = await tableFor(first.record.recordId);
              const lineTable = await tableFor(first.lineId);
              const waitForLockWait = async (pid: number) => {
                for (let attempt = 0; attempt < 200; attempt += 1) {
                  const waiting = await pool.query(
                    `SELECT 1 FROM pg_stat_activity
                    WHERE wait_event_type = 'Lock' AND pid <> $1 AND datname = current_database()`,
                    [pid],
                  );
                  if (waiting.rowCount) return;
                  await new Promise((resolve) => setTimeout(resolve, 50));
                }
                throw new Error('the other writer never waited on the lock');
              };
              // A line writer mid-write (its own row, then the header FOR SHARE,
              // as the generic writer does), against the move: the move waits,
              // then sees the committed line and refuses.
              for (const write of ['edit', 'insert', 'archive'] as const) {
                const { record, lineId } =
                  write === 'edit' ? first : await approvedWithLine(140);
                const writer = await pool.connect();
                try {
                  await writer.query('BEGIN');
                  const pid = (
                    await writer.query<{ pid: number }>(
                      'SELECT pg_backend_pid() AS pid',
                    )
                  ).rows[0]!.pid;
                  await writer.query(
                    `SELECT 1 FROM north_star_module."${lineTable}" WHERE record_id = $1 FOR UPDATE`,
                    [lineId],
                  );
                  await writer.query(
                    `SELECT 1 FROM north_star_module."${headerTable}" WHERE record_id = $1 FOR SHARE`,
                    [record.recordId],
                  );
                  if (write === 'edit')
                    await writer.query(
                      `UPDATE north_star_module."${lineTable}" SET revision = revision + 1 WHERE record_id = $1`,
                      [lineId],
                    );
                  else if (write === 'archive')
                    await writer.query(
                      `UPDATE north_star_module."${lineTable}" SET archived_at = clock_timestamp() WHERE record_id = $1`,
                      [lineId],
                    );
                  else {
                    const columns = (
                      await writer.query<{ column_name: string }>(
                        `SELECT column_name FROM information_schema.columns
                          WHERE table_schema = 'north_star_module' AND table_name = $1
                            AND is_generated = 'NEVER' AND column_name <> 'record_id'
                          ORDER BY ordinal_position`,
                        [lineTable],
                      )
                    ).rows.map((row) => `"${row.column_name}"`);
                    await writer.query(
                      `INSERT INTO north_star_module."${lineTable}" (record_id, ${columns.join(', ')})
                       SELECT gen_random_uuid(), ${columns.join(', ')}
                         FROM north_star_module."${lineTable}" WHERE record_id = $1`,
                      [lineId],
                    );
                  }
                  const moving = move(record);
                  await waitForLockWait(pid);
                  await writer.query('COMMIT');
                  assert.equal(
                    await moving,
                    REQUIRED,
                    `X30 lock protocol: the move accepted a stale image after a line ${write}`,
                  );
                } finally {
                  writer.release();
                }
              }
              // The reverse: a move holding the header; a generic line edit
              // waits for it (it takes the header after its own row).
              const held = await approvedWithLine(150);
              const mover = await pool.connect();
              try {
                await mover.query('BEGIN');
                const pid = (
                  await mover.query<{ pid: number }>(
                    'SELECT pg_backend_pid() AS pid',
                  )
                ).rows[0]!.pid;
                await mover.query(
                  `SELECT 1 FROM north_star_module."${headerTable}" WHERE record_id = $1 FOR UPDATE`,
                  [held.record.recordId],
                );
                const editing = outcomeOf(async () =>
                  world.invoke(`custom_expense_lines_update`, {
                    recordId: held.lineId,
                    expectedRevision: (
                      await world.read('custom_expense_lines', held.lineId)
                    ).revision,
                    patch: { [description]: 'Hotel, two nights' },
                  }),
                );
                await waitForLockWait(pid);
                await mover.query('COMMIT');
                assert.equal(await editing, 'accepted:succeeded');
              } finally {
                mover.release();
              }
              // Real writers racing: never a deadlock, never a stale image.
              for (let round = 0; round < 4; round += 1) {
                const { record, lineId } = await approvedWithLine(160 + round);
                const [moved, edited] = await Promise.all([
                  move(record),
                  outcomeOf(async () =>
                    world.invoke('custom_expense_lines_update', {
                      recordId: lineId,
                      expectedRevision: (
                        await world.read('custom_expense_lines', lineId)
                      ).revision,
                      patch: { [description]: `Race ${round}` },
                    }),
                  ),
                ]);
                assert.notEqual(moved, '40P01');
                assert.notEqual(edited, '40P01');
                assert.ok(
                  [REQUIRED, 'accepted:succeeded'].includes(moved),
                  moved,
                );
              }
            },
          );

          await t.test(
            'a release change since the request needs a fresh decision (X2)',
            async () => {
              const record = await createExpense(COMPANY, 170);
              const approval = await submit(record);
              assert.equal(
                await decide(deciderA, record.recordId, approval),
                'decided',
              );
              await activate([
                {
                  kind: 'addField',
                  entity: expense,
                  field: { label: 'Note', type: 'text' },
                },
              ]);
              assert.equal(
                await move(record),
                REQUIRED,
                'X30 release reuse: an approval survived a release change',
              );
              const fresh = await submit(record);
              assert.equal(
                await decide(deciderA, record.recordId, fresh),
                'decided',
              );
              assert.equal(await move(record), 'accepted:succeeded');
            },
          );

          await t.test(
            'a guarded move under approval re-decides its X3 guard when the decision is consumed (X13)',
            async () => {
              const claim = `${NS}:entity.custom_claim`;
              const policy = `${NS}:entity.custom_policy`;
              const claimAmount = `${NS}:field.custom_claim_amount`;
              const policyLimit = `${NS}:field.custom_policy_limit`;
              const settle = `${NS}:operation.custom_claim_action_settle`;
              const settleDecider = `${NS}:permission.custom_claim_approve_settle`;
              const claimState = `${NS}:derived_state_field.machine.custom_claim`;
              await activate([
                {
                  kind: 'addRecordType',
                  label: 'Policy',
                  companyOwnership: 'entityOwned',
                  fields: [
                    { label: 'Name', type: 'text' },
                    { label: 'Limit', type: 'number' },
                  ],
                },
                {
                  kind: 'addRecordType',
                  label: 'Claim',
                  companyOwnership: 'entityOwned',
                  fields: [
                    { label: 'Name', type: 'text' },
                    { label: 'Amount', type: 'number' },
                  ],
                },
                {
                  kind: 'addLink',
                  entity: claim,
                  label: 'Policy',
                  target: policy,
                  required: false,
                },
                {
                  kind: 'declareLifecycle',
                  entity: claim,
                  initial: 'Open',
                  states: [{ label: 'Open' }, { label: 'Settled' }],
                  transitions: [
                    { label: 'Settle', from: 'Open', to: 'Settled' },
                  ],
                },
                { kind: 'requireApproval', entity: claim, action: 'Settle' },
              ]);
              const target = (await service.targets()).validationTargets?.find(
                (candidate) => candidate.entityId === claim,
              );
              const related = target?.relatedFields?.find(
                ({ fieldId }) => fieldId === policyLimit,
              );
              assert.ok(target && related, JSON.stringify(target));
              const node = (value: Record<string, unknown>) => ({
                schemaVersion: VALIDATION_NODE_VERSION,
                ...value,
              });
              const guardMessage =
                'Settle a claim only within its policy limit.';
              // The guard is its own activation (one validation per draft).
              await activate([
                {
                  kind: 'addValidation',
                  rule: node({
                    kind: 'validationRule',
                    ruleId: `${NS}:rule.custom_claim_settle_guard`,
                    targetId: claim,
                    boundOperationIds: [settle],
                    trigger: node({ kind: 'afterDefaultsOrChangedFields' }),
                    absence: node({ kind: 'validationThreeValued' }),
                    effect: 'refuse',
                    existingRecords: 'grandfather',
                    message: guardMessage,
                    fieldAnchors: [claimAmount],
                    predicate: node({
                      kind: 'comparison',
                      operator: 'lessThanOrEqual',
                      left: node({
                        kind: 'field',
                        fieldId: claimAmount,
                        select: 'value',
                      }),
                      right: node({
                        kind: 'path',
                        relationIds: [related.relationId],
                        fieldId: policyLimit,
                      }),
                    }),
                  }),
                },
              ]);
              const settleOperation = await managerView(async (view) =>
                parsePinnedOperationCatalog(
                  view.projections.operation.payload,
                ).find((operation) => operation.operationId === settle),
              );
              assert.ok(
                settleOperation?.effect.kind === 'transitionStateEffect' &&
                  settleOperation.effect.approval,
                'X13: the guarded move keeps its compiled approval',
              );
              const decider = (
                await principal([[settleDecider, claim]], COMPANY)
              ).principalId;
              const policyId = randomUUID();
              const created = await world.invoke('custom_policy_create', {
                recordId: policyId,
                legalEntityId: COMPANY,
                values: {
                  [`${NS}:field.custom_policy_name`]: 'Policy',
                  [policyLimit]: '100',
                },
              });
              assert.equal(
                created.outcome,
                'succeeded',
                JSON.stringify(created),
              );
              const filed = await world.invoke('custom_claim_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [`${NS}:field.custom_claim_name`]: 'Claim',
                  [claimAmount]: '50',
                },
                relations: { [related.relationId]: policyId },
              });
              assert.ok(filed.readBack, JSON.stringify(filed));
              const record = filed.readBack;
              const settleMove = () =>
                move(record, 'custom_claim_action_settle');
              const limit = async (value: string) => {
                const current = await world.read('custom_policy', policyId);
                const changed = await world.invoke('custom_policy_update', {
                  recordId: policyId,
                  expectedRevision: current.revision,
                  patch: { [policyLimit]: value },
                });
                assert.equal(
                  changed.outcome,
                  'succeeded',
                  JSON.stringify(changed),
                );
              };
              const statusOf = async (approvalId: string) =>
                (
                  await pool.query<{ status: string }>(
                    'SELECT status FROM platform.record_move_approvals WHERE approval_id = $1',
                    [approvalId],
                  )
                ).rows[0]?.status;

              // No decision: the approval answers before the guard is read.
              assert.equal(await settleMove(), REQUIRED);
              const approval = await submit(record, settle);
              assert.equal(
                await decide(
                  decider,
                  record.recordId,
                  approval,
                  'APPROVED',
                  settle,
                ),
                'decided',
              );
              // The linked limit drops after the decision. The claim's own
              // image is unchanged, so the decision still matches; the guard
              // is decided again at consumption and refuses the move.
              await limit('10');
              assert.equal(
                await settleMove(),
                'MODULE_TRANSITION_GUARD_REFUSED',
                'X13: a decision carried a move past its guard',
              );
              assert.equal(
                await statusOf(approval),
                'APPROVED',
                'X13: a refused guard consumed the decision',
              );
              assert.equal(
                (await world.read('custom_claim', record.recordId)).values[
                  claimState
                ],
                `${NS}:state.custom_claim_open`,
              );
              // The guard holds again: the same decision moves it, once.
              await limit('100');
              assert.equal(await settleMove(), 'accepted:succeeded');
              assert.equal(await statusOf(approval), 'CONSUMED');
              assert.equal(
                (await world.read('custom_claim', record.recordId)).values[
                  claimState
                ],
                `${NS}:state.custom_claim_settled`,
              );
            },
          );
          await t.test(
            'on a SHARED header, a line inserted after the prior read and before the consume refuses the move (X4)',
            async () => {
              const kit = `${NS}:entity.custom_shared_kit`;
              const issue = `${NS}:operation.custom_shared_kit_action_issue`;
              const issueDecider = `${NS}:permission.custom_shared_kit_approve_issue`;
              await activate([
                {
                  kind: 'addRecordType',
                  label: 'Shared kit',
                  companyOwnership: 'tenantShared',
                  fields: [{ label: 'Name', type: 'text' }],
                },
                {
                  kind: 'addLineTable',
                  entity: kit,
                  label: 'Parts',
                  fields: [{ label: 'Part', type: 'text' }],
                },
                {
                  kind: 'declareLifecycle',
                  entity: kit,
                  initial: 'Open',
                  states: [{ label: 'Open' }, { label: 'Issued' }],
                  transitions: [{ label: 'Issue', from: 'Open', to: 'Issued' }],
                },
                { kind: 'requireApproval', entity: kit, action: 'Issue' },
              ]);
              const decider = (await principal([[issueDecider, kit]], null))
                .principalId;
              const created = await world.invoke('custom_shared_kit_create', {
                recordId: randomUUID(),
                values: { [`${NS}:field.custom_shared_kit_name`]: 'Kit' },
              });
              assert.ok(created.readBack, JSON.stringify(created));
              const record = created.readBack;
              const kitCatalog = await managerView(async (view) =>
                parsePinnedOperationCatalog(view.projections.operation.payload),
              );
              const lineCreate = kitCatalog.find(
                (operation) =>
                  operation.operationId ===
                  `${NS}:operation.custom_shared_kit_lines_create`,
              )!;
              const relationId =
                lineCreate.inputContract!.relationInputs[0]!.relationId;
              const values: Record<string, string | boolean> = {
                [`${NS}:field.custom_shared_kit_lines_part`]: 'Bolt',
              };
              for (const field of lineCreate.inputContract!.fields)
                if (field.required && !(field.fieldId in values))
                  values[field.fieldId] =
                    field.fieldKind === 'booleanFieldType'
                      ? false
                      : field.fieldKind === 'textFieldType'
                        ? 'x'
                        : '1';
              const line = await world.invoke(
                'custom_shared_kit_lines_create',
                {
                  recordId: randomUUID(),
                  values,
                  relations: { [relationId]: record.recordId },
                },
              );
              assert.ok(line.readBack, JSON.stringify(line));
              const approval = await submit(record, issue);
              assert.equal(
                await decide(
                  decider,
                  record.recordId,
                  approval,
                  'APPROVED',
                  issue,
                ),
                'decided',
              );
              const tables = await pool.query<{ table_name: string }>(
                `SELECT table_name FROM information_schema.tables
                  WHERE table_schema = 'north_star_module' ORDER BY table_name`,
              );
              const tableOf = async (recordId: string) => {
                for (const { table_name } of tables.rows) {
                  const found = await pool
                    .query(
                      `SELECT 1 FROM north_star_module."${table_name}" WHERE record_id = $1`,
                      [recordId],
                    )
                    .catch(() => ({ rowCount: 0 }));
                  if (found.rowCount) return table_name;
                }
                throw new Error(`no table holds ${recordId}`);
              };
              const headerTable = await tableOf(record.recordId);
              const lineTable = await tableOf(line.readBack!.recordId);
              assert.notEqual(headerTable, lineTable);
              const writer = await pool.connect();
              try {
                await writer.query('BEGIN');
                const pid = (
                  await writer.query<{ pid: number }>(
                    'SELECT pg_backend_pid() AS pid',
                  )
                ).rows[0]!.pid;
                // The line writer's protocol: the header FOR SHARE, then the
                // new line, held open while the move starts.
                await writer.query(
                  `SELECT 1 FROM north_star_module."${headerTable}" WHERE record_id = $1 FOR SHARE`,
                  [record.recordId],
                );
                const columns = (
                  await writer.query<{ column_name: string }>(
                    `SELECT column_name FROM information_schema.columns
                      WHERE table_schema = 'north_star_module' AND table_name = $1
                        AND is_generated = 'NEVER' AND column_name <> 'record_id'
                      ORDER BY ordinal_position`,
                    [lineTable],
                  )
                ).rows.map((row) => `"${row.column_name}"`);
                await writer.query(
                  `INSERT INTO north_star_module."${lineTable}" (record_id, ${columns.join(', ')})
                   SELECT gen_random_uuid(), ${columns.join(', ')}
                     FROM north_star_module."${lineTable}" WHERE record_id = $1`,
                  [line.readBack!.recordId],
                );
                const moving = move(record, 'custom_shared_kit_action_issue');
                for (let attempt = 0; attempt < 200; attempt += 1) {
                  const waiting = await pool.query(
                    `SELECT 1 FROM pg_stat_activity
                      WHERE wait_event_type = 'Lock' AND pid <> $1 AND datname = current_database()`,
                    [pid],
                  );
                  if (waiting.rowCount) break;
                  assert.ok(
                    attempt < 199,
                    'X30 shared header: the move never waited on the header lock',
                  );
                  await new Promise((resolve) => setTimeout(resolve, 50));
                }
                await writer.query('COMMIT');
                assert.equal(
                  await moving,
                  REQUIRED,
                  'X30 shared header: the move accepted a stale image after a line insert',
                );
              } finally {
                writer.release();
              }
              assert.equal(
                (await world.read('custom_shared_kit', record.recordId)).values[
                  `${NS}:derived_state_field.machine.custom_shared_kit`
                ],
                `${NS}:state.custom_shared_kit_open`,
              );
            },
          );

          // X15 (LEAD-C2 amendment): the single state writer, whoever calls
          // it. Every machine writer runs this check before its UPDATE
          // (test/architecture/record-state-writers.test.ts); these cases
          // drive it directly with writers the compiler would refuse.
          const stateMove = (
            writer: RegisteredOperationDefinition,
            edge: {
              entityId: string;
              stateFieldId: string;
              fromStateId: string;
              toStateId: string;
              recordId: string;
              legalEntityId: string | null;
            },
          ) =>
            outcomeOf(() =>
              managerView(async (view) =>
                withTrustedRequestTransaction(
                  runtimePool,
                  await contextFor(managerId),
                  (client) =>
                    withModuleRuntimeRole(client, async () => {
                      await assertRecordStateMove(client, view, writer, edge);
                      return 'written';
                    }),
                ),
              ),
            );
          const receivingClose = operationOf('purchase_order_close');
          const payEdge = (recordId: string) => ({
            entityId: expense,
            stateFieldId: expenseState,
            fromStateId: `${NS}:state.custom_expense_draft`,
            toStateId: `${NS}:state.custom_expense_paid`,
            recordId,
            legalEntityId: COMPANY,
          });

          // The consume's own predicates, with the single state writer's
          // check (X15) out of the way: the decision consumed is exactly the
          // record's company, operation and image, whatever the writer does
          // after it. Each consume runs in a transaction that is rolled back.
          const consumesDirectly = (
            record: { recordId: string; revision: number },
            local = 'custom_expense_action_pay',
            replacementTransition?: string,
            afterConsume?: () => Promise<void>,
          ) =>
            managerView(async (view) => {
              const definition = parsePinnedOperationCatalog(
                view.projections.operation.payload,
              ).find(
                (operation) =>
                  operation.operationId === `${NS}:operation.${local}`,
              ) as RegisteredTransitionOperationDefinition;
              const context = await contextFor(managerId);
              let consumed = false;
              await withTrustedRequestTransaction(
                runtimePool,
                context,
                async (client) => {
                  const storage = await loadPinnedStorageTarget(
                    client,
                    { view, context } as never,
                    () => undefined,
                  );
                  consumed = await withModuleRuntimeRole(client, () =>
                    consumeMoveApproval(
                      client,
                      storage,
                      storage.entities.find(
                        (entity) => entity.entityId === expense,
                      )!,
                      {
                        view,
                        definition: replacementTransition
                          ? {
                              ...definition,
                              effect: {
                                ...definition.effect,
                                transition: {
                                  ...definition.effect.transition,
                                  targetId: replacementTransition,
                                },
                              },
                            }
                          : definition,
                        input: {
                          recordId: record.recordId,
                          expectedRevision: record.revision,
                        },
                      },
                      record.recordId,
                    ),
                  );
                  await afterConsume?.();
                  throw new Error('x30-rollback');
                },
              ).catch((error: unknown) => {
                if ((error as Error).message !== 'x30-rollback') throw error;
              });
              return consumed;
            });

          await t.test(
            'the active release cannot advance while consumption is uncommitted',
            async () => {
              const record = await createExpense(COMPANY, 172);
              const id = await submit(record);
              assert.equal(
                await decide(deciderA, record.recordId, id),
                'decided',
              );
              const lock = async () =>
                pool.query(
                  'SELECT 1 FROM platform.active_release_pointers WHERE tenant_id = $1 AND environment_id = $2 FOR UPDATE NOWAIT',
                  [tenantId, environmentId],
                );
              assert.equal(
                await consumesDirectly(
                  record,
                  undefined,
                  undefined,
                  async () => {
                    await assert.rejects(
                      lock,
                      { code: '55P03' },
                      'X30 release race: activation took the pointer before consumption finished',
                    );
                  },
                ),
                true,
              );
              assert.equal((await lock()).rowCount, 1);
            },
          );

          await t.test(
            'the consume itself takes only a decision of the record’s company, move and image (X1, X2)',
            async () => {
              // Another company's forged decision: never consumed.
              const foreign = await createExpense(otherCompany, 310);
              const request = await submit(foreign);
              await pool.query(
                `UPDATE platform.record_move_approvals
                  SET status = 'DECLINED', decided_by = $2, decided_at = clock_timestamp()
                WHERE approval_id = $1`,
                [request, deciderA],
              );
              await pool.query(
                `INSERT INTO platform.record_move_approvals
                 SELECT tenant_id, environment_id, gen_random_uuid(), approval_kind, record_type,
                        record_id, $2::uuid, operation_id, transition_id, target_type, target_id,
                        target_digest, staged_input, arguments_digest, release_id, pointer_fence,
                        decider_permission_id, decider_resource_id, requester_may_decide,
                        image_digest, requested_by, requested_at, 'APPROVED', $3::uuid,
                        clock_timestamp(), NULL, NULL, NULL
                   FROM platform.record_move_approvals WHERE approval_id = $1`,
                [request, COMPANY, deciderA],
              );
              assert.equal(
                await consumesDirectly(foreign),
                false,
                'X30 cross-company consume: the consume took an approval of another company',
              );
              // A Pay decision is never consumed by Void.
              const record = await createExpense(COMPANY, 320);
              const approval = await submit(record);
              assert.equal(
                await decide(deciderA, record.recordId, approval),
                'decided',
              );
              assert.equal(
                await consumesDirectly(
                  record,
                  'custom_expense_action_void',
                  (
                    operationOf(
                      'custom_expense_action_pay',
                    ) as RegisteredTransitionOperationDefinition
                  ).effect.transition.targetId,
                ),
                false,
                'X30 transition reuse: the consume took a Pay decision for Void',
              );
              // An edit after the decision: the image no longer matches.
              const edited = await world.invoke('custom_expense_update', {
                recordId: record.recordId,
                expectedRevision: record.revision,
                patch: { [expenseName]: 'Edited after the decision' },
              });
              assert.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
              assert.equal(
                await consumesDirectly(edited.readBack!),
                false,
                'X30 reuse: the consume took an approval after an edit of the record',
              );
              // The exact decision on the current image is consumed.
              const fresh = await submit(edited.readBack!);
              assert.equal(
                await decide(deciderA, record.recordId, fresh),
                'decided',
              );
              assert.equal(await consumesDirectly(edited.readBack!), true);
            },
          );

          await t.test(
            'consumption matches the exact pinned transition (ADR-0050)',
            async () => {
              const record = await createExpense(COMPANY, 321);
              const approval = await submit(record);
              assert.equal(
                await decide(deciderA, record.recordId, approval),
                'decided',
              );
              const wrong = operationOf('custom_expense_action_void').effect;
              assert.equal(wrong.kind, 'transitionStateEffect');
              assert.equal(
                await consumesDirectly(
                  record,
                  'custom_expense_action_pay',
                  wrong.transition.targetId,
                ),
                false,
                'ADR-0050 consumed a different transition for the same operation',
              );
              assert.equal(await consumesDirectly(record), true);
            },
          );

          await t.test(
            'a capability performing an approved edge is refused, decided or not (X15)',
            async () => {
              const record = await createExpense(COMPANY, 300);
              assert.equal(
                receivingClose.effect.kind,
                'registeredCapabilityEffect',
              );
              // A capability that (as the compiler would refuse) declares the
              // approved edge: it never consumed a decision in its own
              // transaction, so the state writer refuses it.
              const forged = {
                ...receivingClose,
                effect: {
                  ...receivingClose.effect,
                  moves: [
                    {
                      transitionId: `${NS}:transition.custom_expense_pay`,
                      entityId: expense,
                      stateFieldId: expenseState,
                      fromStateId: `${NS}:state.custom_expense_draft`,
                      toStateId: `${NS}:state.custom_expense_paid`,
                    },
                  ],
                },
              } as RegisteredOperationDefinition;
              assert.equal(
                await stateMove(forged, payEdge(record.recordId)),
                REQUIRED,
                'X30 X15: a capability moved an approved edge',
              );
              const approval = await submit(record);
              assert.equal(
                await decide(deciderA, record.recordId, approval),
                'decided',
              );
              assert.equal(
                await stateMove(forged, payEdge(record.recordId)),
                REQUIRED,
                'X30 X15: a capability moved an approved edge on another transaction’s decision',
              );
              // The generic move consumes it in its own transaction and moves.
              assert.equal(await move(record), 'accepted:succeeded');
            },
          );

          await t.test(
            'a capability move on a transition it did not declare is refused (X15)',
            async () => {
              const po = `${NS}:entity.purchase_order`;
              const lifecycle = `${NS}:derived_state_field.machine.purchase_order_lifecycle`;
              const edge = (from: string, to: string) => ({
                entityId: po,
                stateFieldId: lifecycle,
                fromStateId: `${NS}:state.purchase_order_${from}`,
                toStateId: `${NS}:state.purchase_order_${to}`,
                recordId: randomUUID(),
                legalEntityId: COMPANY,
              });
              // Close declares released -> closed only.
              assert.equal(
                await stateMove(receivingClose, edge('released', 'closed')),
                'written',
              );
              assert.equal(
                await stateMove(receivingClose, edge('closed', 'released')),
                'MODULE_CAPABILITY_MOVE_UNDECLARED',
                'X30 X15: a capability moved a transition it did not declare',
              );
              assert.equal(
                await stateMove(receivingClose, edge('draft', 'released')),
                'MODULE_CAPABILITY_MOVE_UNDECLARED',
              );
              // A generic move writes only its own compiled edge.
              assert.equal(
                await stateMove(operationOf('custom_expense_action_void'), {
                  ...payEdge(randomUUID()),
                }),
                'MODULE_CAPABILITY_MOVE_UNDECLARED',
              );
            },
          );

          await t.test(
            'a capability writes a gated field only within its declared bound (X18)',
            async () => {
              const quantity = `${NS}:field.custom_work_order_lines_quantity`;
              const write = (
                writer: RegisteredOperationDefinition,
                values: { headerState: string; next: bigint },
              ) =>
                outcomeOf(() =>
                  managerView(async (view) => {
                    await assertGatedWrite(view, writer, {
                      entityId: orderLines,
                      fieldId: quantity,
                      headerEntityId: order,
                      headerStateId: `${NS}:state.custom_work_order_${values.headerState}`,
                      prior: 5n,
                      next: values.next,
                      fact: 3n,
                    });
                    return 'written';
                  }),
                );
              const closer = {
                ...receivingClose,
                effect: {
                  ...receivingClose.effect,
                  gatedWrites: [
                    {
                      entityId: orderLines,
                      fieldId: quantity,
                      bound: 'lowerToFact',
                    },
                  ],
                },
              } as RegisteredOperationDefinition;
              // Released: the line change approval gates the quantity.
              assert.equal(
                await write(closer, { headerState: 'released', next: 3n }),
                'written',
                'closing to the fact is the declared bound',
              );
              assert.equal(
                await write(closer, { headerState: 'released', next: 4n }),
                'MODULE_CAPABILITY_WRITE_UNBOUND',
                'X30 X18: an arbitrary quantity went through the close path',
              );
              assert.equal(
                await write(receivingClose, {
                  headerState: 'released',
                  next: 3n,
                }),
                'MODULE_CAPABILITY_WRITE_UNBOUND',
                'X30 X18: an undeclared capability wrote a gated field',
              );
              // Draft is not gated: the writer's own rules apply.
              assert.equal(
                await write(receivingClose, { headerState: 'draft', next: 9n }),
                'written',
              );
            },
          );
          await t.test(
            'ordinary move arguments obey header validation and record the accepted value (ADR-0050 R1)',
            async () => {
              await activate([
                {
                  kind: 'requireApproval',
                  entity: expense,
                  action: 'Void',
                  required: false,
                },
              ]);
              const node = (value: Record<string, unknown>) => ({
                schemaVersion: VALIDATION_NODE_VERSION,
                ...value,
              });
              const referenceLength = (maximum: string) =>
                node({
                  kind: 'comparison',
                  operator: 'lessThanOrEqual',
                  left: node({
                    kind: 'field',
                    fieldId: expenseReference,
                    select: 'textLength',
                  }),
                  right: node({
                    kind: 'literal',
                    scalar: { kind: 'integer', value: maximum },
                  }),
                });
              await activate([
                {
                  kind: 'addValidation',
                  rule: node({
                    kind: 'validationRule',
                    ruleId: `${NS}:rule.custom_expense_void_source_reference`,
                    targetId: expense,
                    boundOperationIds: [voidMove],
                    trigger: node({ kind: 'afterDefaultsOrChangedFields' }),
                    absence: node({ kind: 'validationThreeValued' }),
                    effect: 'refuse',
                    existingRecords: 'grandfather',
                    message:
                      'Void an expense only from a short source reference.',
                    fieldAnchors: [expenseReference],
                    predicate: referenceLength('2'),
                  }),
                },
              ]);
              await activate([
                {
                  kind: 'addValidation',
                  rule: node({
                    kind: 'validationRule',
                    ruleId: NS + ':rule.custom_expense_reference',
                    targetId: expense,
                    boundOperationIds: [
                      NS + ':operation.custom_expense_update',
                    ],
                    trigger: node({ kind: 'afterDefaultsOrChangedFields' }),
                    absence: node({ kind: 'validationThreeValued' }),
                    effect: 'refuse',
                    existingRecords: 'grandfather',
                    message:
                      'Use a supplier reference of at most eight characters.',
                    fieldAnchors: [expenseReference],
                    predicate: referenceLength('8'),
                  }),
                },
              ]);
              const created = await createExpense(COMPANY, 482);
              const setReference = async (
                revision: number,
                reference: string,
              ) => {
                const updated = await world.invoke('custom_expense_update', {
                  recordId: created.recordId,
                  expectedRevision: revision,
                  patch: { [expenseReference]: reference },
                });
                assert.ok(updated.readBack);
                return updated.readBack;
              };
              let record = await setReference(created.revision, 'longer');
              const place = (args: Record<string, string>) =>
                world.invoke('custom_expense_action_void', {
                  recordId: record.recordId,
                  expectedRevision: record.revision,
                  arguments: args,
                });
              assert.equal(
                await outcomeOf(() => place({ [expenseName]: 'other' })),
                'MALFORMED_SEMANTIC_OPERATION_REQUEST',
                'ADR-0050 undeclared nested input reached the writer',
              );
              assert.equal(
                await outcomeOf(() =>
                  world.invoke('custom_expense_action_pay', {
                    recordId: record.recordId,
                    expectedRevision: record.revision,
                    arguments: {},
                  }),
                ),
                'MALFORMED_SEMANTIC_OPERATION_REQUEST',
              );
              assert.equal(
                await outcomeOf(() => place({ [expenseReference]: 'OK' })),
                'MODULE_TRANSITION_GUARD_REFUSED',
                'ADR-0050 move guard accepted a rewrite of its locked source',
              );
              record = await setReference(record.revision, 'OK');
              assert.equal(
                await outcomeOf(() =>
                  place({ [expenseReference]: 'too long for the field rule' }),
                ),
                'MODULE_VALIDATION_REFUSED',
                'ADR-0050 move bypassed the ordinary header rule',
              );
              assert.equal(
                (await world.read('custom_expense', record.recordId)).revision,
                record.revision,
              );
              const placed = await place({ [expenseReference]: 'R-42' });
              assert.equal(placed.readBack?.values[expenseReference], 'R-42');
              assert.equal(
                placed.readBack?.values[expenseState],
                NS + ':state.custom_expense_void',
              );
              assert.ok(placed.trust?.changeDocumentId);
            },
          );

          await t.test(
            'foreign companies cannot execute or replay a declared move (ADR-0050)',
            async () => {
              const committed = await createExpense(COMPANY, 484, 'OK');
              const fresh = await createExpense(COMPANY, 485, 'OK');
              const execute = (
                record: typeof committed,
                idempotencyKey: string,
              ) =>
                world.invoke(
                  'custom_expense_action_void',
                  {
                    recordId: record.recordId,
                    expectedRevision: record.revision,
                    arguments: { [expenseReference]: 'ADR' },
                  },
                  { idempotencyKey },
                );
              const key = randomUUID();
              const receipt = await execute(committed, key);
              assert.equal(receipt.outcome, 'succeeded');
              const scoped = await pool.query<{ membership_id: string }>(
                `UPDATE platform.current_policy_memberships SET legal_entity_id = $4
                WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3
                  AND legal_entity_id IS NULL AND revoked_at IS NULL RETURNING membership_id`,
                [tenantId, environmentId, managerId, otherCompany],
              );
              assert.ok(scoped.rowCount);
              try {
                assert.equal(
                  await outcomeOf(() => execute(fresh, randomUUID())),
                  'SEMANTIC_OPERATION_POLICY_DENIED',
                  'ADR-0050 foreign company executed a move',
                );
                assert.equal(
                  await outcomeOf(() => execute(committed, key)),
                  'SEMANTIC_OPERATION_POLICY_DENIED',
                  'ADR-0050 foreign company replayed a receipt',
                );
              } finally {
                await pool.query(
                  'UPDATE platform.current_policy_memberships SET legal_entity_id = NULL WHERE membership_id = ANY($1::uuid[])',
                  [scoped.rows.map(({ membership_id }) => membership_id)],
                );
              }
              assert.deepEqual(await execute(committed, key), receipt);
              assert.equal(
                (await world.read('custom_expense', fresh.recordId)).revision,
                fresh.revision,
              );
              assert.equal(
                (await execute(fresh, randomUUID())).outcome,
                'succeeded',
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
