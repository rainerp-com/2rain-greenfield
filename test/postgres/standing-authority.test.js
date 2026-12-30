"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-160 (estimate 13 s)
/**
 * SCHED-3A (migration 0245; ADR-0073 "Standing authority"): the robot, the
 * standing authority and the guard on the audit row, on real logins and, for each
 * race, two connections. Nothing is registered or hosted: every run here is the
 * test's own.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const schedules_js_1 = require("../../packages/postgres-provider/src/schedules.js");
const standing_authority_js_1 = require("../../packages/postgres-provider/src/standing-authority.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const schedule_work_js_1 = require("../../packages/runtime/src/schedule-work.js");
const business_calendar_seed_js_1 = require("../helpers/business-calendar-seed.js");
const postgres_js_1 = require("../helpers/postgres.js");
const schedule_test_kind_js_1 = require("../helpers/schedule-test-kind.js");
const standing_authority_js_2 = require("../helpers/standing-authority.js");
let database;
let finish = () => undefined;
let finished = Promise.resolve();
(0, node_test_1.before)(() => {
    database = new Promise((resolve, reject) => {
        finished = (0, postgres_js_1.withEphemeralPostgres)('standing-authority', async (opened) => {
            const client = await opened.pool.connect();
            try {
                await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)('db/migrations'));
            }
            finally {
                client.release();
            }
            const runtime = new pg_1.default.Pool({
                ...opened.connection,
                user: 'north_star_runtime',
            });
            const worker = new pg_1.default.Pool({
                ...opened.connection,
                user: 'north_star_workflow_worker',
            });
            resolve({ ...opened, runtime, worker });
            await new Promise((done) => {
                finish = done;
            });
            await Promise.all([runtime.end(), worker.end()]);
        }).catch(reject);
    });
});
(0, node_test_1.after)(async () => {
    finish();
    await finished;
});
const CREATE = {
    operation: 'test.app:operation.note_create',
    permission: 'test.app:permission.note_create',
    resource: 'test.app:entity.note',
};
const READ = {
    operation: null,
    permission: 'test.app:permission.note_read',
    resource: 'test.app:entity.note',
};
const OTHER_OPERATION = 'test.app:operation.note_archive';
const recurrence = (0, schedule_work_js_1.scheduleRecurrenceFrom)(schedule_test_kind_js_1.dailyAtRecurrence, (date) => date.getTime(), (instant) => new Date(instant));
const message = (error) => error instanceof Error ? error.message : String(error);
/** What a call came to: 'ok', or the refusal it raised. */
const outcomeOf = (work) => work.then(() => 'ok', message);
/** One company with two owners who both hold the listed rights, and a schedule. */
async function world() {
    const { pool: admin, runtime, worker, connection } = await database;
    const scope = { tenantId: (0, node_crypto_1.randomUUID)(), environmentId: (0, node_crypto_1.randomUUID)() };
    const { tenantId, environmentId } = scope;
    const west = (0, node_crypto_1.randomUUID)(), east = (0, node_crypto_1.randomUUID)(), release = (0, node_crypto_1.randomUUID)();
    await admin.query('INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)', [
        tenantId,
        'standing-' + tenantId,
    ]);
    await admin.query("INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'demo')", [tenantId, environmentId]);
    await (0, business_calendar_seed_js_1.seedBusinessCalendar)(admin, { tenantId, timeZone: 'America/Toronto' });
    await admin.query(`WITH r AS (INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
       VALUES ($1,$2,gen_random_uuid(),'notes') RETURNING role_id)
     INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
     SELECT $1,$2,role_id,p,$5 FROM r, unnest(ARRAY[$3,$4]) p`, [
        tenantId,
        environmentId,
        CREATE.permission,
        READ.permission,
        CREATE.resource,
    ]);
    // The guard is asked before the row's release is; the release is a stand-in.
    const stub = await admin.connect();
    try {
        await stub.query('BEGIN');
        await stub.query("SET LOCAL session_replication_role = 'replica'");
        await stub.query(`INSERT INTO platform.tenant_releases(tenant_id,environment_id,release_id,app_package_revision_id,compiler_version,
         compiler_semantic_profile_version,output_protocol_version,content_hash,compiler_attestation_digest,verification_evidence_id,created_by)
       VALUES($1,$2,$3,gen_random_uuid(),'t','t','t',repeat('a',64),repeat('a',64),gen_random_uuid(),gen_random_uuid())`, [tenantId, environmentId, release]);
        await stub.query('COMMIT');
    }
    finally {
        stub.release();
    }
    const ann = await (0, standing_authority_js_2.signedIn)(admin, scope);
    const bob = await (0, standing_authority_js_2.signedIn)(admin, scope);
    for (const owner of [ann, bob])
        await (0, standing_authority_js_2.giveRole)(admin, scope, owner.principalId, 'notes', west);
    const authorities = new standing_authority_js_1.PostgresStandingAuthorities(runtime);
    const schedules = new schedules_js_1.PostgresSchedules(runtime, recurrence, [
        schedule_test_kind_js_1.TEST_RECORD_KIND,
    ]);
    const desk = (0, standing_authority_js_2.decisionDesk)(connection, scope);
    const saveSchedule = async (person) => {
        const scheduleId = (0, node_crypto_1.randomUUID)();
        await schedules.save(person, {
            companyId: west,
            scheduleId,
            kind: schedule_test_kind_js_1.TEST_RECORD_KIND,
            rule: { at: '08:00', start: '2026-01-01' },
            payload: {},
            expectedRevision: 0,
        });
        return scheduleId;
    };
    const prepare = (owner, scheduleId, allowed = [CREATE, READ], extra = {}) => authorities.prepare(owner.context, {
        companyId: west,
        scheduleId,
        scheduleRevision: 1,
        allowed,
        ...extra,
    });
    const grant = async (owner, scheduleId, extra = {}) => {
        const id = await prepare(owner, scheduleId, undefined, extra);
        await desk.sign(owner, west, id);
        return id;
    };
    const stateOf = async (authority) => {
        const row = (await admin.query('SELECT state, stop_reason FROM platform.standing_authorities WHERE authority_id=$1', [authority])).rows[0];
        return row.stop_reason ? `${row.state}: ${row.stop_reason}` : row.state;
    };
    const run = async (occurrence) => {
        const identity = await (0, standing_authority_js_1.standingRunIdentity)(worker, occurrence);
        strict_1.default.ok(identity, 'the occurrence has no live authority');
        return new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => identity).enter({});
    };
    /** Inserts one audit row on the caller's transaction, as every writer does. */
    const audit = async (client, context, row = {}) => {
        const named = (await client.query("SELECT nullif(current_setting('north_star.standing_authority_id', true), '') AS authority")).rows[0].authority;
        const authority = row.authority === undefined ? named : row.authority;
        const kind = row.kind ?? 'AUTOMATION';
        const execution = row.execution ?? context.principalId;
        const succeeded = (row.outcome ?? 'SUCCEEDED') === 'SUCCEEDED';
        const delegator = row.delegator === undefined ? ann.principalId : row.delegator;
        const company = row.company === undefined ? west : row.company;
        await client.query(`INSERT INTO platform.trust_action_invocations(tenant_id,environment_id,invocation_id,invocation_version,request_id,action_id,
         channel,outcome,correlation_id,release_id,release_content_hash,execution_principal_kind,execution_principal_id,
         initiating_human_id,approving_human_id,delegation_id,delegating_principal_kind,delegating_principal_id,
         delegated_to_principal_kind,delegated_to_principal_id,policy_evidence_version,policy_decision,policy_version,
         policy_evaluator_version,policy_inputs,metadata,failure_code,change_document_id,domain_event_id,outbox_id)
       VALUES($1,$2,gen_random_uuid(),'northstar.action-invocation/v1',$3,$4,'SYSTEM',$5,gen_random_uuid(),$6,repeat('a',64),
         $7,$8,$9,$10,$11::uuid,CASE WHEN $11::uuid IS NOT NULL THEN 'HUMAN' END,$12::uuid,
         CASE WHEN $11::uuid IS NOT NULL THEN $7 END,CASE WHEN $11::uuid IS NOT NULL THEN $8::uuid END,
         'northstar.policy-decision-evidence/v1',$13,'1','test/v1',$14,'{}',$15,$16,$17,$18)`, [
            tenantId,
            environmentId,
            context.requestId,
            row.action ?? CREATE.operation,
            succeeded ? 'SUCCEEDED' : 'DENIED',
            release,
            kind,
            execution,
            row.initiating === undefined ? ann.principalId : row.initiating,
            row.approving ?? null,
            authority,
            authority === null ? null : delegator,
            succeeded ? 'ALLOW' : 'DENY',
            JSON.stringify(company === null
                ? {}
                : {
                    legalEntityId: {
                        classification: 'INTERNAL',
                        representation: 'VALUE',
                        value: company,
                    },
                }),
            succeeded ? null : 'TEST_DENIED',
            ...(succeeded
                ? [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()]
                : [null, null, null]),
        ]);
    };
    class Undo extends Error {
    }
    /** The guard's answer to one write; the row itself is taken back. */
    const write = (context, row = {}) => outcomeOf((0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, async (client) => {
        await audit(client, context, row);
        throw new Undo('ok');
    }));
    /** The live answer the policy gateway reads for one permission. */
    const rights = async (context, entry, { holder = ann.principalId, company = west } = {}) => (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, async (client) => Number((await client.query('SELECT count(*) AS n FROM platform.standing_authority_grants($1,$2,$3,$4,$5)', [
        holder,
        company,
        entry.permission,
        entry.resource,
        entry.operation,
    ])).rows[0].n));
    return {
        admin,
        runtime,
        worker,
        connection,
        scope,
        west,
        east,
        release,
        ann,
        bob,
        authorities,
        schedules,
        desk,
        saveSchedule,
        prepare,
        grant,
        stateOf,
        run,
        audit,
        write,
        rights,
        Undo,
    };
}
async function withWorld(work) {
    const w = await world();
    try {
        await work(w);
    }
    finally {
        await w.desk.close();
    }
}
/** A live authority of Ann's and a leased occurrence under it. */
async function running(w, extra = {}) {
    const scheduleId = await w.saveSchedule(w.ann.context);
    const authority = await w.grant(w.ann, scheduleId, extra);
    const occurrence = await (0, standing_authority_js_2.leaseOccurrence)(w.admin, w.worker, w.scope, scheduleId);
    return { scheduleId, authority, occurrence, robot: await w.run(occurrence) };
}
/** Resolves once some backend waits for a lock another one holds. */
async function untilBlocked(admin, pid) {
    for (let tries = 0; tries < 400; tries += 1) {
        const { rows } = await admin.query('SELECT cardinality(pg_blocking_pids($1)) AS n', [pid]);
        if (rows[0].n > 0)
            return;
        await new Promise((next) => setTimeout(next, 10));
    }
    throw new Error('the second connection never waited');
}
const backend = async (client) => (await client.query('SELECT pg_backend_pid() AS pid'))
    .rows[0].pid;
(0, node_test_1.default)('only the holder’s own signed decision makes an authority live', () => withWorld(async (w) => {
    const scheduleId = await w.saveSchedule(w.ann.context);
    const id = await w.prepare(w.ann, scheduleId);
    strict_1.default.equal(await w.stateOf(id), 'prepared');
    const occurrence = await (0, standing_authority_js_2.leaseOccurrence)(w.admin, w.worker, w.scope, scheduleId);
    strict_1.default.equal(await (0, standing_authority_js_1.standingRunIdentity)(w.worker, occurrence), null, 'an unsigned authority gives nothing');
    // Another owner cannot sign for Ann; nobody can skip the signature.
    await strict_1.default.rejects(w.desk.issue(w.bob, w.west, id), /decision target unavailable/u);
    strict_1.default.match(await outcomeOf(w.admin.query("UPDATE platform.standing_authorities SET state='live', granted_at=now() WHERE authority_id=$1", [id])), /standing.proofRequired|standing_authorities_granted/u);
    const reviewed = await w.desk.review(w.ann, w.west, id);
    const shown = reviewed.terms.targets[0];
    strict_1.default.equal(shown.actsAs, 'robot');
    strict_1.default.deepEqual(shown.allowed, [READ, CREATE]);
    await w.desk.sign(w.ann, w.west, id);
    strict_1.default.equal(await w.stateOf(id), 'live');
    strict_1.default.ok(await (0, standing_authority_js_1.standingRunIdentity)(w.worker, occurrence));
    // A proof is used once and is for this authority only.
    const second = await w.prepare(w.ann, scheduleId);
    strict_1.default.match(await outcomeOf(w.admin.query(`UPDATE platform.standing_authorities SET state='live', granted_at=now(),
             proof_id=(SELECT proof_id FROM platform.standing_authorities WHERE authority_id=$2) WHERE authority_id=$1`, [second, id])), /standing.proofRequired/u, 'another authority’s proof is refused');
    strict_1.default.ok(!(await w.desk.identity.decisionKinds()).some(({ kind }) => kind === 'standingAuthority'), 'no page offers the decision while scheduled work is off');
}));
(0, node_test_1.default)('a person who is not an owner, or lacks a listed right, cannot give one', () => withWorld(async (w) => {
    const scheduleId = await w.saveSchedule(w.ann.context);
    const clerk = await (0, standing_authority_js_2.signedIn)(w.admin, w.scope, false);
    await (0, standing_authority_js_2.giveRole)(w.admin, w.scope, clerk.principalId, 'notes', w.west);
    strict_1.default.equal(await outcomeOf(w.prepare(clerk, scheduleId)), 'standing.ownerOnly');
    strict_1.default.equal(await outcomeOf(w.prepare(w.ann, scheduleId, [
        { ...CREATE, permission: 'test.app:permission.note_archive' },
    ])), 'standing.notHeld');
    for (const list of [[], [READ], [{ ...CREATE, extra: 1 }]])
        strict_1.default.equal(await outcomeOf(w.prepare(w.ann, scheduleId, list)), 'standing.listInvalid');
    // The right is asked again when the owner signs and when it is applied.
    const id = await w.prepare(w.ann, scheduleId);
    const proof = await w.desk.issue(w.ann, w.west, id);
    await w.admin.query(`UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND legal_entity_id IS NOT NULL`, [w.ann.principalId]);
    await strict_1.default.rejects(w.desk.apply(proof, w.west));
    strict_1.default.equal(await w.stateOf(id), 'prepared');
}));
(0, node_test_1.default)('a robot is recorded as AUTOMATION for its holder, and never as a person', () => withWorld(async (w) => {
    const { robot } = await running(w);
    const { principalId } = robot;
    strict_1.default.equal(await w.write(robot), 'ok');
    const wrong = {
        'as HUMAN': { kind: 'HUMAN' },
        'as SERVICE': { kind: 'SERVICE' },
        'as an AI employee': { kind: 'AGENT' },
        'as the initiating person': { initiating: principalId },
        'as the approving person': { approving: principalId },
        'as the person it acts for': { delegator: principalId },
        'for nobody': { initiating: null },
        'for another person': {
            initiating: w.bob.principalId,
            delegator: w.bob.principalId,
        },
        'under no authority': { authority: null },
        'under an unknown authority': { authority: (0, node_crypto_1.randomUUID)() },
    };
    for (const [name, row] of Object.entries(wrong)) {
        strict_1.default.equal(await w.write(robot, row), 'standing.attribution', name);
        strict_1.default.equal(await w.write(robot, { ...row, outcome: 'DENIED' }), 'standing.attribution', `${name}, in a refusal's row`);
    }
    // A run never carries a person's approval, the holder's own included (S10).
    strict_1.default.equal(await w.write(robot, { approving: w.ann.principalId }), 'standing.needsAPerson', 'a named approving person is refused');
    // A refusal is evidence: it is recorded whatever it was about.
    strict_1.default.equal(await w.write(robot, {
        outcome: 'DENIED',
        action: OTHER_OPERATION,
        company: null,
    }), 'ok');
    // Nobody else writes under the authority, and other rows are untouched.
    const ann = {
        kind: 'HUMAN',
        execution: w.ann.principalId,
        initiating: w.ann.principalId,
    };
    const { authority } = (await w.admin.query("SELECT authority_id AS authority FROM platform.standing_authorities WHERE tenant_id=$1 AND state='live'", [w.scope.tenantId])).rows[0];
    strict_1.default.equal(await w.write(w.ann.context, { ...ann, authority }), 'standing.attribution');
    strict_1.default.equal(await w.write(w.ann.context, { ...ann, authority: null }), 'ok');
    const workflow = await (0, standing_authority_js_2.personContext)(w.scope, (0, node_crypto_1.randomUUID)());
    strict_1.default.equal(await w.write(workflow, { authority: null, initiating: null }), 'ok', 'workflow automation is recorded exactly as before');
}));
(0, node_test_1.default)('the audit guard refuses another operation, another company and a write that names none', () => withWorld(async (w) => {
    const { robot } = await running(w);
    strict_1.default.equal(await w.write(robot, { action: OTHER_OPERATION }), 'standing.notListed');
    strict_1.default.equal(await w.write(robot, { action: READ.permission }), 'standing.notListed');
    strict_1.default.equal(await w.write(robot, { company: w.east }), 'standing.otherCompany');
    strict_1.default.equal(await w.write(robot, { company: null }), 'standing.otherCompany', 'a write that names no company is refused');
    strict_1.default.equal(await w.write(robot), 'ok');
}));
(0, node_test_1.default)('a lease that is stale, finished, paused or of an edited schedule carries nothing', () => withWorld(async (w) => {
    const refusedNow = async (robot, occurrence, why) => {
        strict_1.default.equal(await w.write(robot), 'standing.notOpen', why);
        strict_1.default.equal(await w.rights(robot, CREATE), 0, why);
        strict_1.default.equal(await (0, standing_authority_js_1.standingRunIdentity)(w.worker, occurrence), null, why);
    };
    const expired = await running(w);
    strict_1.default.equal(await w.rights(expired.robot, CREATE), 1);
    await w.admin.query("UPDATE platform.schedule_occurrences SET lease_until=clock_timestamp()-interval '1 second' WHERE lease_token=$1", [expired.occurrence.leaseToken]);
    await refusedNow(expired.robot, expired.occurrence, 'the lease ran out');
    // Another worker has it now, under a new token.
    await w.admin.query("UPDATE platform.schedule_occurrences SET lease_token=gen_random_uuid(), lease_until=clock_timestamp()+interval '5 minutes' WHERE lease_token=$1", [expired.occurrence.leaseToken]);
    await refusedNow(expired.robot, expired.occurrence, 'a stale claimer');
    const paused = await running(w);
    await w.schedules.pause(w.ann.context, w.west, paused.scheduleId);
    await refusedNow(paused.robot, paused.occurrence, 'the schedule is paused');
    await w.schedules.resume(w.ann.context, w.west, paused.scheduleId);
    await refusedNow(paused.robot, paused.occurrence, 'a pause outlives a quick resume for the lease of the time');
    const edited = await running(w);
    await w.schedules.save(w.ann.context, {
        companyId: w.west,
        scheduleId: edited.scheduleId,
        kind: schedule_test_kind_js_1.TEST_RECORD_KIND,
        rule: { at: '09:00', start: '2026-01-01' },
        payload: { changed: true },
        expectedRevision: 1,
    });
    // The old occurrence is what was signed; the next one is not.
    strict_1.default.equal(await w.write(edited.robot), 'ok');
    await w.admin.query("UPDATE platform.schedule_occurrences SET state='done', finished_at=now(), lease_token=NULL, lease_until=NULL WHERE lease_token=$1", [edited.occurrence.leaseToken]);
    await refusedNow(edited.robot, edited.occurrence, 'the work is finished');
    const next = await (0, standing_authority_js_2.leaseOccurrence)(w.admin, w.worker, w.scope, edited.scheduleId, 1);
    strict_1.default.equal(await (0, standing_authority_js_1.standingRunIdentity)(w.worker, next), null, 'an edited schedule needs a new yes');
    // The last date of a rule that has run out still runs.
    const last = await running(w);
    await w.admin.query("UPDATE platform.schedules SET state='ended', next_key=NULL, next_due_at=NULL WHERE schedule_id=$1", [last.scheduleId]);
    strict_1.default.equal(await w.write(last.robot), 'ok');
    await w.schedules.end(w.ann.context, w.west, last.scheduleId);
    await refusedNow(last.robot, last.occurrence, 'its owner ended it');
}));
(0, node_test_1.default)('the live check cuts the holder’s rights to the list and the company', () => withWorld(async (w) => {
    const { robot } = await running(w);
    strict_1.default.equal(await w.rights(robot, CREATE), 1);
    strict_1.default.equal(await w.rights(robot, READ), 1);
    // Ann holds more than she listed; the run does not.
    await w.admin.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT tenant_id,environment_id,role_id,'test.app:permission.note_archive','test.app:entity.note'
         FROM platform.current_policy_roles WHERE tenant_id=$1 AND role_key='notes'`, [w.scope.tenantId]);
    strict_1.default.equal(await w.rights(robot, {
        ...CREATE,
        operation: OTHER_OPERATION,
        permission: 'test.app:permission.note_archive',
    }), 0, 'a right the holder has but did not list is refused');
    strict_1.default.equal(await w.rights(robot, { ...CREATE, operation: OTHER_OPERATION }), 0, 'a listed permission answers for its own operation only');
    strict_1.default.equal(await w.rights(robot, { ...CREATE, operation: null }), 0);
    strict_1.default.equal(await w.rights(robot, CREATE, { company: w.east }), 0, 'another company is refused');
    strict_1.default.equal(await w.rights(robot, CREATE, { holder: w.bob.principalId }), 0, 'another holder is refused');
    // With the remembered stop switched off, the live read alone still refuses.
    await w.admin.query('ALTER TABLE platform.current_policy_memberships DISABLE TRIGGER standing_suspend_lapsed');
    try {
        await w.admin.query(`UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND legal_entity_id=$2`, [w.ann.principalId, w.west]);
        strict_1.default.equal(await w.rights(robot, CREATE), 0, 'a right the holder lost a moment ago is refused');
        strict_1.default.equal(await w.write(robot), 'standing.notOpen');
    }
    finally {
        await w.admin.query('ALTER TABLE platform.current_policy_memberships ENABLE TRIGGER standing_suspend_lapsed');
    }
}));
(0, node_test_1.default)('losing a right, the company, the seat or the account stops it for good', () => withWorld(async (w) => {
    const book = `principal_id='${w.ann.principalId}' AND legal_entity_id IS NOT NULL`;
    const seat = `principal_id='${w.ann.principalId}' AND legal_entity_id IS NULL`;
    const role = `tenant_id='${w.scope.tenantId}' AND role_key='notes'`;
    const cases = [
        [
            'suspended: right',
            `UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE ${book}`,
            `UPDATE platform.current_policy_memberships SET revoked_at=NULL WHERE ${book}`,
        ],
        [
            'suspended: right',
            `UPDATE platform.current_policy_roles SET revoked_at=now() WHERE ${role}`,
            `UPDATE platform.current_policy_roles SET revoked_at=NULL WHERE ${role}`,
        ],
        [
            'suspended: right',
            `UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id='${w.scope.tenantId}' AND permission_id='${READ.permission}'`,
            `UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id='${w.scope.tenantId}'`,
        ],
        [
            'suspended: company',
            `UPDATE platform.current_policy_memberships SET legal_entity_id='${w.east}' WHERE ${book}`,
            `UPDATE platform.current_policy_memberships SET legal_entity_id='${w.west}' WHERE ${book}`,
        ],
        [
            'suspended: seat',
            `UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE ${seat}`,
            `UPDATE platform.current_policy_memberships SET revoked_at=NULL WHERE ${seat}`,
        ],
        [
            'suspended: account',
            `UPDATE platform.staff_accounts SET status='inactive' WHERE principal_id='${w.ann.principalId}'`,
            `UPDATE platform.staff_accounts SET status='active' WHERE principal_id='${w.ann.principalId}'`,
        ],
    ];
    for (const [expected, lose, giveBack] of cases) {
        const { authority, robot } = await running(w);
        strict_1.default.equal(await w.write(robot), 'ok');
        await w.admin.query(lose);
        strict_1.default.equal(await w.stateOf(authority), expected);
        strict_1.default.equal(await w.write(robot), 'standing.notOpen', expected);
        await w.admin.query(giveBack);
        strict_1.default.equal(await w.write(robot), 'standing.notOpen', `${expected}: rights that come back restart nothing`);
        strict_1.default.equal(await w.rights(robot, CREATE), 0);
    }
    // A role moved to its next version inside one transaction loses nothing.
    const { authority } = await running(w);
    const client = await w.admin.connect();
    try {
        await client.query('BEGIN');
        await client.query(cases[0][1]);
        await client.query(cases[0][2]);
        await client.query('COMMIT');
    }
    finally {
        client.release();
    }
    strict_1.default.equal(await w.stateOf(authority), 'live');
}));
(0, node_test_1.default)('any owner ends it at once; another takes over by their own new authority', () => withWorld(async (w) => {
    const { authority, robot, scheduleId, occurrence } = await running(w);
    const clerk = await (0, standing_authority_js_2.signedIn)(w.admin, w.scope, false);
    strict_1.default.equal(await outcomeOf(w.authorities.end(clerk.context, authority)), 'standing.ownerOnly');
    strict_1.default.equal(await w.authorities.end(w.bob.context, authority), true);
    strict_1.default.equal(await w.stateOf(authority), 'ended: owner');
    strict_1.default.equal(await w.write(robot), 'standing.notOpen');
    strict_1.default.equal(await w.authorities.end(w.bob.context, authority), false);
    strict_1.default.equal(await outcomeOf(w.admin.query("UPDATE platform.standing_authorities SET state='live' WHERE authority_id=$1", [authority])), 'standing.onlyEnds');
    // Bob signs his own; the same robot now acts for him, not for Ann.
    const taken = await w.grant(w.bob, scheduleId);
    const next = await w.run(occurrence);
    strict_1.default.equal(next.principalId, robot.principalId);
    const forBob = {
        initiating: w.bob.principalId,
        delegator: w.bob.principalId,
    };
    strict_1.default.equal(await w.write(next, forBob), 'ok');
    strict_1.default.equal(await w.write(next), 'standing.attribution', 'the run is never put on the earlier holder');
    // A later yes replaces the one that stands; there is never a second.
    const again = await w.grant(w.ann, scheduleId);
    strict_1.default.equal(await w.stateOf(taken), 'ended: replaced');
    strict_1.default.equal(await w.stateOf(again), 'live');
    const listed = await w.authorities.list(w.bob.context, w.west);
    strict_1.default.deepEqual(listed.map(({ state }) => state), ['ended', 'ended', 'live']);
    strict_1.default.deepEqual(await w.authorities.list(clerk.context, w.west), []);
}));
(0, node_test_1.default)('two connections: a right lost between two writes stops the second', () => withWorld(async (w) => {
    const { robot, authority } = await running(w);
    strict_1.default.equal(await w.write(robot), 'ok');
    const loser = await w.admin.connect();
    try {
        await loser.query('BEGIN');
        await loser.query('UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND legal_entity_id=$2', [w.ann.principalId, w.west]);
        const pid = Promise.withResolvers();
        const second = outcomeOf((0, request_context_js_1.withTrustedRequestTransaction)(w.runtime, robot, async (client) => {
            pid.resolve(await backend(client));
            await w.audit(client, robot);
            throw new w.Undo('ok');
        }));
        // The loss is not committed yet: the write waits instead of guessing.
        await untilBlocked(w.admin, await pid.promise);
        await loser.query('COMMIT');
        strict_1.default.equal(await second, 'standing.notOpen');
        strict_1.default.equal(await w.stateOf(authority), 'suspended: right');
    }
    finally {
        loser.release();
    }
}));
(0, node_test_1.default)('two connections: ended while a write waits is refused; a write under way finishes first', () => withWorld(async (w) => {
    const first = await running(w);
    const ender = await w.admin.connect();
    try {
        await ender.query('BEGIN');
        await ender.query("UPDATE platform.standing_authorities SET state='ended', stopped_at=now(), stopped_by=$2, stop_reason='owner' WHERE authority_id=$1", [first.authority, w.bob.principalId]);
        const pid = Promise.withResolvers();
        const waiting = outcomeOf((0, request_context_js_1.withTrustedRequestTransaction)(w.runtime, first.robot, async (client) => {
            pid.resolve(await backend(client));
            await w.audit(client, first.robot);
            throw new w.Undo('ok');
        }));
        await untilBlocked(w.admin, await pid.promise);
        await ender.query('COMMIT');
        strict_1.default.equal(await waiting, 'standing.notOpen');
    }
    finally {
        ender.release();
    }
    const second = await running(w);
    let ended;
    let done = false;
    const under = outcomeOf((0, request_context_js_1.withTrustedRequestTransaction)(w.runtime, second.robot, async (client) => {
        await w.audit(client, second.robot);
        const pid = Promise.withResolvers();
        const { bob } = w;
        ended = (0, request_context_js_1.withTrustedRequestTransaction)(w.runtime, bob.context, async (other) => {
            pid.resolve(await backend(other));
            return (await other.query('SELECT platform.standing_authority_end($1) AS ended', [second.authority])).rows[0].ended;
        }).finally(() => {
            done = true;
        });
        await untilBlocked(w.admin, await pid.promise);
        strict_1.default.equal(done, false, 'the stop waits for the write under way');
        throw new w.Undo('ok');
    }));
    strict_1.default.equal(await under, 'ok');
    strict_1.default.equal(await ended, true);
    strict_1.default.equal(await w.write(second.robot), 'standing.notOpen');
}));
(0, node_test_1.default)('an AI routine writes only under an authority issued to that same AI employee', () => withWorld(async (w) => {
    const ai = async () => {
        const id = (0, node_crypto_1.randomUUID)();
        await w.admin.query(`INSERT INTO platform.ai_employee_accounts(tenant_id,environment_id,principal_id,display_name,created_by) VALUES($1,$2,$3,'Rae',$4)`, [w.scope.tenantId, w.scope.environmentId, id, w.ann.principalId]);
        return id;
    };
    const rae = await ai();
    const kim = await ai();
    const { robot: run, authority } = await running(w, { aiEmployeeId: rae });
    strict_1.default.equal(run.principalId, rae);
    const row = { kind: 'AGENT' };
    strict_1.default.equal(await w.write(run, row), 'ok');
    const asKim = await (0, standing_authority_js_2.personContext)(w.scope, kim);
    strict_1.default.equal(await w.write(asKim, { ...row, authority }), 'ai_employee.attribution', 'another AI employee’s authority is refused');
    strict_1.default.equal(await w.write(run, {
        ...row,
        initiating: w.bob.principalId,
        delegator: w.bob.principalId,
    }), 'standing.attribution', 'another holder’s authority is refused');
    strict_1.default.equal(await w.write(run, { ...row, approving: w.ann.principalId }), 'standing.needsAPerson');
    // The off switch of 0156 stops a routine as it stops a chat.
    await w.admin.query('UPDATE platform.ai_employee_accounts SET stopped=true WHERE principal_id=$1', [rae]);
    strict_1.default.equal(await w.write(run, row), 'standing.notOpen');
}));
/** Runs `work` as the database owner with the transaction naming `context`. */
async function asOwner(w, context, work, lease) {
    const client = await w.admin.connect();
    try {
        await client.query('BEGIN');
        await client.query(`SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
              set_config('north_star.principal_id',$3,true), set_config('north_star.request_id',$4,true),
              set_config('north_star.standing_authority_id',$5,true), set_config('north_star.standing_work',$6,true),
              set_config('north_star.standing_lease',$7,true)`, [
            context.tenantId,
            context.environmentId,
            context.principalId,
            context.requestId,
            lease?.authority ?? '',
            lease
                ? `occurrence:${lease.occurrence.scheduleId}:${lease.occurrence.occurrenceKey}`
                : '',
            lease?.occurrence.leaseToken ?? '',
        ]);
        return await work(client);
    }
    finally {
        await client.query('ROLLBACK');
        client.release();
    }
}
(0, node_test_1.default)('every place that asks whether somebody is a person answers no for a robot', () => withWorld(async (w) => {
    const { robot } = await running(w);
    const { tenantId, environmentId } = w.scope;
    const p = robot.principalId;
    const some = (0, node_crypto_1.randomUUID)();
    // Each question with a robot asking, or named: false or null, or a refusal.
    const asked = {
        'north_star_internal.is_not_a_person': [
            'NOT north_star_internal.is_not_a_person($1,$2,$3)',
            [tenantId, environmentId, p],
        ],
        'north_star_internal.standing_is_owner': [
            'north_star_internal.standing_is_owner($1,$2,$3)',
            [tenantId, environmentId, p],
        ],
        'north_star_internal.move_approval_is_person': [
            'north_star_internal.move_approval_is_person($1)',
            [p],
        ],
        'north_star_internal.ai_require_owner': [
            'north_star_internal.ai_require_owner()',
            [],
        ],
        'north_star_internal.staff_require_decision_authority': [
            'north_star_internal.staff_require_decision_authority($1,$2,$3,NULL)',
            [tenantId, environmentId, p],
        ],
        'north_star_internal.staff_membership_authority': [
            "north_star_internal.staff_membership_authority($1,$2,$3,$4,'revoke','revoke',ARRAY[$5::uuid])",
            [tenantId, environmentId, p, w.west, w.bob.principalId],
        ],
        'north_star_internal.staff_reviewer_authority': [
            "north_star_internal.staff_reviewer_authority($1,$2,$3,NULL,'approver','appoint',ARRAY[$4::uuid])",
            [tenantId, environmentId, p, w.bob.principalId],
        ],
        'north_star_internal.staff_reviewer_target': [
            "north_star_internal.staff_reviewer_target($1,$2,$3,NULL,'approver','appoint',$4)",
            [tenantId, environmentId, w.ann.principalId, p],
        ],
        'north_star_internal.staff_sole_owner': [
            'north_star_internal.staff_sole_owner($1,$2,$3,NULL)',
            [tenantId, environmentId, p],
        ],
        'north_star_internal.staff_approver_choices': [
            'nullif(EXISTS (SELECT FROM north_star_internal.staff_approver_choices($1,$2) c WHERE c.id=$3),false)',
            [tenantId, environmentId, p],
        ],
        'north_star_internal.staff_holds_customize_author': [
            'north_star_internal.staff_holds_customize_author($1,$2,$3)',
            [tenantId, environmentId, p],
        ],
        'north_star_internal.ledger_may': [
            'north_star_internal.ledger_may($1,$2,$3)',
            [w.west, CREATE.permission, CREATE.resource],
        ],
        'north_star_internal.labour_rates_readable': [
            'north_star_internal.labour_rates_readable($1,$2,$3,$4,$5,$6)',
            [
                tenantId,
                environmentId,
                p,
                w.west,
                CREATE.permission,
                CREATE.resource,
            ],
        ],
        'platform.ai_employee_issue': [
            'platform.ai_employee_issue($1,$2)',
            [some, w.west],
        ],
        'platform.ai_employee_revoke_role': [
            "platform.ai_employee_revoke_role($1,'notes',NULL)",
            [some],
        ],
        'platform.ai_settings_set': [
            'platform.ai_settings_set(NULL,platform.ai_settings_seeded_default())',
            [],
        ],
        'platform.workflow_apply_remedy': [
            "platform.workflow_apply_remedy($1,1,2,'retry',0)",
            [some],
        ],
        'platform.workflow_approval_worklist': [
            'nullif(EXISTS (SELECT FROM platform.workflow_approval_worklist($1)),false)',
            [some],
        ],
        'platform.workflow_lock_runnable_effect': [
            'platform.workflow_lock_runnable_effect($1,$1,$1,1,$1)',
            [some],
        ],
        'north_star_internal.staff_workflow_deciders': [
            "nullif(EXISTS (SELECT FROM north_star_internal.staff_workflow_deciders($1,$2,$4,'none','{}',$3)),false)",
            [tenantId, environmentId, p, some],
        ],
        // Asked by name of an account, a role or a seat alone.
        'platform.staff_has_role': [
            'platform.staff_has_role($1,$2,$3,NULL)',
            [tenantId, environmentId, p],
        ],
        'platform.staff_can_manage': [
            'platform.staff_can_manage($1,$2,$3,$4)',
            [tenantId, environmentId, p, w.bob.principalId],
        ],
        'platform.staff_activation_settings_owner': [
            'platform.staff_activation_settings_owner()',
            [],
        ],
        'platform.stock_tracking_owner': ['platform.stock_tracking_owner()', []],
        // SHOP-STOCK-1: who may add its parts, date a lot and say yes to an expired one.
        'north_star_internal.stock_part_person': [
            'north_star_internal.stock_part_person($1)',
            [w.west],
        ],
        // SALES-TAX-T1: a tax right, in one company, for the whole group and anywhere.
        'north_star_internal.tax_granted': [
            "north_star_internal.tax_granted($1,'northstar.tax:permission.registration_write','company') OR north_star_internal.tax_granted(NULL,'northstar.tax:permission.tax_catalog_write','tenant') OR north_star_internal.tax_granted(NULL,'northstar.tax:permission.tax_catalog_read','any')",
            [w.west],
        ],
        // JOURNAL-READY-1: who asks that a journal is prepared by itself.
        'platform.ledger_repeat_prepare': [
            'platform.ledger_repeat_prepare($1,$2,$1,1,true)',
            [some, w.west],
        ],
        // SOLE-GIVER-1: who else may give roles, and who may give themself one.
        'north_star_internal.staff_role_givers': [
            'nullif(EXISTS (SELECT FROM north_star_internal.staff_role_givers($1,$2,NULL,$4) g WHERE g=$3),false)',
            [tenantId, environmentId, p, w.west],
        ],
        'north_star_internal.staff_self_grant_check': [
            'north_star_internal.staff_self_grant_check($1,$2,$3,$4,$5)',
            [tenantId, environmentId, p, w.west, some],
        ],
        'north_star_internal.schedule_member': [
            'north_star_internal.schedule_member($1)',
            [w.west],
        ],
        // ROLE-SHARED-1: whether a tick opens an owner's press to the caller.
        'north_star_internal.role_press_held': [
            "north_star_internal.role_press_held('prepareMonth',$1)",
            [w.west],
        ],
        // FACTS-OF-DATES-1: when a booked thing went out and came back.
        'platform.booking_moments_for_records': [
            'nullif(EXISTS (SELECT FROM platform.booking_moments_for_records($1,$2,$2,ARRAY[$3::uuid],ARRAY[$4::uuid])),false)',
            [CREATE.permission, CREATE.resource, some, w.west],
        ],
        // CODE-FLOW-1: who answers what a workflow proposes, is told of its runs, or stops one.
        // With rows to tell of and the rest in order: workflow-flow-kept.ts.
        'north_star_internal.workflow_answerable': [
            'north_star_internal.workflow_answerable($1,$2)',
            [some, 'digest'],
        ],
        'platform.workflow_proposal_rows': [
            'nullif(EXISTS (SELECT FROM platform.workflow_proposal_rows(NULL,NULL,NULL,10)),false)',
            [],
        ],
        'platform.workflow_run_rows': [
            'nullif(EXISTS (SELECT FROM platform.workflow_run_rows(NULL,NULL,NULL,10)),false)',
            [],
        ],
        'platform.workflow_may_stop': ['platform.workflow_may_stop()', []],
        'platform.workflow_stop_run': ['platform.workflow_stop_run($1)', [some]],
        'north_star_internal.workflow_somebody_may': [
            "north_star_internal.workflow_somebody_may($1,$2,'northstar.app:permission.only_a_robot',NULL)",
            [tenantId, environmentId],
        ],
    };
    for (const [name, [question, values]] of Object.entries(asked)) {
        const answer = await asOwner(w, robot, (client) => client
            .query(`SELECT ${question} AS yes`, values)
            .then(({ rows }) => rows[0]?.yes ?? false, message));
        strict_1.default.ok(answer === false ||
            (typeof answer === 'string' &&
                /refused|ownerOnly|issuanceRefused|unavailable|repeatRunPerson/u.test(answer)), `${name} took a robot for a person: ${String(answer)}`);
    }
    // The list is the database's own: a new question has to be added above, or
    // named here as one that asks nothing of the caller.
    const others = new Set([
        // Guards on rows, tested by the rows they refuse.
        'north_star_internal.ai_accounts_disjoint',
        'north_star_internal.ai_attribution_guard',
        'north_star_internal.ai_change_attribution_guard',
        'north_star_internal.ai_refuse_ai_decider',
        'north_star_internal.ai_refuse_policy_write',
        'north_star_internal.ai_requester_is_the_person',
        'north_star_internal.ledger_grant_immutable',
        // Behind a person's one-time grant, which no robot can be given (below).
        'platform.ledger_apply_stock_setup',
        // Rights reads: they need the caller's own role, which no robot has.
        'platform.ledger_stock_setup_read',
        'platform.open_item_receipt_cost',
        'platform.time_seconds_for_records',
        'north_star_internal.time_entries_read',
        'north_star_internal.time_spans_of',
        // They read the definition of a workflow, not who is calling.
        'north_star_internal.workflow_condition_source',
        'platform.workflow_date_occurrence',
        'platform.workflow_definition_digest',
        'platform.workflow_record_trigger_scope',
    ]);
    const { rows } = await w.admin.query(`SELECT DISTINCT p.pronamespace::regnamespace::text||'.'||p.proname AS name FROM pg_proc p
        WHERE p.prosrc ~ 'is_ai_employee|automation_principal_id|is_not_a_person|standing_is_owner' ORDER BY 1`);
    strict_1.default.deepEqual(rows
        .map(({ name }) => name)
        .filter((name) => !(name in asked) &&
        !others.has(name) &&
        !/\.(?:standing_|is_ai_employee|is_standing_robot)/u.test(name)), [], 'a new "is this a person" question must be tested with a robot');
}));
/**
 * Columns that say who carried a write out, whose page state or attempt a row
 * is, or which robot or AI employee it is about: none is a person's yes, and a
 * run must be able to stand in several. A new column belongs in the trigger
 * list, or here with a reason; the test is red until it is in one of them.
 */
const NOT_A_PERSONS_YES = new Set([
    'address_geocodes.principal_id',
    'address_installation_history.principal_id',
    'ai_employee_decisions.principal_id',
    'ai_employee_issuances.principal_id',
    'ai_settings.principal_id',
    // Whose question a call to the AI provider was; it needs a live staff
    // sign-in, which no robot has.
    'assistant_spending_calls.principal_id',
    'bank_deposits.principal_id',
    'bank_deposits.void_principal_id',
    'bank_reconciliation_events.principal_id',
    'boundary_lock_events.principal_id',
    'connections_history.principal_id',
    // MADE-COST-1: who pressed when costs were set to wait, as for a run of
    // depreciation; the press uses up the person's signed yes (`cost_head`).
    'cost_waits.principal_id',
    'custody_events.principal_id',
    'dated_factors.recorded_by',
    'document_match_evaluations.principal_id',
    'document_tolerances.principal_id',
    'document_upload_staging.principal_id',
    // IMPORT-FILE-1: who brought a file in, as for the jobs of an import; the
    // yes stands in the confirmation of the press.
    'file_imports.principal_id',
    'fixed_asset_runs.principal_id',
    'ledger_intercompany_reversals.principal_id',
    'ledger_intercompany_transactions.principal_id',
    'ledger_recognition_runs.principal_id',
    // Who wrote the line that names what its parts are for, a run too: the yes
    // to a move stands in the page's own confirmation.
    'line_cost_places.principal_id',
    'record_import_artifacts.principal_id',
    'record_import_attempts.principal_id',
    'record_import_jobs.principal_id',
    'record_import_receipts.principal_id',
    'record_template_audit.principal_id',
    'record_template_creations.principal_id',
    'record_writer_attempts.principal_id',
    'release_activation_attempts.execution_principal_id',
    'release_activation_history.execution_principal_id',
    'saved_master_filters.owner_principal_id',
    'schedule_actions.actor_principal_id',
    'schedule_revisions.actor_principal_id',
    'semantic_operation_receipts.principal_id',
    'standing_authorities.ai_principal_id',
    'standing_authorities.robot_principal_id',
    'standing_robots.principal_id',
    'task_journal_dismissals.starter_principal_id',
    'task_journals.principal_id',
    'tax_catalog_receipts.principal_id',
    'time_entry_heads.principal_id',
    'time_entry_revisions.actor_principal_id',
    'workflow_instances.trigger_principal_id',
]);
(0, node_test_1.default)('a robot is refused in every column that records a person or their yes', () => withWorld(async (w) => {
    const { robot } = await running(w);
    const guarded = (await w.admin.query(`SELECT c.relname AS tab, a.attname AS col FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
           JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=ANY(t.tgattr::int2[]) WHERE t.tgname='standing_never_a_person'
          ORDER BY 1,2`)).rows;
    strict_1.default.ok(guarded.length >= 40, String(guarded.length));
    for (const { tab, col } of guarded) {
        const refused = await asOwner(w, w.ann.context, (client) => outcomeOf(client.query(`INSERT INTO platform.${tab} (tenant_id, ${col}) VALUES ($1, $2)`, [w.scope.tenantId, robot.principalId])));
        strict_1.default.equal(refused, 'standing.notAPerson', `${tab}.${col}`);
    }
    // Every column named for a person's decision is guarded, new ones included.
    const named = new Set(guarded.map(({ tab, col }) => `${tab}.${col}`));
    // BATCH-257: `recorded_by` and `principal_id` too, in every table, unless
    // a foreign key to the staff accounts already keeps a robot out.
    const { rows } = await w.admin.query(`SELECT c.relname||'.'||a.attname AS at FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
        WHERE c.relnamespace='platform'::regnamespace AND c.relkind IN ('r','p') AND NOT c.relispartition
          AND a.attname ~ '(human_id|decided_by|signer_principal_id|confirmed_by|set_by|approver_id|signed_by|recorded_by|principal_id)$'
          AND c.relname NOT IN ('trust_action_invocations','trust_business_change_documents')
          AND NOT EXISTS (SELECT FROM pg_constraint f WHERE f.conrelid=c.oid AND f.contype='f'
            AND f.confrelid='platform.staff_accounts'::regclass AND a.attnum=ANY(f.conkey)) ORDER BY 1`);
    strict_1.default.deepEqual(rows
        .map(({ at }) => at)
        .filter((at) => !named.has(at) && !NOT_A_PERSONS_YES.has(at)), [], 'a new person column must refuse a robot');
}));
(0, node_test_1.default)('no run is ever given a person’s yes: ledger, open item, stock, custody and booking (S10)', () => withWorld(async (w) => {
    const { robot } = await running(w);
    const { tenantId: t, environmentId: e } = w.scope;
    const r = w.release;
    const issuer = new pg_1.default.Pool({
        ...w.connection,
        user: 'north_star_approval_issuer',
    });
    const id = () => (0, node_crypto_1.randomUUID)();
    const attest = {
        ledger: (by, human) => issuer.query("SELECT platform.ledger_attest_approval($1,'northstar.ledger:capability.journal',$2,$3,$4,$5,$6,1,'op.post',$7,'{}','SYSTEM')", [id(), t, e, by, human, r, id()]),
        'open item': (by, human) => issuer.query("SELECT platform.open_item_attest_approval($1,'northstar.openitem:capability.open_item_issue',$2,$3,$4,$5,$6,1,'op.issue',$7,'{}','SYSTEM')", [id(), t, e, by, human, r, id()]),
        stock: (by, human) => issuer.query("SELECT platform.inventory_attest_document($1,$2,$3,$4,$5,$6,1,'op.deliver',$7,'x:entity.y',$8,1,repeat('a',64),'SYSTEM','{}')", [id(), t, e, by, human, r, w.west, id()]),
        booking: (by, human) => issuer.query("SELECT platform.attest_booking_approval($1,$2,$3,$4,$5,$6,1,'op.confirm',$7,'{}','SYSTEM')", [id(), t, e, by, human, r, id()]),
    };
    try {
        for (const [writer, give] of Object.entries(attest)) {
            strict_1.default.equal(await outcomeOf(give(robot.principalId, w.ann.principalId)), 'standing.notAPerson', `${writer}: a robot was given the holder's yes`);
            strict_1.default.equal(await outcomeOf(give(w.ann.principalId, robot.principalId)), 'standing.notAPerson', `${writer}: a robot gave a yes`);
        }
        // The same calls for two people are taken, so the refusal is the robot's.
        strict_1.default.equal(await outcomeOf(attest.booking(w.bob.principalId, w.ann.principalId)), 'ok');
    }
    finally {
        await issuer.end();
    }
}));
(0, node_test_1.default)('what a run submits for approval is requested by its holder, in its company, for a listed operation', () => withWorld(async (w) => {
    const { robot, authority, occurrence } = await running(w);
    const submit = (row = {}, lease = { authority, occurrence }) => asOwner(w, robot, (client) => client
        .query(`INSERT INTO platform.record_move_approvals SELECT (jsonb_populate_record(NULL::platform.record_move_approvals, $1::jsonb)).*
               RETURNING requested_by`, [
        JSON.stringify({
            tenant_id: w.scope.tenantId,
            environment_id: w.scope.environmentId,
            approval_id: (0, node_crypto_1.randomUUID)(),
            approval_kind: 'move',
            record_type: 'test.app:entity.note',
            record_id: (0, node_crypto_1.randomUUID)(),
            legal_entity_id: w.west,
            operation_id: CREATE.operation,
            transition_id: 'send',
            arguments_digest: 'a'.repeat(64),
            image_digest: 'b'.repeat(64),
            release_id: w.release,
            pointer_fence: 1,
            decider_permission_id: READ.permission,
            decider_resource_id: READ.resource,
            requester_may_decide: false,
            requested_by: robot.principalId,
            requested_at: new Date().toISOString(),
            status: 'PENDING',
            ...row,
        }),
    ])
        .then(({ rows }) => rows[0].requested_by, message), lease);
    strict_1.default.equal(await submit(), w.ann.principalId, 'the holder is the requester, so they cannot also decide it');
    for (const row of [
        { legal_entity_id: w.east },
        { legal_entity_id: null },
        { operation_id: OTHER_OPERATION },
    ])
        strict_1.default.equal(await submit(row), 'standing.requesterUnknown');
    await w.authorities.end(w.bob.context, authority);
    strict_1.default.equal(await submit(), 'standing.requesterUnknown');
}));
