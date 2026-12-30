"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dueRecords = exports.recordNo = exports.recurrence = exports.OTHER = exports.TOUCH = exports.TEST_DAILY_KIND = void 0;
exports.testDailyWork = testDailyWork;
exports.installDailyEffects = installDailyEffects;
exports.dailyWorld = dailyWorld;
/**
 * DAILY-STEP test parts. `testDailyWork` is the only due reader and step there is;
 * no runtime code can import it (test/unit/daily-work.test.ts). `withDailyWorld`
 * drives the real tables, logins and guards with the test's own effect: a row in
 * `public.daily_test_effects` keyed by the request key, written with its audit row
 * in one transaction, as the application's gateway writes a receipt.
 */
const node_assert_1 = require("node:assert");
const node_crypto_1 = require("node:crypto");
const daily_work_js_1 = require("../../packages/runtime/src/daily-work.js");
const daily_items_js_1 = require("../../packages/postgres-provider/src/daily-items.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const schedules_js_1 = require("../../packages/postgres-provider/src/schedules.js");
const standing_authority_js_1 = require("../../packages/postgres-provider/src/standing-authority.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const schedule_work_js_1 = require("../../packages/runtime/src/schedule-work.js");
const business_calendar_seed_js_1 = require("./business-calendar-seed.js");
const schedule_test_kind_js_1 = require("./schedule-test-kind.js");
const standing_authority_js_2 = require("./standing-authority.js");
exports.TEST_DAILY_KIND = 'test.daily';
exports.TOUCH = {
    operation: 'test.app:operation.note_touch',
    permission: 'test.app:permission.note_touch',
    resource: 'test.app:entity.note',
};
exports.OTHER = {
    operation: 'test.app:operation.note_other',
    permission: 'test.app:permission.note_other',
    resource: 'test.app:entity.note',
};
exports.recurrence = (0, schedule_work_js_1.scheduleRecurrenceFrom)(schedule_test_kind_js_1.dailyAtRecurrence, (date) => date.getTime(), (instant) => new Date(instant));
/** Record `n`: IDs ascend with it. */
const recordNo = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
exports.recordNo = recordNo;
const dueRecords = (count, because = 'reached its state') => Array.from({ length: count }, (_, n) => ({
    recordId: (0, exports.recordNo)(n + 1),
    because,
}));
exports.dueRecords = dueRecords;
/** The test-only X and Y: X answers from `due()`, in pages of `page`. */
function testDailyWork(due, { operationId = exports.TOUCH.operation, page = 200, days = [], prepare = async ({ recordId }) => ({
    input: { recordId },
}), } = {}) {
    return {
        kind: exports.TEST_DAILY_KIND,
        due: {
            async read({ after, day, limit }) {
                days.push(day);
                const left = due().filter(({ recordId }) => after === null || recordId > after);
                const shown = left.slice(0, Math.min(limit, page));
                return {
                    due: shown,
                    next: shown.length < left.length ? shown.at(-1).recordId : null,
                };
            },
        },
        step: { operationId, prepare },
    };
}
/** The effect table every world shares; made once, after the migrations. */
async function installDailyEffects(admin) {
    await admin.query(`CREATE TABLE public.daily_test_effects (
    request_key uuid PRIMARY KEY, company_id uuid NOT NULL, record_id uuid NOT NULL, request jsonb NOT NULL)`);
    await admin.query('GRANT SELECT, INSERT ON public.daily_test_effects TO north_star_runtime');
    // These audit rows stand alone: the change document, event and outbox a real
    // gateway writes beside them are checked at the commit, and are not the subject.
    await admin.query(`DO $$ DECLARE x record; BEGIN
    FOR x IN SELECT conname FROM pg_constraint WHERE conrelid='platform.trust_action_invocations'::regclass AND condeferred LOOP
      EXECUTE format('ALTER TABLE platform.trust_action_invocations DROP CONSTRAINT %I', x.conname); END LOOP; END $$`);
}
/** Two owners of two companies, Ann and Bob, who hold the same rights in both. */
async function dailyWorld(admin, runtime, worker, connection) {
    const scope = { tenantId: (0, node_crypto_1.randomUUID)(), environmentId: (0, node_crypto_1.randomUUID)() };
    const { tenantId, environmentId } = scope;
    const west = (0, node_crypto_1.randomUUID)();
    const east = (0, node_crypto_1.randomUUID)();
    const release = (0, node_crypto_1.randomUUID)();
    await admin.query('INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)', [
        tenantId,
        'daily-' + tenantId,
    ]);
    await admin.query("INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'demo')", [tenantId, environmentId]);
    await (0, business_calendar_seed_js_1.seedBusinessCalendar)(admin, { tenantId, timeZone: 'America/Toronto' });
    await admin.query(`WITH r AS (INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
       VALUES ($1,$2,gen_random_uuid(),'notes') RETURNING role_id)
     INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
     SELECT $1,$2,role_id,p,$5 FROM r, unnest(ARRAY[$3,$4]) p`, [
        tenantId,
        environmentId,
        exports.TOUCH.permission,
        exports.OTHER.permission,
        exports.TOUCH.resource,
    ]);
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
    for (const { principalId } of [ann, bob])
        for (const company of [west, east])
            await (0, standing_authority_js_2.giveRole)(admin, scope, principalId, 'notes', company);
    const schedules = new schedules_js_1.PostgresSchedules(runtime, exports.recurrence, [
        exports.TEST_DAILY_KIND,
    ]);
    const authorities = new standing_authority_js_1.PostgresStandingAuthorities(runtime);
    const desk = (0, standing_authority_js_2.decisionDesk)(connection, scope);
    const save = async (company, scheduleId, revision) => schedules.save(ann.context, {
        companyId: company,
        scheduleId,
        kind: exports.TEST_DAILY_KIND,
        rule: { at: '08:00', start: '2026-01-01' },
        payload: { revision },
        expectedRevision: revision,
    });
    const sign = async (company, scheduleId, owner = ann, allowed = [exports.TOUCH], scheduleRevision = 1) => {
        const id = await authorities.prepare(owner.context, {
            companyId: company,
            scheduleId,
            scheduleRevision,
            allowed,
        });
        await desk.sign(owner, company, id);
        return id;
    };
    /** A saved schedule with Ann's yes, in one company. */
    const daily = async (company = west, allowed) => {
        const scheduleId = (0, node_crypto_1.randomUUID)();
        await save(company, scheduleId, 0);
        return {
            scheduleId,
            authority: await sign(company, scheduleId, ann, allowed),
        };
    };
    const contexts = new WeakMap();
    const port = () => ({
        ...(0, daily_items_js_1.postgresDailyItemsPort)(runtime, worker, undefined),
        // Only the test's own scope, and a view that carries no release.
        scopes: async () => [scope],
        async asRun(work, run) {
            const context = await new request_context_js_2.AuthenticatedRequestEntryAdapter(() => (0, daily_items_js_1.dailyWorkIdentity)(worker, work)).enter({});
            const view = Object.freeze({ principalId: context.principalId });
            contexts.set(view, context);
            return run(view);
        },
    });
    const contextOf = (view) => contexts.get(view);
    /** One accepted write's audit row, as every writer inserts it. */
    const audit = (client, context, { action = exports.TOUCH.operation, company = west, outcome = 'SUCCEEDED', } = {}) => client.query(`INSERT INTO platform.trust_action_invocations(tenant_id,environment_id,invocation_id,invocation_version,request_id,action_id,
         channel,outcome,correlation_id,release_id,release_content_hash,execution_principal_kind,execution_principal_id,
         initiating_human_id,delegation_id,delegating_principal_kind,delegating_principal_id,delegated_to_principal_kind,
         delegated_to_principal_id,policy_evidence_version,policy_decision,policy_version,policy_evaluator_version,policy_inputs,
         metadata,failure_code,change_document_id,domain_event_id,outbox_id)
       SELECT $1,$2,gen_random_uuid(),'northstar.action-invocation/v1',$3,$4,'SYSTEM',$9,gen_random_uuid(),$5,repeat('a',64),
         'AUTOMATION',$6,a.holder,a.id,'HUMAN',a.holder,'AUTOMATION',$6,
         'northstar.policy-decision-evidence/v1','ALLOW','1','test/v1',$7,'{}',CASE $9 WHEN 'FAILED' THEN 'TEST_REFUSED' END,
         doc,doc,doc
         FROM (SELECT current_setting('north_star.standing_authority_id')::uuid AS id, $8::uuid AS holder,
               CASE $9::text WHEN 'SUCCEEDED' THEN gen_random_uuid() END AS doc) a`, [
        tenantId,
        environmentId,
        context.requestId,
        action,
        release,
        context.principalId,
        JSON.stringify({
            legalEntityId: {
                classification: 'INTERNAL',
                representation: 'VALUE',
                value: company,
            },
        }),
        ann.principalId,
        outcome,
    ]);
    /** The operation: found by its request key, or done with its audit row. */
    const act = (row = {}) => async function touch(view, { operationId, input, idempotencyKey }) {
        const context = contextOf(view);
        await (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, async (client) => {
            const company = row.company ?? (await companyOf(view));
            const { rowCount } = await client.query('INSERT INTO public.daily_test_effects VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [
                idempotencyKey,
                company,
                input.recordId,
                JSON.stringify(input),
            ]);
            if (rowCount)
                await audit(client, context, {
                    action: operationId,
                    ...row,
                    company,
                });
        });
        return { succeeded: true, result: { requestKey: idempotencyKey } };
    };
    const companyOf = async (view) => (await admin.query('SELECT company_id AS company FROM platform.standing_robots WHERE principal_id=$1', [contextOf(view).principalId])).rows[0].company;
    /** The schedule falls due `daysAgo` days back; one pass lists it. */
    const list = async (work, scheduleId, day, limits = {}) => {
        await admin.query(`UPDATE platform.schedules SET next_key=$2::date, next_due_at=clock_timestamp()-interval '1 minute',
              armed_at=clock_timestamp()-interval '30 days' WHERE schedule_id=$1`, [scheduleId, day]);
        return (0, schedule_work_js_1.runSchedulePass)({ ...(0, schedules_js_1.postgresScheduleWorkPort)(worker), scopes: async () => [scope] }, {
            kinds: [(0, daily_work_js_1.dailyListing)(work, port(), daily_items_js_1.dailyRefusalWords, limits)],
            recurrence: () => ({
                key: new Date(Date.parse(day) + 86_400_000)
                    .toISOString()
                    .slice(0, 10),
                dueAt: new Date(Date.now() + 86_400_000),
            }),
            passBudgetMs: 30_000,
        });
    };
    const drain = async (work, does = act(), options = {}) => {
        // The drain takes a throw for the record's own refusal; a test's failed
        // assertion inside a step must still fail the test.
        let broken;
        try {
            return await (0, daily_work_js_1.drainDailyItems)(port(), {
                works: [work],
                act: async (view, request) => {
                    try {
                        return await does(view, request);
                    }
                    catch (error) {
                        if (error instanceof node_assert_1.AssertionError)
                            broken ??= error;
                        throw error;
                    }
                },
                words: daily_items_js_1.dailyRefusalWords,
                passBudgetMs: 60_000,
                ...options,
            });
        }
        finally {
            // eslint-disable-next-line no-unsafe-finally
            if (broken)
                throw broken;
        }
    };
    const items = async (scheduleId) => (await admin.query(`SELECT occurrence_key::text AS day, record_id AS record, state, reason, attempts, item_id AS item
           FROM platform.daily_items WHERE schedule_id=$1 ORDER BY occurrence_key, record_id`, [scheduleId])).rows;
    /** How many items stand in each state. */
    const tally = async (scheduleId) => {
        const counted = {};
        for (const { state } of await items(scheduleId))
            counted[state] = (counted[state] ?? 0) + 1;
        return counted;
    };
    const effects = async (company = west) => (await admin.query('SELECT record_id AS record, request FROM public.daily_test_effects WHERE company_id=$1 ORDER BY record_id', [company])).rows;
    const scheduleState = async (scheduleId) => {
        const row = (await admin.query('SELECT state, suspended_code AS code FROM platform.schedules WHERE schedule_id=$1', [scheduleId])).rows[0];
        return row.code ? `${row.state}: ${row.code}` : row.state;
    };
    const expire = (scheduleId) => admin.query("UPDATE platform.daily_items SET lease_until=clock_timestamp()-interval '1 second' WHERE schedule_id=$1 AND state='claimed'", [scheduleId]);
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
        schedules,
        authorities,
        desk,
        save,
        sign,
        daily,
        port,
        contextOf,
        audit,
        act,
        list,
        drain,
        items,
        tally,
        effects,
        scheduleState,
        expire,
    };
}
