"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-552 (estimate 246 s)
/**
 * TIME-TOTALS-1 on PostgreSQL (docs/design-notes/TIME-TOTALS-1-DESIGN.md;
 * FAB-GAPS-3 §5 F4 with the design read's amendments). A Repair order's
 * "Actual hours" over its clocked time and a Job's "Actual hours" that adds
 * its repair orders' hours, read through the serving get, under the real
 * grants, on one world. Every test makes its own records.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const workflow_gateway_js_1 = require("../../packages/postgres-provider/src/workflow-gateway.js");
const workflow_execution_js_1 = require("../../packages/postgres-provider/src/workflow-execution.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const time_totals_fixture_js_1 = require("../helpers/time-totals-fixture.js");
const { escapeIdentifier } = pg_1.default;
const T = (hhmm) => `2031-05-06T${hhmm}:00Z`;
let shared;
function world() {
    shared ??= (async () => {
        const w = await (0, time_clock_world_js_1.timeWorld)('time-totals', (0, time_totals_fixture_js_1.timeTotalsRelease)());
        await w.link(w.ana);
        await w.link(w.ben);
        let minute = 0;
        /** Moves the server clock strictly forward by `minutes`. */
        const at = async (minutes) => {
            minute += minutes;
            await w.clock(new Date(Date.parse(T('06:00')) + minute * 60_000).toISOString());
        };
        await at(0);
        return { w, at };
    })();
    return shared;
}
async function job(w, name, planned) {
    const recordId = (0, node_crypto_1.randomUUID)();
    const made = await w.world.invoke(`${time_totals_fixture_js_1.JOB}_create`, {
        recordId,
        legalEntityId: agent_world_js_1.COMPANY,
        values: {
            [`${agent_world_js_1.NS}:field.${time_totals_fixture_js_1.JOB}_name`]: name,
            ...(planned ? { [time_totals_fixture_js_1.JOB_PLAN]: planned } : {}),
        },
        relations: {},
    });
    strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return recordId;
}
async function order(w, name, jobId, company = agent_world_js_1.COMPANY, parentOrder) {
    const recordId = (0, node_crypto_1.randomUUID)();
    const made = await w.world.invoke(`${time_clock_world_js_1.REPAIR}_create`, {
        recordId,
        legalEntityId: company,
        values: { [`${agent_world_js_1.NS}:field.${time_clock_world_js_1.REPAIR}_name`]: name },
        relations: {
            ...(jobId ? { [time_totals_fixture_js_1.JOB_LINK]: jobId } : {}),
            ...(parentOrder ? { [time_totals_fixture_js_1.ORDER_PARENT_LINK]: parentOrder } : {}),
        },
    });
    strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return recordId;
}
/** Clocks `who` in and out on the record for `minutes`, closed. */
async function clocked(w, at, recordId, minutes, who = w.ana) {
    await at(1);
    const opened = await w.clockIn(who, time_clock_world_js_1.REPAIR, recordId);
    strict_1.default.equal(opened.state, 'open', JSON.stringify(opened));
    await at(minutes);
    const closed = await w.clockOut(who, time_clock_world_js_1.REPAIR, recordId, String(opened.entryId), 1);
    strict_1.default.equal(closed.seconds, minutes * 60, JSON.stringify(closed));
}
async function read(w, actor, local, recordId, company = agent_world_js_1.COMPANY, snapshot = false) {
    const once = () => w.run(actor, async (view) => {
        const result = await w.world.runtime.queryGateway.invoke(view, {
            schemaVersion: 'northstar.semantic-query-request/v1',
            queryId: (0, time_totals_fixture_js_1.GET)(local),
            arguments: { recordId, [(0, time_totals_fixture_js_1.GET_SCOPE)(local)]: company },
        });
        strict_1.default.equal(result.outcome, 'exact', JSON.stringify(result));
        const record = result.records[0];
        return {
            values: record.values,
            withheld: record.withheldFieldIds ?? [],
        };
    });
    // A record page reads inside one read snapshot (SPEED-1), as the app does.
    return snapshot ? w.world.runtime.readSnapshot(() => once()) : once();
}
/** Moves the person to a role with every demo grant except the Time list's. */
async function withoutTimeRead(w, who) {
    const role = (0, node_crypto_1.randomUUID)();
    await w.admin.query(`INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)`, [w.tenant, w.environment, role, `time-totals-no-time-${role}`]);
    await w.admin.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT g.tenant_id,g.environment_id,$3,g.permission_id,g.resource_id
         FROM platform.current_policy_permission_grants g
         JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
        WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$4) AND m.revoked_at IS NULL AND g.revoked_at IS NULL
          AND g.permission_id <> $5
       ON CONFLICT DO NOTHING`, [w.tenant, w.environment, role, who.principal, (0, time_clock_world_js_1.ENTRIES_PERMISSION)(time_clock_world_js_1.REPAIR)]);
    await w.admin.query(`UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`, [w.tenant, w.environment, who.principal]);
    await w.admin.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES($1,$2,gen_random_uuid(),$3,$4,NULL)`, [w.tenant, w.environment, who.principal, role]);
    return async () => {
        await w.admin.query(`UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
          WHERE (tenant_id,environment_id,principal_id,role_id)=($1,$2,$3,$4) AND revoked_at IS NULL`, [w.tenant, w.environment, who.principal, role]);
        await (0, time_clock_world_js_1.memberships)(w, who, [null]);
    };
}
(0, node_test_1.default)('a delegated get reads hours and entry count from a single snapshot', async (t) => {
    const query = pg_1.default.Client.prototype.query;
    let reads = 0;
    let barrier;
    // Install before world opens its connections. The request meter binds
    // each client’s query method at connect, and later tests reuse that pool.
    t.mock.method(pg_1.default.Client.prototype, 'query', function (...args) {
        const result = Reflect.apply(query, this, args);
        if (!barrier ||
            typeof args[0] !== 'string' ||
            !args[0].includes('FROM platform.time_seconds_for_records('))
            return result;
        return result.then(async (rows) => {
            if (++reads === 1)
                await barrier();
            return rows;
        });
    });
    const { w, at } = await world();
    const ro = await order(w, 'RO-SNAPSHOT');
    const ai = w.world.runtime.aiEmployees;
    const owner = (0, time_clock_world_js_1.headers)('manager');
    const person = (0, time_clock_world_js_1.headers)('buyer');
    const agent = await ai.create(owner, 'Sam');
    await ai.assignRole(owner, agent, 'local-demo-manager', null);
    const employee = await ai.open(person, agent, agent_world_js_1.COMPANY);
    try {
        // Park the reader after the first total has returned. Commit the other
        // writer's 30 minutes before allowing the second SQL statement.
        barrier = () => (0, request_context_js_1.detachedFromReadSnapshot)(() => clocked(w, at, ro, 30));
        const get = () => employee.entry.run(person, async (view) => {
            const result = await w.world.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: (0, time_totals_fixture_js_1.GET)(time_clock_world_js_1.REPAIR),
                arguments: { recordId: ro, [(0, time_totals_fixture_js_1.GET_SCOPE)(time_clock_world_js_1.REPAIR)]: agent_world_js_1.COMPANY },
            });
            const values = result.records[0].values;
            return [values[time_totals_fixture_js_1.ORDER_HOURS], values[time_totals_fixture_js_1.ORDER_ENTRIES]];
        });
        strict_1.default.deepEqual(await get(), ['0.0', '0'], 'one get mixed hours and entries across a clock-out');
        strict_1.default.ok(reads >= 2);
        strict_1.default.deepEqual(await get(), ['0.5', '1']);
    }
    finally {
        barrier = undefined;
        await employee.end();
    }
});
(0, node_test_1.default)('C-F4b / C-F4d: a record shows the hours of its ended entries, seconds summed and rounded once; an open clock is not counted', async () => {
    const { w, at } = await world();
    const ro = await order(w, 'RO-HOURS');
    for (let i = 0; i < 3; i += 1)
        await clocked(w, at, ro, 20);
    // Ben's clock stays open on it while the total is read.
    await at(1);
    const open = await w.clockIn(w.ben, time_clock_world_js_1.REPAIR, ro);
    strict_1.default.equal(open.state, 'open');
    await at(45);
    const shown = await read(w, 'manager', time_clock_world_js_1.REPAIR, ro);
    strict_1.default.deepEqual(shown.withheld, []);
    // 3 x 20 min = 3600 s = 1.0 h; three rounded 0.3 h would be 0.9.
    strict_1.default.equal(shown.values[time_totals_fixture_js_1.ORDER_ENTRIES], '3', 'an open clock was counted');
    strict_1.default.equal(shown.values[time_totals_fixture_js_1.ORDER_HOURS], '1.0', 'the hours were rounded per entry, not once');
    await w.settle();
    const after = await read(w, 'manager', time_clock_world_js_1.REPAIR, ro);
    strict_1.default.equal(after.values[time_totals_fixture_js_1.ORDER_HOURS], '1.8', 'the closed clock counts');
    strict_1.default.equal(after.values[time_totals_fixture_js_1.ORDER_ENTRIES], '4');
});
(0, node_test_1.default)('C-F4d: a job adds its repair orders’ clocked seconds and rounds once; its % of plan divides that total', async () => {
    const { w, at } = await world();
    const j = await job(w, 'JOB-ROLLUP', '2');
    for (const name of ['RO-R1', 'RO-R2', 'RO-R3']) {
        const ro = await order(w, name, j);
        await clocked(w, at, ro, 20);
        strict_1.default.equal((await read(w, 'manager', time_clock_world_js_1.REPAIR, ro)).values[time_totals_fixture_js_1.ORDER_HOURS], '0.3');
    }
    const shown = await read(w, 'manager', time_totals_fixture_js_1.JOB, j);
    strict_1.default.deepEqual(shown.withheld, []);
    strict_1.default.equal(shown.values[time_totals_fixture_js_1.JOB_HOURS], '1.0', 'the job added rounded hours, not seconds');
    strict_1.default.equal(shown.values[time_totals_fixture_js_1.JOB_PERCENT], '50');
    const empty = await read(w, 'manager', time_totals_fixture_js_1.JOB, await job(w, 'JOB-EMPTY'));
    strict_1.default.equal(empty.values[time_totals_fixture_js_1.JOB_HOURS], '0.0');
});
(0, node_test_1.default)('C-F4c: a reader without the Time list permission sees the record, and its hours and the job’s are Hidden, never 0', async (t) => {
    const { w, at } = await world();
    const j = await job(w, 'JOB-HIDDEN', '4');
    const ro = await order(w, 'RO-HIDDEN', j);
    await clocked(w, at, ro, 30);
    const empty = await job(w, 'JOB-EMPTY-HIDDEN');
    // Deliberately let the outer policy through to exercise the independent
    // SQL withholding controls. The workflow case below tests that policy.
    const authorize = current_policy_js_1.PostgresCurrentPolicyGateway.prototype.authorize;
    t.mock.method(current_policy_js_1.PostgresCurrentPolicyGateway.prototype, 'authorize', async function (request) {
        const result = await authorize.call(this, request);
        return request.permissionId === (0, time_clock_world_js_1.ENTRIES_PERMISSION)(time_clock_world_js_1.REPAIR)
            ? { ...result, decision: 'ALLOW' }
            : result;
    });
    const restore = await withoutTimeRead(w, w.ben);
    try {
        const shown = await read(w, 'buyer', time_clock_world_js_1.REPAIR, ro);
        strict_1.default.ok(shown.withheld.includes(time_totals_fixture_js_1.ORDER_HOURS), 'a reader without the time permission saw the hours');
        strict_1.default.ok(shown.withheld.includes(time_totals_fixture_js_1.ORDER_ENTRIES));
        strict_1.default.equal(Object.hasOwn(shown.values, time_totals_fixture_js_1.ORDER_HOURS), false);
        strict_1.default.equal(shown.values[`${agent_world_js_1.NS}:field.${time_clock_world_js_1.REPAIR}_name`], 'RO-HIDDEN');
        const total = await read(w, 'buyer', time_totals_fixture_js_1.JOB, j);
        strict_1.default.ok(total.withheld.includes(time_totals_fixture_js_1.JOB_HOURS), 'a reader without the time permission saw the job hours');
        // The % of plan reads the withheld total, so it is withheld too.
        strict_1.default.ok(total.withheld.includes(time_totals_fixture_js_1.JOB_PERCENT));
        strict_1.default.equal(Object.hasOwn(total.values, time_totals_fixture_js_1.JOB_HOURS), false);
        // A job with no repair orders is decided by the permission too: Hidden.
        const none = await read(w, 'buyer', time_totals_fixture_js_1.JOB, empty);
        strict_1.default.ok(none.withheld.includes(time_totals_fixture_js_1.JOB_HOURS), 'an empty job showed 0 to a reader without the time permission');
    }
    finally {
        await restore();
    }
    strict_1.default.equal((await read(w, 'buyer', time_clock_world_js_1.REPAIR, ro)).values[time_totals_fixture_js_1.ORDER_HOURS], '0.5');
});
(0, node_test_1.default)('delegated time totals honor the requesting person and issuance company', async () => {
    const { w, at } = await world();
    const j = await job(w, 'JOB-DELEGATED', '1');
    const ro = await order(w, 'RO-DELEGATED', j);
    await clocked(w, at, ro, 30);
    const ai = w.world.runtime.aiEmployees;
    const owner = (0, time_clock_world_js_1.headers)('manager');
    const person = (0, time_clock_world_js_1.headers)('buyer');
    const agent = await ai.create(owner, 'Remy');
    await ai.assignRole(owner, agent, 'local-demo-manager', null);
    const employee = await ai.open(person, agent, agent_world_js_1.COMPANY);
    const delegated = (local, recordId) => employee.entry.run(person, async (view) => {
        const result = await w.world.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: (0, time_totals_fixture_js_1.GET)(local),
            arguments: { recordId, [(0, time_totals_fixture_js_1.GET_SCOPE)(local)]: agent_world_js_1.COMPANY },
        });
        strict_1.default.equal(result.outcome, 'exact', JSON.stringify(result));
        strict_1.default.equal(result.records[0]?.recordId, recordId);
        return result.records[0];
    });
    // Both principals have an unrestricted grant. Calling the actual reader
    // below the gateway isolates the issuance's own company boundary.
    const seconds = (company) => employee.entry.run(person, (view) => (0, request_context_js_1.withTrustedRequestRead)(w.runtimePool, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), async (client) => (await client.query('SELECT seconds::text FROM platform.time_seconds_for_records($1,$2,$3,$4,$5,$6)', [
        view.release.releaseId,
        (0, time_clock_world_js_1.ENTRIES_PERMISSION)(time_clock_world_js_1.REPAIR),
        agent_world_js_1.NS + ':entity.' + time_clock_world_js_1.REPAIR,
        [ro],
        [company],
        [true],
    ])).rows));
    try {
        strict_1.default.equal((await delegated(time_clock_world_js_1.REPAIR, ro)).values[time_totals_fixture_js_1.ORDER_HOURS], '0.5');
        const restore = await withoutTimeRead(w, w.ben);
        try {
            strict_1.default.deepEqual(await seconds(agent_world_js_1.COMPANY), [], 'an employee showed hours the person could not see');
            const direct = await delegated(time_clock_world_js_1.REPAIR, ro);
            strict_1.default.ok(direct.withheldFieldIds?.includes(time_totals_fixture_js_1.ORDER_HOURS), 'an employee showed hours the person could not see');
            strict_1.default.ok(direct.withheldFieldIds?.includes(time_totals_fixture_js_1.ORDER_ENTRIES));
            strict_1.default.equal(Object.hasOwn(direct.values, time_totals_fixture_js_1.ORDER_HOURS), false);
            const parent = await delegated(time_totals_fixture_js_1.JOB, j);
            strict_1.default.ok(parent.withheldFieldIds?.includes(time_totals_fixture_js_1.JOB_HOURS));
            strict_1.default.ok(parent.withheldFieldIds?.includes(time_totals_fixture_js_1.JOB_PERCENT));
            strict_1.default.equal(Object.hasOwn(parent.values, time_totals_fixture_js_1.JOB_HOURS), false);
        }
        finally {
            await restore();
        }
        strict_1.default.equal((await delegated(time_totals_fixture_js_1.JOB, j)).values[time_totals_fixture_js_1.JOB_HOURS], '0.5');
        strict_1.default.deepEqual(await seconds(agent_world_js_1.COMPANY), [{ seconds: '1800' }]);
        strict_1.default.deepEqual(await seconds(w.companyB), [], 'an issuance read time outside its company');
    }
    finally {
        await employee.end();
    }
});
(0, node_test_1.default)('a full time roll-up admits 100000 children plus its uncounted parent', async () => {
    const { w } = await world();
    // Use repeated children to exercise the SQL array limit independently
    // of record construction. Grouping returns the child and the parent.
    await w.asRuntime('manager', async (client, view) => {
        const count = async (includeParent) => (await client.query(`SELECT count(*)::integer AS n FROM platform.time_seconds_for_records(
          $1,$2,$3,array_fill($4::uuid, ARRAY[100000]) || $5::uuid,
          array_fill($6::uuid, ARRAY[100001]),array_fill(true, ARRAY[100000]) || $7::boolean)`, [
            view.release.releaseId,
            (0, time_clock_world_js_1.ENTRIES_PERMISSION)(time_clock_world_js_1.REPAIR),
            agent_world_js_1.NS + ':entity.' + time_clock_world_js_1.REPAIR,
            (0, node_crypto_1.randomUUID)(),
            (0, node_crypto_1.randomUUID)(),
            agent_world_js_1.COMPANY,
            includeParent,
        ])).rows[0].n;
        strict_1.default.equal(await count(false), 2, 'the parent displaced the last allowed child');
        strict_1.default.equal(await count(true), 0, 'the extra slot counted an additional child');
    });
});
(0, node_test_1.default)('workflow result excludes clocked totals denied at activation or revoked later', async () => {
    const { w, at } = await world();
    const j = await job(w, 'JOB-WORKFLOW', '2');
    const ro = await order(w, 'RO-WORKFLOW', j);
    await clocked(w, at, ro, 30);
    const gateway = new workflow_gateway_js_1.PostgresWorkflowGateway(w.runtimePool, [], null);
    const who = {
        tenantId: w.tenant,
        environmentId: w.environment,
        principalId: w.ana.principal,
    };
    const view = await gateway.loadView(who);
    const grants = (await w.admin.query(`SELECT g.permission_id,g.resource_id,m.legal_entity_id,m.role_id
     FROM platform.current_policy_permission_grants g
     JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
     WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
       AND g.revoked_at IS NULL AND m.revoked_at IS NULL`, [w.tenant, w.environment, w.ben.principal])).rows;
    const pin = {
        tenant_id: w.tenant,
        environment_id: w.environment,
        trigger_principal_id: w.ben.principal,
        legal_entity_id: agent_world_js_1.COMPANY,
        trigger_record_id: ro,
        record_type: null,
        event_id: (0, node_crypto_1.randomUUID)(),
        kind: null,
        from_state: null,
        to_state: null,
        fact_id: null,
        subject_id: null,
        run_id: (0, node_crypto_1.randomUUID)(),
        instance_id: (0, node_crypto_1.randomUUID)(),
        pointer_id: view.pointer.pointerId,
        release_id: view.release.releaseId,
        release_root: view.release.contentHash,
        initial_fence: String(view.pointer.fence),
        execution_fence: String(view.pointer.fence),
        automation_principal_id: w.ana.principal,
        approver_id: w.ben.principal,
        grants: { queries: [(0, time_totals_fixture_js_1.GET)(time_clock_world_js_1.REPAIR), (0, time_totals_fixture_js_1.GET)(time_totals_fixture_js_1.JOB)], operations: [] },
        unattended_operations: {},
        approver_grants: grants.map((g) => [
            g.permission_id,
            g.resource_id,
            g.legal_entity_id,
            g.role_id,
        ]),
    };
    // The gateway output is the value handed to persistEffectResult. Use its
    // actual serialized values for both own and nested reads.
    const values = async (run, local, recordId) => {
        const payload = await gateway.dispatch(run, {
            kind: 'query',
            id: (0, time_totals_fixture_js_1.GET)(local),
            input: { recordId, [(0, time_totals_fixture_js_1.GET_SCOPE)(local)]: agent_world_js_1.COMPANY },
        }, (0, node_crypto_1.randomUUID)());
        const result = JSON.parse((0, index_js_1.canonicalize)(payload));
        strict_1.default.equal(result.records[0]?.recordId, recordId);
        return result.records[0].values;
    };
    const allowed = async () => {
        strict_1.default.equal((await values(pin, time_clock_world_js_1.REPAIR, ro))[time_totals_fixture_js_1.ORDER_HOURS], '0.5');
        strict_1.default.equal((await values(pin, time_totals_fixture_js_1.JOB, j))[time_totals_fixture_js_1.JOB_HOURS], '0.5');
    };
    const denied = async (run) => {
        const own = await values(run, time_clock_world_js_1.REPAIR, ro);
        strict_1.default.equal(Object.hasOwn(own, time_totals_fixture_js_1.ORDER_HOURS), false, 'workflow received forbidden clocked hours');
        strict_1.default.equal(Object.hasOwn(own, time_totals_fixture_js_1.ORDER_ENTRIES), false);
        const parent = await values(run, time_totals_fixture_js_1.JOB, j);
        strict_1.default.equal(Object.hasOwn(parent, time_totals_fixture_js_1.JOB_HOURS), false, 'workflow received forbidden child hours');
        strict_1.default.equal(Object.hasOwn(parent, time_totals_fixture_js_1.JOB_PERCENT), false);
    };
    await allowed();
    await denied({
        ...pin,
        approver_grants: pin.approver_grants.filter(([p]) => p !== (0, time_clock_world_js_1.ENTRIES_PERMISSION)(time_clock_world_js_1.REPAIR)),
    });
    // Revoke only the pinned time grant on the existing role. Changing roles
    // here would invalidate the workflow's own GET and mask a time leak.
    const grant = grants.find((g) => g.permission_id === (0, time_clock_world_js_1.ENTRIES_PERMISSION)(time_clock_world_js_1.REPAIR));
    const change = (revoke) => w.admin.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=CASE WHEN $5 THEN clock_timestamp() ELSE NULL END
     WHERE (tenant_id,environment_id,role_id,permission_id)=($1,$2,$3,$4)`, [w.tenant, w.environment, grant.role_id, grant.permission_id, revoke]);
    strict_1.default.equal((await change(true)).rowCount, 1);
    try {
        await denied(pin);
    }
    finally {
        await change(false);
    }
    await allowed();
});
(0, node_test_1.default)('C-F4a: an entry of another company on the same record is never counted', async () => {
    const { w, at } = await world();
    const ro = await order(w, 'RO-WALL');
    await clocked(w, at, ro, 30);
    // A forged entry on this record id in company B, two days back (the
    // writer cannot make one: a record's company is fixed). It is not counted.
    await w.admin.query(`WITH model AS (SELECT * FROM platform.time_entry_revisions
                     WHERE tenant_id=$1 AND record_id=$2 LIMIT 1),
          entry AS (SELECT gen_random_uuid() AS id)
     , rev AS (
       INSERT INTO platform.time_entry_revisions
       SELECT m.tenant_id,m.environment_id,entry.id,1,m.block_id,$3::uuid,m.entity_id,m.record_id,m.principal_id,
              m.worker_entity_id,m.worker_record_id,m.started_at - interval '2 days',m.started_at - interval '2 days' + interval '2 hours',7200,m.work_day - 2,
              m.calendar_id,m.calendar_version,'closed','clockOut','clock','clock',m.actor_principal_id,m.recorded_at,
              NULL,m.release_id,gen_random_uuid(),m.invocation_id
         FROM model m, entry RETURNING *)
     INSERT INTO platform.time_entry_heads
       SELECT tenant_id,environment_id,entry_id,revision,state,principal_id,block_id,entity_id,record_id,company_id,started_at,ended_at FROM rev`, [w.tenant, ro, w.companyB]);
    const shown = await read(w, 'manager', time_clock_world_js_1.REPAIR, ro);
    strict_1.default.equal(shown.values[time_totals_fixture_js_1.ORDER_HOURS], '0.5', 'company B’s 2 h counted');
    strict_1.default.equal(shown.values[time_totals_fixture_js_1.ORDER_ENTRIES], '1');
});
/**
 * A company-A job with a company-A repair order (30 min) and, forged past the
 * storage key that refuses it, a company-B repair order (60 min) linked to it.
 */
async function foreignJob(w, at) {
    const j = await job(w, `JOB-WALL-${(0, node_crypto_1.randomUUID)().slice(0, 4)}`);
    await clocked(w, at, await order(w, 'RO-HOME', j), 30);
    const foreign = await order(w, 'RO-FOREIGN', undefined, w.companyB);
    await clocked(w, at, foreign, 60);
    const plan = (await w.admin.query(`SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
         FROM platform.active_release_pointers p
         JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
         JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
         JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
          AND blob.artifact_kind = 'projectionChunk'
        WHERE p.tenant_id = $1
          AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`, [w.tenant])).rows[0].plan;
    const orders = plan.entities.find((entity) => entity.entityId === `${agent_world_js_1.NS}:entity.${time_clock_world_js_1.REPAIR}`);
    const link = plan.relations.find((relation) => relation.relationId === time_totals_fixture_js_1.JOB_LINK).relationColumn.physicalName;
    // Storage refuses this link (its key carries the company), so it is
    // forged with the key's triggers off: the read must not trust storage.
    const forge = await w.admin.connect();
    try {
        await forge.query('BEGIN');
        await forge.query('SET LOCAL session_replication_role = replica');
        await forge.query(`UPDATE north_star_module.${escapeIdentifier(orders.physicalTableName)}
          SET ${escapeIdentifier(link)} = $1
        WHERE ${escapeIdentifier(orders.recordIdentity.column)} = $2`, [j, foreign]);
        await forge.query('COMMIT');
    }
    finally {
        forge.release();
    }
    return j;
}
(0, node_test_1.default)('C-F4a (roll-up): a job with a repair order in another company is Hidden even to a reader of both companies’ time', async () => {
    const { w, at } = await world();
    const j = await foreignJob(w, at);
    const wall = await read(w, 'manager', time_totals_fixture_js_1.JOB, j);
    strict_1.default.ok(wall.withheld.includes(time_totals_fixture_js_1.JOB_HOURS), 'the job summed a repair order of another company');
    strict_1.default.equal(Object.hasOwn(wall.values, time_totals_fixture_js_1.JOB_HOURS), false);
});
(0, node_test_1.default)('C-F4e: a job whose repair order’s time is withheld from the reader shows Hidden, never the partial sum', async () => {
    const { w, at } = await world();
    const j = await foreignJob(w, at);
    // Ana reads time in company A only: the foreign order's time is withheld.
    await (0, time_clock_world_js_1.memberships)(w, w.ana, [agent_world_js_1.COMPANY]);
    try {
        const partial = await read(w, 'manager', time_totals_fixture_js_1.JOB, j);
        strict_1.default.ok(partial.withheld.includes(time_totals_fixture_js_1.JOB_HOURS), 'the job showed a partial sum');
        strict_1.default.equal(Object.hasOwn(partial.values, time_totals_fixture_js_1.JOB_HOURS), false);
    }
    finally {
        await (0, time_clock_world_js_1.memberships)(w, w.ana, [null]);
    }
});
(0, node_test_1.default)('a record page reads clocked totals inside its read snapshot, for a permitted and a withheld reader', async () => {
    const { w, at } = await world();
    const j = await job(w, 'JOB-PAGE', '1');
    const ro = await order(w, 'RO-PAGE', j);
    await clocked(w, at, ro, 30);
    const own = await read(w, 'manager', time_clock_world_js_1.REPAIR, ro, agent_world_js_1.COMPANY, true);
    strict_1.default.equal(own.values[time_totals_fixture_js_1.ORDER_HOURS], '0.5');
    strict_1.default.equal(own.values[time_totals_fixture_js_1.ORDER_ENTRIES], '1');
    const rolled = await read(w, 'manager', time_totals_fixture_js_1.JOB, j, agent_world_js_1.COMPANY, true);
    strict_1.default.equal(rolled.values[time_totals_fixture_js_1.JOB_HOURS], '0.5');
    strict_1.default.equal(rolled.values[time_totals_fixture_js_1.JOB_PERCENT], '50');
    const restore = await withoutTimeRead(w, w.ben);
    try {
        const hidden = await read(w, 'buyer', time_clock_world_js_1.REPAIR, ro, agent_world_js_1.COMPANY, true);
        strict_1.default.ok(hidden.withheld.includes(time_totals_fixture_js_1.ORDER_HOURS));
        const hiddenJob = await read(w, 'buyer', time_totals_fixture_js_1.JOB, j, agent_world_js_1.COMPANY, true);
        strict_1.default.ok(hiddenJob.withheld.includes(time_totals_fixture_js_1.JOB_HOURS));
    }
    finally {
        await restore();
    }
});
(0, node_test_1.default)('confirm 1: a repair order under a repair order adds only its sub-orders’ hours, never its own, at every depth', async () => {
    const { w, at } = await world();
    const top = await order(w, 'RO-TOP');
    await clocked(w, at, top, 30);
    const a = await order(w, 'RO-SUB-A', undefined, agent_world_js_1.COMPANY, top);
    await clocked(w, at, a, 20);
    const b = await order(w, 'RO-SUB-B', undefined, agent_world_js_1.COMPANY, top);
    await clocked(w, at, b, 40);
    const leaf = await order(w, 'RO-LEAF', undefined, agent_world_js_1.COMPANY, a);
    await clocked(w, at, leaf, 60);
    const shown = await read(w, 'manager', time_clock_world_js_1.REPAIR, top);
    strict_1.default.deepEqual(shown.withheld, []);
    strict_1.default.equal(shown.values[time_totals_fixture_js_1.ORDER_HOURS], '0.5');
    // 20 + 40 min: never its own 30 min (1.5), never the leaf's 60 (2.0).
    strict_1.default.equal(shown.values[time_totals_fixture_js_1.ORDER_SUB_HOURS], '1.0', 'the roll-up added the totalling order’s own hours');
    // One level down: the leaf's 60 min only, never A's own 20 (1.3).
    const middle = await read(w, 'manager', time_clock_world_js_1.REPAIR, a);
    strict_1.default.equal(middle.values[time_totals_fixture_js_1.ORDER_HOURS], '0.3');
    strict_1.default.equal(middle.values[time_totals_fixture_js_1.ORDER_SUB_HOURS], '1.0', 'a sub-order’s roll-up added its own hours');
    // No sub-orders: zero, never its own 60 min, and still decided by the
    // permission (below).
    const bottom = await read(w, 'manager', time_clock_world_js_1.REPAIR, leaf);
    strict_1.default.equal(bottom.values[time_totals_fixture_js_1.ORDER_HOURS], '1.0');
    strict_1.default.equal(bottom.values[time_totals_fixture_js_1.ORDER_SUB_HOURS], '0.0', 'an order with no sub-orders showed its own hours');
    const restore = await withoutTimeRead(w, w.ben);
    try {
        for (const id of [top, leaf]) {
            const hidden = await read(w, 'buyer', time_clock_world_js_1.REPAIR, id);
            strict_1.default.ok(hidden.withheld.includes(time_totals_fixture_js_1.ORDER_SUB_HOURS));
            strict_1.default.equal(Object.hasOwn(hidden.values, time_totals_fixture_js_1.ORDER_SUB_HOURS), false);
        }
    }
    finally {
        await restore();
    }
});
/**
 * The Repair order's record page as the app renders it (inside one read
 * snapshot), with its two clocked totals placed on the page as an owner
 * places a field: the page call site of `clockedTotalCells`.
 */
async function page(w, actor, recordId) {
    return w.world.runtime.readSnapshot(() => w.run(actor, async (view) => {
        const found = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((surface) => surface.surfaceId === `${agent_world_js_1.NS}:surface.${time_clock_world_js_1.REPAIR}_detail`);
        strict_1.default.ok(found?.composition);
        const placed = (field, label, orderKey) => ({
            columnId: field.replace(':field.', ':column.'),
            label,
            orderKey,
            field,
            showWhenEmpty: true,
        });
        const surface = {
            ...found,
            composition: {
                ...found.composition,
                fields: [
                    ...found.composition.fields,
                    placed(time_totals_fixture_js_1.ORDER_HOURS, 'Actual hours', 900),
                    placed(time_totals_fixture_js_1.ORDER_SUB_HOURS, 'Sub-order hours', 910),
                ],
            },
        };
        const got = await w.world.runtime.queryGateway.invoke(view, {
            schemaVersion: 'northstar.semantic-query-request/v1',
            queryId: surface.dataSourceQueryId,
            arguments: {
                recordId,
                includeArchived: false,
                [(0, time_totals_fixture_js_1.GET_SCOPE)(time_clock_world_js_1.REPAIR)]: agent_world_js_1.COMPANY,
                relationTargets: [...(0, surface_composition_js_1.compositionRelationTargets)(view, surface)],
            },
        });
        strict_1.default.equal(got.outcome, 'exact', JSON.stringify(got));
        const data = await (0, surface_composition_js_1.loadSurfaceComposition)(view, surface, got.records[0], '/record', agent_world_js_1.COMPANY, w.world.runtime);
        strict_1.default.equal(data.fieldsFailed, false, 'the record page failed');
        return (0, surface_composition_js_1.renderCompositionFields)(surface, data);
    }));
}
(0, node_test_1.default)('review 5: the record page shows a clocked total, and Hidden (never 0) to a reader without the time permission', async () => {
    const { w, at } = await world();
    const ro = await order(w, 'RO-PAGE-CELLS');
    await clocked(w, at, ro, 30);
    const shown = await page(w, 'manager', ro);
    strict_1.default.match(shown, /<dt>Actual hours<\/dt><dd>0\.5<\/dd>/u, 'the record page showed no clocked total');
    strict_1.default.match(shown, /<dt>Sub-order hours<\/dt><dd>0\.0<\/dd>/u);
    const restore = await withoutTimeRead(w, w.ben);
    try {
        const hidden = await page(w, 'buyer', ro);
        strict_1.default.match(hidden, /<dt>Actual hours<\/dt><dd>Hidden<\/dd>/u, 'a withheld clocked total does not read Hidden');
        strict_1.default.match(hidden, /<dt>Sub-order hours<\/dt><dd>Hidden<\/dd>/u);
        strict_1.default.doesNotMatch(hidden, /Unavailable|0\.5/u);
    }
    finally {
        await restore();
    }
});
(0, node_test_1.default)('TOTALS-SHOWN-1: a read that shows some totals works out no other clocked one, and names each as withheld', async () => {
    const { w, at } = await world();
    const j = await job(w, 'J-ONLY', '2');
    const ro = await order(w, 'RO-ONLY', j);
    await clocked(w, at, ro, 30);
    const only = (local, recordId, shown) => w.run('manager', async (view) => {
        const get = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, (0, time_totals_fixture_js_1.GET)(local));
        strict_1.default.ok(get?.queryType === 'get');
        const result = await w.world.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: (0, time_totals_fixture_js_1.GET)(local),
            arguments: { recordId, [(0, time_totals_fixture_js_1.GET_SCOPE)(local)]: agent_world_js_1.COMPANY },
        }, { onlyTotals: (0, semantic_query_gateway_js_1.totalsRead)(get, shown) });
        const { values, withheldFieldIds = [] } = result.records[0];
        return { values, withheld: withheldFieldIds };
    });
    const one = await only(time_clock_world_js_1.REPAIR, ro, [time_totals_fixture_js_1.ORDER_HOURS]);
    strict_1.default.equal(one.values[time_totals_fixture_js_1.ORDER_HOURS], '0.5');
    strict_1.default.deepEqual([...one.withheld].sort(), [time_totals_fixture_js_1.ORDER_ENTRIES, time_totals_fixture_js_1.ORDER_SUB_HOURS].sort());
    // A formula brings the totals it reads; one nobody asked for tells nothing.
    const percent = await only(time_totals_fixture_js_1.JOB, j, [time_totals_fixture_js_1.JOB_PERCENT]);
    strict_1.default.equal(percent.values[time_totals_fixture_js_1.JOB_PERCENT], '25');
    const none = await only(time_totals_fixture_js_1.JOB, j, []);
    strict_1.default.deepEqual([...none.withheld].sort(), [time_totals_fixture_js_1.JOB_HOURS, time_totals_fixture_js_1.JOB_PERCENT].sort());
    strict_1.default.equal(Object.hasOwn(none.values, time_totals_fixture_js_1.JOB_PERCENT), false);
});
// BATCH-250A (LABOUR-COST-1 review M4): a workflow's own identity (its
// automation principal) holds what its current-policy memberships grant,
// intersected with the approver's pinned grants and limited to the calls its
// definition declares (workflow-gateway.ts dispatch). Without a person it may
// only create (an update needs a human-approved step, whose dispatch runs the
// same policy). A write to an owner-built record returns the record, so the
// operation gateway also asks for the record's read: a workflow identity that
// holds only the create is refused at the live policy, and with the read the
// same unattended call passes it.
(0, node_test_1.default)('review M4: a workflow that only writes an owner-built record needs the record read', async () => {
    const { w } = await world();
    const gateway = new workflow_gateway_js_1.PostgresWorkflowGateway(w.runtimePool, [], null);
    const view = await gateway.loadView({
        tenantId: w.tenant,
        environmentId: w.environment,
        principalId: w.ben.principal,
    });
    const approverGrants = (await w.admin.query(`SELECT g.permission_id,g.resource_id,m.legal_entity_id,m.role_id
     FROM platform.current_policy_permission_grants g
     JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
     WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
       AND g.revoked_at IS NULL AND m.revoked_at IS NULL`, [w.tenant, w.environment, w.ben.principal])).rows;
    const CREATE = `${agent_world_js_1.NS}:operation.${time_totals_fixture_js_1.JOB}_create`;
    const operation = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((candidate) => candidate.operationId === CREATE);
    strict_1.default.equal(operation.confirmation, 'none');
    const automation = (0, node_crypto_1.randomUUID)();
    // Provisioned as the workflow suites provision a workflow identity: the
    // runtime boundary bindings plus the named application bindings.
    const provision = (actions) => (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(w.admin, {
        tenantId: w.tenant,
        environmentId: w.environment,
        principalId: automation,
    }, actions.map((action) => ({
        action,
        permissionId: `${agent_world_js_1.NS}:permission.${time_totals_fixture_js_1.JOB}_${action}`,
        resourceId: `${agent_world_js_1.NS}:entity.${time_totals_fixture_js_1.JOB}`,
    })), `m4-workflow-${automation.slice(0, 8)}`);
    await provision(['create']);
    const pin = {
        tenant_id: w.tenant,
        environment_id: w.environment,
        trigger_principal_id: w.ben.principal,
        legal_entity_id: agent_world_js_1.COMPANY,
        trigger_record_id: (0, node_crypto_1.randomUUID)(),
        record_type: null,
        event_id: (0, node_crypto_1.randomUUID)(),
        kind: null,
        from_state: null,
        to_state: null,
        fact_id: null,
        subject_id: null,
        run_id: (0, node_crypto_1.randomUUID)(),
        instance_id: (0, node_crypto_1.randomUUID)(),
        pointer_id: view.pointer.pointerId,
        release_id: view.release.releaseId,
        release_root: view.release.contentHash,
        initial_fence: String(view.pointer.fence),
        execution_fence: String(view.pointer.fence),
        automation_principal_id: automation,
        approver_id: w.ben.principal,
        grants: { queries: [], operations: [CREATE] },
        unattended_operations: {
            [CREATE]: {
                releaseRoot: view.release.contentHash,
                operationDigest: (0, workflow_execution_js_1.sha256)((0, index_js_1.canonicalize)(operation)),
                inputContractDigest: (0, workflow_execution_js_1.sha256)((0, index_js_1.canonicalize)(operation.inputContract)),
                reachableWriteEntities: [`${agent_world_js_1.NS}:entity.${time_totals_fixture_js_1.JOB}`],
                tierBIntersections: [],
            },
        },
        approver_grants: approverGrants.map((g) => [
            g.permission_id,
            g.resource_id,
            g.legal_entity_id,
            g.role_id,
        ]),
    };
    const outcome = () => gateway
        .dispatch(pin, {
        kind: 'operation',
        id: CREATE,
        input: {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: agent_world_js_1.COMPANY,
            values: { [`${agent_world_js_1.NS}:field.${time_totals_fixture_js_1.JOB}_name`]: 'JOB-M4' },
            relations: {},
        },
    }, (0, node_crypto_1.randomUUID)())
        .then(() => 'succeeded', (error) => String(error.message));
    strict_1.default.equal(await outcome(), 'current-policy-refused', 'a workflow identity that may create but not read the record ran the create');
    await provision(['create', 'read']);
    // The live policy now allows it; the executor's next check finds no staged
    // run (this test pins one without a run row), so it stops there.
    strict_1.default.equal(await outcome(), 'run-not-runnable', 'a workflow identity holding the create and the read was refused at the live policy');
});
