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
// postgres-suite: postgres-191 (estimate 7 s)
/**
 * SCHED-2b (docs/design-notes/SCHEDULER-SHARED.md §5, §6; design read amendments
 * 14, 15, 24, 31; SCHED-2a confirm item 13; migration 0149): pause, resume, end,
 * catch-up, the switch-on bound and retry. One migrated database; every test
 * declares its own tenant and runs the worker over its own scope only. Time
 * passing is simulated by moving a schedule's stored next occurrence back, and
 * each pass decides at an injected instant (the claim can only hold back).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const workflow_schedule_js_1 = require("../../packages/canonical-model/src/workflow-schedule.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const schedules_js_1 = require("../../packages/postgres-provider/src/schedules.js");
const workflow_consumer_js_1 = require("../../packages/postgres-provider/src/workflow-consumer.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const schedule_work_js_1 = require("../../packages/runtime/src/schedule-work.js");
const business_calendar_seed_js_1 = require("../helpers/business-calendar-seed.js");
const postgres_js_1 = require("../helpers/postgres.js");
const schedule_test_kind_js_1 = require("../helpers/schedule-test-kind.js");
let database;
let finish = () => undefined;
let finished = Promise.resolve();
(0, node_test_1.before)(() => {
    database = new Promise((resolve, reject) => {
        finished = (0, postgres_js_1.withEphemeralPostgres)('schedule-lifecycle', async (opened) => {
            const client = await opened.pool.connect();
            try {
                await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)('db/migrations'));
            }
            finally {
                client.release();
            }
            await (0, schedule_test_kind_js_1.installTestEffects)(opened.pool);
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
const recurrence = (0, schedule_work_js_1.scheduleRecurrenceFrom)(schedule_test_kind_js_1.dailyAtRecurrence, (date) => date.getTime(), (instant) => new Date(instant));
const MINUTE = 60_000;
const DAY = 86_400_000;
const ZONE = 'America/Toronto';
const keyOf = (ms) => new Date(ms).toISOString().slice(0, 10);
/** The civil date `days` before today (UTC date of the real clock). */
const today = Date.now();
const daysAgo = (days) => keyOf(today - days * DAY);
/** When the test rule (daily 08:00, company zone) is due on a civil date. */
const dueOf = (key) => new Date((0, workflow_schedule_js_1.localWallInstant)(Date.parse(key + 'T08:00:00Z'), ZONE));
const EACH = { id: schedule_test_kind_js_1.TEST_RECORD_KIND, catchUp: 'each' };
async function world(kinds = [EACH], decide = recurrence) {
    const { pool: admin, runtime, worker, connection } = await database;
    const tenantId = (0, node_crypto_1.randomUUID)(), environmentId = (0, node_crypto_1.randomUUID)(), role = (0, node_crypto_1.randomUUID)(), company = (0, node_crypto_1.randomUUID)();
    await admin.query('INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)', [
        tenantId,
        'sched2b-' + tenantId,
    ]);
    await admin.query("INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'demo')", [tenantId, environmentId]);
    await admin.query("INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'books')", [tenantId, environmentId, role]);
    await (0, business_calendar_seed_js_1.seedBusinessCalendar)(admin, { tenantId, timeZone: ZONE });
    const staff = async () => {
        const principalId = (0, node_crypto_1.randomUUID)();
        await admin.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
       VALUES ($1,$2,$3::uuid,sha256(convert_to($1::uuid::text||$3::uuid::text,'UTF8')),'Staff','local','active')`, [tenantId, environmentId, principalId]);
        await admin.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,principal_id,membership_id,legal_entity_id)
       VALUES ($1,$2,$3,$4,gen_random_uuid(),$5)`, [tenantId, environmentId, role, principalId, company]);
        return new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
            tenantId,
            environmentId,
            principalId,
        })).enter({});
    };
    const owner = await staff();
    const scope = { tenantId, environmentId };
    const scopedPort = (pool) => {
        const port = (0, schedules_js_1.postgresScheduleWorkPort)(pool);
        return {
            scopes: async () => [scope],
            claim: (s, at, decide) => port.claim(s, at, decide),
            finish: (o, outcome) => port.finish(o, outcome),
        };
    };
    const port = scopedPort(worker);
    const schedules = new schedules_js_1.PostgresSchedules(runtime, decide, kinds);
    const pass = (at, handlers = [(0, schedule_test_kind_js_1.testRecordKind)(admin)], through = port) => (0, schedule_work_js_1.runSchedulePass)(through, {
        kinds: handlers,
        recurrence: decide,
        clock: () => at,
    });
    const save = async (rule = { at: '08:00', start: '2026-01-01' }) => {
        const id = (0, node_crypto_1.randomUUID)();
        await schedules.save(owner, {
            companyId: company,
            scheduleId: id,
            kind: schedule_test_kind_js_1.TEST_RECORD_KIND,
            rule,
            payload: {},
            expectedRevision: 0,
        });
        return id;
    };
    /** As if the schedule had been saved long ago and its next date is `days` back. */
    const backdate = async (id, days) => {
        const key = daysAgo(days);
        await admin.query("UPDATE platform.schedules SET next_key=$2::date, next_due_at=$3, armed_at=$3::timestamptz - interval '1 hour' WHERE schedule_id=$1", [id, key, dueOf(key)]);
        return key;
    };
    const schedule = async (id) => (await admin.query('SELECT state, suspended_reason, suspended_code, next_key::text AS next_key, next_due_at, armed_at FROM platform.schedules WHERE schedule_id=$1', [id])).rows[0];
    const occurrences = async (id) => (await admin.query('SELECT occurrence_key::text AS occurrence_key, state, skip_reason, retries FROM platform.schedule_occurrences WHERE schedule_id=$1 ORDER BY occurrence_key', [id])).rows;
    const effects = async (id) => (await admin.query('SELECT occurrence_key::text AS occurrence_key FROM public.schedule_test_effects WHERE schedule_id=$1 ORDER BY created_at, occurrence_key', [id])).rows.map((row) => row.occurrence_key);
    return {
        admin,
        worker,
        connection,
        company,
        owner,
        staff,
        scope,
        port,
        scopedPort,
        schedules,
        pass,
        save,
        backdate,
        schedule,
        occurrences,
        effects,
    };
}
(0, node_test_1.default)('a paused schedule never fires (pause)', async () => {
    const w = await world();
    const id = await w.save();
    await w.schedules.pause(w.owner, w.company, id);
    const key = await w.backdate(id, 3);
    const at = new Date(dueOf(key).getTime() + MINUTE);
    // The claim definer itself: a paused schedule's next occurrence is not claimed.
    const claimed = await (0, workflow_consumer_js_1.withWorkflowTransaction)(w.worker, { tenant_id: w.scope.tenantId, environment_id: w.scope.environmentId }, (client) => client.query('SELECT schedule_id FROM platform.schedule_claim_due(10, $1)', [at]));
    strict_1.default.deepEqual(claimed.rows, [], "paused: a paused schedule's occurrence was claimed");
    await w.pass(at);
    strict_1.default.deepEqual(await w.effects(id), [], 'paused: a paused schedule fired');
    strict_1.default.deepEqual(await w.occurrences(id), []);
    // A paused schedule is not revised (a save would re-arm it unrecorded).
    await strict_1.default.rejects(w.schedules.save(w.owner, {
        companyId: w.company,
        scheduleId: id,
        kind: schedule_test_kind_js_1.TEST_RECORD_KIND,
        rule: { at: '09:00', start: '2026-01-01' },
        payload: {},
        expectedRevision: 1,
    }), /schedule\.paused/u);
});
(0, node_test_1.default)('resuming fires none of the dates that fell while paused; each is recorded skipped (C11)', async () => {
    const w = await world();
    const id = await w.save();
    await w.schedules.pause(w.owner, w.company, id);
    const first = await w.backdate(id, 4);
    await w.schedules.resume(w.owner, w.company, id);
    const resumed = await w.schedule(id);
    strict_1.default.equal(resumed.state, 'active');
    strict_1.default.ok(resumed.next_due_at > resumed.armed_at);
    await w.pass(new Date());
    strict_1.default.deepEqual(await w.effects(id), [], 'C11 resume fired the paused backlog');
    const skipped = await w.occurrences(id);
    strict_1.default.ok(skipped.length >= 4, JSON.stringify(skipped));
    strict_1.default.equal(skipped[0].occurrence_key, first);
    strict_1.default.ok(skipped.every((o) => o.state === 'skipped' && o.skip_reason === 'paused'));
    strict_1.default.deepEqual((0, schedule_work_js_1.scheduleMissedWords)(skipped.map((o) => ({ state: o.state, skipReason: o.skip_reason }))), [
        `${String(skipped.length)} runs did not run while this schedule was paused.`,
    ]);
    const history = await w.schedules.history(w.owner, w.company, id);
    strict_1.default.deepEqual(history.map((a) => a.actorPrincipalId), [w.owner.principalId, w.owner.principalId]);
    strict_1.default.deepEqual(history.map((a) => [a.action, a.previousState, a.skipped]), [
        ['resume', 'paused', skipped.length],
        ['pause', 'active', 0],
    ]);
});
(0, node_test_1.default)('a claim whose lease expires after its schedule is paused is skipped, never run again', async () => {
    const w = await world();
    const id = await w.save();
    const key = await w.backdate(id, 1);
    let runs = 0;
    const crashing = {
        id: schedule_test_kind_js_1.TEST_RECORD_KIND,
        async run() {
            runs += 1;
            throw new Error('crashes before its effect');
        },
    };
    const at = new Date(dueOf(key).getTime() + MINUTE);
    await strict_1.default.rejects(w.pass(at, [crashing]), /Schedule pass failed/u);
    await w.schedules.pause(w.owner, w.company, id);
    await w
        .pass(new Date(at.getTime() + 6 * MINUTE), [crashing])
        .catch(() => undefined);
    strict_1.default.equal(runs, 1, 'paused: an expired claim of a paused schedule ran again');
    strict_1.default.deepEqual((await w.occurrences(id)).map((o) => [o.state, o.skip_reason]), [['skipped', 'paused']]);
});
(0, node_test_1.default)('ending a schedule is final: nothing fires and it is never resumed or saved again', async () => {
    const w = await world();
    const id = await w.save();
    const key = await w.backdate(id, 2);
    await w.schedules.end(w.owner, w.company, id);
    await w.pass(new Date(dueOf(key).getTime() + DAY + MINUTE));
    strict_1.default.deepEqual(await w.effects(id), [], 'ended: an ended schedule fired');
    strict_1.default.deepEqual([(await w.schedule(id)).state, (await w.schedule(id)).next_key], ['ended', null]);
    await strict_1.default.rejects(w.schedules.resume(w.owner, w.company, id), /schedule\.resumeRefused/u);
    await strict_1.default.rejects(w.schedules.save(w.owner, {
        companyId: w.company,
        scheduleId: id,
        kind: schedule_test_kind_js_1.TEST_RECORD_KIND,
        rule: { at: '08:00', start: '2026-01-01' },
        payload: {},
        expectedRevision: 1,
    }), /schedule\.conflict/u);
    await strict_1.default.rejects(w.schedules.end(w.owner, w.company, id), /schedule\.notActive/u);
});
(0, node_test_1.default)('latest only: seven missed runs fire once, the latest; the others are skipped superseded (C12a)', async () => {
    const w = await world([schedule_test_kind_js_1.TEST_RECORD_KIND]);
    const id = await w.save();
    await w.backdate(id, 7);
    const latest = daysAgo(1);
    await w.pass(new Date(dueOf(latest).getTime() + MINUTE));
    strict_1.default.deepEqual(await w.effects(id), [latest], 'C12a latest only fired more than the latest');
    const all = await w.occurrences(id);
    strict_1.default.deepEqual(all.map((o) => [o.occurrence_key, o.state, o.skip_reason]), [
        ...[7, 6, 5, 4, 3, 2].map((d) => [daysAgo(d), 'skipped', 'superseded']),
        [latest, 'done', null],
    ]);
    strict_1.default.deepEqual((0, schedule_work_js_1.scheduleMissedWords)(all.map((o) => ({ state: o.state, skipReason: o.skip_reason }))), ['6 runs did not run because a newer date was due.']);
    strict_1.default.ok((await w.schedule(id)).next_key > latest);
});
(0, node_test_1.default)('each: missed drafts within the switch-on bound all fire, oldest first (C12b)', async () => {
    const w = await world();
    const id = await w.save();
    await w.backdate(id, 3);
    await w.pass(new Date(dueOf(daysAgo(1)).getTime() + MINUTE));
    strict_1.default.deepEqual(await w.effects(id), [daysAgo(3), daysAgo(2), daysAgo(1)], 'C12b each dropped a missed draft');
    strict_1.default.deepEqual((await w.occurrences(id)).map((o) => o.state), ['done', 'done', 'done']);
});
(0, node_test_1.default)('after a long gap, each fires at most the bound and holds the rest for a person (amendment 15)', async () => {
    const w = await world();
    const id = await w.save();
    await w.backdate(id, 12);
    await w.pass(new Date(dueOf(daysAgo(1)).getTime() + MINUTE));
    strict_1.default.deepEqual(await w.effects(id), [daysAgo(3), daysAgo(2), daysAgo(1)], 'amendment 15 a long gap created every missed draft unasked');
    const all = await w.occurrences(id);
    strict_1.default.deepEqual(all.filter((o) => o.state === 'skipped').map((o) => o.skip_reason), Array(9).fill('backlog'));
    strict_1.default.deepEqual((0, schedule_work_js_1.scheduleMissedWords)(all.map((o) => ({ state: o.state, skipReason: o.skip_reason }))), ['9 runs exceeded the catch-up limit.']);
    // A person runs one of the held drafts: same key, once.
    await w.schedules.retry(w.owner, w.company, id, daysAgo(12));
    await w.pass(new Date(dueOf(daysAgo(1)).getTime() + 2 * MINUTE));
    strict_1.default.deepEqual((await w.effects(id)).sort(), [
        daysAgo(12),
        daysAgo(3),
        daysAgo(2),
        daysAgo(1),
    ]);
});
(0, node_test_1.default)('a past start fires no backlog: the first occurrence is the first after the save (C12c)', async () => {
    const w = await world();
    const id = (0, node_crypto_1.randomUUID)();
    const start = daysAgo(40);
    const saved = await w.schedules
        .save(w.owner, {
        companyId: w.company,
        scheduleId: id,
        kind: schedule_test_kind_js_1.TEST_RECORD_KIND,
        rule: { at: '08:00', start },
        payload: {},
        expectedRevision: 0,
    })
        .then(() => 'saved', (error) => error.message);
    strict_1.default.equal(saved, 'saved', 'C12c a past start offered its backlog to the store: ' + saved);
    const row = await w.schedule(id);
    strict_1.default.ok(row.next_due_at > row.armed_at);
    await w.pass(new Date());
    strict_1.default.deepEqual(await w.effects(id), []);
    strict_1.default.deepEqual(await w.occurrences(id), []);
});
(0, node_test_1.default)('an occurrence later than its stale window is skipped, not fired', async () => {
    const w = await world([
        { id: schedule_test_kind_js_1.TEST_RECORD_KIND, catchUp: 'latestOnly', staleAfterMinutes: 60 },
    ]);
    const id = await w.save();
    const key = await w.backdate(id, 1);
    await w.pass(new Date(dueOf(key).getTime() + 3 * 60 * MINUTE));
    strict_1.default.deepEqual(await w.effects(id), [], 'stale: an occurrence past its stale window fired');
    strict_1.default.deepEqual((await w.occurrences(id)).map((o) => [o.state, o.skip_reason]), [['skipped', 'stale']]);
});
(0, node_test_1.default)('the next occurrence waits while the previous one is claimed (amendment 31)', async () => {
    const w = await world();
    const id = await w.save();
    const key = await w.backdate(id, 1);
    const decide = (o, calendar) => (0, schedule_work_js_1.scheduleCatchUp)(recurrence, o, calendar);
    // Claimed now; its lease runs five minutes from now.
    const [first] = await w.port.claim(w.scope, new Date(Date.now() - 1000), decide);
    strict_1.default.equal(first.occurrenceKey, key);
    // Time passes: the next occurrence is due while the first is still running.
    await w.admin.query("UPDATE platform.schedules SET next_due_at=clock_timestamp() - interval '10 seconds', armed_at='2000-01-01' WHERE schedule_id=$1", [id]);
    const overlapping = await w.port.claim(w.scope, new Date(), decide);
    strict_1.default.deepEqual(overlapping.map((o) => o.occurrenceKey), [], 'amendment 31 the next occurrence ran while the previous was claimed');
    strict_1.default.equal(await w.port.finish(first, { state: 'done', outcome: {} }), true);
    const [next] = await w.port.claim(w.scope, new Date(), decide);
    strict_1.default.ok(next.occurrenceKey > key);
});
(0, node_test_1.default)('a failed occurrence is retried under its own key: no second effect, three retries at most, each recorded (amendment 14)', async () => {
    const w = await world();
    const id = await w.save();
    const key = await w.backdate(id, 1);
    // Makes its effect, then reports failure (as a partly done delivery would).
    const failing = {
        id: schedule_test_kind_js_1.TEST_RECORD_KIND,
        async run(occurrence, context) {
            await w.admin.query(`INSERT INTO public.schedule_test_effects (effect_key, schedule_id, occurrence_key, attempt)
         VALUES ($1, $2, $3::date, $4) ON CONFLICT (effect_key) DO NOTHING`, [
                context.idempotencyKey('create'),
                occurrence.scheduleId,
                occurrence.occurrenceKey,
                occurrence.attempts,
            ]);
            return { state: 'failed', outcome: { reason: 'test.partly' } };
        },
    };
    await w.pass(new Date(dueOf(key).getTime() + MINUTE), [failing]);
    strict_1.default.deepEqual((await w.occurrences(id)).map((o) => o.state), ['failed']);
    // Before today's own occurrence is due, so only the retried one runs.
    const later = new Date(dueOf(key).getTime() + 2 * MINUTE);
    // Nothing but a failed (or held) occurrence of an active schedule is retried.
    for (let retry = 1; retry <= 3; retry += 1) {
        strict_1.default.equal(await w.schedules.retry(w.owner, w.company, id, key), retry);
        await w.pass(later, [failing]);
        strict_1.default.deepEqual(await w.effects(id), [key], 'amendment 14 a retry created a second effect');
    }
    await strict_1.default.rejects(w.schedules.retry(w.owner, w.company, id, key), /schedule\.retryExhausted/u, 'retry: a fourth retry was accepted');
    const [occurrence] = await w.occurrences(id);
    strict_1.default.deepEqual([occurrence.state, occurrence.retries], ['failed', 3]);
    const history = await w.schedules.history(w.owner, w.company, id);
    strict_1.default.deepEqual(history.map((a) => [
        a.action,
        a.occurrenceKey,
        a.retryNumber,
        a.previousOutcome,
    ]), [3, 2, 1].map((n) => ['retry', key, n, { reason: 'test.partly' }]));
    // A done occurrence is not retried; a paused schedule's is not either.
    const done = await w.save();
    const doneKey = await w.backdate(done, 1);
    await w.pass(new Date(dueOf(doneKey).getTime() + MINUTE));
    await strict_1.default.rejects(w.schedules.retry(w.owner, w.company, done, doneKey), /schedule\.retryRefused/u);
    await w.schedules.pause(w.owner, w.company, done);
    await strict_1.default.rejects(w.schedules.retry(w.owner, w.company, done, doneKey), /schedule\.notActive/u);
});
(0, node_test_1.default)('a transient error while deciding the next occurrence rolls the claim back and suspends nothing (confirm item 13)', async () => {
    const w = await world();
    const id = await w.save();
    const key = await w.backdate(id, 1);
    const impatient = new pg_1.default.Pool({
        ...w.connection,
        user: 'north_star_workflow_worker',
        options: '-c lock_timeout=200',
    });
    const blocker = await w.admin.connect();
    try {
        await blocker.query('BEGIN');
        await blocker.query('LOCK TABLE platform.business_calendar_versions IN ACCESS EXCLUSIVE MODE');
        // The claim rolls back (the pass reports it); nothing is decided.
        const failed = await w
            .pass(new Date(dueOf(key).getTime() + MINUTE), undefined, w.scopedPort(impatient))
            .then(() => null, (error) => error.errors[0].code);
        await blocker.query('ROLLBACK');
        const row = await w.schedule(id);
        strict_1.default.deepEqual([row.state, row.suspended_code, (await w.occurrences(id)).length], ['active', null, 0], 'item 13 a transient error failed the run or suspended the schedule');
        strict_1.default.equal(failed, '55P03');
        await w.pass(new Date(dueOf(key).getTime() + MINUTE), undefined, w.scopedPort(impatient));
        strict_1.default.deepEqual(await w.effects(id), [key]);
    }
    finally {
        await blocker.query('ROLLBACK').catch(() => undefined);
        blocker.release();
        await impatient.end();
    }
});
(0, node_test_1.default)('a schedule stepped past keeps its reason even when its date already had an occurrence (confirm item 13)', async () => {
    const w = await world();
    const id = await w.save();
    const key = await w.backdate(id, 1);
    const at = new Date(dueOf(key).getTime() + MINUTE);
    await w.pass(at);
    // The date fires again (a re-saved wall time) with a rule the recurrence refuses.
    await w.admin.query("UPDATE platform.schedules SET next_key=$2::date, next_due_at=$3, recurrence='{}' WHERE schedule_id=$1", [id, key, new Date(at.getTime() + MINUTE)]);
    await w.pass(new Date(at.getTime() + 2 * MINUTE));
    const row = await w.schedule(id);
    strict_1.default.deepEqual([row.state, row.suspended_reason, row.suspended_code], ['suspended', 'recurrence', 'schedule.recurrenceInvalid'], 'item 13 a stepped-past schedule kept no reason');
    strict_1.default.deepEqual((await w.occurrences(id)).map((o) => o.state), ['done']);
});
(0, node_test_1.default)("only a schedule's owner, in its own company, pauses, resumes, ends, retries or reads its history (company wall)", async () => {
    const w = await world();
    const id = await w.save();
    const colleague = await w.staff();
    for (const act of [
        () => w.schedules.pause(colleague, w.company, id),
        () => w.schedules.end(colleague, w.company, id),
        () => w.schedules.resume(colleague, w.company, id),
        () => w.schedules.retry(colleague, w.company, id, daysAgo(1)),
    ])
        await strict_1.default.rejects(act(), /schedule\.unavailable/u, "company wall: a colleague acted on another person's schedule");
    strict_1.default.equal((await w.schedule(id)).state, 'active', "company wall: a colleague paused or ended another person's schedule");
    await w.schedules.pause(w.owner, w.company, id);
    strict_1.default.deepEqual(await w.schedules.history(colleague, w.company, id), [], "company wall: a colleague read another person's schedule history");
    strict_1.default.equal((await w.schedules.history(w.owner, w.company, id)).length, 1);
});
// Save first, then move the stored rule's cursor back as for a worker outage.
// The next call after the last date exhausts the rule.
const finite = (rule, calendar, after, through) => after !== null && after >= daysAgo(1)
    ? null
    : recurrence(rule, calendar, after, through);
const atDay = (days, minutes = 1) => new Date(dueOf(daysAgo(days)).getTime() + minutes * MINUTE);
const claimNext = (occurrence, calendar) => (0, schedule_work_js_1.scheduleCatchUp)(recurrence, occurrence, calendar);
const fail = {
    id: schedule_test_kind_js_1.TEST_RECORD_KIND,
    async run() {
        return { state: 'failed', outcome: {} };
    },
};
(0, node_test_1.default)('run-out drains every recorded occurrence', async () => {
    const w = await world([EACH], finite);
    const id = await w.save();
    await w.backdate(id, 3);
    await w.pass(atDay(1));
    strict_1.default.equal((await w.schedule(id)).state, 'ended');
    strict_1.default.deepEqual(await w.effects(id), [daysAgo(3), daysAgo(2), daysAgo(1)], 'run-out dropped a waiting occurrence');
});
(0, node_test_1.default)('run-out reclaims a crashed final date and permits retry until the owner ends it', async () => {
    const w = await world([EACH], finite);
    const id = await w.save();
    const key = await w.backdate(id, 1);
    const crash = (0, schedule_test_kind_js_1.testRecordKind)(w.admin, new Set([id + '@' + key]));
    await strict_1.default.rejects(w.pass(atDay(1), [crash]), /Schedule pass failed/u);
    strict_1.default.equal((await w.schedule(id)).state, 'ended');
    await w.pass(atDay(1, 7), [fail]);
    strict_1.default.equal((await w.occurrences(id))[0].state, 'failed', 'run-out lost the final lease');
    strict_1.default.equal(await w.schedules.retry(w.owner, w.company, id, key), 1);
    await w.pass(atDay(1, 8), [fail]);
    await w.schedules.end(w.owner, w.company, id);
    await strict_1.default.rejects(w.schedules.retry(w.owner, w.company, id, key), /schedule.notActive/u, 'owner-ended schedule accepted retry');
    strict_1.default.deepEqual(await w.effects(id), [key]);
});
(0, node_test_1.default)('an all-past rule saves its policy without a first run', async () => {
    const w = await world([{ ...EACH, backlogLimit: 7 }], () => null);
    const id = await w.save();
    strict_1.default.deepEqual((await w.admin.query('SELECT state, catch_up, backlog_limit, next_key FROM platform.schedules WHERE schedule_id=$1', [id])).rows, [{ state: 'ended', catch_up: 'each', backlog_limit: 7, next_key: null }]);
    await strict_1.default.rejects(w.schedules.setCatchUp(w.owner, w.company, id, EACH), /schedule.notActive/u);
    await w.pass(atDay(1));
    strict_1.default.deepEqual(await w.occurrences(id), []);
});
(0, node_test_1.default)('the retry transition requires a matching action under the same key', async () => {
    const w = await world();
    const id = await w.save();
    const key = await w.backdate(id, 2);
    await w.pass(atDay(1), [fail]);
    await w.schedules.retry(w.owner, w.company, id, key);
    await strict_1.default.rejects(w.admin.query("UPDATE platform.schedule_occurrences SET state='due', finished_at=NULL, retries=1, outcome=NULL WHERE schedule_id=$1 AND occurrence_key=$2", [id, daysAgo(1)]), /schedule.occurrenceFinal/u, 'unpaired retry passed the trigger');
});
(0, node_test_1.default)('the stale window also covers owner retries', async () => {
    const w = await world([{ ...EACH, staleAfterMinutes: 60 }]);
    const id = await w.save();
    const key = await w.backdate(id, 3);
    await w.pass(atDay(3), [fail]);
    await strict_1.default.rejects(w.schedules.retry(w.owner, w.company, id, key), /schedule.retryStale/u, 'a stale retry was accepted');
    strict_1.default.deepEqual(await w.schedules.history(w.owner, w.company, id), []);
});
(0, node_test_1.default)('a waiting occurrence can become stale behind a claim', async () => {
    const w = await world([{ ...EACH, staleAfterMinutes: 1500 }]);
    const id = await w.save();
    await w.backdate(id, 4);
    const [first] = await w.port.claim(w.scope, atDay(3), claimNext);
    strict_1.default.equal(first.occurrenceKey, daysAgo(4));
    await w.port.finish(first, { state: 'done', outcome: {} });
    await w.pass(atDay(2, 61));
    strict_1.default.equal((await w.occurrences(id))[1].skip_reason, 'stale', 'waiting stale run was dispatched');
});
(0, node_test_1.default)('waiting runs cannot overtake another waiting or claimed run', async () => {
    const w = await world();
    const id = await w.save();
    await w.backdate(id, 3);
    const [first] = await w.port.claim(w.scope, atDay(1), claimNext);
    strict_1.default.deepEqual(await w.port.claim(w.scope, atDay(1, 2), claimNext), [], 'waiting run overtook a claimed run');
    await w.port.finish(first, { state: 'done', outcome: {} });
    const claimed = await (0, workflow_consumer_js_1.withWorkflowTransaction)(w.worker, { tenant_id: w.scope.tenantId, environment_id: w.scope.environmentId }, (client) => client.query('SELECT occurrence_key::text AS key FROM platform.schedule_claim_due(10,$1)', [atDay(1, 3)]));
    strict_1.default.deepEqual(claimed.rows, [{ key: daysAgo(2) }], 'more than one waiting run was claimed');
});
for (const action of ['pause', 'end']) {
    (0, node_test_1.default)(action + ' clears waiting runs immediately', async () => {
        const w = await world();
        const id = await w.save();
        await w.backdate(id, 3);
        const [first] = await w.port.claim(w.scope, atDay(1), claimNext);
        await w.schedules[action](w.owner, w.company, id);
        const reason = action === 'pause' ? 'paused' : 'ended';
        strict_1.default.deepEqual((await w.occurrences(id)).map((o) => [o.state, o.skip_reason]), [
            ['claimed', null],
            ['skipped', reason],
            ['skipped', reason],
        ], action + ' left waiting runs');
        strict_1.default.equal(await w.port.finish(first, { state: 'done', outcome: {} }), true);
    });
}
(0, node_test_1.default)('a pause followed by resume still cancels lease recovery', async () => {
    const w = await world();
    const id = await w.save();
    const key = await w.backdate(id, 2);
    const crash = (0, schedule_test_kind_js_1.testRecordKind)(w.admin, new Set([id + '@' + key]));
    await strict_1.default.rejects(w.pass(atDay(2), [crash]), /Schedule pass failed/u);
    await w.schedules.pause(w.owner, w.company, id);
    await w.schedules.resume(w.owner, w.company, id);
    await w.pass(atDay(2, 7));
    const row = (await w.occurrences(id))[0];
    strict_1.default.deepEqual([row.state, row.skip_reason], ['skipped', 'paused'], 'resume revived a cancelled lease');
    strict_1.default.deepEqual(await w.effects(id), [key]);
});
(0, node_test_1.default)('stale dates outrank backlog and can never be offered as held runs', async () => {
    const w = await world([
        { ...EACH, backlogLimit: 1, staleAfterMinutes: 1500 },
    ]);
    const id = await w.save();
    await w.backdate(id, 3);
    await w.pass(atDay(1));
    strict_1.default.deepEqual((await w.occurrences(id)).map((o) => o.skip_reason), ['stale', 'backlog', null], 'stale date held as backlog');
});
(0, node_test_1.default)('worker catch-up counts older dates even on an existing first key', async () => {
    const w = await world();
    const id = await w.save({ at: '08:00', start: daysAgo(502) });
    // The first date already fired on a prior revision. No fresh claim token
    // exists on the second advance to carry the count of omitted dates.
    await w.backdate(id, 410);
    await w.pass(atDay(410));
    await w.backdate(id, 410);
    await w.pass(atDay(1));
    const history = await w.schedules.history(w.owner, w.company, id);
    strict_1.default.deepEqual(history.map((a) => [a.action, a.notListed, a.actorPrincipalId]), [['catchUp', 9, null]], 'worker overflow count missing');
    strict_1.default.equal((await w.occurrences(id)).length, 401);
    strict_1.default.deepEqual(await w.effects(id), [
        daysAgo(410),
        daysAgo(3),
        daysAgo(2),
        daysAgo(1),
    ]);
});
(0, node_test_1.default)('a missing calendar suspends even the advance that discovers it', async () => {
    const w = await world();
    const id = await w.save();
    const key = await w.backdate(id, 2);
    const [result] = await w.port.claim(w.scope, atDay(1), () => ({
        next: null,
        unarmed: 'calendar',
        missed: [{ key: daysAgo(1), dueAt: dueOf(daysAgo(1)) }],
    }));
    strict_1.default.equal(result.leaseToken, null, 'calendar suspension fired a recorded date');
    strict_1.default.equal((await w.schedule(id)).state, 'suspended');
    strict_1.default.deepEqual((await w.occurrences(id)).map((o) => o.skip_reason), ['suspended', 'suspended']);
    await strict_1.default.rejects(w.schedules.retry(w.owner, w.company, id, key), /schedule.notActive/u);
    await w.schedules.resume(w.owner, w.company, id);
    await w.pass(atDay(1, 7));
    strict_1.default.deepEqual(await w.effects(id), []);
});
(0, node_test_1.default)('thrown recurrence suspends with a bounded reason', async () => {
    const w = await world();
    const id = await w.save();
    await w.backdate(id, 1);
    await w.port.claim(w.scope, atDay(1), () => {
        throw new Error('internal detail');
    });
    const row = await w.schedule(id);
    strict_1.default.deepEqual([row.state, row.suspended_code], ['suspended', 'schedule.recurrenceThrew']);
    const [o] = await w.schedules.occurrences(w.owner, w.company, id);
    strict_1.default.deepEqual(o.outcome, {
        reason: 'schedule.advanceFailed',
        code: 'schedule.recurrenceThrew',
    });
});
(0, node_test_1.default)('a catch-up change applies to the next pass and is scoped by owner, company and tenant', async () => {
    const w = await world();
    const id = await w.save();
    await w.schedules.setCatchUp(w.owner, w.company, id, {
        catchUp: 'latestOnly',
    });
    await w.backdate(id, 3);
    await w.pass(atDay(1));
    strict_1.default.deepEqual(await w.effects(id), [daysAgo(1)]);
    await w.schedules.pause(w.owner, w.company, id);
    const foreign = await world();
    for (const [person, company] of [
        [await w.staff(), w.company],
        [w.owner, (0, node_crypto_1.randomUUID)()],
        [foreign.owner, foreign.company],
    ]) {
        for (const act of [
            () => w.schedules.pause(person, company, id),
            () => w.schedules.resume(person, company, id),
            () => w.schedules.end(person, company, id),
            () => w.schedules.retry(person, company, id, daysAgo(1)),
            () => w.schedules.setCatchUp(person, company, id, EACH),
        ])
            await strict_1.default.rejects(act(), /schedule.unavailable/u);
        strict_1.default.deepEqual(await w.schedules.history(person, company, id), []);
    }
    strict_1.default.equal((await w.schedule(id)).state, 'paused');
    strict_1.default.equal((await w.schedules.history(w.owner, w.company, id)).length, 1);
});
