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
// postgres-suite: postgres-684 (estimate 330 s)
/**
 * TIME-RULES-1 on PostgreSQL, through the pages: a picture that a person cannot
 * add, every approval that stands, and a rule that changes after a time ended.
 * The pictures here are really added, by the service a page adds them with.
 * "Glaze firings" and "Kiln loads" are record types no code names.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const document_gateway_js_1 = require("../../packages/runtime/src/document-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const time_billing_fixture_js_1 = require("../helpers/time-billing-fixture.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const time_corrections_fixture_js_1 = require("../helpers/time-corrections-fixture.js");
const time_correctors_js_1 = require("../helpers/time-correctors.js");
const time_rules_fixture_js_1 = require("../helpers/time-rules-fixture.js");
const time_rules_world_js_1 = require("../helpers/time-rules-world.js");
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const HOUR = 3600;
const right = (local) => [(0, time_corrections_fixture_js_1.CORRECT_PERMISSION)(local), local];
const said = { asks_1: 'Bowls', asks_2: (0, time_rules_fixture_js_1.RESULT_OF)('even') };
async function opened() {
    const s = await (0, time_rules_world_js_1.rulesWorld)('time-rules-cures');
    const { w } = s;
    const database = {
        compiledApplication: (0, time_rules_fixture_js_1.rulesRelease)(),
        databaseUrl: w.world.databaseUrl,
        tenantSlug: w.world.tenantSlug,
    };
    await w.admin.query(`ALTER DATABASE "${w.world.databaseName}" SET north_star.isolated_document_demo='on'`);
    // A second process over the same release, which takes files.
    const files = await (0, composition_root_js_1.openComposedApplicationRuntime)({
        ...database,
        documentDemoScanner: true,
    });
    /** A picture added on the page of a record, by this person. */
    const add = async (who, recordId) => {
        const { linkId } = await files.entry.run((0, time_clock_world_js_1.headers)(who.actor), (view) => {
            const limit = (0, document_gateway_js_1.documentDeadline)();
            return files.documents.upload(view, {
                surfaceId: `${agent_world_js_1.NS}:surface.${time_rules_fixture_js_1.FIRING}_detail`,
                recordId,
                companyId: agent_world_js_1.COMPANY,
            }, {
                retryKey: (0, node_crypto_1.randomUUID)(),
                fieldId: time_rules_fixture_js_1.PHOTO,
                categoryId: null,
                fileName: 'kiln.png',
                contentType: 'image/png',
            }, () => Promise.resolve(PIXEL), limit.signal, limit);
        });
        // It was added by the clock of this test, as the time was.
        const client = await w.admin.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL session_replication_role='replica'");
            await client.query('UPDATE platform.document_versions SET created_at=(SELECT instant FROM public.time_test_clock) WHERE tenant_id=$1 AND link_id=$2', [w.tenant, linkId]);
            await client.query('COMMIT');
        }
        finally {
            client.release();
        }
    };
    return { s, w, files, add, database };
}
let shared;
const shop = () => (shared ??= opened());
(0, node_test_1.after)(async () => {
    const world = await shared;
    await world?.files.close();
    await world?.s.stop();
});
(0, node_test_1.default)('who can add a picture is asked for it; a field that is full, no right to add files, and no file space hold nobody', async () => {
    const { s, w, add } = await shop();
    await w.settle();
    await w.clock('2025-03-04T13:30:00Z');
    const firing = await w.record(time_rules_fixture_js_1.FIRING, 'Full kiln');
    await s.task(w.ben, time_rules_fixture_js_1.FIRING, firing, 'clock_in');
    for (let at = 0; at < 4; at += 1)
        await add(w.ana, firing);
    await w.clock('2025-03-04T15:30:00Z');
    // One place is left, so the picture is asked for; Ben adds it and is done.
    const asked = await s.task(w.ben, time_rules_fixture_js_1.FIRING, firing, 'clock_out', said);
    strict_1.default.match(asked.text, /add a picture to this record under “Kiln picture”/u);
    await add(w.ben, firing);
    await s.task(w.ben, time_rules_fixture_js_1.FIRING, firing, 'clock_out', said);
    const first = await s.one(time_rules_fixture_js_1.FIRING, firing);
    strict_1.default.deepEqual([first.state, first.owed], ['closed', undefined]);
    strict_1.default.equal(first.said[time_rules_fixture_js_1.PHOTO], 'added');
    /** Clocks in and out with everything said but the picture. */
    const ends = async (cause, record, from) => {
        await w.clock(`${from}T13:30:00Z`);
        await s.task(w.ben, time_rules_fixture_js_1.FIRING, record, 'clock_in');
        await w.clock(`${from}T14:30:00Z`);
        // What can be said is still asked for, and the picture is not named.
        const bare = await s.task(w.ben, time_rules_fixture_js_1.FIRING, record, 'clock_out', {
            asks_2: (0, time_rules_fixture_js_1.RESULT_OF)('even'),
        });
        strict_1.default.match(bare.text, /What came out/u);
        await s.task(w.ben, time_rules_fixture_js_1.FIRING, record, 'clock_out', said);
        const last = (await w.entries('manager', time_rules_fixture_js_1.FIRING, record)).at(-1);
        strict_1.default.deepEqual([last.state, last.seconds, last.owed], ['closed', HOUR, [time_rules_fixture_js_1.PHOTO]], `a clock was held: ${cause}`);
        strict_1.default.match((await s.page(w.ana, time_rules_fixture_js_1.FIRING, record)).text, /To be filled in: Kiln picture|Kiln picture/u);
    };
    // The writer names what is missing, and only what can be given.
    await strict_1.default.rejects(add(w.ben, firing), /full/u);
    await ends('the field is full', firing, '2025-03-05');
    const empty = await w.record(time_rules_fixture_js_1.FIRING, 'No right to add');
    const grants = `platform.current_policy_permission_grants g
      SET revoked_at = CASE WHEN $4 THEN NULL ELSE statement_timestamp() END
     FROM platform.current_policy_memberships m
    WHERE (m.tenant_id,m.environment_id,m.role_id)=(g.tenant_id,g.environment_id,g.role_id)
      AND (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
      AND g.permission_id = '${agent_world_js_1.NS}:permission.document_attach_${time_rules_fixture_js_1.FIRING}'`;
    const mayAdd = (may) => w.admin.query(`UPDATE ${grants}`, [
        w.tenant,
        w.environment,
        w.ben.principal,
        may,
    ]);
    strict_1.default.ok((await mayAdd(false)).rowCount, 'Ben had no such right');
    try {
        await strict_1.default.rejects(add(w.ben, empty));
        await ends('no right to add files', empty, '2025-03-06');
    }
    finally {
        await mayAdd(true);
    }
    // The file space: 100 MB for the whole company, all of it taken.
    const full = await w.record(time_rules_fixture_js_1.FIRING, 'No file space');
    await w.admin.query(`INSERT INTO platform.document_blobs(tenant_id,environment_id,owner_scope,digest,content_type,bytes,unversioned_reserve)
       SELECT $1,$2,$3,encode(sha256(b),'hex'),'application/pdf',b,true
         FROM (SELECT decode(repeat(lpad(to_hex(n),2,'0'),20971520),'hex') AS b FROM generate_series(1,5) n) x`, [w.tenant, w.environment, agent_world_js_1.COMPANY]);
    try {
        await strict_1.default.rejects(add(w.ben, full), /quota is full/u);
        await ends('the file space is full', full, '2025-03-07');
    }
    finally {
        await w.admin.query("UPDATE platform.document_blobs SET unversioned_reserve=false WHERE tenant_id=$1 AND content_type='application/pdf'", [w.tenant]);
    }
});
(0, node_test_1.default)('a field for papers alone holds nobody, and neither does a record that is somebody else’s for this person', async () => {
    const { s, w } = await shop();
    await w.settle();
    const job = await s.job('With a sheet');
    await s.clocked(w.ben, time_billing_fixture_js_1.JOB, job, '2025-03-10T14:00:00Z', 60);
    strict_1.default.deepEqual((await s.one(time_billing_fixture_js_1.JOB, job)).owed, [time_rules_fixture_js_1.SHEET]);
    const load = await w.record(time_rules_fixture_js_1.LOAD, 'Of somebody else');
    await s.clocked(w.ben, time_rules_fixture_js_1.LOAD, load, '2025-03-10T16:00:00Z', 60);
    const answers = async () => {
        const client = await w.admin.connect();
        try {
            await client.query('BEGIN');
            for (const [key, value] of [
                ['tenant_id', w.tenant],
                ['environment_id', w.environment],
                ['principal_id', w.ben.principal],
            ])
                await client.query('SELECT set_config($1,$2,true)', [
                    `north_star.${key}`,
                    value,
                ]);
            const { rows } = await client.query(`SELECT north_star_internal.time_can_answer($1,$2,$3,o.value,h,
                north_star_internal.booking_projection($1,$2,p.release_id,'storageTargetPayload')) AS can
             FROM platform.active_release_pointers p
             CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.booking_projection($1,$2,p.release_id,'operationCatalogPayload')->'operations') o
             JOIN platform.time_entry_heads h ON h.record_id=$4
            WHERE p.tenant_id=$1 AND o.value->>'operationId'='${agent_world_js_1.NS}:operation.${time_rules_fixture_js_1.LOAD}_clock_out'`, [w.tenant, w.environment, w.ben.principal, load]);
            return rows[0].can;
        }
        finally {
            await client.query('ROLLBACK');
            client.release();
        }
    };
    strict_1.default.equal(await answers(), true);
    await s.role(w.ben, time_rules_fixture_js_1.POTTER);
    try {
        strict_1.default.equal(await answers(), false);
    }
    finally {
        await s.role(w.ben, null);
    }
});
(0, node_test_1.default)('every approval that stands is offered by its period and taken back, however many were made since', async () => {
    const { s, w } = await shop();
    const drop = await (0, time_correctors_js_1.named)(w, w.ana, [right(time_billing_fixture_js_1.VISIT)]);
    await w.settle();
    const visit = await s.visit('First week of many', '64');
    await s.clocked(w.ben, time_billing_fixture_js_1.VISIT, visit, '2025-04-01T14:00:00Z', 120);
    await w.clock('2025-04-08T15:00:00Z');
    const typed = { period: '2025-03-31', 'people.0.person': w.ben.principal };
    const yes = await s.button(w.ana, 'approveHours', time_billing_fixture_js_1.VISIT, 'list', typed);
    strict_1.default.equal((await yes.yes()).status, 200);
    // Since then: 230 people in the same week, 210 of them in later weeks too,
    // and 260 approvals of the first week that were taken back.
    const client = await w.admin.connect();
    try {
        await client.query('BEGIN');
        await client.query("SET LOCAL session_replication_role='replica'");
        await client.query(`CREATE TEMP TABLE others ON COMMIT DROP AS SELECT gen_random_uuid() AS id, n FROM generate_series(1,230) n`);
        await client.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
         SELECT $1,$2,id,sha256(id::text::bytea),'Person '||lpad(n::text,3,'0'),'attended','active' FROM others`, [w.tenant, w.environment]);
        const rows = (from, where, times = 1) => client.query(`INSERT INTO platform.time_approvals
           SELECT a.tenant_id,a.environment_id,gen_random_uuid(),a.block_id,a.entity_id,a.company_id,o.id,$2::date,$2::date+6,1,3600,
                  a.approved_by,a.approved_at+interval '1 day',gen_random_uuid(),a.invocation_id
             FROM platform.time_approvals a, others o, generate_series(1,$3::int) again
            WHERE a.principal_id=$1 AND a.from_day='2025-03-31' AND ${where} RETURNING approval_id`, [w.ben.principal, from, times]);
        const taken = await rows('2025-03-31', 'o.n<=130', 2);
        await client.query(`INSERT INTO platform.time_approvals_back
         SELECT tenant_id,environment_id,approval_id,approved_by,approved_at,'Read again',gen_random_uuid(),invocation_id
           FROM platform.time_approvals WHERE approval_id=ANY($1)`, [taken.rows.map((one) => one.approval_id)]);
        await rows('2025-03-31', 'o.n<=230');
        for (const from of ['2025-04-07', '2025-04-14'])
            await rows(from, 'o.n<=210');
        await client.query('COMMIT');
    }
    finally {
        client.release();
    }
    const { rows } = await w.admin.query('SELECT approval_id FROM platform.time_approvals WHERE tenant_id=$1 AND principal_id=$2', [w.tenant, w.ben.principal]);
    const approval = rows[0].approval_id;
    const open = await s.button(w.ana, 'takeHoursBack', time_billing_fixture_js_1.VISIT, 'list', {});
    for (const week of ['2025-04-14', '2025-04-07', '2025-03-31'])
        strict_1.default.match(open.asked.html, new RegExp(`value="${week}/`, 'u'));
    // Of the old week every one is there, the oldest too.
    const old = '2025-03-31/2025-04-06';
    const listed = await s.button(w.ana, 'takeHoursBack', time_billing_fixture_js_1.VISIT, 'list', {
        period: old,
    });
    strict_1.default.equal((listed.review.html.match(/<option value="[0-9a-f-]{36}"/gu) ?? []).length, 231, 'an approval that stands was cut from the list');
    // Who is approved is not shown as open among many others.
    const again = await s.button(w.ana, 'approveHours', time_billing_fixture_js_1.VISIT, 'list', typed);
    strict_1.default.match(again.review.text, /Ben Okafor 1 2\.00 h Approved/u);
    strict_1.default.match(again.review.text, /The hours of Ben Okafor are approved for this period already\./u);
    strict_1.default.match(again.review.text, /Of the 260 approvals of this period that were taken back, the last 200 are shown\./u);
    const back = await s.button(w.ana, 'takeHoursBack', time_billing_fixture_js_1.VISIT, 'list', {
        period: old,
        approval,
        reason: 'The Tuesday was too long',
    });
    strict_1.default.match(back.review.text, /Ben Okafor/u);
    strict_1.default.equal((await back.yes()).status, 200);
    strict_1.default.equal((await s.one(time_billing_fixture_js_1.VISIT, visit)).approved, undefined);
    await drop();
});
(0, node_test_1.default)('who sees only their own records approves and takes back no hours past the page either', async () => {
    const { s, w } = await shop();
    const drop = await (0, time_correctors_js_1.named)(w, w.ben, [right(time_rules_fixture_js_1.LOAD)]);
    await w.settle();
    // A load that IS Ben's, so nothing but the hours of others is in question.
    const load = await s.made(time_rules_fixture_js_1.LOAD, { name: 'His own' }, { potter: w.ben.worker });
    await s.clocked(w.ana, time_rules_fixture_js_1.LOAD, load, '2025-04-22T14:00:00Z', 120);
    await w.clock('2025-04-29T15:00:00Z');
    const approve = () => (0, time_clock_world_js_1.outcome)(w.invoke(w.ben.actor, (0, time_corrections_fixture_js_1.CORRECT)(time_rules_fixture_js_1.LOAD), {
        recordId: load,
        arguments: {
            act: 'approve',
            from: '2025-04-21',
            to: '2025-04-27',
            people: [
                { principalId: w.ana.principal, entries: 1, seconds: 2 * HOUR },
            ],
        },
    }));
    const read = () => (0, time_clock_world_js_1.outcome)(w.asRuntime(w.ben.actor, (client, view) => client.query('SELECT platform.time_periods($1,$2,$3,$4,$5)', [
        view.release.releaseId,
        `${agent_world_js_1.NS}:entity.${time_rules_fixture_js_1.LOAD}`,
        agent_world_js_1.COMPANY,
        '2025-04-21',
        '2025-04-27',
    ])));
    await s.role(w.ben, time_rules_fixture_js_1.POTTER);
    try {
        strict_1.default.equal(await approve(), 'timeClock.notYourHours', 'hours of others were approved by who sees only their own records');
        strict_1.default.equal(await read(), 'timeClock.readRefused');
    }
    finally {
        await s.role(w.ben, null);
    }
    strict_1.default.equal(await read(), 'succeeded');
    strict_1.default.equal(await approve(), 'succeeded');
    const { rows } = await w.admin.query('SELECT approval_id FROM platform.time_approvals WHERE tenant_id=$1 AND entity_id=$2', [w.tenant, `${agent_world_js_1.NS}:entity.${time_rules_fixture_js_1.LOAD}`]);
    const takeBack = () => (0, time_clock_world_js_1.outcome)(w.invoke(w.ben.actor, (0, time_corrections_fixture_js_1.CORRECT)(time_rules_fixture_js_1.LOAD), {
        recordId: load,
        arguments: {
            act: 'takeBack',
            approvalId: rows[0].approval_id,
            reason: 'No',
        },
    }));
    await s.role(w.ben, time_rules_fixture_js_1.POTTER);
    try {
        strict_1.default.equal(await takeBack(), 'timeClock.notYourHours');
    }
    finally {
        await s.role(w.ben, null);
        await drop();
    }
});
(0, node_test_1.default)('a rule taken off, made stricter or a longer period later: an ended time keeps its break, a break that runs can end, and the week in the way is named and offered', async () => {
    const { s, w, database } = await shop();
    const drop = await (0, time_correctors_js_1.named)(w, w.ana, [right(time_billing_fixture_js_1.VISIT), right(time_billing_fixture_js_1.JOB)]);
    await w.settle();
    const visit = await s.visit('Before the change', '64');
    const job = await s.job('Costed before the change');
    const on = async (type, record) => ({
        record,
        entry: String((await s.one(type, record)).entryId),
    });
    // 08:00 to 16:00 in Denver, each without half an hour.
    await s.clocked(w.ben, time_billing_fixture_js_1.VISIT, visit, '2025-05-06T14:00:00Z', 8 * 60);
    await s.clocked(w.ben, time_billing_fixture_js_1.JOB, job, '2025-05-07T14:00:00Z', 8 * 60);
    strict_1.default.deepEqual(await s.seconds(time_billing_fixture_js_1.VISIT, visit), [7.5 * HOUR]);
    strict_1.default.deepEqual(await s.seconds(time_billing_fixture_js_1.JOB, job), [7.5 * HOUR]);
    // Another day drops a break people took; the page says so before the yes.
    const pressed = await s.visit('A long pause', '64');
    await w.clock('2025-05-08T14:00:00Z');
    await s.task(w.ben, time_billing_fixture_js_1.VISIT, pressed, 'clock_in');
    await w.clock('2025-05-08T15:00:00Z');
    await s.task(w.ben, time_billing_fixture_js_1.VISIT, pressed, 'break_start');
    await w.clock('2025-05-08T15:30:00Z');
    await s.task(w.ben, time_billing_fixture_js_1.VISIT, pressed, 'break_end');
    await w.clock('2025-05-08T17:00:00Z');
    await s.task(w.ben, time_billing_fixture_js_1.VISIT, pressed, 'clock_out');
    const moved = await s.button(w.ana, 'correctTime', time_billing_fixture_js_1.VISIT, await on(time_billing_fixture_js_1.VISIT, pressed), {
        startedAt: '2025-05-05T08:00',
        endedAt: '2025-05-05T11:00',
        reason: 'It was Monday',
    });
    strict_1.default.match(moved.review.text, /The break this person took lies outside the new times, all of it: 30 min of it is no longer taken off\. No break is left on this time\./u);
    strict_1.default.match(moved.review.text, /\(3 h 0 min\)/u);
    // One week is approved, and Ana is on a break while the company changes all.
    await w.clock('2025-05-13T15:00:00Z');
    const week = await s.button(w.ana, 'approveHours', time_billing_fixture_js_1.JOB, 'list', {});
    strict_1.default.equal(week.asked.status, 404, 'Jobs have no approval');
    const other = await s.visit('Approved before', '64');
    await s.clocked(w.ana, time_billing_fixture_js_1.VISIT, other, '2025-05-13T16:00:00Z', 60);
    await w.clock('2025-05-20T14:00:00Z');
    const yes = await s.button(w.ana, 'approveHours', time_billing_fixture_js_1.VISIT, 'list', {
        period: '2025-05-12',
        'people.0.person': w.ana.principal,
    });
    strict_1.default.equal((await yes.yes()).status, 200);
    const running = await s.visit('On a break', '64');
    await s.task(w.ana, time_billing_fixture_js_1.VISIT, running, 'clock_in');
    await w.clock('2025-05-20T15:00:00Z');
    await s.task(w.ana, time_billing_fixture_js_1.VISIT, running, 'break_start');
    const customize = await (0, composition_root_js_1.openCustomizeService)(database);
    try {
        const change = await customize.service.draft({
            kind: 'changeSet',
            patches: [
                {
                    kind: 'declareClockAsks',
                    entity: `${agent_world_js_1.NS}:entity.${time_billing_fixture_js_1.VISIT}`,
                    approveEvery: 'month',
                    approveFrom: '2025-01-01',
                },
                {
                    kind: 'declareClockAsks',
                    entity: `${agent_world_js_1.NS}:entity.${time_billing_fixture_js_1.JOB}`,
                    atEnd: [time_rules_fixture_js_1.SHEET],
                    breakAfter: '5.00',
                    breakOff: '1.00',
                },
            ],
        }, 'visualBuilder');
        strict_1.default.ok(change.status === 'drafted', JSON.stringify(change));
        await customize.service.approve(change.patchId);
        const live = await customize.service.activate(change.patchId);
        strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
    }
    finally {
        await customize.close();
    }
    // Off the page now, and still ended from the top bar.
    const page = await s.page(w.ana, time_billing_fixture_js_1.VISIT, running);
    strict_1.default.doesNotMatch(page.text, /End Break/u);
    strict_1.default.match(page.whole, /on a break since 09:00/u);
    strict_1.default.match(page.whole, /End the break/u);
    await w.clock('2025-05-20T15:30:00Z');
    const open = await s.one(time_billing_fixture_js_1.VISIT, running);
    const bar = await s.send(w.ana, '/?timeClock=clockOut', {
        entryId: String(open.entryId),
        entryRevision: String(open.revision),
        breakOnly: 'yes',
    });
    strict_1.default.match(String(bar.cookie), /breakEnded/u);
    const goesOn = await s.one(time_billing_fixture_js_1.VISIT, running);
    strict_1.default.deepEqual([goesOn.state, goesOn.onBreakSince, goesOn.breakSeconds], ['open', undefined, HOUR / 2]);
    await w.clock('2025-05-20T22:00:00Z');
    await s.task(w.ana, time_billing_fixture_js_1.VISIT, running, 'clock_out');
    // 8:00 to 16:00 with no rule: only the break she took.
    strict_1.default.deepEqual(await s.seconds(time_billing_fixture_js_1.VISIT, running), [7.5 * HOUR]);
    // To 16:15: 7.75 h and never 8.25 h, on a rule that is gone.
    const longer = { startedAt: 'T08:00', endedAt: 'T16:15' };
    for (const [type, record, day, why] of [
        [time_billing_fixture_js_1.VISIT, visit, '2025-05-06', 'a rule taken off gave its break back'],
        [time_billing_fixture_js_1.JOB, job, '2025-05-07', 'a stricter rule took more off an old time'],
    ]) {
        const put = await s.button(w.ana, 'correctTime', type, await on(type, record), {
            startedAt: day + longer.startedAt,
            endedAt: day + longer.endedAt,
            reason: 'He stayed longer',
        });
        strict_1.default.match(put.review.text, /\(7 h 45 min\), without a break of 30 min/u, why);
        strict_1.default.equal((await put.yes()).status, 200);
        strict_1.default.deepEqual(await s.seconds(type, record), [7.75 * HOUR], why);
    }
    // 7.75 h at 64.00 are 496.00.
    const bill = (await s.press(time_billing_fixture_js_1.VISIT, visit)).documentId;
    strict_1.default.deepEqual((await s.lines(bill)).map(([, amount]) => Number(amount)), [496]);
    // Time that ends from now on goes by the rule of now.
    const later = await s.job('After the change');
    await s.clocked(w.ben, time_billing_fixture_js_1.JOB, later, '2025-05-21T14:00:00Z', 8 * 60);
    strict_1.default.deepEqual(await s.seconds(time_billing_fixture_js_1.JOB, later), [7 * HOUR]);
    // The month has an approved week in it: named, and offered to take back.
    await w.clock('2025-06-02T15:00:00Z');
    const month = { period: '2025-05-01', 'people.0.person': w.ana.principal };
    const stopped = await s.button(w.ana, 'approveHours', time_billing_fixture_js_1.VISIT, 'list', month);
    strict_1.default.match(stopped.review.text, /Some days of this period are approved already: Ana Ruiz, 2025-05-12 to 2025-05-18\. Take that approval back first/u);
    const everybody = await s.button(w.ana, 'approveHours', time_billing_fixture_js_1.VISIT, 'list', {
        ...month,
        'people.0.person': 'everybody',
    });
    strict_1.default.match(everybody.review.text, /Left out, because some of their days are approved already: Ana Ruiz, 2025-05-12 to 2025-05-18/u);
    const form = /<form method="post" data-step-instead[^>]*>.*?<\/form>/su.exec(stopped.review.html)[0];
    const fields = Object.fromEntries([...form.matchAll(/name="([^"]+)" value="([^"]*)"/gu)].map(([, name, value]) => [name, value]));
    const offered = await s.send(w.ana, s.listPath(time_billing_fixture_js_1.VISIT), fields);
    strict_1.default.match(offered.html, /<option value="2025-05-12\/2025-05-18" selected>/u);
    strict_1.default.match(offered.html, /<option value="[0-9a-f-]{36}" selected>Ana Ruiz/u);
    const back = await s.button(w.ana, 'takeHoursBack', time_billing_fixture_js_1.VISIT, 'list', {
        period: fields['ask:period'],
        approval: fields['ask:approval'],
        reason: 'Months from now on',
    });
    strict_1.default.equal((await back.yes()).status, 200);
    const whole = await s.button(w.ana, 'approveHours', time_billing_fixture_js_1.VISIT, 'list', month);
    strict_1.default.match(whole.review.text, /Ana Ruiz 2 8\.50 h/u);
    strict_1.default.equal((await whole.yes()).status, 200);
    await drop();
});
