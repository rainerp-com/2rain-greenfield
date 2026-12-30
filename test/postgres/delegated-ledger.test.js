"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-312 (estimate 123 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const ai_employees_js_1 = require("../../packages/postgres-provider/src/ai-employees.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const buyer = { headers: { cookie: 'northstar-demo-actor=buyer' } };
const owner = { headers: { cookie: 'northstar-demo-actor=manager' } };
const close = {
    date: '2026-01-31',
    expectedPrior: '',
    span: 'period',
    acknowledged: '',
};
const reopen = {
    date: '2026-01-15',
    expectedPrior: close.date,
    reason: 'Late supplier bill',
};
(0, node_test_1.default)("TRAIN-10: a delegated ledger move needs the asking person's engine grants", async (t) => {
    await (0, agent_world_js_1.withAgentWorlds)('delegated-ledger', async (worlds) => {
        for (const scenario of [
            {
                name: "delegated close requires the asking person's journal read grant",
                action: 'close',
                args: close,
                permission: 'journal_read',
                refusal: 'ledger.closeCoverageUnknown',
                message: 'delegated close borrowed journal read',
            },
            {
                name: "delegated reopen requires the asking person's ledger grant",
                action: 'reopen',
                args: reopen,
                permission: 'books_reopen',
                refusal: 'ledger.unavailable',
                message: 'delegated reopen borrowed ledger reopen',
            },
        ]) {
            await t.test(scenario.name, async () => {
                const world = await worlds.fresh('ledger-' + scenario.action);
                const pool = new pg_1.default.Pool({ connectionString: world.databaseUrl });
                try {
                    const { runtime } = world;
                    const { tenantId, environmentId, principalId } = runtime.identity;
                    const company = (0, node_crypto_1.randomUUID)();
                    const created = await world.invoke('legal_entity_create', {
                        recordId: company,
                        relations: {},
                        values: {
                            [agent_world_js_1.NS + ':field.legal_entity_name']: 'Ledger delegation',
                            [agent_world_js_1.NS + ':field.legal_entity_code']: 'DELEGATE',
                            [agent_world_js_1.NS + ':field.legal_entity_is_default']: false,
                            [agent_world_js_1.NS + ':field.legal_entity_status']: agent_world_js_1.NS + ':option.legal_entity_status_active',
                        },
                    });
                    strict_1.default.equal(created.outcome, 'succeeded');
                    const companyView = await runtime.entry.run(buyer, (view) => runtime.queryGateway.invoke(view, {
                        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                        queryId: agent_world_js_1.NS + ':query.legal_entity_get',
                        arguments: { recordId: company },
                    }));
                    strict_1.default.equal(companyView.records[0]?.recordId, company);
                    const target = {
                        recordId: company,
                        expectedRevision: companyView.records[0].revision,
                    };
                    const started = await world.invoke('bookkeeping_books_start_set', {
                        ...target,
                        arguments: { date: '2026-01-01', expectedPrior: '' },
                    });
                    strict_1.default.equal(started.outcome, 'succeeded');
                    if (scenario.action === 'reopen') {
                        const closed = await world.invoke('bookkeeping_books_close', {
                            ...target,
                            arguments: close,
                        });
                        strict_1.default.equal(closed.outcome, 'succeeded');
                    }
                    const ai = runtime.aiEmployees;
                    const agent = await ai.create(owner, 'Rae');
                    await ai.assignRole(owner, agent, 'local-demo-manager', null);
                    const employee = await ai.open(buyer, agent, company);
                    const local = 'bookkeeping_books_' + scenario.action;
                    const operationId = agent_world_js_1.NS + ':operation.' + local;
                    const input = { ...target, arguments: scenario.args };
                    const delegated = () => employee.entry.run({
                        ...buyer,
                        arguments: { [ai_employees_js_1.AI_APPROVED_BY_PERSON_ARGUMENT]: true },
                    }, (view) => runtime.operationGateway.invoke(view, {
                        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId,
                        input,
                        idempotencyKey: (0, node_crypto_1.randomUUID)(),
                        confirmationGrant: runtime.operationMediation.issueOrdinaryGrant(view, operationId, input),
                    }, runtime.operationMediation.issueInvocation(view, 'AGENT')));
                    const scope = [tenantId, environmentId, company];
                    const boundary = async () => (await pool.query(`SELECT to_char(c.closed_through,'YYYY-MM-DD') AS day,
                      (SELECT count(*)::integer FROM platform.boundary_lock_events b
                        WHERE (b.tenant_id,b.environment_id,b.scope_id) = ($1,$2,$3)
                          AND b.owner_engine = 'northstar.ledger' AND b.boundary = 'closedThrough') AS events
                 FROM platform.ledger_companies c
                WHERE (c.tenant_id,c.environment_id,c.company_id) = ($1,$2,$3)`, scope)).rows[0];
                    const before = await boundary();
                    strict_1.default.deepEqual(before, {
                        day: scenario.args.expectedPrior || null,
                        events: scenario.action === 'close' ? 0 : 1,
                    });
                    // Introduce the mismatch below the gateway. The real approval and
                    // invocation stay with the buyer throughout. The first probe lends
                    // the manager's active session at consumption. The second substitutes
                    // another session of the same buyer only on the audit row.
                    const mismatch = async (stage) => {
                        const grant = stage === 'grant';
                        const other = await ai.open(grant ? owner : buyer, agent, company);
                        strict_1.default.notEqual(other.issuanceId, employee.issuanceId);
                        const table = grant
                            ? 'ledger_approval_grants'
                            : 'trust_action_invocations';
                        try {
                            await pool.query(`
                CREATE FUNCTION platform.test_change_issuance() RETURNS trigger LANGUAGE plpgsql AS $$
                BEGIN
                  ${grant
                                ? "PERFORM set_config('north_star.ai_issuance_id', TG_ARGV[0], true);"
                                : 'NEW.delegation_id := TG_ARGV[0]::uuid;'}
                  RETURN NEW;
                END $$;
                CREATE TRIGGER aaa_change_issuance BEFORE ${grant ? 'UPDATE' : 'INSERT'}
                  ON platform.${table} FOR EACH ROW
                  EXECUTE FUNCTION platform.test_change_issuance('${other.issuanceId}');
              `);
                            try {
                                await strict_1.default.rejects(delegated(), {
                                    message: grant
                                        ? 'ledger.approvalDelegation'
                                        : 'ledger.receiptUnverified',
                                }, 'delegated reopen accepted a different ' +
                                    stage +
                                    ' issuance');
                                strict_1.default.deepEqual(await boundary(), before);
                            }
                            finally {
                                await pool.query(`DROP TRIGGER aaa_change_issuance ON platform.${table};
                  DROP FUNCTION platform.test_change_issuance()`);
                            }
                        }
                        finally {
                            await other.end();
                        }
                    };
                    // Keep both application permissions and the employee's separate
                    // manager role intact. Only the buyer's engine grant changes.
                    const permission = 'northstar.ledger:permission.' + scenario.permission;
                    const revoked = await pool.query(`UPDATE platform.current_policy_permission_grants g SET revoked_at = clock_timestamp()
              FROM platform.current_policy_roles r
             WHERE (r.tenant_id,r.environment_id,r.role_id) = (g.tenant_id,g.environment_id,g.role_id)
               AND (g.tenant_id,g.environment_id,g.permission_id) = ($1,$2,$3)
               AND r.role_key = 'local-demo-full-release' AND g.revoked_at IS NULL
             RETURNING g.role_id`, [tenantId, environmentId, permission]);
                    strict_1.default.equal(revoked.rowCount, 1);
                    try {
                        await strict_1.default.rejects(world.invoke(local, input, { actor: 'buyer' }), { message: scenario.refusal });
                        strict_1.default.deepEqual(await boundary(), before);
                        await strict_1.default.rejects(delegated(), { message: scenario.refusal }, scenario.message);
                        strict_1.default.deepEqual(await boundary(), before, scenario.message);
                        if (scenario.action === 'reopen')
                            await mismatch('grant');
                    }
                    finally {
                        const restored = await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = NULL
                WHERE (tenant_id,environment_id,permission_id,role_id) = ($1,$2,$3,$4)`, [tenantId, environmentId, permission, revoked.rows[0].role_id]);
                        strict_1.default.equal(restored.rowCount, 1);
                    }
                    if (scenario.action === 'reopen')
                        await mismatch('receipt');
                    // The same issuance and the same approval path now commit exactly once.
                    const result = await delegated();
                    strict_1.default.equal(result.outcome, 'succeeded');
                    strict_1.default.deepEqual(await boundary(), {
                        day: scenario.args.date,
                        events: before.events + 1,
                    });
                    const audit = await pool.query(`SELECT b.action, b.principal_id, i.approving_human_id, i.delegation_id
               FROM platform.boundary_lock_events b
               JOIN platform.trust_action_invocations i USING (tenant_id, environment_id, invocation_id)
              WHERE (b.tenant_id,b.environment_id,b.scope_id,b.invocation_id) = ($1,$2,$3,$4)
                AND i.outcome = 'SUCCEEDED' AND i.channel = 'AGENT' AND i.execution_principal_kind = 'AGENT'`, [...scope, result.trust.invocationId]);
                    strict_1.default.deepEqual(audit.rows, [
                        {
                            action: scenario.action,
                            principal_id: agent,
                            approving_human_id: principalId,
                            delegation_id: employee.issuanceId,
                        },
                    ]);
                    await employee.end();
                }
                finally {
                    await pool.end();
                    await world.close();
                }
            });
        }
    });
});
