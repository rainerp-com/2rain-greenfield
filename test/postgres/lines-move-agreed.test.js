"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-753 (estimate 230 s)
/**
 * LINES-MOVE-1 on PostgreSQL: a section that stays as it was agreed neither
 * gives a line away nor takes one in, whichever of the two is the agreed one.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const kept_records_fixture_js_1 = require("../helpers/kept-records-fixture.js");
const lines_move_change_js_1 = require("../helpers/lines-move-change.js");
const lines_mover_js_1 = require("../helpers/lines-mover.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const LINES = `${kept_records_fixture_js_1.SECTIONS}_lines`;
(0, node_test_1.default)('what was agreed gives no line and takes none', (t) => (0, proof_world_js_1.withProofWorld)('lines-move-agreed', [
    ...kept_records_fixture_js_1.KEPT_SETUP,
    { name: 'What was agreed stays', draft: () => kept_records_fixture_js_1.KEPT.while },
    {
        name: 'Lines go to another section',
        draft: (authored) => (0, lines_move_change_js_1.moveChange)(authored, (0, proof_world_js_1.entity)(kept_records_fixture_js_1.SECTIONS), (0, proof_world_js_1.relation)(`${LINES}_parent`)),
    },
], async (w) => {
    const { move } = (0, lines_mover_js_1.linesMover)(w.app.runtime, `${proof_world_js_1.N}operation.${kept_records_fixture_js_1.SECTIONS}_move_sections_lines_generate`, (id) => w.revision(kept_records_fixture_js_1.SECTIONS, id));
    const section = async (name, agree) => {
        const job = await w.create(kept_records_fixture_js_1.JOBS, { name });
        const id = await w.create(kept_records_fixture_js_1.SECTIONS, { name, amount: '100' }, { job });
        const line = await w.create(LINES, { line_number: '1', task: 'Weld' }, { parent: id });
        await w.move(kept_records_fixture_js_1.SECTIONS, id, 'include');
        if (agree)
            await w.move(kept_records_fixture_js_1.JOBS, job, 'agree');
        return { id, line, job };
    };
    const open = await section('Open', false);
    const agreed = await section('Agreed', true);
    const KEEPS = /stays as it was agreed, with its lines\. Nothing was changed\./u;
    await t.test('into the agreed one', async () => {
        strict_1.default.match(await move(open.id, { lines: [open.line], into: agreed.id }), KEEPS, 'a line went into a section that is agreed');
    });
    await t.test('out of it', async () => {
        strict_1.default.match(await move(agreed.id, { lines: [agreed.line], into: open.id }), KEEPS);
        strict_1.default.match(await move(agreed.id, {
            lines: [agreed.line],
            into: 'new',
            name: 'X',
        }), KEEPS);
    });
    await t.test('no longer agreed, it goes', async () => {
        const [from, to] = [
            await section('From', false),
            await section('Back', true),
        ];
        await w.move(kept_records_fixture_js_1.JOBS, to.job, 'back_to_quote');
        strict_1.default.equal(await move(from.id, { lines: [from.line], into: to.id }), 'Moved: 1 line to Back.');
    });
}));
