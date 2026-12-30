"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-616 (estimate 200 s)
/**
 * PARTS-BY-SECTION-1 on PostgreSQL: the button that puts a saved line on another
 * section. A9 of LINK-SET-LATER is lifted for this one link: only the page of
 * the work order carries the action, a person reads both sections, the day and
 * the cost and says yes, and what was read is read again under the locks.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const parts_by_section_js_1 = require("../helpers/parts-by-section.js");
const proof2_make_build_js_1 = require("../helpers/proof2-make-build.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const proof2_make_world_js_1 = require("../helpers/proof2-make-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const MANAGER = { cookie: 'northstar-demo-actor=manager' };
(0, node_test_1.default)('a saved line goes to another section by one button and one yes', (t) => (0, proof2_make_open_js_1.withMakeWorld)('parts-by-section-button', parts_by_section_js_1.SECTION_STEPS, async (company) => {
    const w = await (0, proof2_make_world_js_1.workshop)(company);
    await w.enableAll();
    const s = (0, parts_by_section_js_1.sectionWorld)(w);
    const bracket = await w.item('BRACKET');
    const bought = await (await w.buy([[bracket, '10', '7.25']])).receive();
    const p = await s.project('Stairs');
    const frame = await s.section('Frame', p);
    const gate = await s.section('Gate', p);
    const rail = await s.section('Rail', await s.project('Fence'));
    const job = await w.job('W-1', [], {}, { project: p }, false);
    const first = await s.line(job.id, 1, bracket, '3', frame);
    await s.line(job.id, 2, bracket, '1', gate);
    await w.move(proof2_make_build_js_1.JOB, job.id, 'open');
    await w.take(job.id);
    const { runtime, baseUrl } = w.app;
    const stands = async (on) => strict_1.default.equal(await s.sectionOf(first), on);
    const preview = async (to) => {
        const seen = await s.lookAt(first, to);
        strict_1.default.ok(seen.kind === 'preview', JSON.stringify(seen));
        return seen.confirmation;
    };
    /** A work order of its own with one line for the frame. */
    const alone = async (name) => {
        const { id } = await w.job(name, [], {}, { project: p }, false);
        return { id, line: await s.line(id, 1, bracket, '1', frame) };
    };
    await t.test('no other door carries it, a valid yes included', async () => {
        const { line } = await alone('W-0');
        const input = {
            recordId: line,
            expectedRevision: await w.revision(proof2_make_build_js_1.PART, line),
            target: gate,
        };
        const operationId = `${proof_world_js_1.N}operation.${proof2_make_build_js_1.PART}_for_section_set`;
        for (const channel of ['UI', 'API', 'AGENT'])
            strict_1.default.match(await (0, proof2_make_world_js_1.refused)(runtime.entry.run({ headers: MANAGER }, (view) => runtime.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                confirmationGrant: runtime.operationMediation.issueConfirmationGrant(view, operationId, input),
            }, runtime.operationMediation.issueInvocation(view, channel, agent_world_js_1.COMPANY)))), /only from the page of its record/u);
        strict_1.default.equal(await s.sectionOf(line), frame);
    });
    await t.test('a work order that changes after the last look moves nothing', async () => {
        const { id, line } = await alone('W-00');
        const seen = await s.lookAt(line, gate);
        strict_1.default.ok(seen.kind === 'preview', JSON.stringify(seen));
        const table = await s.scoped(async (db, release) => {
            const { rows } = await db.query('SELECT host_tab FROM north_star_internal.line_cost_rules($1)', [release]);
            return rows[0].host_tab;
        });
        const other = await w.pool.connect();
        try {
            await other.query('BEGIN');
            const { rows } = await other.query('SELECT pg_backend_pid() AS pid');
            await other.query(`UPDATE north_star_module."${table}" SET revision=revision+1 WHERE record_id=$1`, [id]);
            // The last look still reads the work order as it was; the write waits.
            const answer = s.agree(line, gate, seen.confirmation);
            for (let turn = 0;; turn += 1) {
                const { rows: waiting } = await w.pool.query('SELECT FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))', [rows[0].pid]);
                if (waiting.length)
                    break;
                strict_1.default.ok(turn < 200, 'the move never waited for its work order');
                await new Promise((done) => setTimeout(done, 50));
            }
            await other.query('COMMIT');
            strict_1.default.deepEqual(await answer, {
                kind: 'refused',
                reason: 'changed',
            });
        }
        finally {
            await other.query('ROLLBACK');
            other.release();
        }
        strict_1.default.equal(await s.sectionOf(line), frame);
    });
    await t.test('only sections of the same job are offered, and no other is taken', async () => {
        const seen = await s.lookAt(first, null);
        strict_1.default.ok(seen.kind === 'choose', JSON.stringify(seen));
        strict_1.default.deepEqual(seen.choices.map((one) => one.label), ['Sections Gate']);
        strict_1.default.deepEqual(await s.agree(first, rail, await preview(gate)), {
            kind: 'refused',
            reason: 'otherRecord',
        });
        // The yes to one section is no yes to another one.
        const other = await s.section('Post', p);
        strict_1.default.deepEqual(await s.agree(first, other, await preview(gate)), {
            kind: 'refused',
            reason: 'changed',
        });
        await stands(frame);
    });
    await t.test('a cost that came since, or a changed work order, is looked at again', async () => {
        const costed = await preview(gate);
        await s.addCost(await w.outside(null, '1'), '1', bought);
        strict_1.default.deepEqual(await s.agree(first, gate, costed), {
            kind: 'refused',
            reason: 'changed',
        });
        const before = await preview(gate);
        await w.edit(proof2_make_build_js_1.JOB, job.id, { name: 'W-1b' });
        strict_1.default.deepEqual(await s.agree(first, gate, before), {
            kind: 'refused',
            reason: 'changed',
        });
        await stands(frame);
    });
    await t.test('the button, the page and the yes, as a person presses them', async () => {
        const { open, post, review: reviewed } = (0, engine_press_js_1.engineHttp)(baseUrl, MANAGER);
        const record = await (await fetch(w.urlOf(proof2_make_build_js_1.JOB, job.id), { headers: MANAGER })).text();
        // The button stands beside the line, under the name the design has.
        const [, path, actionId, label] = [
            ...record.matchAll(/<form method="post" class="step-button" action="([^"]+)"><input type="hidden" name="stepButton" value="([^"]+)"><button[^>]*>([^<]+)</gu),
        ].find((m) => m[1].includes(first));
        strict_1.default.equal(label, 'Change “For section”');
        const line = path.replaceAll('&amp;', '&');
        const choose = await open(line, actionId);
        strict_1.default.match((0, proof_world_js_1.words)(choose.html), /Counts for Sections Frame/u);
        strict_1.default.match(choose.html, />Sections Gate<\/option>/u);
        const review = await reviewed(line, actionId, { to: gate });
        strict_1.default.match((0, proof_world_js_1.words)(review.html), /Counts for Sections Frame Sections Gate.*CAD 22\.05, what its parts have cost so far, leaves Sections Frame and comes to Sections Gate\. It counts from \d+ \w+ \d{4}\. The months before stay/u);
        const form = (0, engine_press_js_1.engineForm)(review.html, 'review');
        strict_1.default.equal((await post(line, form, 'https://elsewhere.example')).status, 400);
        await stands(frame);
        // Pressed twice at the same moment: it moves once, and both answers say
        // where the line stands now. None says that nothing was done.
        const both = await Promise.all([post(line, form), post(line, form)]);
        for (const { status, html } of both) {
            strict_1.default.equal(status, 200, (0, proof_world_js_1.words)(html));
            strict_1.default.match((0, proof_world_js_1.words)(html), /ine.* counts for Sections Gate now/u);
        }
        strict_1.default.ok(both.some(({ html }) => /Line 1 of .* counts for Sections Gate now/u.test((0, proof_world_js_1.words)(html))));
        await stands(gate);
        strict_1.default.deepEqual(await s.parts(proof2_make_build_js_1.SECTION, gate), ['29.40']);
        // The answer was lost and the same form comes again: it says what it
        // did, and nothing moves again.
        strict_1.default.match((0, proof_world_js_1.words)((await post(line, form)).html), /done already by this very form\. Nothing was done a second time\. The line counts for Sections Gate now/u);
        // Another form finds the line there.
        strict_1.default.match((0, proof_world_js_1.words)((await post(line, { ...form, stepKey: (0, node_crypto_1.randomUUID)() })).html), /stands there already/u);
        strict_1.default.deepEqual(await s.parts(proof2_make_build_js_1.SECTION, gate), ['29.40']);
    });
    await t.test('where an edit of the line is refused, so is this', async () => {
        const next = await w.job('W-2', [], {}, { project: p }, false);
        const line = await s.line(next.id, 1, bracket, '1', frame);
        await w.move(proof2_make_build_js_1.JOB, next.id, 'open');
        await w.press(`${proof2_make_build_js_1.PART}_stock_draft_take`, { recordId: next.id });
        const seen = await s.lookAt(line, gate);
        strict_1.default.ok(seen.kind === 'preview', JSON.stringify(seen));
        const waits = await s.agree(line, gate, seen.confirmation);
        strict_1.default.ok(waits.kind === 'refused', JSON.stringify(waits));
        strict_1.default.match(waits.sentence, /slip .* is waiting/u);
        await w.move(proof2_make_build_js_1.JOB, job.id, 'close');
        const closed = await s.agree(first, frame, await preview(frame));
        strict_1.default.deepEqual(closed, { kind: 'refused', reason: 'state' });
        await stands(gate);
    });
    await t.test('parts of 58.80 go from the first section to the second: 58.80 less there, 58.80 more here, the job unchanged', async () => {
        const hinge = await w.item('HINGE');
        await (await w.buy([[hinge, '10', '14.7']])).receive();
        const porch = await s.project('Porch');
        const one = await s.section('One', porch);
        const two = await s.section('Two', porch);
        const order = await w.job('W-58', [], {}, { project: porch }, false);
        const parts = await s.line(order.id, 1, hinge, '4', one);
        await w.move(proof2_make_build_js_1.JOB, order.id, 'open');
        await w.take(order.id);
        strict_1.default.deepEqual(await s.parts(proof2_make_build_js_1.SECTION, one), ['58.80']);
        const together = await s.parts(proof2_make_build_js_1.JOB, order.id);
        strict_1.default.deepEqual(together, ['58.80']);
        const seen = await s.moveLine(parts, two);
        strict_1.default.deepEqual(seen.cost, [{ currency: 'CAD', amount: '58.80' }]);
        strict_1.default.deepEqual(await s.parts(proof2_make_build_js_1.SECTION, one), [], 'nothing is left');
        strict_1.default.deepEqual(await s.parts(proof2_make_build_js_1.SECTION, two), ['58.80']);
        strict_1.default.deepEqual(await s.parts(proof2_make_build_js_1.JOB, order.id), together);
    });
    await t.test('without the right to edit the line: no button', async () => {
        const permission = `${proof_world_js_1.N}permission.${proof2_make_build_js_1.PART}_update`;
        const set = (at) => w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${at} WHERE permission_id=$1`, [permission]);
        await set('now()');
        try {
            strict_1.default.deepEqual(await s.lookAt(first, frame), {
                kind: 'refused',
                reason: 'notAllowed',
            });
        }
        finally {
            await set('NULL');
        }
        strict_1.default.equal((0, proof_world_js_1.entity)(proof2_make_build_js_1.PART), `${proof_world_js_1.N}entity.${proof2_make_build_js_1.PART}`);
    });
}));
