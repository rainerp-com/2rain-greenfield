"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.linesMoveWorld = void 0;
/** LINES-MOVE-1: the two trades of the fixture, pressed as the page presses:
 * what can be moved, what a choice would do, and the yes to exactly that. */
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const lines_move_fixture_js_1 = require("./lines-move-fixture.js");
const record_follows_fixture_js_1 = require("./record-follows-fixture.js");
const record_follows_world_js_1 = require("./record-follows-world.js");
const time_clock_world_js_1 = require("./time-clock-world.js");
const linesMoveWorld = (run, slug = 'lines-move', release = (0, lines_move_fixture_js_1.linesMoveRelease)()) => (0, record_follows_world_js_1.followsWorld)(async (w) => {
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
}, slug, release);
exports.linesMoveWorld = linesMoveWorld;
async function worldOf(w, time) {
    await time.link(time.ana);
    const gateway = w.app.runtime.operationGateway;
    const mediation = w.app.runtime.operationMediation;
    const answers = ({ lines, into, name }) => ({
        lines: lines.join(','),
        into,
        ...(name !== undefined && { name }),
    });
    /** What the page shows: before a choice what there is, after it what it does. */
    const review = async (recordId, choice, options = {}) => {
        const { type = lines_move_fixture_js_1.WO, operationId = lines_move_fixture_js_1.MOVE, actor = 'manager' } = options;
        const { revision } = await w.stored(type, recordId);
        return w.as(actor, (view) => gateway.previewTaskStep(view, operationId, {
            recordId,
            expectedRevision: revision,
            company: agent_world_js_1.COMPANY,
            ...(choice && { answers: answers(choice) }),
        }));
    };
    const offer = async (recordId, options = {}) => {
        const shown = await review(recordId, undefined, options);
        if (shown?.kind !== 'refused' || !shown.lineMove)
            throw new Error(JSON.stringify(shown));
        return shown.lineMove;
    };
    /** The yes alone, to what was read before; a refusal is its sentence. */
    const confirm = async (recordId, choice, options = {}) => {
        const { type = lines_move_fixture_js_1.WO, operationId = lines_move_fixture_js_1.MOVE } = options;
        const input = {
            recordId,
            expectedRevision: options.revision ?? (await w.stored(type, recordId)).revision,
            arguments: answers(choice),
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
            : JSON.stringify(done), (error) => process.env.MOVE_DEBUG
            ? `${error.message} | ${String(error.cause?.stack ?? error.stack)}`
            : (error.cause?.message ?? error.message));
    };
    /** Read, then yes. */
    const moveLines = async (recordId, choice, options = {}) => {
        const shown = await review(recordId, choice, options);
        if (shown?.kind !== 'preview')
            return shown?.message ?? 'nothing shown';
        return confirm(recordId, choice, {
            ...options,
            read: String(shown.carries?.read),
        });
    };
    const rows = async (type, recordId) => {
        const { rows: found } = await w.admin.query(`SELECT to_jsonb(f) AS row FROM north_star_module."${w.tableOf(type)}" f
        WHERE to_jsonb(f)::text LIKE '%' || $1 || '%' AND f.archived_at IS NULL
          AND f.record_id <> $1::uuid
        ORDER BY f.record_id`, [recordId]);
        return Promise.all(found.map(async ({ row }) => ({
            recordId: String(row.record_id),
            values: (await w.stored(type, String(row.record_id))).values,
        })));
    };
    let customers = 0;
    const customer = async (name) => (await w.press('northstar.app:operation.party_create', {
        recordId: (0, node_crypto_1.randomUUID)(),
        values: {
            'northstar.app:field.party_number': `C-${String((customers += 1))}`,
            'northstar.app:field.party_name': name,
        },
        relations: {},
    })).recordId;
    const field = (type, name) => (0, record_follows_fixture_js_1.id)('field', `${type}_${name}`);
    /** "4 Weld" of the tasks of a work order, in the order of their numbers. */
    const tasks = async (recordId) => (await rows(lines_move_fixture_js_1.TASK, recordId))
        .map(({ values }) => ({
        n: Number(values[field(lines_move_fixture_js_1.TASK, 'line_number')]),
        what: String(values[field(lines_move_fixture_js_1.TASK, 'task')]),
    }))
        .sort((a, b) => a.n - b.n)
        .map(({ n, what }) => `${String(n)} ${what}`);
    const parts = async (recordId) => (await rows(lines_move_fixture_js_1.PARTS, recordId))
        .map(({ values }) => String(values[field(lines_move_fixture_js_1.PARTS, 'part')]))
        .sort();
    /** What the tasks of a work order cost together, as its page shows it. */
    const cost = async (recordId) => String((await w.stored(lines_move_fixture_js_1.WO, recordId)).values[(0, record_follows_fixture_js_1.id)('field', `${lines_move_fixture_js_1.WO}_cost_together`)]);
    /** A work order with tasks: [text, hours, cost]. */
    const order = async (name, list, links = {}) => {
        const { recordId } = await w.add(lines_move_fixture_js_1.WO, { name }, links);
        const ids = [];
        for (const [index, [task, hours, amount]] of list.entries())
            ids.push((await w.add(lines_move_fixture_js_1.TASK, {
                line_number: String(index + 1),
                task,
                hours,
                cost: amount.replace(/\.?0+$/u, ''),
            }, { parent: recordId })).recordId);
        return { recordId, tasks: ids };
    };
    const part = async (orderId, n, what, task) => (await w.add(lines_move_fixture_js_1.PARTS, { line_number: String(n), part: what, needed: '2' }, { parent: orderId, task })).recordId;
    const clockIn = async (taskId) => {
        const { entryId, revision } = (await time.clockIn(time.ana, `custom_${lines_move_fixture_js_1.TASK}`, taskId));
        return { entryId, revision };
    };
    const clockOut = (taskId, { entryId, revision }) => time.clockOut(time.ana, `custom_${lines_move_fixture_js_1.TASK}`, taskId, entryId, revision);
    return {
        ...w,
        company: agent_world_js_1.COMPANY,
        time,
        review,
        offer,
        confirm,
        moveLines,
        clockIn,
        clockOut,
        customer,
        rows,
        tasks,
        parts,
        cost,
        order,
        part,
    };
}
