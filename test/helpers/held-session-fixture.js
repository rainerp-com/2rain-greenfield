"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.heldSessionApplication = heldSessionApplication;
exports.signedIn = signedIn;
/**
 * HELD-SESSION-2: one application whose writes ask a question while they hold
 * the signed-in person's session row, and a real staff session over it. Demo
 * identities have no session row, so they can never show the wait.
 *
 * Every block is general: a line table filled from a template with a rule that
 * reads the header, a rule that reads a total, and a measured entry.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const filtered_aggregates_fixture_js_1 = require("./filtered-aggregates-fixture.js");
const line_fill_fixture_js_1 = require("./line-fill-fixture.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const measured_entry_fixture_js_1 = require("./measured-entry-fixture.js");
const node = { schemaVersion: 'v6' };
/** A line may not pass its header's number, read through the parent link. */
const lineWithinHeader = {
    ...node,
    kind: 'validationRule',
    ruleId: (0, line_fill_fixture_js_1.id)('rule', 'sheet_lines_within_header'),
    targetId: (0, line_fill_fixture_js_1.id)('entity', 'sheet_lines'),
    boundOperationIds: ['create', 'update'].map((verb) => (0, line_fill_fixture_js_1.id)('operation', 'sheet_lines_' + verb)),
    trigger: { ...node, kind: 'afterDefaultsOrChangedFields' },
    absence: { ...node, kind: 'validationThreeValued' },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: 'The line is over its header.',
    fieldAnchors: [(0, line_fill_fixture_js_1.field)('sheet_lines_amount')],
    predicate: {
        ...node,
        kind: 'comparison',
        operator: 'lessThanOrEqual',
        left: {
            ...node,
            kind: 'field',
            fieldId: (0, line_fill_fixture_js_1.field)('sheet_lines_amount'),
            select: 'value',
        },
        right: {
            ...node,
            kind: 'path',
            relationIds: [line_fill_fixture_js_1.fill.targetLines],
            fieldId: (0, line_fill_fixture_js_1.field)('sheet_ordered'),
        },
    },
};
function heldSessionApplication() {
    // The work order's hour limit covers a total of its visits (G13's rule).
    const lines = (0, line_fill_fixture_js_1.fillFixture)(false, {}, [...filtered_aggregates_fixture_js_1.basePatches, filtered_aggregates_fixture_js_1.aggregatePatches[1]]);
    const { authored, bindings } = (0, measured_entry_fixture_js_1.measuredFixture)(false, lines.authored);
    authored.formulaRules = [
        ...(authored.formulaRules ?? []),
        lineWithinHeader,
        structuredClone(filtered_aggregates_fixture_js_1.hoursRule),
    ];
    return (0, line_totals_fixture_js_1.rentalApplication)(authored, bindings);
}
/** The demo manager, signed in: same grants, and a live staff session. */
async function signedIn(admin, runtime, databaseUrl, databaseName) {
    const { tenantId, environmentId, principalId } = await runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, request_runtime_view_js_1.trustedContextForRequestRuntimeView);
    const digest = (0, node_crypto_1.randomBytes)(32);
    await admin.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,'Signed in','attended','active')
     ON CONFLICT DO NOTHING`, [tenantId, environmentId, principalId, (0, node_crypto_1.randomBytes)(32)]);
    await admin.query(`INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
     VALUES($1,$2,$3,$4,'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$5,$6,now(),$7)`, [
        tenantId,
        environmentId,
        principalId,
        (0, node_crypto_1.randomUUID)(),
        (0, node_crypto_1.randomBytes)(32),
        digest,
        (0, node_crypto_1.randomBytes)(32),
    ]);
    const url = new URL(databaseUrl);
    url.username = 'north_star_runtime';
    const pool = new pg_1.default.Pool({ connectionString: url.href, max: 3 });
    const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter((0, request_context_js_1.staffRequestEntry)(pool, () => ({
        tenantId,
        environmentId,
        digest,
        foreground: false,
    })), new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(pool), new current_policy_js_1.PostgresCurrentPolicyGateway(pool, []));
    return {
        world: (0, agent_world_js_1.worldOver)({ ...runtime, entry }, databaseName),
        digest,
        settled: async (what, work, limitMs = 20_000) => {
            let timer;
            const late = new Promise((resolve) => {
                timer = setTimeout(() => resolve('late'), limitMs);
            });
            const first = await Promise.race([work, late]);
            clearTimeout(timer);
            if (first !== 'late')
                return first;
            // Name what waits and on whom, then free it so the test can end.
            const waits = await admin.query(`SELECT left(w.query, 160) AS query, h.state AS holder
           FROM pg_stat_activity w
           JOIN pg_stat_activity h ON h.pid = ANY(pg_blocking_pids(w.pid))
          WHERE w.datname = current_database() AND w.wait_event_type = 'Lock'`);
            await admin.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity
          WHERE datname = current_database() AND usename = 'north_star_runtime'
            AND (wait_event_type = 'Lock' OR state = 'idle in transaction')`);
            await work.catch(() => undefined);
            strict_1.default.fail(`${what} never ended: it waits for itself ${JSON.stringify(waits.rows)}`);
        },
        close: () => pool.end(),
    };
}
