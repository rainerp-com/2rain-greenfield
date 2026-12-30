"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-566 (estimate 241 s)
/**
 * MERGE-RECORDS-1, round 4, on PostgreSQL: time people clocked on a finished
 * job keeps its customer from being merged away while a button can still bill
 * it, and no longer: not once an issued invoice holds it, not when the owner
 * bills approved time only and it came after the approval, not at a rate of
 * nothing. The button of this application bills a job once it is Closed.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_merge_words_js_1 = require("../../packages/postgres-provider/src/record-merge-words.js");
const time_words_js_1 = require("../../packages/runtime/src/time-words.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const time_billing_fixture_js_1 = require("../helpers/time-billing-fixture.js");
const time_billing_world_js_1 = require("../helpers/time-billing-world.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const time_correctors_js_1 = require("../helpers/time-correctors.js");
async function open() {
    const { authored } = (0, time_billing_fixture_js_1.timeBillingAuthored)(time_billing_fixture_js_1.BEFORE_BUTTONS, [
        (app) => (0, time_billing_fixture_js_1.timeButton)(app, time_billing_fixture_js_1.JOB, { approvedStates: [`${agent_world_js_1.NS}:state.${time_billing_fixture_js_1.JOB}_closed`] }),
        () => ({ kind: 'declareTimeCorrections', entity: `${agent_world_js_1.NS}:entity.${time_billing_fixture_js_1.JOB}` }),
    ]);
    const s = await (0, time_billing_world_js_1.timeBillingWorld)('merge-clocked-time', (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, index_js_1.customPermissionBindings)(authored)), undefined, false);
    const { w } = s;
    const rate = await s.rateRow(w.ben, '80');
    const { runtime } = w.world;
    const keep = await s.made('party', { number: 'C-78', name: 'Account B' });
    const location = await s.made('location', {
        code: 'YARD',
        name: 'Yard',
        type: `${agent_world_js_1.NS}:option.warehouse`,
    });
    /** Why each finished job of the customer stands in the way. */
    const jobs = async () => {
        const seen = await runtime.entry.run((0, time_clock_world_js_1.headers)('manager'), (view) => runtime.recordMerges.preview(view, {
            entityId: `${agent_world_js_1.NS}:entity.party`,
            duplicateId: s.customer,
            keepId: keep,
        }));
        strict_1.default.ok(seen.kind === 'preview', JSON.stringify(seen));
        return new Map(seen.blockers
            .filter((group) => group.entityId === `${agent_world_js_1.NS}:entity.${time_billing_fixture_js_1.JOB}`)
            .flatMap((group) => group.shown)
            .map((one) => [one.recordId, one.why ?? []]));
    };
    const time = async (job) => (await jobs()).get(job)?.some(({ kind }) => kind === 'time') ?? false;
    /** Without goods, whose own lines would stand in the way. */
    const workOnly = async (name) => {
        const id = await s.made(time_billing_fixture_js_1.JOB, { name, currency: 'CAD' }, { customer: s.customer, location });
        await s.move(time_billing_fixture_js_1.JOB, id, 'open');
        return id;
    };
    const close = async (job) => {
        await s.move(time_billing_fixture_js_1.JOB, job, 'approve_time');
        await s.move(time_billing_fixture_js_1.JOB, job, 'close_approved');
    };
    return { s, w, jobs, time, workOnly, close, rate };
}
let shared;
const shop = () => (shared ??= open());
(0, node_test_1.default)('clocked time stands in the way of a merge while it can be billed, and not once it is invoiced', async () => {
    const { s, w, jobs, time, workOnly, close } = await shop();
    const job = await workOnly('Job 1');
    await s.clocked(w.ben, time_billing_fixture_js_1.JOB, job, '2025-01-06T16:00:00Z', 60);
    await close(job);
    strict_1.default.equal(await time(job), true, 'an hour nobody billed is lost');
    strict_1.default.match((0, record_merge_words_js_1.mergeReason)((await jobs()).get(job)), /time clocked on it is not on an issued invoice yet/u);
    const pressed = await s.press(time_billing_fixture_js_1.JOB, job);
    strict_1.default.equal(pressed.drafted, 1, JSON.stringify(pressed));
    strict_1.default.equal(await time(job), true, 'a draft is not an invoice');
    const issued = await s.issue(pressed.documentId, '80');
    strict_1.default.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
    strict_1.default.equal(await time(job), false, 'billed time blocks for ever');
});
(0, node_test_1.default)('CLOCK-FIX-1: time corrected or freed after its invoice stands in the way while something of it is still due', async () => {
    const { s, w, jobs, time, workOnly, close, rate } = await shop();
    await s.invoke(`${time_billing_fixture_js_1.RATES}_update`, {
        recordId: rate,
        expectedRevision: await s.revisionOf(time_billing_fixture_js_1.RATES, rate),
        patch: { [(0, time_billing_world_js_1.field)(`${time_billing_fixture_js_1.RATES}_rate`)]: '64' },
    });
    await w.clock('2025-02-03T16:00:00Z');
    const drop = await (0, time_correctors_js_1.nameFor)(w, w.ana, [time_billing_fixture_js_1.JOB]);
    const job = await workOnly('Job 3');
    const start = '2025-02-03T16:00:00Z';
    const entryId = await s.clocked(w.ben, time_billing_fixture_js_1.JOB, job, start, 120);
    await close(job);
    const first = (await s.press(time_billing_fixture_js_1.JOB, job)).documentId;
    strict_1.default.equal((await s.issue(first, '128')).outcome, 'succeeded');
    strict_1.default.equal(await time(job), false, 'billed time blocks for ever');
    const lasts = async (minutes, revision) => {
        const [row] = await w.entries('manager', time_billing_fixture_js_1.JOB, job);
        const at = (added) => (0, time_words_js_1.wallMinute)(new Date(Date.parse(start) + added * 60_000).toISOString(), row.zone);
        const done = await w.invoke(w.ana.actor, `${time_billing_fixture_js_1.JOB}_correct_time`, {
            recordId: job,
            arguments: {
                act: 'correct',
                entryId,
                entryRevision: revision,
                startedAt: at(0),
                endedAt: at(minutes),
                reason: 'Left later',
            },
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    // 2:30 is 160.00: 32.00 is due, and an issued line names the entry.
    await w.clock('2025-02-03T20:00:00Z');
    await lasts(150, 2);
    strict_1.default.equal(await time(job), true, '32.00 still due was merged away');
    strict_1.default.match((0, record_merge_words_js_1.mergeReason)((await jobs()).get(job)), /time clocked on it is not on an issued invoice yet/u);
    // Put back, nothing is due; corrected to less, nothing is left to bill.
    await lasts(120, 3);
    strict_1.default.equal(await time(job), false, 'nothing is due any more');
    await lasts(90, 4);
    strict_1.default.equal(await time(job), false, 'less than was billed is not due');
    await lasts(150, 5);
    const second = (await s.press(time_billing_fixture_js_1.JOB, job)).documentId;
    strict_1.default.equal(await time(job), true, 'a drafted difference is not invoiced');
    strict_1.default.equal((await s.issue(second, '32')).outcome, 'succeeded');
    strict_1.default.equal(await time(job), false, 'the difference blocks for ever');
    // The first invoice is voided: its 128.00 is due, though the second stands.
    await s.invoke(`${time_billing_fixture_js_1.BILL}_action_void`, {
        recordId: first,
        expectedRevision: await s.revisionOf(time_billing_fixture_js_1.BILL, first),
        arguments: {},
    });
    strict_1.default.equal(await time(job), true, '128.00 of a voided invoice is lost');
    await drop();
});
(0, node_test_1.default)('CLOCK-CLOSED-1: time corrected or added after the last stage is settled by hand, and does not stand in the way', async () => {
    const { s, w, time, workOnly, close, rate } = await shop();
    await s.invoke(`${time_billing_fixture_js_1.RATES}_update`, {
        recordId: rate,
        expectedRevision: await s.revisionOf(time_billing_fixture_js_1.RATES, rate),
        patch: { [(0, time_billing_world_js_1.field)(`${time_billing_fixture_js_1.RATES}_rate`)]: '64' },
    });
    const drop = await (0, time_correctors_js_1.nameFor)(w, w.ana, [time_billing_fixture_js_1.JOB]);
    // Ben was linked to his worker before those days. (A link is append-only,
    // so the test turns its guard off once.)
    const client = await w.admin.connect();
    try {
        await client.query('BEGIN');
        await client.query("SET LOCAL session_replication_role='replica'");
        await client.query("UPDATE platform.staff_record_links SET linked_at='2024-01-01T00:00:00Z' WHERE tenant_id=$1 AND unlinked_at IS NULL", [w.tenant]);
        await client.query('COMMIT');
    }
    finally {
        client.release();
    }
    // Corrected and added by the test's clock, years after the real closing.
    const start = '2025-03-03T16:00:00Z';
    const wall = async (job, minutes) => (0, time_words_js_1.wallMinute)(new Date(Date.parse(start) + minutes * 60_000).toISOString(), (await w.entries('manager', time_billing_fixture_js_1.JOB, job))[0].zone);
    const put = async (job, asked) => {
        const done = await w.invoke(w.ana.actor, `${time_billing_fixture_js_1.JOB}_correct_time`, {
            recordId: job,
            arguments: { reason: 'Left later', ...asked },
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    const job = await workOnly('Job 4');
    const entryId = await s.clocked(w.ben, time_billing_fixture_js_1.JOB, job, start, 120);
    const unbilled = await workOnly('Job 5');
    const other = await s.clocked(w.ben, time_billing_fixture_js_1.JOB, unbilled, '2025-03-04T16:00:00Z', 60);
    await close(job);
    await close(unbilled);
    const invoice = (await s.press(time_billing_fixture_js_1.JOB, job)).documentId;
    strict_1.default.equal((await s.issue(invoice, '128')).outcome, 'succeeded');
    strict_1.default.equal(await time(job), false);
    strict_1.default.equal(await time(unbilled), true, 'an hour nobody billed is lost');
    await w.clock('2031-02-03T16:00:00Z');
    await put(job, {
        act: 'correct',
        entryId,
        entryRevision: 2,
        startedAt: await wall(job, 0),
        endedAt: await wall(job, 150),
    });
    // 2:30 is 160.00 and 128.00 stands: the button never bills the 32.00.
    strict_1.default.match(await s.refusedPress(time_billing_fixture_js_1.JOB, job), /1 time entry is not approved: it ended, or was corrected, after Job 4 was approved\. Job 4 cannot be approved again: bill that time by hand\./u, 'the press sends a person to an approval that cannot come');
    strict_1.default.equal(await time(job), false, 'what no button can bill blocks');
    // The same for time no invoice holds: corrected, and added.
    const zone = (await w.entries('manager', time_billing_fixture_js_1.JOB, unbilled))[0].zone;
    const day = (at) => (0, time_words_js_1.wallMinute)(`2025-03-04T${at}:00Z`, zone);
    await put(unbilled, {
        act: 'correct',
        entryId: other,
        entryRevision: 2,
        startedAt: day('16:00'),
        endedAt: day('17:30'),
    });
    strict_1.default.equal(await time(unbilled), false, 'corrected time blocks for ever');
    await put(unbilled, {
        act: 'add',
        workerRecordId: w.ben.worker,
        startedAt: day('18:00'),
        endedAt: day('18:30'),
    });
    strict_1.default.equal(await time(unbilled), false, 'added time blocks for ever');
    await drop();
});
(0, node_test_1.default)('a history that does not show the approval stops the merge with a way out', async () => {
    const { s, w, jobs, workOnly, close } = await shop();
    const job = await workOnly('Job 6');
    await w.clock('2025-03-05T16:00:00Z');
    await s.clocked(w.ben, time_billing_fixture_js_1.JOB, job, '2025-03-05T16:00:00Z', 60);
    await close(job);
    // A record taken over from elsewhere has no history of its approval; here
    // it is put away, with the guard of the history off for that.
    const client = await w.admin.connect();
    try {
        await client.query('BEGIN');
        await client.query("SET LOCAL session_replication_role='replica'");
        const { rowCount } = await client.query('DELETE FROM platform.trust_business_change_documents WHERE record_id=$1', [job]);
        strict_1.default.ok(rowCount);
        await client.query('COMMIT');
    }
    finally {
        client.release();
    }
    const why = (await jobs()).get(job);
    strict_1.default.deepEqual(why, [{ kind: 'timeUnapproved' }]);
    strict_1.default.match((0, record_merge_words_js_1.mergeReason)(why), /history does not show when it was approved.*bill by hand what it leaves, then archive this record/u);
    await s.invoke(`${time_billing_fixture_js_1.JOB}_archive`, {
        recordId: job,
        expectedRevision: await s.revisionOf(time_billing_fixture_js_1.JOB, job),
    });
    strict_1.default.equal((await jobs()).get(job), undefined, 'the way out leads nowhere');
});
(0, node_test_1.default)('time after the approval is never billed, and does not stand in the way', async () => {
    const { s, w, time, workOnly, close } = await shop();
    const late = await workOnly('Job 2');
    // Started before the closing (no clock starts on a closed job), forgotten
    // for a day, so the closing does not wait for it, and stopped after it, by
    // the test's clock years later.
    await w.clock('2031-03-05T16:00:00Z');
    const entry = await w.clockIn(w.ben, time_billing_fixture_js_1.JOB, late);
    await w.clock('2031-03-06T16:30:00Z');
    await close(late);
    await w.clock('2031-03-06T17:00:00Z');
    const ended = await w.clockOut(w.ben, time_billing_fixture_js_1.JOB, late, String(entry.entryId), 1);
    strict_1.default.equal(ended.seconds, 25 * 3600);
    strict_1.default.match(await s.refusedPress(time_billing_fixture_js_1.JOB, late), /not approved|No new time/u);
    strict_1.default.equal(await time(late), false, 'time no button bills blocks');
});
