"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-100 (estimate 552 s)
/**
 * STEPS-1 (c): an action also makes a draft or runs the person's own clock.
 * What it would draft is read before the yes, from a run that is undone; the
 * confirmation does exactly that or nothing; the same request sent twice
 * drafts once; without the right to one step nothing happens; nothing is ever
 * taken from stock or issued.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const press_notes_js_1 = require("../../apps/web/src/press-notes.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const step_actions_world_js_1 = require("../helpers/step-actions-world.js");
const lines = [{ description: 'Filter', qty: '2' }];
(0, node_test_1.default)('an action also makes drafts and runs the person’s own clock', async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('step-actions', async ({ connection, pool }) => {
        const s = await (0, step_actions_world_js_1.stepActionsWorld)(connection, pool, 'step-actions');
        const { w } = s;
        const job = async (name, qty = '2') => (await w.order(name, [{ ...lines[0], qty, item: w.item }])).recordId;
        const visit = async (name, recordId) => (await w.world.create('custom_visit', { name }, { job: recordId }))
            .recordId;
        try {
            await t.test('S1: the review shows both drafts and leaves nothing; one yes makes the slip and the follow-up, and the same request again makes none', async () => {
                const id = await job('S1');
                const before = await w.onHand();
                const shown = await s.page('custom_repair_order', step_actions_world_js_1.PARTS_USED, id);
                strict_1.default.equal(shown.statusCode, 200, shown.html);
                strict_1.default.match(shown.html, /2\. This will also prepare a slip for everything still to be taken for this repair order/u);
                strict_1.default.match(shown.html, /1\. This will also make a Follow up from this repair order/u);
                strict_1.default.match(shown.html, /data-step-draft="[^"]*stock_slip"/u);
                strict_1.default.match(shown.html, />2(?:\.0+)?</u);
                strict_1.default.deepEqual(await w.slips(id), [], 'the review made a slip');
                strict_1.default.deepEqual(await s.followUps(id), []);
                strict_1.default.equal(await s.stateOf('custom_repair_order', id), 'open');
                const prepared = await s.review(step_actions_world_js_1.PARTS_USED, id);
                const key = (0, node_crypto_1.randomUUID)();
                const done = await s.confirm(step_actions_world_js_1.PARTS_USED, prepared, key);
                strict_1.default.equal(done.outcome, 'done', JSON.stringify(done));
                strict_1.default.equal(await s.stateOf('custom_repair_order', id), 'parts_used');
                const slips = await w.slips(id);
                strict_1.default.deepEqual(slips.map(({ state }) => state), [line_stock_world_js_1.STATE.ready], 'the slip waits for a person');
                strict_1.default.deepEqual((await w.slipLines(slips[0].id)).map(({ quantity }) => quantity), ['2']);
                strict_1.default.equal((await s.followUps(id)).length, 1);
                strict_1.default.equal(await w.onHand(), before, 'a step took stock');
                const notes = (0, press_notes_js_1.pressNotes)(done.result.capabilityResult).notes;
                strict_1.default.equal(notes.length, 2, JSON.stringify(notes));
                const again = await s.confirm(step_actions_world_js_1.PARTS_USED, prepared, key);
                strict_1.default.equal(again.outcome, 'done', JSON.stringify(again));
                strict_1.default.deepEqual((0, press_notes_js_1.pressNotes)(again.result.capabilityResult).notes, notes);
                strict_1.default.equal((await w.slips(id)).length, 1, 'a second slip');
                strict_1.default.equal((await s.followUps(id)).length, 1, 'a second record');
            });
            await t.test('S2: the last step refuses, so there is no slip and the job has not moved; the review says it before the yes', async () => {
                const id = await job('S2');
                const prepared = await s.review(step_actions_world_js_1.PARTS_USED, id);
                strict_1.default.ok(prepared.grant, JSON.stringify(prepared.review));
                // Somebody presses Take in the meantime: its slip waits.
                await w.take(id);
                const refused = await s.confirm(step_actions_world_js_1.PARTS_USED, prepared);
                strict_1.default.deepEqual([
                    await s.stateOf('custom_repair_order', id),
                    (await s.followUps(id)).length,
                    (await w.slips(id)).length,
                ], ['open', 0, 1], 'the action went on without its last step');
                strict_1.default.equal(refused.outcome, 'MODULE_LINKED_STEP_REFUSED:rule');
                strict_1.default.match(String(refused.why), /waiting/u);
                const told = await s.page('custom_repair_order', step_actions_world_js_1.PARTS_USED, id);
                strict_1.default.equal(told.statusCode, 422);
                strict_1.default.match(told.html, /waiting/u);
            });
            await t.test('S3: a draft that would come out another way than the person read is not made', async () => {
                const { recordId: id, lineIds } = await w.order('S3', [
                    { ...lines[0], item: w.item },
                ]);
                const prepared = await s.review(step_actions_world_js_1.PARTS_USED, id);
                const line = await w.world.read('custom_repair_order_lines', lineIds[0]);
                await w.world.invoke('custom_repair_order_lines_update', {
                    recordId: line.recordId,
                    expectedRevision: line.revision,
                    patch: {
                        'northstar.app:field.custom_repair_order_lines_qty': '5',
                    },
                });
                const answer = await s.confirm(step_actions_world_js_1.PARTS_USED, prepared);
                strict_1.default.deepEqual(await w.slips(id), [], 'the slip took what nobody was shown');
                strict_1.default.match(answer.outcome, /:stale$|REVISION_CONFLICT/u);
            });
            await t.test('S4: two people confirm the same list at once: one slip, one follow-up', async () => {
                const id = await job('S4');
                const [a, b] = await Promise.all([
                    s.review(step_actions_world_js_1.PARTS_USED, id),
                    s.review(step_actions_world_js_1.PARTS_USED, id),
                ]);
                const answers = await Promise.all([
                    s.confirm(step_actions_world_js_1.PARTS_USED, a),
                    s.confirm(step_actions_world_js_1.PARTS_USED, b),
                ]);
                strict_1.default.equal(answers.filter(({ outcome }) => outcome === 'done').length, 1, JSON.stringify(answers.map(({ outcome }) => outcome)));
                strict_1.default.equal((await w.slips(id)).length, 1);
                strict_1.default.equal((await s.followUps(id)).length, 1);
            });
            await t.test('S5: starting the visit clocks the person in on its job, ending it clocks them out; clocked in elsewhere stops the visit in words', async () => {
                const [first, second] = [await job('S5a'), await job('S5b')];
                const one = await visit('V1', first);
                const two = await visit('V2', second);
                const start = await s.page('custom_visit', step_actions_world_js_1.START, one);
                strict_1.default.equal(start.statusCode, 200, start.html);
                strict_1.default.match(start.html, /This will also clock you in on Repair order S5a when you confirm\./u);
                strict_1.default.ok((await start.confirm()).statusCode < 400);
                strict_1.default.deepEqual(await s.openClocks(), [first]);
                const elsewhere = await s.page('custom_visit', step_actions_world_js_1.START, two);
                strict_1.default.equal(elsewhere.statusCode, 422, elsewhere.html);
                strict_1.default.match(elsewhere.html, /clocked in to/u);
                strict_1.default.equal(await s.stateOf('custom_visit', two), 'planned');
                const end = await s.page('custom_visit', step_actions_world_js_1.END, one);
                strict_1.default.match(end.html, /This will also clock you out of Repair order S5a, where you are clocked in since .* without a note\./u);
                strict_1.default.deepEqual(await s.openClocks(), [first]);
                const ended = await end.confirm();
                strict_1.default.ok(ended.statusCode < 400, ended.html);
                strict_1.default.deepEqual(await s.openClocks(), []);
                strict_1.default.equal(await s.stateOf('custom_visit', one), 'ended');
            });
            await t.test('S6: finishing the order bills its lines onto one draft; the amounts are read first, and nothing is issued', async () => {
                const id = await s.workOrder('S6', ['120', '30.5']);
                const shown = await s.page('custom_work_order', step_actions_world_js_1.FINISH, id);
                strict_1.default.equal(shown.statusCode, 200, shown.html);
                strict_1.default.match(shown.html, /This will also bill the lines of this work order onto a draft Invoice \(Bill work order\)\. The draft is not issued\./u);
                strict_1.default.match(shown.html, /120\.00/u);
                strict_1.default.match(shown.html, /30\.50/u);
                strict_1.default.deepEqual(await s.billed('S6'), [], 'the review drafted a bill');
                const prepared = await s.review(step_actions_world_js_1.FINISH, id);
                const key = (0, node_crypto_1.randomUUID)();
                for (const time of ['first', 'second'])
                    strict_1.default.equal((await s.confirm(step_actions_world_js_1.FINISH, prepared, key)).outcome, 'done', time);
                strict_1.default.deepEqual(await s.billed('S6'), [
                    {
                        amount: '120',
                        part: 'S6 1',
                        state: 'northstar.app:state.custom_invoice_draft',
                    },
                    {
                        amount: '30.5',
                        part: 'S6 2',
                        state: 'northstar.app:state.custom_invoice_draft',
                    },
                ]);
            });
            await t.test('S8: the same request sent twice makes one record, where the button would make one at each press', async () => {
                const id = await job('S8');
                const used = await s.confirm(step_actions_world_js_1.PARTS_USED, await s.review(step_actions_world_js_1.PARTS_USED, id));
                strict_1.default.equal(used.outcome, 'done', JSON.stringify(used));
                const [slip] = await w.slips(id);
                await w.post(await w.review(slip.id));
                const prepared = await s.review(step_actions_world_js_1.DONE, id);
                const key = (0, node_crypto_1.randomUUID)();
                const answers = [
                    await s.confirm(step_actions_world_js_1.DONE, prepared, key),
                    await s.confirm(step_actions_world_js_1.DONE, prepared, key),
                ];
                strict_1.default.equal((await s.followUps(id)).length, 2, 'one request made two records');
                strict_1.default.deepEqual(answers.map(({ outcome }) => outcome), ['done', 'done']);
            });
            await t.test('S10: the same buttons pressed by themselves work on a record that shows its hours, and read them back', async () => {
                const press = async (type, id, action) => {
                    const done = await w.world.invoke(`${type}_${action}`, {
                        recordId: id,
                        expectedRevision: (await w.world.read(type, id)).revision,
                    });
                    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                    const back = done.readBack;
                    strict_1.default.deepEqual([
                        back.values[`northstar.app:field.${type}_own_hours`],
                        back.withheldFieldIds,
                    ], ['0.00', undefined], 'a button pressed by itself hides the hours of its record');
                };
                const id = await job('S10');
                await press('custom_repair_order', id, 'follow_up_generate');
                strict_1.default.equal((await s.followUps(id)).length, 1);
                const order = await s.workOrder('S10', ['10']);
                await press('custom_work_order', order, 'invoice_generate');
                strict_1.default.equal((await s.billed('S10')).length, 1);
            });
            await t.test('S9: by clicking: the person presses Parts used, reads both drafts and confirms once', async () => {
                const id = await job('S9');
                const { o, close: shut } = await (0, happened_world_js_1.clicksOn)(w.app.baseUrl);
                try {
                    await o.home();
                    await o.sidebar('Repair order');
                    await o.open('S9');
                    await o.press('Parts used');
                    const read = await o.text();
                    strict_1.default.match(read, /1\. This will also make a Follow up/u);
                    strict_1.default.match(read, /2\. This will also prepare a slip/u);
                    strict_1.default.match(read, /All of it is done together, or none of it\./u);
                    strict_1.default.deepEqual(await w.slips(id), []);
                    await o.press('Confirm Parts used');
                    const done = await o.text();
                    strict_1.default.match(done, /Parts used complete\./u);
                    strict_1.default.match(done, /“Make follow up” was done with it\./u);
                    strict_1.default.equal((await w.slips(id)).length, 1);
                    strict_1.default.equal((await s.followUps(id)).length, 1);
                    o.assertClean('while the list runs');
                }
                catch (error) {
                    error.message +=
                        '\n' + o.trace().slice(-8).join('\n') + '\n' + (await o.text());
                    throw error;
                }
                finally {
                    await shut();
                }
            });
            await t.test('S7: without the right to one step nothing happens, and the review says so', async () => {
                const id = await job('S7');
                const prepared = await s.review(step_actions_world_js_1.PARTS_USED, id);
                strict_1.default.ok(prepared.grant);
                await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=now()
                WHERE permission_id LIKE '%repair_order_follow_up_generate' AND revoked_at IS NULL`);
                const answer = await s.confirm(step_actions_world_js_1.PARTS_USED, prepared);
                strict_1.default.deepEqual([
                    await s.stateOf('custom_repair_order', id),
                    (await w.slips(id)).length,
                ], ['open', 0], 'the action went on without the right to one step');
                strict_1.default.equal(answer.outcome, 'MODULE_LINKED_STEP_REFUSED:permission');
                const again = await s.review(step_actions_world_js_1.PARTS_USED, id);
                strict_1.default.equal(again.grant, undefined);
                strict_1.default.equal(again.review.actionLines?.[0]?.outcome, 'permission');
            });
            const { rows } = await pool.query('SELECT pg_database_size(current_database())::text AS size');
            t.diagnostic('database bytes at the end: ' + rows[0].size);
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
