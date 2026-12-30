"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.proposalScenarios = proposalScenarios;
/**
 * CODE-FLOW-1: what happens to a proposal, one part for each way it can go.
 * `workflow-proposals.test.ts` runs them on one database.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const charge_so_far_js_1 = require("../../packages/postgres-provider/src/charge-so-far.js");
const workflow_flow_levy_js_1 = require("./workflow-flow-levy.js");
const workflow_flow_world_js_1 = require("./workflow-flow-world.js");
async function proposalScenarios(t, desk) {
    const at = (0, workflow_flow_levy_js_1.trade)(desk);
    const { pool, tenantId } = desk;
    await t.test('260 hours: yes to the move, no to the levy', async () => {
        const { outing, zibbet } = await at.back('First', '260');
        const [service] = await at.open(zibbet);
        const [levy] = await at.open(outing);
        strict_1.default.equal(service?.act, workflow_flow_levy_js_1.NEEDS_SERVICE);
        strict_1.default.equal(service.says, workflow_flow_levy_js_1.SAYS);
        strict_1.default.equal(levy?.act, workflow_flow_levy_js_1.RAISE);
        // Nothing is done by the workflow itself.
        strict_1.default.equal(await at.moves(zibbet), 0);
        strict_1.default.equal(await at.levies(outing), 0);
        const move = await (0, workflow_flow_levy_js_1.read)(desk, service.proposalId);
        strict_1.default.ok(move?.status === 'review', (0, workflow_flow_levy_js_1.J)(move));
        strict_1.default.deepEqual(move.does.changes.map(({ was, becomes }) => [was, becomes]), [[(0, workflow_flow_world_js_1.state)('zibbet_ready'), (0, workflow_flow_world_js_1.state)('zibbet_in_service')]]);
        const charge = await (0, workflow_flow_levy_js_1.read)(desk, levy.proposalId);
        strict_1.default.ok(charge?.status === 'review', (0, workflow_flow_levy_js_1.J)(charge));
        strict_1.default.equal(charge.does.makes.length, 1);
        const made = charge.does.makes[0].values;
        strict_1.default.equal(made[(0, workflow_flow_world_js_1.field)('levy_quantity')], '1.00');
        strict_1.default.equal(made[(0, workflow_flow_world_js_1.field)('levy_price')], '150.00');
        // Reading did nothing.
        strict_1.default.equal(await at.levies(outing), 0);
        const said = await (0, workflow_flow_levy_js_1.yes)(desk, service.proposalId);
        strict_1.default.ok(said?.status === 'answered' && 'now' in said, (0, workflow_flow_levy_js_1.J)(said));
        strict_1.default.equal(said.answer, 'done');
        const no = await desk.as('manager', (answers, view) => answers.no(view, levy.proposalId, 'Goodwill.'));
        strict_1.default.ok(no?.status === 'answered' && no.answer === 'declined', (0, workflow_flow_levy_js_1.J)(no));
        await desk.work();
        strict_1.default.equal(await at.moves(zibbet), 1);
        strict_1.default.equal(await at.levies(outing), 0);
        const [run] = await desk.runs(outing);
        strict_1.default.equal(run?.status, 'COMPLETED');
        const told = run.journal.at(-1).result;
        strict_1.default.deepEqual(told.tickets.map(({ ticket, answer }) => [ticket, answer]), [
            [1, 'done'],
            [2, 'declined'],
        ]);
    });
    await t.test('250 hours: nothing is proposed', async () => {
        const { outing, zibbet } = await at.back('Quiet', '250');
        strict_1.default.equal((await at.open(zibbet)).length, 0);
        strict_1.default.equal((await desk.runs(outing))[0]?.status, 'COMPLETED');
    });
    await t.test('a lost answer and two people at once: once each', async () => {
        const { outing, zibbet } = await at.back('Lost', '260');
        const [levy] = await at.open(outing);
        const review = await (0, workflow_flow_levy_js_1.read)(desk, levy.proposalId);
        strict_1.default.ok(review?.status === 'review');
        const press = (actor) => desk.as(actor, (answers, view) => answers.yes(view, levy.proposalId, review.digest));
        // The act was written, and its answer never reached the person.
        await press('manager');
        strict_1.default.equal(await at.levies(outing), 1);
        for (const actor of ['manager', 'buyer']) {
            const again = await press(actor);
            strict_1.default.ok(again?.status === 'answered', (0, workflow_flow_levy_js_1.J)(again));
            strict_1.default.equal(again.answer, 'done');
            strict_1.default.equal('now' in again, false);
            strict_1.default.ok(again.made, 'it says what was made');
        }
        strict_1.default.equal(await at.levies(outing), 1);
        const [service] = await at.open(zibbet);
        const [one, two] = await Promise.all(['manager', 'buyer'].map((actor) => (0, workflow_flow_levy_js_1.read)(desk, service.proposalId, actor)));
        strict_1.default.ok(one?.status === 'review' && two?.status === 'review');
        const both = await Promise.all([
            desk.as('manager', (answers, view) => answers.yes(view, service.proposalId, one.digest)),
            desk.as('buyer', (answers, view) => answers.yes(view, service.proposalId, two.digest)),
        ]);
        strict_1.default.deepEqual(both.map((said) => said?.status), ['answered', 'answered'], (0, workflow_flow_levy_js_1.J)(both));
        strict_1.default.equal(both.filter((said) => said && 'now' in said).length, 1);
        strict_1.default.equal(await at.moves(zibbet), 1);
        await desk.work();
        strict_1.default.equal((await desk.runs(outing))[0]?.status, 'COMPLETED');
    });
    await t.test('a yes on day two is told as a yes on day four', async () => {
        const { outing } = await at.back('Late worker', '260');
        const [levy] = await at.open(outing);
        await (0, workflow_flow_levy_js_1.yes)(desk, levy.proposalId);
        desk.later(4 * workflow_flow_levy_js_1.DAY);
        await desk.work();
        const [run] = await desk.runs(outing);
        const first = run.journal.find(({ call }) => call.kind === 'waitFor')
            .result;
        strict_1.default.equal(first.branch, 2);
        strict_1.default.deepEqual(first.tickets.map(({ answer }) => answer), ['open', 'done']);
        strict_1.default.equal(await at.levies(outing), 1);
    });
    await t.test('nobody answers for three days: taken back', async () => {
        const { outing } = await at.back('Nobody', '260');
        const [levy] = await at.open(outing);
        const review = await (0, workflow_flow_levy_js_1.read)(desk, levy.proposalId);
        strict_1.default.ok(review?.status === 'review');
        desk.later(3 * workflow_flow_levy_js_1.DAY + 1_000);
        await desk.work();
        strict_1.default.equal((await desk.runs(outing))[0]?.status, 'COMPLETED');
        const late = await desk.as('manager', (answers, view) => answers.yes(view, levy.proposalId, review.digest));
        strict_1.default.ok(late?.status === 'answered' && late.answer === 'withdrawn', (0, workflow_flow_levy_js_1.J)(late));
        strict_1.default.equal(await at.levies(outing), 0);
    });
    await t.test('the hours were put right: said first, old yes refused', async () => {
        const { outing } = await at.back('Put right', '260');
        const [levy] = await at.open(outing);
        const before = await (0, workflow_flow_levy_js_1.read)(desk, levy.proposalId);
        strict_1.default.ok(before?.status === 'review' && before.moved.length === 0);
        await desk.world.invoke('custom_outing_update', {
            recordId: outing,
            expectedRevision: (await desk.world.read('custom_outing', outing))
                .revision,
            patch: { [(0, workflow_flow_world_js_1.field)('outing_hours_used')]: '206' },
        });
        const old = await desk.as('manager', (answers, view) => answers.yes(view, levy.proposalId, before.digest));
        strict_1.default.equal(old?.status, 'changed', (0, workflow_flow_levy_js_1.J)(old));
        strict_1.default.equal(await at.levies(outing), 0);
        const now = await (0, workflow_flow_levy_js_1.read)(desk, levy.proposalId);
        strict_1.default.ok(now?.status === 'review');
        strict_1.default.deepEqual(now.moved.map(({ record, changes }) => [
            record.recordId,
            changes.map(({ fieldId, was, becomes }) => [fieldId, was, becomes]),
        ]), [[outing, [[(0, workflow_flow_world_js_1.field)('outing_hours_used'), '260.00', '206.00']]]]);
        await desk.as('manager', (answers, view) => answers.no(view, levy.proposalId, 'The hours were wrong.'));
    });
    await t.test('the act refuses in its own words, and stays open', async () => {
        const { zibbet } = await at.back('Moved by hand', '260');
        const [service] = await at.open(zibbet);
        const review = await (0, workflow_flow_levy_js_1.read)(desk, service.proposalId);
        strict_1.default.ok(review?.status === 'review');
        await desk.world.invoke('custom_zibbet_action_needs_service', {
            recordId: zibbet,
            expectedRevision: 1,
        });
        strict_1.default.equal((await (0, workflow_flow_levy_js_1.read)(desk, service.proposalId))?.status, 'refused');
        const said = await desk.as('manager', (answers, view) => answers.yes(view, service.proposalId, review.digest));
        strict_1.default.equal(said?.status, 'refused', (0, workflow_flow_levy_js_1.J)(said));
        strict_1.default.equal(await at.moves(zibbet), 1);
        strict_1.default.equal((await at.open(zibbet)).length, 1);
    });
    await t.test('stopped: no further step, and what was done stays', async () => {
        const { outing, zibbet } = await at.back('Stopped', '260');
        const [service] = await at.open(zibbet);
        const [levy] = await at.open(outing);
        await (0, workflow_flow_levy_js_1.yes)(desk, service.proposalId);
        const review = await (0, workflow_flow_levy_js_1.read)(desk, levy.proposalId);
        strict_1.default.ok(review?.status === 'review');
        const [run] = await desk.runs(outing);
        // Only who may retry or cancel a run may stop it.
        strict_1.default.equal(await desk.as('buyer', (answers, view) => answers.stop(view, run.run_id)), false);
        strict_1.default.equal(await desk.stopAsApprover(run.run_id), true);
        const late = await desk.as('manager', (answers, view) => answers.yes(view, levy.proposalId, review.digest));
        strict_1.default.ok(late?.status === 'answered' && late.answer === 'lapsed', (0, workflow_flow_levy_js_1.J)(late));
        await desk.work();
        strict_1.default.equal((await desk.runs(outing))[0]?.status, 'CANCELLED');
        strict_1.default.equal(await at.moves(zibbet), 1);
        strict_1.default.equal(await at.levies(outing), 0);
    });
    await t.test('the database refuses an empty yes, a robot and the worker', async () => {
        const { outing } = await at.back('Forged', '260');
        const [levy] = await at.open(outing);
        const digest = (await pool.query('SELECT plan_digest AS d FROM platform.workflow_proposals WHERE proposal_id=$1', [levy.proposalId])).rows[0].d;
        const take = 'SELECT answer FROM platform.workflow_take_proposal($1,$2)';
        await strict_1.default.rejects(desk.asDatabase('manager', (client) => client.query(take, [levy.proposalId, digest])), /workflow\.nothingDone/u);
        const robot = await desk.asDatabase('robot', (client) => client.query(take, [levy.proposalId, digest]));
        strict_1.default.equal(robot.rows[0].answer, 'refused');
        // The worker's login cannot answer, nor mark anything done.
        for (const text of [
            `SELECT platform.workflow_take_proposal('${levy.proposalId}','${digest}')`,
            `SELECT platform.workflow_decline_proposal('${levy.proposalId}','${digest}','')`,
            `UPDATE platform.workflow_proposals SET status='done'`,
        ])
            await strict_1.default.rejects(desk.worker.query(text), /permission denied/u, text);
        strict_1.default.equal((await at.open(outing)).length, 1);
    });
    await t.test('a record of another company is never proposed, whatever the worker says', async () => {
        const { outing, zibbet } = await at.back('Two companies', '260');
        const [run] = await desk.runs(outing);
        const place = await desk.as('manager', async (_, view) => {
            const { physicalTableName, legalEntity, recordIdentity } = (await (0, charge_so_far_js_1.storageOf)(desk.runtimePool, view)).entities.find(({ entityId }) => entityId === (0, workflow_flow_world_js_1.entity)('zibbet'));
            return {
                table: `north_star_module."${physicalTableName}"`,
                company: `"${legalEntity.column}"`,
                id: `"${recordIdentity.column}"`,
            };
        });
        /** The worker asks, in the run's own name, for an act on this zibbet. */
        const proposed = async (elsewhere) => {
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query("SET LOCAL session_replication_role='replica'");
                if (elsewhere)
                    await client.query(`UPDATE ${place.table} SET ${place.company}=gen_random_uuid() WHERE ${place.id}=$1`, [zibbet]);
                await client.query("UPDATE platform.workflow_runs SET status='RUNNABLE' WHERE run_id=$1", [run.run_id]);
                await client.query(`INSERT INTO platform.workflow_journal (tenant_id,environment_id,run_id,cursor,kind,canonical_bytes)
               VALUES ($1,$2,$3,40,'REQUEST',convert_to($4,'UTF8'))`, [
                    tenantId,
                    desk.environmentId,
                    run.run_id,
                    (0, workflow_flow_levy_js_1.J)({
                        kind: 'propose',
                        act: workflow_flow_levy_js_1.NEEDS_SERVICE,
                        input: { recordId: zibbet },
                        says: 'Forged.',
                    }),
                ]);
                await client.query("SET LOCAL session_replication_role='origin'");
                await client.query("SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)", [tenantId, desk.environmentId]);
                await client.query('SET LOCAL ROLE north_star_workflow_worker');
                return (await client.query("SELECT platform.workflow_open_proposal($1,40,gen_random_uuid(),$2,'[]'::jsonb) AS ok", [run.run_id, (0, workflow_flow_world_js_1.entity)('zibbet')])).rows[0].ok;
            }
            finally {
                await client.query('ROLLBACK');
                client.release();
            }
        };
        strict_1.default.equal(await proposed(false), true, 'its own company');
        strict_1.default.equal(await proposed(true), false, 'another company');
    });
}
