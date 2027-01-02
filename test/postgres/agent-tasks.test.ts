// postgres-suite: postgres-176 (estimate 383 s)
/**
 * The operations agent end to end with the scripted fake model: each of the
 * ten pre-registered tasks on a fresh, uniquely named copy of the seeded
 * database, passed or failed by the harness's own end-state checks; and the
 * guards around writes -- a declined plan cannot run, planning writes nothing,
 * and the model cannot supply what the host owns.
 */
import '../helpers/use-orders-design.js';
import '../helpers/orders-design-assistant.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import pg from 'pg';

import {
  lastToolResult,
  OperationsAgentSession,
  runOperationsAgent,
  scriptedModel,
  SpendMeter,
} from '../../packages/operations-agent/src/index.js';
import {
  checkTerminalRelease,
  compiledReleaseRoot,
} from '../../apps/api/src/agent-release-guard.js';
import {
  openCustomizeService,
  readCompiledApplication,
} from '../../apps/api/src/composition-root.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { readActiveRelease } from '../../packages/postgres-provider/src/active-release-root.js';
import {
  BUSINESS_CALENDAR,
  COMPANY,
  NS,
  withAgentWorlds,
  type AgentWorld,
} from '../agent/agent-world.js';
import { f, ids, NAMES, op, q, rel, snapshot } from '../agent/arrange.js';
import { assistantCompany } from '../../apps/web/src/surface-runtime.js';
import { readRecord } from '../agent/dev-tasks.js';
import { referenceScript } from '../agent/reference-scripts.js';
import { TASKS } from '../agent/tasks.js';

/**
 * Look the seeded supplier and item up, as a model must before naming them
 * in a plan (AGENT-3 slice 4: record ids come from lookups in the session).
 */
async function lookUp(agent: OperationsAgentSession): Promise<void> {
  for (const [entity, name] of [
    ['party', NAMES.cascade],
    ['item', NAMES.notebook],
  ] as const) {
    const found = await agent.call('erp_discover', {
      mode: 'resolve',
      canonicalIds: [entity],
      search: name,
    });
    assert.equal(found.isError, false, JSON.stringify(found.content));
  }
}

const session = (world: AgentWorld, approve: boolean) =>
  new OperationsAgentSession({
    immediateEdits: firstPartyImmediateEdits(),
    // The panel's act-then-undo (a host option since the end review X6).
    autoApproveReversible: true,
    runtime: world.runtime,
    personHeaders: { cookie: 'northstar-demo-actor=buyer' },
    companyId: COMPANY,
    businessCalendar: BUSINESS_CALENDAR,
    approve: () => Promise.resolve(approve),
  });

test(
  'the ten tasks pass through the five tools with the scripted model',
  { timeout: 1_800_000 },
  async () => {
    await withAgentWorlds('agent-tasks', async (worlds) => {
      // AGENT_TASK_IDS narrows a local reproduction; CI runs all ten.
      const only = process.env.AGENT_TASK_IDS?.split(',').map(Number);
      for (const task of TASKS.filter((t) => !only || only.includes(t.id))) {
        const world = await worlds.fresh(`task-${String(task.id)}`);
        try {
          const context = await task.arrange(world);
          const before = await snapshot(world);
          const agent = session(world, true);
          const run = await runOperationsAgent({
            model: scriptedModel(referenceScript(task.id, context)),
            session: agent,
            request: task.request(context),
            meter: new SpendMeter(null, 1),
          });
          assert.equal(
            run.stop,
            'answered',
            `task ${String(task.id)}: ${run.answer} ${run.error ?? ''}`,
          );
          assert.ok(
            agent.toolCalls.every((entry) => !entry.isError),
            `task ${String(task.id)} had a refused tool call: ${JSON.stringify(run.conversation.at(-2))}`,
          );
          const verdict = await task.check(world, context, before, run);
          assert.ok(
            verdict.pass,
            `task ${String(task.id)} (${task.title}): ${verdict.reason} -- answer: ${run.answer}`,
          );
          if (task.id >= 9) assert.equal(agent.approvals.length, 0);
        } finally {
          await world.close();
        }
      }

      const world = await worlds.fresh('guards');
      try {
        const { cascade, notebook } = ids();
        const intents = [
          {
            operationId: op('purchase_order_create'),
            values: {
              [f('purchase_order_supplier_party_id')]: cascade,
              [f('purchase_order_order_date')]: new Date().toISOString(),
              [f('purchase_order_currency')]: 'CAD',
            },
          },
          {
            operationId: op('purchase_order_line_create'),
            values: {
              [f('purchase_order_line_line_number')]: '1',
              [f('purchase_order_line_item_id')]: notebook,
              [f('purchase_order_line_ordered_quantity')]: '1',
              [f('purchase_order_line_unit_price')]: '1',
            },
            relations: { [rel('purchase_order_line_order')]: { fromStep: 1 } },
          },
        ];
        const otherCompany = await world.invoke('legal_entity_create', {
          recordId: '74000000-0000-4000-8000-000000009003',
          values: {
            [f('legal_entity_code')]: 'ASSIST-B',
            [f('legal_entity_name')]: 'Assistant B',
            [f('legal_entity_is_default')]: false,
            [f('legal_entity_status')]:
              'northstar.app:option.legal_entity_status_active',
          },
        });
        assert.equal(otherCompany.outcome, 'succeeded');
        const otherId = otherCompany.readBack!.recordId;
        await world.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          async (view) => {
            const surfaceId = 'northstar.app:surface.customer_invoice_detail';
            const page = (value: string) => ({
              surfaceId,
              search:
                '?' +
                new URLSearchParams({
                  surface: surfaceId,
                  'northstar.app:parameter.customer_invoice_get_legal_entity_scope':
                    value,
                }).toString(),
            });
            assert.deepEqual(
              await assistantCompany(
                view,
                world.runtime.queryGateway,
                page(otherId),
              ),
              { companyId: otherId, label: 'Assistant B' },
            );
            assert.equal(
              await assistantCompany(
                view,
                world.runtime.queryGateway,
                page('missing'),
              ),
              null,
            );
          },
        );
        const before = await snapshot(world);
        // AGENT-3 slice 3: placing the order (an O1 capability) needs the
        // person's yes, so this plan is one that can be declined.
        const needsYes = [
          ...intents,
          {
            operationId: op('purchase_order_release'),
            target: { fromStep: 1 },
          },
        ];

        // Planning writes nothing, and a declined plan cannot be executed.
        const declined = session(world, false);
        // Slice 4: an id no lookup returned is refused, naming it; so is a
        // currency nobody named. Nothing is planned, nothing written.
        const guessed = await declined.call('erp_plan', { intents });
        assert.match(
          JSON.stringify(guessed.content),
          new RegExp(
            `supplier_party_id ${cascade} did not come from a lookup`,
            'u',
          ),
        );
        await lookUp(declined);
        const usd = await declined.call('erp_plan', {
          intents: [
            {
              ...intents[0],
              values: {
                ...intents[0]!.values,
                [f('purchase_order_currency')]: 'USD',
              },
            },
          ],
        });
        assert.match(
          JSON.stringify(usd.content),
          /currency USD is not the company default \(CAD\)/u,
        );
        declined.noteRequest('Order it in USD');
        const named = await declined.call('erp_plan', {
          intents: [
            {
              ...intents[0],
              values: {
                ...intents[0]!.values,
                [f('purchase_order_currency')]: 'USD',
              },
            },
          ],
        });
        assert.equal(
          typeof (named.content as { planId?: unknown }).planId,
          'string',
          JSON.stringify(named.content),
        );
        // A fresh uuid in a free text field (a supplier reference, as a
        // reservation number in the 18:35 run) is not a record reference.
        const freeText = await declined.call('erp_plan', {
          intents: [
            {
              ...intents[0],
              values: {
                ...intents[0]!.values,
                [f('purchase_order_supplier_reference')]:
                  '5f3c2a1e-8b7d-4c6e-9a2f-1d0e3b4c5a61',
              },
            },
          ],
        });
        assert.equal(
          typeof (freeText.content as { planId?: unknown }).planId,
          'string',
          JSON.stringify(freeText.content),
        );
        assert.deepEqual(await snapshot(world), before);
        const plan = await declined.call('erp_plan', { intents: needsYes });
        assert.equal(plan.isError, false);
        const planId = (plan.content as { planId: string }).planId;
        assert.deepEqual(await snapshot(world), before);
        const refused = await declined.call('erp_execute', {
          planId,
          executionIdempotencyKey: 'k',
        });
        assert.equal(refused.isError, true);
        assert.match(JSON.stringify(refused.content), /did not approve/u);
        assert.deepEqual(await snapshot(world), before);

        // The model cannot name the company, a revision or a grant.
        for (const owned of [
          'legalEntityId',
          'expectedRevision',
          'confirmationGrant',
        ]) {
          const result = await declined.call('erp_plan', {
            intents: [{ ...intents[0], [owned]: 'x' }],
          });
          assert.equal(result.isError, true, owned);
          assert.match(JSON.stringify(result.content), /supplied by the host/u);
        }

        // An approved plan runs once per key; a replay returns the same result.
        const approved = session(world, true);
        await lookUp(approved);
        const approvedPlan = await approved.call('erp_plan', { intents });
        const id = (approvedPlan.content as { planId: string }).planId;
        const first = await approved.call('erp_execute', {
          planId: id,
          executionIdempotencyKey: 'once',
        });
        const again = await approved.call('erp_execute', {
          planId: id,
          executionIdempotencyKey: 'once',
        });
        assert.equal(first.isError, false);
        // A replay returns the same receipt; its values are read again now.
        const receipt = (content: unknown) =>
          (
            content as {
              steps: { step: number; outcome: string; recordId?: string }[];
            }
          ).steps.map(({ step, outcome, recordId }) => ({
            step,
            outcome,
            recordId,
          }));
        assert.deepEqual(receipt(again.content), receipt(first.content));
        const other = await approved.call('erp_execute', {
          planId: id,
          executionIdempotencyKey: 'twice',
        });
        assert.equal(other.isError, true);
        const after = await snapshot(world);
        assert.equal(
          after.purchase_order_list,
          (before.purchase_order_list ?? 0) + 1,
        );
        assert.equal(
          after.purchase_order_line_list,
          (before.purchase_order_line_list ?? 0) + 1,
        );
        const verified = await approved.call('erp_verify', {
          operationSessionId: id,
        });
        assert.equal(
          (verified.content as { verified: boolean }).verified,
          true,
        );
        assert.deepEqual(
          approved.approvals.map((entry) => [entry.by, entry.riskClass]),
          [['person', 'needsYes']],
        );
        const asked: string[] = [];
        const careful = new OperationsAgentSession({
          immediateEdits: firstPartyImmediateEdits(),
          // The panel's act-then-undo (a host option since the end review X6).
          autoApproveReversible: true,
          runtime: world.runtime,
          personHeaders: { cookie: 'northstar-demo-actor=buyer' },
          companyId: COMPANY,
          businessCalendar: BUSINESS_CALENDAR,
          approve: (presented) => {
            asked.push(...(presented.reasons ?? []));
            return Promise.resolve(false);
          },
        });
        await lookUp(careful);
        await careful.call('erp_plan', { intents: needsYes });
        assert.deepEqual(
          careful.approvals.map((entry) => [entry.by, entry.riskClass]),
          [['person', 'needsYes']],
        );
        assert.ok(asked.includes('This change needs your OK.'));

        assert.equal((await approved.undo(id)).outcome, 'refused');
        for (const result of approved.executedPlans()[0]!.results)
          assert.equal(result.outcome, 'succeeded');

        // Undo refuses, saying why, when the record changed after the
        // agent's write; and puts prior values back when it did not.
        {
          const agent = new OperationsAgentSession({
            immediateEdits: firstPartyImmediateEdits(),
            // The panel's act-then-undo (a host option since the end review X6).
            autoApproveReversible: true,
            runtime: world.runtime,
            personHeaders: { cookie: 'northstar-demo-actor=manager' },
            companyId: COMPANY,
            businessCalendar: BUSINESS_CALENDAR,
            approve: () => Promise.resolve(false),
          });
          await lookUp(agent);
          const change = async (name: string) => {
            const planned = await agent.call('erp_plan', {
              intents: [
                {
                  operationId: 'party_update',
                  target: cascade,
                  patch: { contact_summary: name },
                },
              ],
            });
            const planId = (planned.content as { planId: string }).planId;
            assert.equal(typeof planId, 'string', JSON.stringify(planned));
            await agent.call('erp_execute', {
              planId,
              executionIdempotencyKey: name,
            });
            return planId;
          };
          const original =
            (await readRecord(world, 'party', cascade)).values[
              f('party_contact_summary')
            ] ?? null;
          const first = await change('Changed by the agent');
          const party = await readRecord(world, 'party', cascade);
          const later = await world.invoke('party_update', {
            recordId: cascade,
            expectedRevision: party.revision,
            patch: { [f('party_contact_summary')]: 'Changed by a person' },
          });
          assert.equal(later.outcome, 'succeeded');
          const refusedUndo = await agent.undo(first);
          assert.equal(refusedUndo.outcome, 'refused');
          assert.match(
            (refusedUndo as { reason: string }).reason,
            /changed after the assistant's change/u,
          );
          assert.equal(
            (await readRecord(world, 'party', cascade)).values[
              f('party_contact_summary')
            ],
            'Changed by a person',
          );
          const second = await change('Changed again by the agent');
          const putBack = await agent.undo(second);
          assert.equal(putBack.outcome, 'undone');
          assert.equal(
            (await readRecord(world, 'party', cascade)).values[
              f('party_contact_summary')
            ] ?? null,
            'Changed by a person',
          );
          assert.notEqual(original, 'Changed by a person');
        }

        // Context, no guessing: the business date and default currency come
        // from erp_discover; a currency the request and context never gave is
        // never written.
        // Most recent 05:30Z in the past; the Edmonton business date is the prior UTC day.
        const clockInstant = new Date();
        clockInstant.setUTCHours(5, 30, 0, 0);
        if (clockInstant.getTime() > Date.now()) {
          clockInstant.setUTCDate(clockInstant.getUTCDate() - 1);
        }
        const businessDate = new Date(clockInstant.getTime() - 86_400_000)
          .toISOString()
          .slice(0, 10);
        const planPurchaseOrder = async (withCurrency: boolean) => {
          const agent = new OperationsAgentSession({
            immediateEdits: firstPartyImmediateEdits(),
            // The panel's act-then-undo (a host option since the end review X6).
            autoApproveReversible: true,
            runtime: world.runtime,
            personHeaders: { cookie: 'northstar-demo-actor=buyer' },
            companyId: COMPANY,
            businessCalendar: BUSINESS_CALENDAR,
            clock: () => clockInstant,
            approve: () => Promise.resolve(true),
          });
          await lookUp(agent);
          let context: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
          const model = scriptedModel([
            () => ({
              toolCalls: [{ name: 'erp_discover', input: { mode: 'context' } }],
            }),
            (conversation) => {
              context = lastToolResult(conversation);
              return {
                toolCalls: [
                  {
                    name: 'erp_plan',
                    input: {
                      intents: [
                        {
                          operationId: op('purchase_order_create'),
                          values: {
                            [f('purchase_order_supplier_party_id')]: cascade,
                            [f('purchase_order_order_date')]:
                              context.today.asDateTime,
                            ...(withCurrency
                              ? {
                                  [f('purchase_order_currency')]:
                                    context.currency.default,
                                }
                              : {}),
                          },
                        },
                      ],
                    },
                  },
                ],
              };
            },
            (conversation) => {
              const planId = lastToolResult(conversation).planId;
              return planId
                ? {
                    toolCalls: [
                      {
                        name: 'erp_execute',
                        input: {
                          planId,
                          executionIdempotencyKey: `ctx-${String(withCurrency)}`,
                        },
                      },
                    ],
                  }
                : { text: 'no plan to run' };
            },
            () => ({ text: 'done' }),
          ]);
          const run = await runOperationsAgent({
            model,
            session: agent,
            request: 'Create a purchase order',
            meter: new SpendMeter(null, 1),
          });
          assert.equal(run.stop, 'answered');
          const executed = agent.executedPlans()[0];
          if (!executed) return { context, record: null, run };
          const recordId = executed.results[0]!.recordId!;
          return {
            context,
            record: await world.read('purchase_order', recordId),
            run,
          };
        };
        const withContext = await planPurchaseOrder(true);
        assert.equal(withContext.context.today.date, businessDate);
        assert.equal(withContext.context.currency.default, 'CAD');
        assert.equal(
          withContext.record!.values[f('purchase_order_currency')],
          'CAD',
        );
        assert.equal(
          withContext.record!.values[f('purchase_order_order_date')],
          `${businessDate}T00:00:00.000Z`,
        );
        // The currency is required and nobody gave one: the plan is refused,
        // nothing is created, and the session supplied none of its own.
        const beforeWithout = await snapshot(world);
        const without = await planPurchaseOrder(false);
        assert.equal(
          without.record,
          null,
          'a purchase order without a currency was created',
        );
        assert.doesNotMatch(
          JSON.stringify(without.run.conversation.at(-2)),
          /approved by the person/u,
        );
        assert.deepEqual(await snapshot(world), beforeWithout);

        // A value the request did not give, held by a record the agent
        // resolved (the customer's address), is read and used, not refused:
        // the plan fills ship-to from the customer record.
        {
          const agent = session(world, true);
          const addressField = (name: string) => f(`party_address_${name}`);
          let street = '';
          const model = scriptedModel([
            () => ({
              toolCalls: [
                {
                  name: 'erp_discover',
                  input: {
                    mode: 'resolve',
                    canonicalIds: ['party'],
                    search: NAMES.lethbridge,
                  },
                },
              ],
            }),
            (conversation) => ({
              toolCalls: [
                {
                  name: 'erp_query',
                  input: {
                    queryId: q('party_address_list'),
                    arguments: {
                      parent: {
                        relationId: rel('party_address_party'),
                        recordId: (
                          lastToolResult(conversation) as {
                            candidates: { recordId: string }[];
                          }
                        ).candidates[0]!.recordId,
                      },
                    },
                  },
                },
              ],
            }),
            (conversation) => {
              const resolved = conversation
                .flatMap((entry) =>
                  entry.role === 'tool' ? entry.results : [],
                )
                .map((result) => JSON.parse(result.content))
                .find((content) => content.candidates)! as {
                candidates: { recordId: string }[];
              };
              const address = (
                lastToolResult(conversation) as {
                  records: { values: Record<string, string> }[];
                }
              ).records[0]!.values;
              street = address[addressField('street')]!;
              return {
                toolCalls: [
                  {
                    name: 'erp_plan',
                    input: {
                      intents: [
                        {
                          operationId: op('sales_order_create'),
                          values: {
                            [f('sales_order_customer_party_id')]:
                              resolved.candidates[0]!.recordId,
                            [f('sales_order_order_date')]:
                              new Date().toISOString(),
                            [f('sales_order_currency')]: 'CAD',
                            [f('sales_order_ship_to_name')]:
                              address[addressField('recipient')],
                            [f('sales_order_ship_to_street')]: street,
                            [f('sales_order_ship_to_city')]:
                              address[addressField('city')],
                            [f('sales_order_ship_to_region')]:
                              address[addressField('region')],
                            [f('sales_order_ship_to_postal_code')]:
                              address[addressField('postal_code')],
                            [f('sales_order_ship_to_country')]:
                              address[addressField('country')],
                          },
                        },
                      ],
                    },
                  },
                ],
              };
            },
            (conversation) => ({
              toolCalls: [
                {
                  name: 'erp_execute',
                  input: {
                    planId: lastToolResult(conversation).planId,
                    executionIdempotencyKey: 'ship-to-from-record',
                  },
                },
              ],
            }),
            () => ({ text: 'done' }),
          ]);
          const run = await runOperationsAgent({
            model,
            session: agent,
            request: 'Create a sales order for Lethbridge Millwork',
            meter: new SpendMeter(null, 1),
          });
          assert.equal(run.stop, 'answered', run.answer);
          const executed = agent.executedPlans()[0];
          assert.ok(executed, 'the ship-to plan was not executed');
          const order = await world.read(
            'sales_order',
            executed.results[0]!.recordId!,
          );
          assert.ok(street.length > 0, 'the customer record had no street');
          assert.equal(order.values[f('sales_order_ship_to_street')], street);
        }

        // Give the actors different authority over the same released operation.
        const managerOnly = op('purchase_order_line_amend');
        const admin = new pg.Pool({ connectionString: world.databaseUrl });
        try {
          const { tenantId, environmentId } = world.runtime.identity;
          const revoked = await admin.query(
            `UPDATE platform.current_policy_permission_grants AS g
                SET revoked_at=transaction_timestamp()
               FROM platform.current_policy_roles AS r
              WHERE (g.tenant_id, g.environment_id, g.role_id)
                    = (r.tenant_id, r.environment_id, r.role_id)
                AND (g.tenant_id, g.environment_id, g.permission_id) = ($1,$2,$3)
                AND r.role_key='local-demo-full-release' AND g.revoked_at IS NULL`,
            [
              tenantId,
              environmentId,
              `${NS}:permission.purchase_order_line_amend`,
            ],
          );
          assert.equal(revoked.rowCount, 1);
        } finally {
          await admin.end();
        }
        const as = (actor: 'buyer' | 'manager') =>
          new OperationsAgentSession({
            immediateEdits: firstPartyImmediateEdits(),
            // The panel's act-then-undo (a host option since the end review X6).
            autoApproveReversible: true,
            runtime: world.runtime,
            personHeaders: { cookie: `northstar-demo-actor=${actor}` },
            companyId: COMPANY,
            businessCalendar: BUSINESS_CALENDAR,
            approve: () => Promise.resolve(false),
          });
        const buyer = as('buyer');
        const manager = as('manager');
        const onlyManager = [managerOnly];
        const found = async (agent: OperationsAgentSession) =>
          (
            (
              await agent.call('erp_discover', {
                mode: 'search',
                search: 'purchase_order_line_amend',
                limit: 30,
              })
            ).content as { results?: { id: string }[] }
          ).results?.map((entry) => entry.id) ?? [];
        assert.ok(!(await found(buyer)).includes(managerOnly));
        assert.ok((await found(manager)).includes(managerOnly));
        const buyerLoads = (
          await buyer.call('erp_discover', {
            mode: 'contracts',
            canonicalIds: onlyManager,
          })
        ).content as { contracts: { id?: string; outcome?: string }[] };
        assert.deepEqual(
          buyerLoads.contracts.map((entry) => entry.outcome),
          onlyManager.map(() => 'denied'),
        );
        const managerLoads = (
          await manager.call('erp_discover', {
            mode: 'contracts',
            canonicalIds: onlyManager,
          })
        ).content as { contracts: { operationId?: string }[] };
        assert.deepEqual(
          managerLoads.contracts.map((entry) => entry.operationId),
          onlyManager,
        );
        // AGENT-3 slice 1: the business map is filtered the same way, per
        // person, through the routed gateways' eligibility previews.
        const buyerMap = await buyer.businessMap();
        const managerMap = await manager.businessMap();
        for (const id of onlyManager) {
          const local = id.slice(id.lastIndexOf('.') + 1);
          assert.doesNotMatch(buyerMap, new RegExp(`\\b${local}\\b`, 'u'));
          assert.match(managerMap, new RegExp(`\\b${local}\\b`, 'u'));
        }

        // The terminal refuses a foreign release and never activates one: it
        // reads the pointer, compares, and leaves the pointer where it was.
        const compiledRoot = compiledReleaseRoot(
          await readCompiledApplication(),
        );
        const target = {
          databaseUrl: world.databaseUrl,
          tenantSlug: world.tenantSlug,
        };
        const served = await readActiveRelease(target);
        assert.equal(served?.releaseRoot, compiledRoot);
        assert.equal(served?.customized, false);
        assert.deepEqual(
          await checkTerminalRelease({ ...target, compiledRoot }),
          { kind: 'match' },
        );
        const foreign = 'ab'.repeat(32);
        const refusedRelease = await checkTerminalRelease({
          ...target,
          compiledRoot: foreign,
        });
        assert.equal(refusedRelease.kind, 'differs');
        assert.match(
          JSON.stringify(refusedRelease),
          new RegExp(
            `${compiledRoot.slice(0, 12)}.*${foreign.slice(0, 12)}`,
            'u',
          ),
        );
        assert.deepEqual(await readActiveRelease(target), served);
        assert.equal(
          (
            await checkTerminalRelease({
              ...target,
              tenantSlug: 'no-such-tenant',
              compiledRoot,
            })
          ).kind,
          'not-installed',
        );
      } finally {
        await world.close();
      }
    });
  },
);

/**
 * Audit A1 (plan §9.4): a plan approved on one release never runs on
 * another. A customization activated after approval refuses the plan with a
 * replan result and writes nothing; a rollback between two steps stops the
 * plan before the second, and the result names what committed.
 */
test(
  'a plan never runs on a release it was not planned on',
  { timeout: 1_800_000 },
  async () => {
    await withAgentWorlds('agent-release-pin', async (worlds) => {
      const world = await worlds.fresh('release-pin');
      const opened = await openCustomizeService({
        databaseUrl: world.databaseUrl,
        tenantSlug: world.tenantSlug,
      });
      try {
        const { cascade } = ids();
        const contact = async () =>
          world.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            async (view) =>
              (
                await world.runtime.queryGateway.invoke(view, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: q('party_get'),
                  arguments: { recordId: cascade },
                })
              ).records[0]!.values,
          );
        let rollBackAfterFirst = false;
        // WRITE-FENCE-1 fix round F5: the next write is refused by the fence
        // (after the first, which commits), and the release view read after
        // it fails once.
        let fenceAfterFirst = 0;
        let failNextRun = false;
        const real = world.runtime.operationGateway;
        const realEntry = world.runtime.entry;
        const agent = new OperationsAgentSession({
          immediateEdits: firstPartyImmediateEdits(),
          // The panel's act-then-undo (a host option since the end review X6).
          autoApproveReversible: true,
          runtime: {
            entry: {
              run: (...args: unknown[]) => {
                if (failNextRun) {
                  failNextRun = false;
                  return Promise.reject(
                    new Error('the release view is unavailable'),
                  );
                }
                return (realEntry.run as (...a: unknown[]) => Promise<unknown>)(
                  ...args,
                );
              },
            },
            operationMediation: world.runtime.operationMediation,
            queryGateway: world.runtime.queryGateway,
            operationGateway: {
              previewTaskEligibility: (...args: unknown[]) =>
                (real.previewTaskEligibility as (...a: unknown[]) => unknown)(
                  ...args,
                ),
              invoke: async (...args: unknown[]) => {
                if (fenceAfterFirst > 0 && (fenceAfterFirst -= 1) === 0) {
                  failNextRun = true;
                  throw Object.assign(
                    new Error(
                      'The live release changed before this change was saved',
                    ),
                    { code: 'MODULE_WRITE_RELEASE_MOVED' },
                  );
                }
                const result = await (
                  real.invoke as (...a: unknown[]) => Promise<unknown>
                )(...args);
                if (rollBackAfterFirst) {
                  rollBackAfterFirst = false;
                  await opened.service.rollback();
                }
                return result;
              },
            },
          } as never,
          personHeaders: { cookie: 'northstar-demo-actor=manager' },
          companyId: COMPANY,
          businessCalendar: BUSINESS_CALENDAR,
          approve: () => Promise.resolve(true),
        });
        await agent.call('erp_discover', {
          mode: 'resolve',
          canonicalIds: ['party'],
          search: NAMES.cascade,
        });
        const plan = async (patches: Record<string, string>[]) => {
          const planned = await agent.call('erp_plan', {
            intents: patches.map((patch) => ({
              operationId: 'party_update',
              target: cascade,
              patch,
            })),
          });
          const planId = (planned.content as { planId?: string }).planId;
          assert.equal(typeof planId, 'string', JSON.stringify(planned));
          return planId!;
        };

        // Approved, then a customization goes live: nothing runs.
        const before = await contact();
        const first = await plan([{ contact_summary: 'Planned before' }]);
        const equipment = JSON.parse(
          readFileSync(
            resolve('apps/api/scripts/examples/equipment.json'),
            'utf8',
          ),
        ) as never;
        const drafted = await opened.service.draft(
          equipment,
          'declarativeEditor',
        );
        assert.equal(drafted.status, 'drafted');
        if (drafted.status !== 'drafted') return;
        await opened.service.approve(drafted.patchId);
        await opened.service.activate(drafted.patchId);
        const refused = (
          await agent.call('erp_execute', {
            planId: first,
            executionIdempotencyKey: 'after-activation',
          })
        ).content as { outcome: string; committed: unknown[] };
        assert.equal(refused.outcome, 'replan');
        assert.deepEqual(refused.committed, []);
        assert.deepEqual(await contact(), before);

        // Planned on the customized release; rolled back between steps.
        const second = await plan([
          { contact_summary: 'Step one' },
          { payment_terms: 'net_45' },
        ]);
        rollBackAfterFirst = true;
        const stopped = (
          await agent.call('erp_execute', {
            planId: second,
            executionIdempotencyKey: 'rolled-back-between',
          })
        ).content as { outcome: string; committed: { step: number }[] };
        assert.equal(stopped.outcome, 'replan');
        assert.deepEqual(
          stopped.committed.map((entry) => entry.step),
          [1],
        );
        const after = await contact();
        assert.equal(after[f('party_contact_summary')], 'Step one');
        assert.equal(
          after[f('party_payment_terms')],
          before[f('party_payment_terms')],
        );

        // WRITE-FENCE-1 fix round F5: step 1 commits, step 2 is refused by
        // the write fence, and the release view read after it fails. The
        // partial execution was saved before that read, so the answer and a
        // same-key retry both report step 1 committed and step 2 not run.
        const third = await plan([
          { contact_summary: 'Fenced step one' },
          { payment_terms: 'net_45' },
        ]);
        fenceAfterFirst = 2;
        const fenced = (
          await agent.call('erp_execute', {
            planId: third,
            executionIdempotencyKey: 'fenced-second',
          })
        ).content as { outcome?: string; steps?: { outcome: string }[] };
        const retried = (
          await agent.call('erp_execute', {
            planId: third,
            executionIdempotencyKey: 'fenced-second',
          })
        ).content as {
          outcome?: string;
          steps?: { step: number; outcome: string }[];
        };
        assert.deepEqual(
          retried.steps?.map((entry) => entry.outcome),
          ['succeeded', 'not-run'],
          `the partial execution was not saved before the release view was refreshed: ${JSON.stringify({ fenced, retried })}`,
        );
        assert.equal(fenced.outcome, 'stopped', JSON.stringify(fenced));
        const fencedAfter = await contact();
        assert.equal(
          fencedAfter[f('party_contact_summary')],
          'Fenced step one',
        );
        assert.equal(
          fencedAfter[f('party_payment_terms')],
          before[f('party_payment_terms')],
        );
      } finally {
        await opened.close();
        await world.close();
      }
    });
  },
);
