"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-643 (estimate 340 s)
/**
 * SELL-HOME-1, SCENARIOS-HIRE.md S31 with S29's figures: a pump is sold or
 * written off only while nothing has it and no booking waits. Every other case
 * is refused in words, whichever way it is asked, and its stock says 2 / 0 only
 * once the slip is made that the review names.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const linked_step_review_js_1 = require("../../apps/web/src/linked-step-review.js");
const index_js_1 = require("../../packages/operations-agent/src/index.js");
const charge_so_far_js_1 = require("../../packages/postgres-provider/src/charge-so-far.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const record_facts_js_1 = require("../../packages/postgres-provider/src/record-facts.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const proof_hire_stock_js_1 = require("../helpers/proof-hire-stock.js");
const proof_hire_price_js_1 = require("../helpers/proof-hire-price.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const sell_home_steps_js_1 = require("../helpers/sell-home-steps.js");
const WHY = /MODULE_TRANSITION_GUARD_REFUSED/u;
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
(0, node_test_1.default)('only a free pump is sold or written off', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('sell-home', [...sell_home_steps_js_1.SELL_STEPS, ...sell_home_steps_js_1.RULES], async (w) => {
    const alder = await w.party('Alder');
    const birk = await w.party('Birk');
    const state = (pump) => w.state(proof_hire_stock_js_1.PUMP, pump);
    const today = (0, proof_hire_price_js_1.later)(new Date().toISOString().slice(0, 10) + 'T09:00', 0);
    const day = (n, time = '09:00') => (0, proof_hire_price_js_1.later)(today, n).slice(0, 11) + time;
    const iso = (civil) => new Date((0, proof_world_js_1.at)(civil)).toISOString();
    let sets = 0;
    /** Three pumps of their own, in stock for a week: 3 / 0. */
    const three = () => (0, proof_hire_stock_js_1.stocked)(w, { code: `-S${String((sets += 1))}`, since: iso(day(-6)) });
    const outSince = async (y, pump, from = -3) => {
        await w.clock(day(-6, '10:00'));
        const one = await y.booked(alder, pump, day(from), day(3));
        await w.clock(Date.now());
        await one.out(iso(day(from)));
        return one;
    };
    const op = (action, type = proof_hire_stock_js_1.PUMP) => `${proof_world_js_1.N}operation.${type}_action_${action}`;
    const asks = (run) => w.world.runtime.entry.run(manager, (view) => run(w.world.runtime.operationGateway, view));
    /** What the review says before the yes: that it stops, or a note. */
    const stop = (action, id) => asks((gateway, view) => gateway.previewMoveStop(view, op(action), id, agent_world_js_1.COMPANY));
    const notes = async (action, id) => (await asks((gateway, view) => gateway.previewMoveWarnings(view, op(action), id, agent_world_js_1.COMPANY))).join(' ');
    const opened = async (type, run) => {
        const all = async () => (await w.world.list(`${proof_world_js_1.N}query.${type}_list`)).map((r) => r.recordId);
        const before = new Set(await all());
        await run();
        return (await all()).filter((id) => !before.has(id));
    };
    await t.test('with a customer: refused, 2 / 1 stays true', async () => {
        const y = await three();
        const one = await outSince(y, y.p1);
        for (const action of ['sell', 'scrap']) {
            const said = await (0, proof_hire_stock_js_1.refusal)(w.move(proof_hire_stock_js_1.PUMP, y.p1, action));
            strict_1.default.match(said, WHY);
            strict_1.default.match(said, /P-1-S1 is not free: Hires Hire from \S+, handed over, \d{4}-\d\d-\d\d 09:00 to \d{4}-\d\d-\d\d 09:00\. Return it, or finish or cancel that first\. Nothing was changed\./u);
            // The same sentence stands on the review, before the yes.
            strict_1.default.ok(said.includes((await stop(action, y.p1))));
            strict_1.default.equal(await state(y.p1), 'available');
        }
        // Lost with the customer: still not written off while the hire has it.
        await w.move(proof_hire_stock_js_1.PUMP, y.p1, 'report_lost');
        strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(w.move(proof_hire_stock_js_1.PUMP, y.p1, 'write_off')), WHY);
        strict_1.default.equal(await state(y.p1), 'lost');
        strict_1.default.equal(await y.pieces(), '2/1');
        // Back at the depot it goes, and then its stock by the slip: 2 / 0.
        await w.move(proof_hire_stock_js_1.PUMP, y.p1, 'found_again');
        await w.clock(Date.now());
        const [check] = await opened(proof_hire_stock_js_1.CHECK, () => one.back());
        strict_1.default.equal(await y.pieces(), '3/0');
        await w.move(proof_hire_stock_js_1.CHECK, check, 'in_order');
        await w.move(proof_hire_stock_js_1.PUMP, y.p1, 'scrap');
        strict_1.default.equal(await y.pieces(), '3/0');
        await y.writtenOff('1', y.depot);
        strict_1.default.equal(await y.pieces(), '2/0');
    });
    await t.test('in a check, and in repair: each with its reason', async () => {
        const y = await three();
        const one = await outSince(y, y.p1);
        await w.clock(Date.now());
        const [check] = await opened(proof_hire_stock_js_1.CHECK, () => one.back());
        strict_1.default.equal(await state(y.p1), 'in_check');
        strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(w.move(proof_hire_stock_js_1.PUMP, y.p1, 'sell_from_check')), /P-1-S2 is not free: Checks Hire from \S+ has it since \d{4}-\d\d-\d\d \d\d:\d\d\./u);
        strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(w.move(proof_hire_stock_js_1.PUMP, y.p1, 'scrap_from_check')), WHY);
        await w.move(proof_hire_stock_js_1.CHECK, check, 'in_order');
        const repair = await w.create(proof_hire_stock_js_1.REPAIR, { name: 'Seal' }, { pump: y.p1 });
        await w.move(proof_hire_stock_js_1.REPAIR, repair, 'take_the_pump_in');
        for (const action of ['sell_from_repair', 'scrap_from_repair'])
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(w.move(proof_hire_stock_js_1.PUMP, y.p1, action)), /P-1-S2 is not free: Repairs Seal has it since /u);
        strict_1.default.equal(await state(y.p1), 'in_repair');
        // The repair's own button writes it off, and it still has it afterwards.
        await w.move(proof_hire_stock_js_1.REPAIR, repair, 'give_up');
        strict_1.default.equal(await state(y.p1), 'written_off');
        // A check's own button lets go of what it throws away. Another record's
        // button does not take it out of that check.
        const next = await outSince(y, y.p3);
        await w.clock(Date.now());
        const [last] = await opened(proof_hire_stock_js_1.CHECK, () => next.back());
        const deal = await w.create(sell_home_steps_js_1.DEAL, { name: 'Early' }, { pump: y.p3 });
        strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(w.move(sell_home_steps_js_1.DEAL, deal, 'hand_it_over')), /refused at the review|MODULE_LINKED_STEP_REFUSED/u);
        strict_1.default.equal(await state(y.p3), 'in_check');
        await w.move(proof_hire_stock_js_1.CHECK, last, 'throw_away');
        strict_1.default.equal(await state(y.p3), 'written_off');
        // Sent to repair by hand, nothing has it: the company offers the action.
        await w.move(proof_hire_stock_js_1.PUMP, y.p2, 'send_to_repair');
        await w.move(proof_hire_stock_js_1.PUMP, y.p2, 'sell_from_repair');
        strict_1.default.equal(await state(y.p2), 'sold');
    });
    await t.test('every booking that waits is named with its day', async () => {
        const y = await three();
        const days = [2, 4, 6, 8, 10];
        const booked = [];
        for (const n of days)
            booked.push(await y.booked(n % 4 ? alder : birk, y.p1, day(n), day(n + 1)));
        const said = await (0, proof_hire_stock_js_1.refusal)(w.move(proof_hire_stock_js_1.PUMP, y.p1, 'sell'));
        for (const n of days)
            strict_1.default.ok(said.includes(`confirmed, ${day(n).replace('T', ' ')} to ${day(n + 1).replace('T', ' ')}`), said);
        // Begun and not handed over yet: it stands.
        await w.clock(day(2, '12:00'));
        for (const one of booked.slice(1))
            await one.cancel();
        strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(w.move(proof_hire_stock_js_1.PUMP, y.p1, 'sell')), WHY);
        await booked[0].cancel();
        await w.clock(Date.now());
        await w.move(proof_hire_stock_js_1.PUMP, y.p1, 'sell');
        strict_1.default.equal(await state(y.p1), 'sold');
    });
    await t.test('the review names the slip, and undo names it too', async () => {
        const y = await three();
        const sale = await notes('sell', y.p1);
        strict_1.default.equal(sale, 'P-1-S4 is also stock: 1 of Pump-S4 kept at DEPOT-S4 by its own record. “Sell” takes nothing out of stock. If no slip of any kind has taken this one out yet, make a slip of the sale. If one has, do not make a second.');
        strict_1.default.match(await notes('scrap', y.p1), /If no slip of any kind has taken this one out yet, make a stock adjustment of -1\./u);
        // The page of the action says it, before the button that confirms it.
        const review = await pressed(proof_hire_stock_js_1.PUMP, y.p1, 'sell');
        strict_1.default.ok(review.includes(sale), review);
        strict_1.default.equal(await stop('sell', y.p1), null);
        await w.move(proof_hire_stock_js_1.PUMP, y.p1, 'scrap');
        await y.writtenOff('1', y.depot);
        strict_1.default.equal(await y.pieces(), '2/0');
        // Undo: the action says which slip to reverse; both are then as before.
        strict_1.default.match(await notes('keep_it_after_all', y.p1), /“Keep it after all” changes no stock\. Only if the thing itself comes back with this, and a slip took it out, reverse that slip\./u);
        await w.move(proof_hire_stock_js_1.PUMP, y.p1, 'keep_it_after_all');
        strict_1.default.equal(await state(y.p1), 'available');
        // An action that has nothing to do with it says nothing.
        strict_1.default.equal(await notes('report_lost', y.p1), '');
    });
    await t.test('another record’s button, and the assistant', async () => {
        const y = await three();
        const one = await outSince(y, y.p1);
        const deal = await w.create(sell_home_steps_js_1.DEAL, { name: 'Deal' }, { pump: y.p1 });
        // The page prints the sentence of the linked pump's own rule.
        const refused = await w.move(sell_home_steps_js_1.DEAL, deal, 'hand_it_over').then(() => null, (error) => (0, linked_step_review_js_1.linkedStepRefusalMessage)(error));
        strict_1.default.match(String(refused), /P-1-S5 is not free: Hires /u);
        strict_1.default.deepEqual([await w.state(sell_home_steps_js_1.DEAL, deal), await state(y.p1)], ['open', 'available']);
        const blocked = await planned(op('sell'), y.p1);
        strict_1.default.match(JSON.stringify(blocked), /P-1-S5 is not free: Hires /u);
        strict_1.default.equal(await state(y.p1), 'available');
        await w.clock(Date.now());
        const [check] = await opened(proof_hire_stock_js_1.CHECK, () => one.back());
        await w.move(proof_hire_stock_js_1.CHECK, check, 'in_order');
        strict_1.default.match(JSON.stringify(await planned(op('sell'), y.p2)), /If no slip of any kind has taken this one out yet, make a slip of the sale\./u);
        strict_1.default.equal(await state(y.p2), 'sold');
        await w.move(sell_home_steps_js_1.DEAL, deal, 'hand_it_over');
        strict_1.default.equal(await state(y.p1), 'sold');
    });
    await t.test('what the pressing record has by a step is let go, its own booking never', async () => {
        const y = await three();
        const one = await outSince(y, y.p1);
        await w.clock(Date.now());
        const [check] = await opened(proof_hire_stock_js_1.CHECK, () => one.back());
        strict_1.default.ok(check);
        const two = await outSince(y, y.p2);
        const { host, port, database } = w.pool.options;
        const reader = new pg_1.default.Pool({
            host,
            port,
            database,
            user: 'north_star_runtime',
        });
        reader.on('error', () => undefined);
        try {
            /** The sentence of the rule, for a step of this record. */
            const said = (recordId, type, holder) => w.world.runtime.entry.run(manager, async (view) => {
                const storage = await (0, charge_so_far_js_1.storageOf)(reader, view);
                return (0, request_context_js_1.withTrustedRequestTransaction)(reader, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), (client) => (0, module_runtime_interpreter_js_1.withModuleRuntimeRole)(client, () => record_facts_js_1.RECORD_FACT_ANSWERS.notBooked({
                    client,
                    storage: storage,
                    given: {
                        view,
                        releaseId: view.release.releaseId,
                        principalId: view.principalId,
                        entityId: `${proof_world_js_1.N}entity.${proof_hire_stock_js_1.PUMP}`,
                        recordId,
                        company: agent_world_js_1.COMPANY,
                        subject: 'It',
                        pressing: {
                            entityId: `${proof_world_js_1.N}entity.${type}`,
                            recordId: holder,
                        },
                    },
                    condition: {
                        kind: 'notBooked',
                        nobodyHas: true,
                        otherwise: 'refuse',
                    },
                    names: {
                        type: () => 'One',
                        title: () => Promise.resolve('named'),
                        told: () => Promise.resolve(() => ({ title: 'named' })),
                        isTheirs: () => Promise.resolve(true),
                        onlyTheirs: () => false,
                        state: () => '',
                        mayRead: () => true,
                    },
                })));
            });
            strict_1.default.equal(await said(y.p1, proof_hire_stock_js_1.CHECK, check), null);
            strict_1.default.match(String((await said(y.p1, proof_hire_stock_js_1.HIRE, one.id))?.sentence), /One named has it since/u);
            strict_1.default.match(String((await said(y.p2, proof_hire_stock_js_1.HIRE, two.id))?.sentence), /One named, handed over/u);
        }
        finally {
            await reader.end();
        }
    });
    await t.test('a Hold and a sale at one moment: one of them', async () => {
        const y = await three();
        for (const pump of [y.p1, y.p2, y.p3]) {
            const hire = await y.hire(birk, day(20), day(21));
            await hire.move('agree');
            const said = await Promise.all([
                (0, proof_hire_stock_js_1.refusal)(hire.hold(pump)),
                (0, proof_hire_stock_js_1.refusal)(w.move(proof_hire_stock_js_1.PUMP, pump, 'scrap')),
            ]);
            strict_1.default.equal(said.filter((x) => x === 'done').length, 1, said.join('\n'));
        }
    });
    await t.test('who may not read the hire is not told of it', async () => {
        const y = await three();
        await outSince(y, y.p1);
        const { rowCount } = await w.pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL', [`${proof_world_js_1.N}permission.${proof_hire_stock_js_1.HIRE}_read`]);
        strict_1.default.ok(rowCount, 'the right to read hires has another name');
        const said = await (0, proof_hire_stock_js_1.refusal)(w.move(proof_hire_stock_js_1.PUMP, y.p1, 'sell'));
        strict_1.default.match(said, /P-1-S8 is not free: a record that is not shown to you has it or booked it\. Return it, or finish or cancel that first\. Nothing was changed\./u);
        strict_1.default.doesNotMatch(said, /Hire from|\d{4}-\d\d-\d\d/u);
    });
    /** The review a person reads after pressing a button of the page. */
    async function pressed(type, id, action) {
        const url = w.urlOf(type, id);
        const html = await (await fetch(url, manager)).text();
        const form = html
            .split('<form')
            .find((one) => one.includes(`value="${op(action, type)}"`))
            .split('</form>')[0];
        const answer = await fetch(url, {
            method: 'POST',
            headers: { ...manager.headers, origin: url.origin },
            body: new URLSearchParams(Object.fromEntries([
                ...form.matchAll(/<(?:input|button)[^>]*name="([^"]+)"[^>]*value="([^"]*)"/gu),
            ].map(([, name, value]) => [name, value]))),
        });
        return (0, proof_world_js_1.words)(await answer.text());
    }
    /** What the assistant shows for its yes, its plan and what it did. */
    async function planned(operationId, target) {
        const shown = [];
        const assistant = new index_js_1.OperationsAgentSession({
            immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
            runtime: w.world.runtime,
            personHeaders: manager.headers,
            companyId: agent_world_js_1.COMPANY,
            approve: (one) => {
                shown.push(one);
                return Promise.resolve(true);
            },
        });
        await assistant.call('erp_query', {
            queryId: `${proof_world_js_1.N}query.${proof_hire_stock_js_1.PUMP}_get`,
            arguments: { recordId: target },
        });
        const plan = (await assistant.call('erp_plan', { intents: [{ operationId, target }] })).content;
        const done = plan.planId
            ? (await assistant.call('erp_execute', {
                planId: String(plan.planId),
                executionIdempotencyKey: 'once',
            })).content
            : null;
        return { plan, shown, done };
    }
}));
