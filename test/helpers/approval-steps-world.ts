/**
 * APPROVAL-STEPS-1: the company of `approval-steps-design.ts` on PostgreSQL.
 * Two people of the shop, two of the books, a seated owner; the buyer writes the
 * orders, asks and presses. Staff accounts and sessions are rows; roles are
 * given by the owner's signed decision (as approve-by-amount-world.ts).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import type { RecordApprovalRequest } from '../../packages/runtime/src/record-approvals.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { parseCustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from './combined-business.js';
import {
  field,
  inOrder,
  KILN,
  KILN_DESIGN,
  NS,
  relation,
  THREE,
  TRIAL,
} from './approval-steps-design.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import { withStaffOwner } from './staff-role-assignment.js';

export type Run = <T>(
  work: (view: RequestRuntimeView) => Promise<T>,
) => Promise<T>;
export const AGREE = `${NS}:operation.custom_kiln_order_action_agree`;
const PASS = `${NS}:operation.custom_glaze_trial_action_pass`;
export const REQUIRED = 'MODULE_MOVE_APPROVAL_REQUIRED';
const permission = (local: string) => `${NS}:permission.${local}`;
const code = (error: unknown) =>
  String((error as { code?: unknown }).code ?? error);

export interface Waiting {
  readonly id: string;
  readonly step: number;
  readonly role: string;
}
type Service = Awaited<ReturnType<typeof openCustomizeService>>['service'];
export interface KilnWorld {
  readonly pool: pg.Pool;
  readonly scope: readonly [tenantId: string, environmentId: string];
  readonly service: Service;
  readonly app: Awaited<ReturnType<typeof startComposedApplication>>;
  readonly connection: pg.PoolConfig;
  readonly people: Readonly<
    Record<'buyer' | 'sam' | 'sue' | 'ben' | 'bea' | 'owner', Run>
  >;
  readonly ownerHandle: string;
  /** A second company, and somebody who has the shop's role there and only there. */
  elsewhere(): Promise<{ readonly company: string; readonly fay: Run }>;
  /** One more staff role for a person, beside the one they have. */
  alsoHolds(who: 'sam' | 'sue', roleKey: string): Promise<void>;
  publish(patches: readonly unknown[]): Promise<void>;
  grower(country: 'here' | 'abroad' | null): Promise<string>;
  order(
    grower: string | null,
    amounts: readonly (string | null)[],
    values?: Readonly<Record<string, string | null>>,
  ): Promise<string>;
  line(order: string, amount: string | null, at: string): Promise<string>;
  /** A change of the record, of a grower or of a line: its outcome or code. */
  change(
    type: string,
    recordId: string,
    patch: Readonly<Record<string, string | null>>,
  ): Promise<string>;
  /** A record of the type without lines. */
  trial(
    grower: string,
    values: Readonly<Record<string, string | null>>,
  ): Promise<string>;
  /** The order names another grower. */
  relink(order: string, grower: string): Promise<string>;
  press(order: string, action?: 'agree' | 'pass' | 'reopen'): Promise<string>;
  ask(order: string, who?: Run): Promise<string>;
  decide(
    who: Run,
    approvalId: string,
    decision?: 'APPROVED' | 'DECLINED',
    reason?: string,
  ): Promise<string>;
  history(order: string, who: Run): Promise<readonly RecordApprovalRequest[]>;
  /** What waits now on this order, in the order of its steps. */
  waiting(order: string): Promise<readonly Waiting[]>;
  /** Each stored request as `step:status`, a withdrawn one with a cross. */
  stored(order: string): Promise<readonly string[]>;
}

/** The company's design with its two roles, as an installed release. */
export const kilnRelease = (steps: readonly unknown[]) =>
  installableRelease(
    [
      ...KILN_DESIGN,
      { kind: 'requireApproval', entity: KILN, action: 'Agree' },
      { kind: 'requireApproval', entity: TRIAL, action: 'Pass' },
      ...['Shop', 'Books'].map((label) => ({
        kind: 'saveStaffRole',
        role: {
          roleKey: label.toLowerCase(),
          label,
          applicationPermissions: [
            permission('custom_kiln_order_approve_agree'),
            permission('custom_kiln_order_action_agree'),
            permission('custom_kiln_order_read'),
            permission('custom_kiln_order_lines_read'),
            permission('custom_grower_read'),
            permission('custom_glaze_trial_approve_pass'),
            permission('custom_glaze_trial_action_pass'),
            permission('custom_glaze_trial_read'),
            permission('legal_entity_read'),
          ],
        },
      })),
      ...steps,
    ].map((patch) => {
      const parsed = parseCustomizationPatch(patch);
      assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
      return parsed.patch;
    }),
  );

export async function withKilns(
  name: string,
  work: (world: KilnWorld) => Promise<void>,
  steps: readonly unknown[] = [inOrder(THREE)],
  /** What the assistant answers when it is asked for a change. */
  assistant?: Parameters<typeof openCustomizeService>[0]['draftingProvider'],
): Promise<void> {
  await withEphemeralPostgres(
    name,
    async ({ connection, pool }) => {
      const options = {
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: name,
      };
      // Installed as one release; what a test changes later is published.
      const compiledApplication = kilnRelease(steps);
      const app = await startComposedApplication({
        ...options,
        compiledApplication,
        port: 0,
      });
      const opened = await openCustomizeService({
        ...options,
        compiledApplication,
        ...(assistant && { draftingProvider: assistant }),
      });
      const runtimePool = new pg.Pool({
        ...connection,
        max: 6,
        user: 'north_star_runtime',
      });
      try {
        const { service } = opened;
        const world = worldOver(app.runtime, String(connection.database));
        const publish = async (patches: readonly unknown[]) => {
          const drafted = await service.draft(
            (patches.length === 1
              ? patches[0]
              : { kind: 'changeSet', patches }) as Parameters<
              typeof service.draft
            >[0],
            'visualBuilder',
          );
          assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
          await service.approve(drafted.patchId);
          const live = await service.activate(drafted.patchId);
          assert.equal(live.status, 'activated', JSON.stringify(live));
        };
        const viewAs = <T>(
          actor: 'manager' | 'buyer',
          run: (view: RequestRuntimeView) => Promise<T>,
        ) =>
          app.runtime.entry.run(
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
            run,
          );
        const [tenantId, environmentId] = await viewAs(
          'manager',
          async (view) => [view.tenantId, view.environmentId],
        );
        /** Each made record's type, by its local name. */
        const types = new Map<string, string>();
        const typeOf = (recordId: string) => types.get(recordId)!;
        const made = async (
          local: string,
          values: Readonly<Record<string, string | null>>,
          relations: Readonly<Record<string, string>> = {},
        ) => {
          const recordId = randomUUID();
          const result = await world.invoke(`${local}_create`, {
            recordId,
            legalEntityId: COMPANY,
            values,
            ...(Object.keys(relations).length ? { relations } : {}),
          });
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          types.set(recordId, local);
          return recordId;
        };
        const revision = async (type: string, recordId: string) =>
          (await world.read(type, recordId)).revision;
        const grower = (country: 'here' | 'abroad' | null) =>
          made('custom_grower', {
            [field('custom_grower_name')]: 'G',
            [field('custom_grower_country')]:
              country && `${NS}:option.custom_grower_country_${country}`,
          });
        const line = (order: string, amount: string | null, at: string) =>
          made(
            'custom_kiln_order_lines',
            {
              [field('custom_kiln_order_lines_line_number')]: at,
              [field('custom_kiln_order_lines_amount')]: amount,
            },
            { [relation('custom_kiln_order_lines_parent')]: order },
          );
        const change: KilnWorld['change'] = async (type, recordId, patch) =>
          world
            .invoke(`${type}_update`, {
              recordId,
              expectedRevision: await revision(type, recordId),
              patch,
            })
            .then((result) => String(result.outcome), code);
        const press: KilnWorld['press'] = async (order, action = 'agree') => {
          const input = {
            recordId: order,
            expectedRevision: await revision(typeOf(order), order),
          };
          const operationId = `${NS}:operation.${typeOf(order)}_action_${action}`;
          return viewAs(
            action === 'reopen' ? 'manager' : 'buyer',
            async (view) => {
              const definition = parsePinnedOperationCatalog(
                view.projections.operation.payload,
              ).find((one) => one.operationId === operationId)!;
              return app.runtime.operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId,
                  input,
                  idempotencyKey: randomUUID(),
                  confirmationGrant:
                    definition.confirmation === 'humanRequired'
                      ? app.runtime.operationMediation.issueConfirmationGrant(
                          view,
                          operationId,
                          input,
                        )
                      : null,
                },
                app.runtime.operationMediation.issueInvocation(
                  view,
                  'UI',
                  COMPANY,
                ),
              );
            },
          ).then((result) => String(result.outcome), code);
        };
        const buyer: Run = (run) => viewAs('buyer', run);

        await withStaffOwner(
          pool,
          connection,
          { tenantId, environmentId },
          async ({ erpHandle, account, give }) => {
            const views = new PostgresRequestRuntimeViewService(runtimePool);
            const policy = new PostgresCurrentPolicyGateway(runtimePool, []);
            const ownerEntry = new AuthenticatedRequestRuntimeEntryAdapter(
              staffRequestEntry(runtimePool, () => ({
                tenantId,
                environmentId,
                digest: digest(erpHandle),
                foreground: true,
              })),
              views,
              policy,
            );
            const ids = {
              sam: await account('Sam Shop'),
              sue: await account('Sue Shop'),
              ben: await account('Ben Books'),
              bea: await account('Bea Books'),
            };
            for (const [who, label] of [
              ['sam', 'Shop'],
              ['sue', 'Shop'],
              ['ben', 'Books'],
              ['bea', 'Books'],
            ] as const)
              await give(ids[who], label);
            const person = (principalId: string): Run => {
              const entry = new AuthenticatedRequestRuntimeEntryAdapter(
                new AuthenticatedRequestEntryAdapter(async () => ({
                  tenantId,
                  environmentId,
                  principalId,
                })),
                views,
                policy,
              );
              return (run) => entry.run({}, run);
            };
            await work({
              pool,
              connection,
              service,
              app,
              scope: [tenantId, environmentId],
              ownerHandle: erpHandle,
              people: {
                buyer,
                sam: person(ids.sam),
                sue: person(ids.sue),
                ben: person(ids.ben),
                bea: person(ids.bea),
                owner: (run) => ownerEntry.run({}, run),
              },
              async elsewhere() {
                const company = randomUUID();
                const result = await world.invoke('legal_entity_create', {
                  recordId: company,
                  relations: {},
                  values: {
                    [field('legal_entity_name')]: 'Second',
                    [field('legal_entity_code')]: 'SECOND',
                    [field('legal_entity_is_default')]: false,
                    [field('legal_entity_status')]:
                      `${NS}:option.legal_entity_status_active`,
                  },
                });
                assert.equal(result.outcome, 'succeeded');
                const fay = await account('Fay Far');
                await give(fay, 'Shop', company);
                return { company, fay: person(fay) };
              },
              async alsoHolds(who, roleKey) {
                const held = await pool.query(
                  `INSERT INTO platform.current_policy_memberships
                     (tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
                   SELECT r.tenant_id,r.environment_id,$3,$4,r.role_id,$5
                     FROM platform.current_policy_roles r
                    WHERE (r.tenant_id,r.environment_id)=($1,$2) AND r.revoked_at IS NULL
                      AND r.role_key='staff-business:'||$6||':'||r.role_id::text
                    ORDER BY r.created_at DESC LIMIT 1`,
                  [
                    tenantId,
                    environmentId,
                    randomUUID(),
                    ids[who],
                    COMPANY,
                    roleKey,
                  ],
                );
                assert.equal(held.rowCount, 1, `no staff role ${roleKey}`);
              },
              publish,
              grower,
              line,
              async order(of, amounts, values = {}) {
                const order = await made(
                  'custom_kiln_order',
                  { [field('custom_kiln_order_name')]: 'K', ...values },
                  of ? { [relation('custom_kiln_order_grower')]: of } : {},
                );
                for (const [at, amount] of amounts.entries())
                  await line(order, amount, String(at + 1));
                return order;
              },
              trial: (of, values) =>
                made(
                  'custom_glaze_trial',
                  { [field('custom_glaze_trial_name')]: 'T', ...values },
                  { [relation('custom_glaze_trial_grower')]: of },
                ),
              change,
              // By the door a person has for it: read, then confirmed.
              relink: (order, to) =>
                viewAs('manager', async (view) => {
                  const ask = {
                    entityId: `${NS}:entity.${typeOf(order)}`,
                    recordId: order,
                    relationId: relation(`${typeOf(order)}_grower`),
                    company: COMPANY,
                    to,
                  };
                  const seen = await app.runtime.linkChanges.preview(
                    view as never,
                    ask,
                  );
                  if (!('confirmation' in seen) || !seen.confirmation)
                    return JSON.stringify(seen);
                  const done = await app.runtime.linkChanges.confirm(
                    view as never,
                    {
                      ...ask,
                      ...seen.confirmation,
                      takes: [],
                      requestKey: randomUUID(),
                    },
                  );
                  return done.kind === 'changed'
                    ? 'succeeded'
                    : JSON.stringify(done);
                }),
              press,
              async ask(order, who = buyer) {
                const input = {
                  recordId: order,
                  expectedRevision: await revision(typeOf(order), order),
                };
                return who((view) =>
                  app.runtime.recordApprovals.submit(
                    view,
                    typeOf(order) === 'custom_kiln_order' ? AGREE : PASS,
                    input,
                    COMPANY,
                  ),
                );
              },
              decide: (who, approvalId, decision = 'APPROVED', reason = 'ok') =>
                who((view) =>
                  app.runtime.recordApprovals.decide(
                    view,
                    approvalId,
                    decision,
                    reason,
                  ),
                ),
              history: (order, who) =>
                who((view) =>
                  app.runtime.recordApprovals.history(view, {
                    entityId: `${NS}:entity.${typeOf(order)}`,
                    recordId: order,
                    companyId: COMPANY,
                  }),
                ),
              waiting: async (order) =>
                (
                  await pool.query<Waiting>(
                    `SELECT approval_id::text AS id, approver_role_key AS role,
                            (staged_input#>>'{approvalStep,step}')::integer AS step
                       FROM platform.record_move_approvals
                      WHERE record_id = $1 AND status = 'PENDING' AND withdrawn_at IS NULL ORDER BY 3`,
                    [order],
                  )
                ).rows,
              stored: async (order) =>
                (
                  await pool.query<{ said: string }>(
                    `SELECT concat(staged_input#>>'{approvalStep,step}', ':', status, CASE WHEN withdrawn_at IS NOT NULL THEN ' x' END) AS said
                       FROM platform.record_move_approvals WHERE record_id = $1 ORDER BY requested_at, approval_id`,
                    [order],
                  )
                ).rows.map(({ said }) => said),
            });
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
}
