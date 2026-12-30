"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-441 (estimate 298 s)
/**
 * HAPPENED-1 (ii) on PostgreSQL: a clock out starts one run in the record's
 * own company, and a follow-up appears; a request sent twice names and starts
 * one; a refused or rolled back write names nothing; what happened before the
 * automation was live never starts it. Then the same by clicking.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const time_clock_js_1 = require("../../packages/canonical-model/src/time-clock.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const { clockedIn, clockedOut } = time_clock_js_1.TIME_CLOCK_VALUES;
async function open() {
    const compiledApplication = (0, happened_world_js_1.happenedClockRelease)();
    const time = await (0, time_clock_world_js_1.timeWorld)('happened', compiledApplication);
    await time.link(time.ana);
    const { databaseUrl, tenantSlug, runtime } = time.world;
    const customize = await (0, composition_root_js_1.openCustomizeService)({
        databaseUrl,
        tenantSlug,
        compiledApplication,
    });
    const desk = await (0, happened_world_js_1.automationDesk)(time.admin, databaseUrl, runtime.identity, customize.service, [agent_world_js_1.COMPANY, time.companyB]);
    // The world's own hook closes it once, after the file's last test.
    const closeWorld = time.close.bind(time);
    time.close = async () => {
        await desk.close();
        await customize.close();
        await closeWorld();
    };
    const { ana } = time;
    /** Clocks in and out on a record; answers the entry. */
    const clock = async (record) => {
        const entry = await time.clockIn(ana, time_clock_world_js_1.REPAIR, record);
        const id = String(entry.entryId);
        await time.clockOut(ana, time_clock_world_js_1.REPAIR, record, id, 1);
        return id;
    };
    const early = await time.record(time_clock_world_js_1.REPAIR, 'RO-EARLY');
    await clock(early);
    const reads = await desk.automate({
        workflowId: 'clocked-out',
        trigger: {
            kind: 'engineFactChanged',
            triggerVersion: 'v1',
            factId: time_clock_js_1.TIME_CLOCK_STATE_FACT,
            recordTypeId: happened_world_js_1.JOB,
            fromValueId: clockedIn,
            toValueId: clockedOut,
        },
        name: 'Check the hours',
        key: 'subjectId',
        job: true,
    });
    return { time, ana, desk, clock, early, reads, compiledApplication };
}
let opened;
/** One world for the file; every test uses records of its own. */
const world = () => (opened ??= open());
(0, node_test_1.default)('the approver reads that clocking out starts it', async () => {
    const { reads } = await world();
    strict_1.default.match(reads, /Each time “Clocked out” is recorded on a “Repair order” record/u, 'the approver is not told that the clock starts it');
});
(0, node_test_1.default)('a clock out starts one run in its record’s own company; before go-live it starts none', async () => {
    const { time, desk, clock, early } = await world();
    const made = [];
    for (const company of [agent_world_js_1.COMPANY, time.companyB]) {
        const job = await time.record(time_clock_world_js_1.REPAIR, 'RO-1', company);
        const entry = await clock(job);
        await desk.work();
        await desk.work();
        strict_1.default.deepEqual(await desk.facts(job), [
            [clockedIn, entry, 1, company, true],
            [clockedOut, entry, 2, company, true],
        ], 'the clock did not say what happened, once each, under its own receipt');
        strict_1.default.deepEqual(await desk.runs(job), [
            ['clocked-out', 'COMPLETED', company],
        ]);
        made.push([entry, company]);
        strict_1.default.deepEqual(await desk.followUps(), [...made].sort());
    }
    strict_1.default.equal((await desk.facts(early)).length, 2);
    strict_1.default.deepEqual(await desk.runs(early), []);
});
(0, node_test_1.default)('a request sent twice names one change and starts one run; a refused one names none', async () => {
    const { time, ana, desk } = await world();
    const job = await time.record(time_clock_world_js_1.REPAIR, 'RO-2');
    const key = (0, node_crypto_1.randomUUID)();
    const first = await time.clockIn(ana, time_clock_world_js_1.REPAIR, job, key);
    const again = await time.clockIn(ana, time_clock_world_js_1.REPAIR, job, key);
    strict_1.default.equal(again.entryId, first.entryId);
    strict_1.default.match(await (0, time_clock_world_js_1.outcome)(time.clockIn(ana, time_clock_world_js_1.REPAIR, job)), /./u, 'a second clock in was not refused');
    const out = (0, node_crypto_1.randomUUID)();
    const press = () => time.invoke(ana.actor, (0, time_clock_world_js_1.op)(time_clock_world_js_1.REPAIR, 'clock_out'), {
        recordId: job,
        arguments: { entryId: first.entryId, entryRevision: 1 },
    }, out);
    await press();
    await press();
    await desk.work();
    await desk.work();
    strict_1.default.deepEqual((await desk.facts(job)).map(([value]) => value), [clockedIn, clockedOut], 'a repeated or refused request was named');
    strict_1.default.equal((await desk.runs(job)).length, 1);
});
(0, node_test_1.default)('a clock write that is rolled back leaves no event', async () => {
    const { time, ana, desk } = await world();
    const job = await time.record(time_clock_world_js_1.REPAIR, 'RO-3');
    const seen = [];
    await strict_1.default.rejects(time.asRuntimeWrite(ana.actor, async (client, view) => {
        const { rows: epoch } = await client.query('SELECT platform.lock_current_policy_epoch($1,$2) AS epoch', [time.tenant, time.environment]);
        const { rows } = await client.query('SELECT platform.time_apply($1,$2,$3,$4,$5,$6) AS result', [
            view.release.releaseId,
            view.pointer.fence,
            `northstar.app:operation.${(0, time_clock_world_js_1.op)(time_clock_world_js_1.REPAIR, 'clock_in')}`,
            (0, node_crypto_1.randomUUID)(),
            { recordId: job },
            {
                executionPrincipal: {
                    principalId: view.principalId,
                    kind: 'HUMAN',
                },
                requestId: view.requestId,
                channel: 'UI',
                policyVersion: `northstar.current-policy/${epoch[0].epoch}`,
            },
        ]);
        seen.push(rows[0].result.state);
        throw new Error('the request dies here');
    }), /the request dies here/u);
    strict_1.default.deepEqual(seen, ['open'], 'the clock write never ran');
    strict_1.default.deepEqual(await desk.facts(job), []);
});
(0, node_test_1.default)('the clock can never name a record of another company', async () => {
    const { time, desk, clock } = await world();
    const job = await time.record(time_clock_world_js_1.REPAIR, 'RO-4', time.companyB);
    await clock(job);
    const before = await desk.facts(job);
    await strict_1.default.rejects(time.admin.query(`SELECT north_star_internal.time_emit_clock_fact(
                     jsonb_populate_record(v, jsonb_build_object('company_id',$3::uuid,'revision',9)),
                     north_star_internal.booking_projection(v.tenant_id,v.environment_id,v.release_id,'storageTargetPayload'))
                   FROM platform.time_entry_revisions v
                  WHERE v.tenant_id=$1 AND v.record_id=$2 AND v.revision=2`, [time.tenant, job, agent_world_js_1.COMPANY]), /a claimed engine fact owner is not stored in this company/u);
    strict_1.default.deepEqual(await desk.facts(job), before);
});
(0, node_test_1.default)('by clicking: a person clocks out, and a follow-up is on the list', async () => {
    const { time, desk, compiledApplication } = await world();
    await time.settle();
    await time.record(time_clock_world_js_1.REPAIR, 'RO-CLICK');
    const { databaseUrl, tenantSlug } = time.world;
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl,
        tenantSlug,
        compiledApplication,
        port: 0,
    });
    try {
        const before = (await desk.followUps()).filter(([, company]) => company === agent_world_js_1.COMPANY).length;
        const { o, page, close } = await (0, happened_world_js_1.clicksOn)(app.baseUrl);
        try {
            await o.home();
            await o.sidebar('Repair order');
            // Two companies: the person says which one, in the bar that asks.
            const own = page
                .getByRole('navigation', { name: 'Company', exact: true })
                .getByRole('link')
                .filter({ hasNotText: 'Company B' });
            strict_1.default.equal(await own.count(), 1);
            await Promise.all([page.waitForEvent('load'), own.click()]);
            // Until then the page answers that a company must be chosen (422).
            const asked = o.problems().length;
            await o.open('RO-CLICK');
            await (0, three_in_one_js_1.task)(o, 'Clock in as Ana Ruiz');
            await (0, three_in_one_js_1.task)(o, 'Clock out as Ana Ruiz');
            await desk.work();
            await o.sidebar('Follow up');
            strict_1.default.equal(await (0, happened_world_js_1.listed)(o), before + 1, 'the follow-up is not on the list');
            strict_1.default.deepEqual(o.problems().slice(asked), [], 'the browser reported problems while the clock runs');
        }
        catch (error) {
            error.message +=
                '\n' + o.trace().slice(-8).join('\n') + '\n' + (await o.text());
            throw error;
        }
        finally {
            await close();
        }
    }
    finally {
        await app.close();
    }
});
