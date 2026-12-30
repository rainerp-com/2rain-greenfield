"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-240 (estimate 400 s)
/**
 * The operations agent end to end with the scripted fake model: each of the
 * ten pre-registered tasks on a fresh, uniquely named copy of the seeded
 * database, passed or failed by the harness's own end-state checks; and the
 * guards around writes -- a declined plan cannot run, planning writes nothing,
 * and the model cannot supply what the host owns.
 */
require("../helpers/use-orders-design.js");
require("../helpers/orders-design-assistant.js");
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const index_js_1 = require("../../packages/operations-agent/src/index.js");
const agent_release_guard_js_1 = require("../../apps/api/src/agent-release-guard.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const active_release_root_js_1 = require("../../packages/postgres-provider/src/active-release-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const dev_tasks_js_1 = require("../agent/dev-tasks.js");
const reference_scripts_js_1 = require("../agent/reference-scripts.js");
const tasks_js_1 = require("../agent/tasks.js");
/**
 * Look the seeded supplier and item up, as a model must before naming them
 * in a plan (AGENT-3 slice 4: record ids come from lookups in the session).
 */
async function lookUp(agent) {
    for (const [entity, name] of [
        ['party', arrange_js_1.NAMES.cascade],
        ['item', arrange_js_1.NAMES.notebook],
    ]) {
        const found = await agent.call('erp_discover', {
            mode: 'resolve',
            canonicalIds: [entity],
            search: name,
        });
        strict_1.default.equal(found.isError, false, JSON.stringify(found.content));
    }
}
const session = (world, approve) => new index_js_1.OperationsAgentSession({
    immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
    // The panel's act-then-undo (a host option since the end review X6).
    autoApproveReversible: true,
    runtime: world.runtime,
    personHeaders: { cookie: 'northstar-demo-actor=buyer' },
    companyId: agent_world_js_1.COMPANY,
    businessCalendar: agent_world_js_1.BUSINESS_CALENDAR,
    approve: () => Promise.resolve(approve),
});
(0, node_test_1.default)('the ten tasks pass through the five tools with the scripted model', { timeout: 1_800_000 }, async () => {
    await (0, agent_world_js_1.withAgentWorlds)('agent-tasks', async (worlds) => {
        // AGENT_TASK_IDS narrows a local reproduction; CI runs all ten.
        const only = process.env.AGENT_TASK_IDS?.split(',').map(Number);
        for (const task of tasks_js_1.TASKS.filter((t) => !only || only.includes(t.id))) {
            const world = await worlds.fresh(`task-${String(task.id)}`);
            try {
                const context = await task.arrange(world);
                const before = await (0, arrange_js_1.snapshot)(world);
                const agent = session(world, true);
                const run = await (0, index_js_1.runOperationsAgent)({
                    model: (0, index_js_1.scriptedModel)((0, reference_scripts_js_1.referenceScript)(task.id, context)),
                    session: agent,
                    request: task.request(context),
                    meter: new index_js_1.SpendMeter(null, 1),
                });
                strict_1.default.equal(run.stop, 'answered', `task ${String(task.id)}: ${run.answer} ${run.error ?? ''}`);
                strict_1.default.ok(agent.toolCalls.every((entry) => !entry.isError), `task ${String(task.id)} had a refused tool call: ${JSON.stringify(run.conversation.at(-2))}`);
                const verdict = await task.check(world, context, before, run);
                strict_1.default.ok(verdict.pass, `task ${String(task.id)} (${task.title}): ${verdict.reason} -- answer: ${run.answer}`);
                if (task.id >= 9)
                    strict_1.default.equal(agent.approvals.length, 0);
            }
            finally {
                await world.close();
            }
        }
        const world = await worlds.fresh('guards');
        try {
            const { cascade, notebook } = (0, arrange_js_1.ids)();
            const intents = [
                {
                    operationId: (0, arrange_js_1.op)('purchase_order_create'),
                    values: {
                        [(0, arrange_js_1.f)('purchase_order_supplier_party_id')]: cascade,
                        [(0, arrange_js_1.f)('purchase_order_order_date')]: new Date().toISOString(),
                        [(0, arrange_js_1.f)('purchase_order_currency')]: 'CAD',
                    },
                },
                {
                    operationId: (0, arrange_js_1.op)('purchase_order_line_create'),
                    values: {
                        [(0, arrange_js_1.f)('purchase_order_line_line_number')]: '1',
                        [(0, arrange_js_1.f)('purchase_order_line_item_id')]: notebook,
                        [(0, arrange_js_1.f)('purchase_order_line_ordered_quantity')]: '1',
                        [(0, arrange_js_1.f)('purchase_order_line_unit_price')]: '1',
                    },
                    relations: { [(0, arrange_js_1.rel)('purchase_order_line_order')]: { fromStep: 1 } },
                },
            ];
            const otherCompany = await world.invoke('legal_entity_create', {
                recordId: '74000000-0000-4000-8000-000000009003',
                values: {
                    [(0, arrange_js_1.f)('legal_entity_code')]: 'ASSIST-B',
                    [(0, arrange_js_1.f)('legal_entity_name')]: 'Assistant B',
                    [(0, arrange_js_1.f)('legal_entity_is_default')]: false,
                    [(0, arrange_js_1.f)('legal_entity_status')]: 'northstar.app:option.legal_entity_status_active',
                },
            });
            strict_1.default.equal(otherCompany.outcome, 'succeeded');
            const otherId = otherCompany.readBack.recordId;
            await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
                const surfaceId = 'northstar.app:surface.customer_invoice_detail';
                const page = (value) => ({
                    surfaceId,
                    search: '?' +
                        new URLSearchParams({
                            surface: surfaceId,
                            'northstar.app:parameter.customer_invoice_get_legal_entity_scope': value,
                        }).toString(),
                });
                strict_1.default.deepEqual(await (0, surface_runtime_js_1.assistantCompany)(view, world.runtime.queryGateway, page(otherId)), { companyId: otherId, label: 'Assistant B' });
                strict_1.default.equal(await (0, surface_runtime_js_1.assistantCompany)(view, world.runtime.queryGateway, page('missing')), null);
            });
            const before = await (0, arrange_js_1.snapshot)(world);
            // AGENT-3 slice 3: placing the order (an O1 capability) needs the
            // person's yes, so this plan is one that can be declined.
            const needsYes = [
                ...intents,
                {
                    operationId: (0, arrange_js_1.op)('purchase_order_release'),
                    target: { fromStep: 1 },
                },
            ];
            // Planning writes nothing, and a declined plan cannot be executed.
            const declined = session(world, false);
            // Slice 4: an id no lookup returned is refused, naming it; so is a
            // currency nobody named. Nothing is planned, nothing written.
            const guessed = await declined.call('erp_plan', { intents });
            strict_1.default.match(JSON.stringify(guessed.content), new RegExp(`supplier_party_id ${cascade} did not come from a lookup`, 'u'));
            await lookUp(declined);
            const usd = await declined.call('erp_plan', {
                intents: [
                    {
                        ...intents[0],
                        values: {
                            ...intents[0].values,
                            [(0, arrange_js_1.f)('purchase_order_currency')]: 'USD',
                        },
                    },
                ],
            });
            strict_1.default.match(JSON.stringify(usd.content), /currency USD is not the company default \(CAD\)/u);
            declined.noteRequest('Order it in USD');
            const named = await declined.call('erp_plan', {
                intents: [
                    {
                        ...intents[0],
                        values: {
                            ...intents[0].values,
                            [(0, arrange_js_1.f)('purchase_order_currency')]: 'USD',
                        },
                    },
                ],
            });
            strict_1.default.equal(typeof named.content.planId, 'string', JSON.stringify(named.content));
            // A fresh uuid in a free text field (a supplier reference, as a
            // reservation number in the 18:35 run) is not a record reference.
            const freeText = await declined.call('erp_plan', {
                intents: [
                    {
                        ...intents[0],
                        values: {
                            ...intents[0].values,
                            [(0, arrange_js_1.f)('purchase_order_supplier_reference')]: '5f3c2a1e-8b7d-4c6e-9a2f-1d0e3b4c5a61',
                        },
                    },
                ],
            });
            strict_1.default.equal(typeof freeText.content.planId, 'string', JSON.stringify(freeText.content));
            strict_1.default.deepEqual(await (0, arrange_js_1.snapshot)(world), before);
            const plan = await declined.call('erp_plan', { intents: needsYes });
            strict_1.default.equal(plan.isError, false);
            const planId = plan.content.planId;
            strict_1.default.deepEqual(await (0, arrange_js_1.snapshot)(world), before);
            const refused = await declined.call('erp_execute', {
                planId,
                executionIdempotencyKey: 'k',
            });
            strict_1.default.equal(refused.isError, true);
            strict_1.default.match(JSON.stringify(refused.content), /did not approve/u);
            strict_1.default.deepEqual(await (0, arrange_js_1.snapshot)(world), before);
            // The model cannot name the company, a revision or a grant.
            for (const owned of [
                'legalEntityId',
                'expectedRevision',
                'confirmationGrant',
            ]) {
                const result = await declined.call('erp_plan', {
                    intents: [{ ...intents[0], [owned]: 'x' }],
                });
                strict_1.default.equal(result.isError, true, owned);
                strict_1.default.match(JSON.stringify(result.content), /supplied by the host/u);
            }
            // An approved plan runs once per key; a replay returns the same result.
            const approved = session(world, true);
            await lookUp(approved);
            const approvedPlan = await approved.call('erp_plan', { intents });
            const id = approvedPlan.content.planId;
            const first = await approved.call('erp_execute', {
                planId: id,
                executionIdempotencyKey: 'once',
            });
            const again = await approved.call('erp_execute', {
                planId: id,
                executionIdempotencyKey: 'once',
            });
            strict_1.default.equal(first.isError, false);
            // A replay returns the same receipt; its values are read again now.
            const receipt = (content) => content.steps.map(({ step, outcome, recordId }) => ({
                step,
                outcome,
                recordId,
            }));
            strict_1.default.deepEqual(receipt(again.content), receipt(first.content));
            const other = await approved.call('erp_execute', {
                planId: id,
                executionIdempotencyKey: 'twice',
            });
            strict_1.default.equal(other.isError, true);
            const after = await (0, arrange_js_1.snapshot)(world);
            strict_1.default.equal(after.purchase_order_list, (before.purchase_order_list ?? 0) + 1);
            strict_1.default.equal(after.purchase_order_line_list, (before.purchase_order_line_list ?? 0) + 1);
            const verified = await approved.call('erp_verify', {
                operationSessionId: id,
            });
            strict_1.default.equal(verified.content.verified, true);
            strict_1.default.deepEqual(approved.approvals.map((entry) => [entry.by, entry.riskClass]), [['person', 'needsYes']]);
            const asked = [];
            const careful = new index_js_1.OperationsAgentSession({
                immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
                // The panel's act-then-undo (a host option since the end review X6).
                autoApproveReversible: true,
                runtime: world.runtime,
                personHeaders: { cookie: 'northstar-demo-actor=buyer' },
                companyId: agent_world_js_1.COMPANY,
                businessCalendar: agent_world_js_1.BUSINESS_CALENDAR,
                approve: (presented) => {
                    asked.push(...(presented.reasons ?? []));
                    return Promise.resolve(false);
                },
            });
            await lookUp(careful);
            await careful.call('erp_plan', { intents: needsYes });
            strict_1.default.deepEqual(careful.approvals.map((entry) => [entry.by, entry.riskClass]), [['person', 'needsYes']]);
            strict_1.default.ok(asked.includes('This change needs your OK.'));
            strict_1.default.equal((await approved.undo(id)).outcome, 'refused');
            for (const result of approved.executedPlans()[0].results)
                strict_1.default.equal(result.outcome, 'succeeded');
            // Undo refuses, saying why, when the record changed after the
            // agent's write; and puts prior values back when it did not.
            {
                const agent = new index_js_1.OperationsAgentSession({
                    immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
                    // The panel's act-then-undo (a host option since the end review X6).
                    autoApproveReversible: true,
                    runtime: world.runtime,
                    personHeaders: { cookie: 'northstar-demo-actor=manager' },
                    companyId: agent_world_js_1.COMPANY,
                    businessCalendar: agent_world_js_1.BUSINESS_CALENDAR,
                    approve: () => Promise.resolve(false),
                });
                await lookUp(agent);
                const change = async (name) => {
                    const planned = await agent.call('erp_plan', {
                        intents: [
                            {
                                operationId: 'party_update',
                                target: cascade,
                                patch: { contact_summary: name },
                            },
                        ],
                    });
                    const planId = planned.content.planId;
                    strict_1.default.equal(typeof planId, 'string', JSON.stringify(planned));
                    await agent.call('erp_execute', {
                        planId,
                        executionIdempotencyKey: name,
                    });
                    return planId;
                };
                const original = (await (0, dev_tasks_js_1.readRecord)(world, 'party', cascade)).values[(0, arrange_js_1.f)('party_contact_summary')] ?? null;
                const first = await change('Changed by the agent');
                const party = await (0, dev_tasks_js_1.readRecord)(world, 'party', cascade);
                const later = await world.invoke('party_update', {
                    recordId: cascade,
                    expectedRevision: party.revision,
                    patch: { [(0, arrange_js_1.f)('party_contact_summary')]: 'Changed by a person' },
                });
                strict_1.default.equal(later.outcome, 'succeeded');
                const refusedUndo = await agent.undo(first);
                strict_1.default.equal(refusedUndo.outcome, 'refused');
                strict_1.default.match(refusedUndo.reason, /changed after the assistant's change/u);
                strict_1.default.equal((await (0, dev_tasks_js_1.readRecord)(world, 'party', cascade)).values[(0, arrange_js_1.f)('party_contact_summary')], 'Changed by a person');
                const second = await change('Changed again by the agent');
                const putBack = await agent.undo(second);
                strict_1.default.equal(putBack.outcome, 'undone');
                strict_1.default.equal((await (0, dev_tasks_js_1.readRecord)(world, 'party', cascade)).values[(0, arrange_js_1.f)('party_contact_summary')] ?? null, 'Changed by a person');
                strict_1.default.notEqual(original, 'Changed by a person');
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
            const planPurchaseOrder = async (withCurrency) => {
                const agent = new index_js_1.OperationsAgentSession({
                    immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
                    // The panel's act-then-undo (a host option since the end review X6).
                    autoApproveReversible: true,
                    runtime: world.runtime,
                    personHeaders: { cookie: 'northstar-demo-actor=buyer' },
                    companyId: agent_world_js_1.COMPANY,
                    businessCalendar: agent_world_js_1.BUSINESS_CALENDAR,
                    clock: () => clockInstant,
                    approve: () => Promise.resolve(true),
                });
                await lookUp(agent);
                let context = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
                const model = (0, index_js_1.scriptedModel)([
                    () => ({
                        toolCalls: [{ name: 'erp_discover', input: { mode: 'context' } }],
                    }),
                    (conversation) => {
                        context = (0, index_js_1.lastToolResult)(conversation);
                        return {
                            toolCalls: [
                                {
                                    name: 'erp_plan',
                                    input: {
                                        intents: [
                                            {
                                                operationId: (0, arrange_js_1.op)('purchase_order_create'),
                                                values: {
                                                    [(0, arrange_js_1.f)('purchase_order_supplier_party_id')]: cascade,
                                                    [(0, arrange_js_1.f)('purchase_order_order_date')]: context.today.asDateTime,
                                                    ...(withCurrency
                                                        ? {
                                                            [(0, arrange_js_1.f)('purchase_order_currency')]: context.currency.default,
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
                        const planId = (0, index_js_1.lastToolResult)(conversation).planId;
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
                const run = await (0, index_js_1.runOperationsAgent)({
                    model,
                    session: agent,
                    request: 'Create a purchase order',
                    meter: new index_js_1.SpendMeter(null, 1),
                });
                strict_1.default.equal(run.stop, 'answered');
                const executed = agent.executedPlans()[0];
                if (!executed)
                    return { context, record: null, run };
                const recordId = executed.results[0].recordId;
                return {
                    context,
                    record: await world.read('purchase_order', recordId),
                    run,
                };
            };
            const withContext = await planPurchaseOrder(true);
            strict_1.default.equal(withContext.context.today.date, businessDate);
            strict_1.default.equal(withContext.context.currency.default, 'CAD');
            strict_1.default.equal(withContext.record.values[(0, arrange_js_1.f)('purchase_order_currency')], 'CAD');
            strict_1.default.equal(withContext.record.values[(0, arrange_js_1.f)('purchase_order_order_date')], `${businessDate}T00:00:00.000Z`);
            // The currency is required and nobody gave one: the plan is refused,
            // nothing is created, and the session supplied none of its own.
            const beforeWithout = await (0, arrange_js_1.snapshot)(world);
            const without = await planPurchaseOrder(false);
            strict_1.default.equal(without.record, null, 'a purchase order without a currency was created');
            strict_1.default.doesNotMatch(JSON.stringify(without.run.conversation.at(-2)), /approved by the person/u);
            strict_1.default.deepEqual(await (0, arrange_js_1.snapshot)(world), beforeWithout);
            // A value the request did not give, held by a record the agent
            // resolved (the customer's address), is read and used, not refused:
            // the plan fills ship-to from the customer record.
            {
                const agent = session(world, true);
                const addressField = (name) => (0, arrange_js_1.f)(`party_address_${name}`);
                let street = '';
                const model = (0, index_js_1.scriptedModel)([
                    () => ({
                        toolCalls: [
                            {
                                name: 'erp_discover',
                                input: {
                                    mode: 'resolve',
                                    canonicalIds: ['party'],
                                    search: arrange_js_1.NAMES.lethbridge,
                                },
                            },
                        ],
                    }),
                    (conversation) => ({
                        toolCalls: [
                            {
                                name: 'erp_query',
                                input: {
                                    queryId: (0, arrange_js_1.q)('party_address_list'),
                                    arguments: {
                                        parent: {
                                            relationId: (0, arrange_js_1.rel)('party_address_party'),
                                            recordId: (0, index_js_1.lastToolResult)(conversation).candidates[0].recordId,
                                        },
                                    },
                                },
                            },
                        ],
                    }),
                    (conversation) => {
                        const resolved = conversation
                            .flatMap((entry) => entry.role === 'tool' ? entry.results : [])
                            .map((result) => JSON.parse(result.content))
                            .find((content) => content.candidates);
                        const address = (0, index_js_1.lastToolResult)(conversation).records[0].values;
                        street = address[addressField('street')];
                        return {
                            toolCalls: [
                                {
                                    name: 'erp_plan',
                                    input: {
                                        intents: [
                                            {
                                                operationId: (0, arrange_js_1.op)('sales_order_create'),
                                                values: {
                                                    [(0, arrange_js_1.f)('sales_order_customer_party_id')]: resolved.candidates[0].recordId,
                                                    [(0, arrange_js_1.f)('sales_order_order_date')]: new Date().toISOString(),
                                                    [(0, arrange_js_1.f)('sales_order_currency')]: 'CAD',
                                                    [(0, arrange_js_1.f)('sales_order_ship_to_name')]: address[addressField('recipient')],
                                                    [(0, arrange_js_1.f)('sales_order_ship_to_street')]: street,
                                                    [(0, arrange_js_1.f)('sales_order_ship_to_city')]: address[addressField('city')],
                                                    [(0, arrange_js_1.f)('sales_order_ship_to_region')]: address[addressField('region')],
                                                    [(0, arrange_js_1.f)('sales_order_ship_to_postal_code')]: address[addressField('postal_code')],
                                                    [(0, arrange_js_1.f)('sales_order_ship_to_country')]: address[addressField('country')],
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
                                    planId: (0, index_js_1.lastToolResult)(conversation).planId,
                                    executionIdempotencyKey: 'ship-to-from-record',
                                },
                            },
                        ],
                    }),
                    () => ({ text: 'done' }),
                ]);
                const run = await (0, index_js_1.runOperationsAgent)({
                    model,
                    session: agent,
                    request: 'Create a sales order for Lethbridge Millwork',
                    meter: new index_js_1.SpendMeter(null, 1),
                });
                strict_1.default.equal(run.stop, 'answered', run.answer);
                const executed = agent.executedPlans()[0];
                strict_1.default.ok(executed, 'the ship-to plan was not executed');
                const order = await world.read('sales_order', executed.results[0].recordId);
                strict_1.default.ok(street.length > 0, 'the customer record had no street');
                strict_1.default.equal(order.values[(0, arrange_js_1.f)('sales_order_ship_to_street')], street);
            }
            // Give the actors different authority over the same released operation.
            const managerOnly = (0, arrange_js_1.op)('purchase_order_line_amend');
            const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
            try {
                const { tenantId, environmentId } = world.runtime.identity;
                const revoked = await admin.query(`UPDATE platform.current_policy_permission_grants AS g
                SET revoked_at=transaction_timestamp()
               FROM platform.current_policy_roles AS r
              WHERE (g.tenant_id, g.environment_id, g.role_id)
                    = (r.tenant_id, r.environment_id, r.role_id)
                AND (g.tenant_id, g.environment_id, g.permission_id) = ($1,$2,$3)
                AND r.role_key='local-demo-full-release' AND g.revoked_at IS NULL`, [
                    tenantId,
                    environmentId,
                    `${agent_world_js_1.NS}:permission.purchase_order_line_amend`,
                ]);
                strict_1.default.equal(revoked.rowCount, 1);
            }
            finally {
                await admin.end();
            }
            const as = (actor) => new index_js_1.OperationsAgentSession({
                immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
                // The panel's act-then-undo (a host option since the end review X6).
                autoApproveReversible: true,
                runtime: world.runtime,
                personHeaders: { cookie: `northstar-demo-actor=${actor}` },
                companyId: agent_world_js_1.COMPANY,
                businessCalendar: agent_world_js_1.BUSINESS_CALENDAR,
                approve: () => Promise.resolve(false),
            });
            const buyer = as('buyer');
            const manager = as('manager');
            const onlyManager = [managerOnly];
            const found = async (agent) => (await agent.call('erp_discover', {
                mode: 'search',
                search: 'purchase_order_line_amend',
                limit: 30,
            })).content.results?.map((entry) => entry.id) ?? [];
            strict_1.default.ok(!(await found(buyer)).includes(managerOnly));
            strict_1.default.ok((await found(manager)).includes(managerOnly));
            const buyerLoads = (await buyer.call('erp_discover', {
                mode: 'contracts',
                canonicalIds: onlyManager,
            })).content;
            strict_1.default.deepEqual(buyerLoads.contracts.map((entry) => entry.outcome), onlyManager.map(() => 'denied'));
            const managerLoads = (await manager.call('erp_discover', {
                mode: 'contracts',
                canonicalIds: onlyManager,
            })).content;
            strict_1.default.deepEqual(managerLoads.contracts.map((entry) => entry.operationId), onlyManager);
            // AGENT-3 slice 1: the business map is filtered the same way, per
            // person, through the routed gateways' eligibility previews.
            const buyerMap = await buyer.businessMap();
            const managerMap = await manager.businessMap();
            for (const id of onlyManager) {
                const local = id.slice(id.lastIndexOf('.') + 1);
                strict_1.default.doesNotMatch(buyerMap, new RegExp(`\\b${local}\\b`, 'u'));
                strict_1.default.match(managerMap, new RegExp(`\\b${local}\\b`, 'u'));
            }
            // The terminal refuses a foreign release and never activates one: it
            // reads the pointer, compares, and leaves the pointer where it was.
            const compiledRoot = (0, agent_release_guard_js_1.compiledReleaseRoot)(await (0, composition_root_js_1.readCompiledApplication)());
            const target = {
                databaseUrl: world.databaseUrl,
                tenantSlug: world.tenantSlug,
            };
            const served = await (0, active_release_root_js_1.readActiveRelease)(target);
            strict_1.default.equal(served?.releaseRoot, compiledRoot);
            strict_1.default.equal(served?.customized, false);
            strict_1.default.deepEqual(await (0, agent_release_guard_js_1.checkTerminalRelease)({ ...target, compiledRoot }), { kind: 'match' });
            const foreign = 'ab'.repeat(32);
            const refusedRelease = await (0, agent_release_guard_js_1.checkTerminalRelease)({
                ...target,
                compiledRoot: foreign,
            });
            strict_1.default.equal(refusedRelease.kind, 'differs');
            strict_1.default.match(JSON.stringify(refusedRelease), new RegExp(`${compiledRoot.slice(0, 12)}.*${foreign.slice(0, 12)}`, 'u'));
            strict_1.default.deepEqual(await (0, active_release_root_js_1.readActiveRelease)(target), served);
            strict_1.default.equal((await (0, agent_release_guard_js_1.checkTerminalRelease)({
                ...target,
                tenantSlug: 'no-such-tenant',
                compiledRoot,
            })).kind, 'not-installed');
        }
        finally {
            await world.close();
        }
    });
});
/**
 * Audit A1 (plan §9.4): a plan approved on one release never runs on
 * another. A customization activated after approval refuses the plan with a
 * replan result and writes nothing; a rollback between two steps stops the
 * plan before the second, and the result names what committed.
 */
(0, node_test_1.default)('a plan never runs on a release it was not planned on', { timeout: 1_800_000 }, async () => {
    await (0, agent_world_js_1.withAgentWorlds)('agent-release-pin', async (worlds) => {
        const world = await worlds.fresh('release-pin');
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl: world.databaseUrl,
            tenantSlug: world.tenantSlug,
        });
        try {
            const { cascade } = (0, arrange_js_1.ids)();
            const contact = async () => world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => (await world.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: (0, arrange_js_1.q)('party_get'),
                arguments: { recordId: cascade },
            })).records[0].values);
            let rollBackAfterFirst = false;
            // WRITE-FENCE-1 fix round F5: the next write is refused by the fence
            // (after the first, which commits), and the release view read after
            // it fails once.
            let fenceAfterFirst = 0;
            let failNextRun = false;
            const real = world.runtime.operationGateway;
            const realEntry = world.runtime.entry;
            const agent = new index_js_1.OperationsAgentSession({
                immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
                // The panel's act-then-undo (a host option since the end review X6).
                autoApproveReversible: true,
                runtime: {
                    entry: {
                        run: (...args) => {
                            if (failNextRun) {
                                failNextRun = false;
                                return Promise.reject(new Error('the release view is unavailable'));
                            }
                            return realEntry.run(...args);
                        },
                    },
                    operationMediation: world.runtime.operationMediation,
                    queryGateway: world.runtime.queryGateway,
                    operationGateway: {
                        previewTaskEligibility: (...args) => real.previewTaskEligibility(...args),
                        invoke: async (...args) => {
                            if (fenceAfterFirst > 0 && (fenceAfterFirst -= 1) === 0) {
                                failNextRun = true;
                                throw Object.assign(new Error('The live release changed before this change was saved'), { code: 'MODULE_WRITE_RELEASE_MOVED' });
                            }
                            const result = await real.invoke(...args);
                            if (rollBackAfterFirst) {
                                rollBackAfterFirst = false;
                                await opened.service.rollback();
                            }
                            return result;
                        },
                    },
                },
                personHeaders: { cookie: 'northstar-demo-actor=manager' },
                companyId: agent_world_js_1.COMPANY,
                businessCalendar: agent_world_js_1.BUSINESS_CALENDAR,
                approve: () => Promise.resolve(true),
            });
            await agent.call('erp_discover', {
                mode: 'resolve',
                canonicalIds: ['party'],
                search: arrange_js_1.NAMES.cascade,
            });
            const plan = async (patches) => {
                const planned = await agent.call('erp_plan', {
                    intents: patches.map((patch) => ({
                        operationId: 'party_update',
                        target: cascade,
                        patch,
                    })),
                });
                const planId = planned.content.planId;
                strict_1.default.equal(typeof planId, 'string', JSON.stringify(planned));
                return planId;
            };
            // Approved, then a customization goes live: nothing runs.
            const before = await contact();
            const first = await plan([{ contact_summary: 'Planned before' }]);
            const equipment = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/api/scripts/examples/equipment.json'), 'utf8'));
            const drafted = await opened.service.draft(equipment, 'declarativeEditor');
            strict_1.default.equal(drafted.status, 'drafted');
            if (drafted.status !== 'drafted')
                return;
            await opened.service.approve(drafted.patchId);
            await opened.service.activate(drafted.patchId);
            const refused = (await agent.call('erp_execute', {
                planId: first,
                executionIdempotencyKey: 'after-activation',
            })).content;
            strict_1.default.equal(refused.outcome, 'replan');
            strict_1.default.deepEqual(refused.committed, []);
            strict_1.default.deepEqual(await contact(), before);
            // Planned on the customized release; rolled back between steps.
            const second = await plan([
                { contact_summary: 'Step one' },
                { payment_terms: 'net_45' },
            ]);
            rollBackAfterFirst = true;
            const stopped = (await agent.call('erp_execute', {
                planId: second,
                executionIdempotencyKey: 'rolled-back-between',
            })).content;
            strict_1.default.equal(stopped.outcome, 'replan');
            strict_1.default.deepEqual(stopped.committed.map((entry) => entry.step), [1]);
            const after = await contact();
            strict_1.default.equal(after[(0, arrange_js_1.f)('party_contact_summary')], 'Step one');
            strict_1.default.equal(after[(0, arrange_js_1.f)('party_payment_terms')], before[(0, arrange_js_1.f)('party_payment_terms')]);
            // WRITE-FENCE-1 fix round F5: step 1 commits, step 2 is refused by
            // the write fence, and the release view read after it fails. The
            // partial execution was saved before that read, so the answer and a
            // same-key retry both report step 1 committed and step 2 not run.
            const third = await plan([
                { contact_summary: 'Fenced step one' },
                { payment_terms: 'net_45' },
            ]);
            fenceAfterFirst = 2;
            const fenced = (await agent.call('erp_execute', {
                planId: third,
                executionIdempotencyKey: 'fenced-second',
            })).content;
            const retried = (await agent.call('erp_execute', {
                planId: third,
                executionIdempotencyKey: 'fenced-second',
            })).content;
            strict_1.default.deepEqual(retried.steps?.map((entry) => entry.outcome), ['succeeded', 'not-run'], `the partial execution was not saved before the release view was refreshed: ${JSON.stringify({ fenced, retried })}`);
            strict_1.default.equal(fenced.outcome, 'stopped', JSON.stringify(fenced));
            const fencedAfter = await contact();
            strict_1.default.equal(fencedAfter[(0, arrange_js_1.f)('party_contact_summary')], 'Fenced step one');
            strict_1.default.equal(fencedAfter[(0, arrange_js_1.f)('party_payment_terms')], before[(0, arrange_js_1.f)('party_payment_terms')]);
        }
        finally {
            await opened.close();
            await world.close();
        }
    });
});
