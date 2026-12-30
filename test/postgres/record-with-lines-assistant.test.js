"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-854 (estimate 120 s)
/**
 * LINES-AT-ONCE-1: "make this with thirty lines" is one act of the assistant.
 * One card with every line, one yes, and all of it or nothing; the type is one
 * no line of the program names.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/operations-agent/src/index.js");
const given_record_world_js_1 = require("../helpers/given-record-world.js");
/** As a model writes it: local names, a maker by its code, numbers as text. */
const kites = (count = 20) => Array.from({ length: count }, (_, i) => ({
    values: {
        description: `Kite ${String(i + 1)}`,
        pieces: String(i + 1),
        price: '10',
    },
}));
const stalls = (count = 10) => Array.from({ length: count }, (_, i) => ({
    values: { description: `Stall ${String(i + 1)}`, metres: '2.5' },
}));
const plan = (first = kites(), second = stalls()) => ({
    intents: [
        {
            operationId: 'custom_kite_festival_create',
            values: { name: 'Harbour kites' },
            lines: [
                { operationId: 'custom_kite_festival_lines_create', rows: first },
                { operationId: 'custom_kite_festival_stalls_create', rows: second },
            ],
        },
    ],
});
(0, node_test_1.default)('the assistant makes a record with its lines in one act', async (t) => {
    await (0, given_record_world_js_1.withFestival)(async (w) => {
        await w.add('custom_kite_maker', {
            name: 'Breeze Works',
            code: 'BW',
            usual_price: '11.5',
        });
        await w.counts();
        const cards = [];
        let yes = true;
        let onYes = () => Promise.resolve();
        const session = new index_js_1.OperationsAgentSession({
            runtime: w.f.app.runtime,
            personHeaders: { cookie: 'northstar-demo-actor=manager' },
            companyId: w.f.scope,
            approve: async (card) => {
                cards.push(card);
                await onYes();
                return yes;
            },
            immediateEdits: [],
        });
        const call = async (tool, input) => {
            const { content, isError } = await session.call(tool, input);
            return { said: content, isError };
        };
        await t.test('thirty lines, one card, one yes', async () => {
            const { said } = await call('erp_plan', plan());
            strict_1.default.equal(said.approval, 'approved by the person', JSON.stringify(said));
            const [step] = cards.at(-1).steps;
            strict_1.default.equal(cards.at(-1).steps.length, 1);
            strict_1.default.match(step.effect, /^new Kite festival with 20 Kites and 10 Stalls, all or nothing\. Name: Harbour kites\. Total: 2100\.00$/u);
            strict_1.default.equal(step.review.rows.length, 30);
            strict_1.default.deepEqual(step.review.columns.slice(0, 2), [
                'Line',
                'Description',
            ]);
            strict_1.default.equal(step.review.rows[29][0], 'Stalls 10');
            strict_1.default.deepEqual(await w.counts(), [0, 0, 0], 'a plan wrote something');
            const run = { planId: said.planId, executionIdempotencyKey: 'once' };
            const done = (await call('erp_execute', run)).said;
            strict_1.default.equal(done.outcome, 'executed', JSON.stringify(done));
            strict_1.default.deepEqual(done.steps[0].lines, [
                { kind: 'custom_kite_festival_lines', made: 20 },
                { kind: 'custom_kite_festival_stalls', made: 10 },
            ]);
            strict_1.default.deepEqual(await w.counts(), [1, 20, 10]);
            strict_1.default.equal((await call('erp_execute', run)).said.outcome, 'executed');
            strict_1.default.deepEqual(await w.counts(), [1, 20, 10], 'made a second time');
            const { said: read } = await call('erp_verify', {
                operationSessionId: said.planId,
            });
            strict_1.default.equal(read.verified, true, JSON.stringify(read));
        });
        await t.test('line 17 is wrong: no card, and it is named', async () => {
            const before = cards.length;
            const rows = kites();
            rows[16].relations = { maker: 'Nobody & Sons' };
            const { said } = await call('erp_plan', plan(rows));
            strict_1.default.equal(said.outcome, 'refused');
            strict_1.default.match(said.reason, /^Line 17 of Kites, Maker: No Maker called/u);
            strict_1.default.equal(cards.length, before, 'a person was asked for nothing');
            strict_1.default.deepEqual(await w.counts(), [1, 20, 10]);
        });
        await t.test('what differs is on the card; a no makes nothing', async () => {
            const rows = kites(2);
            rows[1].relations = { maker: 'BW' };
            yes = false;
            const { said } = await call('erp_plan', plan(rows, []));
            yes = true;
            strict_1.default.equal(said.approval, 'declined by the person');
            strict_1.default.ok(cards
                .at(-1)
                .reasons.includes('Line 2 of Kites, Price: 10.00 as given; your own setup says 11.50.'), JSON.stringify(cards.at(-1).reasons));
            const { isError } = await call('erp_execute', {
                planId: said.planId,
                executionIdempotencyKey: 'no',
            });
            strict_1.default.equal(isError, true);
            strict_1.default.deepEqual(await w.counts(), [1, 20, 10]);
        });
        await t.test('changed after the yes: nothing is made', async () => {
            const rows = kites(2);
            rows[1].relations = { maker: 'BW' };
            const [maker] = await w.live('northstar.app:entity.custom_kite_maker');
            onYes = async () => {
                await w.edit('custom_kite_maker', {
                    recordId: String(maker.record_id),
                    revision: Number(maker.revision),
                }, { usual_price: '12' }, 'manager');
            };
            const { said } = await call('erp_plan', plan(rows, []));
            onYes = () => Promise.resolve();
            const { said: done } = await call('erp_execute', {
                planId: said.planId,
                executionIdempotencyKey: 'late',
            });
            strict_1.default.equal(done.outcome, 'stopped', JSON.stringify(done));
            strict_1.default.match(done.steps[0].error, /^Something changed since/u);
            strict_1.default.deepEqual(await w.counts(), [1, 20, 10]);
        });
        await t.test('an AI employee asks for many, as its owner set', async () => {
            const recommended = (await w.f.pool.query('SELECT platform.ai_settings_recommended() AS s')).rows[0].s.confirmation;
            strict_1.default.equal(recommended.createUpdate, 'run');
            strict_1.default.equal(recommended.bulk, 'ask');
            const asked = [];
            const plans = async (lines, more = {}) => {
                const employee = new index_js_1.OperationsAgentSession({
                    runtime: w.f.app.runtime,
                    personHeaders: { cookie: 'northstar-demo-actor=manager' },
                    companyId: w.f.scope,
                    approve: (card) => {
                        asked.push(card);
                        return Promise.resolve(false);
                    },
                    aiEmployee: {
                        confirmation: () => Promise.resolve({ ...recommended, ...more }),
                        approvedArgument: 'approved',
                    },
                    immediateEdits: [],
                });
                const { content } = await employee.call('erp_plan', plan(kites(lines), []));
                return String(content.approval);
            };
            strict_1.default.match(await plans(30), /^declined by the person/u);
            strict_1.default.equal(asked.length, 1, 'thirty lines ran without a yes');
            // The record and ten lines are eleven records; and nine lines are ten.
            strict_1.default.match(await plans(10), /^declined by the person/u);
            strict_1.default.match(await plans(9), /^runs at once/u);
            strict_1.default.match(await plans(30, { bulk: 'run' }), /^runs at once/u);
            strict_1.default.equal(asked.length, 2);
        });
        await t.test('every price that differs is on the card', async () => {
            const rows = kites(25);
            for (const row of rows)
                row.relations = { maker: 'BW' };
            yes = false;
            const { said } = await call('erp_plan', plan(rows, []));
            yes = true;
            const differ = cards
                .at(-1)
                .reasons.filter((one) => /^Line \d+ of Kites, Price/u.test(one));
            strict_1.default.equal(differ.length, 25, JSON.stringify(cards.at(-1).reasons));
            const { warnings } = said.steps[0];
            strict_1.default.equal(warnings.length, 21);
            strict_1.default.equal(warnings[20], 'And 5 more, left out here; the person reads them all.');
        });
        await t.test('it is a plan of its own', async () => {
            const both = plan(kites(1), []);
            const { said, isError } = await call('erp_plan', {
                intents: [...both.intents, ...both.intents],
            });
            strict_1.default.equal(isError, true);
            strict_1.default.match(JSON.stringify(said), /a plan of its own/u);
        });
    });
});
