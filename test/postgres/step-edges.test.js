"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-307 (estimate 360 s)
/**
 * STEPS-1, review round 1, on PostgreSQL: a step that may stay undone beside a
 * bill, a draft and a count of lines; a Return in a list that is rehearsed;
 * the same operation twice in one list; a repeated request after the draft was
 * edited; two links that name one record.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const press_notes_js_1 = require("../../apps/web/src/press-notes.js");
const booking_capability_executor_js_1 = require("../../packages/postgres-provider/src/booking-capability-executor.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const step_edges_fixture_js_1 = require("../helpers/step-edges-fixture.js");
const step_edges_world_js_1 = require("../helpers/step-edges-world.js");
let opened;
/** One world for the file; every test uses records of its own. */
const world = () => (opened ??= (0, step_edges_world_js_1.stepEdgesWorld)('step-edges'));
(0, node_test_1.default)('E1: a job that starts, or stays, and then the bill of the same list', async () => {
    const w = await world();
    // The job starts: this is what the reviewed defect refused every time.
    const job = await w.job('J-E1');
    const order = await w.order('E1', job, ['120', '30.5']);
    const prepared = await w.review('work_order', 'finish', order.id);
    strict_1.default.ok(prepared.grant, `the bill did not follow a job that started: ${JSON.stringify(prepared.review)}`);
    const done = await w.confirm('work_order', 'finish', prepared);
    strict_1.default.equal(done.outcome, 'done', `the bill did not follow a job that started: ${JSON.stringify(done)}`);
    strict_1.default.equal(await w.stateOf('job', job), 'started');
    strict_1.default.equal(await w.billed(order.lines), 2);
    // Its rule refuses: the job stays, and the bill is made all the same.
    const crewless = await w.job('J-E1b', null);
    const second = await w.order('E1b', crewless);
    const kept = await w.doBoth('work_order', 'finish', second.id);
    strict_1.default.equal(kept.outcome, 'done', `the bill did not follow a job that stayed: ${JSON.stringify(kept)}`);
    strict_1.default.equal(await w.stateOf('job', crewless), 'waiting');
    strict_1.default.equal(await w.billed(second.lines), 1);
    strict_1.default.match((0, press_notes_js_1.pressNotes)(done.result.capabilityResult).notes.join(' '), /Bill work order/u);
    strict_1.default.ok((0, press_notes_js_1.pressNotes)(kept.result.capabilityResult).notes.some((note) => note.includes(step_edges_fixture_js_1.jobMessage)));
});
(0, node_test_1.default)('E2: the same on a move that counts its lines', async () => {
    const w = await world();
    const load = async (label, crew) => {
        const job = await w.job(`J-${label}`, crew);
        const plan = await w.create('plan', { name: label });
        const line = { line_number: '1', pieces: '4', unit: 'EA' };
        const planned = await w.create('plan_lines', line, { parent: plan });
        const id = await w.create('load', { name: label }, { job });
        await w.create('load_lines', line, { parent: id, ordered: planned });
        const answer = await w.doBoth('load', 'post', id);
        return {
            answer,
            states: [await w.stateOf('load', id), await w.stateOf('job', job)],
            counted: await w.count('SELECT count(*) AS n FROM platform.progress_allocations WHERE source_line_id=$1', [planned]),
        };
    };
    for (const [label, crew, state] of [
        ['E2', 'Ada', 'started'],
        ['E2b', null, 'waiting'],
    ]) {
        const { answer, states, counted } = await load(label, crew);
        strict_1.default.equal(answer.outcome, 'done', `the lines were not counted when the job is ${state}: ${JSON.stringify(answer)}`);
        strict_1.default.deepEqual(states, ['counted', state]);
        strict_1.default.equal(counted, 1);
    }
});
(0, node_test_1.default)('E3: return the unit, close the visit, clock me out: reviewed and confirmed, and the review leaves nothing', async () => {
    const w = await world();
    const { visit, bookingId } = await w.visitOut('E3');
    const job = await w.job('J-E3');
    const trip = await w.create('trip', { name: 'E3' }, { visit, job });
    strict_1.default.equal((await w.doBoth('trip', 'leave', trip)).outcome, 'done');
    const before = await w.written();
    const prepared = await w.review('trip', 'end', trip);
    strict_1.default.ok(prepared.grant, `the review refuses what the confirmation can do: ${JSON.stringify(prepared.review)}`);
    strict_1.default.deepEqual(await w.written(), before, 'the review left something');
    strict_1.default.equal(await w.booking(bookingId), 'inUse');
    const key = (0, node_crypto_1.randomUUID)();
    const done = await w.confirm('trip', 'end', prepared, key);
    strict_1.default.equal(done.outcome, 'done', JSON.stringify(done));
    const after = async () => [
        await w.stateOf('trip', trip),
        await w.stateOf('visit', visit),
        await w.booking(bookingId),
        await w.count("SELECT count(*) AS n FROM platform.time_entry_heads WHERE record_id=$1 AND state='open'", [job]),
    ];
    strict_1.default.deepEqual(await after(), ['ended', 'closed', 'returned', 0]);
    // The note that a transaction of this kind began is its only trace.
    const attempts = 'platform.record_writer_attempts';
    const written = await w.written();
    const again = await w.confirm('trip', 'end', prepared, key);
    strict_1.default.equal(again.outcome, 'done', JSON.stringify(again));
    strict_1.default.deepEqual({ ...(await w.written()), [attempts]: null }, { ...written, [attempts]: null }, 'the same request wrote again');
});
(0, node_test_1.default)('E4: without an approval the serving login books nothing: in a review’s transaction it may try, and never keep it', async () => {
    const w = await world();
    const { visit, bookingId } = await w.visitOut('E4');
    const revision = await w.revisionOf('visit', visit);
    /** The Return itself, by the login, with no approval named. */
    const tried = [];
    const attempt = (mode) => w.time.asRuntimeWrite('manager', async (client, view) => {
        if (mode)
            await client.query('SELECT platform.begin_record_writer_attempt($1,$2)', [(0, node_crypto_1.randomUUID)(), mode]);
        const { rows: epoch } = await client.query('SELECT platform.lock_current_policy_epoch($1,$2) AS epoch', [w.time.tenant, w.time.environment]);
        const { rows } = await client.query('SELECT platform.booking_apply($1,$2,$3,$4,$5,$6) AS result', [
            view.release.releaseId,
            view.pointer.fence,
            'northstar.app:operation.custom_visit_rental_return',
            (0, node_crypto_1.randomUUID)(),
            (0, booking_capability_executor_js_1.buildBookingCommand)({ bookingId, bookingRevision: 3 }, visit, revision),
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
        tried.push(rows[0].result.state);
    });
    // Neither in an ordinary transaction, nor in the one of a confirmed list.
    for (const mode of [null, 'commit'])
        await strict_1.default.rejects(attempt(mode), /booking\.approvalRequired/u, 'a booking was written without an approval');
    await strict_1.default.rejects(attempt('rehearsal'), /import\.rehearsalCannotCommit/u, 'a rehearsed booking was kept');
    strict_1.default.deepEqual(tried, ['returned']);
    strict_1.default.equal(await w.booking(bookingId), 'inUse');
});
(0, node_test_1.default)('E5: one operation twice in a list, on two records: both done, once each for a request sent twice, and an automation hears both', async () => {
    const w = await world();
    const [first, second] = [await w.job('J-E5a'), await w.job('J-E5b')];
    const round = await w.create('round', { name: 'E5' }, { first_job: first, second_job: second });
    const prepared = await w.review('round', 'complete', round);
    strict_1.default.ok(prepared.grant, JSON.stringify(prepared.review));
    const key = (0, node_crypto_1.randomUUID)();
    const moved = await w.confirm('round', 'complete', prepared, key);
    strict_1.default.equal(moved.outcome, 'done', `two jobs could not start in one list: ${JSON.stringify(moved)}`);
    const again = await w.confirm('round', 'complete', prepared, key);
    strict_1.default.equal(again.outcome, 'done', JSON.stringify(again));
    strict_1.default.deepEqual([await w.stateOf('job', first), await w.stateOf('job', second)], ['started', 'started']);
    const named = await w.moved([first, second]);
    strict_1.default.deepEqual(named.map(({ record, sealed }) => [record, sealed]), [first, second].sort().map((record) => [record, true]), 'an automation that hears the start does not hear both');
    strict_1.default.equal(new Set(named.map(({ request }) => request)).size, 2);
    // Two records of one type, made from the order and from its job.
    const job = await w.job('J-E5c');
    const order = await w.order('E5c', job);
    strict_1.default.equal((await w.doBoth('work_order', 'finish', order.id)).outcome, 'done');
    const closing = await w.review('work_order', 'close', order.id);
    strict_1.default.ok(closing.grant, `two dockets cannot be made in one list: ${JSON.stringify(closing.review)}`);
    const press = (0, node_crypto_1.randomUUID)();
    const dockets = () => w.count(`SELECT count(*) AS n FROM platform.record_creation_occurrences o
         JOIN platform.record_creation_batches b USING (tenant_id,environment_id,writer_xid,request_id,action_id)
        WHERE o.kind='created' AND o.record_type=$1`, [step_edges_fixture_js_1.edge.entity('docket')]);
    const before = await dockets();
    for (const time of ['first', 'second'])
        strict_1.default.equal((await w.confirm('work_order', 'close', closing, press)).outcome, 'done', time);
    strict_1.default.equal(await dockets(), before + 2);
});
(0, node_test_1.default)('E6: the same request again says what was done, also after the draft was changed', async () => {
    const w = await world();
    const order = await w.order('E6', await w.job('J-E6'), ['75']);
    const prepared = await w.review('work_order', 'finish', order.id);
    const key = (0, node_crypto_1.randomUUID)();
    const first = await w.confirm('work_order', 'finish', prepared, key);
    strict_1.default.equal(first.outcome, 'done', JSON.stringify(first));
    const line = (await w.admin.query("SELECT line_id::text AS line FROM platform.open_item_supplied_lines WHERE sources->0->>'recordId'=$1", [order.lines[0]])).rows[0].line;
    await w.world.invoke('custom_invoice_lines_update', {
        recordId: line,
        expectedRevision: 1,
        patch: { [step_edges_fixture_js_1.edge.field('invoice_lines_item')]: 'Written by hand' },
    });
    const again = await w.confirm('work_order', 'finish', prepared, key);
    strict_1.default.equal(again.outcome, 'done', `the same request does not know what it did: ${JSON.stringify(again)}`);
    strict_1.default.deepEqual((0, press_notes_js_1.pressNotes)(again.result.capabilityResult).notes, (0, press_notes_js_1.pressNotes)(first.result.capabilityResult).notes);
    strict_1.default.equal(await w.billed(order.lines), 1);
});
(0, node_test_1.default)('E7: two links that name one record, with two different moves: the review says so before the yes', async () => {
    const w = await world();
    const job = await w.job('J-E7');
    const swap = await w.create('swap', { name: 'E7' }, { first_job: job, second_job: job });
    const { grant, review } = await w.review('swap', 'complete', swap);
    strict_1.default.equal(grant, undefined, 'a yes that could never be carried out');
    strict_1.default.deepEqual(review.moveLines?.map(({ outcome }) => outcome), ['move', 'sameRecord']);
    // On two records the same list works.
    const other = await w.job('J-E7b');
    await w.press('job', 'action_start', other);
    const two = await w.create('swap', { name: 'E7b' }, { first_job: job, second_job: other });
    strict_1.default.equal((await w.doBoth('swap', 'complete', two)).outcome, 'done');
    strict_1.default.deepEqual([await w.stateOf('job', job), await w.stateOf('job', other)], ['started', 'waiting']);
});
/** An errand on one call of a tour, which stores the hours of finished calls. */
const errand = async (label) => {
    const w = await world();
    const tour = await w.create('tour', { name: label });
    const call = await w.create('tour_lines', { line_number: '1', hours: '3' }, { parent: tour });
    const id = await w.create('errand', { name: label }, { call, tour });
    const dockets = () => w.count(`SELECT count(*) AS n FROM platform.trust_action_invocations
        WHERE outcome='SUCCEEDED' AND action_id='northstar.app:operation.custom_docket_create'`);
    return { w, tour, call, id, dockets };
};
(0, node_test_1.default)('E9: a step may change the record a later step drafts from; the same press again makes nothing', async () => {
    const { w, tour, call, id, dockets } = await errand('E9');
    const reviewed = await w.revisionOf('tour', tour);
    const before = await dockets();
    const prepared = await w.review('errand', 'complete', id);
    strict_1.default.ok(prepared.grant, `what the list itself changed counts as another person’s change: ${JSON.stringify(prepared.review)}`);
    const key = (0, node_crypto_1.randomUUID)();
    for (const time of ['first', 'second']) {
        const { outcome, why } = await w.confirm('errand', 'complete', prepared, key);
        strict_1.default.equal(outcome, 'done', `${time}: ${String(why)}`);
    }
    strict_1.default.ok((await w.revisionOf('tour', tour)) > reviewed, 'the total of the tour did not change it: this scene proves nothing');
    strict_1.default.equal(await w.stateOf('tour_lines', call), 'done');
    strict_1.default.equal(await dockets(), before + 1);
});
(0, node_test_1.default)('E10: a change by another person between the review and the yes is refused, and nothing happens', async () => {
    const { w, tour, call, id, dockets } = await errand('E10');
    const before = await dockets();
    const prepared = await w.review('errand', 'complete', id);
    strict_1.default.ok(prepared.grant, JSON.stringify(prepared.review));
    // A field that the docket does not carry: only the revision tells it.
    await w.press('tour', 'update', tour, {
        patch: { [step_edges_fixture_js_1.edge.field('tour_note')]: 'E10 by somebody else' },
    });
    const { outcome } = await w.confirm('errand', 'complete', prepared);
    strict_1.default.deepEqual([
        outcome,
        await w.stateOf('errand', id),
        await w.stateOf('tour_lines', call),
        await dockets(),
    ], ['MODULE_LINKED_STEP_REFUSED:stale', 'open', 'planned', before], 'a record changed by somebody else was drafted from');
});
(0, node_test_1.default)('E10b: a change saved while the press already waits for that very record is refused as well', async () => {
    const { w, tour, call, id, dockets } = await errand('E10b');
    const before = await dockets();
    const prepared = await w.review('errand', 'complete', id);
    strict_1.default.ok(prepared.grant, JSON.stringify(prepared.review));
    const { rows } = await w.admin.query(`SELECT table_name AS name FROM information_schema.columns
      WHERE table_schema='north_star_module' AND column_name='record_id'`);
    let table = '';
    for (const { name } of rows)
        if (await w.count(`SELECT count(*) AS n FROM north_star_module."${name}" WHERE record_id::text=$1`, [tour]))
            table = name;
    strict_1.default.ok(table, 'the tour was not found');
    const waiting = async (many) => {
        for (let i = 0; i < 100; i += 1) {
            const found = await w.count(`SELECT count(DISTINCT a.pid) AS n FROM pg_locks l JOIN pg_stat_activity a USING (pid)
          WHERE NOT l.granted AND a.datname=current_database()`);
            if (found >= many)
                return;
            await new Promise((resolve) => setTimeout(resolve, 50));
        }
        throw new Error(`${String(many)} did not wait: this scene proves nothing`);
    };
    const other = await w.admin.connect();
    try {
        await other.query('BEGIN');
        await other.query(`SELECT 1 FROM north_star_module."${table}" WHERE record_id=$1 FOR UPDATE`, [tour]);
        // Somebody else's save is first in the line, the yes second.
        const saved = w.press('tour', 'update', tour, {
            patch: { [step_edges_fixture_js_1.edge.field('tour_note')]: 'E10b by somebody else' },
        });
        await waiting(1);
        const pressed = w.confirm('errand', 'complete', prepared);
        await waiting(2);
        await other.query('COMMIT');
        await saved;
        const { outcome } = await pressed;
        strict_1.default.deepEqual([
            outcome,
            await w.stateOf('errand', id),
            await w.stateOf('tour_lines', call),
            await dockets(),
        ], ['MODULE_LINKED_STEP_REFUSED:stale', 'open', 'planned', before], 'a change saved while the press waited was passed over');
    }
    finally {
        await other.query('ROLLBACK').catch(() => undefined);
        other.release();
    }
});
(0, node_test_1.default)('E11: approve the order, then bill its lines, both on the order one link names', async () => {
    const w = await world();
    const order = await w.order('E11', await w.job('J-E11'), ['40', '2.5']);
    const id = await w.create('handoff', { name: 'E11' }, { order: order.id });
    const prepared = await w.review('handoff', 'complete', id);
    strict_1.default.ok(prepared.grant, `an order that the list approved cannot be billed by it: ${JSON.stringify(prepared.review)}`);
    const key = (0, node_crypto_1.randomUUID)();
    for (const time of ['first', 'second']) {
        const { outcome, why } = await w.confirm('handoff', 'complete', prepared, key);
        strict_1.default.equal(outcome, 'done', `${time}: ${String(why)}`);
    }
    strict_1.default.equal(await w.stateOf('work_order', order.id), 'done');
    strict_1.default.equal(await w.billed(order.lines), 2);
});
(0, node_test_1.default)('E12: another action under the same key is not this press done before: the draft is still compared', async () => {
    const w = await world();
    const order = await w.order('E12', await w.job('J-E12'), ['10']);
    const prepared = await w.review('work_order', 'finish', order.id);
    const key = (0, node_crypto_1.randomUUID)();
    await w.world.invoke('custom_docket_create', {
        recordId: (0, node_crypto_1.randomUUID)(),
        legalEntityId: agent_world_js_1.COMPANY,
        values: { [step_edges_fixture_js_1.edge.field('docket_name')]: 'Same key' },
        relations: {},
    }, { idempotencyKey: key });
    await w.world.invoke('custom_work_order_lines_update', {
        recordId: order.lines[0],
        expectedRevision: 1,
        patch: { [step_edges_fixture_js_1.edge.field('work_order_lines_amount')]: '9999' },
    });
    const { outcome } = await w.confirm('work_order', 'finish', prepared, key);
    strict_1.default.deepEqual([outcome, await w.billed(order.lines)], ['MODULE_LINKED_STEP_REFUSED:stale', 0], 'an amount that nobody was shown was billed');
});
(0, node_test_1.default)('E8: an automation that hears a job start runs once for each of the two jobs of one list', async () => {
    const w = await world();
    const { databaseUrl, tenantSlug, runtime } = w.world;
    const customize = await (0, composition_root_js_1.openCustomizeService)({
        databaseUrl,
        tenantSlug,
        compiledApplication: (0, step_edges_fixture_js_1.stepEdgesRelease)(),
    });
    const desk = await (0, happened_world_js_1.automationDesk)(w.admin, databaseUrl, runtime.identity, customize.service);
    try {
        await desk.automate({
            workflowId: 'job-started',
            trigger: {
                kind: 'recordTransitioned',
                triggerVersion: 'v1',
                recordTypeId: step_edges_fixture_js_1.JOB,
                fromStateId: 'northstar.app:state.custom_job_waiting',
                toStateId: 'northstar.app:state.custom_job_started',
            },
            name: 'Check the job',
            key: 'recordId',
        });
        const jobs = [await w.job('J-E8a'), await w.job('J-E8b')];
        const round = await w.create('round', { name: 'E8' }, { first_job: jobs[0], second_job: jobs[1] });
        const prepared = await w.review('round', 'complete', round);
        const key = (0, node_crypto_1.randomUUID)();
        for (const time of ['first', 'second'])
            strict_1.default.equal((await w.confirm('round', 'complete', prepared, key)).outcome, 'done', time);
        await desk.work();
        await desk.work();
        for (const job of jobs)
            strict_1.default.deepEqual(await desk.runs(job), [['job-started', 'COMPLETED', agent_world_js_1.COMPANY]], 'the automation did not run once for each job');
    }
    finally {
        await desk.close();
        await customize.close();
    }
});
