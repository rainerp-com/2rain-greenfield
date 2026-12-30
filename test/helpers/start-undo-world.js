"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.startUndoWorld = void 0;
/** START-UNDO-1: the three trades of the fixture, pressed as the page presses:
 * read what the undo takes back, give a reason, say yes to exactly that. */
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const record_follows_fixture_js_1 = require("./record-follows-fixture.js");
const record_follows_world_js_1 = require("./record-follows-world.js");
const start_undo_fixture_js_1 = require("./start-undo-fixture.js");
const time_clock_world_js_1 = require("./time-clock-world.js");
const startUndoWorld = (run, slug = 'start-undo', more = []) => (0, record_follows_world_js_1.followsWorld)(async (w) => {
    const time = await (0, time_clock_world_js_1.timeWorld)(slug, undefined, {
        ...w.world,
        close: () => Promise.resolve(),
    });
    try {
        await run(await worldOf(w, time));
    }
    finally {
        await time.close();
    }
}, slug, (0, start_undo_fixture_js_1.startUndoRelease)(more));
exports.startUndoWorld = startUndoWorld;
async function worldOf(w, time) {
    await time.link(time.ana);
    const gateway = w.app.runtime.operationGateway;
    const mediation = w.app.runtime.operationMediation;
    const button = async (type, recordId, operationId, options = {}) => w.press(operationId, {
        recordId,
        expectedRevision: (await w.stored(type, recordId)).revision,
    }, options);
    /** The review the page shows before its Confirm. */
    const review = async (type, recordId, operationId, actor = 'manager') => {
        const { revision } = await w.stored(type, recordId);
        return w.as(actor, (view) => gateway.previewTaskStep(view, operationId, {
            recordId,
            expectedRevision: revision,
            company: agent_world_js_1.COMPANY,
        }));
    };
    /** Read, reason, yes. A refusal comes back as its sentence. */
    const undo = async (type, recordId, operationId, options = {}) => {
        const { actor = 'manager', channel = 'UI', key = (0, node_crypto_1.randomUUID)() } = options;
        const shown = options.read === undefined
            ? await review(type, recordId, operationId, actor)
            : null;
        if (shown?.kind === 'refused')
            return shown.message;
        return confirm(type, recordId, operationId, {
            ...options,
            actor,
            channel,
            key,
            read: options.read ?? String(shown?.carries?.read),
        });
    };
    /** The yes alone, to what was read before. */
    const confirm = async (type, recordId, operationId, options) => {
        const revision = options.revision ?? (await w.stored(type, recordId)).revision;
        const input = {
            recordId,
            expectedRevision: revision,
            arguments: { reason: options.reason ?? 'started by mistake' },
            ...(options.read === undefined ? {} : { read: options.read }),
        };
        return w
            .as(options.actor ?? 'manager', (view) => gateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: options.key ?? (0, node_crypto_1.randomUUID)(),
            confirmationGrant: mediation.issueOrdinaryGrant(view, operationId, input),
        }, mediation.issueInvocation(view, options.channel ?? 'UI', agent_world_js_1.COMPANY)))
            .then((done) => done.outcome === 'succeeded'
            ? (done.capabilityResult.notes ?? []).join(' ')
            : JSON.stringify(done), (error) => process.env.UNDO_DEBUG
            ? `${error.message} | ${String(error.cause?.stack ?? error.stack)}`
            : (error.cause?.message ?? error.message));
    };
    /** The live records of a type that name this one, with their stage. */
    const standing = async (type, recordId) => {
        const { rows } = await w.admin.query(`SELECT to_jsonb(f) AS row FROM north_star_module."${w.tableOf(type)}" f
        WHERE to_jsonb(f)::text LIKE '%' || $1 || '%' AND f.archived_at IS NULL
        ORDER BY f.record_id`, [recordId]);
        const found = [];
        for (const { row } of rows) {
            const own = String(row.record_id);
            const { values } = await w.stored(type, own);
            found.push({
                recordId: own,
                name: String(values[(0, record_follows_fixture_js_1.id)('field', `${type}_name`)]),
                stage: String(values[`northstar.app:derived_state_field.machine.custom_${type}`]).split(`custom_${type}_`)[1],
            });
        }
        return found.sort((a, b) => a.name.localeCompare(b.name));
    };
    /** A quote with these phases, each at its price. */
    const quote = async (name, phases) => {
        const { recordId } = await w.add('quote', { name });
        const made = [];
        for (const [phase, price] of phases) {
            const { recordId: own } = await w.add('phase', { name: `${name} ${phase}`, price: price.replace(/\.0+$/u, '') }, { quote: recordId });
            await w.add('phase_lines', { line_number: '1', task: `${phase} task` }, { parent: own });
            made.push(own);
        }
        return { recordId, phases: made };
    };
    /** "name stage" of the jobs of these phases. */
    const jobs = async (phases) => (await Promise.all(phases.map((phase) => standing('job', phase)))).flat();
    const stages = async (phases) => (await jobs(phases)).map(({ name, stage }) => `${name} ${stage}`);
    /** So many seconds of a finished clock of the manager on this job. */
    const clock = async (jobId, seconds) => {
        const at = Date.parse('2031-06-12T15:00:00Z');
        const to = (moment) => time.admin.query('UPDATE public.time_test_clock SET instant=$1', [
            new Date(moment).toISOString(),
        ]);
        await to(at);
        const entry = (await time.clockIn(time.ana, 'custom_job', jobId));
        await to(at + seconds * 1000);
        await time.clockOut(time.ana, 'custom_job', jobId, entry.entryId, entry.revision);
        await time.admin.query('UPDATE public.time_test_clock SET instant=NULL');
    };
    return {
        ...w,
        time,
        button,
        review,
        undo,
        confirm,
        standing,
        quote,
        jobs,
        stages,
        clock,
        startJobs: (quoteId) => button('quote', quoteId, (0, start_undo_fixture_js_1.op)('quote_job_generate')),
        UNDO: start_undo_fixture_js_1.UNDO,
        act: record_follows_fixture_js_1.act,
        id: record_follows_fixture_js_1.id,
    };
}
