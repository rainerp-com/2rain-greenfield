// postgres-suite: postgres-356 (estimate 240 s)
/**
 * APPROVE-BY-AMOUNT-1: up to 1,000.00 nobody approves; above it a lead does;
 * above 10,000.00 the owner does too, after the lead. For a record type of the
 * owner's own, whose lines add up, and for the built-in purchase order.
 *
 * The amount is what the document adds up to when the action is pressed. A
 * change after the yes asks again. Nobody approves their own, except the only
 * owner at the owner's own step. An approver who may not see the amount is
 * refused in words. Each silent-harm claim has a case in
 * test/evidence/APPROVE-BY-AMOUNT-1.expected-red.json.
 *
 * Disclosed fixture setup: as named-approver.test.ts: staff accounts and
 * sessions are rows; people get their roles by the owner's signed decision.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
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
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { withStaffOwner } from '../helpers/staff-role-assignment.js';

const CLAIM = `${NS}:entity.custom_claim`;
const LINES = `${NS}:entity.custom_claim_lines`;
const NOTE = `${NS}:entity.custom_note`;
const ORDER = `${NS}:entity.purchase_order`;
const permission = (local: string) => `${NS}:permission.${local}`;
const field = (local: string) => `${NS}:field.${local}`;
const REQUIRED = 'MODULE_MOVE_APPROVAL_REQUIRED';
const cad = { type: 'money', currency: { kind: 'fixed', code: 'CAD' } };

type Asked = { readonly recordId: string; readonly operation: string };

test(
  'up to 1,000.00 nobody approves, above it a lead, above 10,000.00 the owner too',
  { timeout: 1_800_000 },
  async (t) => {
    await withEphemeralPostgres(
      'approve-by-amount',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'approve-by-amount',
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
          const wide = [...narrow, permission('custom_claim_lines_read')];
          await publish([role('lead', 'Lead', narrow)]);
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
              amount: { currencyCode: 'CAD' },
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
          const typeOf = ({ operation }: Asked) =>
            operation === 'custom_claim_action_agree'
              ? 'custom_claim'
              : operation === 'custom_note_action_sign'
                ? 'custom_note'
                : 'purchase_order';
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
          type Run = <T>(
            work: (view: RequestRuntimeView) => Promise<T>,
          ) => Promise<T>;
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
                person(typeOf(asked) === 'purchase_order' ? ada : lea);
              await give(lea, 'Lead');
              await give(dee, 'Admin');
              await give(dan, 'Admin');

              await t.test(
                'an approver who may not see the amount is refused in words, and may decline',
                async () => {
                  const asked = await claim('5000');
                  const id = await ask(asked);
                  const [shown] = (await history(asked, person(lea))).filter(
                    ({ approvalId }) => approvalId === id,
                  );
                  assert.equal(
                    shown?.amountHidden,
                    true,
                    'APPROVE-BY-AMOUNT-1 hidden: the amount was told to a person who may not read it',
                  );
                  assert.equal(shown?.amountStep?.amount, null);
                  assert.equal(
                    await decide(person(lea), id),
                    'amountReadRequired',
                    'APPROVE-BY-AMOUNT-1 hidden: an amount was approved by a person who may not see it',
                  );
                  assert.equal(await press(asked), REQUIRED);
                  assert.equal(
                    await decide(person(lea), id, 'DECLINED'),
                    'decided',
                  );
                },
              );

              await publish([role('lead', 'Lead', wide)]);
              await give(lea, 'Lead');
              await give(leo, 'Lead');

              await t.test(
                'exactly 1,000.00 needs nobody; 1,000.01 needs a lead, on an own record and a purchase order',
                async () => {
                  for (const make of [
                    (over: boolean) => claim('600', over ? '400.01' : '400'),
                    (over: boolean) => note(over ? '1000.01' : '1000'),
                    (over: boolean) => order('1', over ? '1000.01' : '1000'),
                    // The page's own rounding: 3 at 333.335 is 1,000.01.
                    (over: boolean) => order('3', over ? '333.335' : '333.33'),
                  ]) {
                    const at = await make(false);
                    await assert.rejects(ask(at), {
                      code: 'MODULE_MOVE_APPROVAL_NOT_NEEDED',
                    });
                    assert.equal(
                      await press(at),
                      'succeeded',
                      'APPROVE-BY-AMOUNT-1 limit: exactly 1,000.00 asked for an approval',
                    );
                    const over = await make(true);
                    assert.equal(
                      await press(over),
                      REQUIRED,
                      'APPROVE-BY-AMOUNT-1 limit: 1,000.01 went through with nobody asked',
                    );
                    const id = await ask(over);
                    assert.equal(await decide(first(over), id), 'decided');
                    assert.equal(await press(over), 'succeeded');
                    assert.deepEqual(await said(over), [
                      `${typeOf(over) === 'purchase_order' ? 'admin' : 'lead'}:named-approver`,
                    ]);
                  }
                },
              );

              await t.test(
                'above 10,000.00 the owner decides too, after the lead, and not before',
                async () => {
                  for (const make of [
                    (amount: string) => claim(amount),
                    (amount: string) => order('1', amount),
                  ]) {
                    const at = await make('10000');
                    assert.equal(
                      await decide(first(at), await ask(at)),
                      'decided',
                    );
                    assert.equal(await press(at), 'succeeded');
                    const over = await make('10000.01');
                    const asked = await ask(over);
                    assert.equal(await decide(owner, asked), 'notDecidable');
                    assert.equal(await decide(first(over), asked), 'nextStep');
                    assert.equal(
                      await press(over),
                      REQUIRED,
                      'APPROVE-BY-AMOUNT-1 order: a lead alone let 10,000.01 through',
                    );
                    await assert.rejects(ask(over), {
                      code: 'MODULE_MOVE_APPROVAL_ALREADY_REQUESTED',
                    });
                    const [second, ...more] = await waiting(over);
                    assert.equal(more.length, 0);
                    assert.equal(second?.role, '@owner');
                    const [shown] = await history(over, owner).then((all) =>
                      all.filter(({ approvalId }) => approvalId === second!.id),
                    );
                    assert.deepEqual(
                      { ...shown?.amountStep },
                      {
                        step: 2,
                        of: 2,
                        amount:
                          typeOf(over) === 'purchase_order'
                            ? '10000.01'
                            : shown?.amountStep?.amount,
                        currency: 'CAD',
                      },
                    );
                    assert.equal(
                      await decide(person(leo), second!.id),
                      'notDecidable',
                      'APPROVE-BY-AMOUNT-1 owner: a lead decided the owner’s step',
                    );
                    assert.equal(await decide(owner, second!.id), 'decided');
                    assert.equal(await press(over), 'succeeded');
                    assert.deepEqual(await said(over), [
                      `${typeOf(over) === 'purchase_order' ? 'admin' : 'lead'}:named-approver`,
                      '@owner:named-approver',
                    ]);
                  }
                },
              );

              await t.test('a change after the yes asks again', async () => {
                const asked = await claim('5000');
                assert.equal(
                  await decide(person(lea), await ask(asked)),
                  'decided',
                );
                await line(asked.recordId, '7000', '2');
                assert.equal(
                  await press(asked),
                  REQUIRED,
                  'APPROVE-BY-AMOUNT-1 changed: 12,000.00 went through on a yes for 5,000.00',
                );
                assert.equal(
                  await decide(person(lea), await ask(asked)),
                  'nextStep',
                );
                const [second] = await waiting(asked);
                // The record changes while the owner's step waits.
                await line(asked.recordId, '1', '3');
                assert.equal(await decide(owner, second!.id), 'stale');
                assert.equal(await press(asked), REQUIRED);
              });

              await t.test(
                'nobody approves their own; the only owner may give the owner’s own step',
                async () => {
                  const asked = await claim('12000');
                  const own = await ask(asked, owner);
                  assert.equal(
                    await decide(owner, own),
                    'selfRefused',
                    'APPROVE-BY-AMOUNT-1 own: the owner decided the lead’s step of their own request',
                  );
                  assert.equal(await decide(person(lea), own), 'nextStep');
                  const [second] = await waiting(asked);
                  assert.equal(await decide(owner, second!.id), 'decided');
                  assert.deepEqual(await said(asked), [
                    'lead:named-approver',
                    '@owner:sole-owner',
                  ]);
                  assert.equal(await press(asked), 'succeeded');
                },
              );

              await t.test(
                'two approvers at once: one yes counts',
                async () => {
                  const asked = await claim('12000');
                  const id = await ask(asked);
                  const outcomes = await Promise.all([
                    decide(person(lea), id),
                    decide(person(leo), id),
                  ]);
                  assert.deepEqual([...outcomes].sort(), [
                    'alreadyDecided',
                    'nextStep',
                  ]);
                  assert.equal((await waiting(asked)).length, 1);
                  assert.equal((await said(asked)).length, 1);
                },
              );

              await t.test(
                'an earlier step that no longer counts holds the later one',
                async () => {
                  const asked = await claim('12000');
                  assert.equal(
                    await decide(person(leo), await ask(asked)),
                    'nextStep',
                  );
                  const [second] = await waiting(asked);
                  await give(leo, 'Admin');
                  assert.equal(
                    await decide(owner, second!.id),
                    'earlierStep',
                    'APPROVE-BY-AMOUNT-1 earlier: the owner’s step went on without a lead',
                  );
                  await give(leo, 'Lead');
                  assert.equal(await decide(owner, second!.id), 'decided');
                  await give(leo, 'Admin');
                  assert.equal(
                    await press(asked),
                    REQUIRED,
                    'APPROVE-BY-AMOUNT-1 earlier: an approval by a person who left the role was used',
                  );
                  await give(leo, 'Lead');
                  assert.equal(await press(asked), 'succeeded');
                },
              );

              await t.test(
                'whoever asked for an earlier step does not decide a later one',
                async () => {
                  const asked = await note('3000');
                  assert.equal(
                    await decide(person(lea), await ask(asked, owner)),
                    'nextStep',
                  );
                  const [second] = await waiting(asked);
                  assert.equal(
                    await decide(person(dan), second!.id, 'DECLINED'),
                    'decided',
                  );
                  assert.equal(await press(asked), REQUIRED);
                  const again = await ask(asked);
                  assert.equal(
                    (await waiting(asked))[0]?.role,
                    'admin',
                    'a standing yes of the lead was asked for again',
                  );
                  assert.equal(await decide(person(dee), again), 'decided');
                  assert.equal(await press(asked), 'succeeded');
                },
              );

              await t.test(
                'an amount that cannot be worked out is no small amount',
                async () => {
                  for (const asked of [
                    await note(null),
                    await order('1', null),
                  ]) {
                    assert.equal(
                      await press(asked),
                      REQUIRED,
                      'APPROVE-BY-AMOUNT-1 unknown: an amount nobody can work out went through',
                    );
                    await assert.rejects(ask(asked), {
                      code: 'MODULE_MOVE_APPROVAL_AMOUNT_UNKNOWN',
                    });
                  }
                },
              );

              await t.test(
                'with a second owner, nobody gives the owner’s step to their own request',
                async () => {
                  const olga = await account('Olga Owner');
                  await pool.query(
                    `INSERT INTO platform.current_policy_memberships
                       (tenant_id,environment_id,membership_id,principal_id,role_id)
                     SELECT tenant_id,environment_id,gen_random_uuid(),$3,role_id
                       FROM platform.current_policy_roles
                      WHERE (tenant_id,environment_id,role_key)=($1,$2,'staff-owner') AND revoked_at IS NULL`,
                    [tenantId, environmentId, olga],
                  );
                  const asked = await claim('12000');
                  assert.equal(
                    await decide(person(lea), await ask(asked, owner)),
                    'nextStep',
                  );
                  const [second] = await waiting(asked);
                  assert.equal(
                    await decide(owner, second!.id),
                    'selfRefused',
                    'APPROVE-BY-AMOUNT-1 two owners: the owner approved their own request while another owner could',
                  );
                  assert.equal(
                    await decide(person(olga), second!.id),
                    'decided',
                  );
                },
              );

              await t.test(
                'an order in another currency is not compared: everybody is asked',
                async () => {
                  const asked = await order('1', '500', 'USD');
                  assert.equal(
                    await press(asked),
                    REQUIRED,
                    'APPROVE-BY-AMOUNT-1 currency: 500.00 USD was compared with a limit in CAD',
                  );
                  assert.equal(
                    await decide(first(asked), await ask(asked)),
                    'nextStep',
                  );
                },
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
