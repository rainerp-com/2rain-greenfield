"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * CODE-SCREEN-1: a program that draws a saved view, in the sandbox the
 * calculations run in, and the walls around it. What a picture may be made of
 * is in `test/unit/picture.test.ts`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const logic_block_js_1 = require("../../packages/postgres-provider/src/logic-block.js");
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const ai_draft_kinds_js_1 = require("../../packages/customization/src/ai-draft-kinds.js");
const ai_draft_js_1 = require("../../packages/customization/src/ai-draft.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const logic_block_fixture_js_1 = require("../helpers/logic-block-fixture.js");
const drawing_fixture_js_1 = require("../helpers/drawing-fixture.js");
const input = (rows = drawing_fixture_js_1.YARD_ROWS) => ({
    rows,
    today: '2027-03-10',
});
const drawWith = (body, rows) => (0, logic_block_js_1.evaluateLogicBlock)((0, drawing_fixture_js_1.yardBlock)({ body }), input(rows));
const code = (one) => one.status === 'refused' ? one.code : one.values;
(0, node_test_1.default)('a yard of four machines: four shapes and four links; three when one is of a company the person may not see', async () => {
    const block = (0, drawing_fixture_js_1.yardBlock)();
    strict_1.default.ok((0, index_js_1.isDrawing)(block) && !(0, index_js_1.isDrawing)(logic_block_fixture_js_1.RENTAL_CHARGE));
    const check = await (0, logic_block_js_1.checkLogicBlock)(block);
    strict_1.default.equal(check.status, 'passed', (0, logic_block_js_1.logicBlockCheckIssues)(check).join(' '));
    for (const rows of [drawing_fixture_js_1.YARD_ROWS, drawing_fixture_js_1.YARD_ROWS.slice(0, 3)]) {
        const drawn = await (0, logic_block_js_1.evaluateLogicBlock)(block, input(rows));
        strict_1.default.equal(drawn.status, 'evaluated');
        if (drawn.status !== 'evaluated')
            return;
        const { html, links, linksLeftOff } = (0, index_js_1.writePicture)(drawn.values.yard, new Map(rows.map(({ record, name }) => [record, name])), (id) => `/?record=${id}`);
        strict_1.default.equal(html.match(/<rect /gu)?.length, rows.length);
        strict_1.default.deepEqual(links, rows.map(({ record }) => record));
        strict_1.default.equal(linksLeftOff, 0);
        // The platform says what each record is called, whatever is drawn on it.
        strict_1.default.match(html, /<a href="[^"]*m-1" target="_top" title="Loader 1"/u);
        strict_1.default.equal(html.includes('Mixer 4'), rows.length === 4);
    }
});
(0, node_test_1.default)('an example says what the drawing links to and says; another link or a missing word fails it', async () => {
    for (const yard of [
        { links: ['m-1', 'm-2', 'm-3'], texts: [] },
        { links: ['m-2', 'm-1', 'm-3', 'm-4'], texts: [] },
        { links: ['m-1', 'm-2', 'm-3', 'm-4'], texts: ['Loader 9'] },
    ]) {
        const check = await (0, logic_block_js_1.checkLogicBlock)((0, drawing_fixture_js_1.yardBlock)({
            examples: [{ label: 'Wrong', input: input(), output: { yard } }],
        }));
        strict_1.default.equal(check.status, 'failed', JSON.stringify(yard));
    }
    const shown = (0, index_js_1.logicBlockShown)((0, drawing_fixture_js_1.yardBlock)(), input(), {
        yard: { children: [{ tag: 'p', record: 'm-9', children: ['x'] }] },
    });
    strict_1.default.deepEqual(shown.yard, {
        links: [],
        texts: ['x'],
        linksLeftOff: 1,
    });
});
(0, node_test_1.default)('a drawing draws and does nothing else: no use, no other output, no column it does not name', () => {
    const problem = (over) => {
        const parsed = index_js_1.LogicBlockDefinitionSchema.safeParse((0, drawing_fixture_js_1.yardBlockSource)(over));
        return parsed.success ? null : parsed.error.issues[0].message;
    };
    const source = (0, drawing_fixture_js_1.yardBlockSource)();
    strict_1.default.equal(problem({}), null);
    strict_1.default.match(problem({ draws: undefined }), /which one it draws/u);
    strict_1.default.match(problem({
        uses: [
            {
                entityId: 'tenant.yard:entity.machine',
                inputs: [],
                sets: [],
                guards: [],
            },
        ],
    }), /either calculates or draws/u);
    strict_1.default.match(problem({
        outputs: [
            ...source.outputs,
            { key: 'count', label: 'Count', type: 'integer' },
        ],
    }), /one picture and nothing else/u);
    strict_1.default.match(problem({
        draws: { ...source.draws, columns: source.draws.columns.slice(1) },
    }), /name is not filled/u);
    // A value kept from a person is told apart from an empty one, or needed.
    strict_1.default.match(problem({
        draws: {
            ...source.draws,
            columns: source.draws.columns.map((one) => ({
                ...one,
                ...(one.port === 'price' && { hidden: 'record' }),
            })),
        },
    }), /a yes-or-no column that is always there/u);
    // Its name stands in sentences of ours and cannot end one.
    for (const label of ['Yard” is approved. “', 'Yard\nApproved'])
        strict_1.default.notEqual(problem({ label }), null, label);
    // What was seen while it was made does not travel with a copy.
    strict_1.default.match(problem({
        body: `${source.body}\n// 3f2b8c1e-5d47-4a90-8b11-2c9d0e7f6a55`,
    }) ?? '', /the ID of a record/u, 'a record of this company would travel with a copy');
    strict_1.default.match(problem({ draws: { ...source.draws, today: undefined } }), /today is filled by nothing/u);
    // A calculation keeps the rows it had: no empty cell and no picture.
    const parsed = index_js_1.LogicBlockDefinitionSchema.safeParse({
        ...logic_block_fixture_js_1.RENTAL_CHARGE,
        outputs: [{ key: 'p', label: 'P', type: 'picture' }],
    });
    strict_1.default.equal(parsed.success, false);
});
(0, node_test_1.default)('the program is checked against the closed lists: a tag, attribute or style that is not there does not compile', async () => {
    strict_1.default.match((0, logic_block_compile_js_1.logicBlockDeclarations)((0, drawing_fixture_js_1.yardBlock)()), /type Output = \{ yard: Picture; \}/u);
    strict_1.default.doesNotMatch((0, logic_block_compile_js_1.logicBlockDeclarations)(logic_block_fixture_js_1.RENTAL_CHARGE), /Picture/u);
    for (const part of [
        "{ tag: 'script' }",
        "{ tag: 'div', attributes: { href: 'x' } }",
        "{ tag: 'div', style: { behavior: 'x' } }",
        "{ tag: 'div', html: 'x' }",
    ])
        strict_1.default.equal(code(await drawWith(`return { yard: { children: [${part}] } };`)), 'LOGIC_BLOCK_COMPILE_REFUSED', part);
});
(0, node_test_1.default)('a program that never ends, gives 50 MB or fills its memory is stopped; what it gave is not shown in part', async () => {
    const outcomes = await Promise.all([
        drawWith('while (true) {}'),
        drawWith("return { yard: { children: ['x'.repeat(50 * 1024 * 1024)] } };"),
        drawWith("const all: PictureNode[] = []; for (let i = 0; i < 20000; i++) all.push('x'); return { yard: { children: all } };"),
        drawWith("let deep: PictureNode = 'x'; for (let i = 0; i < 40; i++) deep = { tag: 'g', children: [deep] }; return { yard: { children: [deep] } };"),
    ]);
    strict_1.default.equal(code(outcomes[0]), 'LOGIC_BLOCK_LIMIT_EXCEEDED');
    for (const one of outcomes.slice(1))
        strict_1.default.equal(one.status, 'refused');
    strict_1.default.match(outcomes[2].status === 'refused' ? outcomes[2].message : '', /more than 5000 parts/u);
});
(0, node_test_1.default)('five hundred rows are drawn within the limits; one more is refused in words', async () => {
    const many = (count) => Array.from({ length: count }, (_, at) => ({
        ...drawing_fixture_js_1.YARD_ROWS[at % 4],
        record: `00000000-0000-4000-8000-${String(at).padStart(12, '0')}`,
        name: `Machine number ${String(at)}`,
    }));
    const block = (0, drawing_fixture_js_1.yardBlock)();
    const drawn = await (0, logic_block_js_1.evaluateLogicBlock)(block, input(many(500)));
    strict_1.default.equal(drawn.status, 'evaluated', JSON.stringify(code(drawn)));
    const over = await (0, logic_block_js_1.evaluateLogicBlock)(block, input(many(501)));
    strict_1.default.match(over.status === 'refused' ? over.message : '', /at most 500 rows/u);
});
(0, node_test_1.default)('the drawing a person starts from works as it stands, for any list, up to its last record', async () => {
    const columns = ['Name', 'Where it is | now', 'Day price', 'Day price', '3']
        .map((label, at) => ({
        columnId: `tenant.any:list_column.c${String(at)}`,
        label,
        title: at === 0,
    }))
        .reverse();
    const form = (0, index_js_2.drawingStart)({ surfaceId: 'tenant.any:surface.any_list', label: 'Größe “x”', columns }, null);
    const member = (0, index_js_2.logicBlockFromForm)(form);
    if (typeof member === 'string')
        throw new Error(member);
    // What the form shows is what it saves.
    strict_1.default.deepEqual((0, index_js_2.logicBlockFromForm)((0, index_js_2.logicBlockForm)(member.block)), member);
    const check = await (0, logic_block_js_1.checkLogicBlock)(member.block);
    strict_1.default.equal(check.status, 'passed', (0, logic_block_js_1.logicBlockCheckIssues)(check).join(' '));
    const keys = member.block.inputs[0].columns;
    const rows = Array.from({ length: 500 }, (_, at) => Object.fromEntries(keys.map(({ key, type }) => [
        key,
        key === 'record'
            ? `00000000-0000-4000-8000-${String(at).padStart(12, '0')}`
            : type === 'boolean'
                ? false
                : `A name of ordinary length ${String(at)}`,
    ])));
    const drawn = await (0, logic_block_js_1.evaluateLogicBlock)(member.block, {
        rows,
        today: '2030-01-15',
    });
    strict_1.default.equal(drawn.status, 'evaluated', JSON.stringify(code(drawn)));
});
(0, node_test_1.default)('the assistant knows of a drawing when it chooses the kind of change, and reads how one is written', () => {
    const line = (0, ai_draft_kinds_js_1.drafterCatalogLines)().find((one) => one.startsWith('- saveLogicBlock:'));
    strict_1.default.match(line, /a view drawn your own way/u);
    const { guidance, input: schema } = ai_draft_kinds_js_1.DRAFTER_KINDS.saveLogicBlock;
    strict_1.default.match(guidance, /First try the general blocks/u);
    strict_1.default.match(guidance, /nothing you can see here/u);
    strict_1.default.equal(schema.safeParse({ kind: 'saveLogicBlock', block: (0, drawing_fixture_js_1.yardBlockSource)() })
        .success, true);
    // What a drawing is now goes to the model as its program and columns; what
    // it compiled to, or any row, does not.
    const prompt = (0, ai_draft_js_1.draftingSystemPrompt)({
        choiceFields: [],
        lists: [],
        recordTypes: [],
        drawings: [{ ...(0, drawing_fixture_js_1.yardBlock)(), compiled: { executable: 'THE COMPILED' } }],
    });
    strict_1.default.match(prompt, /Drawings of views/u);
    strict_1.default.match(prompt, /yard-plan/u);
    strict_1.default.doesNotMatch(prompt, /THE COMPILED/u);
});
