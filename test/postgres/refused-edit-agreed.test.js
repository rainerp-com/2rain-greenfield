"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-668 (estimate 330 s)
/**
 * SCREENS-JOIN-1: an edit that a company's own rules refuse stays the edit of
 * its record. Work that was agreed stays as it was agreed; a line stays passed
 * while its section goes by it. From the edit form and from a typed row,
 * through the form's own address, and counted afterwards. Test words only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const kept_records_fixture_js_1 = require("../helpers/kept-records-fixture.js");
const posted_form_js_1 = require("../helpers/posted-form.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
/** Priced work without lines, whose form is the ordinary one. */
const EXTRAS = 'custom_extras';
const LINES = `${kept_records_fixture_js_1.SECTIONS}_lines`;
const RESULT = (0, proof_world_js_1.field)(`${LINES}_result`);
const SETUP = [
    ...kept_records_fixture_js_1.KEPT_SETUP,
    {
        name: 'What came of a task',
        draft: () => ({
            kind: 'addField',
            entity: `${proof_world_js_1.N}entity.${LINES}`,
            field: {
                label: 'Result',
                type: 'choice',
                options: ['Waiting', 'Passed'],
            },
        }),
    },
    {
        name: 'Extras of a job',
        draft: () => ({
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addRecordType',
                    label: 'Extras',
                    companyOwnership: 'entityOwned',
                    fields: [
                        { label: 'Name', type: 'text', required: true },
                        { label: 'Amount', type: 'decimal', scale: 2, required: true },
                    ],
                },
                {
                    kind: 'addLink',
                    entity: `${proof_world_js_1.N}entity.${EXTRAS}`,
                    target: `${proof_world_js_1.N}entity.${kept_records_fixture_js_1.JOBS}`,
                    label: 'Job',
                    required: false,
                },
                {
                    kind: 'declareLifecycle',
                    entity: `${proof_world_js_1.N}entity.${EXTRAS}`,
                    initial: 'New',
                    states: [{ label: 'New' }, { label: 'Included', role: 'success' }],
                    transitions: [{ label: 'Include', from: 'New', to: 'Included' }],
                },
            ],
        }),
    },
    ...kept_records_fixture_js_1.KEPT_RULES,
    {
        name: 'Agreed extras stay',
        draft: () => ({
            ...kept_records_fixture_js_1.KEPT.while,
            entity: `${proof_world_js_1.N}entity.${EXTRAS}`,
            link: `${proof_world_js_1.N}relation.${EXTRAS}_job`,
            states: [`${proof_world_js_1.N}state.${EXTRAS}_included`],
        }),
    },
    {
        name: 'A section is included when every task of it passed',
        draft: () => ({
            kind: 'guardMove',
            entity: `${proof_world_js_1.N}entity.${kept_records_fixture_js_1.SECTIONS}`,
            action: 'Include',
            requires: {
                kind: 'linesIn',
                lines: `${proof_world_js_1.N}relation.${LINES}_parent`,
                field: RESULT,
                answers: ['Passed'],
                whenNone: 'allow',
                stays: true,
            },
        }),
    },
];
(0, node_test_1.default)('an edit of agreed work, or one a linked rule stops, comes back as the edit of its record', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('refused-edit-agreed', SETUP, async (w) => {
    const { open, send } = (0, posted_form_js_1.sender)(w.app.baseUrl, {
        cookie: 'northstar-demo-actor=manager',
    });
    const scope = (type, query) => `${encodeURIComponent(`${proof_world_js_1.N}parameter.${type}_${query}_legal_entity_scope`)}=${agent_world_js_1.COMPANY}`;
    const form = async (type, id) => (0, posted_form_js_1.formOf)(await open(`/?surface=${proof_world_js_1.N}surface.${type}_form&record=${id}&${scope(type, 'get')}`), 'surface-record-form');
    const count = async (type) => (await w.world.list(`${proof_world_js_1.N}query.${type}_list`)).length;
    await t.test('agreed work', async () => {
        const job = await w.create(kept_records_fixture_js_1.JOBS, { name: 'Gate' });
        const north = await w.create(EXTRAS, { name: 'North', amount: '10000' }, { job });
        await w.move(EXTRAS, north, 'include');
        await w.move(kept_records_fixture_js_1.JOBS, job, 'agree');
        const before = await count(EXTRAS);
        const amount = `value:${(0, proof_world_js_1.field)(`${EXTRAS}_amount`)}`;
        const row = async () => (0, posted_form_js_1.formOf)(await open(`/?surface=${proof_world_js_1.N}surface.${EXTRAS}_list&typing=${north}&${scope(EXTRAS, 'list')}`), `type-${north}`);
        for (const [where, start] of [
            ['the edit form', () => form(EXTRAS, north)],
            ['a typed row', row],
        ]) {
            const posted = await start();
            const refused = await send(posted, { [amount]: '12000' });
            const again = (0, posted_form_js_1.stillThatEdit)(refused, posted, /stays as it was agreed/u);
            strict_1.default.equal(again.values[amount], '12000', where);
            // The second save is refused as well, and makes nothing.
            (0, posted_form_js_1.stillThatEdit)(await send(again), posted, /stays as it was agreed/u);
            strict_1.default.equal(await count(EXTRAS), before, where);
        }
        const { values } = await w.world.read(EXTRAS, north);
        strict_1.default.equal(Number(values[(0, proof_world_js_1.field)(`${EXTRAS}_amount`)]), 10000);
    });
    // The form of a type with lines is the line editor, which cannot show a
    // row typed in a list: the page says it, with what was typed.
    await t.test('a typed row of a type with lines', async () => {
        const job = await w.create(kept_records_fixture_js_1.JOBS, { name: 'Fence' });
        const [agreed, free] = [
            await w.create(kept_records_fixture_js_1.SECTIONS, { name: 'East', amount: '10000' }, { job }),
            await w.create(kept_records_fixture_js_1.SECTIONS, { name: 'West', amount: '70' }),
        ];
        await w.move(kept_records_fixture_js_1.SECTIONS, agreed, 'include');
        await w.move(kept_records_fixture_js_1.JOBS, job, 'agree');
        const before = await count(kept_records_fixture_js_1.SECTIONS);
        const [name, amount] = ['name', 'amount'].map((one) => `value:${(0, proof_world_js_1.field)(`${kept_records_fixture_js_1.SECTIONS}_${one}`)}`);
        const row = async (id) => (0, posted_form_js_1.formOf)(await open(`/?surface=${proof_world_js_1.N}surface.${kept_records_fixture_js_1.SECTIONS}_list&typing=${id}&${scope(kept_records_fixture_js_1.SECTIONS, 'list')}`), `type-${id}`);
        const told = (refused, id, status, ...words) => {
            strict_1.default.equal(refused.status, status, refused.html.slice(0, 500));
            for (const one of words)
                strict_1.default.match(refused.html, one);
            const back = /href="([^"]*)">Back</u.exec(refused.html)[1];
            strict_1.default.ok(back.includes(`_list`), back);
            strict_1.default.ok(back.endsWith(`#row-${id}`), back);
        };
        told(await send(await row(agreed), { [amount]: '12000' }), agreed, 422, /stays as it was agreed/u, /<dt>Amount<\/dt><dd>12000<\/dd>/u);
        told(await send(await row(free), { [name]: '  ', [amount]: '71' }), free, 422, /Enter a value for Name\./u, /<dd>71<\/dd>/u);
        const late = await row(free);
        await w.edit(kept_records_fixture_js_1.SECTIONS, free, { amount: '80' });
        // A request that names a field outside the form gets no word of it.
        const outside = (0, proof_world_js_1.field)(`${kept_records_fixture_js_1.JOBS}_name`);
        const stale = await send(late, {
            [amount]: '72',
            rowFields: `${(0, proof_world_js_1.field)(`${kept_records_fixture_js_1.SECTIONS}_amount`)} ${outside}`,
            [`value:${outside}`]: 'Mallow',
        });
        told(stale, free, 409, /<dt>Amount<\/dt><dd>72<\/dd>/u);
        strict_1.default.doesNotMatch(stale.html, /Mallow/u);
        const held = async (id) => Number((await w.world.read(kept_records_fixture_js_1.SECTIONS, id)).values[(0, proof_world_js_1.field)(`${kept_records_fixture_js_1.SECTIONS}_amount`)]);
        strict_1.default.equal(await held(agreed), 10000);
        strict_1.default.equal(await held(free), 80);
        strict_1.default.equal(await count(kept_records_fixture_js_1.SECTIONS), before);
    });
    await t.test('a rule of a linked record', async () => {
        const section = await w.create(kept_records_fixture_js_1.SECTIONS, {
            name: 'South',
            amount: '5',
        });
        const line = await w.create(LINES, { line_number: '1', task: 'Weld' }, { parent: section });
        const result = `value:${RESULT}`;
        const passing = await form(LINES, line);
        const passed = await send(passing, { [result]: 'Passed' });
        strict_1.default.ok([200, 303].includes(passed.status), passed.html.slice(0, 500));
        await w.move(kept_records_fixture_js_1.SECTIONS, section, 'include');
        const before = await count(LINES);
        const posted = await form(LINES, line);
        const refused = await send(posted, { [result]: 'Waiting' });
        const again = (0, posted_form_js_1.stillThatEdit)(refused, posted, /role="alert"/u);
        strict_1.default.doesNotMatch(refused.html, /OPERATION_REFUSED/u);
        (0, posted_form_js_1.stillThatEdit)(await send(again), posted, /role="alert"/u);
        // What the rule does not go by is still saved, once.
        const saved = await send(await form(LINES, line), {
            [`value:${(0, proof_world_js_1.field)(`${LINES}_task`)}`]: 'Weld twice',
        });
        strict_1.default.ok([200, 303].includes(saved.status), saved.html.slice(0, 500));
        strict_1.default.equal(await count(LINES), before);
    });
}));
