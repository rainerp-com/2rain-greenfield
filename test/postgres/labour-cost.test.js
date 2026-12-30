"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-464 (estimate 197 s)
/**
 * LABOUR-COST-2 on PostgreSQL: pay rates on a Customize-built Repair order
 * (a cost object with time entries), people being the parties their sign-ins
 * link to. Rates are added through the record page's operation, under two
 * permissions given by name only; labour is read through the serving get the
 * record page uses, under the real grants, on one world.
 *
 * Ana is the demo manager, the owner's stand-in: like the owner seat she
 * holds every permission, those given by name only included. Ben holds the
 * demo's role with all permissions, which never includes a permission given
 * by name only; he is later given the two pay-rate permissions by name (a
 * role that names them) in one company.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const session_js_1 = require("../../packages/operations-agent/src/session.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const labour_cost_fixture_js_1 = require("../helpers/labour-cost-fixture.js");
const time_clock_fixture_js_1 = require("../helpers/time-clock-fixture.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const T = (day, hhmm) => `2031-05-${day}T${hhmm}:00Z`;
const GET = `${agent_world_js_1.NS}:query.${time_clock_world_js_1.REPAIR}_get`;
const SET_RATE = `${time_clock_world_js_1.REPAIR}_set_rate`;
let shared;
function world() {
    shared ??= (async () => {
        const w = await (0, time_clock_world_js_1.timeWorld)('labour-cost', (0, labour_cost_fixture_js_1.labourCostRelease)());
        await w.link(w.ana);
        await w.link(w.ben);
        let last = 0;
        /** Moves the server clock strictly forward to `iso`. */
        const at = async (iso) => {
            const ms = Date.parse(iso);
            strict_1.default.ok(ms > last, 'the clock only moves forward');
            last = ms;
            await w.clock(new Date(ms).toISOString());
        };
        return { w, at };
    })();
    return shared;
}
/** A role naming the pay-rate permissions, held by the person in one company. */
async function giveByName(w, who, company = agent_world_js_1.COMPANY, permissions = [labour_cost_fixture_js_1.RATE_READ, labour_cost_fixture_js_1.RATE_ADD]) {
    const role = (0, node_crypto_1.randomUUID)();
    await w.admin.query(`INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)`, [w.tenant, w.environment, role, `labour-cost-rates-${role}`]);
    for (const permission of permissions)
        await w.admin.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       VALUES($1,$2,$3,$4,$5)`, [w.tenant, w.environment, role, permission, time_clock_fixture_js_1.repairOrderId]);
    await w.admin.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
     VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`, [w.tenant, w.environment, who.principal, role, company]);
}
async function clocked(w, at, who, recordId, day, start, end) {
    await at(T(day, start));
    const opened = await w.clockIn(who, time_clock_world_js_1.REPAIR, recordId);
    strict_1.default.equal(opened.state, 'open', JSON.stringify(opened));
    await at(T(day, end));
    const closed = await w.clockOut(who, time_clock_world_js_1.REPAIR, recordId, String(opened.entryId), 1);
    strict_1.default.equal(closed.state, 'closed', JSON.stringify(closed));
    return String(opened.entryId);
}
/** 'succeeded', or the refusal (thrown or answered). */
async function tried(work) {
    try {
        const r = await work;
        return r.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(r);
    }
    catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
}
function addRate(w, who, recordId, person, effectiveFrom, rate, currency = 'CAD', key) {
    return w.invoke(who.actor, SET_RATE, {
        recordId,
        arguments: { workerRecordId: person, effectiveFrom, rate, currency },
    }, key);
}
/** Takes every role that names the pay-rate read away from the person. */
async function takeByName(w, who) {
    await w.admin.query(`UPDATE platform.current_policy_memberships m SET revoked_at=clock_timestamp()
      WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3) AND m.revoked_at IS NULL
        AND m.role_id IN (SELECT role_id FROM platform.current_policy_permission_grants
          WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$4)`, [w.tenant, w.environment, who.principal, labour_cost_fixture_js_1.RATE_READ]);
}
/** The rate list as the record page reads it (null: not shown). */
const rateList = (w, actor, recordId) => w.run(actor, (view) => w.world.runtime.timeClock.payRates(view, {
    entityId: time_clock_fixture_js_1.repairOrderId,
    recordId,
}));
/** The record page as the signed-in person opens it. */
async function recordPage(w, actor, recordId) {
    const page = await w.run(actor, (view) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, '/?' +
        new URLSearchParams({
            surface: `${agent_world_js_1.NS}:surface.${time_clock_world_js_1.REPAIR}_detail`,
            record: recordId,
            [(0, time_clock_world_js_1.SCOPE)(time_clock_world_js_1.REPAIR)]: agent_world_js_1.COMPANY,
        }).toString(), w.world.runtime));
    strict_1.default.equal(page.statusCode, 200, page.html.slice(0, 500));
    return page.html;
}
async function labour(w, actor, recordId) {
    return w.run(actor, async (view) => {
        const result = await w.world.runtime.queryGateway.invoke(view, {
            schemaVersion: 'northstar.semantic-query-request/v1',
            queryId: GET,
            arguments: { recordId, [(0, time_clock_world_js_1.SCOPE)(time_clock_world_js_1.REPAIR)]: agent_world_js_1.COMPANY },
        });
        strict_1.default.equal(result.outcome, 'exact', JSON.stringify(result));
        return result.records[0].labourCost;
    });
}
(0, node_test_1.default)('labour cost: by-name rates, valued per work day, all or nothing', async () => {
    const { w, at } = await world();
    const job = await w.record(time_clock_world_js_1.REPAIR, 'Pump overhaul');
    // A role with all permissions holds neither pay-rate permission.
    strict_1.default.notEqual(await tried(addRate(w, w.ben, job, w.ben.worker, '2031-05-01', '60')), 'succeeded');
    strict_1.default.deepEqual(await labour(w, w.ben.actor, job), { status: 'withheld' }, 'a role with all permissions gets no labour figure');
    // The owner (Ana) sets her own rate by clicking Add a pay rate.
    const added = await addRate(w, w.ana, job, w.ana.worker, '2031-05-01', '60.00');
    strict_1.default.equal(added.outcome, 'succeeded', JSON.stringify(added));
    strict_1.default.deepEqual(Object.keys(added.capabilityResult).sort(), [
        'effectiveFrom',
        'lineId',
    ]);
    // A malformed rate, date or currency is refused by the writer, each under
    // its own code, and an unknown currency never becomes a figure of its own.
    for (const [day, rate, currency, code] of [
        ['2031-02-30', '60', 'CAD', 'timeClock.rateDateRefused'],
        ['2031-13-45', '60', 'CAD', 'timeClock.rateDateRefused'],
        ['1 May 2031', '60', 'CAD', 'timeClock.rateDateRefused'],
        ['2031-05-01', '-1', 'CAD', 'timeClock.rateAmountRefused'],
        ['2031-05-01', '1e3', 'CAD', 'timeClock.rateAmountRefused'],
        ['2031-05-01', '42,50', 'CAD', 'timeClock.rateAmountRefused'],
        ['2031-05-01', '60', 'CDN', 'timeClock.rateCurrencyUnknown'],
        ['2031-05-01', '60', 'cad', 'timeClock.rateCurrencyUnknown'],
    ])
        strict_1.default.equal(await tried(addRate(w, w.ana, job, w.ana.worker, day, rate, currency)), code, 'a mistyped pay rate is refused in its own words: ' +
            [day, rate, currency].join(' '));
    // Ana works 30 minutes on 6 May: 30 min x 60.00 = 30.00.
    await clocked(w, at, w.ana, job, '06', '08:00', '08:30');
    strict_1.default.deepEqual(await labour(w, w.ana.actor, job), {
        status: 'shown',
        entries: 1,
        missing: 0,
        running: 0,
        totals: [{ currency: 'CAD', amount: '30.00', entries: 1 }],
    });
    // Ben may not read rates: he gets no figure, not a zero, not a hint.
    strict_1.default.deepEqual(await labour(w, w.ben.actor, job), { status: 'withheld' });
    // A new rate from 7 May never changes the 6 May entry.
    strict_1.default.equal((await addRate(w, w.ana, job, w.ana.worker, '2031-05-07', '90')).outcome, 'succeeded');
    await clocked(w, at, w.ana, job, '07', '08:00', '08:20');
    strict_1.default.deepEqual(await labour(w, w.ana.actor, job), {
        status: 'shown',
        entries: 2,
        missing: 0,
        running: 0,
        totals: [{ currency: 'CAD', amount: '60.00', entries: 2 }],
    }, 'a later rate leaves the 6 May entry at its own rate');
    // Ben has no rate: his entry is counted as missing, never as zero.
    await clocked(w, at, w.ben, job, '07', '09:00', '09:45');
    strict_1.default.deepEqual(await labour(w, w.ana.actor, job), {
        status: 'shown',
        entries: 3,
        missing: 1,
        running: 0,
        totals: [{ currency: 'CAD', amount: '60.00', entries: 2 }],
    }, "Ben's entry has no rate: counted as missing, never as zero");
    // Holding only Add, Ben may neither add a rate nor see one.
    await giveByName(w, w.ben, agent_world_js_1.COMPANY, [labour_cost_fixture_js_1.RATE_ADD]);
    strict_1.default.notEqual(await tried(addRate(w, w.ben, job, w.ben.worker, '2031-05-01', '45')), 'succeeded', 'a person who may not see rates adds one');
    strict_1.default.deepEqual(await labour(w, w.ben.actor, job), { status: 'withheld' });
    // Ben is given the two permissions by name: he now sees the same figures.
    await giveByName(w, w.ben);
    strict_1.default.deepEqual(await labour(w, w.ben.actor, job), {
        status: 'shown',
        entries: 3,
        missing: 1,
        running: 0,
        totals: [{ currency: 'CAD', amount: '60.00', entries: 2 }],
    });
    // A correction is a new line: same date, recorded later, wins on that day.
    await at(T('08', '07:00'));
    strict_1.default.equal((await addRate(w, w.ana, job, w.ana.worker, '2031-05-07', '120')).outcome, 'succeeded');
    strict_1.default.deepEqual(await labour(w, w.ana.actor, job), {
        status: 'shown',
        entries: 3,
        missing: 1,
        running: 0,
        totals: [{ currency: 'CAD', amount: '70.00', entries: 2 }],
    });
    // Rate lines are append-only, and no valued amount is stored anywhere.
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.admin.query(`UPDATE platform.labour_rate_lines SET rate=1 WHERE tenant_id=$1`, [w.tenant])), 'timeClock.historyImmutable');
    const { rows: stored } = await w.admin.query(`SELECT count(*) AS n FROM platform.labour_rate_lines WHERE tenant_id=$1`, [w.tenant]);
    strict_1.default.equal(stored[0].n, '3');
    const { rows: receipts } = await w.admin.query(`SELECT r.input FROM platform.time_receipts r
       JOIN platform.labour_rate_lines l ON (l.tenant_id,l.environment_id,l.request_key)=(r.tenant_id,r.environment_id,r.request_key)
      WHERE r.tenant_id=$1`, [w.tenant]);
    strict_1.default.equal(receipts.length, 3);
    for (const r of receipts)
        strict_1.default.deepEqual(Object.keys(r.input), ['digest']);
    const { rows: events } = await w.admin.query(`SELECT payload FROM platform.trust_domain_events WHERE tenant_id=$1 AND event_type='time.rateLineAdded'`, [w.tenant]);
    strict_1.default.equal(events.length, 3);
    for (const e of events)
        strict_1.default.doesNotMatch(JSON.stringify(e.payload), /"(60|90|120)(\.00)?"/u);
});
(0, node_test_1.default)('labour cost: one entry Ben may not read withholds the whole figure', async () => {
    const { w, at } = await world();
    const job = await w.record(time_clock_world_js_1.REPAIR, 'Valve swap');
    // Ana holds the rate read in this company only (given above).
    await clocked(w, at, w.ana, job, '09', '08:00', '08:30');
    strict_1.default.equal((await labour(w, w.ana.actor, job)).status, 'shown');
    // An entry on the same record booked in the second company (where Ben
    // holds no rate read): the figure is withheld whole, never partial.
    await w.admin.query(`WITH src AS (SELECT * FROM platform.time_entry_revisions
                   WHERE tenant_id=$1 AND record_id=$2 ORDER BY recorded_at LIMIT 1),
          copy AS (INSERT INTO platform.time_entry_revisions
            SELECT tenant_id,environment_id,gen_random_uuid(),1,block_id,$3,entity_id,record_id,principal_id,
                   worker_entity_id,worker_record_id,started_at,started_at+interval '10 minutes',600,work_day,
                   calendar_id,calendar_version,'closed','clockOut','clock','clock',actor_principal_id,recorded_at,
                   NULL,release_id,gen_random_uuid(),invocation_id FROM src RETURNING *)
     INSERT INTO platform.time_entry_heads
       SELECT tenant_id,environment_id,entry_id,revision,state,principal_id,block_id,entity_id,record_id,company_id,started_at,ended_at FROM copy`, [w.tenant, job, w.companyB]);
    strict_1.default.deepEqual(await labour(w, w.ben.actor, job), { status: 'withheld' }, 'one unreadable entry withholds the whole figure');
});
(0, node_test_1.default)('labour cost: a viewer without the permission gets no figure for valued time', async () => {
    const { w, at } = await world();
    await takeByName(w, w.ben);
    const job = await w.record(time_clock_world_js_1.REPAIR, 'Bearing change');
    await clocked(w, at, w.ana, job, '10', '08:00', '08:30');
    strict_1.default.equal((await addRate(w, w.ana, job, w.ana.worker, '2031-05-10', '60')).outcome, 'succeeded');
    strict_1.default.deepEqual(await labour(w, w.ana.actor, job), {
        status: 'shown',
        entries: 1,
        missing: 0,
        running: 0,
        totals: [{ currency: 'CAD', amount: '30.00', entries: 1 }],
    });
    strict_1.default.deepEqual(await labour(w, w.ben.actor, job), { status: 'withheld' }, 'a viewer without the permission receives the value of clocked time');
    // A clock still running is said, never left out in silence.
    await at(T('10', '09:00'));
    const opened = await w.clockIn(w.ana, time_clock_world_js_1.REPAIR, job);
    strict_1.default.equal((await labour(w, w.ana.actor, job)).running, 1);
    await at(T('10', '09:30'));
    await w.clockOut(w.ana, time_clock_world_js_1.REPAIR, job, String(opened.entryId), 1);
});
(0, node_test_1.default)('labour cost: a same-date correction wins whatever the server clock does', async () => {
    const { w, at } = await world();
    const job = await w.record(time_clock_world_js_1.REPAIR, 'Gasket');
    await clocked(w, at, w.ana, job, '12', '08:00', '09:00');
    strict_1.default.equal((await addRate(w, w.ana, job, w.ana.worker, '2031-05-12', '50')).outcome, 'succeeded');
    // The host clock steps back an hour between the rate and its correction.
    await w.clock(T('12', '08:00'));
    try {
        strict_1.default.equal((await addRate(w, w.ana, job, w.ana.worker, '2031-05-12', '55')).outcome, 'succeeded');
    }
    finally {
        await w.clock(T('12', '09:00'));
    }
    strict_1.default.deepEqual((await labour(w, w.ana.actor, job)).totals, [{ currency: 'CAD', amount: '55.00', entries: 1 }], 'a correction entered after the clock stepped back is in force');
});
(0, node_test_1.default)('labour cost: a retry adds one line, and the same key with another rate is refused', async () => {
    const { w } = await world();
    const job = await w.record(time_clock_world_js_1.REPAIR, 'Retry');
    const key = (0, node_crypto_1.randomUUID)();
    const add = (rate) => addRate(w, w.ana, job, w.ana.worker, '2031-04-01', rate, 'CAD', key);
    const first = await add('41');
    strict_1.default.equal(first.outcome, 'succeeded');
    strict_1.default.deepEqual((await add('41')).capabilityResult, first.capabilityResult);
    strict_1.default.equal(await tried(add('42')), 'timeClock.requestKeyConflict');
    const { rows } = await w.admin.query(`SELECT rate::text FROM platform.labour_rate_lines WHERE tenant_id=$1 AND request_key=$2`, [w.tenant, key]);
    strict_1.default.deepEqual(rows, [{ rate: '41.0000' }]);
});
(0, node_test_1.default)('pay rate list: a holder sees every rate of the company, nobody else any', async () => {
    const { w, at } = await world();
    await takeByName(w, w.ben);
    const job = await w.record(time_clock_world_js_1.REPAIR, 'Rate list');
    const elsewhere = await w.record(time_clock_world_js_1.REPAIR, 'Other company', w.companyB);
    await at(T('14', '08:00'));
    // A fresh person, so the list below is theirs alone.
    const person = await w.link(w.ben);
    for (const [from, rate] of [
        ['2031-05-01', '40'],
        ['2031-05-13', '41.5'],
        ['2031-05-13', '42.125'],
        ['2031-06-01', '45'],
    ])
        strict_1.default.equal((await addRate(w, w.ana, job, person, from, rate)).outcome, 'succeeded');
    strict_1.default.equal((await addRate(w, w.ana, elsewhere, person, '2031-05-01', '777')).outcome, 'succeeded');
    const all = await rateList(w, w.ana.actor, job);
    strict_1.default.ok(all && !all.some((row) => row.rate === '777.00'), "the list shows another company's rates");
    strict_1.default.deepEqual(all
        .filter((row) => row.workerRecordId === person)
        .map((r) => [
        r.personName,
        r.effectiveFrom,
        r.rate,
        r.currency,
        r.addedBy,
        r.state,
    ]), [
        ['Ben Okafor', '2031-06-01', '45.00', 'CAD', 'Ana Ruiz', 'later'],
        ['Ben Okafor', '2031-05-13', '42.125', 'CAD', 'Ana Ruiz', 'inForce'],
        ['Ben Okafor', '2031-05-13', '41.50', 'CAD', 'Ana Ruiz', 'corrected'],
        ['Ben Okafor', '2031-05-01', '40.00', 'CAD', 'Ana Ruiz', 'earlier'],
    ], 'the list says which rate is in force today');
    const other = await rateList(w, w.ana.actor, elsewhere);
    strict_1.default.deepEqual(other?.map((row) => row.rate), ['777.00']);
    // The page: Ana opens the list by clicking; Ben's page has no such section.
    const page = await recordPage(w, w.ana.actor, job);
    strict_1.default.match(page, /data-pay-rates/u);
    strict_1.default.match(page, /<td>42\.125<\/td>/u);
    strict_1.default.equal(await rateList(w, w.ben.actor, job), null, 'a person without the permission receives a rate through the list');
    strict_1.default.doesNotMatch(await recordPage(w, w.ben.actor, job), /data-pay-rates|42\.125/u);
    // Given the read in the other company only, Ben still gets none of this one.
    await giveByName(w, w.ben, w.companyB, [labour_cost_fixture_js_1.RATE_READ]);
    strict_1.default.equal(await rateList(w, w.ben.actor, job), null);
    await takeByName(w, w.ben);
});
(0, node_test_1.default)('labour cost: an AI employee gets no more than the person it acts for', async () => {
    const { w, at } = await world();
    await takeByName(w, w.ben);
    const job = await w.record(time_clock_world_js_1.REPAIR, 'Delegated');
    await clocked(w, at, w.ana, job, '16', '08:00', '08:30');
    const ai = w.world.runtime.aiEmployees;
    const agent = await ai.create((0, time_clock_world_js_1.headers)('manager'), 'Remy');
    await ai.assignRole((0, time_clock_world_js_1.headers)('manager'), agent, 'local-demo-manager', null);
    const employee = await ai.open((0, time_clock_world_js_1.headers)('buyer'), agent, agent_world_js_1.COMPANY);
    const read = () => employee.entry.run((0, time_clock_world_js_1.headers)('buyer'), (view) => (0, request_context_js_1.withTrustedRequestRead)(w.runtimePool, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), async (client) => {
        const list = await client.query('SELECT platform.labour_rates_for_record($1,$2,$3) AS rates', [view.release.releaseId, time_clock_fixture_js_1.repairOrderId, job]);
        await client.query('SET LOCAL ROLE north_star_module_runtime');
        const cost = await client.query('SELECT north_star_internal.labour_cost_for_record($1,$2,$3,$4) AS labour', [view.release.releaseId, time_clock_fixture_js_1.repairOrderId, job, agent_world_js_1.COMPANY]);
        return [list.rows[0].rates !== null, cost.rows[0].labour.status];
    }));
    try {
        strict_1.default.deepEqual(await read(), [false, 'withheld'], 'an AI employee shows pay to a person who may not see it');
        await giveByName(w, w.ben, agent_world_js_1.COMPANY, [labour_cost_fixture_js_1.RATE_READ]);
        strict_1.default.deepEqual(await read(), [true, 'shown']);
    }
    finally {
        await employee.end();
        await takeByName(w, w.ben);
    }
});
/** The rates stored for a person from one date on: what a refusal must not add. */
const linesFrom = async (w, effectiveFrom) => (await w.admin.query(`SELECT rate::text FROM platform.labour_rate_lines
        WHERE tenant_id=$1 AND effective_from=$2 ORDER BY 1`, [w.tenant, effectiveFrom])).rows.map((row) => row.rate);
// BATCH-251 (LABOUR-COST-2 review r2, N2): a pay rate is a person's own act.
(0, node_test_1.default)('pay rates: an AI employee cannot add one, though it and its person both hold the permissions', async () => {
    const { w } = await world();
    await takeByName(w, w.ben);
    await giveByName(w, w.ben);
    const job = await w.record(time_clock_world_js_1.REPAIR, 'AI employee adds a rate');
    const day = '2031-07-01';
    const ai = w.world.runtime.aiEmployees;
    const agent = await ai.create((0, time_clock_world_js_1.headers)('manager'), 'Rhea');
    await ai.assignRole((0, time_clock_world_js_1.headers)('manager'), agent, 'local-demo-manager', null);
    await giveByName(w, { ...w.ben, principal: agent });
    const employee = await ai.open((0, time_clock_world_js_1.headers)('buyer'), agent, agent_world_js_1.COMPANY);
    try {
        const asEmployee = (0, agent_world_js_1.worldOver)({ ...w.world.runtime, entry: employee.entry }, w.world.databaseName, w.world.databaseUrl, w.world.tenantSlug);
        const said = await tried(asEmployee.invoke(SET_RATE, {
            recordId: job,
            arguments: {
                workerRecordId: w.ben.worker,
                effectiveFrom: day,
                rate: '61',
                currency: 'CAD',
            },
        }, { actor: 'buyer', channel: 'AGENT' }));
        strict_1.default.deepEqual(await linesFrom(w, day), [], 'an AI employee set pay');
        strict_1.default.equal(said, 'timeClock.humanOnly');
        // The same grants let the person themselves add it.
        strict_1.default.equal((await addRate(w, w.ben, job, w.ben.worker, day, '62')).outcome, 'succeeded');
        strict_1.default.deepEqual(await linesFrom(w, day), ['62.0000']);
    }
    finally {
        await employee.end();
        await takeByName(w, w.ben);
    }
});
(0, node_test_1.default)("pay rates: a person's own assistant cannot add one, even when the person says yes", async () => {
    const { w } = await world();
    const job = await w.record(time_clock_world_js_1.REPAIR, 'Assistant adds a rate');
    const day = '2031-07-02';
    const assistant = new session_js_1.OperationsAgentSession({
        runtime: w.world.runtime,
        companyId: agent_world_js_1.COMPANY,
        personHeaders: (0, time_clock_world_js_1.headers)('manager').headers,
        immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
        approve: async () => true,
    });
    const looked = await assistant.call('erp_query', {
        queryId: `${time_clock_world_js_1.REPAIR}_get`,
        arguments: { recordId: job },
    });
    strict_1.default.equal(looked.isError, false, JSON.stringify(looked.content));
    const planned = await assistant.call('erp_plan', {
        intents: [
            {
                operationId: SET_RATE,
                target: job,
                arguments: {
                    workerRecordId: w.ana.worker,
                    effectiveFrom: day,
                    rate: '63',
                    currency: 'CAD',
                },
            },
        ],
    });
    const planId = planned.content.planId;
    const ended = planId
        ? await assistant.call('erp_execute', {
            planId,
            executionIdempotencyKey: (0, node_crypto_1.randomUUID)(),
        })
        : planned;
    strict_1.default.deepEqual(await linesFrom(w, day), [], "a person's assistant set pay after a yes on a plan card");
    strict_1.default.equal(ended.isError, true, JSON.stringify(ended.content));
    // Were its plan admitted, the command it sends (the record's revision beside
    // the arguments, as for every action on a record) is refused as well.
    strict_1.default.equal(await tried(w.world.invoke(SET_RATE, {
        recordId: job,
        expectedRevision: 1,
        arguments: {
            workerRecordId: w.ana.worker,
            effectiveFrom: day,
            rate: '63',
            currency: 'CAD',
        },
    }, { actor: 'manager', channel: 'AGENT' })), 'timeClock.inputRefused');
    strict_1.default.deepEqual(await linesFrom(w, day), []);
    // Ana adds the same rate herself.
    strict_1.default.equal((await addRate(w, w.ana, job, w.ana.worker, day, '63')).outcome, 'succeeded');
    strict_1.default.deepEqual(await linesFrom(w, day), ['63.0000']);
});
(0, node_test_1.default)('reports, lists, exports and search run under roles that cannot read a pay rate', async () => {
    const { w } = await world();
    const { rows } = await w.admin.query(`SELECT rolname AS role FROM pg_roles
      WHERE rolname LIKE 'north\\_star%' AND NOT rolsuper
        AND has_any_column_privilege(oid,'platform.labour_rate_lines','SELECT,INSERT,UPDATE,REFERENCES')
      ORDER BY 1`);
    strict_1.default.deepEqual(rows, [], 'a report can read pay rates');
    // Only the page's own login may ask for the list; the module roles every
    // report, list, export, search and AI read runs under may not.
    const { rows: may } = await w.admin.query(`SELECT rolname AS role FROM pg_roles
      WHERE rolname LIKE 'north\\_star%' AND NOT rolsuper
        AND has_function_privilege(oid,'platform.labour_rates_for_record(uuid,text,uuid)','EXECUTE')
      ORDER BY 1`);
    strict_1.default.deepEqual(may, [{ role: 'north_star_runtime' }]);
    strict_1.default.match(await (0, time_clock_world_js_1.outcome)(w.asRuntime('manager', async (client) => {
        await client.query('SET LOCAL ROLE north_star_module_runtime');
        await client.query('SELECT rate FROM platform.labour_rate_lines');
    })), /permission denied/u);
});
