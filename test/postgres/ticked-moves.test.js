"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-521 (estimate 150 s)
/**
 * TICK-ACT-1, a move over ticked rows, on record types no code names: what the
 * record's own page says before the yes stands on the review as well and is part
 * of what the yes covers; a move that posts to the books says so and is done row
 * by row, one entry each; and one of all rows or none.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const tick_actions_js_1 = require("../../packages/canonical-model/src/tick-actions.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const posting_rule_fixture_js_1 = require("../helpers/posting-rule-fixture.js");
const ticked_buttons_js_1 = require("../helpers/ticked-buttons.js");
const tick_pages_js_1 = require("../helpers/tick-pages.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const id = (kind, local) => `${monthly_books_world_js_1.NS}:${kind}.custom_${local}`;
const local = (entity) => entity.split(':entity.')[1];
const move = (action, from, to) => ({
    label: action,
    from,
    to,
});
const type = (label, states, moves) => [
    {
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'declareLifecycle',
        entity: id('entity', label.toLowerCase()),
        initial: states[0],
        states: states.map((one) => ({ label: one })),
        transitions: moves,
    },
];
const SHAPES = [
    ...posting_rule_fixture_js_1.basePatches,
    posting_rule_fixture_js_1.forfeitMember,
    ...type('Flint', ['Raw', 'Ready'], [move('Prepare', 'Raw', 'Ready'), move('Spoil', 'Ready', 'Raw')]),
    ...type('Zorb', ['Dull', 'Lit', 'Gone'], [
        move('Light', 'Dull', 'Lit'),
        move('Drop', 'Lit', 'Gone'),
        move('Dim', 'Lit', 'Dull'),
    ]),
    {
        kind: 'addLink',
        entity: id('entity', 'zorb'),
        label: 'Flint',
        target: id('entity', 'flint'),
        required: false,
    },
    {
        kind: 'guardMove',
        entity: id('entity', 'zorb'),
        action: 'Light',
        requires: {
            kind: 'linkedIn',
            link: id('relation', 'zorb_flint'),
            states: ['Ready'],
            whenEmpty: 'allow',
        },
        otherwise: 'warn',
    },
];
const operation = (record, action) => id('operation', `${record}_action_${action}`);
const button = (record, label, action, together) => (0, ticked_buttons_js_1.tickedButton)((0, monthly_books_world_js_1.booksAuthored)(SHAPES), {
    list: id('surface', `${record}_list`),
    label,
    action: operation(record, action),
    together,
});
(0, node_test_1.default)('TICK-ACT-1: a move of ticked rows says what the record’s own page says, posts what a posting rule posts, or is done for all or none', { timeout: 900_000 }, async (t) => {
    const buttons = [
        button('deposit', 'Keep these', 'forfeit', 'each'),
        button('zorb', 'Light them', 'light', 'each'),
        button('zorb', 'Drop them', 'drop', 'all'),
    ];
    await (0, monthly_books_world_js_1.withMonthlyBooks)('ticked-moves', [...SHAPES, ...buttons], async (w) => {
        // Each kind of account the rule names, designated.
        for (const [code, kind] of [
            ['2350', 'other_current_liability'],
            ['4900', 'other_income'],
        ]) {
            const account = (0, node_crypto_1.randomUUID)();
            const role = `northstar.ledger:role.${kind}`;
            await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [agent_world_js_1.COMPANY, account, code, role, code]);
            await w.pool.query('INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id) VALUES ($1,$2,$3,$4,$5)', [w.tenantId, w.environmentId, agent_world_js_1.COMPANY, role, account]);
        }
        const create = async (entity, values, relations = {}, company = agent_world_js_1.COMPANY) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const made = await w.world.invoke(`${local(entity)}_create`, {
                recordId,
                ...(company && { legalEntityId: company }),
                values,
                relations,
            });
            strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
            return recordId;
        };
        const act = async (record, recordId, action) => {
            const { revision } = await w.world.read(`custom_${record}`, recordId);
            const done = await w.world.invoke(`custom_${record}_action_${action}`, {
                recordId,
                expectedRevision: revision,
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        const stage = async (record, recordId) => Object.entries((await w.world.read(`custom_${record}`, recordId)).values)
            .flatMap(([key, value]) => key.includes(':derived_state_field.') ? [String(value)] : [])[0]
            ?.split('_')
            .at(-1);
        const on = (record, label) => {
            const { tick, yes } = (0, tick_pages_js_1.tickPresses)((form) => w.visit(w.listUrl(`custom_${record}`), form), label);
            return {
                tick: async (ids) => {
                    const { status, html } = await tick(ids);
                    return { status, html, text: (0, visible_text_js_1.pageText)(html) };
                },
                yes,
            };
        };
        await t.test('a move a posting rule posts on: said to approver and presser, one entry for each row, never all in one', async () => {
            const entry = (0, tick_actions_js_1.tickedTypes)((0, monthly_books_world_js_1.booksAuthored)(SHAPES))
                .get(posting_rule_fixture_js_1.DEPOSIT)
                .entries.filter(({ kind }) => kind === 'move');
            strict_1.default.deepEqual(entry.map(({ name, effects, ticked }) => [
                name,
                effects.join(' '),
                ticked.together.join(' '),
            ]), [
                ['Forfeit', 'It posts to the books.', 'each'],
                ['Return', '', 'all each'],
                ['Restore', 'It posts to the books.', 'each'],
                ['Recheck', '', 'all each'],
            ]);
            strict_1.default.throws(() => button('deposit', 'Keep these', 'forfeit', 'all'), /can only be done row by row/u);
            const client = await create(posting_rule_fixture_js_1.CUSTOMER, { [id('field', 'client_name')]: 'Client A' }, {}, null);
            const ids = [];
            for (const name of ['D-1', 'D-2'])
                ids.push(await create(posting_rule_fixture_js_1.DEPOSIT, {
                    [(0, posting_rule_fixture_js_1.deposit)('name')]: name,
                    [(0, posting_rule_fixture_js_1.deposit)('currency')]: 'CAD',
                    [(0, posting_rule_fixture_js_1.deposit)('received_on')]: (0, monthly_books_world_js_1.today)(),
                    [(0, posting_rule_fixture_js_1.deposit)('amount')]: '100',
                    [(0, posting_rule_fixture_js_1.deposit)('kept')]: '40',
                }, { [posting_rule_fixture_js_1.DEPOSIT_CLIENT]: client }));
            const { tick, yes } = on('deposit', 'Keep these');
            const before = await w.entries();
            const read = await tick(ids);
            strict_1.default.equal(read.status, 200, read.text.slice(0, 900));
            strict_1.default.match(read.text, /Forfeit\. It posts to the books\./u);
            strict_1.default.equal(await w.entries(), before, 'reading it posted');
            const done = await w.visit(w.listUrl('custom_deposit'), yes(read));
            strict_1.default.match(done.text, /Done: 2 rows/u, done.text.slice(0, 900));
            strict_1.default.equal(await w.entries(), before + 2);
            const books = await w.books();
            strict_1.default.deepEqual([books['2350'], books['4900']], ['8000', '-8000']);
        });
        await t.test('what the owner wants looked at stands on the review; it goes away meanwhile: asked again', async () => {
            const raw = await create(id('entity', 'flint'), {
                [id('field', 'flint_name')]: 'Grey flint',
            });
            const ids = [];
            for (const [name, flint] of [
                ['Zorb 1', raw],
                ['Zorb 2', null],
            ])
                ids.push(await create(id('entity', 'zorb'), { [id('field', 'zorb_name')]: name }, flint ? { [id('relation', 'zorb_flint')]: flint } : {}));
            // The very words of the record's own page.
            const said = await w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => w.app.runtime.operationGateway.previewMoveWarnings(view, operation('zorb', 'light'), ids[0], agent_world_js_1.COMPANY));
            strict_1.default.equal(said.length, 1);
            const { tick, yes } = on('zorb', 'Light them');
            const read = await tick(ids);
            strict_1.default.ok(read.text.includes(said[0]), `the review leaves out “${said[0]}”: ${read.text.slice(0, 900)}`);
            strict_1.default.match(read.text, /Look at 1 row first/u);
            strict_1.default.match(read.text, /You can still confirm/u);
            await act('flint', raw, 'prepare');
            const late = await w.visit(w.listUrl('custom_zorb'), yes(read));
            strict_1.default.match(late.text, /Zorb 2/u);
            strict_1.default.match(late.text, /changed since you read it/u);
            strict_1.default.deepEqual([await stage('zorb', ids[0]), await stage('zorb', ids[1])], ['dull', 'lit'], 'a row was moved under another warning than the one that was read');
            // Read again, without the warning, and then done.
            const again = await w.visit(w.listUrl('custom_zorb'), yes(late));
            strict_1.default.match(again.text, /Done: 1 row/u, again.text.slice(0, 900));
            strict_1.default.equal(await stage('zorb', ids[0]), 'lit');
        });
        await t.test('all or none: one that cannot go keeps the other where it is', async () => {
            const ids = [];
            for (const name of ['Zorb 3', 'Zorb 4', 'Zorb 5'])
                ids.push(await create(id('entity', 'zorb'), {
                    [id('field', 'zorb_name')]: name,
                }));
            await act('zorb', ids[0], 'light');
            await act('zorb', ids[1], 'light');
            const { tick, yes } = on('zorb', 'Drop them');
            const refused = await tick(ids);
            strict_1.default.equal(refused.status, 422, refused.text.slice(0, 900));
            strict_1.default.match(refused.text, /Zorb 5/u);
            strict_1.default.equal(await stage('zorb', ids[0]), 'lit');
            const read = await tick(ids.slice(0, 2));
            const done = await w.visit(w.listUrl('custom_zorb'), yes(read));
            strict_1.default.match(done.text, /Done: 2 rows/u, done.text.slice(0, 900));
            for (const one of ids.slice(0, 2))
                strict_1.default.equal(await stage('zorb', one), 'gone');
            // The rows went away since: the same form still says what it did.
            for (const recordId of ids.slice(0, 2)) {
                const { revision } = await w.world.read('custom_zorb', recordId);
                const gone = await w.world.invoke('custom_zorb_archive', {
                    recordId,
                    expectedRevision: revision,
                });
                strict_1.default.equal(gone.outcome, 'succeeded', JSON.stringify(gone));
            }
            strict_1.default.match((await w.visit(w.listUrl('custom_zorb'), yes(read))).text, /it was done then: 2 rows/u);
        });
    });
});
