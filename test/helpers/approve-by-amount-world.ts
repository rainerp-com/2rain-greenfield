/**
 * APPROVE-BY-AMOUNT-1: a company whose claims (lines that add up), notes (one
 * amount) and purchase orders are approved by amount: up to 1,000.00 nobody,
 * above it a lead (an Admin for orders), above 10,000.00 the owner too; a note
 * above 2,000.00 an Admin after the lead. The buyer asks and presses.
 *
 * Disclosed fixture setup: as named-approver.test.ts: staff accounts and
 * sessions are rows; people get their roles by the owner's signed decision.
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
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import { composedApplicationDefinition } from './design-in-use.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import { withStaffOwner } from './staff-role-assignment.js';

const CLAIM = `${NS}:entity.custom_claim`;
const NOTE = `${NS}:entity.custom_note`;
/** The shipped order where the test runs on the frozen design, else its own. */
const SHIPPED = (
  composedApplicationDefinition().entities as { entityId: string }[]
).some(({ entityId }) => entityId === `${NS}:entity.purchase_order`);
const ORDERED = SHIPPED ? 'purchase_order' : 'custom_order';
const ORDER = `${NS}:entity.${ORDERED}`;
const permission = (local: string) => `${NS}:permission.${local}`;
const field = (local: string) => `${NS}:field.${local}`;
export const REQUIRED = 'MODULE_MOVE_APPROVAL_REQUIRED';
const cad = { type: 'money', currency: { kind: 'fixed', code: 'CAD' } };
/** An order of the company's own making, released as the shipped one was. */
const ownOrder = [
  {
    kind: 'addRecordType',
    label: 'Order',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
  },
  {
    kind: 'declareLifecycle',
    entity: ORDER,
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'Released' }],
    transitions: [{ label: 'Release order', from: 'Draft', to: 'Released' }],
  },
  {
    kind: 'addLineTable',
    entity: ORDER,
    label: 'Lines',
    fields: [
      { label: 'What', type: 'text' },
      { label: 'Amount', ...cad, required: true },
    ],
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: ORDER,
    value: {
      kind: 'total',
      label: 'Total',
      relationId: `${NS}:relation.custom_order_lines_parent`,
      operator: 'sum',
      aggregandFieldId: field('custom_order_lines_amount'),
    },
  },
];

export type Asked = { readonly recordId: string; readonly operation: string };
export type Run = <T>(
  work: (view: RequestRuntimeView) => Promise<T>,
) => Promise<T>;

/** The record type of what is asked, by its local name. */
export const typeOf = ({ operation }: Asked) =>
  operation === 'custom_claim_action_agree'
    ? 'custom_claim'
    : operation === 'custom_note_action_sign'
      ? 'custom_note'
      : ORDERED;

type CustomizeService = Awaited<
  ReturnType<typeof openCustomizeService>
>['service'];
export interface AmountWorld {
  readonly pool: pg.Pool;
  readonly scope: readonly [tenantId: string, environmentId: string];
  readonly owner: Run;
  /** Two leads (the second only once `widen` ran) and three Admins. */
  readonly people: Readonly<Record<'lea' | 'leo' | 'ada' | 'dee' | 'dan', Run>>;
  person(principalId: string): Run;
  account(name: string): Promise<string>;
  /** Gives Leo another role. */
  leoIs(role: 'Lead' | 'Admin'): Promise<void>;
  /** The same for any of them. */
  nowIs(
    who: 'lea' | 'leo' | 'ada' | 'dee' | 'dan',
    role: 'Lead' | 'Admin',
  ): Promise<void>;
  /**
   * One more role for a person, as a row: the owner's decision gives a person
   * one staff role in a company, and these cases need somebody with two seats.
   */
  alsoHolds(
    who: 'owner' | 'ada',
    role: 'lead' | 'admin',
    work: () => Promise<void>,
  ): Promise<void>;
  /** Makes one change of the design live. */
  publish(patches: unknown[]): Promise<void>;
  /** What Customize offers now, and the application itself. */
  readonly service: CustomizeService;
  readonly app: Awaited<ReturnType<typeof startComposedApplication>>;
  /** The lead may read a claim's lines from now on, and has the role again. */
  widen(): Promise<void>;
  /** Who approves the first step of this record type. */
  first(asked: Asked): Run;
  claim(...amounts: string[]): Promise<Asked>;
  note(amount: string | null): Promise<Asked>;
  order(
    quantity: string,
    price: string | null,
    currency?: string,
  ): Promise<Asked>;
  /** The note's amount is emptied or changed. */
  setNote(asked: Asked, amount: string | null): Promise<void>;
  /** More lines on an order, each one piece at this price. */
  orderLines(asked: Asked, count: number, price: string): Promise<void>;
  /** What waits for this person. */
  list(who: Run): Promise<readonly RecordApprovalRequest[]>;
  /** One more line on a claim. */
  line(recordId: string, amount: string, at: string): Promise<void>;
  /** The buyer presses the action: its outcome, or the code of the refusal. */
  press(asked: Asked): Promise<string>;
  ask(asked: Asked, who?: Run): Promise<string>;
  decide(
    who: Run,
    approvalId: string,
    decision?: 'APPROVED' | 'DECLINED',
  ): Promise<string>;
  history(asked: Asked, who: Run): Promise<readonly RecordApprovalRequest[]>;
  /** The requests of this record that wait now, the newest first. */
  waiting(
    asked: Asked,
  ): Promise<readonly { readonly id: string; readonly role: string }[]>;
  /** Every yes on this record, as `role:basis`, in order. */
  said(asked: Asked): Promise<readonly string[]>;
}

export async function withAmounts(
  name: string,
  blind: boolean,
  work: (company: AmountWorld) => Promise<void>,
): Promise<void> {
  await withEphemeralPostgres(
    name,
    async ({ connection, pool }) => {
      const options = {
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: name,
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
        const publish = async (patches: unknown[]) => {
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
        const role = (
          roleKey: string,
          label: string,
          applicationPermissions: readonly string[],
        ) => ({
          kind: 'saveStaffRole',
          role: { roleKey, label, applicationPermissions },
        });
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

        await publish([
          {
            kind: 'addRecordType',
            label: 'Claim',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text' }],
          },
          {
            kind: 'declareLifecycle',
            entity: CLAIM,
            initial: 'Draft',
            states: [{ label: 'Draft' }, { label: 'Agreed' }],
            transitions: [{ label: 'Agree', from: 'Draft', to: 'Agreed' }],
          },
          {
            kind: 'addLineTable',
            entity: CLAIM,
            label: 'Lines',
            fields: [
              { label: 'What', type: 'text' },
              { label: 'Amount', ...cad, required: true },
            ],
          },
          {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: CLAIM,
            value: {
              kind: 'total',
              label: 'Total',
              relationId: `${NS}:relation.custom_claim_lines_parent`,
              operator: 'sum',
              aggregandFieldId: field('custom_claim_lines_amount'),
            },
          },
          {
            kind: 'addRecordType',
            label: 'Note',
            companyOwnership: 'entityOwned',
            fields: [
              { label: 'Name', type: 'text' },
              { label: 'Amount', ...cad },
            ],
          },
          {
            kind: 'declareLifecycle',
            entity: NOTE,
            initial: 'Draft',
            states: [{ label: 'Draft' }, { label: 'Signed' }],
            transitions: [{ label: 'Sign', from: 'Draft', to: 'Signed' }],
          },
          ...(SHIPPED ? [] : ownOrder),
          { kind: 'requireApproval', entity: CLAIM, action: 'Agree' },
          { kind: 'requireApproval', entity: NOTE, action: 'Sign' },
          { kind: 'requireApproval', entity: ORDER, action: 'Release order' },
        ]);
        // Everything a lead needs but the right to read a claim's lines.
        const narrow = [
          permission('custom_claim_approve_agree'),
          permission('custom_claim_read'),
          permission('custom_note_approve_sign'),
          permission('custom_note_read'),
          permission('legal_entity_read'),
        ];
        // Once they may read them, a lead may also press the action, so may ask.
        const wide = [
          ...narrow,
          permission('custom_claim_lines_read'),
          permission('custom_claim_action_agree'),
        ];
        await publish([role('lead', 'Lead', blind ? narrow : wide)]);
        const lead = { kind: 'role', roleKey: 'lead' };
        const steps = [
          { above: '1000.00', approver: lead },
          { above: '10000.00', approver: { kind: 'owner' } },
        ];
        await publish([
          {
            kind: 'requireApproval',
            entity: CLAIM,
            action: 'Agree',
            amount: { fieldId: field('custom_claim_total') },
            steps,
          },
          {
            kind: 'requireApproval',
            entity: ORDER,
            action: 'Release order',
            amount: SHIPPED
              ? { currencyCode: 'CAD' }
              : { fieldId: field('custom_order_total') },
            // The author holds no right to approve orders, so cannot give it.
            steps: [
              {
                above: '1000.00',
                approver: { kind: 'role', roleKey: 'admin' },
              },
              steps[1],
            ],
          },
          {
            kind: 'requireApproval',
            entity: NOTE,
            action: 'Sign',
            amount: { fieldId: field('custom_note_amount') },
            steps: [
              { above: '1000.00', approver: lead },
              {
                above: '2000.00',
                approver: { kind: 'role', roleKey: 'admin' },
              },
            ],
          },
        ]);

        const line = async (recordId: string, amount: string, at = '1') => {
          const made = await world.invoke('custom_claim_lines_create', {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [field('custom_claim_lines_line_number')]: at,
              [field('custom_claim_lines_amount')]: amount,
            },
            relations: {
              [`${NS}:relation.custom_claim_lines_parent`]: recordId,
            },
          });
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
        };
        const claim = async (...amounts: string[]): Promise<Asked> => {
          const recordId = randomUUID();
          const made = await world.invoke('custom_claim_create', {
            recordId,
            legalEntityId: COMPANY,
            values: { [field('custom_claim_name')]: 'C' },
          });
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
          for (const [at, amount] of amounts.entries())
            await line(recordId, amount, String(at + 1));
          return { recordId, operation: 'custom_claim_action_agree' };
        };
        const note = async (amount: string | null): Promise<Asked> => {
          const recordId = randomUUID();
          const made = await world.invoke('custom_note_create', {
            recordId,
            legalEntityId: COMPANY,
            values: {
              [field('custom_note_name')]: 'N',
              [field('custom_note_amount')]: amount,
            },
          });
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
          return { recordId, operation: 'custom_note_action_sign' };
        };
        const order = async (
          quantity: string,
          price: string | null,
          currency = 'CAD',
        ): Promise<Asked> => {
          if (!SHIPPED) {
            const { recordId } = await world.create('custom_order', {
              name: 'O',
            });
            await world.create(
              'custom_order_lines',
              {
                line_number: '1',
                amount: String(Number(quantity) * Number(price)),
              },
              { parent: recordId },
            );
            return { recordId, operation: 'custom_order_action_release_order' };
          }
          const made = await world.create('purchase_order', {
            supplier_party_id: '71000000-0000-4000-8000-000000000001',
            order_date: '2026-01-01T00:00:00.000Z',
            expected_date: null,
            currency,
            notes: null,
          });
          await world.create(
            'purchase_order_line',
            {
              line_number: '1',
              item_id: '71000000-0000-4000-8000-000000000011',
              ordered_quantity: quantity,
              unit_price: price,
            },
            { order: made.recordId },
          );
          return {
            recordId: made.recordId,
            operation: 'purchase_order_release',
          };
        };
        const setNote = async (asked: Asked, amount: string | null) => {
          const made = await world.invoke('custom_note_update', {
            ...(await inputOf(asked)),
            patch: { [field('custom_note_amount')]: amount },
          });
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
        };
        const orderLines = async (
          asked: Asked,
          count: number,
          price: string,
        ) => {
          const numbers = Array.from({ length: count }, (_, at) => at + 2);
          const next = async () => {
            for (let at = numbers.shift(); at; at = numbers.shift())
              await world.create(
                'purchase_order_line',
                {
                  line_number: String(at),
                  item_id: '71000000-0000-4000-8000-000000000011',
                  ordered_quantity: '1',
                  unit_price: price,
                },
                { order: asked.recordId },
              );
          };
          await Promise.all([next(), next(), next(), next()]);
        };
        const list = (who: Run) =>
          who((view) => app.runtime.recordApprovals.worklist(view));
        const inputOf = async (asked: Asked) => ({
          recordId: asked.recordId,
          expectedRevision: (await world.read(typeOf(asked), asked.recordId))
            .revision,
        });
        const code = (error: unknown) =>
          String((error as { code?: unknown }).code ?? error);
        /** The buyer presses the action. */
        const press = async (asked: Asked) => {
          const input = await inputOf(asked);
          return viewAs('buyer', async (view) => {
            const operationId = `${NS}:operation.${asked.operation}`;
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
          }).then((result) => String(result.outcome), code);
        };
        const buyer: Run = (work) => viewAs('buyer', work);
        const ask = async (asked: Asked, who: Run = buyer) => {
          const input = await inputOf(asked);
          return who((view) =>
            app.runtime.recordApprovals.submit(
              view,
              `${NS}:operation.${asked.operation}`,
              input,
              COMPANY,
            ),
          );
        };
        const decide = (
          who: Run,
          approvalId: string,
          decision: 'APPROVED' | 'DECLINED' = 'APPROVED',
        ) =>
          who((view) =>
            app.runtime.recordApprovals.decide(
              view,
              approvalId,
              decision,
              'I checked it',
            ),
          );
        const history = async (asked: Asked, who: Run) =>
          who((view) =>
            app.runtime.recordApprovals.history(view, {
              entityId: `${NS}:entity.${typeOf(asked)}`,
              recordId: asked.recordId,
              companyId: COMPANY,
            }),
          );
        /** The open request of this record that waits now. */
        const waiting = async (asked: Asked) =>
          (
            await pool.query<{ id: string; role: string }>(
              `SELECT approval_id::text AS id, approver_role_key AS role
                   FROM platform.record_move_approvals
                  WHERE record_id = $1 AND status = 'PENDING' ORDER BY requested_at DESC`,
              [asked.recordId],
            )
          ).rows;
        const said = async (asked: Asked) =>
          (
            await pool.query<{ as: string; role: string }>(
              `SELECT d.decided_as AS "as", d.approver_role_key AS role
                   FROM platform.record_move_approval_decisions d
                   JOIN platform.record_move_approvals a USING (tenant_id, environment_id, approval_id)
                  WHERE a.record_id = $1 AND d.decision = 'APPROVED' ORDER BY d.recorded_at`,
              [asked.recordId],
            )
          ).rows.map((row) => `${row.role}:${row.as}`);

        await withStaffOwner(
          pool,
          connection,
          { tenantId, environmentId },
          async ({ erpHandle, account, give, owner: ownerId }) => {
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
            const owner: Run = (work) => ownerEntry.run({}, work);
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
              return (work) => entry.run({}, work);
            };
            const lea = await account('Lea Lead');
            const leo = await account('Leo Lead');
            const dee = await account('Dee Admin');
            const dan = await account('Dan Admin');
            const ada = await account('Ada Admin');
            await give(ada, 'Admin');
            /** Who approves the first step of this record type. */
            const first = (asked: Asked) =>
              person(typeOf(asked) === ORDERED ? ada : lea);
            await give(lea, 'Lead');
            await give(dee, 'Admin');
            await give(dan, 'Admin');
            const run = {
              lea: person(lea),
              leo: person(leo),
              ada: person(ada),
              dee: person(dee),
              dan: person(dan),
            };
            if (!blind) await give(leo, 'Lead');
            await work({
              pool,
              service,
              app,
              scope: [tenantId, environmentId],
              owner,
              people: run,
              person,
              account,
              leoIs: (role) => give(leo, role),
              nowIs: (who, role) =>
                give({ lea, leo, ada, dee, dan }[who], role),
              async alsoHolds(who, role, during) {
                const membership = randomUUID();
                const held = await pool.query(
                  `INSERT INTO platform.current_policy_memberships
                     (tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
                   SELECT r.tenant_id,r.environment_id,$3,$4,r.role_id,$5
                     FROM platform.current_policy_roles r
                    WHERE (r.tenant_id,r.environment_id)=($1,$2) AND r.revoked_at IS NULL
                      AND r.role_key='staff-business:'||$6||':'||r.role_id::text
                      AND EXISTS (SELECT FROM platform.current_policy_permission_grants g
                        WHERE (g.tenant_id,g.environment_id,g.role_id)=(r.tenant_id,r.environment_id,r.role_id)
                          AND g.revoked_at IS NULL)
                    ORDER BY r.created_at DESC LIMIT 1`,
                  [
                    tenantId,
                    environmentId,
                    membership,
                    who === 'owner' ? ownerId : ada,
                    COMPANY,
                    role,
                  ],
                );
                assert.equal(held.rowCount, 1, `no staff role ${role}`);
                try {
                  await during();
                } finally {
                  await pool.query(
                    `UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp()
                      WHERE membership_id=$1`,
                    [membership],
                  );
                }
              },
              publish,
              setNote,
              orderLines,
              list,
              async widen() {
                await publish([role('lead', 'Lead', wide)]);
                await give(lea, 'Lead');
                await give(leo, 'Lead');
              },
              first,
              claim,
              note,
              order,
              line,
              press,
              ask,
              decide,
              history,
              waiting,
              said,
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
