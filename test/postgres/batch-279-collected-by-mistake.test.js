"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-743 (estimate 200 s)
/**
 * BATCH-279: RENT-STOPS-1 where it meets LOST-SAYS-1, and the two cures its
 * review left to the join. 30.00 a day; day n is n days after the hand-over on
 * 4 May 2026, 09:00.
 *
 * A driver's Start records the collection, by mistake on day 9; the thing is
 * home on day 14. The undo of Start never leaves that collection behind without
 * a word: 420.00 is owed, not 270.00. And however often a booking was put
 * right, one planned stop at most comes back, and none from before the thing
 * went out.
 *
 * Hires, machines and jobs are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const pause_steps_js_1 = require("../helpers/pause-steps.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const ready_to_bill_js_1 = require("../helpers/ready-to-bill.js");
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const stop_jobs_js_1 = require("../helpers/stop-jobs.js");
const TYPE = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Pumps',
    schedule: 'days7',
    rule: 'Daily',
    units: ['day'],
    prices: ['30'],
    downTime: true,
    chargeStop: true,
    moments: true,
    corrections: true,
};
const START = '2026-05-04T09:00';
const at = (days) => new Date(Date.parse('2026-05-04T15:00:00.000Z') + days * rate_hires_js_1.DAY).toISOString();
const STOP = 'operatorRequested';
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** A driver's job, whose Start says that it was collected; “Not started” takes
 * that press back. */
const FETCH = (0, stop_jobs_js_1.parsed)([
    (0, record_follows_fixture_js_1.type)('Fetch', [(0, record_follows_fixture_js_1.date)('Day')]),
    (0, record_follows_fixture_js_1.life)('fetch', [{ label: 'Planned' }, { label: 'Under way' }], [
        { label: 'Start', from: 'Planned', to: 'Under way' },
        { label: 'Not started', from: 'Under way', to: 'Planned' },
    ]),
    (0, record_follows_fixture_js_1.link)('fetch', 'Hire', 'hires'),
    {
        kind: 'addLinkedStep',
        entity: (0, record_follows_fixture_js_1.id)('entity', 'fetch'),
        action: 'Start',
        link: (0, record_follows_fixture_js_1.id)('relation', 'fetch_hire'),
        operation: (0, record_follows_fixture_js_1.id)('operation', 'hires_pumps_collected'),
    },
    {
        kind: 'addLinkedStep',
        entity: (0, record_follows_fixture_js_1.id)('entity', 'fetch'),
        action: 'Not started',
        operation: (0, record_follows_fixture_js_1.act)('fetch', 'start'),
        undoes: (0, record_follows_fixture_js_1.id)('transition', 'fetch_start'),
    },
    // BATCH-281, with STEP-REQUIRED-1: the same step over a link that must be
    // filled. The check before go-live answers it on a hire it made itself.
    {
        kind: 'changeSet',
        patches: [
            (0, record_follows_fixture_js_1.type)('Haul', [(0, record_follows_fixture_js_1.date)('Day')]),
            { ...(0, record_follows_fixture_js_1.link)('haul', 'Hire', 'hires'), required: true },
        ],
    },
    (0, record_follows_fixture_js_1.life)('haul', [{ label: 'Planned' }, { label: 'Under way' }], [{ label: 'Start', from: 'Planned', to: 'Under way' }]),
    {
        kind: 'addLinkedStep',
        entity: (0, record_follows_fixture_js_1.id)('entity', 'haul'),
        action: 'Start',
        link: (0, record_follows_fixture_js_1.id)('relation', 'haul_hire'),
        operation: (0, record_follows_fixture_js_1.id)('operation', 'hires_pumps_collected'),
    },
]);
(0, node_test_1.default)('BATCH-279: a collection recorded by mistake, and stops that came off', { timeout: 900_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('batch-279-collected', [TYPE], false, async ({ app, pool, world, hire, review }) => {
        const { step, stop, collect, correctMoment, moment, notBack } = (0, pause_steps_js_1.pauseSteps)({ pool, world }, TYPE);
        const priced = await hire(TYPE, START, 5);
        const done = await priced.post((0, rate_hires_js_1.controls)((await review(priced, TYPE.prices)).html, 'confirmationGrant'));
        strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const ready = (0, ready_to_bill_js_1.readyPages)({ app, pool }, TYPE.local);
        const out = async () => {
            const on = await hire(TYPE, START, 60);
            await on.out(null);
            return on;
        };
        const back = async (on, day) => {
            await on.elapsed(day * rate_hires_js_1.DAY);
            await step(on, 'return');
            await on.elapsed(day * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
        };
        const generated = async (on) => {
            for (let k = 0; k < 6; k++)
                if (/Nothing new to charge\./u.test(await on.generate()))
                    break;
            return ((await ready.standing(on)).reduce((sum, l) => sum + +l.cents, 0) /
                100);
        };
        const job = async (on) => {
            const made = await world.invoke('custom_fetch_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: { [(0, record_follows_fixture_js_1.id)('field', 'fetch_name')]: 'Fetch' },
                relations: { [(0, record_follows_fixture_js_1.id)('relation', 'fetch_hire')]: on.recordId },
            });
            strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
            return made.readBack.recordId;
        };
        const reviewed = (action, recordId) => app.runtime.entry.run(manager, (view) => app.runtime.operationGateway.prepareMoveReview(view, app.runtime.operationMediation.issueInvocation(view, 'UI'), (0, record_follows_fixture_js_1.act)('fetch', action), recordId, agent_world_js_1.COMPANY));
        const press = async (action, recordId) => {
            const read = await reviewed(action, recordId);
            strict_1.default.ok(read.grant, JSON.stringify(read));
            const result = await app.runtime.entry.run(manager, (view) => app.runtime.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: (0, record_follows_fixture_js_1.act)('fetch', action),
                input: read.input ?? null,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                confirmationGrant: read.grant ?? null,
            }, app.runtime.operationMediation.issueInvocation(view, 'UI')));
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        };
        const stage = async (recordId) => JSON.stringify((await world.read('custom_fetch', recordId)).values);
        const refused = async (recordId) => {
            const read = await reviewed('not_started', recordId);
            strict_1.default.equal(read.grant, undefined, 'the undo leaves the collection behind');
            const [line] = read.review.actionLines ?? [];
            strict_1.default.match(String(line?.refusal?.message), /no time is charged from then on\. That is not taken back with it, so nothing was undone\. If it was not collected, take that back on .{1,80} first \(“[^”]+”\), then press this again\./u);
            strict_1.default.match(await stage(recordId), /under_way/u);
        };
        const useOf = async (on) => {
            const { rows: [use], } = await pool.query(`SELECT u.evidence_id AS id, u.revision FROM platform.booking_use_revisions u
               JOIN platform.booking_commitments f USING (tenant_id,environment_id,booking_id)
               JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
              WHERE o.record_id=$1 AND u.evidence_kind='use' ORDER BY u.recorded_at DESC, u.revision DESC LIMIT 1`, [on.recordId]);
            return { evidenceId: use.id, evidenceRevision: use.revision };
        };
        await t.test('the undo of the driver’s press is refused in words while the collection stands: 420.00, not 270.00', async () => {
            const on = await out();
            const driver = await job(on);
            await on.elapsed(9 * rate_hires_js_1.DAY);
            await press('start', driver);
            strict_1.default.equal((await moment(on, 'collected')).start.toISOString(), at(9));
            await refused(driver);
            strict_1.default.ok(await moment(on, 'collected'), 'nothing was undone');
            // Home on day 14, and still nobody took it back.
            await back(on, 14);
            await refused(driver);
            await correctMoment(on, 'collected');
            await press('not_started', driver);
            strict_1.default.match(await stage(driver), /planned/u);
            strict_1.default.equal(await generated(on), 420);
        });
        await t.test('where the office had recorded it, the driver’s press left nothing: its undo goes through, the collection stays', async () => {
            const on = await out();
            const driver = await job(on);
            await on.elapsed(9 * rate_hires_js_1.DAY);
            await collect(on);
            await on.elapsed(10 * rate_hires_js_1.DAY);
            await press('start', driver);
            await press('not_started', driver);
            strict_1.default.equal((await moment(on, 'collected')).start.toISOString(), at(9));
            await back(on, 14);
            strict_1.default.equal(await generated(on), 270);
        });
        await t.test('after the hand-over itself was taken back, no stop of the first time comes back', async () => {
            // Out on day 0, a stop planned for day 11, collected on day 8: all
            // of it by mistake.
            const on = await out();
            await on.elapsed(7 * rate_hires_js_1.DAY);
            await stop(on, at(11));
            await on.elapsed(8 * rate_hires_js_1.DAY);
            await collect(on);
            await on.elapsed(12 * rate_hires_js_1.DAY);
            await step(on, 'correct', {
                ...(await useOf(on)),
                takeBack: true,
            });
            // Really out on day 12, planned to stop on day 20, collected on
            // day 15 by mistake, home on day 22.
            await on.move('start');
            await on.elapsed(13 * rate_hires_js_1.DAY);
            await stop(on, at(20));
            await on.elapsed(15 * rate_hires_js_1.DAY);
            await collect(on);
            await on.elapsed(16 * rate_hires_js_1.DAY);
            await correctMoment(on, 'collected');
            strict_1.default.equal((await moment(on, STOP)).start.toISOString(), at(20));
            await back(on, 22);
            // Taken back, it is out again, and the same stop counts.
            await notBack(on);
            await back(on, 22);
            strict_1.default.equal(await generated(on), 240, '8 days of 30.00');
        });
    }, { onTestClock: true, more: FETCH });
});
